import json
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel

from app import xray
from app.db.base import engine
from app.models.admin import Admin
from app.utils import responses
from app.utils.panel_backup import (
    BackupError,
    create_backup,
    data_dir,
    database_path,
    delete_local_backup,
    extract_backup,
    google_auth_url,
    google_delete_backup,
    google_disconnect,
    google_download_backup,
    google_exchange_code,
    google_list_backups,
    google_status,
    google_upload_backup,
    save_google_oauth_config,
    list_local_backups,
    local_backup_path,
)
from app.utils.ssh_service import update_ssh_banner
from app.xray import XRayConfig
from config import BACKUP_AUTO, BACKUP_RETENTION, XRAY_JSON

router = APIRouter(tags=["Backup"], prefix="/api", responses={401: responses._401})


class CreateBackupRequest(BaseModel):
    upload_google: bool = False


class GoogleOAuthConfigRequest(BaseModel):
    client_id: str
    client_secret: str
    redirect_uri: str


def _error(err: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(err))


def _restore_archive(path: Path) -> dict:
    pre_restore = create_backup()
    with tempfile.TemporaryDirectory(dir=data_dir()) as temp:
        extracted = Path(temp)
        manifest = extract_backup(path, extracted)

        xray_payload = None
        xray_path = extracted / "xray_config.json"
        if xray_path.is_file():
            xray_payload = json.loads(xray_path.read_text(encoding="utf-8"))
            try:
                new_xray_config = XRayConfig(
                    xray_payload, api_port=xray.config.api_port
                )
            except ValueError as err:
                raise BackupError(f"Invalid Xray configuration: {err}") from err
        else:
            new_xray_config = xray.config

        engine.dispose()
        os.replace(extracted / "db.sqlite3", database_path())
        for name in ("domain-manager.json", "domain-certificates.json"):
            source = extracted / name
            if source.is_file():
                os.replace(source, data_dir() / name)
        if xray_payload is not None:
            Path(XRAY_JSON).write_text(
                json.dumps(xray_payload, indent=4), encoding="utf-8"
            )
            xray.config = new_xray_config

        banner_path = extracted / "ssh" / "banner.txt"
        if banner_path.is_file():
            update_ssh_banner(banner_path.read_text(encoding="utf-8"))

    startup_config = xray.config.include_db_users()
    xray.core.restart(startup_config)
    for node_id, node in list(xray.nodes.items()):
        if node.connected:
            xray.operations.restart_node(node_id, startup_config)
    xray.hosts.update()
    return {"restored": True, "pre_restore_backup": pre_restore, "manifest": manifest}


@router.get("/backup", responses={403: responses._403})
def get_backup_status(admin: Admin = Depends(Admin.check_sudo_admin)):
    return {
        "local": list_local_backups(),
        "google": google_status(),
        "auto_backup": BACKUP_AUTO,
        "retention": BACKUP_RETENTION,
    }


@router.post("/backup/create", responses={403: responses._403})
def create_panel_backup(
    payload: CreateBackupRequest,
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    try:
        backup = create_backup()
        google_file = None
        if payload.upload_google:
            google_file = google_upload_backup(local_backup_path(backup["name"]))
        return {"backup": backup, "google_file": google_file}
    except BackupError as err:
        raise _error(err) from err


@router.get("/backup/download/{name}", responses={403: responses._403})
def download_panel_backup(
    name: str, admin: Admin = Depends(Admin.check_sudo_admin)
):
    try:
        path = local_backup_path(name)
    except BackupError as err:
        raise HTTPException(status_code=404, detail=str(err)) from err
    return FileResponse(path, filename=path.name, media_type="application/zip")


@router.delete("/backup/{name}", responses={403: responses._403})
def delete_panel_backup(name: str, admin: Admin = Depends(Admin.check_sudo_admin)):
    try:
        delete_local_backup(name)
    except BackupError as err:
        raise HTTPException(status_code=404, detail=str(err)) from err
    return {"deleted": True}


@router.post("/backup/restore/{name}", responses={403: responses._403})
def restore_panel_backup(name: str, admin: Admin = Depends(Admin.check_sudo_admin)):
    try:
        return _restore_archive(local_backup_path(name))
    except BackupError as err:
        raise _error(err) from err


@router.post("/backup/upload-restore", responses={403: responses._403})
async def upload_restore_panel_backup(
    file: UploadFile = File(...),
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    content = await file.read()
    if len(content) > 100 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Backup file is too large")
    with tempfile.TemporaryDirectory(dir=data_dir()) as temp:
        path = Path(temp) / "uploaded-backup.zip"
        path.write_bytes(content)
        try:
            return _restore_archive(path)
        except BackupError as err:
            raise _error(err) from err


@router.put("/backup/google/config", responses={403: responses._403})
def configure_google_drive(
    payload: GoogleOAuthConfigRequest,
    admin: Admin = Depends(Admin.check_sudo_admin),
):
    try:
        return save_google_oauth_config(
            payload.client_id, payload.client_secret, payload.redirect_uri
        )
    except BackupError as err:
        raise _error(err) from err


@router.get("/backup/google/connect", responses={403: responses._403})
def connect_google_drive(admin: Admin = Depends(Admin.check_sudo_admin)):
    try:
        return {"url": google_auth_url()}
    except BackupError as err:
        raise _error(err) from err


@router.get("/backup/google/callback")
def google_drive_callback(code: str = "", state: str = "", error: str = ""):
    if error:
        return HTMLResponse(
            f"<h1>Google Drive connection failed</h1><p>{error}</p>", status_code=400
        )
    try:
        status = google_exchange_code(code, state)
    except BackupError as err:
        return HTMLResponse(
            f"<h1>Google Drive connection failed</h1><p>{err}</p>", status_code=400
        )
    email = status.get("email") or "Google account"
    return HTMLResponse(
        "<h1>Google Drive connected</h1>"
        f"<p>{email}</p><p>You can close this tab and return to Bvpn.</p>"
    )


@router.post("/backup/google/disconnect", responses={403: responses._403})
def disconnect_google_drive(admin: Admin = Depends(Admin.check_sudo_admin)):
    google_disconnect()
    return {"connected": False}


@router.get("/backup/google/files", responses={403: responses._403})
def list_google_backups(admin: Admin = Depends(Admin.check_sudo_admin)):
    try:
        return {"files": google_list_backups()}
    except BackupError as err:
        raise _error(err) from err


@router.post("/backup/google/upload/{name}", responses={403: responses._403})
def upload_backup_to_google(
    name: str, admin: Admin = Depends(Admin.check_sudo_admin)
):
    try:
        return {"file": google_upload_backup(local_backup_path(name))}
    except BackupError as err:
        raise _error(err) from err


@router.post("/backup/google/restore/{file_id}", responses={403: responses._403})
def restore_google_backup(
    file_id: str, admin: Admin = Depends(Admin.check_sudo_admin)
):
    with tempfile.TemporaryDirectory(dir=data_dir()) as temp:
        try:
            path = google_download_backup(file_id, Path(temp))
            return _restore_archive(path)
        except BackupError as err:
            raise _error(err) from err


@router.delete("/backup/google/files/{file_id}", responses={403: responses._403})
def delete_google_backup(
    file_id: str, admin: Admin = Depends(Admin.check_sudo_admin)
):
    try:
        google_delete_backup(file_id)
    except BackupError as err:
        raise _error(err) from err
    return {"deleted": True}
