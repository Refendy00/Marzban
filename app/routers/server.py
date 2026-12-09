import socket
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from app import xray
from app.db import Session, get_db
from app.db import models as db_models
from app.models.admin import Admin
from app.models.server import (
    DomainAutoRenewUpdate,
    DomainCertificatesStatus,
    DomainManagerApplyResponse,
    DomainManagerPreview,
    DomainManagerStatus,
    DomainManagerUpdate,
    DomainRenewRequest,
    DomainRenewResponse,
    ConnectionTestStatus,
    HealthStatus,
    SSHBannerUpdate,
    SSHKickRequest,
    SSHUnblockRequest,
    SSHServerStatus,
    UserActivityAction,
    UserActivityStatus,
    XrayHostSummary,
    XrayInboundStatus,
    XrayNodeSummary,
    XrayOnlineUser,
    XrayServerStatus,
    XrayUnblockRequest,
)
from app.utils import responses
from app.utils.domain_certificates import (
    domain_status,
    normalize_domain,
    renew_certificates,
    set_auto_renew,
)
from app.utils.domain_manager import (
    DomainManagerError,
    apply_domains,
    manager_status,
    preview_domains,
)
from app.utils.health import health_status, test_connections, user_activity
from app.utils.ssh_service import (
    fetch_ssh_server_status,
    kick_ssh_user_result,
    unblock_ssh_ip,
    update_ssh_banner,
)
from app.utils.xray_online import active_ips as xray_active_ips, blocked_until as xray_blocked_until, lock as xray_online_lock, online_snapshot

router = APIRouter(tags=["Server"], prefix="/api", responses={401: responses._401})


@router.get(
    "/ssh-server",
    response_model=SSHServerStatus,
    responses={403: responses._403},
)
def get_ssh_server(admin: Admin = Depends(Admin.check_sudo_admin)):
    """Return SSH sidecar status, listeners, sessions, auth blocks, and banner."""
    data = fetch_ssh_server_status()
    if not data:
        return SSHServerStatus(
            online=False,
            status="offline",
            error="SSH service tidak merespons internal API",
        )

    started_at = data.get("started_at")
    if isinstance(started_at, str) and started_at.startswith("0001-"):
        started_at = None
    return SSHServerStatus(
        online=True,
        status=str(data.get("status") or "ok"),
        started_at=started_at,
        uptime_seconds=int(data.get("uptime_seconds") or 0),
        listeners=data.get("listeners") or {},
        auth=data.get("auth") or {},
        banner=data.get("banner") or "",
        sessions=data.get("sessions") or {},
        cooldown=data.get("cooldown") or {},
    )


@router.post("/ssh-server/kick", responses={403: responses._403})
def kick_ssh_server_user(
    payload: SSHKickRequest,
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Close every live SSH session belonging to one user."""
    result = kick_ssh_user_result(payload.username)
    if result is None:
        raise HTTPException(status_code=503, detail="SSH service tidak merespons")
    return result


@router.post("/ssh-server/unblock", responses={403: responses._403})
def unblock_ssh_server_ip(
    payload: SSHUnblockRequest,
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Clear an SSH user's IP-limit cooldown or remove an IP from auth blocklist."""
    if not payload.username and not payload.ip:
        raise HTTPException(status_code=400, detail="username atau ip wajib diisi")
    result = unblock_ssh_ip(ip=payload.ip, username=payload.username)
    if result is None:
        raise HTTPException(status_code=503, detail="SSH service tidak merespons")
    return result


@router.put("/ssh-server/banner", responses={403: responses._403})
def put_ssh_server_banner(
    payload: SSHBannerUpdate,
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Replace the SSH pre-auth banner; it applies to new connections."""
    result = update_ssh_banner(payload.banner)
    if result is None:
        raise HTTPException(status_code=503, detail="SSH service tidak merespons")
    return result


def _listen_address(raw_inbound: dict) -> str:
    listen = raw_inbound.get("listen", "")
    if isinstance(listen, dict):
        listen = listen.get("address", "")
    return str(listen or "")


def _check_inbound(listen: str, port: Optional[int]) -> tuple[bool, Optional[int], Optional[str]]:
    if not xray.core.started:
        return False, None, "Xray core is stopped"
    if not port:
        return False, None, "Inbound port is not configured"

    host = listen.strip("[]")
    if host in ("", "0.0.0.0", "::"):
        host = "127.0.0.1"
    started = time.monotonic()
    try:
        with socket.create_connection((host, int(port)), timeout=0.35):
            latency_ms = int((time.monotonic() - started) * 1000)
        return True, latency_ms, None
    except OSError as err:
        return False, None, str(err)


@router.get(
    "/xray-server",
    response_model=XrayServerStatus,
    responses={403: responses._403},
)
def get_xray_server(
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Return Xray core, inbound health, online IPs, DNS/routing, and nodes."""
    hosts_by_tag = {}
    host_rows = (
        db.query(db_models.ProxyHost)
        .join(db_models.ProxyInbound)
        .order_by(db_models.ProxyHost.id)
        .all()
    )
    for host in host_rows:
        hosts_by_tag.setdefault(host.inbound.tag, []).append(
            XrayHostSummary(
                remark=host.remark,
                address=host.address,
                port=host.port,
                security=getattr(host.security, "value", str(host.security)),
                path=host.path,
                sni=host.sni,
                is_disabled=bool(host.is_disabled),
            )
        )

    inbounds = []
    for settings in xray.config.inbounds:
        raw = xray.config.get_inbound(settings["tag"]) or {}
        listen = _listen_address(raw)
        port = settings.get("port")
        reachable, latency_ms, error = _check_inbound(listen, port)
        inbounds.append(
            XrayInboundStatus(
                tag=settings["tag"],
                protocol=settings["protocol"],
                listen=listen,
                port=port,
                network=settings.get("network") or "tcp",
                tls=settings.get("tls") or "none",
                path=settings.get("path") or "",
                reachable=reachable,
                latency_ms=latency_ms,
                error=error,
                hosts=hosts_by_tag.get(settings["tag"], []),
            )
        )

    online = [XrayOnlineUser(**item) for item in online_snapshot()]
    missing_username_ids = [item.user_id for item in online if not item.username]
    if missing_username_ids:
        usernames = {
            user.id: user.username
            for user in db.query(db_models.User)
            .filter(db_models.User.id.in_(missing_username_ids))
            .all()
        }
        for item in online:
            if not item.username:
                item.username = usernames.get(item.user_id, f"user-{item.user_id}")

    dns_servers = []
    for server in (xray.config.get("dns") or {}).get("servers") or []:
        if isinstance(server, str):
            dns_servers.append(server)
        elif isinstance(server, dict) and server.get("address"):
            dns_servers.append(str(server["address"]))

    routing = xray.config.get("routing") or {}
    outbounds = [
        {
            "tag": str(outbound.get("tag") or ""),
            "protocol": str(outbound.get("protocol") or ""),
        }
        for outbound in xray.config.get("outbounds") or []
        if isinstance(outbound, dict)
    ]

    nodes = [
        XrayNodeSummary(
            id=node.id,
            name=node.name,
            address=node.address,
            port=node.port,
            status=getattr(node.status, "value", str(node.status)),
            xray_version=node.xray_version,
            message=node.message,
        )
        for node in db.query(db_models.Node).order_by(db_models.Node.id).all()
    ]

    return XrayServerStatus(
        online=bool(xray.core.started),
        version=xray.core.version,
        restarting=bool(getattr(xray.core, "restarting", False)),
        inbounds=inbounds,
        online_users=online,
        online_user_count=sum(1 for item in online if item.ip_count > 0),
        online_ip_count=sum(item.ip_count for item in online),
        cooldown_user_count=sum(
            1 for item in online if item.cooldown_remaining_seconds > 0
        ),
        dns_servers=dns_servers,
        routing_domain_strategy=routing.get("domainStrategy"),
        routing_rule_count=len(routing.get("rules") or []),
        outbounds=outbounds,
        nodes=nodes,
    )



@router.post("/xray-server/unblock", responses={403: responses._403, 404: responses._404})
def unblock_xray_server_user(
    payload: XrayUnblockRequest,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Clear an Xray user's IP-limit cooldown and restore them to Xray immediately."""
    dbuser = None
    if payload.user_id is not None:
        dbuser = db.query(db_models.User).filter(db_models.User.id == payload.user_id).first()
    elif payload.username:
        dbuser = db.query(db_models.User).filter(db_models.User.username == payload.username).first()
    else:
        raise HTTPException(status_code=400, detail="user_id atau username wajib diisi")

    if not dbuser:
        raise HTTPException(status_code=404, detail="User tidak ditemukan")

    email = f"{dbuser.id}.{dbuser.username}"
    with xray_online_lock:
        was_blocked = xray_blocked_until.pop(dbuser.id, None) is not None
        xray_active_ips.pop(email, None)

    status_val = getattr(dbuser.status, "value", str(dbuser.status))
    if xray.core.started and status_val == "active":
        xray.operations.add_user(dbuser)

    return {"user_id": dbuser.id, "username": dbuser.username, "unblocked": was_blocked}


@router.get(
    "/domain-certificates",
    response_model=DomainCertificatesStatus,
    responses={403: responses._403},
)
def get_domain_certificates(
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Return configured domains and the TLS certificate each one serves."""
    return domain_status(db)


@router.post(
    "/domain-certificates/renew",
    response_model=DomainRenewResponse,
    responses={403: responses._403, 404: responses._404, 409: responses._409},
)
def renew_domain_certificates(
    payload: DomainRenewRequest,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Renew due certificates for all configured domains or one domain."""
    domain = normalize_domain(payload.domain) if payload.domain else None
    if payload.domain and not domain:
        raise HTTPException(status_code=400, detail="Domain tidak valid")
    try:
        return renew_certificates(db, domain)
    except LookupError:
        raise HTTPException(
            status_code=404, detail="Domain tidak ada di Host Settings"
        )
    except RuntimeError as err:
        raise HTTPException(status_code=409, detail=str(err))


@router.put(
    "/domain-certificates/auto-renew",
    responses={403: responses._403},
)
def update_domain_auto_renew(
    payload: DomainAutoRenewUpdate,
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Enable or disable the monthly certificate check."""
    state = set_auto_renew(payload.enabled)
    return {"auto_renew": bool(state["auto_renew"])}


@router.get(
    "/domain-manager",
    response_model=DomainManagerStatus,
    responses={403: responses._403},
)
def get_domain_manager(
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Return panel, SSH, and per-inbound domains for Domain Manager."""
    return manager_status(db, xray)


@router.post(
    "/domain-manager/preview",
    response_model=DomainManagerPreview,
    responses={400: responses._400, 403: responses._403},
)
def preview_domain_manager(
    payload: DomainManagerUpdate,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Validate a domain change without applying it."""
    try:
        return preview_domains(db, xray, payload.model_dump())
    except DomainManagerError as err:
        raise HTTPException(status_code=400, detail=str(err))


@router.post(
    "/domain-manager/apply",
    response_model=DomainManagerApplyResponse,
    responses={403: responses._403, 409: responses._409},
)
def apply_domain_manager(
    payload: DomainManagerUpdate,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Apply domains to Host Settings, Xray core config, and Nginx routes."""
    try:
        return apply_domains(db, xray, payload.model_dump())
    except DomainManagerError as err:
        raise HTTPException(status_code=409, detail=str(err))


@router.get(
    "/health",
    response_model=HealthStatus,
    responses={403: responses._403},
)
def get_health(
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Return server health, analytics, service, user, and security summaries."""
    return health_status(db)


@router.post(
    "/health/test-connections",
    response_model=ConnectionTestStatus,
    responses={403: responses._403},
)
def post_health_connection_tests(
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Test public SSH/Xray WebSocket routes on ports 80 and 443."""
    return test_connections()


@router.get(
    "/user-activity",
    response_model=UserActivityStatus,
    responses={403: responses._403},
)
def get_user_activity(
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Return per-user SSH/Xray activity for the accordion dashboard view."""
    return user_activity(db)


@router.post("/user-activity/kick", responses={403: responses._403, 404: responses._404})
def kick_user_activity(
    payload: UserActivityAction,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Kick SSH sessions and force Xray account re-registration for one user."""
    dbuser = (
        db.query(db_models.User)
        .filter(db_models.User.username == payload.username)
        .first()
    )
    if not dbuser:
        raise HTTPException(status_code=404, detail="User tidak ditemukan")
    ssh_result = kick_ssh_user_result(payload.username) or {"kicked": 0}
    email = f"{dbuser.id}.{dbuser.username}"
    with xray_online_lock:
        xray_active_ips.pop(email, None)
    status_val = getattr(dbuser.status, "value", str(dbuser.status))
    if xray.core.started and status_val == "active":
        xray.operations.remove_user(dbuser)
        xray.operations.add_user(dbuser)
    return {
        "username": payload.username,
        "ssh_kicked": int(ssh_result.get("kicked") or 0),
        "xray_reset": bool(xray.core.started and status_val == "active"),
    }


@router.post("/user-activity/unblock", responses={403: responses._403, 404: responses._404})
def unblock_user_activity(
    payload: UserActivityAction,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    """Clear SSH and Xray cooldowns for one user."""
    dbuser = (
        db.query(db_models.User)
        .filter(db_models.User.username == payload.username)
        .first()
    )
    if not dbuser:
        raise HTTPException(status_code=404, detail="User tidak ditemukan")
    ssh_result = unblock_ssh_ip(username=payload.username) or {"unblocked": False}
    email = f"{dbuser.id}.{dbuser.username}"
    with xray_online_lock:
        xray_unblocked = xray_blocked_until.pop(dbuser.id, None) is not None
        xray_active_ips.pop(email, None)
    status_val = getattr(dbuser.status, "value", str(dbuser.status))
    if xray.core.started and status_val == "active":
        xray.operations.add_user(dbuser)
    return {
        "username": payload.username,
        "ssh_unblocked": bool(ssh_result.get("unblocked")),
        "xray_unblocked": xray_unblocked,
    }
