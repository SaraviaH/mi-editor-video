import { useMemo, useRef } from "react";
import {
  Redo2,
  Scissors,
  Trash2,
  Type,
  Undo2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  getClipDuration,
  getTotalTimelineDuration,
  useEditorStore,
} from "../store/useEditorStore";

export function Timeline() {
  const {
    clips,
    overlays,
    selectedClipId,
    selectedOverlayId,
    currentTime,
    zoom,
    past,
    future,
    setZoom,
    setCurrentTime,
    setIsPlaying,
    selectClip,
    selectOverlay,
    splitClipAtPlayhead,
    deleteClip,
    deleteOverlay,
    addTextOverlay,
    updateClip,
    undo,
    redo,
  } = useEditorStore();

  const tracksRef = useRef<HTMLDivElement>(null);
  const totalDuration = useMemo(() => getTotalTimelineDuration(clips), [clips]);
  const rulerDuration = Math.max(15, Math.ceil(totalDuration + 5));
  const timelineWidth = rulerDuration * zoom;

  const seekFromClientX = (clientX: number) => {
    const el = tracksRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    const t = Math.max(0, x / zoom);
    setIsPlaying(false);
    setCurrentTime(t);
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    seekFromClientX(e.clientX);
    const onMove = (ev: MouseEvent) => seekFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startTrimDrag = (
    e: React.MouseEvent,
    clipId: string,
    edge: "start" | "end",
    initialVal: number,
    speed: number
  ) => {
    e.stopPropagation();
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const deltaTimelineSec = (ev.clientX - startX) / zoom;
      const deltaSourceSec = deltaTimelineSec * (speed || 1);
      if (edge === "start") {
        updateClip(clipId, { sourceStart: initialVal + deltaSourceSec });
      } else {
        updateClip(clipId, { sourceEnd: initialVal + deltaSourceSec });
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Posiciones acumuladas de cada clip
  let cursor = 0;
  const positionedClips = clips.map((clip) => {
    const start = cursor;
    const duration = getClipDuration(clip);
    cursor += duration;
    return { clip, start, duration };
  });

  const tickStep = zoom >= 60 ? 1 : zoom >= 30 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= rulerDuration; s += tickStep) {
    ticks.push(s);
  }

  return (
    <section className="h-64 border-t border-zinc-800 bg-zinc-950 flex flex-col shrink-0 select-none">
      {/* Barra de herramientas del timeline */}
      <div className="h-10 border-b border-zinc-800 px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={splitClipAtPlayhead}
            disabled={clips.length === 0}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1 rounded-md cursor-pointer disabled:opacity-40"
            title="Dividir clip en el cabezal (Tecla S)"
          >
            <Scissors className="w-3.5 h-3.5 text-cyan-400" />
            <span>Dividir (S)</span>
          </button>

          <button
            onClick={addTextOverlay}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1 rounded-md cursor-pointer"
            title="Agregar texto o título en la posición actual"
          >
            <Type className="w-3.5 h-3.5 text-amber-400" />
            <span>+ Texto</span>
          </button>

          <button
            onClick={() => {
              if (selectedClipId) deleteClip(selectedClipId);
              else if (selectedOverlayId) deleteOverlay(selectedOverlayId);
            }}
            disabled={!selectedClipId && !selectedOverlayId}
            className="inline-flex items-center gap-1 text-xs bg-zinc-900 hover:bg-rose-500/20 border border-zinc-800 text-zinc-300 hover:text-rose-300 px-2 py-1 rounded-md cursor-pointer disabled:opacity-35"
            title="Eliminar elemento seleccionado (Supr)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-zinc-800 mx-1" />

          <button
            onClick={undo}
            disabled={past.length === 0}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
            title="Deshacer (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
            title="Rehacer (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Zoom */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom(zoom - 10)}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="Alejar zoom"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={15}
            max={140}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-24 accent-cyan-500"
          />
          <button
            onClick={() => setZoom(zoom + 10)}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="Acercar zoom"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Área de pistas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Etiquetas de pista */}
        <div className="w-24 border-r border-zinc-800 bg-zinc-950 shrink-0 flex flex-col">
          <div className="h-7 border-b border-zinc-800" />
          <div className="h-12 border-b border-zinc-800/70 px-2 flex items-center text-[11px] font-medium text-amber-400/90">
            T1 · Texto
          </div>
          <div className="h-20 border-b border-zinc-800/70 px-2 flex items-center text-[11px] font-medium text-cyan-400/90">
            V1 · Video
          </div>
        </div>

        {/* Carriles con scroll horizontal */}
        <div ref={tracksRef} className="flex-1 overflow-x-auto overflow-y-hidden relative">
          <div className="relative h-full" style={{ width: `${timelineWidth}px` }}>
            {/* Regla de tiempo */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="h-7 border-b border-zinc-800 bg-zinc-900/60 relative cursor-ew-resize"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 h-full border-l border-zinc-700/70 pl-1 text-[10px] font-mono text-zinc-400"
                  style={{ left: `${sec * zoom}px` }}
                >
                  {sec}s
                </div>
              ))}
            </div>

            {/* Pista T1: Textos */}
            <div className="h-12 border-b border-zinc-800/70 relative bg-zinc-950/60">
              {overlays.map((ov) => {
                const left = ov.startTime * zoom;
                const width = Math.max(28, (ov.endTime - ov.startTime) * zoom);
                const selected = ov.id === selectedOverlayId;
                return (
                  <div
                    key={ov.id}
                    onClick={() => selectOverlay(ov.id)}
                    className={`absolute top-1.5 bottom-1.5 rounded-md px-2 flex items-center text-xs font-medium truncate cursor-pointer border transition ${
                      selected
                        ? "bg-amber-500/35 border-amber-300 text-amber-100 ring-1 ring-amber-300"
                        : "bg-amber-500/20 border-amber-500/40 text-amber-200 hover:bg-amber-500/30"
                    }`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    {ov.text}
                  </div>
                );
              })}
            </div>

            {/* Pista V1: Video Clips */}
            <div className="h-20 border-b border-zinc-800/70 relative bg-zinc-900/20">
              {positionedClips.map(({ clip, start, duration }) => {
                const left = start * zoom;
                const width = Math.max(24, duration * zoom);
                const selected = clip.id === selectedClipId;
                return (
                  <div
                    key={clip.id}
                    onClick={() => selectClip(clip.id)}
                    className={`absolute top-2 bottom-2 rounded-lg border flex flex-col justify-between px-2.5 py-1.5 overflow-hidden cursor-pointer transition ${
                      clip.color
                    } ${selected ? "ring-2 ring-white border-white" : "opacity-90 hover:opacity-100"}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    {/* Tirador izquierdo (recorte inicio) */}
                    <div
                      onMouseDown={(e) =>
                        startTrimDrag(e, clip.id, "start", clip.sourceStart, clip.speed)
                      }
                      className="absolute left-0 top-0 bottom-0 w-2 bg-white/25 hover:bg-white/60 cursor-ew-resize"
                      title="Arrastra para recortar inicio"
                    />
                    {/* Tirador derecho (recorte fin) */}
                    <div
                      onMouseDown={(e) =>
                        startTrimDrag(e, clip.id, "end", clip.sourceEnd, clip.speed)
                      }
                      className="absolute right-0 top-0 bottom-0 w-2 bg-white/25 hover:bg-white/60 cursor-ew-resize"
                      title="Arrastra para recortar fin"
                    />

                    <p className="text-xs font-semibold text-white truncate pr-2">
                      {clip.name}
                    </p>
                    <div className="flex items-center gap-2 text-[10px] text-white/80 font-mono">
                      <span>{duration.toFixed(1)}s</span>
                      {clip.speed !== 1 && <span>{clip.speed}x</span>}
                      {clip.muted && <VolumeX className="w-3 h-3" />}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Cabezal (Playhead) */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-rose-500 pointer-events-none z-20"
              style={{ left: `${currentTime * zoom}px` }}
            >
              <div className="w-3 h-3 -ml-[5px] bg-rose-500 rotate-45 -mt-1.5 rounded-[2px]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
