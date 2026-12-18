import { useState } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Captions,
  Copy,
  Crop,
  FileText,
  Film,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music,
  PanelRightClose,
  Plus,
  Rewind,
  RotateCcw,
  RotateCw,
  Scissors,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import {
  getAudioClipDuration,
  getClipDuration,
  getVideoOverlayDuration,
  useEditorStore,
} from "../store/useEditorStore";
import { FilterPresetId, QualityPresetId, TransitionType } from "../types/editor";
import { detectSpeechSegmentsLocally, FILTER_PRESETS } from "../utils/media";
import { getMediaBlob } from "../storage/localDb";
import {
  fetchJobStatus,
  requestSilenceAnalysis,
  requestTranscription,
} from "../services/api";
import { AccordionSection } from "./ui/AccordionSection";
import { ScrubInput } from "./ui/ScrubInput";
import { TextEditModal } from "./TextEditModal";
import { VideoCropModal } from "./VideoCropModal";
import { AudioEditorModal } from "./AudioEditorModal";

const COLOR_SWATCHES = [
  "#FFFFFF",
  "#FDE047",
  "#22D3EE",
  "#FB7185",
  "#34D399",
  "#A78BFA",
  "#FB923C",
  "#09090B",
];

export function Inspector() {
  const {
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    overlays,
    connection,
    rightPanelOpen,
    toggleRightPanel,
    selectedClipId,
    selectedVideoOverlayId,
    selectedAudioId,
    selectedImageId,
    selectedOverlayId,
    updateClip,
    applyFilterPreset,
    applyQualityPreset,
    extractAudioFromClip,
    applySpeechSegmentsToClip,
    addSubtitlesBatch,
    moveClip,
    duplicateClip,
    deleteClip,
    updateVideoOverlay,
    deleteVideoOverlay,
    updateAudioClip,
    duplicateAudioClip,
    deleteAudioClip,
    updateImageOverlay,
    deleteImageOverlay,
    updateOverlay,
    applyStyleToAllOverlays,
    deleteOverlay,
  } = useEditorStore();

  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [textEditOpen, setTextEditOpen] = useState(false);
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [audioModalOpen, setAudioModalOpen] = useState(false);

  if (!rightPanelOpen) return null;

  const clip = clips.find((c) => c.id === selectedClipId) || null;
  const pip = overlayVideos.find((v) => v.id === selectedVideoOverlayId) || null;
  const audio = audioClips.find((a) => a.id === selectedAudioId) || null;
  const image = imageOverlays.find((i) => i.id === selectedImageId) || null;
  const overlay = overlays.find((o) => o.id === selectedOverlayId) || null;

  // Auto-Jumpcut (Quitar silencios): instantáneo en local con WebAudio o en la nube con FFmpeg
  const handleAutoCutSilences = async () => {
    if (!clip) return;
    setAiBusy("Analizando silencios...");
    setAiMessage(null);
    try {
      let segments: Array<{ start: number; end: number }> = [];
      const localBlob = await getMediaBlob(clip.sourceId).catch(() => null);
      if (localBlob) {
        segments = await detectSpeechSegmentsLocally(
          localBlob,
          clip.sourceStart,
          clip.sourceEnd
        );
      } else if (clip.origin === "drive" && connection.apiUrl && connection.appSecret) {
        segments = await requestSilenceAnalysis(connection, {
          sourceId: clip.sourceId,
          sourceStart: clip.sourceStart,
          sourceEnd: clip.sourceEnd,
        });
      } else {
        throw new Error("Conecta Modal o usa un clip cargado para analizar silencios.");
      }

      if (segments.length <= 1) {
        setAiMessage("No se detectaron silencios largos para cortar.");
      } else {
        applySpeechSegmentsToClip(clip.id, segments);
        setAiMessage(`¡Listo! Se cortó en ${segments.length} tramos sin silencios.`);
      }
    } catch (err) {
      setAiMessage(err instanceof Error ? err.message : "Error analizando silencios.");
    } finally {
      setAiBusy(null);
    }
  };

  // Subtítulos automáticos con IA (faster-whisper en Modal)
  const handleAutoSubtitles = async () => {
    if (!clip) return;
    if (clip.origin !== "drive" || !connection.apiUrl || !connection.appSecret) {
      setAiMessage("Espera a que el clip termine de subir a Google Drive (Modal OK).");
      return;
    }
    setAiBusy("Iniciando Whisper IA...");
    setAiMessage(null);

    let clipStartOnTimeline = 0;
    for (const c of clips) {
      if (c.id === clip.id) break;
      clipStartOnTimeline += getClipDuration(c);
    }

    try {
      const jobId = await requestTranscription(connection, {
        sourceId: clip.sourceId,
        sourceStart: clip.sourceStart,
        sourceEnd: clip.sourceEnd,
        timelineOffset: clipStartOnTimeline,
        language: "es",
      });

      const poll = async () => {
        const st = await fetchJobStatus(connection, jobId);
        if (st.status === "done") {
          const subs = st.subtitles || [];
          if (subs.length) {
            addSubtitlesBatch(subs);
            setAiMessage(`¡${subs.length} subtítulos añadidos en T1!`);
          } else {
            setAiMessage("No se detectó voz clara en este clip.");
          }
          setAiBusy(null);
          return;
        }
        if (st.status === "error") {
          setAiMessage(st.message || "Error transcribiendo audio.");
          setAiBusy(null);
          return;
        }
        setAiBusy(`${st.message} (${st.progress}%)`);
        setTimeout(poll, 2200);
      };
      setTimeout(poll, 1800);
    } catch (err) {
      setAiMessage(err instanceof Error ? err.message : "Error iniciando subtítulos IA.");
      setAiBusy(null);
    }
  };

  return (
    <aside className="w-76 border-l border-zinc-800/90 bg-[#0c0c0f] flex flex-col shrink-0 min-h-0">
      <div className="h-10 px-3 border-b border-zinc-800/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sliders className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-zinc-300 truncate">
            {clip
              ? "Propiedades · Video"
              : pip
                ? "Propiedades · B-Roll V2"
                : audio
                  ? "Propiedades · Audio"
                  : image
                    ? "Propiedades · Imagen"
                    : overlay
                      ? "Propiedades · Texto"
                      : "Inspector"}
          </h2>
        </div>
        <button
          onClick={toggleRightPanel}
          className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {clip ? (
          <>
            {/* Resumen + Acciones rápidas IA / Audio */}
            <div className="p-3 border-b border-zinc-800/80 bg-zinc-900/30 space-y-2">
              <div>
                <p className="text-xs font-semibold text-zinc-100 truncate" title={clip.name}>
                  {clip.name}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                  {getClipDuration(clip).toFixed(2)}s · {clip.speed}x
                  {clip.reverse ? " · REV" : ""}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={handleAutoCutSilences}
                  disabled={Boolean(aiBusy)}
                  className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 py-1.5 px-2 rounded-lg transition cursor-pointer disabled:opacity-40"
                  title="Detecta y recorta pausas silenciosas automáticamente"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Quitar silencios</span>
                </button>

                <button
                  onClick={handleAutoSubtitles}
                  disabled={Boolean(aiBusy)}
                  className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 py-1.5 px-2 rounded-lg transition cursor-pointer disabled:opacity-40"
                  title="Generar subtítulos automáticos con IA Whisper"
                >
                  <Captions className="w-3.5 h-3.5" />
                  <span>Subtítulos IA</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setTextEditOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 py-1.5 px-2 rounded-lg transition cursor-pointer"
                  title="Editar y cortar el video borrando frases de su transcripción (estilo Descript)"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Editar por Texto</span>
                </button>

                <button
                  onClick={() => extractAudioFromClip(clip.id)}
                  className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 py-1.5 px-2 rounded-lg transition cursor-pointer"
                >
                  <AudioLines className="w-3.5 h-3.5" />
                  <span>Extraer Audio</span>
                </button>
              </div>

              {aiBusy && (
                <div className="flex items-center gap-1.5 text-[11px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-md px-2 py-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{aiBusy}</span>
                </div>
              )}
              {aiMessage && !aiBusy && (
                <div className="text-[11px] text-zinc-200 bg-zinc-900 border border-zinc-700 rounded-md px-2 py-1.5">
                  {aiMessage}
                </div>
              )}
            </div>

            {/* SECCIÓN 0: MEJORA DE CALIDAD EXTRA (HD+ / CAS / DENOISE) */}
            <AccordionSection
              title="Mejora de Calidad Extra (HD+)"
              icon={<Wand2 className="w-3.5 h-3.5 text-emerald-400" />}
              defaultOpen={true}
              action={
                <button
                  onClick={() => applyQualityPreset(clip.id, "none")}
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-emerald-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              }
            >
              <p className="text-[10px] text-zinc-400 leading-relaxed">
                Aplica nitidez adaptativa (CAS) y limpieza de ruido en la nube para recuperar
                detalle en grabaciones comprimidas o con poca luz.
              </p>

              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {(
                  [
                    { id: "none", label: "Original", desc: "Sin mejora" },
                    { id: "hd_sharp", label: "Nitidez HD", desc: "Bordes limpios" },
                    { id: "denoise_lowlight", label: "Poca Luz", desc: "Quita grano" },
                    { id: "ultra_detail", label: "Ultra Detalle", desc: "Máx. claridad" },
                    { id: "anime_crisp", label: "Anime / Dibujo", desc: "Líneas y color" },
                  ] as Array<{ id: QualityPresetId; label: string; desc: string }>
                ).map((preset) => {
                  const active = (clip.qualityPreset ?? "none") === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => applyQualityPreset(clip.id, preset.id)}
                      className={`text-left px-2 py-1.5 rounded-lg border transition cursor-pointer ${
                        active
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                          : "bg-zinc-900/80 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      <div className="font-semibold leading-tight">{preset.label}</div>
                      <div className="text-[9px] text-zinc-400 mt-0.5">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-1 border-t border-zinc-800/60">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-zinc-400">Nitidez adaptativa (CAS)</span>
                    <span className="font-mono text-emerald-400">
                      {Math.round((clip.sharpness ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round((clip.sharpness ?? 0) * 100)}
                    onChange={(e) =>
                      updateClip(clip.id, { sharpness: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-zinc-400">Reducción de ruido (Denoise)</span>
                    <span className="font-mono text-cyan-400">
                      {Math.round((clip.denoise ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round((clip.denoise ?? 0) * 100)}
                    onChange={(e) =>
                      updateClip(clip.id, { denoise: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-cyan-400"
                  />
                </div>

                <button
                  onClick={() =>
                    updateClip(clip.id, { stabilize: !clip.stabilize }, true)
                  }
                  className={`w-full flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
                    clip.stabilize
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  <span>Estabilizar cámara (Deshake)</span>
                  <span className="text-[10px] font-mono">
                    {clip.stabilize ? "ON" : "OFF"}
                  </span>
                </button>
              </div>
            </AccordionSection>

            {/* SECCIÓN 1: RECORTE, TRANSFORMAR Y KEYFRAMES */}
            <AccordionSection
              title="Recorte, Transformar y Keyframes"
              icon={<Crop className="w-3.5 h-3.5 text-cyan-400" />}
              defaultOpen={true}
              action={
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
                        zoomEnd: 1,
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
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-cyan-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              }
            >
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="X"
                  value={clip.posX}
                  min={-50}
                  max={50}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { posX: v })}
                />
                <ScrubInput
                  label="Y"
                  value={clip.posY}
                  min={-50}
                  max={50}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { posY: v })}
                />
                <ScrubInput
                  label="Zoom"
                  value={Math.round(clip.scale * 100)}
                  min={50}
                  max={250}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { scale: v / 100, zoomEnd: v / 100 })}
                />
                <ScrubInput
                  label="Opac"
                  value={Math.round(clip.opacity * 100)}
                  min={10}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { opacity: v / 100 })}
                />
              </div>

              {/* Keyframes de Cámara (Animación Ken Burns) */}
              <div className="space-y-1.5 pt-1 border-t border-zinc-800/60">
                <div className="flex items-center justify-between text-[10px] text-zinc-400 uppercase font-semibold">
                  <span>Animación Zoom (Keyframes)</span>
                  <span className="font-mono text-cyan-400">
                    {Math.round(clip.scale * 100)}% → {Math.round((clip.zoomEnd ?? clip.scale) * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  <button
                    onClick={() => updateClip(clip.id, { scale: 1, zoomEnd: 1 }, true)}
                    className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                  >
                    Fijo
                  </button>
                  <button
                    onClick={() => updateClip(clip.id, { scale: 1, zoomEnd: 1.22 }, true)}
                    className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-cyan-300 cursor-pointer"
                  >
                    Zoom In
                  </button>
                  <button
                    onClick={() => updateClip(clip.id, { scale: 1.22, zoomEnd: 1 }, true)}
                    className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-indigo-300 cursor-pointer"
                  >
                    Zoom Out
                  </button>
                </div>
                <ScrubInput
                  label="Zoom Fin"
                  value={Math.round((clip.zoomEnd ?? clip.scale) * 100)}
                  min={50}
                  max={250}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { zoomEnd: v / 100 })}
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  onClick={() =>
                    updateClip(clip.id, { rotation: (clip.rotation + 90) % 360 }, true)
                  }
                  className="inline-flex items-center justify-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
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
                >
                  <FlipHorizontal className="w-3.5 h-3.5" /> Espejo
                </button>
                <button
                  onClick={() => updateClip(clip.id, { flipV: !clip.flipV }, true)}
                  className={`inline-flex items-center justify-center gap-1 text-[11px] border py-1.5 rounded-md cursor-pointer ${
                    clip.flipV
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  <FlipVertical className="w-3.5 h-3.5" /> Invertir
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  onClick={() => updateClip(clip.id, { fitMode: "contain" }, true)}
                  className={`py-1.5 rounded-md border cursor-pointer ${
                    clip.fitMode === "contain"
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Encajar
                </button>
                <button
                  onClick={() => updateClip(clip.id, { fitMode: "cover" }, true)}
                  className={`py-1.5 rounded-md border cursor-pointer ${
                    clip.fitMode === "cover"
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Llenar
                </button>
                <button
                  onClick={() => updateClip(clip.id, { fitMode: "blur-fill" }, true)}
                  className={`py-1.5 rounded-md border cursor-pointer ${
                    clip.fitMode === "blur-fill"
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                  title="Rellena los bordes con el video desenfocado (ideal para Reels/Shorts 9:16)"
                >
                  Fondo Blur
                </button>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-zinc-800/60">
                <button
                  onClick={() => setCropModalOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 py-2 px-2.5 rounded-lg transition cursor-pointer"
                  title="Dibuja visualmente con el mouse el recorte de encuadre y tiempo"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <Crop className="w-3.5 h-3.5" />
                  <span>Recorte visual (+ Encuadre y Tiempo)</span>
                </button>
                <div className="flex items-center justify-between text-[10px] text-zinc-400 uppercase font-semibold">
                  <span>Recorte de bordes (Crop)</span>
                  <div className="flex gap-1">
                    <button
                      onClick={() =>
                        updateClip(
                          clip.id,
                          { cropTop: 12, cropBottom: 12, cropLeft: 0, cropRight: 0 },
                          true
                        )
                      }
                      className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 cursor-pointer"
                    >
                      Cine
                    </button>
                    <button
                      onClick={() =>
                        updateClip(
                          clip.id,
                          { cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 },
                          true
                        )
                      }
                      className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 cursor-pointer"
                    >
                      0%
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <ScrubInput
                    label="Arr"
                    value={clip.cropTop}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateClip(clip.id, { cropTop: v })}
                  />
                  <ScrubInput
                    label="Aba"
                    value={clip.cropBottom}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateClip(clip.id, { cropBottom: v })}
                  />
                  <ScrubInput
                    label="Izq"
                    value={clip.cropLeft}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateClip(clip.id, { cropLeft: v })}
                  />
                  <ScrubInput
                    label="Der"
                    value={clip.cropRight}
                    min={0}
                    max={45}
                    unit="%"
                    onChange={(v) => updateClip(clip.id, { cropRight: v })}
                  />
                </div>
              </div>
            </AccordionSection>

            {/* SECCIÓN 2: COLOR Y EFECTOS */}
            <AccordionSection
              title="Color y Efectos"
              icon={<Sun className="w-3.5 h-3.5 text-amber-400" />}
              defaultOpen={false}
              action={
                <button
                  onClick={() => applyFilterPreset(clip.id, "normal")}
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-amber-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              }
            >
              <div className="grid grid-cols-3 gap-1">
                {(Object.keys(FILTER_PRESETS) as FilterPresetId[]).map((presetKey) => (
                  <button
                    key={presetKey}
                    onClick={() => applyFilterPreset(clip.id, presetKey)}
                    className={`text-[10px] py-1 rounded border cursor-pointer ${
                      clip.filterPreset === presetKey
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-semibold"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {FILTER_PRESETS[presetKey].label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="Brillo"
                  value={Math.round(clip.brightness * 100)}
                  min={-40}
                  max={40}
                  step={2}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { brightness: v / 100 })}
                />
                <ScrubInput
                  label="Contr"
                  value={Math.round(clip.contrast * 100)}
                  min={50}
                  max={180}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { contrast: v / 100 })}
                />
                <ScrubInput
                  label="Satur"
                  value={Math.round(clip.saturation * 100)}
                  min={0}
                  max={220}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { saturation: v / 100 })}
                />
                <ScrubInput
                  label="Matiz"
                  value={clip.hue}
                  min={-180}
                  max={180}
                  step={5}
                  unit="°"
                  onChange={(v) => updateClip(clip.id, { hue: v })}
                />
                <ScrubInput
                  label="Blur"
                  value={clip.blur}
                  min={0}
                  max={16}
                  step={0.5}
                  precision={1}
                  unit="px"
                  onChange={(v) => updateClip(clip.id, { blur: v })}
                />
                <button
                  onClick={() => updateClip(clip.id, { vignette: !clip.vignette }, true)}
                  className={`text-[11px] rounded-md border cursor-pointer ${
                    clip.vignette
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Viñeta {clip.vignette ? "ON" : "OFF"}
                </button>
              </div>
            </AccordionSection>

            {/* SECCIÓN 3: TIEMPO, VELOCIDAD Y AUDIO + MEJORAR VOZ */}
            <AccordionSection
              title="Tiempo, Velocidad y Voz"
              icon={<Gauge className="w-3.5 h-3.5 text-emerald-400" />}
              defaultOpen={true}
            >
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="In"
                  value={clip.sourceStart}
                  min={0}
                  max={Math.max(0, clip.sourceEnd - 0.1)}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateClip(clip.id, { sourceStart: v })}
                />
                <ScrubInput
                  label="Out"
                  value={clip.sourceEnd}
                  min={clip.sourceStart + 0.1}
                  max={clip.sourceDuration}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateClip(clip.id, { sourceEnd: v })}
                />
              </div>

              <div className="grid grid-cols-6 gap-1">
                {[0.25, 0.5, 1, 1.5, 2, 4].map((sp) => (
                  <button
                    key={sp}
                    onClick={() => updateClip(clip.id, { speed: sp }, true)}
                    className={`text-[10px] py-1 rounded border cursor-pointer ${
                      Math.abs(clip.speed - sp) < 0.01
                        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-semibold"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => updateClip(clip.id, { reverse: !clip.reverse }, true)}
                  className={`inline-flex items-center justify-center gap-1 text-[11px] py-1.5 rounded-md border cursor-pointer ${
                    clip.reverse
                      ? "bg-indigo-500/25 border-indigo-400/50 text-indigo-200 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  <Rewind className="w-3.5 h-3.5" /> Reversa
                </button>
                <button
                  onClick={() => updateClip(clip.id, { muted: !clip.muted }, true)}
                  className={`inline-flex items-center justify-center gap-1 text-[11px] py-1.5 rounded-md border cursor-pointer ${
                    clip.muted
                      ? "bg-rose-500/20 border-rose-500/40 text-rose-300 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  {clip.muted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  {clip.muted ? "Silenciado" : `${Math.round(clip.volume * 100)}%`}
                </button>
              </div>

              {!clip.muted && (
                <>
                  <ScrubInput
                    label="Volumen"
                    value={Math.round(clip.volume * 100)}
                    min={0}
                    max={200}
                    step={5}
                    unit="%"
                    onChange={(v) => updateClip(clip.id, { volume: v / 100 })}
                  />
                  <button
                    onClick={() =>
                      updateClip(clip.id, { voiceEnhance: !clip.voiceEnhance }, true)
                    }
                    className={`w-full inline-flex items-center justify-center gap-1.5 text-[11px] py-1.5 rounded-md border transition cursor-pointer ${
                      clip.voiceEnhance
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                        : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                    }`}
                    title="Limpia ruido de micrófono, comprime y nivela volumen en FFmpeg"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    {clip.voiceEnhance
                      ? "Mejora de Voz (Estudio): ACTIVA"
                      : "Activar Mejora de Voz (Estudio)"}
                  </button>
                </>
              )}
            </AccordionSection>

            {/* SECCIÓN 4: TRANSICIONES Y ACCIONES */}
            <AccordionSection
              title="Transición y Acciones"
              icon={<Sparkles className="w-3.5 h-3.5 text-indigo-400" />}
              defaultOpen={false}
            >
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ["none", "Sin trans."],
                    ["fade", "Fade negro"],
                    ["dissolve", "Disolver"],
                    ["zoom", "Zoom"],
                    ["slide-left", "Deslizar Izq"],
                    ["slide-right", "Deslizar Der"],
                  ] as Array<[TransitionType, string]>
                ).map(([tr, label]) => (
                  <button
                    key={tr}
                    onClick={() => updateClip(clip.id, { transitionIn: tr }, true)}
                    className={`text-[11px] py-1 rounded border cursor-pointer ${
                      clip.transitionIn === tr
                        ? "bg-indigo-500/20 border-indigo-400/50 text-indigo-200 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ScrubInput
                label="Duración"
                value={clip.transitionDuration}
                min={0.2}
                max={2}
                step={0.1}
                precision={1}
                unit="s"
                onChange={(v) => updateClip(clip.id, { transitionDuration: v })}
              />

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  onClick={() => moveClip(clip.id, -1)}
                  className="inline-flex items-center justify-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Mover Izq
                </button>
                <button
                  onClick={() => moveClip(clip.id, 1)}
                  className="inline-flex items-center justify-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                >
                  Mover Der <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => duplicateClip(clip.id)}
                  className="inline-flex items-center justify-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 rounded-md text-zinc-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicar
                </button>
                <button
                  onClick={() => deleteClip(clip.id)}
                  className="inline-flex items-center justify-center gap-1 text-[11px] bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                </button>
              </div>
            </AccordionSection>
          </>
        ) : pip ? (
          <>
            {/* INSPECTOR PARA V2 (B-ROLL / PICTURE-IN-PICTURE + CHROMA KEY) */}
            <div className="p-3 border-b border-zinc-800/80 bg-zinc-900/30">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                <Film className="w-4 h-4 shrink-0" />
                <span className="truncate">{pip.name}</span>
              </div>
              <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                Pista V2 · {getVideoOverlayDuration(pip).toFixed(2)}s
              </p>
            </div>

            <AccordionSection title="Posición y Tamaño (PiP)" defaultOpen={true}>
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  onClick={() => updateVideoOverlay(pip.id, { x: 80, y: 78, scale: 32 }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  Esquina PiP
                </button>
                <button
                  onClick={() => updateVideoOverlay(pip.id, { x: 50, y: 50, scale: 100 }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  B-Roll Full
                </button>
                <button
                  onClick={() => updateVideoOverlay(pip.id, { x: 20, y: 22, scale: 32 }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  Arriba Izq
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="X"
                  value={pip.x}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => updateVideoOverlay(pip.id, { x: v })}
                />
                <ScrubInput
                  label="Y"
                  value={pip.y}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => updateVideoOverlay(pip.id, { y: v })}
                />
                <ScrubInput
                  label="Tam"
                  value={pip.scale}
                  min={10}
                  max={100}
                  unit="%"
                  onChange={(v) => updateVideoOverlay(pip.id, { scale: v })}
                />
                <ScrubInput
                  label="Opac"
                  value={Math.round(pip.opacity * 100)}
                  min={10}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => updateVideoOverlay(pip.id, { opacity: v / 100 })}
                />
              </div>
            </AccordionSection>

            <AccordionSection title="Pantalla Verde (Chroma Key)" defaultOpen={true}>
              <button
                onClick={() => updateVideoOverlay(pip.id, { chromaKey: !pip.chromaKey }, true)}
                className={`w-full text-xs py-1.5 rounded-md border cursor-pointer transition ${
                  pip.chromaKey
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300"
                }`}
              >
                {pip.chromaKey ? "Chroma Key: ACTIVO (en render)" : "Activar Pantalla Verde"}
              </button>

              {pip.chromaKey && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Color a quitar</span>
                    <input
                      type="color"
                      value={pip.chromaColor}
                      onChange={(e) =>
                        updateVideoOverlay(pip.id, { chromaColor: e.target.value })
                      }
                      className="w-8 h-6 bg-transparent cursor-pointer"
                    />
                  </div>
                  <ScrubInput
                    label="Toler."
                    value={Math.round(pip.chromaSimilarity * 100)}
                    min={5}
                    max={60}
                    step={2}
                    unit="%"
                    onChange={(v) =>
                      updateVideoOverlay(pip.id, { chromaSimilarity: v / 100 })
                    }
                  />
                </div>
              )}
            </AccordionSection>

            <AccordionSection title="Tiempo y Audio" defaultOpen={true}>
              <ScrubInput
                label="Posición"
                value={pip.timelineStart}
                min={0}
                max={3600}
                step={0.1}
                precision={1}
                unit="s"
                onChange={(v) => updateVideoOverlay(pip.id, { timelineStart: v })}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="In"
                  value={pip.sourceStart}
                  min={0}
                  max={Math.max(0, pip.sourceEnd - 0.1)}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateVideoOverlay(pip.id, { sourceStart: v })}
                />
                <ScrubInput
                  label="Out"
                  value={pip.sourceEnd}
                  min={pip.sourceStart + 0.1}
                  max={pip.sourceDuration}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateVideoOverlay(pip.id, { sourceEnd: v })}
                />
              </div>

              <button
                onClick={() => updateVideoOverlay(pip.id, { muted: !pip.muted }, true)}
                className={`w-full text-xs py-1.5 rounded-md border cursor-pointer ${
                  pip.muted
                    ? "bg-rose-500/20 border-rose-500/40 text-rose-300"
                    : "bg-zinc-900 border-zinc-800 text-zinc-200"
                }`}
              >
                {pip.muted ? "Audio V2: Silenciado" : `Audio V2: ${Math.round(pip.volume * 100)}%`}
              </button>

              <button
                onClick={() => deleteVideoOverlay(pip.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar clip V2
              </button>
            </AccordionSection>
          </>
        ) : audio ? (
          <>
            <div className="p-3 border-b border-zinc-800/80 bg-zinc-900/30 space-y-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Music className="w-4 h-4 shrink-0" />
                  <span className="truncate">{audio.name}</span>
                </div>
                <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                  Pista {audio.track} · {getAudioClipDuration(audio).toFixed(2)}s
                </p>
              </div>
              <button
                onClick={() => setAudioModalOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 py-2 px-2.5 rounded-lg transition cursor-pointer"
                title="Abrir editor de onda para seleccionar, escuchar y recortar el fragmento exacto"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Abrir Editor de Audio (Onda y Recorte)</span>
              </button>
            </div>

            <AccordionSection
              title="Pista y Tiempo"
              icon={<Music className="w-3.5 h-3.5 text-emerald-400" />}
              defaultOpen={true}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {(["A1", "A2"] as const).map((tr) => (
                  <button
                    key={tr}
                    onClick={() => updateAudioClip(audio.id, { track: tr }, true)}
                    className={`text-xs py-1.5 rounded-md border cursor-pointer ${
                      audio.track === tr
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {tr === "A1" ? "A1 · Música" : "A2 · Voz / SFX"}
                  </button>
                ))}
              </div>

              <ScrubInput
                label="Posición"
                value={audio.timelineStart}
                min={0}
                max={3600}
                step={0.1}
                precision={1}
                unit="s"
                onChange={(v) => updateAudioClip(audio.id, { timelineStart: v })}
              />

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="In"
                  value={audio.sourceStart}
                  min={0}
                  max={Math.max(0, audio.sourceEnd - 0.1)}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateAudioClip(audio.id, { sourceStart: v })}
                />
                <ScrubInput
                  label="Out"
                  value={audio.sourceEnd}
                  min={audio.sourceStart + 0.1}
                  max={audio.sourceDuration}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateAudioClip(audio.id, { sourceEnd: v })}
                />
              </div>
            </AccordionSection>

            <AccordionSection
              title="Volumen, Fades y Mejora de Voz"
              icon={<Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
              defaultOpen={true}
            >
              <div className="flex gap-1.5">
                <div className="flex-1">
                  <ScrubInput
                    label="Vol"
                    value={audio.muted ? 0 : Math.round(audio.volume * 100)}
                    min={0}
                    max={200}
                    step={5}
                    unit="%"
                    onChange={(v) =>
                      updateAudioClip(audio.id, { volume: v / 100, muted: v === 0 })
                    }
                  />
                </div>
                <button
                  onClick={() => updateAudioClip(audio.id, { muted: !audio.muted }, true)}
                  className={`px-2.5 rounded-md border text-[11px] cursor-pointer ${
                    audio.muted
                      ? "bg-rose-500/20 border-rose-500/40 text-rose-300"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  {audio.muted ? "Mute ON" : "Silenciar"}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  onClick={() => updateAudioClip(audio.id, { volume: 0.25, muted: false }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-emerald-300 cursor-pointer"
                >
                  Fondo 25%
                </button>
                <button
                  onClick={() => updateAudioClip(audio.id, { volume: 1.0, muted: false }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  Normal 100%
                </button>
                <button
                  onClick={() => updateAudioClip(audio.id, { volume: 1.5, muted: false }, true)}
                  className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                >
                  Boost 150%
                </button>
              </div>

              <button
                onClick={() =>
                  updateAudioClip(audio.id, { voiceEnhance: !audio.voiceEnhance }, true)
                }
                className={`w-full inline-flex items-center justify-center gap-1.5 text-[11px] py-1.5 rounded-md border transition cursor-pointer ${
                  audio.voiceEnhance
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                {audio.voiceEnhance ? "Limpieza de Voz: ACTIVA" : "Activar Limpieza de Voz"}
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="FadeIn"
                  value={audio.fadeIn}
                  min={0}
                  max={10}
                  step={0.2}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateAudioClip(audio.id, { fadeIn: v })}
                />
                <ScrubInput
                  label="FadeOut"
                  value={audio.fadeOut}
                  min={0}
                  max={10}
                  step={0.2}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateAudioClip(audio.id, { fadeOut: v })}
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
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
            </AccordionSection>
          </>
        ) : image ? (
          <>
            <div className="p-3 border-b border-zinc-800/80 bg-zinc-900/30 flex items-center gap-2 text-xs font-semibold text-fuchsia-300">
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span className="truncate">{image.name}</span>
            </div>

            <AccordionSection
              title="Alineación y Posición (Canvas)"
              icon={<ImageIcon className="w-3.5 h-3.5 text-fuchsia-400" />}
              defaultOpen={true}
            >
              <div className="grid grid-cols-6 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
                <button
                  onClick={() => updateImageOverlay(image.id, { x: 14 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignStartVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateImageOverlay(image.id, { x: 50 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignCenterVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateImageOverlay(image.id, { x: 86 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignEndVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateImageOverlay(image.id, { y: 14 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignStartHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateImageOverlay(image.id, { y: 50 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateImageOverlay(image.id, { y: 86 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignEndHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="X"
                  value={image.x}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => updateImageOverlay(image.id, { x: v })}
                />
                <ScrubInput
                  label="Y"
                  value={image.y}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => updateImageOverlay(image.id, { y: v })}
                />
                <ScrubInput
                  label="Tam"
                  value={image.scale}
                  min={8}
                  max={140}
                  unit="%"
                  onChange={(v) => updateImageOverlay(image.id, { scale: v })}
                />
                <ScrubInput
                  label="Opac"
                  value={Math.round(image.opacity * 100)}
                  min={10}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => updateImageOverlay(image.id, { opacity: v / 100 })}
                />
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
                  Full screen
                </button>
              </div>
            </AccordionSection>

            <AccordionSection title="Tiempo" defaultOpen={true}>
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="In"
                  value={image.startTime}
                  min={0}
                  max={3600}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateImageOverlay(image.id, { startTime: v })}
                />
                <ScrubInput
                  label="Out"
                  value={image.endTime}
                  min={image.startTime + 0.2}
                  max={3600}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateImageOverlay(image.id, { endTime: v })}
                />
              </div>

              <button
                onClick={() => deleteImageOverlay(image.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar imagen
              </button>
            </AccordionSection>
          </>
        ) : overlay ? (
          <>
            <div className="p-3 border-b border-zinc-800/80 bg-zinc-900/30 flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Type className="w-4 h-4 shrink-0" />
              <span className="truncate">{overlay.text || "Capa de Texto"}</span>
            </div>

            <AccordionSection
              title="Texto y Estilo"
              icon={<Type className="w-3.5 h-3.5 text-amber-400" />}
              defaultOpen={true}
            >
              <textarea
                rows={3}
                value={overlay.text}
                onChange={(e) => updateOverlay(overlay.id, { text: e.target.value })}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-xs text-zinc-100 outline-none focus:border-amber-400"
              />

              <div className="grid grid-cols-3 gap-1">
                {(["sans", "serif", "mono"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => updateOverlay(overlay.id, { fontFamily: f }, true)}
                    className={`text-xs py-1 rounded border capitalize cursor-pointer ${
                      overlay.fontFamily === f
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Color</span>
                  <input
                    type="color"
                    value={overlay.color}
                    onChange={(e) => updateOverlay(overlay.id, { color: e.target.value })}
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateOverlay(overlay.id, { color: hex }, true)}
                      className={`h-5 rounded border cursor-pointer ${
                        overlay.color.toLowerCase() === hex.toLowerCase()
                          ? "border-cyan-400 scale-110"
                          : "border-zinc-700"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="Tam"
                  value={overlay.fontSize}
                  min={20}
                  max={140}
                  unit="px"
                  onChange={(v) => updateOverlay(overlay.id, { fontSize: v })}
                />
                <ScrubInput
                  label="Fondo"
                  value={Math.round(overlay.bgOpacity * 100)}
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => updateOverlay(overlay.id, { bgOpacity: v / 100 })}
                />
                <ScrubInput
                  label="Borde"
                  value={overlay.strokeWidth ?? 0}
                  min={0}
                  max={10}
                  step={1}
                  unit="px"
                  onChange={(v) => updateOverlay(overlay.id, { strokeWidth: v })}
                />
                <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-[11px]">
                  <span className="text-zinc-400">Color B.</span>
                  <input
                    type="color"
                    value={overlay.strokeColor || "#000000"}
                    onChange={(e) =>
                      updateOverlay(overlay.id, { strokeColor: e.target.value })
                    }
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </div>
              </div>

              {overlays.length > 1 && (
                <button
                  onClick={() =>
                    applyStyleToAllOverlays({
                      fontFamily: overlay.fontFamily,
                      fontSize: overlay.fontSize,
                      color: overlay.color,
                      strokeWidth: overlay.strokeWidth ?? 0,
                      strokeColor: overlay.strokeColor || "#000000",
                      bgOpacity: overlay.bgOpacity,
                      y: overlay.y,
                      position: overlay.position,
                      animation: overlay.animation,
                    })
                  }
                  className="w-full text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 py-1.5 rounded-lg transition cursor-pointer"
                >
                  Aplicar este estilo a todos los textos ({overlays.length})
                </button>
              )}
            </AccordionSection>

            <AccordionSection title="Alineación y Posición" defaultOpen={true}>
              <div className="grid grid-cols-6 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
                <button
                  onClick={() => updateOverlay(overlay.id, { x: 20 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignStartVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateOverlay(overlay.id, { x: 50 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignCenterVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateOverlay(overlay.id, { x: 80 }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignEndVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateOverlay(overlay.id, { y: 14, position: "top" }, true)}
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignStartHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() =>
                    updateOverlay(overlay.id, { y: 50, position: "center" }, true)
                  }
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() =>
                    updateOverlay(overlay.id, { y: 84, position: "bottom" }, true)
                  }
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"
                >
                  <AlignEndHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="X"
                  value={overlay.x ?? 50}
                  min={5}
                  max={95}
                  unit="%"
                  onChange={(v) => updateOverlay(overlay.id, { x: v })}
                />
                <ScrubInput
                  label="Y"
                  value={overlay.y ?? 84}
                  min={5}
                  max={95}
                  unit="%"
                  onChange={(v) => updateOverlay(overlay.id, { y: v })}
                />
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
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </AccordionSection>

            <AccordionSection title="Tiempo" defaultOpen={false}>
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="In"
                  value={overlay.startTime}
                  min={0}
                  max={3600}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateOverlay(overlay.id, { startTime: v })}
                />
                <ScrubInput
                  label="Out"
                  value={overlay.endTime}
                  min={overlay.startTime + 0.2}
                  max={3600}
                  step={0.1}
                  precision={1}
                  unit="s"
                  onChange={(v) => updateOverlay(overlay.id, { endTime: v })}
                />
              </div>
              <button
                onClick={() => deleteOverlay(overlay.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 py-1.5 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar texto
              </button>
            </AccordionSection>
          </>
        ) : (
          <div className="text-center py-12 px-5 text-zinc-500 text-xs leading-relaxed space-y-2.5">
            <Sliders className="w-7 h-7 mx-auto opacity-30" />
            <p className="text-zinc-300 font-medium">Ningún elemento seleccionado</p>
            <p>
              Haz clic en cualquier clip (V1, V2 B-Roll, Audio, Imagen o Texto) para usar
              Subtítulos IA, Quitar Silencios, Keyframes, Chroma Key y Recorte.
            </p>
          </div>
        )}
      </div>

      {textEditOpen && clip && (
        <TextEditModal clip={clip} onClose={() => setTextEditOpen(false)} />
      )}
      {cropModalOpen && clip && (
        <VideoCropModal clip={clip} onClose={() => setCropModalOpen(false)} />
      )}
      {audioModalOpen && audio && (
        <AudioEditorModal audioClip={audio} onClose={() => setAudioModalOpen(false)} />
      )}
    </aside>
  );
}
