import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Columns2,
  Crop,
  Ellipsis,
  Expand,
  Grid,
  Hand,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Snowflake,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  getAudioClipDuration,
  getClipAtTimelineTime,
  getTotalTimelineDuration,
  getVideoOverlayDuration,
  useEditorStore,
} from "../store/useEditorStore";
import {
  getPlayableUrl,
  subscribeProxyCache,
  warmProxyInBackground,
} from "../utils/proxyCache";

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
    expandedPreview,
    selectedOverlayId,
    selectedImageId,
    selectedVideoOverlayId,
    setCurrentTime,
    setIsPlaying,
    setShowSafeArea,
    setMasterVolume,
    toggleExpandedPreview,
    selectOverlay,
    selectImage,
    selectVideoOverlay,
    selectClip,
    updateClip,
    updateOverlay,
    updateImageOverlay,
    updateVideoOverlay,
    addFreezeFrame,
    togglePlay,
  } = useEditorStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const blurBgCanvasRef = useRef<HTMLCanvasElement>(null);
  const pipVideoRef = useRef<HTMLVideoElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  // Estado interno del motor de sincronización (sin fugas ni carreras de seek)
  const loadedSrcRef = useRef<string>("");
  const loadedLogicalUrlRef = useRef<string>("");
  const pendingSeekRef = useRef<number | null>(null);
  const videoClockDrivenRef = useRef<boolean>(false);
  const activePipUrlRef = useRef<string>("");
  const pendingPipSeekRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);
  const bufferTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isBuffering, setIsBuffering] = useState(false);
  const [cacheVersion, setCacheVersion] = useState(0);
  const [snapFeedback, setSnapFeedback] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });

  // Zoom y desplazamiento estrictamente visuales de la previsualización (NO afecta al exportado)
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 900, h: 480 });
  const [viewZoom, setViewZoom] = useState<number>(1);
  const [viewPan, setViewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panMode, setPanMode] = useState<boolean>(false);
  const [isPanningView, setIsPanningView] = useState<boolean>(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);

  // Medición en vivo del espacio disponible para escalar el video al máximo sin deformar
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const close = () => setMoreMenuOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [moreMenuOpen]);

  // Precargar proxies remotos en memoria (Blob URL local) para scrubbing instantáneo a 0 ms
  useEffect(() => {
    for (const c of clips) {
      if (c.previewUrl) warmProxyInBackground(c.previewUrl);
    }
    for (const v of overlayVideos) {
      if (v.previewUrl) warmProxyInBackground(v.previewUrl);
    }
    for (const a of audioClips) {
      if (a.previewUrl) warmProxyInBackground(a.previewUrl);
    }
  }, [clips, overlayVideos, audioClips]);

  useEffect(() => {
    return subscribeProxyCache(() => {
      setCacheVersion((v) => v + 1);
    });
  }, []);

  // Listeners persistentes en el <video> principal (montado una sola vez -> 0 fugas, cola de seek limpia)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const clearBufferNotice = () => {
      if (bufferTimerRef.current) {
        clearTimeout(bufferTimerRef.current);
        bufferTimerRef.current = null;
      }
      setIsBuffering(false);
    };

    const scheduleBufferNotice = () => {
      if (bufferTimerRef.current) return;
      bufferTimerRef.current = setTimeout(() => {
        setIsBuffering(true);
      }, 220);
    };

    const flushPendingSeek = () => {
      const target = pendingSeekRef.current;
      if (target === null || video.readyState < 1) return;
      const maxDur = Number.isFinite(video.duration)
        ? Math.max(0, video.duration - 0.02)
        : target;
      const clamped = Math.max(0, Math.min(maxDur, target));
      if (Math.abs(video.currentTime - clamped) > 0.03) {
        try {
          video.currentTime = clamped;
        } catch {
          // ignore if not seekable yet
        }
      } else {
        pendingSeekRef.current = null;
        clearBufferNotice();
      }
    };

    const onLoadedMetadata = () => {
      flushPendingSeek();
      const st = useEditorStore.getState();
      const hit = getClipAtTimelineTime(st.clips, st.currentTime);
      if (st.isPlaying && hit && !hit.clip.reverse && !video.seeking) {
        video.play().catch(() => {});
      }
    };

    const onSeeked = () => {
      const target = pendingSeekRef.current;
      if (target !== null) {
        const maxDur = Number.isFinite(video.duration)
          ? Math.max(0, video.duration - 0.02)
          : target;
        const clamped = Math.max(0, Math.min(maxDur, target));
        if (Math.abs(video.currentTime - clamped) > 0.04) {
          // Llegó una nueva posición mientras se decodificaba el fotograma anterior: saltar a la última
          video.currentTime = clamped;
          return;
        }
        pendingSeekRef.current = null;
      }
      clearBufferNotice();
      const st = useEditorStore.getState();
      const hit = getClipAtTimelineTime(st.clips, st.currentTime);
      if (st.isPlaying && hit && !hit.clip.reverse && video.paused) {
        video.play().catch(() => {});
      }
    };

    const onCanPlay = () => {
      clearBufferNotice();
      const st = useEditorStore.getState();
      const hit = getClipAtTimelineTime(st.clips, st.currentTime);
      if (st.isPlaying && hit && !hit.clip.reverse && video.paused && !video.seeking) {
        video.play().catch(() => {});
      }
    };

    const onWaiting = () => scheduleBufferNotice();
    const onSeeking = () => scheduleBufferNotice();
    const onPlaying = () => clearBufferNotice();

    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("seeking", onSeeking);
    video.addEventListener("playing", onPlaying);

    return () => {
      clearBufferNotice();
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("seeking", onSeeking);
      video.removeEventListener("playing", onPlaying);
    };
  }, []);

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

  // Sincronizar V1 (cola de seek sin abortos + cambio de fuente seguro + soporte Blob cache)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!activeHit || tracks.V1.hidden) {
      pendingSeekRef.current = null;
      if (!video.paused) video.pause();
      return;
    }

    const { clip, sourceTime } = activeHit;
    const playableUrl = getPlayableUrl(clip.previewUrl);

    // 1. Si cambió el clip o si el proxy remoto ya terminó de cachearse a Blob local
    const logicalChanged = loadedLogicalUrlRef.current !== clip.previewUrl;
    const upgradedToBlob =
      !logicalChanged &&
      loadedSrcRef.current !== playableUrl &&
      playableUrl.startsWith("blob:");

    if (logicalChanged || upgradedToBlob) {
      loadedLogicalUrlRef.current = clip.previewUrl;
      loadedSrcRef.current = playableUrl;
      pendingSeekRef.current = sourceTime;
      video.src = playableUrl;
      video.load();
    }

    const rate = clip.reverse ? 1 : Math.min(4, Math.max(0.25, (clip.speed || 1) * playbackSpeed));
    if (Math.abs(video.playbackRate - rate) > 0.005) {
      video.playbackRate = rate;
    }
    video.muted = clip.muted || tracks.V1.muted || masterVolume === 0 || clip.reverse;
    video.volume = Math.min(1, Math.max(0, clip.volume * masterVolume));

    // 2. Si el cambio de currentTime vino del propio reloj del <video> reproduciéndose, NO hacer seek
    if (videoClockDrivenRef.current) {
      videoClockDrivenRef.current = false;
      if (isPlaying && !clip.reverse && video.paused && video.readyState >= 2 && !video.seeking) {
        video.play().catch(() => {});
      }
      return;
    }

    // 3. Scrubbing / salto manual del usuario o cambio de clip
    const tolerance = isPlaying && !clip.reverse ? 0.35 : 0.025;
    const diff = Math.abs(video.currentTime - sourceTime);

    if (logicalChanged || upgradedToBlob || diff > tolerance) {
      const maxDur = Number.isFinite(video.duration)
        ? Math.max(0, video.duration - 0.02)
        : sourceTime;
      const clamped = Math.max(0, Math.min(maxDur, sourceTime));
      pendingSeekRef.current = clamped;

      // Solo disparar seek si metadata está lista y NO hay otro seek en vuelo
      // (si video.seeking === true, el listener 'seeked' saltará automáticamente al nuevo pendingSeekRef)
      if (video.readyState >= 1 && !video.seeking) {
        try {
          video.currentTime = clamped;
        } catch {
          // esperar loadedmetadata
        }
      }
    }

    if (isPlaying && !clip.reverse) {
      if (video.paused && video.readyState >= 2 && !video.seeking) {
        video.play().catch(() => {});
      }
    } else if (!video.paused) {
      video.pause();
    }
  }, [activeHit, isPlaying, playbackSpeed, tracks.V1.muted, tracks.V1.hidden, masterVolume, cacheVersion]);

  // Sincronizar V2 (B-Roll / Picture-in-Picture) con cola de seek sin thrashing
  useEffect(() => {
    const pip = pipVideoRef.current;
    if (!pip || !activePip) {
      pendingPipSeekRef.current = null;
      if (pip && !pip.paused) pip.pause();
      return;
    }

    const { clip, sourceTime } = activePip;
    const playableUrl = getPlayableUrl(clip.previewUrl);
    if (activePipUrlRef.current !== playableUrl) {
      activePipUrlRef.current = playableUrl;
      pendingPipSeekRef.current = sourceTime;
      pip.src = playableUrl;
      pip.load();
    }

    pip.playbackRate = playbackSpeed;
    pip.muted = clip.muted || tracks.V2.muted || masterVolume === 0;
    pip.volume = Math.min(1, Math.max(0, clip.volume * masterVolume));

    if (Math.abs(pip.currentTime - sourceTime) > (isPlaying ? 0.35 : 0.05)) {
      pendingPipSeekRef.current = sourceTime;
      if (pip.readyState >= 1 && !pip.seeking) {
        try {
          pip.currentTime = sourceTime;
        } catch {
          // wait metadata
        }
      }
    }
    if (isPlaying && pip.paused && pip.readyState >= 2 && !pip.seeking) {
      pip.play().catch(() => {});
    } else if (!isPlaying && !pip.paused) {
      pip.pause();
    }
  }, [activePip, isPlaying, playbackSpeed, tracks.V2.muted, masterVolume, cacheVersion]);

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

  // Reloj maestro SINCRONIZADO con el decodificador real del <video>
  // (el cabezal NUNCA se adelanta si el video está cargando o buscando un fotograma)
  useEffect(() => {
    if (!isPlaying) {
      lastFrameTsRef.current = null;
      return;
    }
    let rafId = 0;
    const tick = (ts: number) => {
      if (lastFrameTsRef.current === null) lastFrameTsRef.current = ts;
      const rawDelta = Math.min(0.1, Math.max(0, (ts - lastFrameTsRef.current) / 1000));
      lastFrameTsRef.current = ts;

      const state = useEditorStore.getState();
      if (!state.isPlaying) return;

      const total = getTotalTimelineDuration(
        state.clips,
        state.audioClips,
        state.overlays,
        state.imageOverlays,
        state.overlayVideos
      );

      const hit = getClipAtTimelineTime(state.clips, state.currentTime);
      const video = videoRef.current;

      // Modo A: El <video> de V1 manda sobre el reloj para sincronización exacta fotograma a fotograma
      if (hit && !hit.clip.reverse && !state.tracks.V1.hidden && video) {
        const sameClipLoaded = loadedLogicalUrlRef.current === hit.clip.previewUrl;

        // Si está cargando metadata, buscando o buffereando -> esperar sin mover el cursor
        if (
          !sameClipLoaded ||
          video.readyState < 2 ||
          video.seeking ||
          pendingSeekRef.current !== null
        ) {
          if (sameClipLoaded && video.readyState >= 2 && !video.seeking && video.paused) {
            video.play().catch(() => {});
          }
          rafId = requestAnimationFrame(tick);
          return;
        }

        if (video.paused) {
          video.play().catch(() => {});
          rafId = requestAnimationFrame(tick);
          return;
        }

        const realSrc = video.currentTime;
        const clipEnd = hit.clipStartOnTimeline + hit.clipDuration;

        // ¿Llegó al final del fragmento del clip? Saltar limpiamente al siguiente clip
        if (realSrc >= hit.clip.sourceEnd - 0.035 || video.ended) {
          const nextTime = clipEnd + 0.002;
          if (nextTime >= total - 0.01) {
            state.setCurrentTime(total);
            state.setIsPlaying(false);
            return;
          }
          state.setCurrentTime(nextTime);
          rafId = requestAnimationFrame(tick);
          return;
        }

        const realOffset = (realSrc - hit.clip.sourceStart) / (hit.clip.speed || 1);
        const syncedTimelineTime = Math.max(
          hit.clipStartOnTimeline,
          Math.min(clipEnd, hit.clipStartOnTimeline + realOffset)
        );

        if (Math.abs(syncedTimelineTime - state.currentTime) > 0.004) {
          videoClockDrivenRef.current = true;
          state.setCurrentTime(syncedTimelineTime);
        }

        rafId = requestAnimationFrame(tick);
        return;
      }

      // Modo B: Reversa o tramo sin video V1 (solo audio/imagen/texto)
      const deltaSec = rawDelta * state.playbackSpeed;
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
  const [cropMode, setCropMode] = useState(false);
  const compareCanvasRef = useRef<HTMLCanvasElement>(null);

  // Recorte interactivo directamente sobre el lienzo (8 manijas: 4 bordes + 4 esquinas)
  const startCropDrag = (
    e: React.MouseEvent,
    handle: "t" | "b" | "l" | "r" | "tl" | "tr" | "bl" | "br"
  ) => {
    if (!activeHit) return;
    e.stopPropagation();
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const { clip } = activeHit;
    const init = {
      top: clip.cropTop,
      bottom: clip.cropBottom,
      left: clip.cropLeft,
      right: clip.cropRight,
    };
    const startX = e.clientX;
    const startY = e.clientY;
    selectClip(clip.id);

    const onMove = (ev: MouseEvent) => {
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;
      const patch: Partial<typeof clip> = {};

      if (handle.includes("t")) {
        patch.cropTop = Math.round(
          Math.max(0, Math.min(45, Math.min(90 - init.bottom, init.top + dyPct)))
        );
      }
      if (handle.includes("b")) {
        patch.cropBottom = Math.round(
          Math.max(0, Math.min(45, Math.min(90 - init.top, init.bottom - dyPct)))
        );
      }
      if (handle.includes("l")) {
        patch.cropLeft = Math.round(
          Math.max(0, Math.min(45, Math.min(90 - init.right, init.left + dxPct)))
        );
      }
      if (handle.includes("r")) {
        patch.cropRight = Math.round(
          Math.max(0, Math.min(45, Math.min(90 - init.left, init.right - dxPct)))
        );
      }
      updateClip(clip.id, patch);
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Cálculo exacto del tamaño máximo del lienzo dentro del contenedor (sin recortes artificiales ni deformación)
  const targetAspect =
    aspectRatio === "9:16" ? 9 / 16 : aspectRatio === "1:1" ? 1 : 16 / 9;
  const availW = Math.max(180, viewportSize.w - 16);
  const availH = Math.max(140, viewportSize.h - 16);
  let fittedW = availW;
  let fittedH = fittedW / targetAspect;
  if (fittedH > availH) {
    fittedH = availH;
    fittedW = fittedH * targetAspect;
  }
  const stageWidthPx = Math.round(fittedW);
  const stageHeightPx = Math.round(fittedH);

  const clampPan = (x: number, y: number, z: number) => {
    if (z <= 1.001) return { x: 0, y: 0 };
    const maxX = Math.max(100, Math.round((stageWidthPx * z - availW) / 2 + 120));
    const maxY = Math.max(80, Math.round((stageHeightPx * z - availH) / 2 + 120));
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const applyViewZoom = (nextZoom: number) => {
    const clamped = Math.max(0.5, Math.min(4, Math.round(nextZoom * 100) / 100));
    setViewZoom(clamped);
    if (clamped <= 1) {
      setViewPan({ x: 0, y: 0 });
      setPanMode(false);
    } else {
      setViewPan((prev) => clampPan(prev.x, prev.y, clamped));
    }
  };

  const resetViewportView = () => {
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
    setPanMode(false);
  };

  const startViewportPan = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const initPan = { ...viewPan };
    setIsPanningView(true);

    const onMove = (ev: MouseEvent) => {
      const next = clampPan(
        initPan.x + (ev.clientX - startX),
        initPan.y + (ev.clientY - startY),
        viewZoom
      );
      setViewPan(next);
    };

    const onUp = () => {
      setIsPanningView(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Arrastre interactivo del video V1 sobre el lienzo (o desplazamiento de vista si hay Zoom > 100%)
  const startVideoPanDrag = (e: React.MouseEvent) => {
    if (e.button === 1 || ((viewZoom > 1 || panMode) && !cropMode && e.button === 0)) {
      if (e.target === e.currentTarget || panMode || e.button === 1) {
        startViewportPan(e);
        return;
      }
    }
    if (!activeHit || cropMode || e.button !== 0) return;
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const { clip } = activeHit;
    const initX = clip.posX;
    const initY = clip.posY;
    const startX = e.clientX;
    const startY = e.clientY;
    selectClip(clip.id);

    const onMove = (ev: MouseEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      let nx = Math.max(-50, Math.min(50, Math.round(initX + dx)));
      let ny = Math.max(-50, Math.min(50, Math.round(initY + dy)));
      const snapX = Math.abs(nx) < 3;
      const snapY = Math.abs(ny) < 3;
      if (snapX) nx = 0;
      if (snapY) ny = 0;
      setSnapGuides({ x: snapX, y: snapY });
      updateClip(clip.id, { posX: nx, posY: ny });
    };

    const onUp = () => {
      setSnapGuides({ x: false, y: false });
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Redimensionar texto T1 arrastrando la esquina inferior derecha
  const startTextResize = (
    e: React.MouseEvent,
    id: string,
    initFontSize: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    selectOverlay(id);
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const next = Math.round(
        Math.max(20, Math.min(140, initFontSize + (ev.clientX - startX) * 0.45))
      );
      updateOverlay(id, { fontSize: next });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Dibuja el fondo Blur Fill real en vivo (sin duplicar <video>, ~160px -> <0.2 ms) para 100% fidelidad con el exportado
  const isBlurFillActive = Boolean(
    activeHit && !tracks.V1.hidden && activeHit.clip.fitMode === "blur-fill"
  );
  useEffect(() => {
    if (!isBlurFillActive) return;
    const video = videoRef.current;
    const canvas = blurBgCanvasRef.current;
    if (!video || !canvas) return;

    const clip = activeHit?.clip;
    if (!clip) return;

    let rafId = 0;
    let lastDraw = 0;

    const drawBlurBg = () => {
      if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const sx = vw * (clip.cropLeft / 100);
      const sy = vh * (clip.cropTop / 100);
      const sw = Math.max(16, vw * (1 - (clip.cropLeft + clip.cropRight) / 100));
      const sh = Math.max(16, vh * (1 - (clip.cropTop + clip.cropBottom) / 100));

      const cw = canvas.width;
      const ch = canvas.height;
      const srcRatio = sw / sh;
      const dstRatio = cw / ch;

      let rx = sx;
      let ry = sy;
      let rw = sw;
      let rh = sh;
      if (srcRatio > dstRatio) {
        rw = sh * dstRatio;
        rx = sx + (sw - rw) / 2;
      } else {
        rh = sw / dstRatio;
        ry = sy + (sh - rh) / 2;
      }

      try {
        ctx.save();
        ctx.clearRect(0, 0, cw, ch);
        if (clip.flipH || clip.flipV) {
          ctx.translate(clip.flipH ? cw : 0, clip.flipV ? ch : 0);
          ctx.scale(clip.flipH ? -1 : 1, clip.flipV ? -1 : 1);
        }
        ctx.drawImage(video, rx, ry, rw, rh, 0, 0, cw, ch);
        ctx.restore();
      } catch {
        // Ignorar si la fuente aún no ha habilitado CORS
      }
    };

    const tick = (ts: number) => {
      if (ts - lastDraw >= 66) {
        lastDraw = ts;
        drawBlurBg();
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(tick);
      }
    };

    drawBlurBg();
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }

    video.addEventListener("loadeddata", drawBlurBg);
    video.addEventListener("seeked", drawBlurBg);
    video.addEventListener("canplay", drawBlurBg);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      video.removeEventListener("loadeddata", drawBlurBg);
      video.removeEventListener("seeked", drawBlurBg);
      video.removeEventListener("canplay", drawBlurBg);
    };
  }, [
    isBlurFillActive,
    isPlaying,
    currentTime,
    activeHit?.clip.id,
    activeHit?.clip.cropTop,
    activeHit?.clip.cropBottom,
    activeHit?.clip.cropLeft,
    activeHit?.clip.cropRight,
    activeHit?.clip.flipH,
    activeHit?.clip.flipV,
    aspectRatio,
  ]);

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

    // Cuando NO estamos editando el recorte, ajustar el escalado de la zona recortada:
    // - En "cover": llena el marco completo.
    // - En "contain" / "blur-fill": escala suavemente por el ancho recortado (1 / cwRatio)
    //   para mantener el gameplay CENTRADO con todo el entorno y efectos visibles, sin zoom excesivo.
    const cwRatio = Math.max(0.35, 1 - (clip.cropLeft + clip.cropRight) / 100);
    const chRatio = Math.max(0.35, 1 - (clip.cropTop + clip.cropBottom) / 100);
    const hasCrop =
      clip.cropTop > 0 || clip.cropBottom > 0 || clip.cropLeft > 0 || clip.cropRight > 0;
    const cropZoom =
      !cropMode && hasCrop
        ? clip.fitMode === "cover"
          ? Math.min(2.2, Math.max(1 / cwRatio, 1 / chRatio))
          : Math.min(1.65, 1 / cwRatio)
        : 1;
    const cropShiftX = !cropMode && hasCrop ? ((clip.cropRight - clip.cropLeft) / 2) * cropZoom : 0;
    const cropShiftY = !cropMode && hasCrop ? ((clip.cropBottom - clip.cropTop) / 2) * cropZoom : 0;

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
      clipPath: cropMode
        ? undefined
        : `inset(${clip.cropTop}% ${clip.cropRight}% ${clip.cropBottom}% ${clip.cropLeft}%)`,
      transform: cropMode
        ? `rotate(${clip.rotation}deg)`
        : `translate(${tx + cropShiftX}%, ${ty + cropShiftY}%) rotate(${clip.rotation}deg) scale(${(sx * cropZoom).toFixed(3)}, ${(sy * cropZoom).toFixed(3)})`,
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

      {/* Barra superior compacta y despejada del lienzo */}
      <div className="h-9 border-b border-zinc-800/80 px-3 flex items-center justify-between text-[11px] shrink-0 gap-2 bg-[#0c0c10]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-[10px] text-cyan-400 shrink-0">
            {aspectRatio} · {fps}fps
          </span>
          {hasQualityBoost && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[10px] text-emerald-300 font-semibold shrink-0">
              HD+
            </span>
          )}
          {playbackSpeed > 1 && isPlaying && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[10px] text-amber-300 shrink-0">
              {playbackSpeed}x
            </span>
          )}
          {viewZoom !== 1 && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-2 py-0.5 rounded truncate">
              Vista {Math.round(viewZoom * 100)}% · Solo previsualización
            </span>
          )}
          {snapFeedback && (
            <span className="text-[10px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded truncate">
              {snapFeedback}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => {
              setCompareMode(false);
              setCropMode((v) => !v);
            }}
            disabled={!activeHit}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer disabled:opacity-35 ${
              cropMode
                ? "bg-cyan-500 text-zinc-950 border-cyan-400 font-semibold"
                : "bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200"
            }`}
            title="Recorte interactivo directo sobre el lienzo"
          >
            <Crop className="w-3.5 h-3.5" />
            <span>{cropMode ? "Terminar" : "Recortar"}</span>
          </button>

          <button
            onClick={() => setCompareMode((v) => !v)}
            disabled={!activeHit}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer disabled:opacity-35 ${
              compareMode
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
            }`}
            title="Comparar Original vs Editado (Color + HD+)"
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Comparar</span>
          </button>

          <button
            onClick={() => setShowSafeArea(!showSafeArea)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer ${
              showSafeArea
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
            }`}
            title="Mostrar u ocultar guías de encuadre"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Guías</span>
          </button>

          {/* Menú compacto para utilidades secundarias (sin eliminar ninguna función) */}
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setMoreMenuOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 text-[11px] font-medium transition cursor-pointer"
              title="Más herramientas del lienzo (Congelar fotograma, Captura PNG)"
            >
              <Ellipsis className="w-3.5 h-3.5" />
            </button>
            {moreMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1 w-48 rounded-xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl p-1 z-50 text-xs"
              >
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleFreezeFrame();
                  }}
                  disabled={!activeHit}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                >
                  <Snowflake className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Congelar fotograma</span>
                </button>
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleDownloadSnapshot();
                  }}
                  disabled={!activeHit}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                >
                  <Camera className="w-3.5 h-3.5 text-amber-400" />
                  <span>Guardar captura PNG</span>
                </button>
              </div>
            )}
          </div>

          <button
            onClick={toggleExpandedPreview}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer ${
              expandedPreview
                ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300"
                : "bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300"
            }`}
            title={
              expandedPreview
                ? "Volver al tamaño estándar de la interfaz"
                : "Ampliar el área de previsualización del video"
            }
          >
            {expandedPreview ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Expand className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {expandedPreview ? "Normal" : "Ampliar"}
            </span>
          </button>

          <button
            onClick={handleToggleFullscreen}
            disabled={!activeHit}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 text-[11px] font-medium transition cursor-pointer disabled:opacity-35"
            title="Ver video en pantalla completa"
          >
            <Maximize2 className="w-3.5 h-3.5 text-zinc-300" />
          </button>
        </div>
      </div>

      {/* Lienzo principal maximizado con zoom y desplazamiento solo visual */}
      <div
        ref={viewportRef}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            applyViewZoom(viewZoom + (e.deltaY < 0 ? 0.15 : -0.15));
          }
        }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && (viewZoom > 1 || panMode || e.button === 1)) {
            startViewportPan(e);
          }
        }}
        className={`flex-1 w-full flex items-center justify-center p-2 min-h-0 overflow-hidden relative bg-[#07070a] ${
          isPanningView
            ? "cursor-grabbing"
            : viewZoom > 1 || panMode
              ? "cursor-grab"
              : ""
        }`}
      >
        <div
          style={{
            transform: `translate3d(${viewPan.x}px, ${viewPan.y}px, 0) scale(${viewZoom})`,
            transformOrigin: "center center",
            transition: isPanningView ? "none" : "transform 110ms ease-out",
          }}
          className="flex items-center justify-center shrink-0"
        >
          <div
            ref={stageRef}
            onMouseDown={startVideoPanDrag}
            style={{
              width: `${stageWidthPx}px`,
              height: `${stageHeightPx}px`,
            }}
            className={`relative viea-stage-dark bg-black rounded-lg overflow-hidden border border-zinc-800/90 shadow-[0_0_50px_rgba(0,0,0,0.9)] flex items-center justify-center select-none ${
              isPanningView
                ? "cursor-grabbing"
                : viewZoom > 1 || panMode
                  ? "cursor-grab"
                  : !cropMode && activeHit
                    ? "cursor-grab active:cursor-grabbing"
                    : ""
            }`}
          >
          {/* Fondo Blur Fill real en vivo (100% igual al video exportado) */}
          {isBlurFillActive && (
            <canvas
              ref={blurBgCanvasRef}
              width={aspectRatio === "9:16" ? 108 : aspectRatio === "1:1" ? 144 : 192}
              height={aspectRatio === "9:16" ? 192 : aspectRatio === "1:1" ? 144 : 108}
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl brightness-90 opacity-95 pointer-events-none"
            />
          )}

          {/* Elemento <video> montado permanentemente para evitar pérdida de src/buffer al hacer scrubbing */}
          <video
            ref={videoRef}
            crossOrigin="anonymous"
            playsInline
            preload="auto"
            style={videoStyle}
            className={
              activeHit && !tracks.V1.hidden
                ? `relative z-[1] w-full h-full pointer-events-none ${
                    activeHit.clip.fitMode === "cover" ? "object-cover" : "object-contain"
                  }`
                : "hidden"
            }
          />

          {/* Indicador sutil solo si un salto de fotograma remoto tarda >220 ms */}
          {activeHit && !tracks.V1.hidden && isBuffering && (
            <div className="viea-keep-white absolute bottom-3 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/75 border border-zinc-700/70 text-[10px] text-cyan-200 pointer-events-none">
              <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
              <span>Cargando fotograma...</span>
            </div>
          )}

          {activeHit && !tracks.V1.hidden ? (
            <>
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

          {/* Marco de Recorte Interactivo (estilo Figma / CapCut) */}
          {cropMode && activeHit && !tracks.V1.hidden && (
            <div className="absolute inset-0 z-50">
              {/* Máscara oscura fuera de la selección */}
              <div
                className="absolute left-0 right-0 top-0 bg-black/65 pointer-events-none"
                style={{ height: `${activeHit.clip.cropTop}%` }}
              />
              <div
                className="absolute left-0 right-0 bottom-0 bg-black/65 pointer-events-none"
                style={{ height: `${activeHit.clip.cropBottom}%` }}
              />
              <div
                className="absolute left-0 bg-black/65 pointer-events-none"
                style={{
                  top: `${activeHit.clip.cropTop}%`,
                  bottom: `${activeHit.clip.cropBottom}%`,
                  width: `${activeHit.clip.cropLeft}%`,
                }}
              />
              <div
                className="absolute right-0 bg-black/65 pointer-events-none"
                style={{
                  top: `${activeHit.clip.cropTop}%`,
                  bottom: `${activeHit.clip.cropBottom}%`,
                  width: `${activeHit.clip.cropRight}%`,
                }}
              />

              {/* Rectángulo activo de selección */}
              <div
                className="absolute border-2 border-cyan-400 shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                style={{
                  top: `${activeHit.clip.cropTop}%`,
                  bottom: `${activeHit.clip.cropBottom}%`,
                  left: `${activeHit.clip.cropLeft}%`,
                  right: `${activeHit.clip.cropRight}%`,
                }}
              >
                {/* Regla de tercios */}
                <div className="absolute inset-0 pointer-events-none">
                  <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/30" />
                  <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/30" />
                  <div className="absolute top-1/3 left-0 right-0 h-px bg-white/30" />
                  <div className="absolute top-2/3 left-0 right-0 h-px bg-white/30" />
                </div>

                {/* 4 Bordes arrastrables */}
                <div
                  onMouseDown={(e) => startCropDrag(e, "t")}
                  className="absolute -top-2 left-3 right-3 h-4 cursor-ns-resize flex items-center justify-center"
                >
                  <div className="w-10 h-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                </div>
                <div
                  onMouseDown={(e) => startCropDrag(e, "b")}
                  className="absolute -bottom-2 left-3 right-3 h-4 cursor-ns-resize flex items-center justify-center"
                >
                  <div className="w-10 h-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                </div>
                <div
                  onMouseDown={(e) => startCropDrag(e, "l")}
                  className="absolute -left-2 top-3 bottom-3 w-4 cursor-ew-resize flex items-center justify-center"
                >
                  <div className="h-10 w-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                </div>
                <div
                  onMouseDown={(e) => startCropDrag(e, "r")}
                  className="absolute -right-2 top-3 bottom-3 w-4 cursor-ew-resize flex items-center justify-center"
                >
                  <div className="h-10 w-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                </div>

                {/* 4 Esquinas arrastrables */}
                <div
                  onMouseDown={(e) => startCropDrag(e, "tl")}
                  className="absolute -top-2 -left-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nwse-resize"
                />
                <div
                  onMouseDown={(e) => startCropDrag(e, "tr")}
                  className="absolute -top-2 -right-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nesw-resize"
                />
                <div
                  onMouseDown={(e) => startCropDrag(e, "bl")}
                  className="absolute -bottom-2 -left-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nesw-resize"
                />
                <div
                  onMouseDown={(e) => startCropDrag(e, "br")}
                  className="absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nwse-resize"
                />
              </div>

              {/* Barra flotante de acciones de recorte */}
              <div className="viea-keep-white absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-zinc-950/90 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-[10px] shadow-xl">
                <span className="font-mono text-cyan-300 hidden sm:inline">
                  ↑{activeHit.clip.cropTop}% ↓{activeHit.clip.cropBottom}% ←{activeHit.clip.cropLeft}% →{activeHit.clip.cropRight}%
                </span>
                <button
                  onClick={() =>
                    updateClip(
                      activeHit.clip.id,
                      {
                        cropTop: 10,
                        cropBottom: 15,
                        cropLeft: 12,
                        cropRight: 10,
                        fitMode: "blur-fill",
                      },
                      true
                    )
                  }
                  className="px-2 py-0.5 rounded bg-indigo-500/30 hover:bg-indigo-500/45 border border-indigo-400/50 text-indigo-200 font-semibold cursor-pointer whitespace-nowrap"
                >
                  Sin HUD Centrado
                </button>
                <button
                  onClick={() =>
                    updateClip(
                      activeHit.clip.id,
                      { cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 },
                      true
                    )
                  }
                  className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                >
                  Reset
                </button>
                <button
                  onClick={() => setCropMode(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-bold cursor-pointer"
                >
                  <Check className="w-3 h-3" /> Listo
                </button>
              </div>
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
                {isSel && (
                  <div
                    onMouseDown={(e) => startTextResize(e, ov.id, ov.fontSize)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-amber-400 border-2 border-zinc-950 rounded-sm cursor-nwse-resize"
                    title="Arrastra para cambiar el tamaño del texto"
                  />
                )}
              </div>
            );
          })}
        </div>
        </div>

        {/* Aviso flotante de desplazamiento cuando el zoom visual está activo */}
        {viewZoom > 1 && (
          <div className="viea-keep-white absolute bottom-2.5 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-950/90 border border-cyan-500/40 text-[10px] text-cyan-200 shadow-xl backdrop-blur-sm">
            <Hand className="w-3 h-3 text-cyan-400" />
            <span>Arrastra para mover la vista ({Math.round(viewZoom * 100)}%)</span>
            <button
              onClick={resetViewportView}
              className="px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 font-semibold cursor-pointer"
            >
              Restablecer
            </button>
          </div>
        )}
      </div>

      {/* Barra de transporte + Zoom visual de previsualización (solo afecta la vista del editor) */}
      <div className="h-10 border-t border-zinc-800/80 bg-[#0d0d11] px-3 flex items-center justify-between gap-2 shrink-0">
        {/* Izquierda: Timecode + Volumen maestro */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="font-mono text-xs tabular-nums flex items-center gap-1 shrink-0">
            <span className="text-cyan-400 font-semibold">{formatSMPTE(currentTime, fps)}</span>
            <span className="text-zinc-600">/</span>
            <span className="text-zinc-400">{formatSMPTE(totalDuration, fps)}</span>
          </div>

          <div className="hidden md:flex items-center gap-1.5">
            <button
              onClick={() => setMasterVolume(masterVolume > 0 ? 0 : 1)}
              className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
              title="Silenciar / Activar volumen de reproducción"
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
              className="w-16 accent-cyan-500"
              title="Volumen de previsualización"
            />
          </div>
        </div>

        {/* Centro: Controles de reproducción */}
        <div className="flex items-center gap-1 shrink-0">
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
            className="w-7 h-7 rounded-full bg-cyan-500 hover:bg-cyan-400 text-zinc-950 flex items-center justify-center transition cursor-pointer disabled:opacity-35 shadow-md"
            title="Reproducir / Pausar (Espacio / K / L)"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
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

        {/* Derecha: Zoom visual de la vista previa (50% - 400%) + Mano + Restablecer */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setPanMode((v) => !v)}
            disabled={viewZoom <= 1}
            className={`p-1 rounded-md border text-[10px] transition cursor-pointer disabled:opacity-30 ${
              panMode || viewZoom > 1
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
            }`}
            title="Arrastrar para desplazar el video ampliado"
          >
            <Hand className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => applyViewZoom(viewZoom - 0.25)}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="Alejar vista previa"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <input
            type="range"
            min={50}
            max={400}
            step={5}
            value={Math.round(viewZoom * 100)}
            onChange={(e) => applyViewZoom(Number(e.target.value) / 100)}
            className="w-20 sm:w-24 accent-cyan-400 cursor-pointer"
            title="Zoom de previsualización (solo visual, no altera el video exportado)"
            aria-label="Zoom de previsualización"
          />

          <button
            onClick={() => applyViewZoom(viewZoom + 0.25)}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="Acercar vista previa"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <span className="font-mono text-[10px] text-cyan-300 w-9 text-right tabular-nums">
            {Math.round(viewZoom * 100)}%
          </span>

          <button
            onClick={resetViewportView}
            disabled={viewZoom === 1 && viewPan.x === 0 && viewPan.y === 0}
            className="px-2 py-0.5 rounded-md border text-[10px] font-medium transition cursor-pointer disabled:opacity-35 bg-zinc-900 hover:bg-zinc-800 border-zinc-700/80 text-zinc-200"
            title="Restablecer zoom y posición de la vista previa (100%)"
          >
            Restablecer
          </button>
        </div>
      </div>
    </section>
  );
}
