"""Backend serverless de video en Modal.com (GPU T4 bajo demanda + API ligera en CPU).

Despliegue:
    cd backend
    modal deploy modal_app.py
"""

from __future__ import annotations

import os
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

import modal

APP_NAME = "mi-editor-video"
SECRET_NAME = "mi-editor-secrets"
# Usa GPU="T4" si agregas método de pago en Modal; por defecto usa 4 vCPU + 8 GB RAM sin tarjeta
WORKER_GPU = os.environ.get("MODAL_GPU") or None

app = modal.App(APP_NAME)
proxy_volume = modal.Volume.from_name("mi-editor-proxies", create_if_missing=True)
jobs_dict = modal.Dict.from_name("mi-editor-jobs", create_if_missing=True)
app_secret = modal.Secret.from_name(SECRET_NAME)

cpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "fastapi[standard]>=0.115.0",
        "python-multipart>=0.0.12",
        "pydantic>=2.9.0",
        "google-api-python-client>=2.150.0",
        "google-auth>=2.35.0",
    )
    .add_local_python_source("drive_client", "ffmpeg_engine")
)

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "fonts-dejavu-core")
    .pip_install(
        "google-api-python-client>=2.150.0",
        "google-auth>=2.35.0",
    )
    .add_local_python_source("drive_client", "ffmpeg_engine")
)


def _update_job(job_id: str, **fields: Any) -> None:
    current = dict(jobs_dict.get(job_id, {}))
    current.update(fields)
    current["updatedAt"] = time.time()
    jobs_dict[job_id] = current


@app.function(
    image=gpu_image,
    gpu=WORKER_GPU,
    cpu=4.0,
    memory=8192,
    timeout=1800,
    secrets=[app_secret],
    volumes={"/cache": proxy_volume},
)
def generate_proxy_task(job_id: str, source_file_id: str, source_name: str) -> None:
    """Descarga el original de Drive, genera un proxy 480p con GPU y lo guarda."""
    import json
    from drive_client import DriveClient
    from ffmpeg_engine import create_proxy

    try:
        _update_job(job_id, status="running", progress=10, message="Conectando con Google Drive...")
        drive = DriveClient()
        folders = drive.ensure_workspace()

        with tempfile.TemporaryDirectory() as tmp:
            src_ext = Path(source_name).suffix or ".mp4"
            local_src = os.path.join(tmp, f"src{src_ext}")
            local_proxy = os.path.join(tmp, f"proxy_{source_file_id}.mp4")

            _update_job(job_id, progress=25, message=f"Descargando {source_name}...")
            drive.download_file(source_file_id, local_src)

            _update_job(job_id, progress=50, message="Generando proxy ligero con GPU...")
            meta = create_proxy(local_src, local_proxy)

            _update_job(job_id, progress=80, message="Subiendo proxy a Google Drive...")
            uploaded = drive.upload_file(
                local_proxy,
                filename=f"proxy_{source_file_id}.mp4",
                folder_id=folders["proxies"],
                mime_type="video/mp4",
                description=json.dumps(meta),
                overwrite=True,
            )

            cache_dir = Path("/cache/proxies")
            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_path = cache_dir / f"{uploaded['id']}.mp4"
            with open(local_proxy, "rb") as src_f, open(cache_path, "wb") as dst_f:
                dst_f.write(src_f.read())
            proxy_volume.commit()

            _update_job(
                job_id,
                status="done",
                progress=100,
                message="Proxy listo para editar sin lag.",
                proxyId=uploaded["id"],
                meta=meta,
            )
    except Exception as exc:
        _update_job(job_id, status="error", progress=0, message=str(exc))


@app.function(
    image=gpu_image,
    gpu=WORKER_GPU,
    cpu=4.0,
    memory=8192,
    timeout=1800,
    secrets=[app_secret],
)
def render_timeline_task(job_id: str, timeline: dict[str, Any]) -> None:
    """Renderiza el timeline JSON (video + audio + textos) sobre los ORIGINALES con GPU."""
    from drive_client import DriveClient
    from ffmpeg_engine import render_timeline

    try:
        _update_job(job_id, status="running", progress=5, message="Preparando medios originales...")
        drive = DriveClient()
        folders = drive.ensure_workspace()

        clips = timeline.get("clips", [])
        audio_clips = timeline.get("audioClips", [])
        image_overlays = timeline.get("imageOverlays", [])
        unique_ids = list({c["sourceId"] for c in [*clips, *audio_clips, *image_overlays]})

        with tempfile.TemporaryDirectory() as tmp:
            source_paths: dict[str, str] = {}
            for i, sid in enumerate(unique_ids):
                pct = 5 + int((i / max(1, len(unique_ids))) * 15)
                _update_job(
                    job_id,
                    progress=pct,
                    message=f"Descargando archivo {i + 1}/{len(unique_ids)} desde Drive...",
                )
                dest = os.path.join(tmp, f"media_{i}.bin")
                drive.download_file(sid, dest)
                source_paths[sid] = dest

            project_name = str(timeline.get("projectName", "video_editado")).strip() or "video_editado"
            safe_name = "".join(c if c.isalnum() or c in "-_ " else "_" for c in project_name).strip()
            timestamp = time.strftime("%Y%m%d_%H%M%S")
            output_filename = f"{safe_name}_{timestamp}.mp4"
            local_output = os.path.join(tmp, output_filename)

            def on_progress(pct: int, msg: str) -> None:
                _update_job(job_id, progress=pct, message=msg)

            result_meta = render_timeline(
                timeline=timeline,
                source_paths=source_paths,
                output_path=local_output,
                progress_callback=on_progress,
            )

            _update_job(
                job_id,
                progress=90,
                message="Subiendo video final a Google Drive (04_Renderizados)...",
            )
            uploaded = drive.upload_file(
                local_output,
                filename=output_filename,
                folder_id=folders["renders"],
                mime_type="video/mp4",
                overwrite=False,
            )

            _update_job(
                job_id,
                status="done",
                progress=100,
                message="¡Render completado y guardado en tu Google Drive!",
                outputName=uploaded["name"],
                driveFileId=uploaded["id"],
                driveUrl=uploaded.get("webViewLink"),
                meta=result_meta,
            )
    except Exception as exc:
        _update_job(job_id, status="error", progress=0, message=str(exc))


@app.function(
    image=cpu_image,
    cpu=0.5,
    memory=1024,
    timeout=300,
    secrets=[app_secret],
    volumes={"/cache": proxy_volume},
)
@modal.asgi_app()
def web_api():
    from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import StreamingResponse
    from pydantic import BaseModel

    from drive_client import DriveClient

    api = FastAPI(title="Mi Editor de Video API", version="1.1.0")
    api.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def verify_secret(
        x_app_secret: str | None = Header(default=None),
        token: str | None = Query(default=None),
    ) -> None:
        expected = os.environ.get("APP_SECRET", "").strip()
        if not expected:
            return
        provided = (x_app_secret or token or "").strip()
        if provided != expected:
            raise HTTPException(status_code=401, detail="Clave de acceso inválida (APP_SECRET).")

    class ProxyRequest(BaseModel):
        sourceId: str
        sourceName: str

    class ProjectSaveRequest(BaseModel):
        name: str
        timeline: dict[str, Any]

    @api.get("/api/health")
    def health() -> dict[str, Any]:
        return {"ok": True, "service": APP_NAME}

    @api.get("/api/drive/files", dependencies=[Depends(verify_secret)])
    def list_drive_files() -> dict[str, Any]:
        drive = DriveClient()
        return drive.list_media_files()

    @api.post("/api/drive/upload", dependencies=[Depends(verify_secret)])
    async def upload_media_to_drive(file: UploadFile = File(...)) -> dict[str, Any]:
        """Sube un video, audio o imagen arrastrado directo a 01_Originales y lanza proxy."""
        drive = DriveClient()
        folders = drive.ensure_workspace()
        filename = file.filename or f"media_{uuid.uuid4().hex[:6]}.mp4"
        mime_type = file.content_type or "application/octet-stream"

        with tempfile.TemporaryDirectory() as tmp:
            local_path = os.path.join(tmp, filename)
            with open(local_path, "wb") as out:
                while chunk := await file.read(4 * 1024 * 1024):
                    out.write(chunk)
            uploaded = drive.upload_file(
                local_path,
                filename=filename,
                folder_id=folders["originals"],
                mime_type=mime_type,
                overwrite=False,
            )

            # Imágenes no necesitan proxy FFmpeg: se cachean directo para vista previa inmediata
            if mime_type.startswith("image/"):
                cache_dir = Path("/cache/proxies")
                cache_dir.mkdir(parents=True, exist_ok=True)
                cache_path = cache_dir / f"{uploaded['id']}.bin"
                with open(local_path, "rb") as src_f, open(cache_path, "wb") as dst_f:
                    dst_f.write(src_f.read())
                proxy_volume.commit()
                return {
                    "file": uploaded,
                    "proxyJobId": None,
                    "proxyId": uploaded["id"],
                    "hasProxy": True,
                }

        job_id = f"proxy_{uuid.uuid4().hex[:10]}"
        _update_job(
            job_id,
            id=job_id,
            type="proxy",
            status="queued",
            progress=0,
            message="En cola para generar proxy en la nube...",
        )
        generate_proxy_task.spawn(job_id, uploaded["id"], uploaded["name"])
        return {"file": uploaded, "proxyJobId": job_id, "proxyId": None, "hasProxy": False}

    @api.post("/api/proxy", dependencies=[Depends(verify_secret)])
    def start_proxy(req: ProxyRequest) -> dict[str, Any]:
        job_id = f"proxy_{uuid.uuid4().hex[:10]}"
        _update_job(job_id, id=job_id, type="proxy", status="queued", progress=0, message="En cola...")
        generate_proxy_task.spawn(job_id, req.sourceId, req.sourceName)
        return {"jobId": job_id}

    @api.get("/api/proxy-stream/{proxy_file_id}", dependencies=[Depends(verify_secret)])
    def stream_proxy(proxy_file_id: str, request: Request):
        """Sirve el proxy ligero o imagen con soporte HTTP Range (206) para scrub fluido."""
        proxy_volume.reload()
        cache_dir = Path("/cache/proxies")
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_path = cache_dir / f"{proxy_file_id}.mp4"
        alt_bin = cache_dir / f"{proxy_file_id}.bin"
        if alt_bin.exists():
            cache_path = alt_bin

        media_type = "video/mp4"
        if not cache_path.exists():
            drive = DriveClient()
            meta = (
                drive.service.files()
                .get(fileId=proxy_file_id, fields="mimeType")
                .execute()
            )
            mt = meta.get("mimeType", "video/mp4")
            if mt.startswith("image/"):
                cache_path = alt_bin
                media_type = mt
            drive.download_file(proxy_file_id, str(cache_path))
            proxy_volume.commit()
        elif cache_path == alt_bin:
            media_type = "image/png"

        file_size = cache_path.stat().st_size
        range_header = request.headers.get("range")
        start = 0
        end = file_size - 1

        if range_header and range_header.startswith("bytes="):
            byte_range = range_header.replace("bytes=", "").split("-")
            if byte_range[0]:
                start = int(byte_range[0])
            if len(byte_range) > 1 and byte_range[1]:
                end = min(int(byte_range[1]), file_size - 1)

        chunk_len = end - start + 1

        def iter_file():
            with open(cache_path, "rb") as f:
                f.seek(start)
                remaining = chunk_len
                while remaining > 0:
                    data = f.read(min(256 * 1024, remaining))
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        headers = {
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(chunk_len),
            "Cache-Control": "public, max-age=86400",
        }
        status_code = 206 if range_header else 200
        return StreamingResponse(
            iter_file(), status_code=status_code, media_type=media_type, headers=headers
        )

    @api.get("/api/projects", dependencies=[Depends(verify_secret)])
    def list_projects() -> dict[str, Any]:
        drive = DriveClient()
        return {"projects": drive.list_projects()}

    @api.get("/api/projects/{file_id}", dependencies=[Depends(verify_secret)])
    def get_project(file_id: str) -> dict[str, Any]:
        drive = DriveClient()
        return {"timeline": drive.load_project(file_id)}

    @api.post("/api/projects", dependencies=[Depends(verify_secret)])
    def save_project(req: ProjectSaveRequest) -> dict[str, Any]:
        drive = DriveClient()
        saved = drive.save_project(req.name, req.timeline)
        return {"saved": saved}

    @api.post("/api/render", dependencies=[Depends(verify_secret)])
    def start_render(timeline: dict[str, Any]) -> dict[str, Any]:
        if not timeline.get("clips"):
            raise HTTPException(status_code=400, detail="Agrega al menos un clip de video al timeline.")
        job_id = f"render_{uuid.uuid4().hex[:10]}"
        _update_job(
            job_id,
            id=job_id,
            type="render",
            status="queued",
            progress=0,
            message="Iniciando GPU NVIDIA T4...",
        )
        render_timeline_task.spawn(job_id, timeline)
        return {"jobId": job_id}

    @api.get("/api/jobs/{job_id}", dependencies=[Depends(verify_secret)])
    def get_job(job_id: str) -> dict[str, Any]:
        data = jobs_dict.get(job_id)
        if not data:
            raise HTTPException(status_code=404, detail="Trabajo no encontrado.")
        return dict(data)

    return api
