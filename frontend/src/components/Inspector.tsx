import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Gauge,
  Music,
  RotateCcw,
  Sliders,
  Sun,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  getAudioClipDuration,
  getClipDuration,
  useEditorStore,
} from "../store/useEditorStore";

export function Inspector() {
  const {
    clips,
    audioClips,
    overlays,
    selectedClipId,
    selectedAudioId,
    selectedOverlayId,
    updateClip,
    moveClip,
    duplicateClip,
    deleteClip,
    updateAudioClip,
    duplicateAudioClip,
    deleteAudioClip,
    updateOverlay,
    deleteOverlay,
  } = useEditorStore();

  const [videoTab, setVideoTab] = useState<"clip" | "color" | "audio">("clip");

  const clip = clips.find((c) => c.id === selectedClipId) || null;
  const audio = audioClips.find((a) => a.id === selectedAudioId) || null;
  const overlay = overlays.find((o) => o.id === selectedOverlayId) || null;

  return (
    <aside className="w-76 border-l border-zinc-800/90 bg-[#0c0c0f] flex flex-col shrink-0 min-h-0">
      <div className="h-9 px-3 border-b border-zinc-800/80 flex items-center gap-2 shrink-0">
        <Sliders className="w-3.5 h-3.5 text-zinc-400" />
        <h2 className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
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
              <p className="text-[11px] text-zinc-500 mt-0.5 font-mono">
                Duración: {getClipDuration(clip).toFixed(2)}s · {clip.speed}x
              </p>
            </div>

            {/* Pestañas de inspector de video */}
            <div className="grid grid-cols-3 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
              {(
                [
                  ["clip", "Clip"],
                  ["color", "Color"],
                  ["audio", "Audio"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  onClick={() => setVideoTab(tab)}
                  className={`py-1 rounded-md transition cursor-pointer ${
                    videoTab === tab
                      ? "bg-zinc-800 text-cyan-300 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {videoTab === "clip" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                    Recorte exacto (s)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-500">Entrada</span>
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
                      <span className="text-[11px] text-zinc-500">Salida</span>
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

                <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                    Acciones
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => moveClip(clip.id, -1)}
                      className="inline-flex items-center justify-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Mover izq
                    </button>
                    <button
                      onClick={() => moveClip(clip.id, 1)}
                      className="inline-flex items-center justify-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                    >
                      Mover der <ArrowRight className="w-3.5 h-3.5" />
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
              </div>
            )}

            {videoTab === "color" && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    Ajuste de color
                  </span>
                  <button
                    onClick={() =>
                      updateClip(
                        clip.id,
                        { brightness: 0, contrast: 1, saturation: 1 },
                        true
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-400">Brillo</span>
                    <span className="font-mono text-cyan-400">
                      {Math.round(clip.brightness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.4}
                    max={0.4}
                    step={0.02}
                    value={clip.brightness}
                    onChange={(e) =>
                      updateClip(clip.id, { brightness: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-500"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-400">Contraste</span>
                    <span className="font-mono text-cyan-400">
                      {Math.round(clip.contrast * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.8}
                    step={0.05}
                    value={clip.contrast}
                    onChange={(e) =>
                      updateClip(clip.id, { contrast: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-500"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-400">Saturación</span>
                    <span className="font-mono text-cyan-400">
                      {Math.round(clip.saturation * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={clip.saturation}
                    onChange={(e) =>
                      updateClip(clip.id, { saturation: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-500"
                  />
                </label>
              </div>
            )}

            {videoTab === "audio" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                    {clip.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    )}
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
            )}
          </>
        ) : audio ? (
          <>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Music className="w-4 h-4 shrink-0" />
              <span className="truncate" title={audio.name}>
                {audio.name}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 font-mono -mt-2">
              Pista {audio.track} · Duración: {getAudioClipDuration(audio).toFixed(2)}s
            </p>

            {/* Pista y posición */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(["A1", "A2"] as const).map((tr) => (
                  <button
                    key={tr}
                    onClick={() => updateAudioClip(audio.id, { track: tr }, true)}
                    className={`text-xs py-1 rounded border cursor-pointer ${
                      audio.track === tr
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {tr === "A1" ? "A1 · Música" : "A2 · Voz / SFX"}
                  </button>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Posición en timeline (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={Number(audio.timelineStart.toFixed(2))}
                  onChange={(e) =>
                    updateAudioClip(
                      audio.id,
                      { timelineStart: Math.max(0, Number(e.target.value)) },
                      true
                    )
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none focus:border-emerald-400"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-500">Recorte inicio</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={audio.sourceEnd - 0.1}
                    value={Number(audio.sourceStart.toFixed(2))}
                    onChange={(e) =>
                      updateAudioClip(audio.id, { sourceStart: Number(e.target.value) }, true)
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-500">Recorte fin</span>
                  <input
                    type="number"
                    step="0.1"
                    min={audio.sourceStart + 0.1}
                    max={audio.sourceDuration}
                    value={Number(audio.sourceEnd.toFixed(2))}
                    onChange={(e) =>
                      updateAudioClip(audio.id, { sourceEnd: Number(e.target.value) }, true)
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Volumen y Fades */}
            <div className="space-y-3 border-t border-zinc-800/80 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-zinc-400">
                  Volumen ({audio.muted ? "0%" : `${Math.round(audio.volume * 100)}%`})
                </span>
                <button
                  onClick={() => updateAudioClip(audio.id, { muted: !audio.muted }, true)}
                  className={`text-[11px] px-2 py-0.5 rounded border cursor-pointer ${
                    audio.muted
                      ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                      : "bg-zinc-900 text-zinc-300 border-zinc-700"
                  }`}
                >
                  {audio.muted ? "Silenciado" : "Silenciar"}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                disabled={audio.muted}
                value={audio.volume}
                onChange={(e) =>
                  updateAudioClip(audio.id, { volume: Number(e.target.value) })
                }
                className="w-full accent-emerald-500"
              />

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-500">Fade In (s)</span>
                  <input
                    type="number"
                    step="0.2"
                    min={0}
                    max={10}
                    value={audio.fadeIn}
                    onChange={(e) =>
                      updateAudioClip(
                        audio.id,
                        { fadeIn: Math.max(0, Number(e.target.value)) },
                        true
                      )
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-500">Fade Out (s)</span>
                  <input
                    type="number"
                    step="0.2"
                    min={0}
                    max={10}
                    value={audio.fadeOut}
                    onChange={(e) =>
                      updateAudioClip(
                        audio.id,
                        { fadeOut: Math.max(0, Number(e.target.value)) },
                        true
                      )
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 border-t border-zinc-800/80 pt-3">
              <button
                onClick={() => duplicateAudioClip(audio.id)}
                className="inline-flex items-center justify-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicar
              </button>
              <button
                onClick={() => deleteAudioClip(audio.id)}
                className="inline-flex items-center justify-center gap-1 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar
              </button>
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
                    updateOverlay(
                      overlay.id,
                      { startTime: Math.max(0, Number(e.target.value)) },
                      true
                    )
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
          <div className="text-center py-10 text-zinc-500 text-xs leading-relaxed space-y-2">
            <p className="text-zinc-400 font-medium">Sin selección</p>
            <p>
              Haz clic en un clip de video, una pista de audio o un texto en el timeline para
              editar volumen, fades, velocidad o color.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
