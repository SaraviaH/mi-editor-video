import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Grid,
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
    audioClips,
    imageOverlays,
    overlays,
    tracks,
    aspectRatio,
    fps,
    currentTime,
    isPlaying,
    showSafeArea,
    masterVolume,
    rightPanelOpen,
    selectedOverlayId,
    selectedImageId,
    setCurrentTime,
    setIsPlaying,
    setShowSafeArea,
    setMasterVolume,
    toggleRightPanel,
    selectOverlay,
    selectImage,
    updateOverlay,
    updateImageOverlay,
    addFreezeFrame,
    togglePlay,
  } = useEditorStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const activeUrlRef = useRef<string>("");
  const lastFrameTsRef = useRef<number | null>(null);

  const [snapFeedback, setSnapFeedback] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });

  const totalDuration = useMemo(
    () => getTotalTimelineDuration(clips, audioClips, overlays, imageOverlays),
    [clips, audioClips, overlays, imageOverlays]
  );
  const activeHit = useMemo(
    () => getClipAtTimelineTime(clips, currentTime),
    [clips, currentTime]
  );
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

  // Sincronizar <video>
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

    video.playbackRate = clip.reverse ? 1 : clip.speed || 1;
    video.muted = clip.muted || tracks.V1.muted || masterVolume === 0 || clip.reverse;
    video.volume = Math.min(1, Math.max(0, clip.volume * masterVolume));

    const tolerance = clip.reverse ? 0.04 : isPlaying ? 0.25 : 0.05;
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
  }, [activeHit, isPlaying, tracks.V1.muted, masterVolume]);

  // Sincronizar pistas de audio A1 / A2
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

      el.muted = false;
      el.volume = Math.min(1, Math.max(0, aclip.volume * fadeGain * masterVolume));

      const targetSrcTime = aclip.sourceStart + offset;
      if (Math.abs(el.currentTime - targetSrcTime) > 0.25 && el.readyState >= 1) {
        el.currentTime = targetSrcTime;
      }
      if (el.paused) {
        if (el.readyState >= 1) el.currentTime = targetSrcTime;
        el.play().catch(() => {});
      }
    }
  }, [audioClips, currentTime, isPlaying, tracks, masterVolume]);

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
      const deltaSec = (ts - lastFrameTsRef.current) / 1000;
      lastFrameTsRef.current = ts;

      const state = useEditorStore.getState();
      const total = getTotalTimelineDuration(
        state.clips,
        state.audioClips,
        state.overlays,
        state.imageOverlays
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

  // Arrastre directo sobre el lienzo (estilo Figma con imán al centro 50%)
  const startStageDrag = (
    e: React.MouseEvent,
    type: "text" | "image",
    id: string,
    initX: number,
    initY: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (type === "text") selectOverlay(id);
    else selectImage(id);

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
      } else {
        updateImageOverlay(id, { x: Number(nx.toFixed(1)), y: Number(ny.toFixed(1)) });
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

  const captureCurrentFrameDataUrl = (): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  };

  const handleFreezeFrame = () => {
    const dataUrl = captureCurrentFrameDataUrl();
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
    const dataUrl = captureCurrentFrameDataUrl();
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `miniatura_${currentTime.toFixed(1)}s.png`;
    a.click();
    setSnapFeedback("Miniatura PNG descargada");
    setTimeout(() => setSnapFeedback(null), 2200);
  };

  const frameClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] h-full max-h-[350px]"
      : aspectRatio === "1:1"
        ? "aspect-square h-full max-h-[340px]"
        : "aspect-video w-full max-w-[680px]";

  const fontClass: Record<"sans" | "serif" | "mono", string> = {
    sans: "font-sans",
    serif: "font-serif",
    mono: "font-mono",
  };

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

    const sx = (clip.flipH ? -1 : 1) * clip.scale * transScale;
    const sy = (clip.flipV ? -1 : 1) * clip.scale * transScale;
    const tx = clip.posX + transX;
    const ty = clip.posY;

    const filterStr = [
      `brightness(${(1 + clip.brightness).toFixed(2)})`,
      `contrast(${clip.contrast.toFixed(2)})`,
      `saturate(${clip.saturation.toFixed(2)})`,
      Math.abs(clip.hue) > 0.5 ? `hue-rotate(${clip.hue}deg)` : "",
      clip.sepia > 0.02 ? `sepia(${clip.sepia.toFixed(2)})` : "",
      clip.blur > 0.1 ? `blur(${clip.blur.toFixed(1)}px)` : "",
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

  return (
    <section className="flex-1 flex flex-col bg-[#08080b] min-w-0 min-h-0">
      {/* Barra superior del monitor con botones rectangulares icono + texto */}
      <div className="h-10 border-b border-zinc-800/80 px-3 flex items-center justify-between text-[11px] shrink-0 gap-2 bg-[#0c0c10]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold uppercase tracking-wider text-zinc-300">
            Lienzo
          </span>
          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-[10px] text-cyan-400">
            {aspectRatio} · {fps}fps
          </span>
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
            title="Congelar el cuadro actual en la pista I1"
          >
            <Snowflake className="w-3.5 h-3.5 text-cyan-400" />
            <span>Congelar</span>
          </button>

          <button
            onClick={handleDownloadSnapshot}
            disabled={!activeHit}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200 text-[11px] font-medium transition cursor-pointer disabled:opacity-35"
            title="Guardar cuadro actual como imagen PNG"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span>Captura PNG</span>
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
            onClick={toggleRightPanel}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 text-[11px] font-medium transition cursor-pointer"
            title="Mostrar u ocultar Inspector derecho"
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

      {/* Área del lienzo interactivo */}
      <div className="flex-1 w-full flex items-center justify-center p-3 min-h-0">
        <div
          ref={stageRef}
          className={`relative bg-black rounded-lg overflow-hidden border border-zinc-800 shadow-[0_0_45px_rgba(0,0,0,0.85)] flex items-center justify-center select-none ${frameClass}`}
        >
          {activeHit && !tracks.V1.hidden ? (
            <video
              ref={videoRef}
              playsInline
              style={videoStyle}
              className={`w-full h-full pointer-events-none ${
                activeHit.clip.fitMode === "cover" ? "object-cover" : "object-contain"
              }`}
            />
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

          {/* Guías magnéticas centrales estilo Figma al arrastrar capas */}
          {snapGuides.x && (
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-400 shadow-[0_0_8px_#22d3ee] pointer-events-none z-40" />
          )}
          {snapGuides.y && (
            <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-400 shadow-[0_0_8px_#22d3ee] pointer-events-none z-40" />
          )}

          {/* Imágenes / Logos arrastrables directo en el lienzo (I1) */}
          {activeImages.map((img) => {
            const isSel = img.id === selectedImageId;
            return (
              <img
                key={img.id}
                src={img.previewUrl}
                alt={img.name}
                draggable={false}
                onMouseDown={(e) => startStageDrag(e, "image", img.id, img.x, img.y)}
                className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-sm cursor-move transition-shadow ${
                  isSel
                    ? "ring-2 ring-cyan-400 shadow-[0_0_0_1px_rgba(34,211,238,0.5)]"
                    : "hover:ring-1 hover:ring-white/50"
                }`}
                style={{
                  left: `${img.x}%`,
                  top: `${img.y}%`,
                  width: `${img.scale}%`,
                  opacity: img.opacity,
                }}
                title="Arrastra para mover sobre el video"
              />
            );
          })}

          {/* Guías de zona segura */}
          {showSafeArea && (
            <div className="absolute inset-0 pointer-events-none z-20">
              <div className="absolute inset-[8%] border border-dashed border-cyan-400/50 rounded-sm" />
              <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/15" />
              <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/15" />
              <div className="absolute top-1/3 left-0 right-0 h-px bg-white/15" />
              <div className="absolute top-2/3 left-0 right-0 h-px bg-white/15" />
            </div>
          )}

          {/* Textos arrastrables directo en el lienzo (T1) */}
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
                  isSel
                    ? "ring-2 ring-cyan-400"
                    : "hover:ring-1 hover:ring-white/60"
                }`}
                style={{
                  left: `${ov.x ?? 50}%`,
                  top: `${ov.y ?? 84}%`,
                  color: ov.color,
                  fontSize: `${Math.max(14, Math.round(ov.fontSize * 0.42))}px`,
                  backgroundColor: `rgba(0, 0, 0, ${ov.bgOpacity})`,
                  textShadow: "0 2px 6px rgba(0,0,0,0.85)",
                  opacity: animOpacity,
                  transform: `translate(-50%, -50%) scale(${animScale})`,
                }}
                title="Arrastra para mover el texto libremente"
              >
                {ov.text}
              </div>
            );
          })}
        </div>
      </div>

      {/* Barra de transporte */}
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
            title="Ir al inicio"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setCurrentTime(currentTime - 1)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
            title="-1 segundo"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={togglePlay}
            disabled={totalDuration <= 0}
            className="w-8 h-8 rounded-full bg-cyan-500 hover:bg-cyan-400 text-zinc-950 flex items-center justify-center transition cursor-pointer disabled:opacity-35 shadow-md"
            title="Reproducir / Pausar (Espacio)"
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
            title="+1 segundo"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 w-28 justify-end">
          <button
            onClick={() => setMasterVolume(masterVolume > 0 ? 0 : 1)}
            className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
            title="Volumen maestro"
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
