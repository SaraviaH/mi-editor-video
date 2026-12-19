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

function PropCard({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-zinc-800/85 bg-[#0f0f14] p-2.5 flex flex-col gap-2 min-w-0">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/70 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {icon}
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-zinc-300 truncate">
            {title}
          </h3>
        </div>
        {action}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

export function Inspector() {
  const {
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    overlays,
    connection,
    selectedClipId,
    selectedVideoOverlayId,
    selectedAudioId,
    selectedImageId,
    selectedOverlayId,
    selectClip,
    selectAudio,
    selectImage,
    selectOverlay,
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

  const clip = clips.find((c) => c.id === selectedClipId) || null;
  const pip = overlayVideos.find((v) => v.id === selectedVideoOverlayId) || null;
  const audio = audioClips.find((a) => a.id === selectedAudioId) || null;
  const image = imageOverlays.find((i) => i.id === selectedImageId) || null;
  const overlay = overlays.find((o) => o.id === selectedOverlayId) || null;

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
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#0b0b0f] px-3 py-2.5">
      {clip ? (
        <div className="space-y-2">
          {/* Encabezado compacto del clip activo */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <Film className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="text-xs font-semibold text-zinc-100 truncate" title={clip.name}>
                {clip.name}
              </span>
              <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded">
                {getClipDuration(clip).toFixed(2)}s · {clip.speed}x{clip.reverse ? " · REV" : ""}
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setCropModalOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <Crop className="w-3 h-3" />
                <span>Recorte visual (+)</span>
              </button>
              <button
                onClick={() => moveClip(clip.id, -1)}
                className="inline-flex items-center gap-1 text-[10px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2 py-1 rounded-md text-zinc-300 cursor-pointer"
                title="Mover clip a la izquierda"
              >
                <ArrowLeft className="w-3 h-3" /> Izq
              </button>
              <button
                onClick={() => moveClip(clip.id, 1)}
                className="inline-flex items-center gap-1 text-[10px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2 py-1 rounded-md text-zinc-300 cursor-pointer"
                title="Mover clip a la derecha"
              >
                Der <ArrowRight className="w-3 h-3" />
              </button>
              <button
                onClick={() => duplicateClip(clip.id)}
                className="inline-flex items-center gap-1 text-[10px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2 py-1 rounded-md text-zinc-300 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Duplicar
              </button>
              <button
                onClick={() => deleteClip(clip.id)}
                className="inline-flex items-center gap-1 text-[10px] bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2 py-1 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Eliminar
              </button>
            </div>
          </div>

          {/* Grilla horizontal compacta de 4 columnas */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {/* Columna 1: Recorte, Encuadre y Transformar */}
            <PropCard
              title="Encuadre, Transformar y Crop"
              icon={<Crop className="w-3.5 h-3.5 text-cyan-400" />}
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
                  <RotateCcw className="w-2.5 h-2.5" /> Reset
                </button>
              }
            >
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  onClick={() => updateClip(clip.id, { fitMode: "contain" }, true)}
                  className={`py-1 rounded-md border cursor-pointer ${
                    clip.fitMode === "contain"
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Encajar
                </button>
                <button
                  onClick={() => updateClip(clip.id, { fitMode: "cover" }, true)}
                  className={`py-1 rounded-md border cursor-pointer ${
                    clip.fitMode === "cover"
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Llenar
                </button>
                <button
                  onClick={() => updateClip(clip.id, { fitMode: "blur-fill" }, true)}
                  className={`py-1 rounded-md border cursor-pointer ${
                    clip.fitMode === "blur-fill"
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Fondo Blur
                </button>
              </div>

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

              <div className="grid grid-cols-3 gap-1">
                <button
                  onClick={() =>
                    updateClip(clip.id, { rotation: (clip.rotation + 90) % 360 }, true)
                  }
                  className="inline-flex items-center justify-center gap-1 text-[10px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1 rounded-md text-zinc-200 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" /> {clip.rotation}°
                </button>
                <button
                  onClick={() => updateClip(clip.id, { flipH: !clip.flipH }, true)}
                  className={`inline-flex items-center justify-center gap-1 text-[10px] border py-1 rounded-md cursor-pointer ${
                    clip.flipH
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  <FlipHorizontal className="w-3 h-3" /> Espejo
                </button>
                <button
                  onClick={() => updateClip(clip.id, { flipV: !clip.flipV }, true)}
                  className={`inline-flex items-center justify-center gap-1 text-[10px] border py-1 rounded-md cursor-pointer ${
                    clip.flipV
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  <FlipVertical className="w-3 h-3" /> Invertir
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-zinc-800/60">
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
            </PropCard>

            {/* Columna 2: Tiempo, Velocidad, Audio y Transiciones */}
            <PropCard
              title="Tiempo, Velocidad y Audio"
              icon={<Gauge className="w-3.5 h-3.5 text-emerald-400" />}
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
                  className={`inline-flex items-center justify-center gap-1 text-[10px] py-1 rounded-md border cursor-pointer ${
                    clip.reverse
                      ? "bg-indigo-500/25 border-indigo-400/50 text-indigo-200 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  <Rewind className="w-3 h-3" /> Reversa
                </button>
                <button
                  onClick={() => updateClip(clip.id, { muted: !clip.muted }, true)}
                  className={`inline-flex items-center justify-center gap-1 text-[10px] py-1 rounded-md border cursor-pointer ${
                    clip.muted
                      ? "bg-rose-500/20 border-rose-500/40 text-rose-300 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300"
                  }`}
                >
                  {clip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  {clip.muted ? "Mute" : `${Math.round(clip.volume * 100)}%`}
                </button>
              </div>

              {!clip.muted && (
                <div className="grid grid-cols-2 gap-1.5 items-center">
                  <ScrubInput
                    label="Vol"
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
                    className={`inline-flex items-center justify-center gap-1 text-[10px] py-1.5 rounded-md border transition cursor-pointer ${
                      clip.voiceEnhance
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                        : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    {clip.voiceEnhance ? "Voz ON" : "Limpiar voz"}
                  </button>
                </div>
              )}

              <div className="pt-1 border-t border-zinc-800/60 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="inline-flex items-center gap-1 font-semibold uppercase">
                    <Sparkles className="w-3 h-3 text-indigo-400" /> Transición
                  </span>
                  <div className="w-24">
                    <ScrubInput
                      label="Dur"
                      value={clip.transitionDuration}
                      min={0.2}
                      max={2}
                      step={0.1}
                      precision={1}
                      unit="s"
                      onChange={(v) => updateClip(clip.id, { transitionDuration: v })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ["none", "Ninguna"],
                      ["fade", "Fade"],
                      ["dissolve", "Disolver"],
                      ["zoom", "Zoom"],
                      ["slide-left", "Izq"],
                      ["slide-right", "Der"],
                    ] as Array<[TransitionType, string]>
                  ).map(([tr, label]) => (
                    <button
                      key={tr}
                      onClick={() => updateClip(clip.id, { transitionIn: tr }, true)}
                      className={`text-[10px] py-0.5 rounded border cursor-pointer ${
                        clip.transitionIn === tr
                          ? "bg-indigo-500/20 border-indigo-400/50 text-indigo-200 font-medium"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </PropCard>

            {/* Columna 3: Calidad Extra (HD+) y Keyframes */}
            <PropCard
              title="Calidad Extra (HD+) y Keyframes"
              icon={<Wand2 className="w-3.5 h-3.5 text-emerald-400" />}
              action={
                <button
                  onClick={() => applyQualityPreset(clip.id, "none")}
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-emerald-300 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> Reset
                </button>
              }
            >
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                {(
                  [
                    { id: "none", label: "Original" },
                    { id: "hd_sharp", label: "Nitidez HD" },
                    { id: "denoise_lowlight", label: "Poca Luz" },
                    { id: "ultra_detail", label: "Ultra Det." },
                    { id: "anime_crisp", label: "Anime" },
                  ] as Array<{ id: QualityPresetId; label: string }>
                ).map((preset) => {
                  const active = (clip.qualityPreset ?? "none") === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => applyQualityPreset(clip.id, preset.id)}
                      className={`px-1.5 py-1 rounded-md border transition cursor-pointer ${
                        active
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                          : "bg-zinc-900/80 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  onClick={() =>
                    updateClip(clip.id, { stabilize: !clip.stabilize }, true)
                  }
                  className={`px-1.5 py-1 rounded-md border transition cursor-pointer ${
                    clip.stabilize
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800"
                  }`}
                  title="Estabilizar cámara (Deshake)"
                >
                  Deshake
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="CAS"
                  value={Math.round((clip.sharpness ?? 0) * 100)}
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { sharpness: v / 100 })}
                />
                <ScrubInput
                  label="Ruido"
                  value={Math.round((clip.denoise ?? 0) * 100)}
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => updateClip(clip.id, { denoise: v / 100 })}
                />
              </div>

              <div className="pt-1 border-t border-zinc-800/60 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="uppercase font-semibold">Zoom Keyframes</span>
                  <span className="font-mono text-cyan-400">
                    {Math.round(clip.scale * 100)}% → {Math.round((clip.zoomEnd ?? clip.scale) * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  <button
                    onClick={() => updateClip(clip.id, { scale: 1, zoomEnd: 1 }, true)}
                    className="py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                  >
                    Fijo
                  </button>
                  <button
                    onClick={() => updateClip(clip.id, { scale: 1, zoomEnd: 1.22 }, true)}
                    className="py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-cyan-300 cursor-pointer"
                  >
                    Zoom In
                  </button>
                  <button
                    onClick={() => updateClip(clip.id, { scale: 1.22, zoomEnd: 1 }, true)}
                    className="py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-indigo-300 cursor-pointer"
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
            </PropCard>

            {/* Columna 4: Color, Efectos y Herramientas IA */}
            <PropCard
              title="Color y Herramientas IA"
              icon={<Sun className="w-3.5 h-3.5 text-amber-400" />}
              action={
                <button
                  onClick={() => applyFilterPreset(clip.id, "normal")}
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-amber-300 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> Reset
                </button>
              }
            >
              <div className="grid grid-cols-3 gap-1">
                {(Object.keys(FILTER_PRESETS) as FilterPresetId[]).slice(0, 6).map((presetKey) => (
                  <button
                    key={presetKey}
                    onClick={() => applyFilterPreset(clip.id, presetKey)}
                    className={`text-[10px] py-0.5 rounded border cursor-pointer truncate px-1 ${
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
                <button
                  onClick={() => updateClip(clip.id, { vignette: !clip.vignette }, true)}
                  className={`text-[10px] rounded-md border cursor-pointer ${
                    clip.vignette
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-medium"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Viñeta {clip.vignette ? "ON" : "OFF"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-zinc-800/60">
                <button
                  onClick={handleAutoCutSilences}
                  disabled={Boolean(aiBusy)}
                  className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 py-1 px-1.5 rounded-md transition cursor-pointer disabled:opacity-40"
                >
                  <Scissors className="w-3 h-3" /> Silencios
                </button>
                <button
                  onClick={handleAutoSubtitles}
                  disabled={Boolean(aiBusy)}
                  className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 py-1 px-1.5 rounded-md transition cursor-pointer disabled:opacity-40"
                >
                  <Captions className="w-3 h-3" /> Subtítulos IA
                </button>
                <button
                  onClick={() => setTextEditOpen(true)}
                  className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-cyan-200 py-1 px-1.5 rounded-md transition cursor-pointer"
                >
                  <FileText className="w-3 h-3" /> Ed. Texto
                </button>
                <button
                  onClick={() => extractAudioFromClip(clip.id)}
                  className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 py-1 px-1.5 rounded-md transition cursor-pointer"
                >
                  <AudioLines className="w-3 h-3" /> Extraer Audio
                </button>
              </div>

              {aiBusy && (
                <div className="flex items-center gap-1.5 text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded px-2 py-1">
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  <span className="truncate">{aiBusy}</span>
                </div>
              )}
              {aiMessage && !aiBusy && (
                <div className="text-[10px] text-zinc-200 bg-zinc-900 border border-zinc-700 rounded px-2 py-1">
                  {aiMessage}
                </div>
              )}
            </PropCard>
          </div>
        </div>
      ) : pip ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300 min-w-0">
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{pip.name}</span>
              <span className="text-[10px] font-mono text-zinc-400">
                V2 · {getVideoOverlayDuration(pip).toFixed(2)}s
              </span>
            </div>
            <button
              onClick={() => deleteVideoOverlay(pip.id)}
              className="inline-flex items-center gap-1 text-[10px] bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2 py-1 rounded-md text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Eliminar V2
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <PropCard title="Posición y Tamaño (PiP)" icon={<Film className="w-3.5 h-3.5 text-indigo-400" />}>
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
                <ScrubInput label="X" value={pip.x} min={0} max={100} unit="%" onChange={(v) => updateVideoOverlay(pip.id, { x: v })} />
                <ScrubInput label="Y" value={pip.y} min={0} max={100} unit="%" onChange={(v) => updateVideoOverlay(pip.id, { y: v })} />
                <ScrubInput label="Tam" value={pip.scale} min={10} max={100} unit="%" onChange={(v) => updateVideoOverlay(pip.id, { scale: v })} />
                <ScrubInput label="Opac" value={Math.round(pip.opacity * 100)} min={10} max={100} step={5} unit="%" onChange={(v) => updateVideoOverlay(pip.id, { opacity: v / 100 })} />
              </div>
            </PropCard>

            <PropCard title="Pantalla Verde (Chroma Key)">
              <button
                onClick={() => updateVideoOverlay(pip.id, { chromaKey: !pip.chromaKey }, true)}
                className={`w-full text-xs py-1.5 rounded-md border cursor-pointer transition ${
                  pip.chromaKey
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300"
                }`}
              >
                {pip.chromaKey ? "Chroma Key: ACTIVO" : "Activar Pantalla Verde"}
              </button>
              {pip.chromaKey && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Color a quitar</span>
                    <input
                      type="color"
                      value={pip.chromaColor}
                      onChange={(e) => updateVideoOverlay(pip.id, { chromaColor: e.target.value })}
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
                    onChange={(v) => updateVideoOverlay(pip.id, { chromaSimilarity: v / 100 })}
                  />
                </div>
              )}
            </PropCard>

            <PropCard title="Tiempo y Audio">
              <ScrubInput label="Posición" value={pip.timelineStart} min={0} max={3600} step={0.1} precision={1} unit="s" onChange={(v) => updateVideoOverlay(pip.id, { timelineStart: v })} />
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="In" value={pip.sourceStart} min={0} max={Math.max(0, pip.sourceEnd - 0.1)} step={0.1} precision={1} unit="s" onChange={(v) => updateVideoOverlay(pip.id, { sourceStart: v })} />
                <ScrubInput label="Out" value={pip.sourceEnd} min={pip.sourceStart + 0.1} max={pip.sourceDuration} step={0.1} precision={1} unit="s" onChange={(v) => updateVideoOverlay(pip.id, { sourceEnd: v })} />
              </div>
              <button
                onClick={() => updateVideoOverlay(pip.id, { muted: !pip.muted }, true)}
                className={`w-full text-xs py-1 rounded-md border cursor-pointer ${
                  pip.muted
                    ? "bg-rose-500/20 border-rose-500/40 text-rose-300"
                    : "bg-zinc-900 border-zinc-800 text-zinc-200"
                }`}
              >
                {pip.muted ? "Audio V2: Silenciado" : `Audio V2: ${Math.round(pip.volume * 100)}%`}
              </button>
            </PropCard>
          </div>
        </div>
      ) : audio ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300 min-w-0">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{audio.name}</span>
              <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded">
                Pista {audio.track} · {getAudioClipDuration(audio).toFixed(2)}s
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setAudioModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Abrir Editor de Audio (Onda y Recorte)</span>
              </button>
              <button
                onClick={() => duplicateAudioClip(audio.id)}
                className="inline-flex items-center gap-1 text-[10px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2 py-1 rounded-md text-zinc-200 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Duplicar
              </button>
              <button
                onClick={() => deleteAudioClip(audio.id)}
                className="inline-flex items-center gap-1 text-[10px] bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2 py-1 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Eliminar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <PropCard title="Pista y Posición" icon={<Music className="w-3.5 h-3.5 text-emerald-400" />}>
              <div className="grid grid-cols-2 gap-1.5">
                {(["A1", "A2"] as const).map((tr) => (
                  <button
                    key={tr}
                    onClick={() => updateAudioClip(audio.id, { track: tr }, true)}
                    className={`text-xs py-1 rounded-md border cursor-pointer ${
                      audio.track === tr
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {tr === "A1" ? "A1 · Música" : "A2 · Voz / SFX"}
                  </button>
                ))}
              </div>
              <ScrubInput label="Posición" value={audio.timelineStart} min={0} max={3600} step={0.1} precision={1} unit="s" onChange={(v) => updateAudioClip(audio.id, { timelineStart: v })} />
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="In" value={audio.sourceStart} min={0} max={Math.max(0, audio.sourceEnd - 0.1)} step={0.1} precision={1} unit="s" onChange={(v) => updateAudioClip(audio.id, { sourceStart: v })} />
                <ScrubInput label="Out" value={audio.sourceEnd} min={audio.sourceStart + 0.1} max={audio.sourceDuration} step={0.1} precision={1} unit="s" onChange={(v) => updateAudioClip(audio.id, { sourceEnd: v })} />
              </div>
            </PropCard>

            <PropCard title="Volumen" icon={<Volume2 className="w-3.5 h-3.5 text-emerald-400" />}>
              <div className="flex gap-1.5">
                <div className="flex-1">
                  <ScrubInput
                    label="Vol"
                    value={audio.muted ? 0 : Math.round(audio.volume * 100)}
                    min={0}
                    max={200}
                    step={5}
                    unit="%"
                    onChange={(v) => updateAudioClip(audio.id, { volume: v / 100, muted: v === 0 })}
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
                <button onClick={() => updateAudioClip(audio.id, { volume: 0.25, muted: false }, true)} className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-emerald-300 cursor-pointer">
                  Fondo 25%
                </button>
                <button onClick={() => updateAudioClip(audio.id, { volume: 1.0, muted: false }, true)} className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer">
                  Normal 100%
                </button>
                <button onClick={() => updateAudioClip(audio.id, { volume: 1.5, muted: false }, true)} className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer">
                  Boost 150%
                </button>
              </div>
            </PropCard>

            <PropCard title="Fades y Limpieza de Voz" icon={<Mic className="w-3.5 h-3.5 text-emerald-400" />}>
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="FadeIn" value={audio.fadeIn} min={0} max={10} step={0.2} precision={1} unit="s" onChange={(v) => updateAudioClip(audio.id, { fadeIn: v })} />
                <ScrubInput label="FadeOut" value={audio.fadeOut} min={0} max={10} step={0.2} precision={1} unit="s" onChange={(v) => updateAudioClip(audio.id, { fadeOut: v })} />
              </div>
              <button
                onClick={() => updateAudioClip(audio.id, { voiceEnhance: !audio.voiceEnhance }, true)}
                className={`w-full inline-flex items-center justify-center gap-1.5 text-[11px] py-1.5 rounded-md border transition cursor-pointer ${
                  audio.voiceEnhance
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                {audio.voiceEnhance ? "Limpieza de Voz: ACTIVA" : "Activar Limpieza de Voz"}
              </button>
            </PropCard>
          </div>
        </div>
      ) : image ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-300 min-w-0">
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{image.name}</span>
            </div>
            <button
              onClick={() => deleteImageOverlay(image.id)}
              className="inline-flex items-center gap-1 text-[10px] bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2 py-1 rounded-md text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Eliminar imagen
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <PropCard title="Alineación y Presets" icon={<ImageIcon className="w-3.5 h-3.5 text-fuchsia-400" />}>
              <div className="grid grid-cols-6 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
                <button onClick={() => updateImageOverlay(image.id, { x: 14 }, true)} className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignStartVertical className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateImageOverlay(image.id, { x: 50 }, true)} className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignCenterVertical className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateImageOverlay(image.id, { x: 86 }, true)} className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignEndVertical className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateImageOverlay(image.id, { y: 14 }, true)} className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignStartHorizontal className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateImageOverlay(image.id, { y: 50 }, true)} className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignCenterHorizontal className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateImageOverlay(image.id, { y: 86 }, true)} className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignEndHorizontal className="w-3.5 h-3.5" /></button>
              </div>
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button onClick={() => updateImageOverlay(image.id, { x: 86, y: 14, scale: 18 }, true)} className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer">Logo arriba</button>
                <button onClick={() => updateImageOverlay(image.id, { x: 86, y: 86, scale: 18 }, true)} className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer">Logo abajo</button>
                <button onClick={() => updateImageOverlay(image.id, { x: 50, y: 50, scale: 100 }, true)} className="py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer">Full screen</button>
              </div>
            </PropCard>

            <PropCard title="Posición y Escala">
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="X" value={image.x} min={0} max={100} unit="%" onChange={(v) => updateImageOverlay(image.id, { x: v })} />
                <ScrubInput label="Y" value={image.y} min={0} max={100} unit="%" onChange={(v) => updateImageOverlay(image.id, { y: v })} />
                <ScrubInput label="Tam" value={image.scale} min={8} max={140} unit="%" onChange={(v) => updateImageOverlay(image.id, { scale: v })} />
                <ScrubInput label="Opac" value={Math.round(image.opacity * 100)} min={10} max={100} step={5} unit="%" onChange={(v) => updateImageOverlay(image.id, { opacity: v / 100 })} />
              </div>
            </PropCard>

            <PropCard title="Tiempo en Línea de Tiempo">
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="In" value={image.startTime} min={0} max={3600} step={0.1} precision={1} unit="s" onChange={(v) => updateImageOverlay(image.id, { startTime: v })} />
                <ScrubInput label="Out" value={image.endTime} min={image.startTime + 0.2} max={3600} step={0.1} precision={1} unit="s" onChange={(v) => updateImageOverlay(image.id, { endTime: v })} />
              </div>
            </PropCard>
          </div>
        </div>
      ) : overlay ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300 min-w-0">
              <Type className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{overlay.text || "Capa de Texto"}</span>
            </div>
            <div className="flex items-center gap-1.5">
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
                  className="text-[10px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 px-2 py-1 rounded-md transition cursor-pointer"
                >
                  Aplicar estilo a todos ({overlays.length})
                </button>
              )}
              <button
                onClick={() => deleteOverlay(overlay.id)}
                className="inline-flex items-center gap-1 text-[10px] bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2 py-1 rounded-md text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Eliminar texto
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <PropCard title="Contenido y Tipografía" icon={<Type className="w-3.5 h-3.5 text-amber-400" />}>
              <textarea
                rows={2}
                value={overlay.text}
                onChange={(e) => updateOverlay(overlay.id, { text: e.target.value })}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-1.5 text-xs text-zinc-100 outline-none focus:border-amber-400"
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
            </PropCard>

            <PropCard title="Color, Tamaño y Borde">
              <div className="flex items-center gap-1.5">
                <div className="grid grid-cols-8 gap-1 flex-1">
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
                <input
                  type="color"
                  value={overlay.color}
                  onChange={(e) => updateOverlay(overlay.id, { color: e.target.value })}
                  className="w-6 h-5 bg-transparent border-0 cursor-pointer shrink-0"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="Tam" value={overlay.fontSize} min={20} max={140} unit="px" onChange={(v) => updateOverlay(overlay.id, { fontSize: v })} />
                <ScrubInput label="Fondo" value={Math.round(overlay.bgOpacity * 100)} min={0} max={100} step={5} unit="%" onChange={(v) => updateOverlay(overlay.id, { bgOpacity: v / 100 })} />
                <ScrubInput label="Borde" value={overlay.strokeWidth ?? 0} min={0} max={10} step={1} unit="px" onChange={(v) => updateOverlay(overlay.id, { strokeWidth: v })} />
                <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-[11px]">
                  <span className="text-zinc-400">Color B.</span>
                  <input
                    type="color"
                    value={overlay.strokeColor || "#000000"}
                    onChange={(e) => updateOverlay(overlay.id, { strokeColor: e.target.value })}
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </div>
              </div>
            </PropCard>

            <PropCard title="Posición, Animación y Tiempo">
              <div className="grid grid-cols-6 gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
                <button onClick={() => updateOverlay(overlay.id, { x: 20 }, true)} className="p-1 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignStartVertical className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateOverlay(overlay.id, { x: 50 }, true)} className="p-1 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignCenterVertical className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateOverlay(overlay.id, { x: 80 }, true)} className="p-1 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignEndVertical className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateOverlay(overlay.id, { y: 14, position: "top" }, true)} className="p-1 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignStartHorizontal className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateOverlay(overlay.id, { y: 50, position: "center" }, true)} className="p-1 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignCenterHorizontal className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateOverlay(overlay.id, { y: 84, position: "bottom" }, true)} className="p-1 rounded hover:bg-zinc-800 text-zinc-300 flex justify-center cursor-pointer"><AlignEndHorizontal className="w-3.5 h-3.5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput label="X" value={overlay.x ?? 50} min={5} max={95} unit="%" onChange={(v) => updateOverlay(overlay.id, { x: v })} />
                <ScrubInput label="Y" value={overlay.y ?? 84} min={5} max={95} unit="%" onChange={(v) => updateOverlay(overlay.id, { y: v })} />
                <ScrubInput label="In" value={overlay.startTime} min={0} max={3600} step={0.1} precision={1} unit="s" onChange={(v) => updateOverlay(overlay.id, { startTime: v })} />
                <ScrubInput label="Out" value={overlay.endTime} min={overlay.startTime + 0.2} max={3600} step={0.1} precision={1} unit="s" onChange={(v) => updateOverlay(overlay.id, { endTime: v })} />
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
                    className={`text-[10px] py-1 rounded border cursor-pointer ${
                      overlay.animation === anim
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200 font-medium"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </PropCard>
          </div>
        </div>
      ) : (
        <div className="h-full flex flex-col items-center justify-center py-6 px-4 text-center gap-3 text-zinc-400">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span>Selecciona un elemento para editar sus propiedades aquí</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {clips[0] && (
              <button
                onClick={() => selectClip(clips[0].id)}
                className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5" /> Video ({clips.length})
              </button>
            )}
            {audioClips[0] && (
              <button
                onClick={() => selectAudio(audioClips[0].id)}
                className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 cursor-pointer"
              >
                <Music className="w-3.5 h-3.5" /> Audio ({audioClips.length})
              </button>
            )}
            {imageOverlays[0] && (
              <button
                onClick={() => selectImage(imageOverlays[0].id)}
                className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/40 text-fuchsia-200 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" /> Imagen ({imageOverlays.length})
              </button>
            )}
            {overlays[0] && (
              <button
                onClick={() => selectOverlay(overlays[0].id)}
                className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 cursor-pointer"
              >
                <Type className="w-3.5 h-3.5" /> Texto ({overlays.length})
              </button>
            )}
          </div>
        </div>
      )}

      {textEditOpen && clip && (
        <TextEditModal clip={clip} onClose={() => setTextEditOpen(false)} />
      )}
      {cropModalOpen && clip && (
        <VideoCropModal clip={clip} onClose={() => setCropModalOpen(false)} />
      )}
      {audioModalOpen && audio && (
        <AudioEditorModal audioClip={audio} onClose={() => setAudioModalOpen(false)} />
      )}
    </div>
  );
}
