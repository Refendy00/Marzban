"""Domain inventory and TLS certificate maintenance for the Bvpn panel.

The panel does not own the public TLS terminator. In the supported Bvpn
deployment Caddy runs on the host and manages certificates automatically.
This module therefore has a deliberately narrow job:

* discover configured public domains from Host Settings (plus the panel /
  subscription domain and optional operator-provided extras);
* read the certificate each domain currently serves on TCP 443;
* ask Caddy, through its loopback-only admin API, to reload its existing
  configuration when a certificate is inside the renewal window.

Reloading the existing Caddy configuration makes CertMagic manage/renew
certificates that are due. Healthy certificates are intentionally skipped,
so a monthly check does not force unnecessary ACME issuance.
"""

from __future__ import annotations

import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional
from urllib.parse import urlparse

import requests
from cryptography import x509
from cryptography.x509.oid import NameOID

from app.db import models as db_models
from config import (
    CADDY_ADMIN_URL,
    DOMAIN_AUTO_RENEW,
    DOMAIN_CERT_STATE_FILE,
    DOMAIN_EXTRA_DOMAINS,
    DOMAIN_PANEL_DOMAIN,
    DOMAIN_RENEW_BEFORE_DAYS,
    XRAY_SUBSCRIPTION_URL_PREFIX,
)

_DOMAIN_RE = re.compile(
    r"^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"
)
_state_lock = threading.Lock()
_renew_lock = threading.Lock()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: Optional[datetime]) -> Optional[str]:
    return value.astimezone(timezone.utc).isoformat() if value else None


def normalize_domain(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    candidate = str(value).strip().lower()
    if not candidate or "{" in candidate or "}" in candidate:
        return None
    if "://" in candidate:
        candidate = urlparse(candidate).hostname or ""
    candidate = candidate.split("/")[0].split(":")[0].strip().rstrip(".")
    if candidate.startswith("*."):
        candidate = candidate[2:]
    if candidate in {"localhost", "example.com"}:
        return None
    try:
        ipaddress.ip_address(candidate)
        return None
    except ValueError:
        pass
    return candidate if _DOMAIN_RE.match(candidate) else None


def _split_domains(value: Optional[str]) -> List[str]:
    if not value:
        return []
    domains = []
    for part in re.split(r"[,\s]+", str(value)):
        domain = normalize_domain(part)
        if domain:
            domains.append(domain)
    return domains


def collect_domains(db) -> List[dict]:
    """Return deduplicated configured domains with their panel roles."""
    found: Dict[str, dict] = {}

    def add(domain: Optional[str], role: str, detail: str = "") -> None:
        normalized = normalize_domain(domain)
        if not normalized:
            return
        item = found.setdefault(
            normalized,
            {"domain": normalized, "roles": [], "sources": []},
        )
        if role not in item["roles"]:
            item["roles"].append(role)
        source = detail or role
        if source not in item["sources"]:
            item["sources"].append(source)

    add(DOMAIN_PANEL_DOMAIN, "Panel", "Panel domain")
    add(XRAY_SUBSCRIPTION_URL_PREFIX, "Subscription", "Subscription URL")
    for domain in _split_domains(DOMAIN_EXTRA_DOMAINS):
        add(domain, "Custom", "DOMAIN_EXTRA_DOMAINS")

    host_rows = (
        db.query(db_models.ProxyHost)
        .join(db_models.ProxyInbound)
        .order_by(db_models.ProxyHost.id)
        .all()
    )
    for host in host_rows:
        tag = host.inbound.tag if host.inbound else "Host"
        role = "SSH" if tag == "SSH" else tag
        detail = f"{tag}: {host.remark}"
        add(host.address, role, detail)
        for domain in _split_domains(host.sni):
            add(domain, role, f"{detail} (SNI)")
        for domain in _split_domains(host.host):
            add(domain, role, f"{detail} (Host)")

    return [found[key] for key in sorted(found)]


def _state_path() -> Path:
    if DOMAIN_CERT_STATE_FILE:
        return Path(DOMAIN_CERT_STATE_FILE)
    marzban_dir = Path("/var/lib/marzban")
    if marzban_dir.is_dir():
        return marzban_dir / "domain-certificates.json"
    return Path("domain-certificates.json")


def load_state() -> dict:
    state = {
        "auto_renew": bool(DOMAIN_AUTO_RENEW),
        "last_check_at": None,
        "last_renew_at": None,
        "last_result": None,
    }
    try:
        raw = json.loads(_state_path().read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            state.update({key: raw[key] for key in state if key in raw})
    except (OSError, ValueError):
        pass
    return state


def save_state(state: dict) -> None:
    path = _state_path()
    with _state_lock:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            temp_path = path.with_suffix(path.suffix + ".tmp")
            temp_path.write_text(
                json.dumps(state, indent=2, sort_keys=True), encoding="utf-8"
            )
            os.replace(temp_path, path)
        except OSError:
            # Certificate status remains useful even if the panel filesystem
            # is read-only; the API reports the in-memory/default state.
            pass


def set_auto_renew(enabled: bool) -> dict:
    state = load_state()
    state["auto_renew"] = bool(enabled)
    save_state(state)
    return state


def next_monthly_check(now: Optional[datetime] = None) -> datetime:
    current = now or _utcnow()
    if current.month == 12:
        return datetime(current.year + 1, 1, 1, 3, 0, tzinfo=timezone.utc)
    return datetime(current.year, current.month + 1, 1, 3, 0, tzinfo=timezone.utc)


def _dns_addresses(domain: str) -> List[str]:
    try:
        infos = socket.getaddrinfo(domain, 443, type=socket.SOCK_STREAM)
    except OSError:
        return []
    addresses = []
    for info in infos:
        address = info[4][0]
        if address not in addresses:
            addresses.append(address)
    return addresses[:6]


def _issuer_name(cert: x509.Certificate) -> str:
    attrs = cert.issuer.get_attributes_for_oid(NameOID.ORGANIZATION_NAME)
    if attrs:
        return attrs[0].value
    attrs = cert.issuer.get_attributes_for_oid(NameOID.COMMON_NAME)
    return attrs[0].value if attrs else cert.issuer.rfc4514_string()


def _certificate_domains(cert: x509.Certificate) -> List[str]:
    try:
        san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName)
        return san.value.get_values_for_type(x509.DNSName)
    except x509.ExtensionNotFound:
        return []


def check_certificate(item: dict) -> dict:
    domain = item["domain"]
    result = {
        **item,
        "dns_addresses": _dns_addresses(domain),
        "certificate_status": "error",
        "issuer": None,
        "not_before": None,
        "not_after": None,
        "days_remaining": None,
        "certificate_domains": [],
        "renewal_due": True,
        "error": None,
    }
    context = ssl.create_default_context()
    try:
        with socket.create_connection((domain, 443), timeout=5) as sock:
            with context.wrap_socket(sock, server_hostname=domain) as tls_sock:
                der = tls_sock.getpeercert(binary_form=True)
        if not der:
            raise ssl.SSLError("Server tidak mengirim certificate")
        cert = x509.load_der_x509_certificate(der)
        not_before = cert.not_valid_before_utc
        not_after = cert.not_valid_after_utc
        days_remaining = (not_after - _utcnow()).days
        result.update(
            {
                "issuer": _issuer_name(cert),
                "not_before": _iso(not_before),
                "not_after": _iso(not_after),
                "days_remaining": days_remaining,
                "certificate_domains": _certificate_domains(cert),
                "renewal_due": days_remaining <= DOMAIN_RENEW_BEFORE_DAYS,
                "certificate_status": (
                    "expired"
                    if days_remaining < 0
                    else "expiring"
                    if days_remaining <= DOMAIN_RENEW_BEFORE_DAYS
                    else "valid"
                ),
            }
        )
    except Exception as err:  # DNS, TCP, TLS and parsing failures are status data.
        result["error"] = str(err)
    return result


def check_domains(db) -> List[dict]:
    domains = collect_domains(db)
    if not domains:
        return []
    with ThreadPoolExecutor(max_workers=min(8, len(domains))) as executor:
        return list(executor.map(check_certificate, domains))


def _caddy_admin_base() -> Optional[str]:
    parsed = urlparse(CADDY_ADMIN_URL)
    if parsed.scheme != "http":
        return None
    if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        return None
    return CADDY_ADMIN_URL.rstrip("/")


def caddy_status() -> dict:
    base = _caddy_admin_base()
    if not base:
        return {
            "available": False,
            "provider": "Caddy",
            "error": "CADDY_ADMIN_URL harus HTTP loopback",
        }
    try:
        response = requests.get(f"{base}/config/", timeout=3)
        if response.status_code == 200:
            return {"available": True, "provider": "Caddy", "error": None}
        return {
            "available": False,
            "provider": "Caddy",
            "error": f"Caddy admin API merespons HTTP {response.status_code}",
        }
    except requests.RequestException as err:
        return {"available": False, "provider": "Caddy", "error": str(err)}


def _reload_caddy() -> None:
    base = _caddy_admin_base()
    if not base:
        raise RuntimeError("Caddy admin API tidak dikonfigurasi sebagai loopback")
    config_response = requests.get(f"{base}/config/", timeout=5)
    config_response.raise_for_status()
    reload_response = requests.post(
        f"{base}/load",
        json=config_response.json(),
        headers={"Cache-Control": "must-revalidate"},
        timeout=30,
    )
    reload_response.raise_for_status()


def domain_status(db) -> dict:
    state = load_state()
    return {
        "domains": check_domains(db),
        "auto_renew": bool(state["auto_renew"]),
        "renew_before_days": DOMAIN_RENEW_BEFORE_DAYS,
        "last_check_at": state.get("last_check_at"),
        "last_renew_at": state.get("last_renew_at"),
        "last_result": state.get("last_result"),
        "next_auto_check_at": _iso(next_monthly_check()),
        "certificate_manager": caddy_status(),
    }


def renew_certificates(db, domain: Optional[str] = None) -> dict:
    """Renew due certificates, or one selected configured domain if due."""
    if not _renew_lock.acquire(blocking=False):
        raise RuntimeError("Proses renew certificate sedang berjalan")
    try:
        before_items = check_domains(db)
        selected = [
            item
            for item in before_items
            if domain is None or item["domain"] == domain
        ]
        if domain is not None and not selected:
            raise LookupError(domain)

        due = [item for item in selected if item["renewal_due"]]
        results = []
        for item in selected:
            if not item["renewal_due"]:
                results.append(
                    {
                        "domain": item["domain"],
                        "status": "skipped",
                        "message": (
                            f"Certificate masih aman "
                            f"({item['days_remaining']} hari)"
                        ),
                        "not_after": item["not_after"],
                    }
                )

        state = load_state()
        state["last_check_at"] = _iso(_utcnow())

        if due:
            manager = caddy_status()
            if not manager["available"]:
                for item in due:
                    results.append(
                        {
                            "domain": item["domain"],
                            "status": "failed",
                            "message": manager["error"] or "Caddy tidak tersedia",
                            "not_after": item["not_after"],
                        }
                    )
            else:
                try:
                    _reload_caddy()
                    state["last_renew_at"] = _iso(_utcnow())
                    before_expiry = {
                        item["domain"]: item["not_after"] for item in due
                    }
                    after_by_domain = {}
                    # Caddy may finish ACME issuance asynchronously. Poll
                    # briefly so the UI can distinguish renewed from pending.
                    for _ in range(6):
                        time.sleep(5)
                        after_by_domain = {
                            item["domain"]: item for item in check_domains(db)
                        }
                        if all(
                            after_by_domain.get(name, {}).get("not_after")
                            not in (None, expiry)
                            for name, expiry in before_expiry.items()
                        ):
                            break
                    for item in due:
                        after = after_by_domain.get(item["domain"], item)
                        renewed = after.get("not_after") not in (
                            None,
                            item["not_after"],
                        )
                        results.append(
                            {
                                "domain": item["domain"],
                                "status": "renewed" if renewed else "pending",
                                "message": (
                                    "Certificate baru sudah aktif"
                                    if renewed
                                    else "Renew diminta ke Caddy; certificate "
                                    "baru belum terlihat"
                                ),
                                "not_after": after.get("not_after"),
                            }
                        )
                except Exception as err:
                    for item in due:
                        results.append(
                            {
                                "domain": item["domain"],
                                "status": "failed",
                                "message": str(err),
                                "not_after": item["not_after"],
                            }
                        )

        results.sort(key=lambda item: item["domain"])
        summary = ", ".join(
            f"{item['domain']}: {item['status']}" for item in results
        ) or "Tidak ada domain terkonfigurasi"
        state["last_result"] = summary
        save_state(state)
        return {
            "results": results,
            "checked_at": state["last_check_at"],
            "auto_renew": bool(state["auto_renew"]),
        }
    finally:
        _renew_lock.release()


def auto_renew_due(db) -> Optional[dict]:
    state = load_state()
    if not state["auto_renew"]:
        return None
    return renew_certificates(db)
