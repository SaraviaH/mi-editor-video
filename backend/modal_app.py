"""Backend serverless Pro de video en Modal.com.

Incluye:
- Renderizado FFmpeg (V1, V2 PiP + Chroma Key, A1/A2, Voice Enhance, I1, T1, MP4/MP3)
- Generación de proxies ligeros 480p con caché en Volume
- Subtítulos automáticos con IA (faster-whisper)
- Detección automática de silencios (Auto-Jumpcut)
- Sincronización nativa con Google Drive
"""

import os
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

import modal

APP_NAME = "mi-editor-video"
SECRET_NAME = "mi-editor-secrets"
WORKER_GPU = os.environ.get("MODAL_GPU") or None
RENDER_GPU = os.environ.get("MODAL_RENDER_GPU", "L4") or "L4"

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
        "edge-tts>=6.1.12",
    )
    .add_local_python_source("drive_client", "ffmpeg_engine")
)

worker_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install(
        "ffmpeg",
        "fonts-dejavu-core",
        "fonts-noto-color-emoji",
        "libfreetype6",
    )
    .pip_install(
        "google-api-python-client>=2.150.0",
        "google-auth>=2.35.0",
        "faster-whisper>=1.1.0",
        "pillow>=10.4.0",
    )
    .add_local_python_source("drive_client", "ffmpeg_engine")
)


def _update_job(job_id: str, **fields: Any) -> None:
    current = dict(jobs_dict.get(job_id, {}))
    current.update(fields)
    current["updatedAt"] = time.time()
    jobs_dict[job_id] = current


@app.function(
    image=worker_image,
    gpu=WORKER_GPU,
    cpu=4.0,
    memory=8192,
    timeout=1800,
    secrets=[app_secret],
    volumes={"/cache": proxy_volume},
)
def generate_proxy_task(job_id: str, source_file_id: str, source_name: str) -> None:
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

            _update_job(job_id, progress=50, message="Generando proxy ligero 480p...")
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
    image=worker_image,
    gpu=RENDER_GPU,
    cpu=8.0,
    memory=16384,
    timeout=1800,
    secrets=[app_secret],
    volumes={"/cache": proxy_volume},
)
def render_timeline_task(job_id: str, timeline: dict[str, Any]) -> None:
    import json
    import shutil
    from drive_client import DriveClient
    from ffmpeg_engine import render_timeline

    try:
        _update_job(job_id, status="running", progress=5, message="Preparando archivos del proyecto...")
        drive = DriveClient()
        folders = drive.ensure_workspace()

        clips = timeline.get("clips", [])
        overlay_videos = timeline.get("overlayVideos", [])
        audio_clips = timeline.get("audioClips", [])
        image_overlays = timeline.get("imageOverlays", [])
        unique_ids = list(
            {c["sourceId"] for c in [*clips, *overlay_videos, *audio_clips, *image_overlays]}
        )

        # Recargar caché persistente de originales para evitar re-descargas desde Drive
        try:
            proxy_volume.reload()
        except Exception:
            pass
        originals_cache = Path("/cache/originals")
        originals_cache.mkdir(parents=True, exist_ok=True)
        downloaded_any = False

        with tempfile.TemporaryDirectory() as tmp:
            source_paths: dict[str, str] = {}
            for i, sid in enumerate(unique_ids):
                pct = 5 + int((i / max(1, len(unique_ids))) * 15)
                cached_orig = originals_cache / f"{sid}.bin"
                if cached_orig.exists() and cached_orig.stat().st_size > 0:
                    source_paths[sid] = str(cached_orig)
                    continue
                _update_job(
                    job_id,
                    progress=pct,
                    message=f"Cargando archivo {i + 1}/{len(unique_ids)}...",
                )
                part_dest = os.path.join(tmp, f"media_{i}.bin")
                drive.download_file(sid, part_dest)
                try:
                    shutil.copy2(part_dest, cached_orig)
                    source_paths[sid] = str(cached_orig)
                    downloaded_any = True
                except Exception:
                    source_paths[sid] = part_dest

            if downloaded_any:
                try:
                    proxy_volume.commit()
                except Exception:
                    pass

            project_name = str(timeline.get("projectName", "video_editado")).strip() or "video_editado"
            safe_name = "".join(c if c.isalnum() or c in "-_ " else "_" for c in project_name).strip()
            timestamp = time.strftime("%Y%m%d_%H%M%S")
            export_format = str(timeline.get("exportFormat", "mp4")).lower()
            ext = "mp3" if export_format == "mp3" else "gif" if export_format == "gif" else "mp4"
            mime = (
                "audio/mpeg"
                if export_format == "mp3"
                else "image/gif"
                if export_format == "gif"
                else "video/mp4"
            )
            output_filename = f"{safe_name}_{timestamp}.{ext}"
            local_output = os.path.join(tmp, output_filename)

            def on_progress(pct: int, msg: str) -> None:
                _update_job(job_id, progress=pct, message=msg)

            result_meta = render_timeline(
                timeline=timeline,
                source_paths=source_paths,
                output_path=local_output,
                progress_callback=on_progress,
            )

            file_size = os.path.getsize(local_output)
            _update_job(
                job_id,
                progress=90,
                message="Preparando archivo para reproducción y descarga directa...",
            )
            uploaded = drive.upload_file(
                local_output,
                filename=output_filename,
                folder_id=folders["renders"],
                mime_type=mime,
                overwrite=False,
            )

            # Guardar copia inmediata en caché rápida (/cache/renders) + miniatura JPEG para carga instantánea
            try:
                import subprocess

                renders_dir = Path("/cache/renders")
                renders_dir.mkdir(parents=True, exist_ok=True)
                cached_file = renders_dir / f"{uploaded['id']}.{ext}"
                shutil.copy2(local_output, cached_file)
                if export_format == "mp4":
                    thumb_file = renders_dir / f"{uploaded['id']}.jpg"
                    subprocess.run(
                        [
                            "ffmpeg",
                            "-y",
                            "-hide_banner",
                            "-loglevel",
                            "error",
                            "-ss",
                            "0.5",
                            "-i",
                            local_output,
                            "-vframes",
                            "1",
                            "-vf",
                            "scale=420:-2",
                            "-q:v",
                            "4",
                            str(thumb_file),
                        ],
                        check=False,
                        timeout=20,
                    )
                meta_file = renders_dir / f"{uploaded['id']}.meta.json"
                meta_file.write_text(
                    json.dumps(
                        {
                            "id": uploaded["id"],
                            "name": uploaded["name"],
                            "mimeType": mime,
                            "ext": ext,
                            "size": file_size,
                            "duration": result_meta.get("duration") if isinstance(result_meta, dict) else None,
                            "resolution": result_meta.get("resolution") if isinstance(result_meta, dict) else None,
                        },
                        ensure_ascii=False,
                    ),
                    encoding="utf-8",
                )
                proxy_volume.commit()
            except Exception:
                pass

            _update_job(
                job_id,
                status="done",
                progress=100,
                message="¡Listo! Ya puedes reproducir y descargar tu archivo aquí mismo.",
                outputName=uploaded["name"],
                driveFileId=uploaded["id"],
                driveUrl=uploaded.get("webViewLink"),
                fileSize=file_size,
                mimeType=mime,
                exportFormat=export_format,
                meta=result_meta,
            )
    except Exception as exc:
        _update_job(job_id, status="error", progress=0, message=str(exc))


@app.function(
    image=worker_image,
    gpu=WORKER_GPU,
    cpu=4.0,
    memory=8192,
    timeout=900,
    secrets=[app_secret],
    volumes={"/cache": proxy_volume},
)
def transcribe_clip_task(
    job_id: str,
    source_file_id: str,
    source_start: float,
    source_end: float,
    timeline_offset: float,
    language: str = "es",
) -> None:
    """Transcribe audio con faster-whisper (modelo 'base' cacheado en Volume) y devuelve subtítulos."""
    import subprocess
    from faster_whisper import WhisperModel
    from drive_client import DriveClient

    try:
        _update_job(job_id, status="running", progress=10, message="Descargando audio desde Drive...")
        drive = DriveClient()

        with tempfile.TemporaryDirectory() as tmp:
            src_path = os.path.join(tmp, "source.bin")
            wav_path = os.path.join(tmp, "audio.wav")
            drive.download_file(source_file_id, src_path)

            _update_job(job_id, progress=30, message="Extrayendo pista de voz (16 kHz)...")
            cmd = [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-ss",
                f"{max(0.0, source_start):.3f}",
                "-to",
                f"{max(source_start + 0.1, source_end):.3f}",
                "-i",
                src_path,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                wav_path,
            ]
            subprocess.run(cmd, check=True)

            _update_job(job_id, progress=50, message="Transcribiendo con IA (Whisper)...")
            whisper_dir = "/cache/whisper"
            os.makedirs(whisper_dir, exist_ok=True)
            device = "cuda" if WORKER_GPU else "cpu"
            compute = "float16" if WORKER_GPU else "int8"
            model = WhisperModel(
                "base",
                device=device,
                compute_type=compute,
                download_root=whisper_dir,
            )
            proxy_volume.commit()

            segments_iter, info = model.transcribe(
                wav_path,
                language=None if language == "auto" else language,
                vad_filter=True,
                beam_size=3,
            )

            subtitles: list[dict[str, Any]] = []
            for seg in segments_iter:
                txt = seg.text.strip()
                if not txt:
                    continue
                subtitles.append(
                    {
                        "text": txt,
                        "startTime": round(timeline_offset + seg.start, 2),
                        "endTime": round(timeline_offset + max(seg.end, seg.start + 0.4), 2),
                        "sourceStart": round(max(0.0, source_start + seg.start), 3),
                        "sourceEnd": round(max(source_start + seg.end, source_start + seg.start + 0.35), 3),
                    }
                )

            _update_job(
                job_id,
                status="done",
                progress=100,
                message=f"¡{len(subtitles)} subtítulos generados ({info.language})!",
                subtitles=subtitles,
            )
    except Exception as exc:
        _update_job(job_id, status="error", progress=0, message=str(exc))


@app.function(
    image=worker_image,
    cpu=2.0,
    memory=4096,
    timeout=300,
    secrets=[app_secret],
)
def detect_silences_task(
    source_file_id: str,
    source_start: float,
    source_end: float,
    noise_db: float = -32.0,
    min_silence_dur: float = 0.45,
) -> list[dict[str, float]]:
    from drive_client import DriveClient
    from ffmpeg_engine import detect_speech_segments

    drive = DriveClient()
    with tempfile.TemporaryDirectory() as tmp:
        local_src = os.path.join(tmp, "src.bin")
        drive.download_file(source_file_id, local_src)
        return detect_speech_segments(
            local_src,
            start_sec=source_start,
            end_sec=source_end,
            noise_db=noise_db,
            min_silence_dur=min_silence_dur,
        )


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
    from fastapi import Body, Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import StreamingResponse

    from drive_client import DriveClient

    api = FastAPI(title="Mi Editor de Video API", version="3.2.0")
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

    @api.get("/api/health")
    def health() -> dict[str, Any]:
        return {"ok": True, "service": APP_NAME, "version": "3.2.0", "renderGpu": RENDER_GPU}

    @api.get("/api/drive/files", dependencies=[Depends(verify_secret)])
    def list_drive_files() -> dict[str, Any]:
        drive = DriveClient()
        return drive.list_media_files()

    @api.post("/api/drive/upload", dependencies=[Depends(verify_secret)])
    async def upload_media_to_drive(file: UploadFile = File(...)) -> dict[str, Any]:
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
    def start_proxy(req: dict[str, Any] = Body(...)) -> dict[str, Any]:
        source_id = str(req.get("sourceId") or "").strip()
        source_name = str(req.get("sourceName") or "video.mp4").strip()
        if not source_id:
            raise HTTPException(status_code=400, detail="Falta sourceId.")
        job_id = f"proxy_{uuid.uuid4().hex[:10]}"
        _update_job(job_id, id=job_id, type="proxy", status="queued", progress=0, message="En cola...")
        generate_proxy_task.spawn(job_id, source_id, source_name)
        return {"jobId": job_id}

    @api.post("/api/transcribe", dependencies=[Depends(verify_secret)])
    def start_transcribe(req: dict[str, Any] = Body(...)) -> dict[str, Any]:
        source_id = str(req.get("sourceId") or "").strip()
        if not source_id:
            raise HTTPException(status_code=400, detail="Falta sourceId.")
        job_id = f"sub_{uuid.uuid4().hex[:10]}"
        _update_job(
            job_id,
            id=job_id,
            type="transcribe",
            status="queued",
            progress=0,
            message="Iniciando transcripción IA (Whisper)...",
        )
        transcribe_clip_task.spawn(
            job_id,
            source_id,
            float(req.get("sourceStart", 0.0)),
            float(req.get("sourceEnd", 10.0)),
            float(req.get("timelineOffset", 0.0)),
            str(req.get("language", "es")),
        )
        return {"jobId": job_id}

    @api.post("/api/analyze/silences", dependencies=[Depends(verify_secret)])
    def analyze_silences(req: dict[str, Any] = Body(...)) -> dict[str, Any]:
        source_id = str(req.get("sourceId") or "").strip()
        if not source_id:
            raise HTTPException(status_code=400, detail="Falta sourceId.")
        segments = detect_silences_task.remote(
            source_id,
            float(req.get("sourceStart", 0.0)),
            float(req.get("sourceEnd", 10.0)),
            float(req.get("noiseDb", -32.0)),
            float(req.get("minSilenceDur", 0.45)),
        )
        return {"segments": segments}

    @api.post("/api/tts", dependencies=[Depends(verify_secret)])
    async def generate_tts_voiceover(req: dict[str, Any] = Body(...)) -> dict[str, Any]:
        import edge_tts

        clean_text = str(req.get("text") or "").strip()
        voice = str(req.get("voice") or "es-MX-DaliaNeural").strip()
        rate = str(req.get("rate") or "+0%").strip()
        if not clean_text:
            raise HTTPException(status_code=400, detail="Escribe el texto para narrar.")
        if len(clean_text) > 3000:
            raise HTTPException(status_code=400, detail="El texto supera el límite de 3000 caracteres.")

        drive = DriveClient()
        folders = drive.ensure_workspace()
        ts = time.strftime("%H%M%S")
        short_voice = voice.split("-")[-1].replace("Neural", "")
        filename = f"VozIA_{short_voice}_{ts}.mp3"

        with tempfile.TemporaryDirectory() as tmp:
            out_mp3 = os.path.join(tmp, filename)
            comm = edge_tts.Communicate(clean_text, voice=voice, rate=rate)
            await comm.save(out_mp3)

            file_size = os.path.getsize(out_mp3)
            # Estimación precisa de duración MP3 (Edge-TTS genera 48 kbps constante -> ~6000 bytes/s)
            est_duration = max(1.0, round(file_size / 6000.0, 2))

            uploaded = drive.upload_file(
                out_mp3,
                filename=filename,
                folder_id=folders["originals"],
                mime_type="audio/mpeg",
                overwrite=False,
            )

            cache_dir = Path("/cache/proxies")
            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_path = cache_dir / f"{uploaded['id']}.mp3"
            with open(out_mp3, "rb") as src_f, open(cache_path, "wb") as dst_f:
                dst_f.write(src_f.read())
            proxy_volume.commit()

            return {
                "file": uploaded,
                "proxyId": uploaded["id"],
                "duration": est_duration,
            }

    @api.get("/api/proxy-stream/{proxy_file_id}", dependencies=[Depends(verify_secret)])
    def stream_proxy(proxy_file_id: str, request: Request):
        cache_dir = Path("/cache/proxies")
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_path = cache_dir / f"{proxy_file_id}.mp4"
        alt_bin = cache_dir / f"{proxy_file_id}.bin"
        alt_mp3 = cache_dir / f"{proxy_file_id}.mp3"
        media_type = "video/mp4"

        def _resolve_existing() -> tuple[Path, str, bool]:
            if alt_mp3.exists():
                return alt_mp3, "audio/mpeg", True
            if alt_bin.exists():
                return alt_bin, "image/png", True
            if cache_path.exists():
                return cache_path, "video/mp4", True
            return cache_path, "video/mp4", False

        cache_path, media_type, found = _resolve_existing()
        if not found:
            # Solo recargar el volumen remoto cuando el archivo no está aún en disco local
            proxy_volume.reload()
            cache_path, media_type, found = _resolve_existing()

        if not found:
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
            elif mt.startswith("audio/"):
                cache_path = alt_mp3
                media_type = mt
            drive.download_file(proxy_file_id, str(cache_path))
            proxy_volume.commit()

        file_size = cache_path.stat().st_size
        range_header = request.headers.get("range")
        start = 0
        end = file_size - 1
        is_partial = False

        if range_header and range_header.startswith("bytes="):
            is_partial = True
            byte_range = range_header.replace("bytes=", "").split("-")
            if byte_range[0]:
                start = max(0, min(file_size - 1, int(byte_range[0])))
            if len(byte_range) > 1 and byte_range[1]:
                end = min(int(byte_range[1]), file_size - 1)
            if end < start:
                end = file_size - 1

        chunk_len = max(0, end - start + 1)

        def iter_file():
            with open(cache_path, "rb") as f:
                f.seek(start)
                remaining = chunk_len
                while remaining > 0:
                    data = f.read(min(512 * 1024, remaining))
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(chunk_len),
            "Cache-Control": "public, max-age=86400",
        }
        if is_partial:
            headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

        return StreamingResponse(
            iter_file(),
            status_code=206 if is_partial else 200,
            media_type=media_type,
            headers=headers,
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
    def save_project(req: dict[str, Any] = Body(...)) -> dict[str, Any]:
        drive = DriveClient()
        name = str(req.get("name") or "Mi Proyecto").strip()
        timeline = req.get("timeline") or {}
        saved = drive.save_project(name, timeline)
        return {"saved": saved}

    @api.get("/api/renders", dependencies=[Depends(verify_secret)])
    def list_renders() -> dict[str, Any]:
        import json

        drive = DriveClient()
        renders = drive.list_renders()
        renders_dir = Path("/cache/renders")
        for r in renders:
            meta_p = renders_dir / f"{r['id']}.meta.json"
            if meta_p.exists():
                try:
                    cached = json.loads(meta_p.read_text(encoding="utf-8"))
                    if not r.get("duration") and cached.get("duration"):
                        r["duration"] = cached["duration"]
                    if cached.get("resolution"):
                        r["resolution"] = cached["resolution"]
                except Exception:
                    pass
        return {"renders": renders}

    @api.get("/api/renders/{file_id}/thumb", dependencies=[Depends(verify_secret)])
    def get_render_thumb(file_id: str):
        from fastapi.responses import Response

        renders_dir = Path("/cache/renders")
        renders_dir.mkdir(parents=True, exist_ok=True)
        thumb_path = renders_dir / f"{file_id}.jpg"

        if not thumb_path.exists():
            try:
                proxy_volume.reload()
            except Exception:
                pass

        if thumb_path.exists():
            return Response(
                content=thumb_path.read_bytes(),
                media_type="image/jpeg",
                headers={"Cache-Control": "public, max-age=86400"},
            )

        # Obtener miniatura generada por Drive (instantáneo incluso para videos 4K de 900 MB)
        drive = DriveClient()
        data = drive.fetch_thumbnail_bytes(file_id)
        if data:
            try:
                thumb_path.write_bytes(data)
                proxy_volume.commit()
            except Exception:
                pass
            return Response(
                content=data,
                media_type="image/jpeg",
                headers={"Cache-Control": "public, max-age=86400"},
            )

        raise HTTPException(status_code=404, detail="Miniatura no disponible.")

    @api.get("/api/renders/{file_id}/stream", dependencies=[Depends(verify_secret)])
    def stream_render(
        file_id: str,
        request: Request,
        download: int = Query(default=0),
        name: str | None = Query(default=None),
    ):
        import json
        from urllib.parse import quote

        renders_dir = Path("/cache/renders")
        renders_dir.mkdir(parents=True, exist_ok=True)
        meta_path = renders_dir / f"{file_id}.meta.json"

        def _find_cached() -> tuple[Path | None, dict[str, Any]]:
            meta: dict[str, Any] = {}
            if meta_path.exists():
                try:
                    meta = json.loads(meta_path.read_text(encoding="utf-8"))
                except Exception:
                    meta = {}
            ext_candidates = [meta.get("ext")] if meta.get("ext") else []
            ext_candidates.extend(["mp4", "mp3", "gif", "bin"])
            for ext in ext_candidates:
                if not ext:
                    continue
                p = renders_dir / f"{file_id}.{ext}"
                if p.exists():
                    return p, meta
            return None, meta

        cache_path, meta = _find_cached()
        if not cache_path:
            proxy_volume.reload()
            cache_path, meta = _find_cached()

        if not cache_path:
            drive = DriveClient()
            remote_meta = drive.get_file_meta(file_id)
            mime_type = str(remote_meta.get("mimeType") or "video/mp4")
            filename = str(remote_meta.get("name") or f"{file_id}.mp4")
            if mime_type.startswith("audio/") or filename.lower().endswith(".mp3"):
                ext = "mp3"
            elif mime_type == "image/gif" or filename.lower().endswith(".gif"):
                ext = "gif"
            elif mime_type.startswith("video/") or filename.lower().endswith(".mp4"):
                ext = "mp4"
            else:
                ext = "bin"
            cache_path = renders_dir / f"{file_id}.{ext}"
            drive.download_file(file_id, str(cache_path))
            meta = {
                "id": file_id,
                "name": filename,
                "mimeType": mime_type,
                "ext": ext,
                "size": cache_path.stat().st_size,
            }
            meta_path.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
            proxy_volume.commit()

        filename = (name or meta.get("name") or cache_path.name).strip()
        media_type = str(meta.get("mimeType") or "video/mp4")
        file_size = cache_path.stat().st_size
        range_header = request.headers.get("range")
        start = 0
        end = file_size - 1
        is_partial = False

        if range_header and range_header.startswith("bytes="):
            is_partial = True
            byte_range = range_header.replace("bytes=", "").split("-")
            if byte_range[0]:
                start = max(0, min(file_size - 1, int(byte_range[0])))
            if len(byte_range) > 1 and byte_range[1]:
                end = min(int(byte_range[1]), file_size - 1)
            if end < start:
                end = file_size - 1

        chunk_len = max(0, end - start + 1)

        def iter_render_file():
            with open(cache_path, "rb") as f:
                f.seek(start)
                remaining = chunk_len
                while remaining > 0:
                    data = f.read(min(1024 * 1024, remaining))
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        ascii_fallback = "".join(c if 32 <= ord(c) < 127 and c not in '"\\/' else "_" for c in filename) or "exportado.mp4"
        encoded_utf8 = quote(filename)
        disposition = "attachment" if download else "inline"

        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(chunk_len),
            "Cache-Control": "public, max-age=86400",
            "Content-Disposition": f'{disposition}; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded_utf8}',
        }
        if is_partial:
            headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

        return StreamingResponse(
            iter_render_file(),
            status_code=206 if is_partial else 200,
            media_type=media_type,
            headers=headers,
        )

    @api.post("/api/render", dependencies=[Depends(verify_secret)])
    def start_render(timeline: dict[str, Any] = Body(...)) -> dict[str, Any]:
        export_format = str(timeline.get("exportFormat", "mp4")).lower()
        if export_format != "mp3" and not timeline.get("clips"):
            raise HTTPException(status_code=400, detail="Agrega al menos un clip de video al timeline.")
        job_id = f"render_{uuid.uuid4().hex[:10]}"
        _update_job(
            job_id,
            id=job_id,
            type="render",
            status="queued",
            progress=0,
            message="Preparando exportación...",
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
