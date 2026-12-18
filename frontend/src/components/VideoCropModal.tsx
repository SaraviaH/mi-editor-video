import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Crop,
  Lock,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  Unlock,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { FitMode, TimelineClip } from "../types/editor";
import { getPlayableUrl } from "../utils/proxyCache";
import {
  ensureFilmstrip,
  getCachedFilmstrip,
  selectClipFrames,
  subscribeFilmstrips,
} from "../utils/mediaPreviews";

function fmtTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${rem < 10 ? "0" : ""}${rem.toFixed(1)}`;
}

type DragMode =
  | "draw"
  | "move"
  | "t"
  | "b"
  | "l"
  | "r"
  | "tl"
  | "tr"
  | "bl"
  | "br";

export function VideoCropModal({
  clip,
  onClose,
}: {
  clip: TimelineClip;
  onClose: () => void;
}) {
  const { aspectRatio, setIsPlaying, updateClip } = useEditorStore();

  // Pausar reproductor principal mientras el modal está abierto (evita duplicar decodificación)
  useEffect(() => {
    setIsPlaying(false);
  }, [setIsPlaying]);

  const playableUrl = useMemo(() => getPlayableUrl(clip.previewUrl), [clip.previewUrl]);
  const totalDur = Math.max(0.2, clip.sourceDuration || clip.sourceEnd || 10);

  // Estado temporal (In / Out)
  const [srcStart, setSrcStart] = useState(clip.sourceStart);
  const [srcEnd, setSrcEnd] = useState(Math.min(totalDur, clip.sourceEnd));
  const [playTime, setPlayTime] = useState(clip.sourceStart);
  const [playing, setPlaying] = useState(false);
  const [loopSelection, setLoopSelection] = useState(true);

  // Estado espacial (Crop en % de 0..100: x1..x2, y1..y2 para dibujo libre natural)
  const [cropTop, setCropTop] = useState(clip.cropTop);
  const [cropBottom, setCropBottom] = useState(clip.cropBottom);
  const [cropLeft, setCropLeft] = useState(clip.cropLeft);
  const [cropRight, setCropRight] = useState(clip.cropRight);
  const [fitMode, setFitMode] = useState<FitMode>(clip.fitMode || "blur-fill");
  const [lockOutputRatio, setLockOutputRatio] = useState(false);

  const [filmTick, setFilmTick] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const cropBoxContainerRef = useRef<HTMLDivElement>(null);
  const trimBarRef = useRef<HTMLDivElement>(null);
  const pendingSeekRef = useRef<number | null>(null);

  useEffect(() => {
    ensureFilmstrip(clip.sourceId, clip.previewUrl, 12);
    return subscribeFilmstrips(() => setFilmTick((t) => t + 1));
  }, [clip.sourceId, clip.previewUrl]);

  const filmFrames = useMemo(() => {
    void filmTick;
    const all = getCachedFilmstrip(clip.sourceId);
    return selectClipFrames(all, 0, totalDur, 12);
  }, [clip.sourceId, totalDur, filmTick]);

  // Dibujar vista previa del resultado final en tiempo real en el <canvas> derecho (0 decodificadores extra!)
  const drawResultPreview = () => {
    const video = videoRef.current;
    const canvas = previewCanvasRef.current;
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;

    const outW = aspectRatio === "9:16" ? 216 : aspectRatio === "1:1" ? 260 : 320;
    const outH = aspectRatio === "9:16" ? 384 : aspectRatio === "1:1" ? 260 : 180;
    if (canvas.width !== outW || canvas.height !== outH) {
      canvas.width = outW;
      canvas.height = outH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const sx = (cropLeft / 100) * vw;
    const sy = (cropTop / 100) * vh;
    const sw = Math.max(16, (1 - (cropLeft + cropRight) / 100) * vw);
    const sh = Math.max(16, (1 - (cropTop + cropBottom) / 100) * vh);

    ctx.fillStyle = "#07070a";
    ctx.fillRect(0, 0, outW, outH);

    // Fondo blur si corresponde
    if (fitMode === "blur-fill") {
      ctx.save();
      ctx.filter = "blur(14px) brightness(0.65)";
      const bgScale = Math.max(outW / sw, outH / sh);
      const bw = sw * bgScale;
      const bh = sh * bgScale;
      ctx.drawImage(video, sx, sy, sw, sh, (outW - bw) / 2, (outH - bh) / 2, bw, bh);
      ctx.restore();
    }

    // Primer plano sin deformar la relación de aspecto real de la selección
    const scale =
      fitMode === "cover"
        ? Math.max(outW / sw, outH / sh)
        : Math.min(outW / sw, outH / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (outW - dw) / 2;
    const dy = (outH - dh) / 2;

    ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
  };

  // Inicializar seek limpio y listeners en el único <video> del modal
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onLoaded = () => {
      const target = pendingSeekRef.current ?? srcStart;
      video.currentTime = Math.max(0, Math.min(video.duration - 0.02, target));
    };
    const onSeeked = () => {
      if (pendingSeekRef.current !== null && Math.abs(video.currentTime - pendingSeekRef.current) > 0.04) {
        video.currentTime = pendingSeekRef.current;
        return;
      }
      pendingSeekRef.current = null;
      drawResultPreview();
    };
    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("loadeddata", drawResultPreview);

    return () => {
      video.pause();
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("loadeddata", drawResultPreview);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-dibujar vista previa al cambiar cualquier borde del recorte o el modo de adaptación
  useEffect(() => {
    drawResultPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cropTop, cropBottom, cropLeft, cropRight, fitMode, aspectRatio, playTime]);

  // Reloj sincronizado con video.currentTime durante reproducción
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!playing) {
      if (!video.paused) video.pause();
      return;
    }

    if (video.currentTime < srcStart - 0.05 || video.currentTime >= srcEnd - 0.04) {
      video.currentTime = srcStart;
    }
    video.play().catch(() => {});

    let rafId = 0;
    const tick = () => {
      if (!video) return;
      drawResultPreview();
      const t = video.currentTime;
      setPlayTime(t);
      if (t >= srcEnd - 0.04 || video.ended) {
        if (loopSelection) {
          video.currentTime = srcStart;
          if (video.paused) video.play().catch(() => {});
        } else {
          video.pause();
          setPlaying(false);
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, srcStart, srcEnd, loopSelection]);

  const seekVideoTo = (target: number) => {
    const clamped = Math.max(0, Math.min(totalDur - 0.02, target));
    setPlayTime(clamped);
    pendingSeekRef.current = clamped;
    const video = videoRef.current;
    if (video && video.readyState >= 1 && !video.seeking) {
      video.currentTime = clamped;
    }
  };

  // Interacción visual con mouse sobre el video fuente (dibujar, mover o redimensionar)
  const startCropInteraction = (e: React.MouseEvent, mode: DragMode) => {
    e.stopPropagation();
    e.preventDefault();
    const box = cropBoxContainerRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;

    const initL = cropLeft;
    const initR = cropRight;
    const initT = cropTop;
    const initB = cropBottom;
    const initW = 100 - initL - initR;
    const initH = 100 - initT - initB;

    const anchorPctX = Math.max(0, Math.min(100, ((startX - rect.left) / rect.width) * 100));
    const anchorPctY = Math.max(0, Math.min(100, ((startY - rect.top) / rect.height) * 100));

    // Proporción objetivo en espacio % del video fuente si lockOutputRatio está activo
    const targetAspect =
      aspectRatio === "9:16" ? 9 / 16 : aspectRatio === "1:1" ? 1 : 16 / 9;
    const srcAspect = rect.width / Math.max(1, rect.height);

    const onMove = (ev: MouseEvent) => {
      const curPctX = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
      const curPctY = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;

      if (mode === "draw") {
        let x1 = Math.min(anchorPctX, curPctX);
        let x2 = Math.max(anchorPctX, curPctX);
        let y1 = Math.min(anchorPctY, curPctY);
        let y2 = Math.max(anchorPctY, curPctY);
        if (x2 - x1 < 12) x2 = Math.min(100, x1 + 12);
        if (y2 - y1 < 12) y2 = Math.min(100, y1 + 12);

        if (lockOutputRatio) {
          const wPct = x2 - x1;
          const reqHPct = (wPct * srcAspect) / targetAspect;
          y2 = Math.min(100, y1 + Math.max(12, reqHPct));
        }

        // Clamping seguro compatible con FFmpeg (cada borde <= 45% si es necesario, o mínimo 10% área)
        setCropLeft(Math.round(Math.max(0, Math.min(45, x1))));
        setCropRight(Math.round(Math.max(0, Math.min(45, 100 - x2))));
        setCropTop(Math.round(Math.max(0, Math.min(45, y1))));
        setCropBottom(Math.round(Math.max(0, Math.min(45, 100 - y2))));
        return;
      }

      if (mode === "move") {
        let nextL = Math.max(0, Math.min(100 - initW, initL + dxPct));
        let nextT = Math.max(0, Math.min(100 - initH, initT + dyPct));
        const nextR = Math.max(0, 100 - (nextL + initW));
        const nextB = Math.max(0, 100 - (nextT + initH));
        // Respetar límite FFmpeg 0..45%
        if (nextL <= 45 && nextR <= 45) {
          setCropLeft(Math.round(nextL));
          setCropRight(Math.round(nextR));
        }
        if (nextT <= 45 && nextB <= 45) {
          setCropTop(Math.round(nextT));
          setCropBottom(Math.round(nextB));
        }
        return;
      }

      if (mode.includes("l")) {
        setCropLeft(Math.round(Math.max(0, Math.min(45, Math.min(88 - initR, initL + dxPct)))));
      }
      if (mode.includes("r")) {
        setCropRight(Math.round(Math.max(0, Math.min(45, Math.min(88 - initL, initR - dxPct)))));
      }
      if (mode.includes("t")) {
        setCropTop(Math.round(Math.max(0, Math.min(45, Math.min(88 - initB, initT + dyPct)))));
      }
      if (mode.includes("b")) {
        setCropBottom(Math.round(Math.max(0, Math.min(45, Math.min(88 - initT, initB - dyPct)))));
      }
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Interacción en la barra temporal inferior (In / Out / Scrubbing)
  const startTrimDrag = (e: React.MouseEvent, target: "playhead" | "start" | "end") => {
    e.stopPropagation();
    e.preventDefault();
    const bar = trimBarRef.current;
    if (!bar) return;
    setPlaying(false);
    const rect = bar.getBoundingClientRect();

    const applyPos = (clientX: number) => {
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const t = Number((ratio * totalDur).toFixed(2));
      if (target === "playhead") {
        seekVideoTo(t);
      } else if (target === "start") {
        const nextS = Math.min(srcEnd - 0.3, Math.max(0, t));
        setSrcStart(nextS);
        seekVideoTo(nextS);
      } else {
        const nextE = Math.max(srcStart + 0.3, Math.min(totalDur, t));
        setSrcEnd(nextE);
        seekVideoTo(nextE);
      }
    };

    applyPos(e.clientX);
    const onMove = (ev: MouseEvent) => applyPos(ev.clientX);
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleApply = () => {
    setPlaying(false);
    updateClip(
      clip.id,
      {
        sourceStart: Number(srcStart.toFixed(2)),
        sourceEnd: Number(srcEnd.toFixed(2)),
        cropTop,
        cropBottom,
        cropLeft,
        cropRight,
        fitMode,
      },
      true
    );
    onClose();
  };

  const startPct = (srcStart / totalDur) * 100;
  const endPct = (srcEnd / totalDur) * 100;
  const playPct = (Math.max(0, Math.min(totalDur, playTime)) / totalDur) * 100;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] rounded-3xl border border-zinc-800 bg-zinc-950 flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Cabecera */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center shrink-0">
              <Crop className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-100 truncate">
                Recorte Visual de Encuadre y Tiempo · {clip.name}
              </h3>
              <p className="text-[11px] text-zinc-400">
                Dibuja, mueve o ajusta el rectángulo con el mouse sobre el video — el resultado se adapta a{" "}
                <strong className="text-cyan-300">{aspectRatio}</strong> sin deformarse.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo dividido: Izquierda Video Fuente + Selección / Derecha Resultado Final */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Izquierda: Selección visual sobre video fuente */}
          <div className="lg:col-span-8 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-300">
                1. Selecciona el área a conservar (dibuja o arrastra con el mouse)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setLockOutputRatio((v) => !v)}
                  className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                    lockOutputRatio
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                  }`}
                  title="Bloquear proporción del rectángulo al formato de salida"
                >
                  {lockOutputRatio ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {lockOutputRatio ? `Proporción ${aspectRatio}` : "Selección Libre"}
                </button>
                <button
                  onClick={() => {
                    setCropTop(0);
                    setCropBottom(0);
                    setCropLeft(0);
                    setCropRight(0);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Sin recorte
                </button>
              </div>
            </div>

            <div className="viea-stage-dark bg-black rounded-2xl border border-zinc-800 p-2 flex items-center justify-center overflow-hidden">
              <div
                ref={cropBoxContainerRef}
                onMouseDown={(e) => startCropInteraction(e, "draw")}
                className="relative inline-block max-w-full max-h-[340px] cursor-crosshair select-none"
              >
                <video
                  ref={videoRef}
                  src={playableUrl}
                  playsInline
                  preload="auto"
                  muted
                  crossOrigin="anonymous"
                  className="block max-w-full max-h-[340px] w-auto h-auto pointer-events-none"
                />

                {/* Máscara oscura fuera de la selección */}
                <div
                  className="absolute left-0 right-0 top-0 bg-black/65 pointer-events-none"
                  style={{ height: `${cropTop}%` }}
                />
                <div
                  className="absolute left-0 right-0 bottom-0 bg-black/65 pointer-events-none"
                  style={{ height: `${cropBottom}%` }}
                />
                <div
                  className="absolute left-0 bg-black/65 pointer-events-none"
                  style={{
                    top: `${cropTop}%`,
                    bottom: `${cropBottom}%`,
                    width: `${cropLeft}%`,
                  }}
                />
                <div
                  className="absolute right-0 bg-black/65 pointer-events-none"
                  style={{
                    top: `${cropTop}%`,
                    bottom: `${cropBottom}%`,
                    width: `${cropRight}%`,
                  }}
                />

                {/* Rectángulo activo arrastrable + 8 manijas */}
                <div
                  onMouseDown={(e) => startCropInteraction(e, "move")}
                  className="absolute border-2 border-cyan-400 cursor-move shadow-[0_0_0_1px_rgba(0,0,0,0.85)]"
                  style={{
                    top: `${cropTop}%`,
                    bottom: `${cropBottom}%`,
                    left: `${cropLeft}%`,
                    right: `${cropRight}%`,
                  }}
                >
                  {/* Cuadrícula de tercios */}
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/30" />
                    <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/30" />
                    <div className="absolute top-1/3 left-0 right-0 h-px bg-white/30" />
                    <div className="absolute top-2/3 left-0 right-0 h-px bg-white/30" />
                  </div>

                  {/* Bordes */}
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "t")}
                    className="absolute -top-2 left-3 right-3 h-4 cursor-ns-resize flex items-center justify-center"
                  >
                    <div className="w-10 h-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                  </div>
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "b")}
                    className="absolute -bottom-2 left-3 right-3 h-4 cursor-ns-resize flex items-center justify-center"
                  >
                    <div className="w-10 h-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                  </div>
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "l")}
                    className="absolute -left-2 top-3 bottom-3 w-4 cursor-ew-resize flex items-center justify-center"
                  >
                    <div className="h-10 w-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                  </div>
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "r")}
                    className="absolute -right-2 top-3 bottom-3 w-4 cursor-ew-resize flex items-center justify-center"
                  >
                    <div className="h-10 w-1.5 rounded-full bg-cyan-400 border border-zinc-950" />
                  </div>

                  {/* Esquinas */}
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "tl")}
                    className="absolute -top-2 -left-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nwse-resize"
                  />
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "tr")}
                    className="absolute -top-2 -right-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nesw-resize"
                  />
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "bl")}
                    className="absolute -bottom-2 -left-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nesw-resize"
                  />
                  <div
                    onMouseDown={(e) => startCropInteraction(e, "br")}
                    className="absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-cyan-400 border-2 border-zinc-950 cursor-nwse-resize"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Derecha: Vista previa real del formato de salida fijo */}
          <div className="lg:col-span-4 flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-300">2. Vista previa ({aspectRatio})</span>
              <span className="text-[10px] font-mono text-emerald-400">Sin deformación</span>
            </div>

            <div className="viea-stage-dark bg-black rounded-2xl border border-zinc-800 p-3 w-full flex items-center justify-center min-h-[260px]">
              <canvas
                ref={previewCanvasRef}
                className="rounded-lg shadow-xl border border-zinc-800 max-h-[300px] max-w-full"
              />
            </div>

            {/* Cómo adaptar el recorte al formato fijo */}
            <div className="w-full grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  ["blur-fill", "Fondo Blur"],
                  ["contain", "Centrado"],
                  ["cover", "Llenar"],
                ] as Array<[FitMode, string]>
              ).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => setFitMode(m)}
                  className={`py-1.5 rounded-lg border transition cursor-pointer ${
                    fitMode === m
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Barra inferior: Recorte Temporal con Tira de Fotogramas + Reproducción */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-900/50 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPlaying((p) => !p)}
                className="viea-btn-primary inline-flex items-center gap-1.5 font-bold px-3.5 py-1.5 rounded-xl cursor-pointer"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playing ? "Pausar" : "Reproducir selección"}</span>
              </button>

              <button
                onClick={() => setLoopSelection((v) => !v)}
                className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1.5 rounded-xl border cursor-pointer ${
                  loopSelection
                    ? "bg-cyan-500/15 border-cyan-400/50 text-cyan-300 font-semibold"
                    : "bg-zinc-900 border-zinc-800 text-zinc-400"
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                Repetir
              </button>
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-300">
              <span>
                Inicio: <strong className="text-cyan-400">{fmtTime(srcStart)}</strong>
              </span>
              <span>
                Fin: <strong className="text-cyan-400">{fmtTime(srcEnd)}</strong>
              </span>
              <span>
                Fragmento: <strong className="text-emerald-400">{(srcEnd - srcStart).toFixed(1)}s</strong>
              </span>
            </div>
          </div>

          {/* Tira de fotogramas interactiva para recorte temporal */}
          <div
            ref={trimBarRef}
            onMouseDown={(e) => startTrimDrag(e, "playhead")}
            className="relative h-14 rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden cursor-ew-resize select-none"
          >
            {/* Fotogramas reales */}
            <div className="absolute inset-0 flex">
              {filmFrames.length > 0 ? (
                filmFrames.map((f, idx) => (
                  <img
                    key={idx}
                    src={f.dataUrl}
                    alt=""
                    draggable={false}
                    className="flex-1 h-full object-cover opacity-80 pointer-events-none"
                  />
                ))
              ) : (
                <div className="flex-1 flex items-center justify-center text-[10px] text-zinc-500">
                  Cargando fotogramas del video...
                </div>
              )}
            </div>

            {/* Zonas oscurecidas fuera del fragmento [srcStart, srcEnd] */}
            <div
              className="absolute top-0 bottom-0 left-0 bg-black/70 pointer-events-none"
              style={{ width: `${startPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 right-0 bg-black/70 pointer-events-none"
              style={{ width: `${100 - endPct}%` }}
            />

            {/* Marco del fragmento temporal seleccionado */}
            <div
              className="absolute top-0 bottom-0 border-y-2 border-cyan-400 pointer-events-none"
              style={{ left: `${startPct}%`, width: `${Math.max(1, endPct - startPct)}%` }}
            />

            {/* Manija Inicio */}
            <div
              onMouseDown={(e) => startTrimDrag(e, "start")}
              className="absolute top-0 bottom-0 w-3.5 -ml-1.5 bg-cyan-400 hover:bg-cyan-300 cursor-ew-resize z-20 flex items-center justify-center rounded-l"
              style={{ left: `${startPct}%` }}
              title="Arrastra para ajustar inicio del fragmento"
            >
              <div className="w-0.5 h-5 bg-zinc-950 rounded-full" />
            </div>

            {/* Manija Fin */}
            <div
              onMouseDown={(e) => startTrimDrag(e, "end")}
              className="absolute top-0 bottom-0 w-3.5 -ml-2 bg-cyan-400 hover:bg-cyan-300 cursor-ew-resize z-20 flex items-center justify-center rounded-r"
              style={{ left: `${endPct}%` }}
              title="Arrastra para ajustar final del fragmento"
            >
              <div className="w-0.5 h-5 bg-zinc-950 rounded-full" />
            </div>

            {/* Cabezal */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-rose-500 pointer-events-none z-30"
              style={{ left: `${playPct}%` }}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              onClick={onClose}
              className="text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-4 py-2 rounded-xl cursor-pointer"
            >
              Cancelar
            </button>
            <button
              onClick={handleApply}
              className="viea-btn-primary inline-flex items-center gap-1.5 text-xs font-bold px-5 py-2 rounded-xl cursor-pointer shadow-md"
            >
              <Check className="w-4 h-4" />
              <Scissors className="w-3.5 h-3.5" />
              <span>Aplicar recorte al video</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
