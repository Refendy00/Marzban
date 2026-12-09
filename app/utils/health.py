"""Aggregated Health, Analytics, and User Activity data for the dashboard."""

from __future__ import annotations

import base64
import ipaddress
import os
import socket
import ssl
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Optional

import psutil
import requests

from app import __version__, xray
from app.db import models as db_models
from app.utils.analytics import network_analytics, traffic_analytics, utcnow
from app.utils.domain_certificates import domain_status
from app.utils.domain_manager_state import load_manager_state
from app.utils.nginx_helper import host_health, nginx_status
from app.utils.panel_backup import list_local_backups
from app.utils.ssh_service import fetch_ssh_server_status
from app.utils.system import realtime_bandwidth
from app.utils.telegram_settings import telegram_status
from app.utils.xray_online import online_snapshot


_public_ip_cache = {"value": "", "expires_at": 0.0}


def _public_ip(host_value: str) -> str:
    """Return a global IP, resolving NAT/private host addresses via DNS/API."""
    try:
        if host_value and ipaddress.ip_address(host_value).is_global:
            return host_value
    except ValueError:
        pass
    now = time.monotonic()
    if _public_ip_cache["value"] and _public_ip_cache["expires_at"] > now:
        return str(_public_ip_cache["value"])
    candidates = []
    state = load_manager_state()
    for domain in (state.get("panel_domain"), state.get("ssh_domain")):
        if domain:
            try:
                candidates.append(socket.gethostbyname(domain))
            except OSError:
                pass
    for url in ("https://api4.ipify.org", "https://ipv4.icanhazip.com"):
        try:
            candidates.append(requests.get(url, timeout=2).text.strip())
        except requests.RequestException:
            pass
    for candidate in candidates:
        try:
            if ipaddress.ip_address(candidate).is_global:
                _public_ip_cache.update({"value": candidate, "expires_at": now + 3600})
                return candidate
        except ValueError:
            continue
    return host_value or ""


def _iso(value: Optional[datetime]) -> Optional[str]:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def _process_status(name: str, process: Optional[psutil.Process], version: str = "") -> dict:
    result = {
        "name": name,
        "active": False,
        "state": "offline",
        "uptime_seconds": 0,
        "memory_bytes": 0,
        "cpu_percent": 0.0,
        "connections": 0,
        "version": version,
        "pid": 0,
    }
    if process is None:
        return result
    try:
        if not process.is_running() or process.status() == psutil.STATUS_ZOMBIE:
            return result
        result.update(
            {
                "active": True,
                "state": "running",
                "uptime_seconds": max(0, int(time.time() - process.create_time())),
                "memory_bytes": int(process.memory_info().rss),
                "cpu_percent": round(float(process.cpu_percent(interval=0.05)), 1),
                "pid": int(process.pid),
            }
        )
        try:
            connections = getattr(process, "net_connections", None) or process.connections
            result["connections"] = len(connections(kind="inet"))
        except Exception:
            pass
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        pass
    return result


def _panel_and_xray_services() -> list[dict]:
    panel = _process_status("Panel", psutil.Process(os.getpid()), __version__)
    xray_process = None
    if xray.core.started and xray.core.process:
        try:
            xray_process = psutil.Process(xray.core.process.pid)
        except psutil.NoSuchProcess:
            xray_process = None
    xray_status = _process_status("Xray Core", xray_process, xray.core.version or "")
    xray_status["inbounds"] = [
        {
            "tag": item.get("tag"),
            "protocol": item.get("protocol"),
            "network": item.get("network"),
            "tls": item.get("tls"),
            "path": item.get("path") or "",
            "port": item.get("port"),
        }
        for item in xray.config.inbounds
        if item.get("tag") != "SSH"
    ]
    return [panel, xray_status]


def _user_counts(db) -> dict:
    now = utcnow()
    users = db.query(db_models.User).all()
    counts = {
        "total": len(users),
        "active": 0,
        "disabled": 0,
        "expired": 0,
        "limited": 0,
        "on_hold": 0,
        "new_today": 0,
        "new_30d": 0,
        "expiring_3d": 0,
        "quota_90": 0,
    }
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    for user in users:
        status = getattr(user.status, "value", str(user.status))
        if status in counts:
            counts[status] += 1
        if user.created_at and user.created_at >= today:
            counts["new_today"] += 1
        if user.created_at and user.created_at >= now - timedelta(days=30):
            counts["new_30d"] += 1
        if user.expire:
            expires_at = datetime.utcfromtimestamp(user.expire)
            if now <= expires_at <= now + timedelta(days=3):
                counts["expiring_3d"] += 1
        if user.data_limit and (user.used_traffic or 0) >= user.data_limit * 0.9:
            counts["quota_90"] += 1
    return counts


def _warnings(db, host: dict, ssh: dict, certs: dict) -> list[dict]:
    warnings = []
    disk_percent = float((host.get("disk") or {}).get("percent") or 0)
    if disk_percent >= 85:
        warnings.append(
            {"level": "warning", "title": "Disk usage high", "detail": f"{disk_percent:.0f}% used"}
        )
    memory_percent = float((host.get("memory") or {}).get("percent") or 0)
    if memory_percent >= 90:
        warnings.append(
            {"level": "warning", "title": "RAM usage high", "detail": f"{memory_percent:.0f}% used"}
        )
    cpu_percent = float(host.get("cpu_percent") or 0)
    if cpu_percent >= 90:
        warnings.append(
            {"level": "warning", "title": "CPU usage high", "detail": f"{cpu_percent:.0f}% used"}
        )
    for service in host.get("services") or []:
        if not service.get("active"):
            warnings.append(
                {
                    "level": "error",
                    "title": f"{service.get('name')} offline",
                    "detail": str(service.get("state") or "inactive"),
                }
            )
    if not ssh:
        warnings.append(
            {"level": "error", "title": "SSH service offline", "detail": "Internal API tidak merespons"}
        )
    if not xray.core.started:
        warnings.append(
            {"level": "error", "title": "Xray core offline", "detail": "Core process is stopped"}
        )
    for domain in certs.get("domains") or []:
        days = domain.get("days_remaining")
        if domain.get("certificate_status") != "valid":
            warnings.append(
                {
                    "level": "warning",
                    "title": f"Certificate {domain.get('domain')}",
                    "detail": (
                        f"{days} days remaining"
                        if days is not None
                        else str(domain.get("error") or domain.get("certificate_status"))
                    ),
                }
            )
    admin = db.query(db_models.Admin).filter_by(username="admin").first()
    # The dashboard cannot know the plaintext password; this warning is only
    # a reminder when the conventional first admin still exists.  It is not
    # presented as proof that the password is weak in the UI detail.
    if admin is not None:
        warnings.append(
            {
                "level": "info",
                "title": "Admin security",
                "detail": "Pastikan password admin kuat sebelum go-live",
            }
        )
    return warnings


def health_status(db) -> dict:
    host = host_health()
    ssh = fetch_ssh_server_status() or {}
    certs = domain_status(db)
    backups = list_local_backups()
    telegram = telegram_status()
    bandwidth = realtime_bandwidth()
    ssh_sessions = int((ssh.get("sessions") or {}).get("total") or 0)
    ssh_users = {
        item.get("username")
        for item in (ssh.get("sessions") or {}).get("users") or []
        if item.get("username")
    }
    xray_online = online_snapshot()
    xray_users = {
        item.get("username") for item in xray_online if item.get("ip_count", 0) > 0
    }
    services = _panel_and_xray_services()
    host_services = host.get("services") or []
    # SSH status from its own API is more precise than systemd alone.
    for service in host_services:
        if service.get("unit") == "bvpn-ssh":
            service["active"] = bool(ssh)
            service["state"] = "running" if ssh else "offline"
            service["uptime_seconds"] = int(ssh.get("uptime_seconds") or service.get("uptime_seconds") or 0)
            service["connections"] = ssh_sessions
        if service.get("unit") == "nginx":
            service["version"] = "Nginx + Certbot"
    services.extend(host_services)

    cert_domains = certs.get("domains") or []
    nearest_cert = min(
        (item.get("days_remaining") for item in cert_domains if item.get("days_remaining") is not None),
        default=None,
    )
    return {
        "generated_at": _iso(utcnow()),
        "server": {
            "available": bool(host.get("available")),
            "error": host.get("error"),
            "hostname": host.get("hostname") or "",
            "os": host.get("os") or "",
            "kernel": host.get("kernel") or "",
            "public_ip": _public_ip(host.get("public_ip") or ""),
            "uptime_seconds": int(host.get("uptime_seconds") or 0),
            "cpu_cores": int(host.get("cpu_cores") or 0),
            "cpu_percent": float(host.get("cpu_percent") or 0),
            "load_average": host.get("load_average") or [0, 0, 0],
            "memory": host.get("memory") or {},
            "disk": host.get("disk") or {},
            "network_speed": {
                "received_bytes_per_second": int(bandwidth.incoming_bytes),
                "sent_bytes_per_second": int(bandwidth.outgoing_bytes),
            },
            "network": network_analytics(db),
        },
        "services": services,
        "traffic": traffic_analytics(db),
        "users": {
            **_user_counts(db),
            "online_now": len(ssh_users | xray_users),
            "ssh_sessions": ssh_sessions,
            "xray_ips": sum(int(item.get("ip_count") or 0) for item in xray_online),
        },
        "security": {
            "ssh_failed_logins": int((ssh.get("auth") or {}).get("total_failures") or 0),
            "ssh_blocked_total": int((ssh.get("auth") or {}).get("total_blocked") or 0),
            "ssh_blocked_ips": (ssh.get("auth") or {}).get("blocked") or [],
            "ssh_cooldown_users": (ssh.get("cooldown") or {}).get("users") or [],
            "xray_cooldown_users": [
                item for item in xray_online if item.get("cooldown_remaining_seconds", 0) > 0
            ],
            "nearest_certificate_days": nearest_cert,
            "certificates": cert_domains,
            "latest_backup": backups[0] if backups else None,
            "telegram_connected": bool(telegram.get("enabled") and telegram.get("configured")),
            "nginx": nginx_status(),
        },
        "warnings": _warnings(db, host, ssh, certs),
    }


def _proxy_types(user) -> list[str]:
    return sorted(
        {
            getattr(proxy.type, "value", str(proxy.type))
            for proxy in user.proxies
        }
    )


def _ssh_limit(user) -> Optional[int]:
    for proxy in user.proxies:
        if getattr(proxy.type, "value", str(proxy.type)) == "ssh":
            settings = proxy.settings or {}
            try:
                return int(settings.get("max_ip") or 2)
            except (TypeError, ValueError):
                return 2
    return None


def user_activity(db) -> dict:
    ssh = fetch_ssh_server_status() or {}
    ssh_by_user = {
        item.get("username"): item
        for item in (ssh.get("sessions") or {}).get("users") or []
    }
    ssh_cooldown = {
        item.get("username"): item
        for item in (ssh.get("cooldown") or {}).get("users") or []
    }
    xray_by_user = {item.get("username"): item for item in online_snapshot()}
    now = utcnow()
    items = []
    for user in db.query(db_models.User).order_by(db_models.User.username).all():
        ssh_item = ssh_by_user.get(user.username) or {}
        xray_item = xray_by_user.get(user.username) or {}
        ssh_sessions = ssh_item.get("sessions") or []
        ssh_ips = sorted(
            {
                str(session.get("remote_addr") or "").rsplit(":", 1)[0].strip("[]")
                for session in ssh_sessions
                if session.get("remote_addr")
            }
        )
        xray_ips = xray_item.get("ips") or []
        cooldown = max(
            int(xray_item.get("cooldown_remaining_seconds") or 0),
            int((ssh_cooldown.get(user.username) or {}).get("remaining_seconds") or 0),
        )
        online = bool(ssh_sessions or xray_ips)
        expires_at = datetime.utcfromtimestamp(user.expire) if user.expire else None
        expiring = bool(expires_at and now <= expires_at <= now + timedelta(days=3))
        quota_90 = bool(
            user.data_limit and (user.used_traffic or 0) >= user.data_limit * 0.9
        )
        status = getattr(user.status, "value", str(user.status))
        if cooldown:
            activity_status = "cooldown"
        elif online:
            activity_status = "online"
        elif expiring:
            activity_status = "expiring"
        elif quota_90:
            activity_status = "quota"
        else:
            activity_status = status
        items.append(
            {
                "id": user.id,
                "username": user.username,
                "status": status,
                "activity_status": activity_status,
                "protocols": _proxy_types(user),
                "used_traffic": int(user.used_traffic or 0),
                "lifetime_used_traffic": int(user.lifetime_used_traffic or 0),
                "data_limit": user.data_limit,
                "expire": user.expire,
                "expires_at": _iso(expires_at),
                "online_at": _iso(user.online_at),
                "created_at": _iso(user.created_at),
                "ssh_sessions": len(ssh_sessions),
                "ssh_session_limit": _ssh_limit(user),
                "ssh_ips": ssh_ips,
                "ssh_pending_bytes": int(ssh_item.get("pending_bytes") or 0),
                "xray_ips": xray_ips,
                "xray_ip_limit": user.xray_max_ip,
                "cooldown_remaining_seconds": cooldown,
                "online": online,
                "expiring_soon": expiring,
                "quota_90": quota_90,
            }
        )
    priority = {"cooldown": 0, "online": 1, "expiring": 2, "quota": 3}
    items.sort(key=lambda item: (priority.get(item["activity_status"], 4), item["username"].lower()))
    return {
        "generated_at": _iso(now),
        "summary": {
            "online_now": sum(1 for item in items if item["online"]),
            "ssh_sessions": sum(item["ssh_sessions"] for item in items),
            "xray_ips": sum(len(item["xray_ips"]) for item in items),
            "cooldown": sum(1 for item in items if item["cooldown_remaining_seconds"] > 0),
            "expiring_3d": sum(1 for item in items if item["expiring_soon"]),
            "quota_90": sum(1 for item in items if item["quota_90"]),
        },
        "users": items,
    }


def _websocket_test(name: str, domain: str, port: int, path: str) -> dict:
    started = time.monotonic()
    result = {
        "name": name,
        "domain": domain,
        "port": port,
        "path": path or "/",
        "ok": False,
        "status_code": None,
        "latency_ms": None,
        "error": None,
    }
    if not domain:
        result["error"] = "Domain belum dikonfigurasi"
        return result
    key = base64.b64encode(os.urandom(16)).decode("ascii")
    request = (
        f"GET {path or '/'} HTTP/1.1\r\n"
        f"Host: {domain}\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {key}\r\n"
        "Sec-WebSocket-Version: 13\r\n"
        "User-Agent: Bvpn-Health-Check\r\n\r\n"
    ).encode("ascii")
    try:
        raw_sock = socket.create_connection((domain, port), timeout=5)
        if port == 443:
            context = ssl.create_default_context()
            sock = context.wrap_socket(raw_sock, server_hostname=domain)
        else:
            sock = raw_sock
        with sock:
            sock.settimeout(5)
            sock.sendall(request)
            response = sock.recv(4096).decode("iso-8859-1", errors="replace")
        first_line = response.splitlines()[0] if response else ""
        parts = first_line.split()
        status_code = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else None
        result["status_code"] = status_code
        result["ok"] = status_code == 101
        if not result["ok"]:
            result["error"] = first_line or "Tidak ada respons HTTP"
    except Exception as err:
        result["error"] = str(err)
    result["latency_ms"] = int((time.monotonic() - started) * 1000)
    return result


def test_connections() -> dict:
    state = load_manager_state()
    targets = []
    ssh_domain = state.get("ssh_domain") or ""
    targets.extend(
        [
            ("SSH WS TLS", ssh_domain, 443, "/"),
            ("SSH WS NTLS", ssh_domain, 80, "/"),
        ]
    )
    inbound_domains = state.get("inbound_domains") or {}
    for inbound in xray.config.inbounds:
        tag = inbound.get("tag")
        if tag == "SSH" or inbound.get("network") not in ("ws", "websocket"):
            continue
        domain = inbound_domains.get(tag) or ""
        path = inbound.get("path") or "/"
        label = str(inbound.get("protocol") or tag).upper()
        targets.extend(
            [
                (f"{label} WS TLS", domain, 443, path),
                (f"{label} WS NTLS", domain, 80, path),
            ]
        )
    with ThreadPoolExecutor(max_workers=min(8, max(1, len(targets)))) as executor:
        results = list(executor.map(lambda target: _websocket_test(*target), targets))
    return {
        "generated_at": _iso(utcnow()),
        "ok": bool(results) and all(item["ok"] for item in results),
        "results": results,
    }
