import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Copy,
  Crop,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Image as ImageIcon,
  Music,
  Rewind,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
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
import { FilterPresetId, TransitionType } from "../types/editor";
import { FILTER_PRESETS } from "../utils/media";

export function Inspector() {
  const {
    clips,
    audioClips,
    imageOverlays,
    overlays,
    selectedClipId,
    selectedAudioId,
    selectedImageId,
    selectedOverlayId,
    updateClip,
    applyFilterPreset,
    extractAudioFromClip,
    moveClip,
    duplicateClip,
    deleteClip,
    updateAudioClip,
    duplicateAudioClip,
    deleteAudioClip,
    updateImageOverlay,
    deleteImageOverlay,
    updateOverlay,
    deleteOverlay,
  } = useEditorStore();

  const [videoTab, setVideoTab] = useState<"clip" | "crop" | "color" | "fx">("clip");

  const clip = clips.find((c) => c.id === selectedClipId) || null;
  const audio = audioClips.find((a) => a.id === selectedAudioId) || null;
  const image = imageOverlays.find((i) => i.id === selectedImageId) || null;
  const overlay = overlays.find((o) => o.id === selectedOverlayId) || null;

  return (
    <aside className="w-80 border-l border-zinc-800/90 bg-[#0c0c0f] flex flex-col shrink-0 min-h-0">
      <div className="h-9 px-3 border-b border-zinc-800/80 flex items-center gap-2 shrink-0">
        <Sliders className="w-3.5 h-3.5 text-zinc-400" />
        <h2 className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
          Inspector Pro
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
                {clip.reverse ? " · REV" : ""}
              </p>
            </div>

            {/* 4 Pestañas Pro para Video */}
            <div className="grid grid-cols-4 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[10px]">
              {(
                [
                  ["clip", "Clip"],
                  ["crop", "Recorte"],
                  ["color", "Color"],
                  ["fx", "Trans/Aud"],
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

            {/* TAB 1: CLIP, VELOCIDAD, REVERSA, EXTRAER AUDIO */}
            {videoTab === "clip" && (
              <div className="space-y-3.5">
                <button
                  onClick={() => extractAudioFromClip(clip.id)}
                  className="w-full inline-flex items-center justify-center gap-2 text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 py-2 rounded-lg transition cursor-pointer"
                  title="Separa el audio de este clip a una pista independiente (A1/A2)"
                >
                  <AudioLines className="w-4 h-4" />
                  Extraer Audio a pista independiente
                </button>

                <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                    Recorte de tiempo (s)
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
                  <div className="grid grid-cols-3 gap-1">
                    {[0.25, 0.5, 1, 1.5, 2, 4].map((sp) => (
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

                  <button
                    onClick={() => updateClip(clip.id, { reverse: !clip.reverse }, true)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 text-xs py-1.5 rounded-md border transition cursor-pointer ${
                      clip.reverse
                        ? "bg-indigo-500/25 border-indigo-400/50 text-indigo-200 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    <Rewind className="w-3.5 h-3.5" />
                    {clip.reverse ? "Reversa activada (invertido)" : "Reproducir en Reversa"}
                  </button>
                </div>

                <div className="space-y-2 border-t border-zinc-800/80 pt-3">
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
              </div>
            )}

            {/* TAB 2: RECORTE DE VIDEO (CROP) + TRANSFORMACIÓN */}
            {videoTab === "crop" && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                    <Crop className="w-3.5 h-3.5 text-cyan-400" />
                    Recorte de video (Crop %)
                  </span>
                  <button
                    onClick={() =>
                      updateClip(
                        clip.id,
                        {
                          cropTop: 0,
                          cropBottom: 0,
                          cropLeft: 0,
                          cropRight: 0,
                          scale: 1,
                          posX: 0,
                          posY: 0,
                          rotation: 0,
                          flipH: false,
                          flipV: false,
                          fitMode: "contain",
                        },
                        true
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                </div>

                {/* Presets rápidos de recorte */}
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  <button
                    onClick={() =>
                      updateClip(
                        clip.id,
                        { cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 },
                        true
                      )
                    }
                    className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                  >
                    Sin recorte
                  </button>
                  <button
                    onClick={() =>
                      updateClip(
                        clip.id,
                        { cropTop: 12, cropBottom: 12, cropLeft: 0, cropRight: 0 },
                        true
                      )
                    }
                    className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                  >
                    Cine 2.35:1
                  </button>
                  <button
                    onClick={() =>
                      updateClip(
                        clip.id,
                        { cropTop: 0, cropBottom: 0, cropLeft: 20, cropRight: 20 },
                        true
                      )
                    }
                    className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                  >
                    Vertical
                  </button>
                </div>

                {(
                  [
                    ["cropTop", "Arriba"],
                    ["cropBottom", "Abajo"],
                    ["cropLeft", "Izquierda"],
                    ["cropRight", "Derecha"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">{label}</span>
                      <span className="font-mono text-cyan-400">{clip[field]}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={45}
                      step={1}
                      value={clip[field]}
                      onChange={(e) =>
                        updateClip(clip.id, { [field]: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>
                ))}

                {/* Transformación: Encuadre, Zoom, Posición, Rotación, Voltear */}
                <div className="space-y-2.5 border-t border-zinc-800/80 pt-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                    Encuadre y Transformar
                  </p>

                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <button
                      onClick={() => updateClip(clip.id, { fitMode: "contain" }, true)}
                      className={`py-1 rounded border cursor-pointer ${
                        clip.fitMode === "contain"
                          ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400"
                      }`}
                    >
                      Encajar (Fit)
                    </button>
                    <button
                      onClick={() => updateClip(clip.id, { fitMode: "cover" }, true)}
                      className={`py-1 rounded border cursor-pointer ${
                        clip.fitMode === "cover"
                          ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400"
                      }`}
                    >
                      Llenar (Cover)
                    </button>
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">Zoom / Escala</span>
                      <span className="font-mono text-cyan-400">
                        {Math.round(clip.scale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={clip.scale}
                      onChange={(e) =>
                        updateClip(clip.id, { scale: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-zinc-400">Pos X</span>
                        <span className="font-mono text-cyan-400">{clip.posX}%</span>
                      </div>
                      <input
                        type="range"
                        min={-50}
                        max={50}
                        step={1}
                        value={clip.posX}
                        onChange={(e) =>
                          updateClip(clip.id, { posX: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-500"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-zinc-400">Pos Y</span>
                        <span className="font-mono text-cyan-400">{clip.posY}%</span>
                      </div>
                      <input
                        type="range"
                        min={-50}
                        max={50}
                        step={1}
                        value={clip.posY}
                        onChange={(e) =>
                          updateClip(clip.id, { posY: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      onClick={() =>
                        updateClip(clip.id, { rotation: (clip.rotation + 90) % 360 }, true)
                      }
                      className="inline-flex items-center justify-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                      title="Rotar 90°"
                    >
                      <RotateCw className="w-3.5 h-3.5" /> {clip.rotation}°
                    </button>
                    <button
                      onClick={() => updateClip(clip.id, { flipH: !clip.flipH }, true)}
                      className={`inline-flex items-center justify-center gap-1 text-[11px] border py-1.5 rounded-md cursor-pointer ${
                        clip.flipH
                          ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                          : "bg-zinc-900 border-zinc-800 text-zinc-300"
                      }`}
                      title="Voltear horizontal (Espejo)"
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" /> H
                    </button>
                    <button
                      onClick={() => updateClip(clip.id, { flipV: !clip.flipV }, true)}
                      className={`inline-flex items-center justify-center gap-1 text-[11px] border py-1.5 rounded-md cursor-pointer ${
                        clip.flipV
                          ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                          : "bg-zinc-900 border-zinc-800 text-zinc-300"
                      }`}
                      title="Voltear vertical"
                    >
                      <FlipVertical className="w-3.5 h-3.5" /> V
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: COLOR PRO + PRESETS + EFECTOS */}
            {videoTab === "color" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    Presets de estilo
                  </span>
                  <button
                    onClick={() => applyFilterPreset(clip.id, "normal")}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(FILTER_PRESETS) as FilterPresetId[]).map((presetKey) => (
                    <button
                      key={presetKey}
                      onClick={() => applyFilterPreset(clip.id, presetKey)}
                      className={`text-[11px] py-1 px-1.5 rounded border cursor-pointer transition ${
                        clip.filterPreset === presetKey
                          ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-medium"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {FILTER_PRESETS[presetKey].label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5 border-t border-zinc-800/80 pt-2.5">
                  <label className="block space-y-0.5">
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

                  <label className="block space-y-0.5">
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

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">Saturación</span>
                      <span className="font-mono text-cyan-400">
                        {Math.round(clip.saturation * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.2}
                      step={0.05}
                      value={clip.saturation}
                      onChange={(e) =>
                        updateClip(clip.id, { saturation: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">Matiz (Hue)</span>
                      <span className="font-mono text-cyan-400">{clip.hue}°</span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={clip.hue}
                      onChange={(e) =>
                        updateClip(clip.id, { hue: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">Desenfoque (Blur)</span>
                      <span className="font-mono text-cyan-400">{clip.blur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16}
                      step={0.5}
                      value={clip.blur}
                      onChange={(e) =>
                        updateClip(clip.id, { blur: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">Opacidad</span>
                      <span className="font-mono text-cyan-400">
                        {Math.round(clip.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={clip.opacity}
                      onChange={(e) =>
                        updateClip(clip.id, { opacity: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>

                  <button
                    onClick={() => updateClip(clip.id, { vignette: !clip.vignette }, true)}
                    className={`w-full text-xs py-1.5 rounded-md border transition cursor-pointer ${
                      clip.vignette
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {clip.vignette ? "Viñeta cinematográfica: ACTIVA" : "Activar Viñeta"}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 4: TRANSICIONES + AUDIO DEL CLIP */}
            {videoTab === "fx" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    Transición de entrada
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ["none", "Ninguna"],
                        ["fade", "Fade negro"],
                        ["dissolve", "Disolver"],
                        ["zoom", "Zoom suave"],
                        ["slide-left", "Deslizar Izq"],
                        ["slide-right", "Deslizar Der"],
                      ] as Array<[TransitionType, string]>
                    ).map(([tr, label]) => (
                      <button
                        key={tr}
                        onClick={() => updateClip(clip.id, { transitionIn: tr }, true)}
                        className={`text-[11px] py-1.5 rounded border cursor-pointer ${
                          clip.transitionIn === tr
                            ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-medium"
                            : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() =>
                      updateClip(
                        clip.id,
                        { transitionOut: clip.transitionOut === "fade" ? "none" : "fade" },
                        true
                      )
                    }
                    className={`w-full text-xs py-1.5 rounded-md border cursor-pointer ${
                      clip.transitionOut === "fade"
                        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {clip.transitionOut === "fade"
                      ? "Salida: Fundido a negro (ACTIVO)"
                      : "Añadir fundido al final del clip"}
                  </button>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">Duración transición</span>
                      <span className="font-mono text-cyan-400">
                        {clip.transitionDuration.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2.0}
                      step={0.1}
                      value={clip.transitionDuration}
                      onChange={(e) =>
                        updateClip(clip.id, { transitionDuration: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </label>
                </div>

                {/* Audio integrado del clip */}
                <div className="space-y-2.5 border-t border-zinc-800/80 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 inline-flex items-center gap-1">
                      {clip.muted ? (
                        <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                      Audio clip ({clip.muted ? "0%" : `${Math.round(clip.volume * 100)}%`})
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
                  <button
                    onClick={() => extractAudioFromClip(clip.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 py-1.5 rounded-md cursor-pointer"
                  >
                    <AudioLines className="w-3.5 h-3.5" /> Extraer Audio a pista
                  </button>
                </div>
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

            <div className="space-y-2.5 border-t border-zinc-800/80 pt-3">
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

              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  onClick={() => updateAudioClip(audio.id, { volume: 0.25, muted: false }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-emerald-300 cursor-pointer"
                  title="Bajar volumen para música de fondo bajo voz"
                >
                  Fondo (25%)
                </button>
                <button
                  onClick={() => updateAudioClip(audio.id, { volume: 1.0, muted: false }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  Normal (100%)
                </button>
                <button
                  onClick={() => updateAudioClip(audio.id, { volume: 1.5, muted: false }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  Boost (150%)
                </button>
              </div>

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
        ) : image ? (
          <>
            <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-300">
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span className="truncate" title={image.name}>
                {image.name}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Inicio (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={image.startTime}
                  onChange={(e) =>
                    updateImageOverlay(
                      image.id,
                      { startTime: Math.max(0, Number(e.target.value)) },
                      true
                    )
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Fin (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min={image.startTime + 0.2}
                  value={image.endTime}
                  onChange={(e) =>
                    updateImageOverlay(
                      image.id,
                      { endTime: Math.max(image.startTime + 0.2, Number(e.target.value)) },
                      true
                    )
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1 text-[10px]">
              <button
                onClick={() => updateImageOverlay(image.id, { x: 86, y: 14, scale: 18 }, true)}
                className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                Logo arriba
              </button>
              <button
                onClick={() => updateImageOverlay(image.id, { x: 86, y: 86, scale: 18 }, true)}
                className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                Logo abajo
              </button>
              <button
                onClick={() => updateImageOverlay(image.id, { x: 50, y: 50, scale: 100 }, true)}
                className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                Pantalla full
              </button>
            </div>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Posición X</span>
                <span className="font-mono text-fuchsia-300">{image.x}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={image.x}
                onChange={(e) => updateImageOverlay(image.id, { x: Number(e.target.value) })}
                className="w-full accent-fuchsia-500"
              />
            </label>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Posición Y</span>
                <span className="font-mono text-fuchsia-300">{image.y}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={image.y}
                onChange={(e) => updateImageOverlay(image.id, { y: Number(e.target.value) })}
                className="w-full accent-fuchsia-500"
              />
            </label>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Tamaño</span>
                <span className="font-mono text-fuchsia-300">{image.scale}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={140}
                value={image.scale}
                onChange={(e) =>
                  updateImageOverlay(image.id, { scale: Number(e.target.value) })
                }
                className="w-full accent-fuchsia-500"
              />
            </label>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Opacidad</span>
                <span className="font-mono text-fuchsia-300">
                  {Math.round(image.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={image.opacity}
                onChange={(e) =>
                  updateImageOverlay(image.id, { opacity: Number(e.target.value) })
                }
                className="w-full accent-fuchsia-500"
              />
            </label>

            <button
              onClick={() => deleteImageOverlay(image.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Eliminar imagen
            </button>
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
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100"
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
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(["sans", "serif", "mono"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => updateOverlay(overlay.id, { fontFamily: f }, true)}
                  className={`text-xs py-1 rounded border capitalize cursor-pointer ${
                    overlay.fontFamily === f
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  {f}
                </button>
              ))}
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
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-100"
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

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Fondo del texto</span>
                <span className="font-mono text-amber-300">
                  {Math.round(overlay.bgOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={overlay.bgOpacity}
                onChange={(e) =>
                  updateOverlay(overlay.id, { bgOpacity: Number(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </label>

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

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["none", "Sin anim."],
                  ["fade", "Fade"],
                  ["pop", "Pop"],
                ] as const
              ).map(([anim, label]) => (
                <button
                  key={anim}
                  onClick={() => updateOverlay(overlay.id, { animation: anim }, true)}
                  className={`text-[11px] py-1 rounded border cursor-pointer ${
                    overlay.animation === anim
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  {label}
                </button>
              ))}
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
              Haz clic en cualquier clip de video, audio, imagen o texto en el timeline para
              acceder a Recorte, Extracción de Audio, Color, Transiciones y Efectos.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
