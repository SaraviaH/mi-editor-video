import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  FolderDown,
  Image as ImageIcon,
  Loader2,
  Music,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  buildRenderStreamUrl,
  fetchJobStatus,
  fetchRenderedFiles,
  requestCloudRender,
} from "../services/api";
import {
  CloudJobStatus,
  ExportBitrateProfile,
  ExportQuality,
  RenderedFileItem,
} from "../types/editor";

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateShort(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString([], {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function RenderModal({
  onClose,
  onOpenSettings,
}: {
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const {
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    overlays,
    connection,
    exportProjectPayload,
    projectName,
    aspectRatio,
    autoDucking,
  } = useEditorStore();

  const [activeTab, setActiveTab] = useState<"export" | "downloads">("export");
  const [job, setJob] = useState<CloudJobStatus | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<"mp4" | "mp3" | "gif">("mp4");
  const [exportQuality, setExportQuality] = useState<ExportQuality>("1080p");
  const [exportBitrate, setExportBitrate] = useState<ExportBitrateProfile>("high");
  const [fps, setFps] = useState<30 | 60>(30);

  // Historial de descargas directas
  const [renders, setRenders] = useState<RenderedFileItem[]>([]);
  const [loadingRenders, setLoadingRenders] = useState(false);
  const [rendersError, setRendersError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<RenderedFileItem | null>(null);

  const hasLocalOnly =
    clips.some((c) => c.origin === "local") ||
    overlayVideos.some((v) => v.origin === "local") ||
    audioClips.some((a) => a.origin === "local") ||
    imageOverlays.some((i) => i.origin === "local");

  const hasContent =
    exportFormat === "mp3"
      ? clips.length > 0 || audioClips.length > 0
      : clips.length > 0;

  const loadRendersHistory = async () => {
    if (!connection.apiUrl) return;
    setLoadingRenders(true);
    setRendersError(null);
    try {
      const list = await fetchRenderedFiles(connection);
      setRenders(list);
    } catch (err) {
      setRendersError(
        err instanceof Error ? err.message : "No se pudo cargar la lista de descargas."
      );
    } finally {
      setLoadingRenders(false);
    }
  };

  useEffect(() => {
    if (activeTab === "downloads") {
      loadRendersHistory();
    }
  }, [activeTab]);

  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error") return;
    const timer = setInterval(async () => {
      try {
        const latest = await fetchJobStatus(connection, job.id);
        setJob(latest);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error consultando estado.");
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [job, connection]);

  const handleStartRender = async () => {
    if (!connection.apiUrl) {
      onClose();
      onOpenSettings();
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const payload = exportProjectPayload({
        exportFormat,
        exportQuality,
        exportBitrate,
        fps,
      });
      const jobId = await requestCloudRender(connection, payload);
      setJob({
        id: jobId,
        type: "render",
        status: "queued",
        progress: 2,
        exportFormat,
        message:
          exportFormat === "mp3"
            ? "Preparando exportación de audio MP3..."
            : exportFormat === "gif"
              ? "Preparando GIF animado..."
              : `Iniciando exportación (${exportQuality.toUpperCase()} · ${fps} fps)...`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar la exportación.");
    } finally {
      setStarting(false);
    }
  };

  const renderDoneStreamUrl =
    job?.status === "done" && job.driveFileId
      ? buildRenderStreamUrl(connection, job.driveFileId, {
          download: false,
          name: job.outputName,
        })
      : null;

  const renderDoneDownloadUrl =
    job?.status === "done" && job.driveFileId
      ? buildRenderStreamUrl(connection, job.driveFileId, {
          download: true,
          name: job.outputName,
        })
      : null;

  const doneFormat =
    job?.exportFormat ||
    (job?.mimeType?.startsWith("audio/")
      ? "mp3"
      : job?.mimeType === "image/gif"
        ? "gif"
        : exportFormat);

  const resolutionMeta =
    job?.meta && typeof job.meta.resolution === "string" ? job.meta.resolution : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden">
        {/* Cabecera limpia con pestañas Exportar / Mis Descargas */}
        <div className="px-4 py-3 border-b border-zinc-800/90 flex items-center justify-between gap-2 shrink-0 bg-[#0d0d12]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Exportar y Descargar
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
              <button
                onClick={() => setActiveTab("export")}
                className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  activeTab === "export"
                    ? "bg-cyan-500/20 text-cyan-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Exportar
              </button>
              <button
                onClick={() => setActiveTab("downloads")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  activeTab === "downloads"
                    ? "bg-emerald-500/20 text-emerald-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <FolderDown className="w-3 h-3" />
                Mis descargas
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              title="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cuerpo con scroll interno si es necesario (ideal para celulares) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {activeTab === "export" ? (
            <>
              {/* VISTA 1: VIDEO LISTO PARA REPRODUCIR Y DESCARGAR DIRECTAMENTE */}
              {job?.status === "done" && renderDoneStreamUrl && renderDoneDownloadUrl ? (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3 py-2">
                    <div className="flex items-center gap-2 text-xs text-emerald-200 font-medium min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{job.message}</span>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-300 shrink-0">
                      100%
                    </span>
                  </div>

                  {/* Reproductor integrado dentro del modal */}
                  <div className="rounded-xl bg-black border border-zinc-800 overflow-hidden flex items-center justify-center p-2">
                    {doneFormat === "mp3" ? (
                      <div className="w-full py-5 px-3 flex flex-col items-center gap-3">
                        <Music className="w-8 h-8 text-emerald-400" />
                        <audio
                          controls
                          src={renderDoneStreamUrl}
                          className="w-full"
                        />
                      </div>
                    ) : doneFormat === "gif" ? (
                      <img
                        src={renderDoneStreamUrl}
                        alt={job.outputName || "GIF exportado"}
                        className="max-h-64 rounded-lg object-contain"
                      />
                    ) : (
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={renderDoneStreamUrl}
                        className="w-full max-h-64 rounded-lg bg-black"
                      />
                    )}
                  </div>

                  {/* Información del archivo listo */}
                  <div className="rounded-xl bg-zinc-900/75 border border-zinc-800 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-zinc-100 truncate">
                        {job.outputName || "video_exportado.mp4"}
                      </p>
                      <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                        {[
                          resolutionMeta,
                          formatFileSize(job.fileSize),
                          doneFormat === "mp4" ? `${fps} fps` : doneFormat.toUpperCase(),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>

                  {/* Botón principal de descarga directa en cualquier dispositivo */}
                  <a
                    href={renderDoneDownloadUrl}
                    download={job.outputName || "video_exportado.mp4"}
                    className="w-full inline-flex items-center justify-center gap-2 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 py-3 rounded-xl transition shadow-lg"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {doneFormat === "mp3"
                        ? "Descargar audio MP3"
                        : doneFormat === "gif"
                          ? "Descargar GIF"
                          : "Descargar video en este dispositivo"}
                    </span>
                  </a>

                  <button
                    onClick={() => setJob(null)}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 py-2 rounded-xl transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Exportar otra versión</span>
                  </button>
                </div>
              ) : (
                /* VISTA 2: CONFIGURAR EXPORTACIÓN Y PROGRESO */
                <>
                  <div className="space-y-3 rounded-xl bg-zinc-900/60 border border-zinc-800 p-3">
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Formato de salida
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          onClick={() => setExportFormat("mp4")}
                          disabled={Boolean(job && job.status !== "error")}
                          className={`flex items-center justify-center gap-1.5 text-xs py-2 rounded-lg border transition cursor-pointer ${
                            exportFormat === "mp4"
                              ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                              : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <Film className="w-3.5 h-3.5" /> Video MP4
                        </button>
                        <button
                          onClick={() => setExportFormat("mp3")}
                          disabled={Boolean(job && job.status !== "error")}
                          className={`flex items-center justify-center gap-1.5 text-xs py-2 rounded-lg border transition cursor-pointer ${
                            exportFormat === "mp3"
                              ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                              : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <Music className="w-3.5 h-3.5" /> Audio MP3
                        </button>
                        <button
                          onClick={() => setExportFormat("gif")}
                          disabled={Boolean(job && job.status !== "error")}
                          className={`flex items-center justify-center gap-1.5 text-xs py-2 rounded-lg border transition cursor-pointer ${
                            exportFormat === "gif"
                              ? "bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200 font-semibold"
                              : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" /> GIF Animado
                        </button>
                      </div>
                    </div>

                    {exportFormat === "mp4" && (
                      <div className="space-y-2.5">
                        <div className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            Resolución
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                { id: "720p", label: "720p" },
                                { id: "1080p", label: "1080p HD" },
                                { id: "2k", label: "2K QHD" },
                                { id: "4k", label: "4K UHD" },
                              ] as Array<{ id: ExportQuality; label: string }>
                            ).map((q) => (
                              <button
                                key={q.id}
                                onClick={() => setExportQuality(q.id)}
                                disabled={Boolean(job && job.status !== "error")}
                                className={`text-[11px] py-1.5 rounded-md border transition cursor-pointer ${
                                  exportQuality === q.id
                                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                {q.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              Calidad / Bitrate
                            </span>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: "standard", label: "Rápida" },
                                  { id: "high", label: "Alta" },
                                  { id: "master", label: "Master" },
                                ] as Array<{ id: ExportBitrateProfile; label: string }>
                              ).map((b) => (
                                <button
                                  key={b.id}
                                  onClick={() => setExportBitrate(b.id)}
                                  disabled={Boolean(job && job.status !== "error")}
                                  className={`text-[10px] py-1.5 rounded-md border transition cursor-pointer ${
                                    exportBitrate === b.id
                                      ? b.id === "master"
                                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                                        : "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                                  }`}
                                >
                                  {b.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              Fluidez (FPS)
                            </span>
                            <div className="grid grid-cols-2 gap-1">
                              {([30, 60] as const).map((rate) => (
                                <button
                                  key={rate}
                                  onClick={() => setFps(rate)}
                                  disabled={Boolean(job && job.status !== "error")}
                                  className={`text-[11px] py-1.5 rounded-md border transition cursor-pointer ${
                                    fps === rate
                                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                                  }`}
                                >
                                  {rate} fps
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {exportBitrate === "master" && (
                          <p className="text-[10px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded-md px-2 py-1">
                            Modo Master: máxima nitidez (CRF 15 + BT.709 + audio 320 kbps).
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Resumen limpio del proyecto (sin exponer rutas internas de almacenamiento) */}
                  <div className="rounded-xl bg-zinc-900/75 border border-zinc-800 p-3 text-xs space-y-1 text-zinc-300">
                    <p>
                      <span className="text-zinc-500">Proyecto:</span> {projectName}
                    </p>
                    <p>
                      <span className="text-zinc-500">Salida:</span>{" "}
                      {exportFormat === "mp3"
                        ? "Audio MP3 320 kbps (Estudio)"
                        : exportFormat === "gif"
                          ? `GIF Animado 12fps (${aspectRatio})`
                          : `${aspectRatio} · ${exportQuality.toUpperCase()} · ${
                              exportBitrate === "master"
                                ? "Master CRF 15"
                                : exportBitrate === "high"
                                  ? "Alta CRF 18"
                                  : "Estándar"
                            } · ${fps} fps`}
                      {autoDucking && exportFormat !== "gif" && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                          Auto-Ducking ON
                        </span>
                      )}
                    </p>
                    <p>
                      <span className="text-zinc-500">Contenido:</span> {clips.length} V1 ·{" "}
                      {overlayVideos.length} V2 · {audioClips.length} audio ·{" "}
                      {imageOverlays.length} img · {overlays.length} texto
                    </p>
                    <p className="text-[11px] text-cyan-300/85 pt-0.5">
                      Al terminar, podrás reproducirlo y descargarlo directamente aquí en cualquier dispositivo.
                    </p>
                  </div>

                  {hasLocalOnly && (
                    <div className="flex items-start gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Hay archivos que aún están terminando de sincronizarse. Espera unos
                        segundos a que completen su carga antes de exportar.
                      </span>
                    </div>
                  )}

                  {error && (
                    <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 p-3 rounded-lg">
                      {error}
                    </div>
                  )}

                  {job && (
                    <div className="space-y-2 rounded-xl bg-zinc-900/70 border border-zinc-800 p-3">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="inline-flex items-center gap-1.5 text-zinc-200 min-w-0">
                          {job.status === "error" ? (
                            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : (
                            <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
                          )}
                          <span className="truncate">{job.message}</span>
                        </span>
                        <span className="font-mono text-cyan-400 shrink-0">
                          {job.progress}%
                        </span>
                      </div>

                      <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            job.status === "error" ? "bg-rose-500" : "bg-cyan-500"
                          }`}
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            /* PESTAÑA 2: MIS DESCARGAS (VER Y DESCARGAR CUALQUIER EXPORTACIÓN EN CUALQUIER DISPOSITIVO) */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-400">
                  Tus archivos exportados listos para reproducir y descargar directo:
                </p>
                <button
                  onClick={loadRendersHistory}
                  disabled={loadingRenders}
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingRenders ? "animate-spin" : ""}`} />
                  Actualizar
                </button>
              </div>

              {previewItem && (
                <div className="rounded-xl border border-cyan-500/40 bg-black p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-cyan-200 truncate">
                      {previewItem.name}
                    </span>
                    <button
                      onClick={() => setPreviewItem(null)}
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {previewItem.mimeType.startsWith("audio/") ? (
                    <audio
                      controls
                      autoPlay
                      src={buildRenderStreamUrl(connection, previewItem.id, {
                        name: previewItem.name,
                      })}
                      className="w-full"
                    />
                  ) : previewItem.mimeType === "image/gif" ? (
                    <img
                      src={buildRenderStreamUrl(connection, previewItem.id, {
                        name: previewItem.name,
                      })}
                      alt={previewItem.name}
                      className="max-h-56 mx-auto rounded-lg"
                    />
                  ) : (
                    <video
                      controls
                      playsInline
                      autoPlay
                      src={buildRenderStreamUrl(connection, previewItem.id, {
                        name: previewItem.name,
                      })}
                      className="w-full max-h-56 rounded-lg bg-black"
                    />
                  )}
                </div>
              )}

              {rendersError && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 p-3 rounded-lg">
                  {rendersError}
                </div>
              )}

              {loadingRenders && renders.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                  <span>Cargando tus exportaciones...</span>
                </div>
              ) : renders.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500 space-y-1">
                  <FolderDown className="w-7 h-7 mx-auto opacity-40" />
                  <p className="text-zinc-300 font-medium">Aún no tienes archivos exportados</p>
                  <p>Cuando exportes un video, MP3 o GIF aparecerá aquí para descargarlo.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {renders.map((item) => {
                    const isAudio = item.mimeType.startsWith("audio/");
                    const isGif = item.mimeType === "image/gif";
                    const dlUrl = buildRenderStreamUrl(connection, item.id, {
                      download: true,
                      name: item.name,
                    });
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 px-3 py-2.5 flex items-center justify-between gap-2.5 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                            {isAudio ? (
                              <Music className="w-4 h-4 text-emerald-400" />
                            ) : isGif ? (
                              <ImageIcon className="w-4 h-4 text-fuchsia-400" />
                            ) : (
                              <Film className="w-4 h-4 text-cyan-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-zinc-100 truncate" title={item.name}>
                              {item.name}
                            </p>
                            <p className="text-[10px] text-zinc-400 font-mono">
                              {[formatFileSize(item.size), formatDateShort(item.modifiedTime)]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => setPreviewItem(item)}
                            className="inline-flex items-center gap-1 text-[11px] bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                            title="Reproducir vista previa aquí"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Ver</span>
                          </button>
                          <a
                            href={dlUrl}
                            download={item.name}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-2.5 py-1.5 rounded-lg transition"
                            title="Descargar directamente en este dispositivo"
                          >
                            <Download className="w-3 h-3" />
                            <span>Descargar</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pie del modal */}
        <div className="px-4 py-3 border-t border-zinc-800/80 bg-[#0d0d12] flex items-center justify-end gap-2 shrink-0">
          <button
            onClick={onClose}
            className="text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-3.5 py-2 rounded-lg cursor-pointer"
          >
            Cerrar
          </button>
          {activeTab === "export" && (!job || job.status === "error") && (
            <button
              onClick={handleStartRender}
              disabled={starting || hasLocalOnly || !hasContent}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-4 py-2 rounded-lg cursor-pointer disabled:opacity-40"
            >
              {starting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {exportFormat === "mp3"
                ? "Exportar MP3"
                : exportFormat === "gif"
                  ? "Exportar GIF"
                  : "Exportar video"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
