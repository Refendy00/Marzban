"""Domain Manager: one place to change every public Bvpn domain.

Applying a change synchronizes the three places that used to be edited by
hand:

* Host Settings rows (client links / copy config),
* Xray Core Configuration inbound host/SNI fields, and
* Caddy host routes (through its loopback admin API).

The inbound list is read from the live Xray configuration, so every current
protocol/inbound gets its own domain field automatically.  Inbounds that
share a domain are grouped into one Caddy route; inbounds with different
domains get separate routes.
"""

from __future__ import annotations

import copy
import json
import threading
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Set
from urllib.parse import urlparse

import commentjson
import requests

from app.utils.domain_manager_state import (
    load_manager_state,
    manager_state_exists,
    save_manager_state,
)
from app.utils.domain_names import dns_addresses, normalize_domain, split_domains
from config import (
    CADDY_ADMIN_URL,
    DOMAIN_PANEL_DOMAIN,
    DOMAIN_PANEL_UPSTREAM,
    DOMAIN_SSH_UPSTREAM,
    XRAY_JSON,
    XRAY_SUBSCRIPTION_URL_PREFIX,
)

_apply_lock = threading.Lock()
_HTTP_NETWORKS = {"ws", "httpupgrade", "xhttp", "splithttp", "grpc", "gun", "http", "h2", "h3"}


class DomainManagerError(ValueError):
    pass


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def _caddy_base() -> Optional[str]:
    parsed = urlparse(CADDY_ADMIN_URL)
    if parsed.scheme != "http":
        return None
    if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        return None
    return CADDY_ADMIN_URL.rstrip("/")


def _get_caddy_config() -> dict:
    base = _caddy_base()
    if not base:
        raise DomainManagerError("CADDY_ADMIN_URL harus HTTP loopback")
    response = requests.get(f"{base}/config/", timeout=5)
    response.raise_for_status()
    config = response.json()
    if not isinstance(config, dict):
        raise DomainManagerError("Konfigurasi Caddy tidak valid")
    return config


def _load_caddy_config(config: dict) -> None:
    base = _caddy_base()
    if not base:
        raise DomainManagerError("CADDY_ADMIN_URL harus HTTP loopback")
    response = requests.post(
        f"{base}/load",
        json=config,
        headers={"Cache-Control": "must-revalidate"},
        timeout=30,
    )
    response.raise_for_status()


def _caddy_route_hosts(config: dict) -> Set[str]:
    hosts: Set[str] = set()
    servers = (((config.get("apps") or {}).get("http") or {}).get("servers") or {})
    for server in servers.values():
        for route in server.get("routes") or []:
            for matcher in route.get("match") or []:
                for host in matcher.get("host") or []:
                    domain = normalize_domain(host)
                    if domain:
                        hosts.add(domain)
    return hosts


def _host_rows(db) -> list:
    from app.db import models as db_models

    return (
        db.query(db_models.ProxyHost)
        .join(db_models.ProxyInbound)
        .order_by(db_models.ProxyHost.id)
        .all()
    )


def _rows_by_tag(db) -> Dict[str, list]:
    grouped: Dict[str, list] = defaultdict(list)
    for row in _host_rows(db):
        grouped[row.inbound_tag].append(row)
    return grouped


def _first_domain(values: Iterable[Optional[str]]) -> Optional[str]:
    for value in values:
        domains = split_domains(value)
        if domains:
            return domains[0]
    return None


def _most_common_domain(rows: list) -> Optional[str]:
    counter: Counter = Counter()
    for row in rows:
        if row.is_disabled:
            continue
        for value in (row.address, row.sni, row.host):
            for domain in split_domains(value):
                counter[domain] += 1
    return counter.most_common(1)[0][0] if counter else None


def _core_domain(raw: dict) -> Optional[str]:
    stream = raw.get("streamSettings") or {}
    network = stream.get("network") or "tcp"
    settings = stream.get(f"{network}Settings") or {}
    candidates: List[Optional[str]] = []
    if network == "ws":
        candidates.extend([settings.get("host"), (settings.get("headers") or {}).get("Host")])
    elif network in {"httpupgrade", "xhttp", "splithttp"}:
        candidates.append(settings.get("host"))
    elif network in {"grpc", "gun"}:
        candidates.append(settings.get("authority"))
    elif network in {"http", "h2", "h3"}:
        http_settings = stream.get("httpSettings") or {}
        host = http_settings.get("host") or http_settings.get("Host")
        if isinstance(host, list):
            candidates.extend(host)
        else:
            candidates.append(host)
    elif network in {"tcp", "raw"}:
        request = ((settings.get("header") or {}).get("request") or {})
        host = (request.get("headers") or {}).get("Host")
        if isinstance(host, list):
            candidates.extend(host)
        else:
            candidates.append(host)
    security = stream.get("security")
    security_settings = stream.get(f"{security}Settings") or {} if security else {}
    if security == "reality":
        candidates.extend(security_settings.get("serverNames") or [])
    elif security == "tls":
        candidates.append(security_settings.get("serverName"))
    return _first_domain(candidates)


def _listen_host(raw: dict) -> str:
    listen = raw.get("listen", "")
    if isinstance(listen, dict):
        listen = listen.get("address", "")
    listen = str(listen or "").strip("[]")
    if listen in {"", "0.0.0.0", "::"}:
        return "127.0.0.1"
    return listen


def _inbound_infos(db, xray_module, state: dict) -> List[dict]:
    rows_by_tag = _rows_by_tag(db)
    state_domains = state.get("inbound_domains") or {}
    infos = []
    for settings in xray_module.config.inbounds:
        if settings.get("protocol") == "ssh" or settings.get("tag") == "SSH":
            continue
        tag = settings["tag"]
        raw = xray_module.config.get_inbound(tag) or {}
        rows = rows_by_tag.get(tag, [])
        host_domain = _most_common_domain(rows)
        core_domain = _core_domain(raw)
        domain = normalize_domain(state_domains.get(tag)) or host_domain or core_domain or ""
        path = settings.get("path") or ""
        if not path:
            for row in rows:
                if row.path:
                    path = row.path
                    break
        network = settings.get("network") or "tcp"
        if network in {"grpc", "gun"} and path and not path.startswith("/"):
            path = f"/{path}"
        port = settings.get("port")
        infos.append(
            {
                "tag": tag,
                "protocol": settings.get("protocol") or "",
                "network": network,
                "tls": settings.get("tls") or "none",
                "path": path,
                "port": port,
                "listen": _listen_host(raw),
                "upstream": f"{_listen_host(raw)}:{port}" if port else "",
                "domain": domain,
                "host_domain": host_domain,
                "core_domain": core_domain,
                "caddy_managed": bool(network in _HTTP_NETWORKS and path and port),
            }
        )
    return infos


def _current_domains(db, xray_module) -> dict:
    state = load_manager_state()
    rows_by_tag = _rows_by_tag(db)
    panel_domain = (
        normalize_domain(state.get("panel_domain"))
        or normalize_domain(DOMAIN_PANEL_DOMAIN)
        or normalize_domain(XRAY_SUBSCRIPTION_URL_PREFIX)
        or ""
    )
    ssh_domain = (
        normalize_domain(state.get("ssh_domain"))
        or _most_common_domain(rows_by_tag.get("SSH", []))
        or ""
    )
    inbounds = _inbound_infos(db, xray_module, state)
    return {
        "state": state,
        "panel_domain": panel_domain,
        "panel_alias_domain": normalize_domain(state.get("panel_alias_domain")),
        "ssh_domain": ssh_domain,
        "inbounds": inbounds,
        "inbound_domains": {item["tag"]: item["domain"] for item in inbounds},
    }


def _all_domains(panel: str, alias: Optional[str], ssh: str, inbound_domains: dict) -> Set[str]:
    domains = {panel, ssh, alias or ""}
    domains.update(inbound_domains.values())
    return {domain for domain in domains if domain}


def manager_status(db, xray_module) -> dict:
    current = _current_domains(db, xray_module)
    warnings: List[str] = []
    caddy_available = False
    caddy_hosts: Set[str] = set()
    try:
        caddy_hosts = _caddy_route_hosts(_get_caddy_config())
        caddy_available = True
    except Exception as err:
        warnings.append(f"Caddy admin API tidak tersedia: {err}")

    for item in current["inbounds"]:
        if item["host_domain"] and item["core_domain"] and item["host_domain"] != item["core_domain"]:
            warnings.append(
                f"{item['tag']}: Host Settings memakai {item['host_domain']}, "
                f"Core Configuration memakai {item['core_domain']}."
            )
        if caddy_available and item["caddy_managed"] and item["domain"] not in caddy_hosts:
            warnings.append(f"{item['tag']}: route Caddy untuk {item['domain']} belum ada.")
    for label, domain in (("Panel", current["panel_domain"]), ("SSH", current["ssh_domain"])):
        if caddy_available and domain and domain not in caddy_hosts:
            warnings.append(f"{label}: route Caddy untuk {domain} belum ada.")

    unique_domains = _all_domains(
        current["panel_domain"],
        current["panel_alias_domain"],
        current["ssh_domain"],
        current["inbound_domains"],
    )
    return {
        "panel_domain": current["panel_domain"],
        "panel_alias_domain": current["panel_alias_domain"],
        "ssh_domain": current["ssh_domain"],
        "inbounds": current["inbounds"],
        "dns_addresses": {domain: dns_addresses(domain) for domain in sorted(unique_domains)},
        "caddy_available": caddy_available,
        "warnings": warnings,
        "updated_at": current["state"].get("updated_at"),
        "last_result": current["state"].get("last_result"),
    }


def _desired_domains(current: dict, payload: dict) -> dict:
    panel = normalize_domain(payload.get("panel_domain") or current["panel_domain"])
    ssh = normalize_domain(payload.get("ssh_domain") or current["ssh_domain"])
    requested = payload.get("inbound_domains") or {}
    if not isinstance(requested, dict):
        raise DomainManagerError("inbound_domains harus berupa object")
    known_tags = {item["tag"] for item in current["inbounds"]}
    unknown = sorted(set(requested) - known_tags)
    if unknown:
        raise DomainManagerError(f"Inbound tidak dikenal: {', '.join(unknown)}")
    inbound_domains = {}
    for item in current["inbounds"]:
        inbound_domains[item["tag"]] = normalize_domain(
            requested.get(item["tag"]) or item["domain"]
        )
    keep_alias = payload.get("keep_panel_alias", True)
    alias = None
    if keep_alias:
        if current["panel_domain"] and current["panel_domain"] != panel:
            alias = current["panel_domain"]
        elif current["panel_alias_domain"] and current["panel_alias_domain"] != panel:
            alias = current["panel_alias_domain"]
    return {
        "panel_domain": panel,
        "panel_alias_domain": alias,
        "ssh_domain": ssh,
        "inbound_domains": inbound_domains,
    }


def _validate(db, xray_module, payload: dict) -> dict:
    current = _current_domains(db, xray_module)
    desired = _desired_domains(current, payload)
    errors: List[str] = []
    warnings: List[str] = []
    changes: List[str] = []

    if not desired["panel_domain"]:
        errors.append("Panel domain wajib diisi dengan domain yang valid.")
    if not desired["ssh_domain"]:
        errors.append("SSH domain wajib diisi dengan domain yang valid.")
    for item in current["inbounds"]:
        if not desired["inbound_domains"].get(item["tag"]):
            errors.append(f"Domain {item['tag']} wajib diisi dengan domain yang valid.")

    panel = desired["panel_domain"]
    if panel and panel == desired["ssh_domain"]:
        errors.append("Panel domain tidak boleh sama dengan SSH domain.")
    for item in current["inbounds"]:
        if panel and panel == desired["inbound_domains"].get(item["tag"]):
            errors.append(f"Panel domain tidak boleh sama dengan domain {item['tag']}.")

    # Same domain + same HTTP path would make Caddy routing ambiguous.
    path_owners: Dict[tuple, str] = {}
    for item in current["inbounds"]:
        if not item["caddy_managed"]:
            continue
        key = (desired["inbound_domains"].get(item["tag"]), item["path"].rstrip("*"))
        owner = path_owners.get(key)
        if owner and owner != item["tag"]:
            errors.append(
                f"{owner} dan {item['tag']} memakai domain dan path yang sama ({key[0]}{key[1]})."
            )
        path_owners[key] = item["tag"]

    if current["panel_domain"] != panel:
        changes.append(f"Panel: {current['panel_domain'] or '-'} -> {panel or '-'}")
    if current["ssh_domain"] != desired["ssh_domain"]:
        changes.append(f"SSH: {current['ssh_domain'] or '-'} -> {desired['ssh_domain'] or '-'}")
    for item in current["inbounds"]:
        new_domain = desired["inbound_domains"].get(item["tag"])
        if item["domain"] != new_domain:
            changes.append(f"{item['tag']}: {item['domain'] or '-'} -> {new_domain or '-'}")

    desired_domains = _all_domains(
        panel or "",
        desired["panel_alias_domain"],
        desired["ssh_domain"] or "",
        {tag: domain or "" for tag, domain in desired["inbound_domains"].items()},
    )
    old_domains = _all_domains(
        current["panel_domain"],
        current["panel_alias_domain"],
        current["ssh_domain"],
        current["inbound_domains"],
    )
    old_domains.update(
        domain
        for domain in (normalize_domain(item) for item in current["state"].get("previous_domains") or [])
        if domain
    )

    dns = {domain: dns_addresses(domain) for domain in sorted(desired_domains)}
    current_panel_addresses = set(dns_addresses(current["panel_domain"])) if current["panel_domain"] else set()
    for domain in sorted(desired_domains - old_domains):
        if not dns.get(domain):
            errors.append(
                f"DNS {domain} belum resolve. Buat record A/AAAA ke VPS ini dulu, lalu coba lagi."
            )
        elif current_panel_addresses and not (set(dns[domain]) & current_panel_addresses):
            warnings.append(
                f"DNS {domain} resolve ke {', '.join(dns[domain])}, berbeda dari panel saat ini. "
                "Pastikan domain memang mengarah ke VPS ini."
            )

    caddy_config = None
    try:
        caddy_config = _get_caddy_config()
        unmanaged = (_caddy_route_hosts(caddy_config) & desired_domains) - old_domains
        for domain in sorted(unmanaged):
            errors.append(
                f"Domain {domain} sudah dipakai route Caddy lain yang tidak dikelola Domain Manager."
            )
    except Exception as err:
        message = f"Caddy admin API tidak tersedia: {err}"
        if changes:
            errors.append(message)
        else:
            warnings.append(message)

    if desired["panel_alias_domain"]:
        warnings.append(
            f"Domain panel lama {desired['panel_alias_domain']} tetap dipertahankan sebagai alias."
        )
    if not changes:
        warnings.append("Tidak ada domain yang berubah; Apply akan menyinkronkan Host Settings, Core Configuration, dan Caddy.")

    return {
        "current": current,
        "desired": desired,
        "changes": changes,
        "warnings": warnings,
        "errors": errors,
        "dns_addresses": dns,
        "old_domains": old_domains,
        "caddy_config": caddy_config,
    }


def preview_domains(db, xray_module, payload: dict) -> dict:
    result = _validate(db, xray_module, payload)
    desired = result["desired"]
    return {
        "panel_domain": desired["panel_domain"] or "",
        "panel_alias_domain": desired["panel_alias_domain"],
        "ssh_domain": desired["ssh_domain"] or "",
        "inbound_domains": desired["inbound_domains"],
        "changes": result["changes"],
        "warnings": result["warnings"],
        "errors": result["errors"],
        "dns_addresses": result["dns_addresses"],
        "can_apply": not result["errors"],
    }


def _reverse_proxy(upstream: str) -> dict:
    return {"handler": "reverse_proxy", "upstreams": [{"dial": upstream}]}


def _managed_route(hosts: List[str], group: dict) -> dict:
    subroutes = []
    for path, upstream in sorted(group.get("xray") or [], key=lambda item: len(item[0]), reverse=True):
        match_path = path if path.endswith("*") else f"{path}*"
        subroutes.append(
            {
                "match": [{"path": [match_path]}],
                "handle": [_reverse_proxy(upstream)],
            }
        )
    if group.get("ssh"):
        fallback = _reverse_proxy(DOMAIN_SSH_UPSTREAM)
    elif group.get("panel"):
        fallback = _reverse_proxy(DOMAIN_PANEL_UPSTREAM)
    else:
        fallback = {
            "handler": "static_response",
            "body": "Bvpn Xray",
            "status_code": 200,
        }
    subroutes.append({"handle": [fallback]})
    return {
        "match": [{"host": hosts}],
        "handle": [{"handler": "subroute", "routes": subroutes}],
        "terminal": True,
    }


def _find_server(servers: dict, listen: str) -> dict:
    for server in servers.values():
        if listen in (server.get("listen") or []):
            return server
    name = f"bvpn-{listen.strip(':')}"
    suffix = 1
    while name in servers:
        suffix += 1
        name = f"bvpn-{listen.strip(':')}-{suffix}"
    servers[name] = {"listen": [listen], "routes": []}
    return servers[name]


def transform_caddy_config(config: dict, desired: dict, inbounds: List[dict], old_domains: Set[str]) -> dict:
    """Return a Caddy config with only Domain Manager routes replaced."""
    result = copy.deepcopy(config)
    apps = result.setdefault("apps", {})
    http = apps.setdefault("http", {})
    servers = http.setdefault("servers", {})

    desired_domains = _all_domains(
        desired["panel_domain"],
        desired["panel_alias_domain"],
        desired["ssh_domain"],
        desired["inbound_domains"],
    )
    remove_domains = set(old_domains) | desired_domains

    groups_443: Dict[str, dict] = defaultdict(lambda: {"xray": []})
    groups_80: Dict[str, dict] = defaultdict(lambda: {"xray": []})
    groups_443[desired["panel_domain"]]["panel"] = True
    groups_443[desired["ssh_domain"]]["ssh"] = True
    groups_80[desired["ssh_domain"]]["ssh"] = True
    for item in inbounds:
        if not item["caddy_managed"]:
            continue
        domain = desired["inbound_domains"][item["tag"]]
        groups_443[domain]["xray"].append((item["path"], item["upstream"]))
        groups_80[domain]["xray"].append((item["path"], item["upstream"]))

    for listen, groups in ((":443", groups_443), (":80", groups_80)):
        server = _find_server(servers, listen)
        kept_routes = []
        for route in server.get("routes") or []:
            hosts = {
                domain
                for matcher in route.get("match") or []
                for domain in (normalize_domain(host) for host in matcher.get("host") or [])
                if domain
            }
            if hosts & remove_domains:
                continue
            kept_routes.append(route)
        managed_routes = []
        for domain in sorted(groups):
            hosts = [domain]
            if listen == ":443" and domain == desired["panel_domain"] and desired["panel_alias_domain"]:
                hosts.append(desired["panel_alias_domain"])
            managed_routes.append(_managed_route(hosts, groups[domain]))
        server["routes"] = managed_routes + kept_routes
        logs = server.get("logs")
        if isinstance(logs, dict) and isinstance(logs.get("skip_hosts"), list):
            skip_hosts = [host for host in logs["skip_hosts"] if normalize_domain(host) not in remove_domains]
            for domain in sorted(desired_domains):
                if domain not in skip_hosts:
                    skip_hosts.append(domain)
            logs["skip_hosts"] = skip_hosts
    return result


def patch_core_config(payload: dict, inbound_domains: Dict[str, str]) -> dict:
    """Patch only domain-bearing fields of known Xray inbounds."""
    result = copy.deepcopy(payload)
    for inbound in result.get("inbounds") or []:
        tag = inbound.get("tag")
        if tag not in inbound_domains:
            continue
        domain = inbound_domains[tag]
        stream = inbound.setdefault("streamSettings", {})
        network = stream.get("network") or "tcp"
        settings = stream.setdefault(f"{network}Settings", {})
        if network == "ws":
            headers = settings.setdefault("headers", {})
            headers["Host"] = domain
            if "host" in settings:
                settings["host"] = domain
        elif network in {"httpupgrade", "xhttp", "splithttp"}:
            settings["host"] = domain
        elif network in {"grpc", "gun"}:
            if settings.get("authority"):
                settings["authority"] = domain
        elif network in {"http", "h2", "h3"}:
            http_settings = stream.setdefault("httpSettings", {})
            http_settings["host"] = [domain]
        elif network in {"tcp", "raw"}:
            header = settings.get("header") or {}
            request = header.get("request") or {}
            headers = request.get("headers") or {}
            if "Host" in headers:
                headers["Host"] = [domain]
        security = stream.get("security")
        if security == "reality":
            reality = stream.setdefault("realitySettings", {})
            reality["serverNames"] = [domain]
        elif security == "tls":
            tls = stream.setdefault("tlsSettings", {})
            if "serverName" in tls:
                tls["serverName"] = domain
    return result


def _replace_domain_value(value: Optional[str], old_domain: str, new_domain: str) -> Optional[str]:
    if not value:
        return value
    parts = [part.strip() for part in str(value).split(",")]
    replaced = [new_domain if normalize_domain(part) == old_domain else part for part in parts]
    return ",".join(replaced)


def _row_matches_domain(row, old_domain: str) -> bool:
    return any(
        old_domain in split_domains(value)
        for value in (row.address, row.sni, row.host)
    )


def _update_host_rows(db, current: dict, desired: dict) -> List[int]:
    """Update matching Host Settings rows; return IDs of rows created."""
    from app.db import models as db_models
    from app.models.proxy import ProxyHostALPN, ProxyHostFingerprint, ProxyHostSecurity

    rows_by_tag = _rows_by_tag(db)
    created_ids: List[int] = []

    def ensure_inbound(tag: str):
        inbound = db.query(db_models.ProxyInbound).filter(db_models.ProxyInbound.tag == tag).first()
        if not inbound:
            inbound = db_models.ProxyInbound(tag=tag)
            db.add(inbound)
            db.flush()
        return inbound

    def create_host(tag: str, remark: str, domain: str, port: int, security: str, path: Optional[str], sni: Optional[str], host: Optional[str]):
        row = db_models.ProxyHost(
            remark=remark,
            address=domain,
            port=port,
            path=path,
            sni=sni,
            host=host,
            security=ProxyHostSecurity(security),
            alpn=ProxyHostALPN.none,
            fingerprint=ProxyHostFingerprint.none,
            inbound=ensure_inbound(tag),
            is_disabled=False,
            mux_enable=False,
            use_sni_as_host=False,
        )
        db.add(row)
        db.flush()
        created_ids.append(row.id)
        return row

    # SSH hosts: address is the managed field; keep custom SNI/Host values.
    ssh_rows = rows_by_tag.get("SSH", [])
    matched_ssh = [row for row in ssh_rows if _row_matches_domain(row, current["ssh_domain"])]
    if matched_ssh:
        for row in matched_ssh:
            row.address = _replace_domain_value(row.address, current["ssh_domain"], desired["ssh_domain"])
            row.sni = _replace_domain_value(row.sni, current["ssh_domain"], desired["ssh_domain"])
            row.host = _replace_domain_value(row.host, current["ssh_domain"], desired["ssh_domain"])
    elif not ssh_rows:
        create_host("SSH", "SSH WS", desired["ssh_domain"], 8880, "inbound_default", None, None, None)
        create_host("SSH", "SSH WS TLS", desired["ssh_domain"], 443, "tls", None, None, None)
        create_host("SSH", "SSH WS NTLS", desired["ssh_domain"], 80, "none", None, None, None)

    for item in current["inbounds"]:
        tag = item["tag"]
        old_domain = item["domain"]
        new_domain = desired["inbound_domains"][tag]
        rows = rows_by_tag.get(tag, [])
        matched = [row for row in rows if old_domain and _row_matches_domain(row, old_domain)]
        if matched:
            for row in matched:
                row.address = _replace_domain_value(row.address, old_domain, new_domain)
                row.sni = _replace_domain_value(row.sni, old_domain, new_domain)
                row.host = _replace_domain_value(row.host, old_domain, new_domain)
                if item["network"] in _HTTP_NETWORKS:
                    if not row.sni and str(getattr(row.security, "value", row.security)) == "tls":
                        row.sni = new_domain
                    if not row.host:
                        row.host = new_domain
            continue
        if rows:
            # Existing rows are custom/bug-host entries.  Add one managed row
            # instead of overwriting operator-defined hosts.
            if item["caddy_managed"]:
                create_host(tag, f"{tag} TLS", new_domain, 443, "tls", item["path"], new_domain, new_domain)
                create_host(tag, f"{tag} NTLS", new_domain, 80, "none", item["path"], new_domain, new_domain)
            else:
                security = "tls" if item["tls"] in {"tls", "reality"} else "none"
                create_host(tag, tag, new_domain, item["port"], security, item["path"] or None, new_domain, new_domain)
        else:
            if item["caddy_managed"]:
                create_host(tag, f"{tag} TLS", new_domain, 443, "tls", item["path"], new_domain, new_domain)
                create_host(tag, f"{tag} NTLS", new_domain, 80, "none", item["path"], new_domain, new_domain)
            else:
                security = "tls" if item["tls"] in {"tls", "reality"} else "none"
                create_host(tag, tag, new_domain, item["port"], security, item["path"] or None, new_domain, new_domain)
    db.commit()
    return created_ids


def _snapshot_hosts(db) -> Dict[int, dict]:
    snapshot = {}
    for row in _host_rows(db):
        snapshot[row.id] = {
            "remark": row.remark,
            "address": row.address,
            "port": row.port,
            "path": row.path,
            "sni": row.sni,
            "host": row.host,
            "security": row.security,
            "alpn": row.alpn,
            "fingerprint": row.fingerprint,
            "inbound_tag": row.inbound_tag,
            "allowinsecure": row.allowinsecure,
            "is_disabled": row.is_disabled,
            "mux_enable": row.mux_enable,
            "fragment_setting": row.fragment_setting,
            "noise_setting": row.noise_setting,
            "random_user_agent": row.random_user_agent,
            "use_sni_as_host": row.use_sni_as_host,
        }
    return snapshot


def _restore_hosts(db, snapshot: Dict[int, dict], created_ids: List[int]) -> None:
    from app.db import models as db_models

    if created_ids:
        db.query(db_models.ProxyHost).filter(db_models.ProxyHost.id.in_(created_ids)).delete(
            synchronize_session=False
        )
    for row in _host_rows(db):
        values = snapshot.get(row.id)
        if not values:
            continue
        for key, value in values.items():
            setattr(row, key, value)
    db.commit()


def _restart_xray(xray_module) -> None:
    startup_config = xray_module.config.include_db_users()
    xray_module.core.restart(startup_config)
    for node_id, node in list(xray_module.nodes.items()):
        if node.connected:
            xray_module.operations.restart_node(node_id, startup_config)
    # Core restart is asynchronous at process level; give it a brief chance
    # to fail fast so Apply can roll back instead of reporting false success.
    for _ in range(10):
        if xray_module.core.started:
            return
        time.sleep(0.2)
    raise DomainManagerError("Xray core gagal start setelah perubahan domain")


def apply_domains(db, xray_module, payload: dict) -> dict:
    if not _apply_lock.acquire(blocking=False):
        raise DomainManagerError("Domain Manager sedang menerapkan perubahan lain")
    created_ids: List[int] = []
    host_snapshot = None
    core_path = Path(XRAY_JSON)
    core_bytes = None
    old_xray_config = xray_module.config
    old_state = load_manager_state() if manager_state_exists() else None
    caddy_snapshot = None
    caddy_attempted = False
    try:
        validation = _validate(db, xray_module, payload)
        if validation["errors"]:
            raise DomainManagerError(" ".join(validation["errors"]))
        current = validation["current"]
        desired = validation["desired"]
        caddy_snapshot = validation["caddy_config"] or _get_caddy_config()
        new_caddy_config = transform_caddy_config(
            caddy_snapshot,
            desired,
            current["inbounds"],
            validation["old_domains"],
        )

        core_bytes = core_path.read_bytes()
        core_payload = commentjson.loads(core_bytes.decode("utf-8"))
        new_core_payload = patch_core_config(core_payload, desired["inbound_domains"])
        new_xray_config = xray_module.XRayConfig(
            new_core_payload, api_port=xray_module.config.api_port
        )

        host_snapshot = _snapshot_hosts(db)
        created_ids = _update_host_rows(db, current, desired)

        core_path.write_text(json.dumps(new_core_payload, indent=4), encoding="utf-8")
        xray_module.config = new_xray_config
        _restart_xray(xray_module)
        xray_module.hosts.update()

        previous_domains = sorted(
            _all_domains(
                current["panel_domain"],
                current["panel_alias_domain"],
                current["ssh_domain"],
                current["inbound_domains"],
            )
        )
        new_state = {
            "panel_domain": desired["panel_domain"],
            "panel_alias_domain": desired["panel_alias_domain"],
            "ssh_domain": desired["ssh_domain"],
            "inbound_domains": desired["inbound_domains"],
            "previous_domains": previous_domains,
            "updated_at": _utcnow(),
            "last_result": "; ".join(validation["changes"]) or "Domain disinkronkan",
        }
        save_manager_state(new_state)

        caddy_attempted = True
        _load_caddy_config(new_caddy_config)

        return {
            "panel_domain": desired["panel_domain"],
            "panel_alias_domain": desired["panel_alias_domain"],
            "ssh_domain": desired["ssh_domain"],
            "inbound_domains": desired["inbound_domains"],
            "changes": validation["changes"],
            "warnings": validation["warnings"],
            "new_panel_url": f"https://{desired['panel_domain']}/dashboard/",
            "applied_at": new_state["updated_at"],
        }
    except Exception as err:
        rollback_errors = []
        if host_snapshot is not None:
            try:
                _restore_hosts(db, host_snapshot, created_ids)
            except Exception as rollback_err:
                rollback_errors.append(f"Host Settings: {rollback_err}")
        if core_bytes is not None:
            try:
                core_path.write_bytes(core_bytes)
                xray_module.config = old_xray_config
                _restart_xray(xray_module)
                xray_module.hosts.update()
            except Exception as rollback_err:
                rollback_errors.append(f"Xray core: {rollback_err}")
        try:
            save_manager_state(old_state)
        except Exception as rollback_err:
            rollback_errors.append(f"Domain Manager state: {rollback_err}")
        if caddy_attempted and caddy_snapshot is not None:
            try:
                _load_caddy_config(caddy_snapshot)
            except Exception as rollback_err:
                rollback_errors.append(f"Caddy: {rollback_err}")
        if rollback_errors:
            raise DomainManagerError(
                f"{err} Rollback sebagian gagal: {'; '.join(rollback_errors)}"
            ) from err
        if isinstance(err, DomainManagerError):
            raise
        raise DomainManagerError(str(err)) from err
    finally:
        _apply_lock.release()


def ensure_caddy_routes(db, xray_module) -> bool:
    """Re-apply managed Caddy routes after a Caddy restart.

    Returns True when Caddy was reloaded.  No-op until Domain Manager has
    been applied at least once.
    """
    if not manager_state_exists():
        return False
    if not _apply_lock.acquire(blocking=False):
        return False
    try:
        current = _current_domains(db, xray_module)
        desired = {
            "panel_domain": current["panel_domain"],
            "panel_alias_domain": current["panel_alias_domain"],
            "ssh_domain": current["ssh_domain"],
            "inbound_domains": current["inbound_domains"],
        }
        if not desired["panel_domain"] or not desired["ssh_domain"]:
            return False
        if any(not domain for domain in desired["inbound_domains"].values()):
            return False
        old_domains = _all_domains(
            desired["panel_domain"],
            desired["panel_alias_domain"],
            desired["ssh_domain"],
            desired["inbound_domains"],
        )
        old_domains.update(
            domain
            for domain in (
                normalize_domain(item)
                for item in current["state"].get("previous_domains") or []
            )
            if domain
        )
        config = _get_caddy_config()
        transformed = transform_caddy_config(
            config, desired, current["inbounds"], old_domains
        )
        if json.dumps(config, sort_keys=True) == json.dumps(transformed, sort_keys=True):
            return False
        _load_caddy_config(transformed)
        return True
    finally:
        _apply_lock.release()
