import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Sparkles,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { fetchJobStatus, requestCloudRender } from "../services/api";
import {
  CloudJobStatus,
  ExportBitrateProfile,
  ExportQuality,
} from "../types/editor";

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
  const [job, setJob] = useState<CloudJobStatus | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<"mp4" | "mp3" | "gif">("mp4");
  const [exportQuality, setExportQuality] = useState<ExportQuality>("1080p");
  const [exportBitrate, setExportBitrate] = useState<ExportBitrateProfile>("high");
  const [fps, setFps] = useState<30 | 60>(30);

  const hasLocalOnly =
    clips.some((c) => c.origin === "local") ||
    overlayVideos.some((v) => v.origin === "local") ||
    audioClips.some((a) => a.origin === "local") ||
    imageOverlays.some((i) => i.origin === "local");

  const hasContent =
    exportFormat === "mp3"
      ? clips.length > 0 || audioClips.length > 0
      : clips.length > 0;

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
        message:
          exportFormat === "mp3"
            ? "Preparando mezcla de audio MP3 (320k) en Modal..."
            : exportFormat === "gif"
              ? "Generando GIF animado optimizado en Modal..."
              : `Despertando servidor cloud (${exportQuality.toUpperCase()} · ${exportBitrate} · ${fps}fps) en Modal...`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar el render.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Exportar en la nube (Modal.com)
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de formato y calidad */}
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
                  Resolución (Escalado Lanczos HD)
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
                  Modo Master: compresión CRF 15 + BT.709 + audio 320 kbps para conservar
                  el máximo detalle al subir a YouTube o TikTok.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-lg bg-zinc-900/80 border border-zinc-800 p-3 text-xs space-y-1 text-zinc-300">
          <p>
            <span className="text-zinc-500">Proyecto:</span> {projectName}
          </p>
          <p>
            <span className="text-zinc-500">Salida:</span>{" "}
            {exportFormat === "mp3"
              ? "Audio MP3 320 kbps (Estudio)"
              : exportFormat === "gif"
                ? `GIF Animado 12fps (${aspectRatio}, paleta optimizada)`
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
          <p>
            <span className="text-zinc-500">Destino:</span> Google Drive →{" "}
            <code className="text-cyan-300">MiEditorVideo/04_Renderizados/</code>
          </p>
        </div>

        {hasLocalOnly && (
          <div className="flex items-start gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Tu timeline contiene medios que aún están solo en local. Haz clic en «Subir
              a Drive» en el panel de Medios (o espera a que termine la subida automática)
              para renderizar en la nube.
            </span>
          </div>
        )}

        {error && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 p-3 rounded-lg">
            {error}
          </div>
        )}

        {job && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-zinc-200">
                {job.status === "done" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : job.status === "error" ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                )}
                {job.message}
              </span>
              <span className="font-mono text-cyan-400">{job.progress}%</span>
            </div>

            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  job.status === "error"
                    ? "bg-rose-500"
                    : job.status === "done"
                      ? "bg-emerald-500"
                      : "bg-cyan-500"
                }`}
                style={{ width: `${job.progress}%` }}
              />
            </div>

            {job.status === "done" && job.driveUrl && (
              <a
                href={job.driveUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 py-2.5 rounded-lg transition"
              >
                <ExternalLink className="w-4 h-4" />
                Abrir / Descargar desde Google Drive ({job.outputName})
              </a>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            className="text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-3.5 py-2 rounded-lg cursor-pointer"
          >
            Cerrar
          </button>
          {(!job || job.status === "error") && (
            <button
              onClick={handleStartRender}
              disabled={starting || hasLocalOnly || !hasContent}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-4 py-2 rounded-lg cursor-pointer disabled:opacity-40"
            >
              {starting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {exportFormat === "mp3"
                ? "Exportar MP3 en Nube"
                : exportFormat === "gif"
                  ? "Exportar GIF en Nube"
                  : "Iniciar Render en Nube"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
