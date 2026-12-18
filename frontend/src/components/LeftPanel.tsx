import { useState } from "react";
import {
  Captions,
  Check,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  PanelLeftClose,
  Plus,
  Sparkles,
  Trash2,
  Type,
} from "lucide-react";
import {
  getClipAtTimelineTime,
  getClipDuration,
  useEditorStore,
} from "../store/useEditorStore";
import { FilterPresetId, TextOverlay, TransitionType } from "../types/editor";
import { FILTER_PRESETS } from "../utils/media";
import { fetchJobStatus, requestTranscription } from "../services/api";
import { MediaBin } from "./MediaBin";

const TEXT_TEMPLATES: Array<{
  id: string;
  name: string;
  previewText: string;
  previewClass: string;
  preset: Partial<TextOverlay>;
}> = [
  {
    id: "impact",
    name: "Título Impacto",
    previewText: "GRAN TÍTULO",
    previewClass: "text-base font-black tracking-wide text-white drop-shadow",
    preset: {
      text: "GRAN TÍTULO",
      fontSize: 74,
      fontFamily: "sans",
      color: "#FFFFFF",
      bgOpacity: 0,
      x: 50,
      y: 46,
      position: "center",
      animation: "pop",
    },
  },
  {
    id: "viral",
    name: "Subtítulo Viral",
    previewText: "Subtítulo llamativo",
    previewClass:
      "text-xs font-extrabold text-yellow-300 bg-black/80 px-2 py-0.5 rounded",
    preset: {
      text: "Subtítulo llamativo",
      fontSize: 52,
      fontFamily: "sans",
      color: "#FDE047",
      bgOpacity: 0.78,
      x: 50,
      y: 82,
      position: "bottom",
      animation: "pop",
    },
  },
  {
    id: "lower",
    name: "Barra Inferior",
    previewText: "Nombre · Cargo o Tema",
    previewClass:
      "text-[11px] font-semibold text-cyan-200 bg-zinc-900/90 border-l-2 border-cyan-400 px-2 py-1",
    preset: {
      text: "Nombre · Tema del video",
      fontSize: 40,
      fontFamily: "sans",
      color: "#E0F2FE",
      bgOpacity: 0.75,
      x: 50,
      y: 86,
      position: "bottom",
      animation: "fade",
    },
  },
  {
    id: "cine",
    name: "Editorial / Cine",
    previewText: "Capítulo I",
    previewClass: "text-sm font-serif italic text-zinc-100 tracking-wider",
    preset: {
      text: "Capítulo I",
      fontSize: 58,
      fontFamily: "serif",
      color: "#F4F4F5",
      bgOpacity: 0,
      x: 50,
      y: 50,
      position: "center",
      animation: "fade",
    },
  },
  {
    id: "code",
    name: "Etiqueta Tech",
    previewText: "PASO 01 // DEMO",
    previewClass:
      "text-[11px] font-mono text-emerald-300 bg-black/80 px-2 py-0.5 rounded border border-emerald-500/30",
    preset: {
      text: "PASO 01 // DEMO",
      fontSize: 38,
      fontFamily: "mono",
      color: "#6EE7B7",
      bgOpacity: 0.75,
      x: 50,
      y: 14,
      position: "top",
      animation: "fade",
    },
  },
];

const FILTER_GRADIENTS: Record<FilterPresetId, string> = {
  normal: "from-sky-500 via-indigo-500 to-amber-400",
  cinema: "from-teal-700 via-slate-800 to-amber-500",
  bw: "from-zinc-200 via-zinc-500 to-zinc-900",
  vintage: "from-amber-700 via-orange-300 to-stone-700",
  vivid: "from-fuchsia-500 via-cyan-400 to-yellow-300",
  cold: "from-blue-900 via-cyan-700 to-indigo-950",
  dramatic: "from-zinc-900 via-rose-900 to-amber-700",
};

const TRANSITION_CARDS: Array<{
  id: TransitionType;
  label: string;
  desc: string;
}> = [
  { id: "none", label: "Corte directo", desc: "Sin transición" },
  { id: "fade", label: "Fade a negro", desc: "Entrada suave" },
  { id: "dissolve", label: "Disolver", desc: "Mezcla limpia" },
  { id: "zoom", label: "Zoom suave", desc: "Acercamiento" },
  { id: "slide-left", label: "Deslizar Izq.", desc: "Desde derecha" },
  { id: "slide-right", label: "Deslizar Der.", desc: "Desde izquierda" },
];

export function LeftPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const {
    activeSidebarTab,
    leftPanelOpen,
    toggleLeftPanel,
    connection,
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    overlays,
    selectedClipId,
    selectedVideoOverlayId,
    selectedAudioId,
    selectedImageId,
    selectedOverlayId,
    currentTime,
    addTextOverlay,
    addSubtitlesBatch,
    applyFilterPreset,
    updateClip,
    selectClip,
    selectVideoOverlay,
    selectAudio,
    selectImage,
    selectOverlay,
    deleteClip,
    deleteVideoOverlay,
    deleteAudioClip,
    deleteImageOverlay,
    deleteOverlay,
  } = useEditorStore();

  const [subLang, setSubLang] = useState<"es" | "en" | "auto">("es");
  const [subStatus, setSubStatus] = useState<string | null>(null);
  const [subBusy, setSubBusy] = useState(false);

  if (!leftPanelOpen) return null;

  const targetClip =
    clips.find((c) => c.id === selectedClipId) ||
    getClipAtTimelineTime(clips, currentTime)?.clip ||
    clips[0] ||
    null;

  const handleGenerateAiSubtitles = async () => {
    if (!targetClip) {
      setSubStatus("Añade un clip de video al timeline primero.");
      return;
    }
    if (targetClip.origin !== "drive" || !connection.apiUrl || !connection.appSecret) {
      setSubStatus("Conecta tu clave de Modal y espera a que el clip suba a Drive.");
      return;
    }
    setSubBusy(true);
    setSubStatus("Iniciando IA Whisper...");
    let offset = 0;
    for (const c of clips) {
      if (c.id === targetClip.id) break;
      offset += getClipDuration(c);
    }
    try {
      const jobId = await requestTranscription(connection, {
        sourceId: targetClip.sourceId,
        sourceStart: targetClip.sourceStart,
        sourceEnd: targetClip.sourceEnd,
        timelineOffset: offset,
        language: subLang,
      });
      const poll = async () => {
        const st = await fetchJobStatus(connection, jobId);
        if (st.status === "done") {
          const subs = st.subtitles || [];
          if (subs.length) {
            addSubtitlesBatch(subs);
            setSubStatus(`¡${subs.length} subtítulos creados en T1!`);
          } else {
            setSubStatus("No se detectó voz en el clip.");
          }
          setSubBusy(false);
          return;
        }
        if (st.status === "error") {
          setSubStatus(st.message || "Error generando subtítulos.");
          setSubBusy(false);
          return;
        }
        setSubStatus(`${st.message} (${st.progress}%)`);
        setTimeout(poll, 2200);
      };
      setTimeout(poll, 1800);
    } catch (err) {
      setSubStatus(err instanceof Error ? err.message : "Error de conexión.");
      setSubBusy(false);
    }
  };

  if (activeSidebarTab === "media") {
    return <MediaBin onOpenSettings={onOpenSettings} onCollapse={toggleLeftPanel} />;
  }

  return (
    <aside className="w-72 border-r border-zinc-800/90 bg-[#0c0c0f] flex flex-col shrink-0 min-h-0">
      {/* Cabecera del panel contextual */}
      <div className="h-10 px-3 border-b border-zinc-800/80 flex items-center justify-between shrink-0">
        <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-300">
          {activeSidebarTab === "text" && "Estilos de Texto"}
          {activeSidebarTab === "filters" && "Galería de Filtros"}
          {activeSidebarTab === "transitions" && "Transiciones"}
          {activeSidebarTab === "layers" && "Capas del Proyecto"}
        </span>
        <button
          onClick={toggleLeftPanel}
          className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
          title="Ocultar panel lateral"
        >
          <PanelLeftClose className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* PANEL TEXTO + SUBTÍTULOS IA */}
        {activeSidebarTab === "text" && (
          <>
            <div className="rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 to-zinc-900 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <Captions className="w-4 h-4" />
                <span>Subtítulos Automáticos IA</span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug">
                Transcribe el clip activo con Whisper en la nube y genera subtítulos
                sincronizados en <code className="text-amber-200">T1</code>.
              </p>
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                {(
                  [
                    ["es", "Español"],
                    ["en", "Inglés"],
                    ["auto", "Auto"],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    onClick={() => setSubLang(code)}
                    className={`py-1 rounded border cursor-pointer ${
                      subLang === code
                        ? "bg-amber-500/20 border-amber-400/60 text-amber-200 font-semibold"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                onClick={handleGenerateAiSubtitles}
                disabled={subBusy || !targetClip}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-zinc-950 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40"
              >
                {subBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{subBusy ? "Transcribiendo..." : "Generar Subtítulos IA"}</span>
              </button>
              {subStatus && (
                <p className="text-[10px] text-amber-200/90 leading-tight">{subStatus}</p>
              )}
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed pt-1">
              O añade un estilo manual en el cabezal y{" "}
              <strong className="text-zinc-200">arrástralo sobre el video</strong>:
            </p>
            <div className="space-y-2">
              {TEXT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => addTextOverlay(undefined, tpl.preset)}
                  className="w-full group rounded-xl border border-zinc-800 hover:border-amber-400/50 bg-zinc-900/70 hover:bg-zinc-900 p-3 text-left transition cursor-pointer space-y-2"
                >
                  <div className="h-12 rounded-lg bg-zinc-950 border border-zinc-800/80 flex items-center justify-center px-2 overflow-hidden">
                    <span className={tpl.previewClass}>{tpl.previewText}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-200">{tpl.name}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 opacity-80 group-hover:opacity-100">
                      <Plus className="w-3 h-3" /> Añadir
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {/* PANEL FILTROS */}
        {activeSidebarTab === "filters" && (
          <>
            <div className="rounded-lg bg-zinc-900/80 border border-zinc-800 px-2.5 py-2 text-[11px] text-zinc-400">
              {targetClip ? (
                <span>
                  Aplicando a:{" "}
                  <strong className="text-cyan-300 truncate">{targetClip.name}</strong>
                </span>
              ) : (
                <span>Añade un clip de video al timeline para aplicar filtros.</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(FILTER_PRESETS) as FilterPresetId[]).map((key) => {
                const active = targetClip?.filterPreset === key;
                return (
                  <button
                    key={key}
                    disabled={!targetClip}
                    onClick={() => targetClip && applyFilterPreset(targetClip.id, key)}
                    className={`rounded-xl border overflow-hidden text-left transition cursor-pointer disabled:opacity-40 ${
                      active
                        ? "border-cyan-400 ring-1 ring-cyan-400/60 bg-zinc-900"
                        : "border-zinc-800 hover:border-zinc-600 bg-zinc-900/60"
                    }`}
                  >
                    <div
                      className={`h-14 bg-gradient-to-br ${FILTER_GRADIENTS[key]} relative flex items-end p-1.5`}
                    >
                      {active && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-cyan-400 text-zinc-950 flex items-center justify-center">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="px-2 py-1.5 text-xs font-medium text-zinc-200">
                      {FILTER_PRESETS[key].label}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* PANEL TRANSICIONES */}
        {activeSidebarTab === "transitions" && (
          <>
            <div className="rounded-lg bg-zinc-900/80 border border-zinc-800 px-2.5 py-2 text-[11px] text-zinc-400">
              {targetClip ? (
                <span>
                  Clip activo: <strong className="text-indigo-300">{targetClip.name}</strong>
                </span>
              ) : (
                <span>Añade un clip de video para asignar transiciones.</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {TRANSITION_CARDS.map((tr) => {
                const active = targetClip?.transitionIn === tr.id;
                return (
                  <button
                    key={tr.id}
                    disabled={!targetClip}
                    onClick={() =>
                      targetClip &&
                      updateClip(targetClip.id, { transitionIn: tr.id }, true)
                    }
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer disabled:opacity-40 space-y-1 ${
                      active
                        ? "bg-indigo-500/20 border-indigo-400 text-white"
                        : "bg-zinc-900/70 border-zinc-800 hover:border-zinc-700 text-zinc-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Sparkles
                        className={`w-3.5 h-3.5 ${
                          active ? "text-indigo-300" : "text-zinc-500"
                        }`}
                      />
                      {active && <Check className="w-3.5 h-3.5 text-indigo-300" />}
                    </div>
                    <p className="text-xs font-semibold leading-tight">{tr.label}</p>
                    <p className="text-[10px] text-zinc-400">{tr.desc}</p>
                  </button>
                );
              })}
            </div>

            {targetClip && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-400">Duración transición</span>
                    <span className="font-mono text-indigo-300">
                      {targetClip.transitionDuration.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    value={targetClip.transitionDuration}
                    onChange={(e) =>
                      updateClip(targetClip.id, {
                        transitionDuration: Number(e.target.value),
                      })
                    }
                    className="w-full accent-indigo-400"
                  />
                </label>

                <button
                  onClick={() =>
                    updateClip(
                      targetClip.id,
                      {
                        transitionOut:
                          targetClip.transitionOut === "fade" ? "none" : "fade",
                      },
                      true
                    )
                  }
                  className={`w-full text-xs py-2 rounded-lg border cursor-pointer transition ${
                    targetClip.transitionOut === "fade"
                      ? "bg-indigo-500/20 border-indigo-400 text-indigo-200 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {targetClip.transitionOut === "fade"
                    ? "Fundido de salida: ACTIVO"
                    : "Activar fundido de salida"}
                </button>
              </div>
            )}
          </>
        )}

        {/* PANEL CAPAS (ESTILO FIGMA LAYERS) */}
        {activeSidebarTab === "layers" && (
          <div className="space-y-3">
            {clips.length + audioClips.length + imageOverlays.length + overlays.length === 0 ? (
              <div className="text-center py-10 text-zinc-500 space-y-2">
                <Layers className="w-7 h-7 mx-auto opacity-40" />
                <p className="text-xs">Tu escena aún no tiene capas.</p>
              </div>
            ) : (
              <>
                {overlays.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400/80 px-1">
                      Textos ({overlays.length})
                    </p>
                    {overlays.map((o) => (
                      <div
                        key={o.id}
                        onClick={() => selectOverlay(o.id)}
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer border transition ${
                          selectedOverlayId === o.id
                            ? "bg-amber-500/15 border-amber-400/50 text-amber-100"
                            : "bg-zinc-900/50 border-transparent hover:bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Type className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">{o.text}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteOverlay(o.id);
                          }}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {imageOverlays.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-400/80 px-1">
                      Imágenes / Logos ({imageOverlays.length})
                    </p>
                    {imageOverlays.map((img) => (
                      <div
                        key={img.id}
                        onClick={() => selectImage(img.id)}
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer border transition ${
                          selectedImageId === img.id
                            ? "bg-fuchsia-500/15 border-fuchsia-400/50 text-fuchsia-100"
                            : "bg-zinc-900/50 border-transparent hover:bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ImageIcon className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
                          <span className="truncate">{img.name}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteImageOverlay(img.id);
                          }}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {overlayVideos.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-400/80 px-1">
                      B-Roll / PiP V2 ({overlayVideos.length})
                    </p>
                    {overlayVideos.map((v) => (
                      <div
                        key={v.id}
                        onClick={() => selectVideoOverlay(v.id)}
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer border transition ${
                          selectedVideoOverlayId === v.id
                            ? "bg-indigo-500/15 border-indigo-400/50 text-indigo-100"
                            : "bg-zinc-900/50 border-transparent hover:bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Film className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate">{v.name}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteVideoOverlay(v.id);
                          }}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {clips.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400/80 px-1">
                      Clips de Video ({clips.length})
                    </p>
                    {clips.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => selectClip(c.id)}
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer border transition ${
                          selectedClipId === c.id
                            ? "bg-cyan-500/15 border-cyan-400/50 text-cyan-100"
                            : "bg-zinc-900/50 border-transparent hover:bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Film className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="truncate">{c.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-zinc-500">
                            {getClipDuration(c).toFixed(1)}s
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteClip(c.id);
                            }}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {audioClips.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400/80 px-1">
                      Audios ({audioClips.length})
                    </p>
                    {audioClips.map((a) => (
                      <div
                        key={a.id}
                        onClick={() => selectAudio(a.id)}
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer border transition ${
                          selectedAudioId === a.id
                            ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-100"
                            : "bg-zinc-900/50 border-transparent hover:bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate">{a.name}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteAudioClip(a.id);
                          }}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
