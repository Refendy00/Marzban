"""Daily local panel backup."""

from app import logger, scheduler
from app.utils.panel_backup import BackupError, create_backup
from config import BACKUP_AUTO


def daily_panel_backup():
    if not BACKUP_AUTO:
        return
    try:
        backup = create_backup()
        logger.info("Daily panel backup created: %s", backup["name"])
    except (BackupError, OSError):
        logger.exception("Failed to create daily panel backup")


scheduler.add_job(
    daily_panel_backup,
    "cron",
    hour=3,
    minute=0,
    coalesce=True,
    max_instances=1,
    id="daily_panel_backup",
    replace_existing=True,
)
