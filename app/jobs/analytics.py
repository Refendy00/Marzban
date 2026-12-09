"""Periodic online/network snapshots for Health & Analytics."""

from datetime import datetime

from app import logger, scheduler
from app.utils.analytics import (
    cleanup_analytics,
    record_network_snapshot,
    record_online_snapshot,
)
from app.utils.ssh_service import fetch_ssh_server_status
from app.utils.xray_online import online_snapshot


def record_analytics_snapshot():
    try:
        ssh = fetch_ssh_server_status() or {}
        ssh_users = (ssh.get("sessions") or {}).get("users") or []
        ssh_usernames = {item.get("username") for item in ssh_users if item.get("username")}
        ssh_sessions = int((ssh.get("sessions") or {}).get("total") or 0)
        xray = online_snapshot()
        xray_usernames = {
            item.get("username") for item in xray if item.get("ip_count", 0) > 0
        }
        xray_ips = sum(int(item.get("ip_count") or 0) for item in xray)
        record_online_snapshot(
            online_users=len(ssh_usernames | xray_usernames),
            ssh_sessions=ssh_sessions,
            xray_ips=xray_ips,
        )
        record_network_snapshot()
        if datetime.utcnow().minute == 0:
            cleanup_analytics()
    except Exception:
        logger.exception("Failed to record analytics snapshot")


scheduler.add_job(
    record_analytics_snapshot,
    "interval",
    seconds=60,
    coalesce=True,
    max_instances=1,
)
