"""Pull per-user SSH byte deltas from the Go SSH service and fold them
into users.used_traffic.

The Go sidecar counts bytes per SSH session and exposes them via
GET /stats as {"username": delta_bytes}; the counters reset on read,
so each delta is added exactly once. Users that do not exist (any
more) are skipped. online_at is touched so the dashboard shows the
user as recently online.
"""

from datetime import datetime

from app import logger, scheduler
from app.db import GetDB
from app.db.models import System, User
from app.utils.analytics import record_user_traffic
from app.utils.ssh_service import fetch_ssh_usage_stats
from config import JOB_RECORD_SSH_USAGES_INTERVAL


def record_ssh_usages():
    stats = fetch_ssh_usage_stats()  # {"username": delta_bytes}
    if not stats:
        return
    try:
        with GetDB() as db:
            users = (
                db.query(User)
                .filter(User.username.in_(list(stats)))
                .all()
            )
            now = datetime.utcnow()
            updated = 0
            total_delta = 0
            analytics_rows = []
            for user in users:
                value = stats.get(user.username, 0)
                if value <= 0:
                    continue
                user.used_traffic = (user.used_traffic or 0) + value
                user.online_at = now
                total_delta += value
                analytics_rows.append((user.id, value))
                updated += 1
            if updated:
                system = db.query(System).first()
                if system:
                    system.downlink = (system.downlink or 0) + total_delta
                db.commit()
            if analytics_rows:
                try:
                    record_user_traffic("ssh", analytics_rows)
                except Exception:
                    logger.exception("Failed to record SSH analytics")
    except Exception:
        logger.exception("Failed to record SSH usages")


scheduler.add_job(
    record_ssh_usages,
    "interval",
    seconds=JOB_RECORD_SSH_USAGES_INTERVAL,
    coalesce=True,
    max_instances=1,
)
