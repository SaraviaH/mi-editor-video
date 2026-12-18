import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  Volume2,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { AudioClip } from "../types/editor";
import { getPlayableUrl } from "../utils/proxyCache";
import {
  ensureRealWaveform,
  getCachedWaveform,
  subscribeWaveforms,
} from "../utils/mediaPreviews";

function fmtAudioTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${rem < 10 ? "0" : ""}${rem.toFixed(2)}`;
}

export function AudioEditorModal({
  audioClip,
  onClose,
}: {
  audioClip: AudioClip;
  onClose: () => void;
}) {
  const { setIsPlaying, updateAudioClip } = useEditorStore();

  // Pausar reproductor principal para evitar doble audio
  useEffect(() => {
    setIsPlaying(false);
  }, [setIsPlaying]);

  const playableUrl = useMemo(
    () => getPlayableUrl(audioClip.previewUrl),
    [audioClip.previewUrl]
  );

  const [totalDur, setTotalDur] = useState(
    Math.max(0.5, audioClip.sourceDuration || audioClip.sourceEnd || 10)
  );
  const [selStart, setSelStart] = useState(
    Math.max(0, Math.min(totalDur - 0.2, audioClip.sourceStart))
  );
  const [selEnd, setSelEnd] = useState(
    Math.max(audioClip.sourceStart + 0.2, Math.min(totalDur, audioClip.sourceEnd))
  );
  const [cursorTime, setCursorTime] = useState(audioClip.sourceStart);
  const [playing, setPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<"selection" | "full">("selection");
  const [loopSelection, setLoopSelection] = useState(true);
  const [waveTick, setWaveTick] = useState(0);

  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waveBoxRef = useRef<HTMLDivElement>(null);

  // Solicitar forma de onda real de alta resolución (240 barras)
  useEffect(() => {
    ensureRealWaveform(audioClip.sourceId, audioClip.previewUrl, 240);
    return subscribeWaveforms(() => setWaveTick((t) => t + 1));
  }, [audioClip.sourceId, audioClip.previewUrl]);

  const peaks = useMemo(() => {
    void waveTick;
    return (
      getCachedWaveform(audioClip.sourceId) ||
      (audioClip.waveform && audioClip.waveform.length > 0 ? audioClip.waveform : null) ||
      Array.from({ length: 120 }, (_, i) => 0.2 + 0.5 * Math.abs(Math.sin(i * 0.35)))
    );
  }, [audioClip.sourceId, audioClip.waveform, waveTick]);

  // Detectar duración real exacta al cargar metadata del <audio>
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0.2) {
        setTotalDur(el.duration);
        setSelEnd((prev) => Math.min(el.duration, Math.max(0.2, prev)));
      }
      el.currentTime = Math.max(0, Math.min(el.duration || totalDur, selStart));
    };
    const onEnded = () => {
      setPlaying(false);
    };
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("ended", onEnded);
    return () => {
      el.pause();
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("ended", onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reproducción sincronizada (audio.currentTime dirige la línea de reproducción)
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    if (!playing) {
      if (!el.paused) el.pause();
      return;
    }

    el.volume = Math.min(1, Math.max(0.1, audioClip.volume));
    el.play().catch(() => setPlaying(false));

    let rafId = 0;
    const tick = () => {
      const t = el.currentTime;
      setCursorTime(t);

      if (playMode === "selection" && t >= selEnd - 0.03) {
        if (loopSelection) {
          el.currentTime = selStart;
          if (el.paused) el.play().catch(() => {});
        } else {
          el.pause();
          el.currentTime = selStart;
          setCursorTime(selStart);
          setPlaying(false);
          return;
        }
      } else if (playMode === "full" && (t >= totalDur - 0.03 || el.ended)) {
        el.pause();
        setPlaying(false);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, playMode, selStart, selEnd, loopSelection, totalDur, audioClip.volume]);

  // Dibujar forma de onda interactiva en <canvas> con precisión retina
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 720;
    const height = canvas.clientHeight || 180;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    const rulerH = 22;
    const waveTop = rulerH + 6;
    const waveH = height - waveTop - 8;
    const midY = waveTop + waveH / 2;

    // Fondo
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(0, 0, width, height);

    // Regla superior de tiempo
    ctx.fillStyle = "#11131a";
    ctx.fillRect(0, 0, width, rulerH);
    ctx.strokeStyle = "#27272a";
    ctx.beginPath();
    ctx.moveTo(0, rulerH);
    ctx.lineTo(width, rulerH);
    ctx.stroke();

    const stepSec = totalDur > 180 ? 30 : totalDur > 60 ? 10 : totalDur > 20 ? 5 : 2;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px ui-monospace, SFMono-Regular, monospace";
    for (let s = 0; s <= totalDur; s += stepSec) {
      const x = (s / totalDur) * width;
      ctx.strokeStyle = "#27272a";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, rulerH);
      ctx.stroke();
      const mins = Math.floor(s / 60);
      const secs = Math.floor(s % 60);
      ctx.fillText(`${mins}:${String(secs).padStart(2, "0")}`, x + 3, 14);
    }

    // Región seleccionada (fondo resaltado)
    const startX = (selStart / totalDur) * width;
    const endX = (selEnd / totalDur) * width;
    ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
    ctx.fillRect(startX, rulerH, Math.max(2, endX - startX), height - rulerH);

    // Línea central sutil
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // Barras de la forma de onda real
    const n = peaks.length;
    const barGap = width / n;
    const barW = Math.max(1.5, barGap - 1);

    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * totalDur;
      const inSelection = t >= selStart && t <= selEnd;
      const amp = Math.max(0.06, Math.min(1, peaks[i]));
      const h = Math.max(4, amp * (waveH * 0.88));
      const x = i * barGap;

      ctx.fillStyle = inSelection ? "#34d399" : "rgba(100, 116, 139, 0.42)";
      ctx.fillRect(x, midY - h / 2, barW, h);
    }

    // Bordes laterales de selección
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, rulerH);
    ctx.lineTo(startX, height);
    ctx.moveTo(endX, rulerH);
    ctx.lineTo(endX, height);
    ctx.stroke();

    // Línea de reproducción (cursor rojo)
    const curX = (Math.max(0, Math.min(totalDur, cursorTime)) / totalDur) * width;
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(curX, 0);
    ctx.lineTo(curX, height);
    ctx.stroke();

    ctx.restore();
  }, [peaks, totalDur, selStart, selEnd, cursorTime]);

  const seekAudio = (t: number) => {
    const clamped = Math.max(0, Math.min(totalDur - 0.02, t));
    setCursorTime(clamped);
    const el = audioRef.current;
    if (el && el.readyState >= 1) {
      el.currentTime = clamped;
    }
  };

  // Interacción completa con mouse sobre la forma de onda
  const handleWaveMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const box = waveBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const xToTime = (clientX: number) =>
      Math.max(0, Math.min(totalDur, ((clientX - rect.left) / rect.width) * totalDur));

    const clickT = xToTime(e.clientX);

    // Clic en la regla superior -> mover cursor de reproducción
    if (relY <= 24) {
      seekAudio(clickT);
      const onMove = (ev: MouseEvent) => seekAudio(xToTime(ev.clientX));
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      return;
    }

    const startPx = (selStart / totalDur) * rect.width;
    const endPx = (selEnd / totalDur) * rect.width;
    const clickPx = e.clientX - rect.left;

    // 1. Extremo inicial
    if (Math.abs(clickPx - startPx) <= 10) {
      const onMove = (ev: MouseEvent) => {
        const t = Math.max(0, Math.min(selEnd - 0.25, xToTime(ev.clientX)));
        setSelStart(Number(t.toFixed(2)));
        seekAudio(t);
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      return;
    }

    // 2. Extremo final
    if (Math.abs(clickPx - endPx) <= 10) {
      const onMove = (ev: MouseEvent) => {
        const t = Math.max(selStart + 0.25, Math.min(totalDur, xToTime(ev.clientX)));
        setSelEnd(Number(t.toFixed(2)));
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      return;
    }

    // 3. Arrastrar dentro de la selección -> mover toda la selección manteniendo su duración
    if (clickT > selStart && clickT < selEnd) {
      const initStart = selStart;
      const span = selEnd - selStart;
      const anchorT = clickT;
      let moved = false;
      const onMove = (ev: MouseEvent) => {
        const dt = xToTime(ev.clientX) - anchorT;
        if (Math.abs(dt) > 0.05) moved = true;
        const nextS = Math.max(0, Math.min(totalDur - span, initStart + dt));
        setSelStart(Number(nextS.toFixed(2)));
        setSelEnd(Number((nextS + span).toFixed(2)));
        seekAudio(nextS);
      };
      const onUp = () => {
        if (!moved) seekAudio(clickT);
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      return;
    }

    // 4. Arrastrar fuera -> crear nueva selección manualmente
    const anchor = clickT;
    seekAudio(anchor);
    const onMove = (ev: MouseEvent) => {
      const cur = xToTime(ev.clientX);
      const s = Math.min(anchor, cur);
      const en = Math.max(anchor, cur);
      if (en - s >= 0.2) {
        setSelStart(Number(s.toFixed(2)));
        setSelEnd(Number(en.toFixed(2)));
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handlePlaySelection = () => {
    setPlayMode("selection");
    seekAudio(selStart);
    setPlaying(true);
  };

  const handlePlayFull = () => {
    setPlayMode("full");
    if (cursorTime >= totalDur - 0.1) seekAudio(0);
    setPlaying(true);
  };

  const handleTogglePlay = () => {
    if (playing) {
      setPlaying(false);
    } else {
      setPlayMode("selection");
      if (cursorTime < selStart || cursorTime >= selEnd - 0.05) {
        seekAudio(selStart);
      }
      setPlaying(true);
    }
  };

  const handleApply = () => {
    setPlaying(false);
    updateAudioClip(
      audioClip.id,
      {
        sourceStart: Number(selStart.toFixed(2)),
        sourceEnd: Number(selEnd.toFixed(2)),
      },
      true
    );
    onClose();
  };

  const selectedDuration = Math.max(0.1, selEnd - selStart);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-3xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-2xl flex flex-col"
      >
        <audio ref={audioRef} src={playableUrl} preload="auto" />

        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <Music className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-100 truncate">
                Editor de Audio · {audioClip.name}
              </h3>
              <p className="text-[11px] text-zinc-400">
                Arrastra sobre la forma de onda para seleccionar, ajusta los extremos o desliza
                la selección completa.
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

        <div className="p-5 space-y-4">
          {/* Resumen de tiempos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Total</div>
              <div className="font-mono font-bold text-zinc-100">{fmtAudioTime(totalDur)}</div>
            </div>
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Cursor</div>
              <div className="font-mono font-bold text-rose-400">{fmtAudioTime(cursorTime)}</div>
            </div>
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2">
              <div className="text-[10px] text-emerald-300 uppercase font-semibold">
                Selección
              </div>
              <div className="font-mono font-bold text-emerald-200">
                {fmtAudioTime(selectedDuration)}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase font-semibold">Pista</div>
              <div className="font-mono font-bold text-cyan-400">
                {audioClip.track} · pos {audioClip.timelineStart.toFixed(1)}s
              </div>
            </div>
          </div>

          {/* Forma de onda interactiva */}
          <div
            ref={waveBoxRef}
            onMouseDown={handleWaveMouseDown}
            className="relative h-48 rounded-2xl border border-zinc-800 overflow-hidden cursor-crosshair select-none"
          >
            <canvas ref={canvasRef} className="w-full h-full block" />
            <div className="viea-keep-white absolute bottom-2 right-2.5 text-[10px] text-zinc-400 bg-black/70 px-2 py-0.5 rounded pointer-events-none">
              Clic en regla = mover cursor · Arrastrar dentro = mover bloque · Arrastrar bordes = recortar
            </div>
          </div>

          {/* Controles sincronizados de Inicio / Fin */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-300">Inicio (s)</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    const v = Math.max(0, Number((selStart - 0.5).toFixed(2)));
                    setSelStart(v);
                    seekAudio(v);
                  }}
                  className="px-2 py-1 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer"
                >
                  -0.5s
                </button>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  max={Math.max(0, selEnd - 0.2)}
                  value={selStart}
                  onChange={(e) => {
                    const v = Math.max(0, Math.min(selEnd - 0.2, Number(e.target.value) || 0));
                    setSelStart(Number(v.toFixed(2)));
                    seekAudio(v);
                  }}
                  className="w-20 bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs font-mono text-cyan-300 text-center outline-none"
                />
                <button
                  onClick={() => {
                    const v = Math.min(selEnd - 0.2, Number((selStart + 0.5).toFixed(2)));
                    setSelStart(v);
                    seekAudio(v);
                  }}
                  className="px-2 py-1 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer"
                >
                  +0.5s
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-300">Final (s)</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    const v = Math.max(selStart + 0.2, Number((selEnd - 0.5).toFixed(2)));
                    setSelEnd(v);
                  }}
                  className="px-2 py-1 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer"
                >
                  -0.5s
                </button>
                <input
                  type="number"
                  step={0.1}
                  min={selStart + 0.2}
                  max={totalDur}
                  value={selEnd}
                  onChange={(e) => {
                    const v = Math.max(
                      selStart + 0.2,
                      Math.min(totalDur, Number(e.target.value) || totalDur)
                    );
                    setSelEnd(Number(v.toFixed(2)));
                  }}
                  className="w-20 bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs font-mono text-cyan-300 text-center outline-none"
                />
                <button
                  onClick={() => {
                    const v = Math.min(totalDur, Number((selEnd + 0.5).toFixed(2)));
                    setSelEnd(v);
                  }}
                  className="px-2 py-1 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer"
                >
                  +0.5s
                </button>
              </div>
            </div>
          </div>

          {/* Controles de reproducción */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={handleTogglePlay}
                className="viea-btn-primary inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playing ? "Pausar" : "Reproducir"}</span>
              </button>

              <button
                onClick={handlePlaySelection}
                className="inline-flex items-center gap-1.5 text-xs bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 px-3 py-2 rounded-xl cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Escuchar fragmento</span>
              </button>

              <button
                onClick={handlePlayFull}
                className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-2 rounded-xl cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>Audio completo</span>
              </button>

              <button
                onClick={() => setLoopSelection((v) => !v)}
                className={`inline-flex items-center gap-1 text-xs px-3 py-2 rounded-xl border cursor-pointer ${
                  loopSelection
                    ? "bg-cyan-500/15 border-cyan-400/50 text-cyan-300 font-semibold"
                    : "bg-zinc-900 border-zinc-800 text-zinc-400"
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Repetir</span>
              </button>
            </div>

            <button
              onClick={() => {
                setSelStart(0);
                setSelEnd(Number(totalDur.toFixed(2)));
                seekAudio(0);
              }}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Todo el audio
            </button>
          </div>
        </div>

        {/* Pie: Cancelar / Confirmar */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-900/50 flex items-center justify-end gap-2">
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
            <span>Aplicar recorte de audio</span>
          </button>
        </div>
      </div>
    </div>
  );
}
