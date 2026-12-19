"""Motor FFmpeg Pro v3.0 con aceleración GPU NVIDIA (h264_nvenc) y respaldo CPU.

Soporta:
- Pista V1 con recorte, transformación, Blur Fill 9:16, estabilización (deshake),
  keyframes (zoom animado), mejora de calidad HD+ (CAS + hqdn3d + Lanczos 2K/4K),
  color pro, reversa y mejora de voz (afftdn + acompressor + loudnorm)
- Transiciones reales entre clips con xfade + acrossfade
- Pista V2 (B-Roll / Picture-in-Picture) con posición X/Y, tamaño, opacidad y Chroma Key
- Pistas independientes de audio (A1/A2) con Auto-Ducking (sidechaincompress)
- Pista de imágenes/logos (I1) y capas de texto/subtítulos con contorno (borderw)
- Exportación configurable: MP4 (720p/1080p/2K/4K · Rápida/Alta/Master), MP3 320k o GIF animado
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from typing import Any, Callable

ASPECT_DIMENSIONS_1080: dict[str, tuple[int, int]] = {
    "16:9": (1920, 1080),
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
}

ASPECT_DIMENSIONS_720: dict[str, tuple[int, int]] = {
    "16:9": (1280, 720),
    "9:16": (720, 1280),
    "1:1": (720, 720),
}

ASPECT_DIMENSIONS_2K: dict[str, tuple[int, int]] = {
    "16:9": (2560, 1440),
    "9:16": (1440, 2560),
    "1:1": (1440, 1440),
}

ASPECT_DIMENSIONS_4K: dict[str, tuple[int, int]] = {
    "16:9": (3840, 2160),
    "9:16": (2160, 3840),
    "1:1": (2160, 2160),
}

QUALITY_DIMS: dict[str, dict[str, tuple[int, int]]] = {
    "720p": ASPECT_DIMENSIONS_720,
    "1080p": ASPECT_DIMENSIONS_1080,
    "2k": ASPECT_DIMENSIONS_2K,
    "4k": ASPECT_DIMENSIONS_4K,
}

QUALITY_FONT_SCALE: dict[str, float] = {
    "720p": 0.67,
    "1080p": 1.0,
    "2k": 1.33,
    "4k": 2.0,
}

LANCZOS_FLAGS = "flags=lanczos+accurate_rnd+full_chroma_int"

XFADE_MAP: dict[str, str] = {
    "fade": "fadeblack",
    "dissolve": "fade",
    "slide-left": "slideleft",
    "slide-right": "slideright",
    "zoom": "zoomin",
    "wipe-left": "wipeleft",
    "flash-white": "fadewhite",
    "circle": "circleopen",
}

FONT_MAP: dict[str, str] = {
    "sans": "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "serif": "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "mono": "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
}

EMOJI_FONT_PATH = "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf"

_EMOJI_RUN_RE = re.compile(
    r"([\U0001F1E6-\U0001F1FF]{2}|"
    r"[\U0001F300-\U0001FAFF\u2600-\u27BF\u2300-\u23FF\u2B50\u2B55\u2934\u2935\u3030\u303D\u3297\u3299]"
    r"(?:[\uFE0F\u20E3\U0001F3FB-\U0001F3FF]|(?:\u200D[\U0001F300-\U0001FAFF\u2600-\u27BF]))*)"
)


def _render_text_overlay_png(
    text: str,
    font_path: str,
    font_size: int,
    color: str,
    stroke_w: int,
    stroke_color: str,
    bg_opacity: float,
    max_width: int,
    out_path: str,
) -> bool:
    """Renderiza texto + emojis a color (NotoColorEmoji) en un PNG RGBA transparente de alta nitidez."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception:
        return False

    try:
        base_font = ImageFont.truetype(font_path, font_size)
    except Exception:
        return False

    emoji_font = None
    if os.path.exists(EMOJI_FONT_PATH):
        try:
            emoji_font = ImageFont.truetype(EMOJI_FONT_PATH, 109)
        except Exception:
            emoji_font = None

    emoji_target = max(16, int(round(font_size * 1.05)))
    emoji_cache: dict[str, Any] = {}

    def _get_emoji_tile(cluster: str):
        if cluster in emoji_cache:
            return emoji_cache[cluster]
        if emoji_font is None:
            return None
        try:
            tile = Image.new("RGBA", (180, 180), (0, 0, 0, 0))
            td = ImageDraw.Draw(tile)
            td.text((20, 20), cluster, font=emoji_font, embedded_color=True)
            bbox = tile.getbbox()
            if not bbox:
                emoji_cache[cluster] = None
                return None
            cropped = tile.crop(bbox)
            cw, ch = cropped.size
            scale = emoji_target / max(cw, ch)
            nw = max(1, int(round(cw * scale)))
            nh = max(1, int(round(ch * scale)))
            resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
            emoji_cache[cluster] = resized
            return resized
        except Exception:
            emoji_cache[cluster] = None
            return None

    dummy = Image.new("RGBA", (4, 4), (0, 0, 0, 0))
    measure = ImageDraw.Draw(dummy)

    def _tokenize(line: str) -> list[tuple[bool, str]]:
        tokens: list[tuple[bool, str]] = []
        pos = 0
        for m in _EMOJI_RUN_RE.finditer(line):
            if m.start() > pos:
                tokens.append((False, line[pos : m.start()]))
            tokens.append((True, m.group(0)))
            pos = m.end()
        if pos < len(line):
            tokens.append((False, line[pos:]))
        return tokens

    def _measure_run(is_emoji: bool, val: str) -> tuple[int, int]:
        if is_emoji:
            tile = _get_emoji_tile(val)
            if tile is not None:
                return tile.width + max(2, font_size // 18), tile.height
            return 0, 0
        bb = measure.textbbox((0, 0), val, font=base_font, stroke_width=stroke_w)
        return max(0, bb[2] - bb[0]), max(font_size, bb[3] - bb[1])

    # Ajuste de líneas automático (respetando saltos de línea del usuario y max_width)
    wrapped_lines: list[list[tuple[bool, str]]] = []
    for raw_line in text.splitlines() or [text]:
        words = raw_line.split(" ")
        cur_line = ""
        for w in words:
            candidate = w if not cur_line else f"{cur_line} {w}"
            toks = _tokenize(candidate)
            cand_w = sum(_measure_run(is_e, v)[0] for is_e, v in toks)
            if cur_line and cand_w > max_width:
                wrapped_lines.append(_tokenize(cur_line))
                cur_line = w
            else:
                cur_line = candidate
        wrapped_lines.append(_tokenize(cur_line))

    line_metrics: list[tuple[int, int, list[tuple[bool, str]]]] = []
    for toks in wrapped_lines:
        lw = 0
        lh = int(round(font_size * 1.18))
        for is_e, val in toks:
            rw, rh = _measure_run(is_e, val)
            lw += rw
            lh = max(lh, rh)
        line_metrics.append((lw, lh, toks))

    max_line_w = max((m[0] for m in line_metrics), default=font_size)
    line_gap = max(6, int(round(font_size * 0.22)))
    total_text_h = sum(m[1] for m in line_metrics) + line_gap * max(0, len(line_metrics) - 1)

    pad_x = max(14, int(round(font_size * 0.42))) if bg_opacity > 0.02 else max(8, stroke_w * 2 + 6)
    pad_y = max(10, int(round(font_size * 0.28))) if bg_opacity > 0.02 else max(8, stroke_w * 2 + 6)
    img_w = max(4, min(max_width + pad_x * 2 + 32, max_line_w + pad_x * 2 + 8))
    img_h = max(4, total_text_h + pad_y * 2 + 8)

    canvas = Image.new("RGBA", (img_w, img_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    if bg_opacity > 0.02:
        alpha_val = max(0, min(255, int(round(bg_opacity * 255))))
        radius = max(8, int(round(font_size * 0.28)))
        draw.rounded_rectangle(
            [(0, 0), (img_w - 1, img_h - 1)],
            radius=radius,
            fill=(0, 0, 0, alpha_val),
        )

    shadow_off = max(2, int(round(font_size * 0.045)))
    y_cursor = pad_y
    for lw, lh, toks in line_metrics:
        x_cursor = max(pad_x, int(round((img_w - lw) / 2)))
        for is_e, val in toks:
            if is_e:
                tile = _get_emoji_tile(val)
                if tile is not None:
                    ey = y_cursor + max(0, (lh - tile.height) // 2)
                    canvas.alpha_composite(tile, (x_cursor, ey))
                    x_cursor += tile.width + max(2, font_size // 18)
            else:
                bb = draw.textbbox((0, 0), val, font=base_font, stroke_width=stroke_w)
                th = bb[3] - bb[1]
                ty = y_cursor + max(0, (lh - th) // 2) - bb[1]
                # Sombra sutil
                draw.text(
                    (x_cursor + shadow_off, ty + shadow_off),
                    val,
                    font=base_font,
                    fill=(0, 0, 0, 185),
                    stroke_width=stroke_w,
                    stroke_fill=(0, 0, 0, 185),
                )
                draw.text(
                    (x_cursor, ty),
                    val,
                    font=base_font,
                    fill=color,
                    stroke_width=stroke_w,
                    stroke_fill=stroke_color if stroke_w > 0 else None,
                )
                x_cursor += max(0, bb[2] - bb[0])
        y_cursor += lh + line_gap

    canvas.save(out_path, "PNG")
    return True


def _drawtext_expr_to_overlay(expr: str, axis: str) -> str:
    if axis == "x":
        return expr.replace("text_w", "__tw__").replace("w", "W").replace("__tw__", "w")
    return expr.replace("text_h", "__th__").replace("h", "H").replace("__th__", "h")

VOICE_ENHANCE_FILTER = (
    "highpass=f=85,afftdn=nf=-25,"
    "acompressor=threshold=-18dB:ratio=3:attack=10:release=120,"
    "loudnorm=I=-16:TP=-1.5:LRA=11"
)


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


def detect_speech_segments(
    input_path: str,
    start_sec: float = 0.0,
    end_sec: float | None = None,
    noise_db: float = -32.0,
    min_silence_dur: float = 0.45,
    padding: float = 0.08,
) -> list[dict[str, float]]:
    """Usa FFmpeg silencedetect y devuelve los segmentos HABLADOS (sin silencios)."""
    meta = probe_media(input_path)
    clip_start = max(0.0, start_sec)
    clip_end = min(meta["duration"], end_sec) if end_sec else meta["duration"]
    if clip_end <= clip_start:
        return []

    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-ss",
        f"{clip_start:.3f}",
        "-to",
        f"{clip_end:.3f}",
        "-i",
        input_path,
        "-af",
        f"silencedetect=noise={noise_db}dB:d={min_silence_dur}",
        "-f",
        "null",
        "-",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    stderr = res.stderr

    silences: list[tuple[float, float]] = []
    cur_start: float | None = None
    for line in stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            cur_start = float(m_start.group(1))
        m_end = re.search(r"silence_end:\s*([0-9.]+)", line)
        if m_end and cur_start is not None:
            silences.append((cur_start, float(m_end.group(1))))
            cur_start = None
    if cur_start is not None:
        silences.append((cur_start, clip_end - clip_start))

    rel_dur = clip_end - clip_start
    speech: list[dict[str, float]] = []
    cursor = 0.0
    for s_start, s_end in silences:
        seg_s = max(0.0, cursor - padding)
        seg_e = min(rel_dur, s_start + padding)
        if seg_e - seg_s >= 0.2:
            speech.append(
                {
                    "start": round(clip_start + seg_s, 3),
                    "end": round(clip_start + seg_e, 3),
                }
            )
        cursor = max(cursor, s_end)

    if rel_dur - cursor >= 0.2:
        speech.append(
            {
                "start": round(clip_start + max(0.0, cursor - padding), 3),
                "end": round(clip_end, 3),
            }
        )

    return speech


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


def _build_video_clip_graph(
    clip_idx: int,
    input_idx: int,
    clip: dict[str, Any],
    width: int,
    height: int,
    fps: int,
    clip_dur: float,
    apply_fade_in: bool,
) -> list[str]:
    pre_filters: list[str] = []

    start = max(0.0, float(clip.get("sourceStart", 0.0)))
    end = max(start + 0.1, float(clip.get("sourceEnd", start + 1.0)))
    speed = max(0.25, min(4.0, float(clip.get("speed", 1.0))))
    reverse = bool(clip.get("reverse", False))

    pre_filters.append(f"trim=start={start:.4f}:end={end:.4f}")
    pre_filters.append("setpts=PTS-STARTPTS")
    if reverse:
        pre_filters.append("reverse")
    if abs(speed - 1.0) > 0.005:
        pre_filters.append(f"setpts=PTS/{speed:.4f}")

    # Estabilización de video (deshake integrado)
    if bool(clip.get("stabilize", False)):
        pre_filters.append("deshake=rx=24:ry=24:edge=mirror")

    # 1. Recorte (Crop %)
    crop_top = max(0.0, min(45.0, float(clip.get("cropTop", 0.0)))) / 100.0
    crop_bottom = max(0.0, min(45.0, float(clip.get("cropBottom", 0.0)))) / 100.0
    crop_left = max(0.0, min(45.0, float(clip.get("cropLeft", 0.0)))) / 100.0
    crop_right = max(0.0, min(45.0, float(clip.get("cropRight", 0.0)))) / 100.0
    if crop_top > 0 or crop_bottom > 0 or crop_left > 0 or crop_right > 0:
        cw = max(0.1, 1.0 - crop_left - crop_right)
        ch = max(0.1, 1.0 - crop_top - crop_bottom)
        pre_filters.append(
            f"crop=iw*{cw:.4f}:ih*{ch:.4f}:iw*{crop_left:.4f}:ih*{crop_top:.4f}"
        )

    # 2. Voltear y Rotar
    if bool(clip.get("flipH", False)):
        pre_filters.append("hflip")
    if bool(clip.get("flipV", False)):
        pre_filters.append("vflip")
    rotation = int(clip.get("rotation", 0)) % 360
    if rotation == 90:
        pre_filters.append("transpose=1")
    elif rotation == 180:
        pre_filters.append("hflip,vflip")
    elif rotation == 270:
        pre_filters.append("transpose=2")

    # 2.5 Reducción de ruido hqdn3d ANTES de escalar a 2K/4K (más limpio y 4× más rápido)
    quality_preset = str(clip.get("qualityPreset", "none")).lower()
    sharpness = max(0.0, min(1.0, float(clip.get("sharpness", 0.0))))
    denoise = max(0.0, min(1.0, float(clip.get("denoise", 0.0))))

    if denoise > 0.02:
        ls = round(denoise * 6.0, 2)
        cs = round(denoise * 4.5, 2)
        lt = round(denoise * 7.5, 2)
        ct = round(denoise * 5.5, 2)
        pre_filters.append(f"hqdn3d={ls}:{cs}:{lt}:{ct}")

    # 3. Encuadre + Zoom/Pan (incluye Fondo Desenfocado Blur Fill para 9:16/1:1)
    fit_mode = str(clip.get("fitMode", "contain"))
    scale_factor = max(0.5, min(3.0, float(clip.get("scale", 1.0))))
    zoom_end = max(0.5, min(3.0, float(clip.get("zoomEnd", scale_factor))))
    pos_x = max(-50.0, min(50.0, float(clip.get("posX", 0.0)))) / 100.0
    pos_y = max(-50.0, min(50.0, float(clip.get("posY", 0.0)))) / 100.0

    post_filters: list[str] = []

    has_keyframe_zoom = abs(zoom_end - scale_factor) > 0.02
    if has_keyframe_zoom:
        z0 = max(1.0, scale_factor)
        z1 = max(1.0, zoom_end)
        frames = max(2, int(round(clip_dur * fps)))
        dz = (z1 - z0) / frames
        post_filters.append(
            f"scale={width*2}:{height*2}:{LANCZOS_FLAGS},"
            f"zoompan=z='{z0:.4f}+on*{dz:.6f}':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={width}x{height}:fps={fps}"
        )
    elif abs(scale_factor - 1.0) > 0.01 or abs(pos_x) > 0.005 or abs(pos_y) > 0.005:
        zw = max(64, int(round(width * scale_factor)))
        zh = max(64, int(round(height * scale_factor)))
        if scale_factor >= 1.0:
            ox = int(round((zw - width) / 2 - pos_x * width))
            oy = int(round((zh - height) / 2 - pos_y * height))
            ox = max(0, min(zw - width, ox))
            oy = max(0, min(zh - height, oy))
            post_filters.append(
                f"scale={zw}:{zh}:{LANCZOS_FLAGS},crop={width}:{height}:{ox}:{oy}"
            )
        else:
            px = max(0, min(width - zw, int(round((width - zw) / 2 + pos_x * width))))
            py = max(0, min(height - zh, int(round((height - zh) / 2 + pos_y * height))))
            post_filters.append(
                f"scale={zw}:{zh}:{LANCZOS_FLAGS},pad={width}:{height}:{px}:{py}:black"
            )

    # 3.5 Mejora de Calidad Extra (Nitidez adaptativa CAS + tono en resolución final)
    if quality_preset == "denoise_lowlight":
        post_filters.append("eq=gamma=1.08:contrast=1.04:saturation=1.03")
    elif quality_preset == "ultra_detail":
        post_filters.append("eq=contrast=1.05:saturation=1.06")
    elif quality_preset == "anime_crisp":
        post_filters.append("eq=contrast=1.07:saturation=1.14")

    if sharpness > 0.02:
        cas_strength = round(min(1.0, sharpness * 0.92), 3)
        post_filters.append(f"cas=strength={cas_strength}")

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
        post_filters.append(
            f"eq=brightness={brightness:.3f}:contrast={contrast:.3f}:saturation={saturation:.3f}"
        )
    if abs(hue) > 0.5:
        post_filters.append(f"hue=h={hue:.1f}")
    if sepia > 0.05:
        s = sepia
        post_filters.append(
            f"colorchannelmixer="
            f"{1 - 0.607*s:.3f}:{0.769*s:.3f}:{0.189*s:.3f}:0:"
            f"{0.349*s:.3f}:{1 - 0.314*s:.3f}:{0.168*s:.3f}:0:"
            f"{0.272*s:.3f}:{0.534*s:.3f}:{1 - 0.869*s:.3f}:0"
        )
    if blur > 0.2:
        post_filters.append(f"boxblur={blur:.1f}:1")
    if vignette:
        post_filters.append("vignette=PI/4")
    if opacity < 0.99:
        post_filters.append(
            f"eq=brightness={(opacity - 1.0) * 0.5:.3f}:contrast={opacity:.3f}"
        )

    # 5. Transiciones de entrada (solo en primer clip; entre clips se usa xfade real)
    trans_in = str(clip.get("transitionIn", "none"))
    trans_dur = max(0.1, min(clip_dur / 2.0, float(clip.get("transitionDuration", 0.5))))
    if apply_fade_in and trans_in != "none":
        post_filters.append(f"fade=t=in:st=0:d={trans_dur:.3f}")

    trans_out = str(clip.get("transitionOut", "none"))
    if trans_out == "fade":
        st_out = max(0.0, clip_dur - trans_dur)
        post_filters.append(f"fade=t=out:st={st_out:.3f}:d={trans_dur:.3f}")

    post_filters.append(f"setsar=1,fps={fps},settb=AVTB,format=yuv420p")
    post_str = ",".join(post_filters)
    pre_str = ",".join(pre_filters)

    if fit_mode == "blur-fill":
        # Optimización pro (16× más rápido en 4K, visualmente idéntico):
        # calcular el desenfoque gaussiano a 1/4 de resolución y luego estirar al lienzo final.
        bg_w = max(160, (width // 4) & ~1)
        bg_h = max(160, (height // 4) & ~1)
        return [
            f"[{input_idx}:v]{pre_str},split=2[vbg_in_{clip_idx}][vfg_in_{clip_idx}]",
            f"[vbg_in_{clip_idx}]scale={bg_w}:{bg_h}:force_original_aspect_ratio=increase:flags=bilinear,"
            f"crop={bg_w}:{bg_h},gblur=sigma=6,eq=brightness=-0.12,"
            f"scale={width}:{height}:flags=bilinear[vbg_{clip_idx}]",
            f"[vfg_in_{clip_idx}]scale={width}:{height}:force_original_aspect_ratio=decrease:{LANCZOS_FLAGS}[vfg_{clip_idx}]",
            f"[vbg_{clip_idx}][vfg_{clip_idx}]overlay=(W-w)/2:(H-h)/2,{post_str}[v{clip_idx}]",
        ]

    if fit_mode == "cover":
        fit_str = (
            f"scale={width}:{height}:force_original_aspect_ratio=increase:{LANCZOS_FLAGS},"
            f"crop={width}:{height}"
        )
    else:
        fit_str = (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease:{LANCZOS_FLAGS},"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black"
        )
    return [f"[{input_idx}:v]{pre_str},{fit_str},{post_str}[v{clip_idx}]"]


def render_timeline(
    timeline: dict[str, Any],
    source_paths: dict[str, str],
    output_path: str,
    progress_callback: Callable[[int, str], None] | None = None,
) -> dict[str, Any]:
    """Renderiza el timeline JSON completo (MP4 720p/1080p 30/60fps o solo audio MP3)."""
    clips = timeline.get("clips", [])
    overlay_videos = timeline.get("overlayVideos", [])
    audio_clips = timeline.get("audioClips", [])
    image_overlays = timeline.get("imageOverlays", [])
    overlays = timeline.get("overlays", [])

    export_format = str(timeline.get("exportFormat", "mp4")).lower()  # "mp4" | "mp3" | "gif"
    quality = str(timeline.get("exportQuality", "1080p")).lower()  # "720p" | "1080p" | "2k" | "4k"
    bitrate_profile = str(timeline.get("exportBitrate", "high")).lower()  # "standard" | "high" | "master"
    auto_ducking = bool(timeline.get("autoDucking", False))

    if not clips and export_format != "mp3":
        raise ValueError("El timeline no contiene clips de video para renderizar.")

    aspect = timeline.get("aspectRatio", "16:9")
    dims_map = QUALITY_DIMS.get(quality, ASPECT_DIMENSIONS_1080)
    width, height = dims_map.get(aspect, (1920, 1080))
    fps = int(timeline.get("fps", 30))

    unique_sources: list[str] = []
    source_idx: dict[str, int] = {}
    source_meta: dict[str, dict[str, Any]] = {}

    for item in [*clips, *overlay_videos, *audio_clips, *image_overlays]:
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
    clip_durs: list[float] = []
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
        voice_enhance = bool(clip.get("voiceEnhance", False))
        clip_dur = (end - start) / speed
        clip_durs.append(clip_dur)
        total_duration += clip_dur

        if export_format != "mp3":
            v_nodes = _build_video_clip_graph(
                i, idx, clip, width, height, fps, clip_dur, apply_fade_in=(i == 0)
            )
            filter_parts.extend(v_nodes)

        if source_meta[sid]["has_audio"] and volume > 0.0:
            rev_a = ",areverse" if reverse else ""
            enh_a = f",{VOICE_ENHANCE_FILTER}" if voice_enhance else ""
            a_chain = (
                f"[{idx}:a]atrim=start={start:.4f}:end={end:.4f},"
                f"asetpts=PTS-STARTPTS{rev_a},{_atempo_chain(speed)}"
                f"{enh_a},volume={volume:.3f},"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a{i}]"
            )
        else:
            a_chain = (
                f"anullsrc=channel_layout=stereo:sample_rate=48000,"
                f"atrim=duration={clip_dur:.4f}[a{i}]"
            )
        filter_parts.append(a_chain)
        concat_inputs.append(f"[a{i}]" if export_format == "mp3" else f"[v{i}][a{i}]")

    n_clips = len(clips)
    has_real_xfade = (
        export_format != "mp3"
        and n_clips > 1
        and any(str(c.get("transitionIn", "none")) in XFADE_MAP for c in clips[1:])
    )

    last_v = "vbase"
    abase_lbl = "abase"

    if n_clips > 0:
        if export_format == "mp3":
            filter_parts.append(f"{''.join(concat_inputs)}concat=n={n_clips}:v=0:a=1[abase]")
        elif not has_real_xfade:
            filter_parts.append(
                f"{''.join(concat_inputs)}concat=n={n_clips}:v=1:a=1[vbase][abase]"
            )
        else:
            # Transiciones reales entre clips (xfade + acrossfade)
            cur_v = "v0"
            cur_a = "a0"
            cur_dur = clip_durs[0]
            for i in range(1, n_clips):
                t_in = str(clips[i].get("transitionIn", "none"))
                next_v = f"vxf_{i}"
                next_a = f"axf_{i}"
                if t_in in XFADE_MAP:
                    req_d = float(clips[i].get("transitionDuration", 0.5))
                    d = max(0.15, min(req_d, cur_dur * 0.45, clip_durs[i] * 0.45))
                    offset = max(0.0, cur_dur - d)
                    xf_name = XFADE_MAP[t_in]
                    filter_parts.append(
                        f"[{cur_v}][v{i}]xfade=transition={xf_name}:duration={d:.3f}:offset={offset:.3f}[{next_v}]"
                    )
                    filter_parts.append(
                        f"[{cur_a}][a{i}]acrossfade=d={d:.3f}[{next_a}]"
                    )
                    cur_dur = cur_dur + clip_durs[i] - d
                else:
                    filter_parts.append(
                        f"[{cur_v}][{cur_a}][v{i}][a{i}]concat=n=2:v=1:a=1[{next_v}][{next_a}]"
                    )
                    cur_dur = cur_dur + clip_durs[i]
                cur_v = next_v
                cur_a = next_a
            total_duration = cur_dur
            last_v = cur_v
            abase_lbl = cur_a
    else:
        max_a = max(
            (
                float(a.get("timelineStart", 0))
                + max(0.1, float(a.get("sourceEnd", 1)) - float(a.get("sourceStart", 0)))
                for a in audio_clips
            ),
            default=1.0,
        )
        total_duration = max_a
        filter_parts.append(
            f"anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration={total_duration:.4f}[abase]"
        )

    # Mezclar pistas independientes de audio (A1 música / A2 voz-SFX) + Auto-Ducking opcional
    music_labels: list[str] = []
    voice_labels: list[str] = [f"[{abase_lbl}]"]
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
        voice_enhance = bool(aclip.get("voiceEnhance", False))

        fade_parts = []
        if fade_in > 0.01:
            fade_parts.append(f"afade=t=in:st=0:d={fade_in:.3f}")
        if fade_out > 0.01:
            fade_parts.append(f"afade=t=out:st={max(0.0, a_dur - fade_out):.3f}:d={fade_out:.3f}")
        fade_str = ("," + ",".join(fade_parts)) if fade_parts else ""
        enh_str = f",{VOICE_ENHANCE_FILTER}" if voice_enhance else ""

        lbl = f"ax{k}"
        filter_parts.append(
            f"[{idx}:a]atrim=start={a_start:.4f}:end={a_end:.4f},"
            f"asetpts=PTS-STARTPTS{enh_str},volume={vol:.3f}{fade_str},"
            f"adelay={delay_ms}|{delay_ms},"
            f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[{lbl}]"
        )
        if str(aclip.get("track", "A1")) == "A1":
            music_labels.append(f"[{lbl}]")
        else:
            voice_labels.append(f"[{lbl}]")

    # Audio de clips V2 (si no están silenciados)
    for p_i, ov_v in enumerate(overlay_videos):
        sid = ov_v["sourceId"]
        if not source_meta[sid]["has_audio"] or bool(ov_v.get("muted", True)):
            continue
        vol = max(0.0, min(2.0, float(ov_v.get("volume", 0.8))))
        if vol <= 0.0:
            continue
        idx = source_idx[sid]
        v_start = max(0.0, float(ov_v.get("sourceStart", 0.0)))
        v_end = float(ov_v.get("sourceEnd", source_meta[sid]["duration"]))
        if v_end <= v_start:
            continue
        tl_start = max(0.0, float(ov_v.get("timelineStart", 0.0)))
        delay_ms = int(round(tl_start * 1000))
        lbl = f"av2_{p_i}"
        filter_parts.append(
            f"[{idx}:a]atrim=start={v_start:.4f}:end={v_end:.4f},"
            f"asetpts=PTS-STARTPTS,volume={vol:.3f},adelay={delay_ms}|{delay_ms},"
            f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[{lbl}]"
        )
        voice_labels.append(f"[{lbl}]")

    if auto_ducking and len(music_labels) > 0 and len(voice_labels) > 0:
        if len(music_labels) > 1:
            filter_parts.append(
                f"{''.join(music_labels)}amix=inputs={len(music_labels)}:duration=longest:dropout_transition=0:normalize=0[amusic]"
            )
        else:
            filter_parts.append(f"{music_labels[0]}acopy[amusic]")

        if len(voice_labels) > 1:
            filter_parts.append(
                f"{''.join(voice_labels)}amix=inputs={len(voice_labels)}:duration=first:dropout_transition=0:normalize=0[avoice_raw]"
            )
        else:
            filter_parts.append(f"{voice_labels[0]}acopy[avoice_raw]")

        filter_parts.append("[avoice_raw]asplit=2[avoice_main][avoice_sc]")
        filter_parts.append(
            "[amusic][avoice_sc]sidechaincompress=threshold=0.03:ratio=6:attack=30:release=400:makeup=1[amusic_duck]"
        )
        filter_parts.append(
            "[avoice_main][amusic_duck]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]"
        )
    else:
        all_mix = [*voice_labels, *music_labels]
        if len(all_mix) > 1:
            filter_parts.append(
                f"{''.join(all_mix)}amix=inputs={len(all_mix)}:duration=first:dropout_transition=0:normalize=0[aout]"
            )
        else:
            filter_parts.append(f"{all_mix[0]}acopy[aout]")

    # Si solo quiere Audio MP3 -> exportar rápido
    if export_format == "mp3":
        cmd = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            *input_args,
            "-filter_complex",
            ";".join(filter_parts),
            "-map",
            "[aout]",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "320k",
            "-progress",
            "pipe:1",
            "-nostats",
            output_path,
        ]
        if progress_callback:
            progress_callback(25, "Exportando mezcla de audio MP3 (320k)...")
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        _, stderr = proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"FFmpeg MP3 falló: {stderr[-600:]}")
        return {"duration": round(total_duration, 2), "resolution": "Audio MP3 320k", "encoder": "libmp3lame"}

    # Composición de Video V2 (B-Roll / Picture-in-Picture + Chroma Key)
    for p_i, ov_v in enumerate(overlay_videos):
        sid = ov_v["sourceId"]
        idx = source_idx[sid]
        v_start = max(0.0, float(ov_v.get("sourceStart", 0.0)))
        v_end = float(ov_v.get("sourceEnd", source_meta[sid]["duration"]))
        if v_end <= v_start:
            continue
        tl_start = max(0.0, float(ov_v.get("timelineStart", 0.0)))
        tl_end = tl_start + (v_end - v_start)
        scale_pct = max(10.0, min(100.0, float(ov_v.get("scale", 35.0)))) / 100.0
        target_w = max(64, int(round(width * scale_pct / 2) * 2))
        x_pct = max(0.0, min(100.0, float(ov_v.get("x", 80.0)))) / 100.0
        y_pct = max(0.0, min(100.0, float(ov_v.get("y", 78.0)))) / 100.0
        alpha = max(0.05, min(1.0, float(ov_v.get("opacity", 1.0))))
        chroma = bool(ov_v.get("chromaKey", False))
        chroma_color = str(ov_v.get("chromaColor", "#00ff00")).replace("#", "0x")
        chroma_sim = max(0.05, min(0.6, float(ov_v.get("chromaSimilarity", 0.25))))

        chroma_part = f",colorkey={chroma_color}:{chroma_sim:.2f}:0.10" if chroma else ""
        ov_lbl = f"pip{p_i}"
        next_v = f"vpip{p_i}"
        filter_parts.append(
            f"[{idx}:v]trim=start={v_start:.4f}:end={v_end:.4f},"
            f"setpts=PTS-STARTPTS+{tl_start:.4f}/TB,fps={fps},"
            f"scale={target_w}:-2:{LANCZOS_FLAGS},format=rgba{chroma_part},"
            f"colorchannelmixer=aa={alpha:.3f}[{ov_lbl}]"
        )
        filter_parts.append(
            f"[{last_v}][{ov_lbl}]overlay="
            f"x=(W-w)*{x_pct:.3f}:y=(H-h)*{y_pct:.3f}:"
            f"enable='between(t,{tl_start:.3f},{tl_end:.3f})':eof_action=pass[{next_v}]"
        )
        last_v = next_v

    # Imágenes / Logos (I1)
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
            f"[{idx}:v]scale={target_w}:-1:{LANCZOS_FLAGS},format=rgba,colorchannelmixer=aa={alpha:.3f}[{img_lbl}]"
        )
        filter_parts.append(
            f"[{last_v}][{img_lbl}]overlay="
            f"x=(W-w)*{x_pct:.3f}:y=(H-h)*{y_pct:.3f}:"
            f"enable='between(t,{i_start:.3f},{i_end:.3f})'[{next_v}]"
        )
        last_v = next_v

    # Textos / Subtítulos (T1) — renderizados con emojis a color (Pillow + NotoColorEmoji) o respaldo drawtext
    tmp_text_dir = tempfile.TemporaryDirectory(prefix="viea_txt_")
    try:
        next_input_idx = len(unique_sources)
        for j, ov in enumerate(overlays):
            text = str(ov.get("text", "")).strip()
            if not text:
                continue
            t_start = max(0.0, float(ov.get("startTime", 0.0)))
            t_end = max(t_start + 0.1, float(ov.get("endTime", total_duration)))
            font_size = int(ov.get("fontSize", 54))
            font_scale = QUALITY_FONT_SCALE.get(quality, 1.0)
            font_size = max(18, int(round(font_size * font_scale)))
            color = str(ov.get("color", "#FFFFFF"))
            font_family = str(ov.get("fontFamily", "sans"))
            font_path = FONT_MAP.get(font_family, FONT_MAP["sans"])
            bg_opacity = max(0.0, min(1.0, float(ov.get("bgOpacity", 0.55))))
            x_expr = str(ov.get("xExpr", "(w-text_w)/2"))
            y_expr = str(ov.get("yExpr", "h*0.82"))
            stroke_w = int(round(max(0.0, min(12.0, float(ov.get("strokeWidth", 0.0)))) * font_scale))
            stroke_color = str(ov.get("strokeColor", "#000000"))

            png_path = os.path.join(tmp_text_dir.name, f"txt_{j}.png")
            rendered_png = _render_text_overlay_png(
                text=text,
                font_path=font_path,
                font_size=font_size,
                color=color,
                stroke_w=stroke_w,
                stroke_color=stroke_color,
                bg_opacity=bg_opacity,
                max_width=int(width * 0.88),
                out_path=png_path,
            )

            next_v = f"vtxt{j}"
            if rendered_png:
                input_args.extend(["-i", png_path])
                txt_in = next_input_idx
                next_input_idx += 1
                ov_x = _drawtext_expr_to_overlay(x_expr, "x")
                ov_y = _drawtext_expr_to_overlay(y_expr, "y")
                filter_parts.append(
                    f"[{last_v}][{txt_in}:v]overlay=x={ov_x}:y={ov_y}:"
                    f"enable='between(t,{t_start:.3f},{t_end:.3f})'[{next_v}]"
                )
            else:
                escaped = _escape_drawtext(text)
                box_part = (
                    f"box=1:boxcolor=black@{bg_opacity:.2f}:boxborderw=14:"
                    if bg_opacity > 0.02
                    else "box=0:"
                )
                border_part = f"borderw={stroke_w}:bordercolor={stroke_color}:" if stroke_w > 0 else ""
                filter_parts.append(
                    f"[{last_v}]drawtext=fontfile={font_path}:text='{escaped}':"
                    f"fontcolor={color}:fontsize={font_size}:shadowcolor=black@0.7:shadowx=2:shadowy=2:"
                    f"{border_part}{box_part}x={x_expr}:y={y_expr}:"
                    f"enable='between(t,{t_start:.3f},{t_end:.3f})'[{next_v}]"
                )
            last_v = next_v

        # Exportar como GIF animado optimizado con paleta propia
        if export_format == "gif":
            gif_w = 540 if aspect != "9:16" else 360
            filter_parts.append(
                f"[{last_v}]fps=12,scale={gif_w}:-1:flags=lanczos,split[gs0][gs1];"
                f"[gs0]palettegen=stats_mode=diff[gp];"
                f"[gs1][gp]paletteuse=dither=bayer[vgif]"
            )
            cmd = [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-threads",
                "0",
                *input_args,
                "-filter_complex",
                ";".join(filter_parts),
                "-map",
                "[vgif]",
                "-loop",
                "0",
                output_path,
            ]
            if progress_callback:
                progress_callback(30, "Generando GIF animado con paleta optimizada...")
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            _, stderr = proc.communicate()
            if proc.returncode != 0:
                raise RuntimeError(f"FFmpeg GIF falló: {stderr[-600:]}")
            return {"duration": round(total_duration, 2), "resolution": f"GIF {gif_w}px 12fps", "encoder": "gif"}

        filter_complex = ";".join(filter_parts)
        use_gpu = _supports_nvenc()
        if bitrate_profile == "master":
            v_codec = (
                ["-c:v", "h264_nvenc", "-preset", "p7", "-rc", "vbr", "-cq", "15", "-spatial-aq", "1", "-b:v", "0"]
                if use_gpu
                else ["-c:v", "libx264", "-preset", "medium", "-crf", "15"]
            )
            audio_bitrate = "320k"
            profile_label = "Master"
        elif bitrate_profile == "standard":
            v_codec = (
                ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "22", "-b:v", "0"]
                if use_gpu
                else ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21"]
            )
            audio_bitrate = "192k"
            profile_label = "Estándar"
        else:
            v_codec = (
                ["-c:v", "h264_nvenc", "-preset", "p6", "-rc", "vbr", "-cq", "18", "-spatial-aq", "1", "-b:v", "0"]
                if use_gpu
                else ["-c:v", "libx264", "-preset", "fast", "-crf", "18"]
            )
            audio_bitrate = "256k"
            profile_label = "Alta"

        cmd = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-threads",
            "0",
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
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-c:a",
            "aac",
            "-b:a",
            audio_bitrate,
            "-movflags",
            "+faststart",
            "-progress",
            "pipe:1",
            "-nostats",
            output_path,
        ]

        if progress_callback:
            progress_callback(
                20,
                f"Renderizando {quality.upper()} · {profile_label} ({fps}fps) con {'GPU NVIDIA' if use_gpu else 'CPU'}...",
            )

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
                        progress_callback(pct, f"Renderizando {quality} {fps}fps...")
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
    finally:
        tmp_text_dir.cleanup()
