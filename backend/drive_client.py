"""Cliente de Google Drive usando OAuth2 (refresh token personal).

Usa la cuota de almacenamiento de tu cuenta personal de Google Drive para leer
clips originales, guardar proxies ligeros 480p, guardar proyectos JSON y subir
los videos finales renderizados.
"""

from __future__ import annotations

import io
import json
import os
from typing import Any

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload, MediaIoBaseUpload

SCOPES = ["https://www.googleapis.com/auth/drive"]

SUBFOLDERS = {
    "originals": "01_Originales",
    "proxies": "02_Proxies",
    "projects": "03_Proyectos",
    "renders": "04_Renderizados",
}


class DriveClient:
    def __init__(self) -> None:
        client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
        client_secret = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
        refresh_token = os.environ.get("GOOGLE_REFRESH_TOKEN", "").strip()

        if not (client_id and client_secret and refresh_token):
            raise RuntimeError(
                "Faltan credenciales de Google Drive (GOOGLE_CLIENT_ID, "
                "GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN) en Modal Secrets."
            )

        creds = Credentials(
            token=None,
            refresh_token=refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=client_id,
            client_secret=client_secret,
            scopes=SCOPES,
        )
        creds.refresh(Request())
        self.service = build("drive", "v3", credentials=creds, cache_discovery=False)
        self.root_name = os.environ.get("DRIVE_ROOT_FOLDER", "MiEditorVideo").strip()

    def _find_or_create_folder(self, name: str, parent_id: str | None = None) -> str:
        safe_name = name.replace("'", "\\'")
        query = (
            f"name = '{safe_name}' and mimeType = 'application/vnd.google-apps.folder' "
            "and trashed = false"
        )
        if parent_id:
            query += f" and '{parent_id}' in parents"
        else:
            query += " and 'root' in parents"

        res = (
            self.service.files()
            .list(q=query, spaces="drive", fields="files(id, name)", pageSize=5)
            .execute()
        )
        files = res.get("files", [])
        if files:
            return files[0]["id"]

        metadata: dict[str, Any] = {
            "name": name,
            "mimeType": "application/vnd.google-apps.folder",
        }
        if parent_id:
            metadata["parents"] = [parent_id]

        created = self.service.files().create(body=metadata, fields="id").execute()
        return created["id"]

    def ensure_workspace(self) -> dict[str, str]:
        root_id = self._find_or_create_folder(self.root_name)
        folders = {"root": root_id}
        for key, folder_name in SUBFOLDERS.items():
            folders[key] = self._find_or_create_folder(folder_name, parent_id=root_id)
        return folders

    def _list_folder(self, folder_id: str) -> list[dict[str, Any]]:
        query = f"'{folder_id}' in parents and trashed = false"
        res = (
            self.service.files()
            .list(
                q=query,
                spaces="drive",
                orderBy="modifiedTime desc",
                fields="files(id, name, mimeType, size, modifiedTime, webViewLink, description, thumbnailLink, videoMediaMetadata)",
                pageSize=100,
            )
            .execute()
        )
        return res.get("files", [])

    def list_media_files(self) -> dict[str, Any]:
        folders = self.ensure_workspace()
        originals = self._list_folder(folders["originals"])
        proxies = self._list_folder(folders["proxies"])

        proxy_by_source: dict[str, dict[str, Any]] = {}
        for p in proxies:
            # Formato esperado: proxy_<source_file_id>.mp4
            name = p.get("name", "")
            if name.startswith("proxy_") and name.endswith(".mp4"):
                source_id = name[len("proxy_") : -len(".mp4")]
                proxy_by_source[source_id] = p

        media_items: list[dict[str, Any]] = []
        for f in originals:
            mime = f.get("mimeType", "")
            if not (
                mime.startswith("video/")
                or mime.startswith("audio/")
                or mime.startswith("image/")
            ):
                continue
            is_image = mime.startswith("image/")
            proxy = proxy_by_source.get(f["id"])
            meta: dict[str, Any] = {}
            if proxy and proxy.get("description"):
                try:
                    meta = json.loads(proxy["description"])
                except json.JSONDecodeError:
                    meta = {}

            media_items.append(
                {
                    "id": f["id"],
                    "name": f["name"],
                    "mimeType": mime,
                    "size": int(f.get("size", 0)),
                    "modifiedTime": f.get("modifiedTime"),
                    "webViewLink": f.get("webViewLink"),
                    "hasProxy": True if is_image else (proxy is not None),
                    "proxyId": f["id"] if is_image else (proxy["id"] if proxy else None),
                    "duration": 4 if is_image else meta.get("duration"),
                    "width": meta.get("width"),
                    "height": meta.get("height"),
                }
            )

        return {"folders": folders, "files": media_items}

    def download_file(self, file_id: str, dest_path: str) -> str:
        request = self.service.files().get_media(fileId=file_id)
        with open(dest_path, "wb") as fh:
            downloader = MediaIoBaseDownload(fh, request, chunksize=8 * 1024 * 1024)
            done = False
            while not done:
                _, done = downloader.next_chunk()
        return dest_path

    def upload_file(
        self,
        local_path: str,
        filename: str,
        folder_id: str,
        mime_type: str = "video/mp4",
        description: str | None = None,
        overwrite: bool = True,
    ) -> dict[str, Any]:
        existing_id: str | None = None
        if overwrite:
            safe_name = filename.replace("'", "\\'")
            q = (
                f"name = '{safe_name}' and '{folder_id}' in parents "
                "and trashed = false"
            )
            found = (
                self.service.files()
                .list(q=q, spaces="drive", fields="files(id)", pageSize=1)
                .execute()
                .get("files", [])
            )
            if found:
                existing_id = found[0]["id"]

        media = MediaFileUpload(
            local_path, mimetype=mime_type, resumable=True, chunksize=8 * 1024 * 1024
        )
        body: dict[str, Any] = {"name": filename}
        if description is not None:
            body["description"] = description

        if existing_id:
            result = (
                self.service.files()
                .update(
                    fileId=existing_id,
                    body=body,
                    media_body=media,
                    fields="id, name, webViewLink, size",
                )
                .execute()
            )
        else:
            body["parents"] = [folder_id]
            result = (
                self.service.files()
                .create(
                    body=body,
                    media_body=media,
                    fields="id, name, webViewLink, size",
                )
                .execute()
            )
        return result

    def list_projects(self) -> list[dict[str, Any]]:
        folders = self.ensure_workspace()
        files = self._list_folder(folders["projects"])
        return [
            {
                "id": f["id"],
                "name": f["name"],
                "modifiedTime": f.get("modifiedTime"),
            }
            for f in files
            if f.get("name", "").endswith(".json")
        ]

    def list_renders(self) -> list[dict[str, Any]]:
        folders = self.ensure_workspace()
        files = self._list_folder(folders["renders"])
        renders: list[dict[str, Any]] = []
        for f in files:
            mime = str(f.get("mimeType") or "")
            if mime == "application/vnd.google-apps.folder":
                continue
            vmeta = f.get("videoMediaMetadata") or {}
            dur_ms = vmeta.get("durationMillis")
            duration_sec = round(int(dur_ms) / 1000.0, 1) if dur_ms else None
            renders.append(
                {
                    "id": f["id"],
                    "name": f.get("name") or "exportado.mp4",
                    "mimeType": mime or "video/mp4",
                    "size": int(f.get("size") or 0),
                    "modifiedTime": f.get("modifiedTime"),
                    "duration": duration_sec,
                    "width": int(vmeta["width"]) if vmeta.get("width") else None,
                    "height": int(vmeta["height"]) if vmeta.get("height") else None,
                    "hasThumbnail": bool(f.get("thumbnailLink")) or mime.startswith("video/") or mime.startswith("image/"),
                }
            )
        return renders

    def fetch_thumbnail_bytes(self, file_id: str) -> bytes | None:
        import urllib.request

        meta = (
            self.service.files()
            .get(fileId=file_id, fields="thumbnailLink")
            .execute()
        )
        link = meta.get("thumbnailLink")
        if not link:
            return None
        # Pedir versión un poco más nítida (s480) si el enlace soporta tamaño =s220
        hi_link = link.replace("=s220", "=s480")
        req = urllib.request.Request(hi_link)
        token = getattr(self.service._http.credentials, "token", None)
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                return resp.read()
        except Exception:
            try:
                with urllib.request.urlopen(link, timeout=12) as resp:
                    return resp.read()
            except Exception:
                return None

    def get_file_meta(self, file_id: str) -> dict[str, Any]:
        meta = (
            self.service.files()
            .get(fileId=file_id, fields="id, name, mimeType, size, modifiedTime")
            .execute()
        )
        return {
            "id": meta.get("id", file_id),
            "name": meta.get("name") or f"{file_id}.mp4",
            "mimeType": meta.get("mimeType") or "video/mp4",
            "size": int(meta.get("size") or 0),
            "modifiedTime": meta.get("modifiedTime"),
        }

    def load_project(self, file_id: str) -> dict[str, Any]:
        request = self.service.files().get_media(fileId=file_id)
        buf = io.BytesIO()
        downloader = MediaIoBaseDownload(buf, request)
        done = False
        while not done:
            _, done = downloader.next_chunk()
        return json.loads(buf.getvalue().decode("utf-8"))

    def save_project(self, name: str, payload: dict[str, Any]) -> dict[str, Any]:
        folders = self.ensure_workspace()
        safe_filename = name if name.endswith(".json") else f"{name}.json"
        safe_q = safe_filename.replace("'", "\\'")
        q = (
            f"name = '{safe_q}' and '{folders['projects']}' in parents "
            "and trashed = false"
        )
        found = (
            self.service.files()
            .list(q=q, spaces="drive", fields="files(id)", pageSize=1)
            .execute()
            .get("files", [])
        )
        raw_bytes = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        media = MediaIoBaseUpload(
            io.BytesIO(raw_bytes), mimetype="application/json", resumable=False
        )
        if found:
            return (
                self.service.files()
                .update(
                    fileId=found[0]["id"],
                    media_body=media,
                    fields="id, name, modifiedTime",
                )
                .execute()
            )
        return (
            self.service.files()
            .create(
                body={"name": safe_filename, "parents": [folders["projects"]]},
                media_body=media,
                fields="id, name, modifiedTime",
            )
            .execute()
        )
