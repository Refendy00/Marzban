import hashlib
import json
import os
import re
import secrets
import sqlite3
import tempfile
import threading
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

import requests

from config import (
    BACKUP_DIR,
    BACKUP_RETENTION,
    GOOGLE_DRIVE_CLIENT_ID,
    GOOGLE_DRIVE_CLIENT_SECRET,
    GOOGLE_DRIVE_REDIRECT_URI,
    SQLALCHEMY_DATABASE_URL,
    XRAY_JSON,
)

BACKUP_NAME_RE = re.compile(r"^bvpn-backup-\d{8}-\d{6}(?:-\d+)?\.zip$")
_ALLOWED_MEMBERS = {
    "manifest.json",
    "db.sqlite3",
    "xray_config.json",
    "domain-manager.json",
    "domain-certificates.json",
    "ssh/banner.txt",
}
_lock = threading.Lock()


class BackupError(RuntimeError):
    pass


def data_dir() -> Path:
    return Path(XRAY_JSON).resolve().parent


def backup_dir() -> Path:
    path = Path(BACKUP_DIR) if BACKUP_DIR else data_dir() / "backups" / "panel"
    path.mkdir(parents=True, exist_ok=True)
    return path


def database_path() -> Path:
    url = SQLALCHEMY_DATABASE_URL
    if not url.startswith("sqlite:///"):
        raise BackupError("Panel backup currently supports SQLite only")
    return Path(url.removeprefix("sqlite:///"))


def _info(path: Path) -> dict:
    stat = path.stat()
    return {
        "name": path.name,
        "created_at": datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat(),
        "size": stat.st_size,
    }


def list_local_backups() -> list[dict]:
    paths = [
        path
        for path in backup_dir().glob("bvpn-backup-*.zip")
        if BACKUP_NAME_RE.match(path.name)
    ]
    return [_info(path) for path in sorted(paths, reverse=True)]


def _prune_local_backups() -> None:
    retention = max(1, BACKUP_RETENTION)
    paths = sorted(backup_dir().glob("bvpn-backup-*.zip"), reverse=True)
    for path in paths[retention:]:
        try:
            path.unlink()
        except OSError:
            pass


def _sqlite_snapshot(source: Path, destination: Path) -> None:
    source_conn = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
    destination_conn = sqlite3.connect(destination)
    try:
        source_conn.backup(destination_conn)
    finally:
        destination_conn.close()
        source_conn.close()


def create_backup() -> dict:
    with _lock:
        directory = backup_dir()
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        path = directory / f"bvpn-backup-{stamp}.zip"
        counter = 1
        while path.exists():
            counter += 1
            path = directory / f"bvpn-backup-{stamp}-{counter}.zip"

        with tempfile.TemporaryDirectory(dir=directory) as temp:
            temp_dir = Path(temp)
            db_snapshot = temp_dir / "db.sqlite3"
            _sqlite_snapshot(database_path(), db_snapshot)

            members: dict[str, Path] = {"db.sqlite3": db_snapshot}
            optional = {
                "xray_config.json": Path(XRAY_JSON),
                "domain-manager.json": data_dir() / "domain-manager.json",
                "domain-certificates.json": data_dir() / "domain-certificates.json",
                "ssh/banner.txt": data_dir() / "ssh" / "banner.txt",
            }
            for name, source in optional.items():
                if source.is_file():
                    members[name] = source

            manifest = {
                "app": "Bvpn",
                "format": 1,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "files": {},
            }
            for name, source in members.items():
                manifest["files"][name] = hashlib.sha256(source.read_bytes()).hexdigest()

            temp_zip = temp_dir / "backup.zip"
            with zipfile.ZipFile(temp_zip, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                archive.writestr("manifest.json", json.dumps(manifest, indent=2))
                for name, source in members.items():
                    archive.write(source, name)
            os.replace(temp_zip, path)
            os.chmod(path, 0o600)

        _prune_local_backups()
        return _info(path)


def local_backup_path(name: str) -> Path:
    if not BACKUP_NAME_RE.match(name):
        raise BackupError("Invalid backup name")
    path = backup_dir() / name
    if not path.is_file():
        raise BackupError("Backup not found")
    return path


def delete_local_backup(name: str) -> None:
    local_backup_path(name).unlink()


def extract_backup(path: Path, destination: Path) -> dict:
    try:
        with zipfile.ZipFile(path) as archive:
            names = set(archive.namelist())
            if not names.issubset(_ALLOWED_MEMBERS):
                raise BackupError("Backup contains unsupported files")
            if "manifest.json" not in names or "db.sqlite3" not in names:
                raise BackupError("Backup is incomplete")
            manifest = json.loads(archive.read("manifest.json"))
            if manifest.get("app") != "Bvpn" or manifest.get("format") != 1:
                raise BackupError("Unsupported backup format")
            for name in names:
                target = destination / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.read(name))
    except (zipfile.BadZipFile, json.JSONDecodeError, KeyError) as err:
        raise BackupError("Invalid backup file") from err

    for name, expected in (manifest.get("files") or {}).items():
        target = destination / name
        if not target.is_file():
            raise BackupError(f"Backup file missing: {name}")
        actual = hashlib.sha256(target.read_bytes()).hexdigest()
        if actual != expected:
            raise BackupError(f"Backup checksum mismatch: {name}")

    conn = sqlite3.connect(f"file:{destination / 'db.sqlite3'}?mode=ro", uri=True)
    try:
        integrity = conn.execute("PRAGMA integrity_check").fetchone()[0]
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
    finally:
        conn.close()
    if integrity != "ok" or not {"users", "admins"}.issubset(tables):
        raise BackupError("Backup database is invalid")
    return manifest


# Google Drive OAuth + API -------------------------------------------------


def _google_state_path() -> Path:
    return data_dir() / "google-drive.json"


def _load_google_state() -> dict:
    try:
        return json.loads(_google_state_path().read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_google_state(state: dict) -> None:
    path = _google_state_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=".google-drive.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(state, file)
        os.chmod(temp_name, 0o600)
        os.replace(temp_name, path)
    except Exception:
        try:
            os.unlink(temp_name)
        except OSError:
            pass
        raise


def _google_oauth_config() -> dict:
    state = _load_google_state()
    return {
        "client_id": GOOGLE_DRIVE_CLIENT_ID or state.get("client_id") or "",
        "client_secret": GOOGLE_DRIVE_CLIENT_SECRET
        or state.get("client_secret")
        or "",
        "redirect_uri": GOOGLE_DRIVE_REDIRECT_URI
        or state.get("redirect_uri")
        or "",
    }


def google_configured() -> bool:
    config = _google_oauth_config()
    return bool(
        config["client_id"] and config["client_secret"] and config["redirect_uri"]
    )


def save_google_oauth_config(
    client_id: str, client_secret: str, redirect_uri: str
) -> dict:
    client_id = client_id.strip()
    client_secret = client_secret.strip()
    redirect_uri = redirect_uri.strip()
    if not client_id or not client_secret or not redirect_uri.startswith("https://"):
        raise BackupError("Client ID, Client Secret, and HTTPS Redirect URI are required")
    state = _load_google_state()
    state.update(
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": redirect_uri,
        }
    )
    _save_google_state(state)
    return google_status()


def google_status() -> dict:
    state = _load_google_state()
    return {
        "configured": google_configured(),
        "connected": bool(state.get("refresh_token")),
        "email": state.get("email"),
        "name": state.get("name"),
        "folder_name": "Bvpn Backups",
        "redirect_uri": _google_oauth_config()["redirect_uri"] or None,
    }


def google_auth_url() -> str:
    if not google_configured():
        raise BackupError("Google Drive OAuth is not configured yet")
    state = secrets.token_urlsafe(32)
    saved = _load_google_state()
    saved["oauth_state"] = state
    saved["oauth_state_created_at"] = datetime.now(timezone.utc).isoformat()
    _save_google_state(saved)
    oauth = _google_oauth_config()
    query = urlencode(
        {
            "client_id": oauth["client_id"],
            "redirect_uri": oauth["redirect_uri"],
            "response_type": "code",
            "scope": "openid email profile https://www.googleapis.com/auth/drive.file",
            "access_type": "offline",
            "prompt": "consent",
            "state": state,
        }
    )
    return f"https://accounts.google.com/o/oauth2/v2/auth?{query}"


def _google_token_request(payload: dict) -> dict:
    response = requests.post(
        "https://oauth2.googleapis.com/token", data=payload, timeout=30
    )
    if response.status_code >= 400:
        raise BackupError(f"Google OAuth failed: HTTP {response.status_code}")
    return response.json()


def google_exchange_code(code: str, state: str) -> dict:
    saved = _load_google_state()
    if not state or not secrets.compare_digest(state, saved.get("oauth_state") or ""):
        raise BackupError("Invalid Google OAuth state")
    oauth = _google_oauth_config()
    token = _google_token_request(
        {
            "code": code,
            "client_id": oauth["client_id"],
            "client_secret": oauth["client_secret"],
            "redirect_uri": oauth["redirect_uri"],
            "grant_type": "authorization_code",
        }
    )
    if not token.get("refresh_token") and not saved.get("refresh_token"):
        raise BackupError("Google did not return a refresh token")
    saved.update(
        {
            "refresh_token": token.get("refresh_token") or saved.get("refresh_token"),
            "access_token": token.get("access_token"),
            "access_token_expires_at": (
                datetime.now(timezone.utc)
                + timedelta(seconds=int(token.get("expires_in") or 3600))
            ).isoformat(),
        }
    )
    saved.pop("oauth_state", None)
    _save_google_state(saved)

    response = requests.get(
        "https://openidconnect.googleapis.com/v1/userinfo",
        headers={"Authorization": f"Bearer {saved['access_token']}"},
        timeout=30,
    )
    if response.ok:
        profile = response.json()
        saved["email"] = profile.get("email")
        saved["name"] = profile.get("name")
        _save_google_state(saved)
    _ensure_google_folder()
    return google_status()


def _google_access_token() -> str:
    state = _load_google_state()
    if not state.get("refresh_token"):
        raise BackupError("Google Drive is not connected")
    expires = state.get("access_token_expires_at")
    if state.get("access_token") and expires:
        try:
            if datetime.fromisoformat(expires) > datetime.now(timezone.utc) + timedelta(
                minutes=2
            ):
                return state["access_token"]
        except ValueError:
            pass
    oauth = _google_oauth_config()
    token = _google_token_request(
        {
            "client_id": oauth["client_id"],
            "client_secret": oauth["client_secret"],
            "refresh_token": state["refresh_token"],
            "grant_type": "refresh_token",
        }
    )
    state["access_token"] = token["access_token"]
    state["access_token_expires_at"] = (
        datetime.now(timezone.utc)
        + timedelta(seconds=int(token.get("expires_in") or 3600))
    ).isoformat()
    _save_google_state(state)
    return state["access_token"]


def _google_request(method: str, url: str, **kwargs):
    headers = kwargs.pop("headers", {})
    headers["Authorization"] = f"Bearer {_google_access_token()}"
    response = requests.request(method, url, headers=headers, timeout=60, **kwargs)
    if response.status_code >= 400:
        raise BackupError(f"Google Drive API failed: HTTP {response.status_code}")
    return response


def _ensure_google_folder() -> str:
    state = _load_google_state()
    if state.get("folder_id"):
        return state["folder_id"]
    query = (
        "name='Bvpn Backups' and "
        "mimeType='application/vnd.google-apps.folder' and trashed=false"
    )
    response = _google_request(
        "GET",
        "https://www.googleapis.com/drive/v3/files",
        params={"q": query, "fields": "files(id,name)", "pageSize": 1},
    )
    files = response.json().get("files") or []
    if files:
        folder_id = files[0]["id"]
    else:
        response = _google_request(
            "POST",
            "https://www.googleapis.com/drive/v3/files",
            json={
                "name": "Bvpn Backups",
                "mimeType": "application/vnd.google-apps.folder",
            },
        )
        folder_id = response.json()["id"]
    state["folder_id"] = folder_id
    _save_google_state(state)
    return folder_id


def google_upload_backup(path: Path) -> dict:
    folder_id = _ensure_google_folder()
    metadata = {"name": path.name, "parents": [folder_id]}
    boundary = "bvpn-backup-boundary"
    body = (
        f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
        f"{json.dumps(metadata)}\r\n"
        f"--{boundary}\r\nContent-Type: application/zip\r\n\r\n"
    ).encode() + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    response = _google_request(
        "POST",
        "https://www.googleapis.com/upload/drive/v3/files",
        params={"uploadType": "multipart", "fields": "id,name,size,createdTime"},
        data=body,
        headers={"Content-Type": f"multipart/related; boundary={boundary}"},
    )
    return response.json()


def google_list_backups() -> list[dict]:
    folder_id = _ensure_google_folder()
    response = _google_request(
        "GET",
        "https://www.googleapis.com/drive/v3/files",
        params={
            "q": f"'{folder_id}' in parents and trashed=false",
            "fields": "files(id,name,size,createdTime)",
            "orderBy": "createdTime desc",
            "pageSize": 100,
        },
    )
    return [
        {
            "id": item["id"],
            "name": item["name"],
            "size": int(item.get("size") or 0),
            "created_at": item.get("createdTime"),
        }
        for item in response.json().get("files") or []
        if BACKUP_NAME_RE.match(item.get("name") or "")
    ]


def google_download_backup(file_id: str, destination: Path) -> Path:
    files = {item["id"]: item for item in google_list_backups()}
    item = files.get(file_id)
    if not item:
        raise BackupError("Google Drive backup not found")
    response = _google_request(
        "GET",
        f"https://www.googleapis.com/drive/v3/files/{file_id}",
        params={"alt": "media"},
    )
    path = destination / item["name"]
    path.write_bytes(response.content)
    return path


def google_delete_backup(file_id: str) -> None:
    files = {item["id"] for item in google_list_backups()}
    if file_id not in files:
        raise BackupError("Google Drive backup not found")
    _google_request(
        "DELETE", f"https://www.googleapis.com/drive/v3/files/{file_id}"
    )


def google_disconnect() -> None:
    state = _load_google_state()
    for key in (
        "refresh_token",
        "access_token",
        "access_token_expires_at",
        "folder_id",
        "email",
        "name",
        "oauth_state",
    ):
        state.pop(key, None)
    if state:
        _save_google_state(state)
    else:
        try:
            _google_state_path().unlink()
        except FileNotFoundError:
            pass
