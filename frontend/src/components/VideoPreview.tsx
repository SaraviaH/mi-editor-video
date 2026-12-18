import { useEffect, useMemo, useRef } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import {
  getClipAtTimelineTime,
  getTotalTimelineDuration,
  useEditorStore,
} from "../store/useEditorStore";

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function VideoPreview() {
  const {
    clips,
    overlays,
    aspectRatio,
    currentTime,
    isPlaying,
    setCurrentTime,
    setIsPlaying,
    togglePlay,
  } = useEditorStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const activeUrlRef = useRef<string>("");
  const lastFrameTsRef = useRef<number | null>(null);

  const totalDuration = useMemo(() => getTotalTimelineDuration(clips), [clips]);
  const activeHit = useMemo(
    () => getClipAtTimelineTime(clips, currentTime),
    [clips, currentTime]
  );
  const activeOverlays = useMemo(
    () =>
      overlays.filter(
        (o) => currentTime >= o.startTime && currentTime <= o.endTime
      ),
    [overlays, currentTime]
  );

  // Sincronizar el elemento <video> con el clip actual en el timeline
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

    video.playbackRate = clip.speed || 1;
    video.muted = clip.muted;
    video.volume = Math.min(1, Math.max(0, clip.volume));

    if (Math.abs(video.currentTime - sourceTime) > (isPlaying ? 0.25 : 0.05)) {
      if (video.readyState >= 1) {
        video.currentTime = sourceTime;
      } else {
        const onLoaded = () => {
          video.currentTime = sourceTime;
          if (isPlaying) video.play().catch(() => {});
        };
        video.addEventListener("loadedmetadata", onLoaded, { once: true });
      }
    }

    if (isPlaying && video.paused) {
      video.play().catch(() => {});
    } else if (!isPlaying && !video.paused) {
      video.pause();
    }
  }, [activeHit, isPlaying]);

  // Reloj ligero de reproducción (requestAnimationFrame)
  useEffect(() => {
    if (!isPlaying) {
      lastFrameTsRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (ts: number) => {
      if (lastFrameTsRef.current === null) {
        lastFrameTsRef.current = ts;
      }
      const deltaSec = (ts - lastFrameTsRef.current) / 1000;
      lastFrameTsRef.current = ts;

      const state = useEditorStore.getState();
      const total = getTotalTimelineDuration(state.clips);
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

  const frameClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] h-full max-h-[420px]"
      : aspectRatio === "1:1"
        ? "aspect-square h-full max-h-[400px]"
        : "aspect-video w-full max-w-[740px]";

  const posClass: Record<"top" | "center" | "bottom", string> = {
    top: "top-[10%]",
    center: "top-1/2 -translate-y-1/2",
    bottom: "bottom-[10%]",
  };

  return (
    <section className="flex-1 flex flex-col items-center justify-between bg-zinc-900/40 p-4 min-w-0 min-h-0">
      <div className="flex-1 w-full flex items-center justify-center min-h-0">
        <div
          className={`relative bg-black rounded-xl overflow-hidden border border-zinc-800 shadow-2xl flex items-center justify-center ${frameClass}`}
        >
          {activeHit ? (
            <video
              ref={videoRef}
              playsInline
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="text-center px-6 text-zinc-500 space-y-1">
              <p className="text-sm font-medium text-zinc-300">Vista previa ligera</p>
              <p className="text-xs">
                Agrega un clip desde el panel izquierdo para comenzar a editar sin lag.
              </p>
            </div>
          )}

          {/* Overlays de texto en tiempo real */}
          {activeOverlays.map((ov) => (
            <div
              key={ov.id}
              className={`absolute left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-black/55 font-bold text-center pointer-events-none max-w-[88%] whitespace-pre-wrap ${posClass[ov.position]}`}
              style={{
                color: ov.color,
                fontSize: `${Math.max(14, Math.round(ov.fontSize * 0.42))}px`,
              }}
            >
              {ov.text}
            </div>
          ))}
        </div>
      </div>

      {/* Controles de reproducción */}
      <div className="mt-3 flex items-center justify-center gap-3 bg-zinc-950 border border-zinc-800 px-4 py-2 rounded-xl">
        <button
          onClick={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
          title="Ir al inicio"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          onClick={() => setCurrentTime(currentTime - 1)}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
          title="-1 segundo"
        >
          <SkipBack className="w-4 h-4" />
        </button>

        <button
          onClick={togglePlay}
          disabled={clips.length === 0}
          className="w-9 h-9 rounded-full bg-cyan-500 hover:bg-cyan-400 text-zinc-950 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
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
          <SkipForward className="w-4 h-4" />
        </button>

        <div className="ml-2 font-mono text-xs text-zinc-300 tabular-nums">
          <span className="text-cyan-400">{formatTimecode(currentTime)}</span>
          <span className="text-zinc-600 mx-1">/</span>
          <span>{formatTimecode(totalDuration)}</span>
        </div>
      </div>
    </section>
  );
}
