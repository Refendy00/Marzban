"""Client for the Go SSH / SSH-WS sidecar service (ssh-server/).

Two responsibilities:

1. Best-effort calls to the sidecar's internal API (POST /kick,
   GET /stats) authenticated with the shared X-SSH-Service-Secret.
   A failure here must NEVER fail the panel operation: log a warning
   and continue. A live SSH session whose user was disabled/deleted
   dies on its next authentication anyway; the kick only makes it
   immediate.

2. SSH password handling: plaintext is never stored. A new password
   is hashed with bcrypt (rounds=12) before it reaches the database;
   a value that is already a bcrypt hash (starts with "$2b$" or
   "$2a$") is passed through untouched, so an update that does not
   change the password keeps the stored hash.
"""

import bcrypt
import requests

from app import logger
from app.models.proxy import ProxyTypes, SSHSettings
from config import SSH_SERVICE_API_URL, SSH_SERVICE_SECRET

_TIMEOUT = 2.0

_secret_warning_logged = False


def _check_secret() -> bool:
    """Return True when the SSH service is configured; warn once when it is not."""
    global _secret_warning_logged
    if SSH_SERVICE_SECRET:
        return True
    if not _secret_warning_logged:
        _secret_warning_logged = True
        logger.warning(
            "SSH service secret is not configured (SSH_SERVICE_SECRET is empty); "
            "SSH kick/stats calls are disabled"
        )
    return False


def is_bcrypt_hash(value: str) -> bool:
    """True when the value already is a bcrypt hash, not a plaintext password."""
    return isinstance(value, str) and (value.startswith("$2b$") or value.startswith("$2a$"))


def hash_ssh_password(plaintext: str) -> str:
    """Hash a new SSH password with bcrypt (rounds=12)."""
    return bcrypt.hashpw(plaintext.encode(), bcrypt.gensalt(rounds=12)).decode()


def prepare_ssh_settings(settings: SSHSettings, existing_hash: str = "") -> bool:
    """Normalize SSH settings before they are stored in the proxies table.

    - New plaintext password (non-empty, not a hash) -> bcrypt hash.
    - Empty password -> keep `existing_hash` (edit without password change).
    - Value that already is a bcrypt hash -> keep as-is (e.g. a settings
      object that round-tripped through the API/Telegram flows).
    - Whitespace-only password -> ValueError (caller turns it into a 400).

    Returns True when the password changed (a new hash was produced),
    False when the stored hash was kept.
    """
    password = settings.password or ""
    if password and not password.strip():
        raise ValueError("SSH password cannot be empty or whitespace only")
    if password and not is_bcrypt_hash(password):
        settings.password = hash_ssh_password(password)
        return True
    if not password and existing_hash:
        settings.password = existing_hash
    return False


def kick_ssh_user(username: str) -> None:
    """Best-effort: ask the Go SSH service to close all sessions of a user.

    Never raises: on any failure only a warning is logged.
    """
    if not _check_secret():
        return
    try:
        response = requests.post(
            f"{SSH_SERVICE_API_URL}/kick",
            params={"username": username},
            headers={"X-SSH-Service-Secret": SSH_SERVICE_SECRET},
            timeout=_TIMEOUT,
        )
        if response.status_code >= 400:
            logger.warning("Failed to kick SSH user %s: HTTP %s", username, response.status_code)
    except Exception:
        logger.warning("Failed to kick SSH user %s", username)


def fetch_ssh_usage_stats() -> dict:
    """GET /stats -> {"username": delta_bytes}. Used by record_ssh_usages."""
    if not _check_secret():
        return {}
    try:
        response = requests.get(
            f"{SSH_SERVICE_API_URL}/stats",
            headers={"X-SSH-Service-Secret": SSH_SERVICE_SECRET},
            timeout=_TIMEOUT,
        )
        if response.status_code >= 400:
            logger.warning("Failed to fetch SSH usage stats: HTTP %s", response.status_code)
            return {}
        stats = response.json()
    except Exception:
        logger.warning("Failed to fetch SSH usage stats")
        return {}
    if not isinstance(stats, dict):
        logger.warning("SSH usage stats are not a JSON object, ignored")
        return {}
    result = {}
    for username, value in stats.items():
        try:
            result[str(username)] = int(value)
        except (TypeError, ValueError):
            logger.warning("Invalid SSH usage stat for user %s, ignored", username)
    return result


def has_ssh_proxy(proxies) -> bool:
    """True when the given proxies collection contains an SSH proxy.

    Accepts a dict keyed by ProxyTypes (pydantic models) or an
    iterable of DB Proxy rows (with a `.type` attribute).
    """
    if isinstance(proxies, dict):
        return ProxyTypes.SSH in proxies
    return any(getattr(p, "type", None) == ProxyTypes.SSH for p in proxies)
