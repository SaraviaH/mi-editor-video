import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Gauge,
  Sliders,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from "lucide-react";
import { getClipDuration, useEditorStore } from "../store/useEditorStore";

export function Inspector() {
  const {
    clips,
    overlays,
    selectedClipId,
    selectedOverlayId,
    updateClip,
    moveClip,
    duplicateClip,
    deleteClip,
    updateOverlay,
    deleteOverlay,
  } = useEditorStore();

  const clip = clips.find((c) => c.id === selectedClipId) || null;
  const overlay = overlays.find((o) => o.id === selectedOverlayId) || null;

  return (
    <aside className="w-72 border-l border-zinc-800 bg-zinc-950/80 flex flex-col shrink-0 min-h-0">
      <div className="p-3 border-b border-zinc-800 flex items-center gap-2">
        <Sliders className="w-3.5 h-3.5 text-zinc-400" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Inspector
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {clip ? (
          <>
            <div>
              <p className="text-xs font-semibold text-zinc-100 truncate" title={clip.name}>
                {clip.name}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Duración en timeline: {getClipDuration(clip).toFixed(2)}s
              </p>
            </div>

            {/* Recorte exacto */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Recorte (segundos)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Inicio</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={clip.sourceEnd - 0.1}
                    value={Number(clip.sourceStart.toFixed(2))}
                    onChange={(e) =>
                      updateClip(clip.id, { sourceStart: Number(e.target.value) }, true)
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none focus:border-cyan-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Fin</span>
                  <input
                    type="number"
                    step="0.1"
                    min={clip.sourceStart + 0.1}
                    max={clip.sourceDuration}
                    value={Number(clip.sourceEnd.toFixed(2))}
                    onChange={(e) =>
                      updateClip(clip.id, { sourceEnd: Number(e.target.value) }, true)
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none focus:border-cyan-500"
                  />
                </label>
              </div>
            </div>

            {/* Audio */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                  {clip.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  Volumen ({clip.muted ? "0%" : `${Math.round(clip.volume * 100)}%`})
                </span>
                <button
                  onClick={() => updateClip(clip.id, { muted: !clip.muted }, true)}
                  className={`text-[11px] px-2 py-0.5 rounded border cursor-pointer ${
                    clip.muted
                      ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                      : "bg-zinc-900 text-zinc-300 border-zinc-700"
                  }`}
                >
                  {clip.muted ? "Silenciado" : "Silenciar"}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                disabled={clip.muted}
                value={clip.volume}
                onChange={(e) =>
                  updateClip(clip.id, { volume: Number(e.target.value) })
                }
                className="w-full accent-cyan-500"
              />
            </div>

            {/* Velocidad */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="uppercase tracking-wide font-medium inline-flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5" />
                  Velocidad
                </span>
                <span className="text-cyan-400 font-mono">{clip.speed.toFixed(2)}x</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[0.5, 1, 1.5, 2].map((sp) => (
                  <button
                    key={sp}
                    onClick={() => updateClip(clip.id, { speed: sp }, true)}
                    className={`text-xs py-1 rounded border cursor-pointer transition ${
                      Math.abs(clip.speed - sp) < 0.01
                        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            {/* Orden y acciones */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Acciones del clip
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => moveClip(clip.id, -1)}
                  className="inline-flex items-center justify-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Izquierda
                </button>
                <button
                  onClick={() => moveClip(clip.id, 1)}
                  className="inline-flex items-center justify-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                >
                  Derecha <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => duplicateClip(clip.id)}
                  className="inline-flex items-center justify-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicar
                </button>
                <button
                  onClick={() => deleteClip(clip.id)}
                  className="inline-flex items-center justify-center gap-1 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                </button>
              </div>
            </div>
          </>
        ) : overlay ? (
          <>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Type className="w-4 h-4" />
              <span>Capa de Texto</span>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Contenido</span>
              <textarea
                rows={3}
                value={overlay.text}
                onChange={(e) => updateOverlay(overlay.id, { text: e.target.value })}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-md p-2 text-xs text-zinc-100 outline-none focus:border-amber-400"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Inicio (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={overlay.startTime}
                  onChange={(e) =>
                    updateOverlay(overlay.id, { startTime: Math.max(0, Number(e.target.value)) }, true)
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none focus:border-amber-400"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Fin (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min={overlay.startTime + 0.2}
                  value={overlay.endTime}
                  onChange={(e) =>
                    updateOverlay(
                      overlay.id,
                      { endTime: Math.max(overlay.startTime + 0.2, Number(e.target.value)) },
                      true
                    )
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none focus:border-amber-400"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Tamaño</span>
                <input
                  type="number"
                  min={20}
                  max={140}
                  value={overlay.fontSize}
                  onChange={(e) =>
                    updateOverlay(overlay.id, { fontSize: Number(e.target.value) })
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Color</span>
                <input
                  type="color"
                  value={overlay.color}
                  onChange={(e) => updateOverlay(overlay.id, { color: e.target.value })}
                  className="w-full h-7 bg-zinc-900 border border-zinc-800 rounded-md cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Posición vertical</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ["top", "Arriba"],
                    ["center", "Centro"],
                    ["bottom", "Abajo"],
                  ] as const
                ).map(([pos, label]) => (
                  <button
                    key={pos}
                    onClick={() => updateOverlay(overlay.id, { position: pos }, true)}
                    className={`text-xs py-1 rounded border cursor-pointer ${
                      overlay.position === pos
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => deleteOverlay(overlay.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Eliminar texto
            </button>
          </>
        ) : (
          <div className="text-center py-10 text-zinc-500 text-xs leading-relaxed">
            Selecciona un clip o un texto en la línea de tiempo para ajustar sus propiedades.
          </div>
        )}
      </div>
    </aside>
  );
}
