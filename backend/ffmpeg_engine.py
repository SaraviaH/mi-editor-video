"""Motor FFmpeg avanzado con aceleración GPU NVIDIA (h264_nvenc) y respaldo CPU.

Soporta:
- Recorte de video (crop %), transformación (zoom, pan X/Y, rotación 90/180/270, flip H/V, fit/cover)
- Color pro y efectos (brillo, contraste, saturación, matiz/hue, blur, viñeta, opacidad, presets/LUTs)
- Reversa (reverse/areverse), velocidad 0.25x..4x y transiciones (fade in/out)
- Pistas independientes de audio (música, voz, audio extraído de video) con volumen, fades y mezcla amix
- Pista de imágenes/logos/stickers (overlay con posición X/Y, escala y opacidad)
- Capas de texto avanzadas (fuente, color, fondo, posición libre)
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

FONT_MAP: dict[str, str] = {
    "sans": "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "serif": "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "mono": "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
}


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
    """Crea un proxy ultraligero 480p (o AAC si es solo audio) para editar sin lag."""
    meta = probe_media(input_path)
    if not meta["has_video"]:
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


def _build_video_filters(
    clip: dict[str, Any], width: int, height: int, fps: int, clip_dur: float
) -> str:
    filters: list[str] = []

    start = max(0.0, float(clip.get("sourceStart", 0.0)))
    end = max(start + 0.1, float(clip.get("sourceEnd", start + 1.0)))
    speed = max(0.25, min(4.0, float(clip.get("speed", 1.0))))
    reverse = bool(clip.get("reverse", False))

    filters.append(f"trim=start={start:.4f}:end={end:.4f}")
    filters.append("setpts=PTS-STARTPTS")
    if reverse:
        filters.append("reverse")
    if abs(speed - 1.0) > 0.005:
        filters.append(f"setpts=PTS/{speed:.4f}")

    # 1. Recorte (Crop %)
    crop_top = max(0.0, min(45.0, float(clip.get("cropTop", 0.0)))) / 100.0
    crop_bottom = max(0.0, min(45.0, float(clip.get("cropBottom", 0.0)))) / 100.0
    crop_left = max(0.0, min(45.0, float(clip.get("cropLeft", 0.0)))) / 100.0
    crop_right = max(0.0, min(45.0, float(clip.get("cropRight", 0.0)))) / 100.0
    if crop_top > 0 or crop_bottom > 0 or crop_left > 0 or crop_right > 0:
        cw = max(0.1, 1.0 - crop_left - crop_right)
        ch = max(0.1, 1.0 - crop_top - crop_bottom)
        filters.append(f"crop=iw*{cw:.4f}:ih*{ch:.4f}:iw*{crop_left:.4f}:ih*{crop_top:.4f}")

    # 2. Voltear y Rotar
    if bool(clip.get("flipH", False)):
        filters.append("hflip")
    if bool(clip.get("flipV", False)):
        filters.append("vflip")
    rotation = int(clip.get("rotation", 0)) % 360
    if rotation == 90:
        filters.append("transpose=1")
    elif rotation == 180:
        filters.append("hflip,vflip")
    elif rotation == 270:
        filters.append("transpose=2")

    # 3. Escala, Encuadre (fit / cover) y Zoom/Pan
    fit_mode = str(clip.get("fitMode", "contain"))
    scale_factor = max(0.5, min(3.0, float(clip.get("scale", 1.0))))
    pos_x = max(-50.0, min(50.0, float(clip.get("posX", 0.0)))) / 100.0
    pos_y = max(-50.0, min(50.0, float(clip.get("posY", 0.0)))) / 100.0

    if fit_mode == "cover":
        filters.append(
            f"scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height}"
        )
    else:
        filters.append(
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"
        )

    if abs(scale_factor - 1.0) > 0.01 or abs(pos_x) > 0.005 or abs(pos_y) > 0.005:
        zw = max(64, int(round(width * scale_factor)))
        zh = max(64, int(round(height * scale_factor)))
        if scale_factor >= 1.0:
            ox = int(round((zw - width) / 2 - pos_x * width))
            oy = int(round((zh - height) / 2 - pos_y * height))
            ox = max(0, min(zw - width, ox))
            oy = max(0, min(zh - height, oy))
            filters.append(f"scale={zw}:{zh},crop={width}:{height}:{ox}:{oy}")
        else:
            px = max(0, min(width - zw, int(round((width - zw) / 2 + pos_x * width))))
            py = max(0, min(height - zh, int(round((height - zh) / 2 + pos_y * height))))
            filters.append(f"scale={zw}:{zh},pad={width}:{height}:{px}:{py}:black")

    # 4. Color Pro, Hue, Sepia, Blur, Viñeta
    brightness = max(-0.5, min(0.5, float(clip.get("brightness", 0.0))))
    contrast = max(0.5, min(2.0, float(clip.get("contrast", 1.0))))
    saturation = max(0.0, min(2.5, float(clip.get("saturation", 1.0))))
    hue = max(-180.0, min(180.0, float(clip.get("hue", 0.0))))
    blur = max(0.0, min(20.0, float(clip.get("blur", 0.0))))
    sepia = max(0.0, min(1.0, float(clip.get("sepia", 0.0))))
    vignette = bool(clip.get("vignette", False))
    opacity = max(0.0, min(1.0, float(clip.get("opacity", 1.0))))

    if abs(brightness) > 0.005 or abs(contrast - 1.0) > 0.005 or abs(saturation - 1.0) > 0.005:
        filters.append(f"eq=brightness={brightness:.3f}:contrast={contrast:.3f}:saturation={saturation:.3f}")
    if abs(hue) > 0.5:
        filters.append(f"hue=h={hue:.1f}")
    if sepia > 0.05:
        s = sepia
        filters.append(
            f"colorchannelmixer="
            f"{1 - 0.607*s:.3f}:{0.769*s:.3f}:{0.189*s:.3f}:0:"
            f"{0.349*s:.3f}:{1 - 0.314*s:.3f}:{0.168*s:.3f}:0:"
            f"{0.272*s:.3f}:{0.534*s:.3f}:{1 - 0.869*s:.3f}:0"
        )
    if blur > 0.2:
        filters.append(f"boxblur={blur:.1f}:1")
    if vignette:
        filters.append("vignette=PI/4")
    if opacity < 0.99:
        filters.append(f"eq=brightness={(opacity - 1.0) * 0.5:.3f}:contrast={opacity:.3f}")

    # 5. Transiciones de entrada / salida
    trans_in = str(clip.get("transitionIn", "none"))
    trans_dur = max(0.1, min(clip_dur / 2.0, float(clip.get("transitionDuration", 0.5))))
    if trans_in in ("fade", "dissolve", "zoom", "slide-left", "slide-right"):
        filters.append(f"fade=t=in:st=0:d={trans_dur:.3f}")

    trans_out = str(clip.get("transitionOut", "none"))
    if trans_out == "fade":
        st_out = max(0.0, clip_dur - trans_dur)
        filters.append(f"fade=t=out:st={st_out:.3f}:d={trans_dur:.3f}")

    filters.append(f"setsar=1,fps={fps},format=yuv420p")
    return ",".join(filters)


def render_timeline(
    timeline: dict[str, Any],
    source_paths: dict[str, str],
    output_path: str,
    progress_callback: Callable[[int, str], None] | None = None,
) -> dict[str, Any]:
    """Renderiza el timeline JSON completo sobre los archivos ORIGINALES en alta calidad."""
    clips = timeline.get("clips", [])
    audio_clips = timeline.get("audioClips", [])
    image_overlays = timeline.get("imageOverlays", [])
    overlays = timeline.get("overlays", [])

    if not clips:
        raise ValueError("El timeline no contiene clips de video para renderizar.")

    aspect = timeline.get("aspectRatio", "16:9")
    width, height = ASPECT_DIMENSIONS.get(aspect, (1920, 1080))
    fps = int(timeline.get("fps", 30))

    unique_sources: list[str] = []
    source_idx: dict[str, int] = {}
    source_meta: dict[str, dict[str, Any]] = {}

    for item in [*clips, *audio_clips, *image_overlays]:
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
        reverse = bool(clip.get("reverse", False))
        muted = bool(clip.get("muted", False))
        volume = 0.0 if muted else max(0.0, min(2.0, float(clip.get("volume", 1.0))))
        clip_dur = (end - start) / speed
        total_duration += clip_dur

        v_chain = _build_video_filters(clip, width, height, fps, clip_dur)
        filter_parts.append(f"[{idx}:v]{v_chain}[v{i}]")

        if source_meta[sid]["has_audio"] and volume > 0.0:
            rev_a = ",areverse" if reverse else ""
            a_chain = (
                f"[{idx}:a]atrim=start={start:.4f}:end={end:.4f},"
                f"asetpts=PTS-STARTPTS{rev_a},{_atempo_chain(speed)},"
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

    # Mezclar pistas independientes de audio (música, voz, audio extraído)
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

    # Capas de Imágenes / Logos / Stickers (I1)
    last_v = "vbase"
    for m, img in enumerate(image_overlays):
        sid = img["sourceId"]
        idx = source_idx[sid]
        i_start = max(0.0, float(img.get("startTime", 0.0)))
        i_end = max(i_start + 0.1, float(img.get("endTime", total_duration)))
        scale_pct = max(5.0, min(150.0, float(img.get("scale", 25.0)))) / 100.0
        target_w = max(32, int(round(width * scale_pct)))
        x_pct = max(0.0, min(100.0, float(img.get("x", 50.0)))) / 100.0
        y_pct = max(0.0, min(100.0, float(img.get("y", 50.0)))) / 100.0
        alpha = max(0.05, min(1.0, float(img.get("opacity", 1.0))))

        img_lbl = f"img{m}"
        next_v = f"vimg{m}"
        filter_parts.append(
            f"[{idx}:v]scale={target_w}:-1,format=rgba,colorchannelmixer=aa={alpha:.3f}[{img_lbl}]"
        )
        filter_parts.append(
            f"[{last_v}][{img_lbl}]overlay="
            f"x=(W-w)*{x_pct:.3f}:y=(H-h)*{y_pct:.3f}:"
            f"enable='between(t,{i_start:.3f},{i_end:.3f})'[{next_v}]"
        )
        last_v = next_v

    # Capas de Texto avanzadas (T1)
    for j, ov in enumerate(overlays):
        text = str(ov.get("text", "")).strip()
        if not text:
            continue
        t_start = max(0.0, float(ov.get("startTime", 0.0)))
        t_end = max(t_start + 0.1, float(ov.get("endTime", total_duration)))
        font_size = int(ov.get("fontSize", 54))
        color = str(ov.get("color", "#FFFFFF"))
        font_family = str(ov.get("fontFamily", "sans"))
        font_path = FONT_MAP.get(font_family, FONT_MAP["sans"])
        bg_opacity = max(0.0, min(1.0, float(ov.get("bgOpacity", 0.55))))
        x_expr = str(ov.get("xExpr", "(w-text_w)/2"))
        y_expr = str(ov.get("yExpr", "h*0.82"))
        escaped = _escape_drawtext(text)

        box_part = (
            f"box=1:boxcolor=black@{bg_opacity:.2f}:boxborderw=14:"
            if bg_opacity > 0.02
            else "box=0:"
        )
        next_v = f"vtxt{j}"
        filter_parts.append(
            f"[{last_v}]drawtext=fontfile={font_path}:text='{escaped}':"
            f"fontcolor={color}:fontsize={font_size}:shadowcolor=black@0.7:shadowx=2:shadowy=2:"
            f"{box_part}x={x_expr}:y={y_expr}:"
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
                    progress_callback(pct, "Renderizando video + efectos + audio...")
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
