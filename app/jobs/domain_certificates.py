"""Monthly TLS certificate check for configured Bvpn domains.

Caddy already renews managed certificates automatically. This job is the
panel-visible monthly safety check requested by the operator: it checks all
configured domains and asks Caddy to reload only when a certificate is due.
A delayed startup check covers a panel that was offline on the first day of
the month.
"""

from datetime import datetime, timedelta, timezone

from app import logger, scheduler, xray
from app.db import GetDB
from app.utils.domain_certificates import auto_renew_due, load_state
from app.utils.domain_manager import ensure_caddy_routes


def check_domain_certificates():
    try:
        with GetDB() as db:
            result = auto_renew_due(db)
        if result:
            logger.info(
                "Domain certificate monthly check finished: %s",
                ", ".join(
                    f"{item['domain']}={item['status']}"
                    for item in result["results"]
                )
                or "no configured domains",
            )
    except Exception:
        logger.exception("Failed to check domain certificates")


def _startup_check_if_stale():
    state = load_state()
    if not state.get("auto_renew"):
        return
    last_check = state.get("last_check_at")
    if last_check:
        try:
            parsed = datetime.fromisoformat(last_check)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            if datetime.now(timezone.utc) - parsed < timedelta(days=31):
                return
        except ValueError:
            pass
    check_domain_certificates()


def ensure_domain_manager_routes():
    try:
        with GetDB() as db:
            if ensure_caddy_routes(db, xray):
                logger.info("Domain Manager Caddy routes re-applied")
    except Exception:
        logger.exception("Failed to ensure Domain Manager Caddy routes")


scheduler.add_job(
    ensure_domain_manager_routes,
    "interval",
    minutes=5,
    coalesce=True,
    max_instances=1,
    id="domain_manager_caddy_routes",
    replace_existing=True,
)
scheduler.add_job(
    check_domain_certificates,
    "cron",
    day=1,
    hour=3,
    minute=0,
    coalesce=True,
    max_instances=1,
    id="domain_certificate_monthly_check",
    replace_existing=True,
)
scheduler.add_job(
    _startup_check_if_stale,
    "date",
    run_date=datetime.now(timezone.utc) + timedelta(minutes=2),
    coalesce=True,
    max_instances=1,
    id="domain_certificate_startup_check",
    replace_existing=True,
)
