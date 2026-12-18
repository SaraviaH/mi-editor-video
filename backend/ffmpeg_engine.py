"""Motor FFmpeg con aceleración GPU NVIDIA (h264_nvenc) y respaldo automático a CPU.

Soporta:
- Pista de video con cortes, velocidad, color (brillo/contraste/saturación) y audio integrado
- Pistas independientes de audio (música, voz, SFX) con posicionamiento exacto, volumen y fades
- Capas de texto (drawtext)
- Generación de proxies ligeros 480p para editar sin lag
"""

from __future__ import annotations

import json
import subprocess
from typing import Any, Callable

ASPECT_DIMENSIONS: dict[str, tuple[int, int]] = {
    "16:9": (1920, 1080),
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
}

FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def probe_media(path: str) -> dict[str, Any]:
    cmd = [
        "ffprobe",
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        path,
    ]
    out = subprocess.check_output(cmd, text=True)
    info = json.loads(out)
    streams = info.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    duration = float(info.get("format", {}).get("duration") or 0.0)
    return {
        "duration": round(duration, 3),
        "width": int(v_stream["width"]) if v_stream else 0,
        "height": int(v_stream["height"]) if v_stream else 0,
        "has_video": v_stream is not None,
        "has_audio": a_stream is not None,
    }


def _supports_nvenc() -> bool:
    try:
        res = subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-f",
                "lavfi",
                "-i",
                "color=c=black:s=128x128:d=0.1",
                "-c:v",
                "h264_nvenc",
                "-f",
                "null",
                "-",
            ],
            capture_output=True,
            timeout=15,
        )
        return res.returncode == 0
    except Exception:
        return False


def _atempo_chain(speed: float) -> str:
    """FFmpeg atempo acepta 0.5..2.0; encadena filtros para velocidades extremas."""
    speed = max(0.25, min(4.0, speed))
    parts: list[str] = []
    remaining = speed
    while remaining > 2.0:
        parts.append("atempo=2.0")
        remaining /= 2.0
    while remaining < 0.5:
        parts.append("atempo=0.5")
        remaining /= 0.5
    parts.append(f"atempo={remaining:.4f}")
    return ",".join(parts)


def _escape_drawtext(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
        .replace("\n", "\\n")
    )


def create_proxy(input_path: str, output_path: str) -> dict[str, Any]:
    """Crea un proxy ultraligero 480p (o MP3 ligero si es solo audio) para editar sin lag."""
    meta = probe_media(input_path)
    if not meta["has_video"]:
        # Archivo de solo audio -> copiar/normalizar a AAC ligero en contenedor MP4/M4A
        cmd = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-i",
            input_path,
            "-vn",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ac",
            "2",
            "-movflags",
            "+faststart",
            output_path,
        ]
        subprocess.run(cmd, check=True)
        return {**meta, "encoder": "aac"}

    use_gpu = _supports_nvenc()
    v_codec = (
        ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "30"]
        if use_gpu
        else ["-c:v", "libx264", "-preset", "veryfast", "-crf", "28"]
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-i",
        input_path,
        "-vf",
        "scale=-2:480,fps=30",
        *v_codec,
        "-g",
        "30",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        output_path,
    ]
    subprocess.run(cmd, check=True)
    return {**meta, "encoder": "h264_nvenc" if use_gpu else "libx264"}


def render_timeline(
    timeline: dict[str, Any],
    source_paths: dict[str, str],
    output_path: str,
    progress_callback: Callable[[int, str], None] | None = None,
) -> dict[str, Any]:
    """Renderiza el timeline JSON sobre los archivos ORIGINALES en alta calidad."""
    clips = timeline.get("clips", [])
    audio_clips = timeline.get("audioClips", [])
    if not clips:
        raise ValueError("El timeline no contiene clips de video para renderizar.")

    overlays = timeline.get("overlays", [])
    aspect = timeline.get("aspectRatio", "16:9")
    width, height = ASPECT_DIMENSIONS.get(aspect, (1920, 1080))
    fps = int(timeline.get("fps", 30))

    # Mapear cada archivo fuente único (video y audio) a un índice de input en FFmpeg
    unique_sources: list[str] = []
    source_idx: dict[str, int] = {}
    source_meta: dict[str, dict[str, Any]] = {}

    for item in [*clips, *audio_clips]:
        sid = item["sourceId"]
        if sid not in source_idx:
            path = source_paths[sid]
            source_idx[sid] = len(unique_sources)
            unique_sources.append(path)
            source_meta[sid] = probe_media(path)

    input_args: list[str] = []
    for path in unique_sources:
        input_args.extend(["-i", path])

    filter_parts: list[str] = []
    concat_inputs: list[str] = []
    total_duration = 0.0

    for i, clip in enumerate(clips):
        sid = clip["sourceId"]
        idx = source_idx[sid]
        start = max(0.0, float(clip.get("sourceStart", 0.0)))
        end = float(clip.get("sourceEnd", source_meta[sid]["duration"]))
        if end <= start:
            end = start + 0.1
        speed = max(0.25, min(4.0, float(clip.get("speed", 1.0))))
        muted = bool(clip.get("muted", False))
        volume = 0.0 if muted else max(0.0, min(2.0, float(clip.get("volume", 1.0))))
        brightness = max(-0.5, min(0.5, float(clip.get("brightness", 0.0))))
        contrast = max(0.5, min(2.0, float(clip.get("contrast", 1.0))))
        saturation = max(0.0, min(2.5, float(clip.get("saturation", 1.0))))
        clip_dur = (end - start) / speed
        total_duration += clip_dur

        color_filter = ""
        if abs(brightness) > 0.005 or abs(contrast - 1.0) > 0.005 or abs(saturation - 1.0) > 0.005:
            color_filter = (
                f",eq=brightness={brightness:.3f}:contrast={contrast:.3f}:saturation={saturation:.3f}"
            )

        v_chain = (
            f"[{idx}:v]trim=start={start:.4f}:end={end:.4f},"
            f"setpts=(PTS-STARTPTS)/{speed:.4f},"
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,"
            f"setsar=1,fps={fps}{color_filter},format=yuv420p[v{i}]"
        )
        filter_parts.append(v_chain)

        if source_meta[sid]["has_audio"] and volume > 0.0:
            a_chain = (
                f"[{idx}:a]atrim=start={start:.4f}:end={end:.4f},"
                f"asetpts=PTS-STARTPTS,{_atempo_chain(speed)},"
                f"volume={volume:.3f},"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a{i}]"
            )
        else:
            a_chain = (
                f"anullsrc=channel_layout=stereo:sample_rate=48000,"
                f"atrim=duration={clip_dur:.4f}[a{i}]"
            )
        filter_parts.append(a_chain)
        concat_inputs.append(f"[v{i}][a{i}]")

    n_clips = len(clips)
    filter_parts.append(
        f"{''.join(concat_inputs)}concat=n={n_clips}:v=1:a=1[vbase][abase]"
    )

    # Mezclar pistas independientes de audio (música, voz, SFX)
    mix_labels = ["[abase]"]
    for k, aclip in enumerate(audio_clips):
        sid = aclip["sourceId"]
        if not source_meta[sid]["has_audio"] or bool(aclip.get("muted", False)):
            continue
        idx = source_idx[sid]
        a_start = max(0.0, float(aclip.get("sourceStart", 0.0)))
        a_end = float(aclip.get("sourceEnd", source_meta[sid]["duration"]))
        if a_end <= a_start:
            continue
        a_dur = a_end - a_start
        vol = max(0.0, min(2.0, float(aclip.get("volume", 1.0))))
        if vol <= 0.0:
            continue
        tl_start = max(0.0, float(aclip.get("timelineStart", 0.0)))
        delay_ms = int(round(tl_start * 1000))
        fade_in = max(0.0, min(a_dur / 2.0, float(aclip.get("fadeIn", 0.0))))
        fade_out = max(0.0, min(a_dur / 2.0, float(aclip.get("fadeOut", 0.0))))

        fade_parts = []
        if fade_in > 0.01:
            fade_parts.append(f"afade=t=in:st=0:d={fade_in:.3f}")
        if fade_out > 0.01:
            fade_out_start = max(0.0, a_dur - fade_out)
            fade_parts.append(f"afade=t=out:st={fade_out_start:.3f}:d={fade_out:.3f}")
        fade_str = ("," + ",".join(fade_parts)) if fade_parts else ""

        lbl = f"ax{k}"
        filter_parts.append(
            f"[{idx}:a]atrim=start={a_start:.4f}:end={a_end:.4f},"
            f"asetpts=PTS-STARTPTS,volume={vol:.3f}{fade_str},"
            f"adelay={delay_ms}|{delay_ms},"
            f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[{lbl}]"
        )
        mix_labels.append(f"[{lbl}]")

    if len(mix_labels) > 1:
        filter_parts.append(
            f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0:normalize=0[aout]"
        )
    else:
        filter_parts.append("[abase]acopy[aout]")

    # Capas de texto
    last_v = "vbase"
    for j, ov in enumerate(overlays):
        text = str(ov.get("text", "")).strip()
        if not text:
            continue
        t_start = max(0.0, float(ov.get("startTime", 0.0)))
        t_end = max(t_start + 0.1, float(ov.get("endTime", total_duration)))
        font_size = int(ov.get("fontSize", 54))
        color = str(ov.get("color", "#FFFFFF"))
        y_pos = str(ov.get("yExpr", "h*0.82"))
        escaped = _escape_drawtext(text)
        next_v = f"vtxt{j}"
        filter_parts.append(
            f"[{last_v}]drawtext=fontfile={FONT_PATH}:text='{escaped}':"
            f"fontcolor={color}:fontsize={font_size}:"
            f"box=1:boxcolor=black@0.55:boxborderw=14:"
            f"x=(w-text_w)/2:y={y_pos}:"
            f"enable='between(t,{t_start:.3f},{t_end:.3f})'[{next_v}]"
        )
        last_v = next_v

    filter_complex = ";".join(filter_parts)
    use_gpu = _supports_nvenc()
    v_codec = (
        ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", "21", "-b:v", "0"]
        if use_gpu
        else ["-c:v", "libx264", "-preset", "medium", "-crf", "20"]
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        *input_args,
        "-filter_complex",
        filter_complex,
        "-map",
        f"[{last_v}]",
        "-map",
        "[aout]",
        *v_codec,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-progress",
        "pipe:1",
        "-nostats",
        output_path,
    ]

    if progress_callback:
        progress_callback(20, f"Renderizando con {'GPU NVIDIA' if use_gpu else 'CPU'}...")

    proc = subprocess.Popen(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        line = line.strip()
        if line.startswith("out_time_us=") and total_duration > 0:
            try:
                us = int(line.split("=", 1)[1])
                ratio = min(1.0, max(0.0, (us / 1_000_000.0) / total_duration))
                pct = int(20 + ratio * 65)
                if progress_callback:
                    progress_callback(pct, "Renderizando video + audio en alta calidad...")
            except ValueError:
                pass

    _, stderr = proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg falló (código {proc.returncode}): {stderr[-800:]}")

    return {
        "duration": round(total_duration, 2),
        "resolution": f"{width}x{height}",
        "encoder": "h264_nvenc" if use_gpu else "libx264",
    }
