import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Columns2,
  Grid,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Snowflake,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  getAudioClipDuration,
  getClipAtTimelineTime,
  getTotalTimelineDuration,
  getVideoOverlayDuration,
  useEditorStore,
} from "../store/useEditorStore";

function formatSMPTE(sec: number, fps = 30): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe % 1) * fps);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
}

export function VideoPreview() {
  const {
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    overlays,
    tracks,
    aspectRatio,
    fps,
    currentTime,
    isPlaying,
    playbackSpeed,
    showSafeArea,
    masterVolume,
    rightPanelOpen,
    selectedOverlayId,
    selectedImageId,
    selectedVideoOverlayId,
    setCurrentTime,
    setIsPlaying,
    setShowSafeArea,
    setMasterVolume,
    toggleRightPanel,
    selectOverlay,
    selectImage,
    selectVideoOverlay,
    updateOverlay,
    updateImageOverlay,
    updateVideoOverlay,
    addFreezeFrame,
    togglePlay,
  } = useEditorStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const pipVideoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const activeUrlRef = useRef<string>("");
  const activePipUrlRef = useRef<string>("");
  const lastFrameTsRef = useRef<number | null>(null);

  const [snapFeedback, setSnapFeedback] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });

  const totalDuration = useMemo(
    () =>
      getTotalTimelineDuration(clips, audioClips, overlays, imageOverlays, overlayVideos),
    [clips, audioClips, overlays, imageOverlays, overlayVideos]
  );
  const activeHit = useMemo(
    () => getClipAtTimelineTime(clips, currentTime),
    [clips, currentTime]
  );
  const activePip = useMemo(() => {
    if (tracks.V2.hidden) return null;
    for (const v of overlayVideos) {
      const dur = getVideoOverlayDuration(v);
      const offset = currentTime - v.timelineStart;
      if (offset >= 0 && offset <= dur) {
        return { clip: v, sourceTime: v.sourceStart + offset };
      }
    }
    return null;
  }, [overlayVideos, currentTime, tracks.V2.hidden]);

  const activeImages = useMemo(
    () =>
      tracks.I1.hidden
        ? []
        : imageOverlays.filter(
            (img) => currentTime >= img.startTime && currentTime <= img.endTime
          ),
    [imageOverlays, currentTime, tracks.I1.hidden]
  );
  const activeOverlays = useMemo(
    () =>
      tracks.T1.hidden
        ? []
        : overlays.filter(
            (o) => currentTime >= o.startTime && currentTime <= o.endTime
          ),
    [overlays, currentTime, tracks.T1.hidden]
  );

  // Sincronizar V1
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeHit) {
      if (video && !video.paused) video.pause();
      return;
    }

    const { clip, sourceTime } = activeHit;
    if (activeUrlRef.current !== clip.previewUrl) {
      activeUrlRef.current = clip.previewUrl;
      video.src = clip.previewUrl;
      video.load();
    }

    const rate = clip.reverse ? 1 : Math.min(4, (clip.speed || 1) * playbackSpeed);
    video.playbackRate = rate;
    video.muted = clip.muted || tracks.V1.muted || masterVolume === 0 || clip.reverse;
    video.volume = Math.min(1, Math.max(0, clip.volume * masterVolume));

    const tolerance = clip.reverse ? 0.04 : isPlaying ? 0.28 : 0.05;
    if (Math.abs(video.currentTime - sourceTime) > tolerance) {
      if (video.readyState >= 1) {
        video.currentTime = sourceTime;
      } else {
        const onLoaded = () => {
          video.currentTime = sourceTime;
          if (isPlaying && !clip.reverse) video.play().catch(() => {});
        };
        video.addEventListener("loadedmetadata", onLoaded, { once: true });
      }
    }

    if (isPlaying && !clip.reverse && video.paused) {
      video.play().catch(() => {});
    } else if ((!isPlaying || clip.reverse) && !video.paused) {
      video.pause();
    }
  }, [activeHit, isPlaying, playbackSpeed, tracks.V1.muted, masterVolume]);

  // Sincronizar V2 (B-Roll / Picture-in-Picture)
  useEffect(() => {
    const pip = pipVideoRef.current;
    if (!pip || !activePip) {
      if (pip && !pip.paused) pip.pause();
      return;
    }

    const { clip, sourceTime } = activePip;
    if (activePipUrlRef.current !== clip.previewUrl) {
      activePipUrlRef.current = clip.previewUrl;
      pip.src = clip.previewUrl;
      pip.load();
    }

    pip.playbackRate = playbackSpeed;
    pip.muted = clip.muted || tracks.V2.muted || masterVolume === 0;
    pip.volume = Math.min(1, Math.max(0, clip.volume * masterVolume));

    if (Math.abs(pip.currentTime - sourceTime) > (isPlaying ? 0.28 : 0.06)) {
      if (pip.readyState >= 1) {
        pip.currentTime = sourceTime;
      }
    }
    if (isPlaying && pip.paused) pip.play().catch(() => {});
    else if (!isPlaying && !pip.paused) pip.pause();
  }, [activePip, isPlaying, playbackSpeed, tracks.V2.muted, masterVolume]);

  // Sincronizar A1 / A2
  useEffect(() => {
    const map = audioElsRef.current;
    const validIds = new Set(audioClips.map((a) => a.id));

    for (const [id, el] of map.entries()) {
      if (!validIds.has(id)) {
        el.pause();
        el.src = "";
        map.delete(id);
      }
    }

    for (const aclip of audioClips) {
      let el = map.get(aclip.id);
      if (!el) {
        el = new Audio(aclip.previewUrl);
        el.preload = "auto";
        map.set(aclip.id, el);
      } else if (el.src !== aclip.previewUrl && !el.src.endsWith(aclip.previewUrl)) {
        el.src = aclip.previewUrl;
      }

      const dur = getAudioClipDuration(aclip);
      const offset = currentTime - aclip.timelineStart;
      const inRange = offset >= 0 && offset < dur;
      const isTrackMuted = tracks[aclip.track].muted;

      if (!inRange || !isPlaying || aclip.muted || isTrackMuted || masterVolume === 0) {
        if (!el.paused) el.pause();
        continue;
      }

      let fadeGain = 1;
      if (aclip.fadeIn > 0.01 && offset < aclip.fadeIn) {
        fadeGain = Math.min(fadeGain, offset / aclip.fadeIn);
      }
      if (aclip.fadeOut > 0.01 && dur - offset < aclip.fadeOut) {
        fadeGain = Math.min(fadeGain, (dur - offset) / aclip.fadeOut);
      }

      el.playbackRate = playbackSpeed;
      el.muted = false;
      el.volume = Math.min(1, Math.max(0, aclip.volume * fadeGain * masterVolume));

      const targetSrcTime = aclip.sourceStart + offset;
      if (Math.abs(el.currentTime - targetSrcTime) > 0.28 && el.readyState >= 1) {
        el.currentTime = targetSrcTime;
      }
      if (el.paused) {
        if (el.readyState >= 1) el.currentTime = targetSrcTime;
        el.play().catch(() => {});
      }
    }
  }, [audioClips, currentTime, isPlaying, playbackSpeed, tracks, masterVolume]);

  useEffect(() => {
    const map = audioElsRef.current;
    return () => {
      for (const el of map.values()) {
        el.pause();
        el.src = "";
      }
      map.clear();
    };
  }, []);

  // Reloj maestro
  useEffect(() => {
    if (!isPlaying) {
      lastFrameTsRef.current = null;
      return;
    }
    let rafId = 0;
    const tick = (ts: number) => {
      if (lastFrameTsRef.current === null) lastFrameTsRef.current = ts;
      const deltaSec = ((ts - lastFrameTsRef.current) / 1000) * useEditorStore.getState().playbackSpeed;
      lastFrameTsRef.current = ts;

      const state = useEditorStore.getState();
      const total = getTotalTimelineDuration(
        state.clips,
        state.audioClips,
        state.overlays,
        state.imageOverlays,
        state.overlayVideos
      );
      const next = state.currentTime + deltaSec;
      if (next >= total) {
        state.setCurrentTime(total);
        state.setIsPlaying(false);
        return;
      }
      state.setCurrentTime(next);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Arrastre directo sobre el lienzo (Texto, Imagen I1 o Video V2 PiP)
  const startStageDrag = (
    e: React.MouseEvent,
    type: "text" | "image" | "pip",
    id: string,
    initX: number,
    initY: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (type === "text") selectOverlay(id);
    else if (type === "image") selectImage(id);
    else selectVideoOverlay(id);

    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;

    const onMove = (ev: MouseEvent) => {
      const dxPct = ((ev.clientX - startClientX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startClientY) / rect.height) * 100;
      let nx = Math.max(5, Math.min(95, initX + dxPct));
      let ny = Math.max(5, Math.min(95, initY + dyPct));

      const snapX = Math.abs(nx - 50) < 2.2;
      const snapY = Math.abs(ny - 50) < 2.2;
      if (snapX) nx = 50;
      if (snapY) ny = 50;
      setSnapGuides({ x: snapX, y: snapY });

      if (type === "text") {
        updateOverlay(id, { x: Number(nx.toFixed(1)), y: Number(ny.toFixed(1)) });
      } else if (type === "image") {
        updateImageOverlay(id, { x: Number(nx.toFixed(1)), y: Number(ny.toFixed(1)) });
      } else {
        updateVideoOverlay(id, { x: Number(nx.toFixed(1)), y: Number(ny.toFixed(1)) });
      }
    };

    const onUp = () => {
      setSnapGuides({ x: false, y: false });
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Manija de esquina estilo Figma para redimensionar I1 o V2 directo sobre el lienzo
  const startStageResize = (
    e: React.MouseEvent,
    type: "image" | "pip",
    id: string,
    initScale: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const startClientX = e.clientX;

    const onMove = (ev: MouseEvent) => {
      const dxPct = ((ev.clientX - startClientX) / rect.width) * 140;
      const nextScale = Math.round(Math.max(10, Math.min(120, initScale + dxPct)));
      if (type === "image") updateImageOverlay(id, { scale: nextScale });
      else updateVideoOverlay(id, { scale: Math.min(100, nextScale) });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const captureCurrentFrameDataUrl = (includeTexts = false): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      if (includeTexts && activeOverlays.length > 0) {
        const scaleRatio = canvas.width / 1280;
        for (const ov of activeOverlays) {
          const px = ((ov.x ?? 50) / 100) * canvas.width;
          const py = ((ov.y ?? 84) / 100) * canvas.height;
          const fontPx = Math.max(20, Math.round(ov.fontSize * scaleRatio));
          const family =
            ov.fontFamily === "serif"
              ? "Georgia, serif"
              : ov.fontFamily === "mono"
                ? "monospace"
                : "sans-serif";
          ctx.font = `bold ${fontPx}px ${family}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const metrics = ctx.measureText(ov.text);
          if (ov.bgOpacity > 0.02) {
            const padX = 18 * scaleRatio;
            const padY = 10 * scaleRatio;
            ctx.fillStyle = `rgba(0,0,0,${ov.bgOpacity})`;
            ctx.fillRect(
              px - metrics.width / 2 - padX,
              py - fontPx / 2 - padY,
              metrics.width + padX * 2,
              fontPx + padY * 2
            );
          }
          if ((ov.strokeWidth ?? 0) > 0) {
            ctx.lineWidth = (ov.strokeWidth ?? 0) * 2.2 * scaleRatio;
            ctx.strokeStyle = ov.strokeColor || "#000000";
            ctx.strokeText(ov.text, px, py);
          }
          ctx.fillStyle = ov.color || "#FFFFFF";
          ctx.fillText(ov.text, px, py);
        }
      }

      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  };

  const handleFreezeFrame = () => {
    const dataUrl = captureCurrentFrameDataUrl(false);
    if (!dataUrl) {
      setSnapFeedback("Posiciona el cabezal sobre un video");
      setTimeout(() => setSnapFeedback(null), 2200);
      return;
    }
    addFreezeFrame(dataUrl, `Freeze_${currentTime.toFixed(1)}s`);
    setSnapFeedback("Cuadro congelado añadido en I1");
    setTimeout(() => setSnapFeedback(null), 2200);
  };

  const handleDownloadSnapshot = () => {
    const dataUrl = captureCurrentFrameDataUrl(true);
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `miniatura_${currentTime.toFixed(1)}s.png`;
    a.click();
    setSnapFeedback("Miniatura PNG descargada (con textos)");
    setTimeout(() => setSnapFeedback(null), 2200);
  };

  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(50);
  const compareCanvasRef = useRef<HTMLCanvasElement>(null);

  // Dibuja el fotograma ORIGINAL sin filtros en el lado izquierdo cuando Comparar está activo
  useEffect(() => {
    if (!compareMode) return;
    let rafId = 0;
    const drawRaw = () => {
      const video = videoRef.current;
      const canvas = compareCanvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        }
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(drawRaw);
      }
    };
    drawRaw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [compareMode, isPlaying, currentTime, activeHit?.clip.id]);

  const startCompareDrag = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const move = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setCompareSplit(Math.max(5, Math.min(95, pct)));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const handleToggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  const frameClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] h-full max-h-[340px]"
      : aspectRatio === "1:1"
        ? "aspect-square h-full max-h-[330px]"
        : "aspect-video w-full max-w-[660px]";

  const fontClass: Record<"sans" | "serif" | "mono", string> = {
    sans: "font-sans",
    serif: "font-serif",
    mono: "font-mono",
  };

  // Estilos en vivo V1 (con interpolación de Keyframe zoomEnd)
  let videoStyle: React.CSSProperties = {};
  if (activeHit) {
    const { clip, offsetInClip, clipDuration } = activeHit;
    const tDur = Math.max(0.1, Math.min(clipDuration / 2, clip.transitionDuration || 0.5));
    let transOpacity = 1;
    let transScale = 1;
    let transX = 0;

    if (clip.transitionIn !== "none" && offsetInClip < tDur) {
      const p = Math.max(0, Math.min(1, offsetInClip / tDur));
      if (clip.transitionIn === "fade" || clip.transitionIn === "dissolve") {
        transOpacity = p;
      } else if (clip.transitionIn === "zoom") {
        transOpacity = p;
        transScale = 0.8 + 0.2 * p;
      } else if (clip.transitionIn === "slide-left") {
        transOpacity = Math.min(1, p * 1.4);
        transX = (1 - p) * 28;
      } else if (clip.transitionIn === "slide-right") {
        transOpacity = Math.min(1, p * 1.4);
        transX = -(1 - p) * 28;
      }
    }

    if (clip.transitionOut === "fade" && clipDuration - offsetInClip < tDur) {
      const pOut = Math.max(0, Math.min(1, (clipDuration - offsetInClip) / tDur));
      transOpacity = Math.min(transOpacity, pOut);
    }

    // Interpolación suave de Keyframe Zoom (scale -> zoomEnd)
    const clipProgress = clipDuration > 0 ? Math.max(0, Math.min(1, offsetInClip / clipDuration)) : 0;
    const zoomEnd = clip.zoomEnd ?? clip.scale;
    const liveScale = clip.scale + (zoomEnd - clip.scale) * clipProgress;

    const sx = (clip.flipH ? -1 : 1) * liveScale * transScale;
    const sy = (clip.flipV ? -1 : 1) * liveScale * transScale;
    const tx = clip.posX + transX;
    const ty = clip.posY;

    const qPreset = clip.qualityPreset ?? "none";
    const sharpAmt = clip.sharpness ?? 0;
    const extraContrast =
      qPreset === "denoise_lowlight"
        ? 1.04
        : qPreset === "ultra_detail"
          ? 1.05
          : qPreset === "anime_crisp"
            ? 1.07
            : 1.0;
    const extraSat =
      qPreset === "denoise_lowlight"
        ? 1.03
        : qPreset === "ultra_detail"
          ? 1.06
          : qPreset === "anime_crisp"
            ? 1.14
            : 1.0;
    const extraBright = qPreset === "denoise_lowlight" ? 0.05 : 0;

    const filterStr = [
      `brightness(${(1 + clip.brightness + extraBright).toFixed(2)})`,
      `contrast(${(clip.contrast * extraContrast).toFixed(2)})`,
      `saturate(${(clip.saturation * extraSat).toFixed(2)})`,
      Math.abs(clip.hue) > 0.5 ? `hue-rotate(${clip.hue}deg)` : "",
      clip.sepia > 0.02 ? `sepia(${clip.sepia.toFixed(2)})` : "",
      clip.blur > 0.1 ? `blur(${clip.blur.toFixed(1)}px)` : "",
      sharpAmt > 0.03 ? "url(#hd-sharpen-filter)" : "",
    ]
      .filter(Boolean)
      .join(" ");

    videoStyle = {
      filter: filterStr,
      opacity: clip.opacity * transOpacity,
      clipPath: `inset(${clip.cropTop}% ${clip.cropRight}% ${clip.cropBottom}% ${clip.cropLeft}%)`,
      transform: `translate(${tx}%, ${ty}%) rotate(${clip.rotation}deg) scale(${sx}, ${sy})`,
    };
  }

  const liveSharpK = activeHit ? Math.min(0.6, (activeHit.clip.sharpness ?? 0) * 0.55) : 0;
  const sharpKernel = `0 ${(-liveSharpK).toFixed(3)} 0 ${(-liveSharpK).toFixed(3)} ${(1 + 4 * liveSharpK).toFixed(3)} ${(-liveSharpK).toFixed(3)} 0 ${(-liveSharpK).toFixed(3)} 0`;
  const hasQualityBoost = Boolean(
    activeHit &&
      ((activeHit.clip.qualityPreset && activeHit.clip.qualityPreset !== "none") ||
        (activeHit.clip.sharpness ?? 0) > 0.02 ||
        (activeHit.clip.denoise ?? 0) > 0.02)
  );

  return (
    <section className="flex-1 flex flex-col bg-[#08080b] min-w-0 min-h-0">
      {/* Filtro SVG de nitidez en tiempo real para vista previa HD+ */}
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="hd-sharpen-filter">
            <feConvolveMatrix
              order="3"
              preserveAlpha="true"
              kernelMatrix={sharpKernel}
            />
          </filter>
        </defs>
      </svg>

      <div className="h-10 border-b border-zinc-800/80 px-3 flex items-center justify-between text-[11px] shrink-0 gap-2 bg-[#0c0c10]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold uppercase tracking-wider text-zinc-300">Lienzo</span>
          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-[10px] text-cyan-400">
            {aspectRatio} · {fps}fps
          </span>
          {hasQualityBoost && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[10px] text-emerald-300 font-semibold">
              HD+
            </span>
          )}
          {playbackSpeed > 1 && isPlaying && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[10px] text-amber-300">
              {playbackSpeed}x
            </span>
          )}
          {snapFeedback && (
            <span className="text-[10px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded truncate">
              {snapFeedback}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleFreezeFrame}
            disabled={!activeHit}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200 text-[11px] font-medium transition cursor-pointer disabled:opacity-35"
          >
            <Snowflake className="w-3.5 h-3.5 text-cyan-400" />
            <span>Congelar</span>
          </button>

          <button
            onClick={handleDownloadSnapshot}
            disabled={!activeHit}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200 text-[11px] font-medium transition cursor-pointer disabled:opacity-35"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span>Captura PNG</span>
          </button>

          <button
            onClick={() => setCompareMode((v) => !v)}
            disabled={!activeHit}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer disabled:opacity-35 ${
              compareMode
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
            }`}
            title="Comparar Original vs Editado (Color + HD+)"
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Comparar</span>
          </button>

          <button
            onClick={() => setShowSafeArea(!showSafeArea)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer ${
              showSafeArea
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Guías</span>
          </button>

          <button
            onClick={handleToggleFullscreen}
            disabled={!activeHit}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 text-[11px] font-medium transition cursor-pointer disabled:opacity-35"
            title="Ver lienzo en pantalla completa"
          >
            <Maximize2 className="w-3.5 h-3.5 text-zinc-300" />
          </button>

          <button
            onClick={toggleRightPanel}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 text-[11px] font-medium transition cursor-pointer"
          >
            {rightPanelOpen ? (
              <PanelRightClose className="w-3.5 h-3.5 text-zinc-400" />
            ) : (
              <PanelRightOpen className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span className="hidden xl:inline">Inspector</span>
          </button>
        </div>
      </div>

      {/* Lienzo */}
      <div className="flex-1 w-full flex items-center justify-center p-3 min-h-0">
        <div
          ref={stageRef}
          className={`relative viea-stage-dark bg-black rounded-lg overflow-hidden border border-zinc-800 shadow-[0_0_45px_rgba(0,0,0,0.85)] flex items-center justify-center select-none ${frameClass}`}
        >
          {activeHit && !tracks.V1.hidden ? (
            <>
              {/* Fondo Blur Fill (para videos horizontales en formato 9:16 o 1:1 sin barras negras) */}
              {activeHit.clip.fitMode === "blur-fill" && (
                <div
                  className="absolute inset-0 scale-110 blur-2xl opacity-75 pointer-events-none bg-center bg-cover"
                  style={{
                    backgroundImage: activeHit.clip.thumbnailUrl
                      ? `url(${activeHit.clip.thumbnailUrl})`
                      : "radial-gradient(circle, #1e293b 0%, #09090b 100%)",
                  }}
                />
              )}
              <video
                ref={videoRef}
                playsInline
                style={videoStyle}
                className={`relative z-[1] w-full h-full pointer-events-none ${
                  activeHit.clip.fitMode === "cover" ? "object-cover" : "object-contain"
                }`}
              />
              {/* Comparador Antes / Después (lado izquierdo = Original sin filtros) */}
              {compareMode && (
                <>
                  <canvas
                    ref={compareCanvasRef}
                    className={`absolute inset-0 z-[5] w-full h-full pointer-events-none ${
                      activeHit.clip.fitMode === "cover" ? "object-cover" : "object-contain"
                    }`}
                    style={{
                      clipPath: `inset(0 ${100 - compareSplit}% 0 0)`,
                    }}
                  />
                  <div
                    onMouseDown={startCompareDrag}
                    className="absolute top-0 bottom-0 z-40 w-1 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.9)] cursor-ew-resize"
                    style={{ left: `${compareSplit}%` }}
                  >
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-cyan-400 text-zinc-950 font-bold text-[10px] flex items-center justify-center shadow-lg">
                      ↔
                    </div>
                  </div>
                  <span className="absolute top-2 left-2 z-40 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-semibold uppercase tracking-wider text-zinc-300 pointer-events-none">
                    Original
                  </span>
                  <span className="absolute top-2 right-2 z-40 px-1.5 py-0.5 rounded bg-emerald-500/85 text-[9px] font-semibold uppercase tracking-wider text-zinc-950 pointer-events-none">
                    Editado (HD+)
                  </span>
                </>
              )}
            </>
          ) : (
            <div className="text-center px-6 text-zinc-500 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {tracks.V1.hidden ? "Pista V1 oculta" : "Sin señal en el cabezal"}
              </p>
              <p className="text-[11px] text-zinc-500">
                Arrastra videos, audios o imágenes al editor para empezar.
              </p>
            </div>
          )}

          {/* Viñeta */}
          {activeHit?.clip.vignette && !tracks.V1.hidden && (
            <div
              className="absolute inset-0 pointer-events-none z-10"
              style={{
                background:
                  "radial-gradient(circle, rgba(0,0,0,0) 48%, rgba(0,0,0,0.68) 100%)",
              }}
            />
          )}

          {/* Video V2 (B-Roll / Picture-in-Picture) arrastrable y redimensionable */}
          {activePip && (
            <div
              onMouseDown={(e) =>
                startStageDrag(
                  e,
                  "pip",
                  activePip.clip.id,
                  activePip.clip.x,
                  activePip.clip.y
                )
              }
              className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-md overflow-hidden shadow-xl ${
                selectedVideoOverlayId === activePip.clip.id
                  ? "ring-2 ring-indigo-400"
                  : "hover:ring-1 hover:ring-white/60"
              }`}
              style={{
                left: `${activePip.clip.x}%`,
                top: `${activePip.clip.y}%`,
                width: `${activePip.clip.scale}%`,
                opacity: activePip.clip.opacity,
              }}
              title="Arrastra para mover V2 (B-Roll / PiP)"
            >
              <video
                ref={pipVideoRef}
                playsInline
                className="w-full h-auto block pointer-events-none"
              />
              {activePip.clip.chromaKey && (
                <span className="absolute top-1 left-1 text-[9px] bg-emerald-600/90 text-white px-1 rounded pointer-events-none">
                  Chroma Key
                </span>
              )}
              {selectedVideoOverlayId === activePip.clip.id && (
                <div
                  onMouseDown={(e) =>
                    startStageResize(e, "pip", activePip.clip.id, activePip.clip.scale)
                  }
                  className="absolute right-0 bottom-0 w-3.5 h-3.5 bg-indigo-400 border-2 border-zinc-950 rounded-tl cursor-nwse-resize"
                  title="Arrastra para redimensionar"
                />
              )}
            </div>
          )}

          {/* Guías magnéticas centrales */}
          {snapGuides.x && (
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-400 shadow-[0_0_8px_#22d3ee] pointer-events-none z-40" />
          )}
          {snapGuides.y && (
            <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-400 shadow-[0_0_8px_#22d3ee] pointer-events-none z-40" />
          )}

          {/* Imágenes / Logos (I1) con manija de redimensionamiento Figma */}
          {activeImages.map((img) => {
            const isSel = img.id === selectedImageId;
            return (
              <div
                key={img.id}
                onMouseDown={(e) => startStageDrag(e, "image", img.id, img.x, img.y)}
                className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-move ${
                  isSel ? "ring-2 ring-cyan-400" : "hover:ring-1 hover:ring-white/50"
                }`}
                style={{
                  left: `${img.x}%`,
                  top: `${img.y}%`,
                  width: `${img.scale}%`,
                  opacity: img.opacity,
                }}
              >
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  draggable={false}
                  className="w-full h-auto block pointer-events-none rounded-sm"
                />
                {isSel && (
                  <div
                    onMouseDown={(e) => startStageResize(e, "image", img.id, img.scale)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-cyan-400 border-2 border-zinc-950 rounded-sm cursor-nwse-resize"
                    title="Arrastra para redimensionar"
                  />
                )}
              </div>
            );
          })}

          {showSafeArea && (
            <div className="absolute inset-0 pointer-events-none z-20">
              <div className="absolute inset-[8%] border border-dashed border-cyan-400/50 rounded-sm" />
              <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/15" />
              <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/15" />
              <div className="absolute top-1/3 left-0 right-0 h-px bg-white/15" />
              <div className="absolute top-2/3 left-0 right-0 h-px bg-white/15" />
            </div>
          )}

          {/* Textos (T1) */}
          {activeOverlays.map((ov) => {
            const elapsed = currentTime - ov.startTime;
            let animOpacity = 1;
            let animScale = 1;
            if (ov.animation === "fade" && elapsed < 0.35) {
              animOpacity = Math.max(0, elapsed / 0.35);
            } else if (ov.animation === "pop" && elapsed < 0.25) {
              const p = Math.max(0, elapsed / 0.25);
              animOpacity = p;
              animScale = 0.7 + 0.3 * p;
            }
            const isSel = ov.id === selectedOverlayId;
            return (
              <div
                key={ov.id}
                onMouseDown={(e) =>
                  startStageDrag(e, "text", ov.id, ov.x ?? 50, ov.y ?? 84)
                }
                className={`absolute px-3 py-1.5 rounded font-bold text-center max-w-[88%] whitespace-pre-wrap z-30 cursor-move ${fontClass[ov.fontFamily]} ${
                  isSel ? "ring-2 ring-cyan-400" : "hover:ring-1 hover:ring-white/60"
                }`}
                style={{
                  left: `${ov.x ?? 50}%`,
                  top: `${ov.y ?? 84}%`,
                  color: ov.color,
                  fontSize: `${Math.max(14, Math.round(ov.fontSize * 0.42))}px`,
                  backgroundColor: `rgba(0, 0, 0, ${ov.bgOpacity})`,
                  WebkitTextStroke:
                    (ov.strokeWidth ?? 0) > 0
                      ? `${Math.max(1, Math.round((ov.strokeWidth ?? 0) * 0.65))}px ${ov.strokeColor || "#000000"}`
                      : undefined,
                  paintOrder: "stroke fill",
                  textShadow: "0 2px 6px rgba(0,0,0,0.85)",
                  opacity: animOpacity,
                  transform: `translate(-50%, -50%) scale(${animScale})`,
                }}
              >
                {ov.text}
              </div>
            );
          })}
        </div>
      </div>

      {/* Transporte */}
      <div className="h-11 border-t border-zinc-800/80 bg-[#0d0d11] px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="font-mono text-xs tabular-nums flex items-center gap-1.5">
          <span className="text-cyan-400 font-semibold">{formatSMPTE(currentTime, fps)}</span>
          <span className="text-zinc-600">/</span>
          <span className="text-zinc-400">{formatSMPTE(totalDuration, fps)}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setIsPlaying(false);
              setCurrentTime(0);
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
            title="Inicio"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setCurrentTime(currentTime - 1)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
            title="-1s (Tecla J)"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={togglePlay}
            disabled={totalDuration <= 0}
            className="w-8 h-8 rounded-full bg-cyan-500 hover:bg-cyan-400 text-zinc-950 flex items-center justify-center transition cursor-pointer disabled:opacity-35 shadow-md"
            title="Reproducir / Pausar (Espacio / K / L)"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            onClick={() => setCurrentTime(currentTime + 1)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
            title="+1s"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 w-28 justify-end">
          <button
            onClick={() => setMasterVolume(masterVolume > 0 ? 0 : 1)}
            className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            {masterVolume === 0 ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={masterVolume}
            onChange={(e) => setMasterVolume(Number(e.target.value))}
            className="w-20 accent-cyan-500"
          />
        </div>
      </div>
    </section>
  );
}
