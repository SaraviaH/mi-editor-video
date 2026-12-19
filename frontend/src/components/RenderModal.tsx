import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  Film,
  Image as ImageIcon,
  Music,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  buildRenderStreamUrl,
  fetchJobStatus,
  requestCloudRender,
} from "../services/api";
import {
  CloudJobStatus,
  ExportBitrateProfile,
  ExportQuality,
} from "../types/editor";

function PhoneContourLoader({ progress }: { progress: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(progress)));
  const phonePath =
    "M 90 12 L 138 12 A 30 30 0 0 1 168 42 L 168 298 A 30 30 0 0 1 138 328 L 42 328 A 30 30 0 0 1 12 298 L 12 42 A 30 30 0 0 1 42 12 Z";

  return (
    <div className="relative flex flex-col items-center justify-center py-6 select-none">
      <div className="relative w-[180px] h-[340px]">
        <svg
          viewBox="0 0 180 340"
          className="w-full h-full overflow-visible"
          aria-label={`Progreso ${pct}%`}
        >
          <defs>
            <linearGradient id="vieaPhoneGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#818cf8" />
            </linearGradient>
            <radialGradient id="vieaScreenGlow" cx="50%" cy="48%" r="55%">
              <stop offset="0%" stopColor="rgba(34,211,238,0.20)" />
              <stop offset="100%" stopColor="rgba(9,9,13,0)" />
            </radialGradient>
            <filter id="vieaNeonGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Cuerpo del teléfono */}
          <rect
            x="14"
            y="14"
            width="152"
            height="312"
            rx="28"
            ry="28"
            fill="#09090e"
          />
          <rect
            x="18"
            y="18"
            width="144"
            height="304"
            rx="24"
            ry="24"
            fill="url(#vieaScreenGlow)"
          />

          {/* Botones laterales sutiles */}
          <rect x="8.5" y="76" width="2.5" height="22" rx="1.2" fill="#27272a" />
          <rect x="8.5" y="108" width="2.5" height="36" rx="1.2" fill="#27272a" />
          <rect x="169" y="96" width="2.5" height="44" rx="1.2" fill="#27272a" />

          {/* Contorno base del teléfono */}
          <path
            d={phonePath}
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="4.5"
            pathLength={100}
          />

          {/* Contorno animado de progreso que recorre el perímetro del 0% al 100% */}
          <path
            d={phonePath}
            fill="none"
            stroke="url(#vieaPhoneGrad)"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - pct}
            filter="url(#vieaNeonGlow)"
            style={{
              transition: "stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />

          {/* Isla superior */}
          <rect x="66" y="26" width="48" height="11" rx="5.5" fill="#18181f" />
          <circle cx="104" cy="31.5" r="2.2" fill="#272733" />

          {/* Barra inferior */}
          <rect x="64" y="311" width="52" height="4" rx="2" fill="rgba(255,255,255,0.22)" />
        </svg>

        {/* Porcentaje limpio en el centro de la pantalla */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-mono text-4xl font-black tracking-tight text-white tabular-nums drop-shadow-[0_0_16px_rgba(34,211,238,0.45)]">
            {pct}%
          </span>
        </div>
      </div>
    </div>
  );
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
    connection,
    exportProjectPayload,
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
      } catch {
        setError("Error de conexión.");
      }
    }, 1800);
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
        message: "",
      });
    } catch {
      setError("No se pudo iniciar.");
    } finally {
      setStarting(false);
    }
  };

  const isLoading = Boolean(job && (job.status === "queued" || job.status === "running"));
  const isDone = Boolean(job && job.status === "done" && job.driveFileId);

  const doneStreamUrl =
    isDone && job?.driveFileId
      ? buildRenderStreamUrl(connection, job.driveFileId, {
          download: false,
          name: job.outputName,
        })
      : null;

  const doneDownloadUrl =
    isDone && job?.driveFileId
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

  // VENTANA INDEPENDIENTE DE CARGA (estilo CapCut: teléfono con borde animado, sin textos largos)
  if (isLoading && job) {
    return (
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
        <div className="w-full max-w-xs rounded-3xl border border-zinc-800/90 bg-zinc-950/95 p-5 shadow-2xl flex flex-col items-center relative">
          <button
            onClick={onClose}
            className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>

          <PhoneContourLoader progress={job.progress} />
        </div>
      </div>
    );
  }

  // VENTANA DE RESULTADO: SOLO EL VIDEO RECIÉN GENERADO + DESCARGA DIRECTA
  if (isDone && doneStreamUrl && doneDownloadUrl && job) {
    return (
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-2xl flex flex-col">
          <div className="px-4 py-3 flex items-center justify-between border-b border-zinc-800/80">
            <span className="text-sm font-semibold text-zinc-100">Listo</span>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-black flex items-center justify-center p-3">
            {doneFormat === "mp3" ? (
              <div className="w-full py-6 px-3 flex flex-col items-center gap-3">
                <Music className="w-10 h-10 text-emerald-400" />
                <audio controls src={doneStreamUrl} className="w-full" />
              </div>
            ) : doneFormat === "gif" ? (
              <img
                src={doneStreamUrl}
                alt="GIF"
                className="max-h-[55vh] rounded-xl object-contain"
              />
            ) : (
              <video
                controls
                playsInline
                autoPlay
                src={doneStreamUrl}
                className="w-full max-h-[55vh] rounded-xl bg-black"
              />
            )}
          </div>

          <div className="p-4 flex items-center gap-2.5 border-t border-zinc-800/80">
            <a
              href={doneDownloadUrl}
              download={job.outputName || "video.mp4"}
              className="flex-1 inline-flex items-center justify-center gap-2 text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 py-2.5 rounded-xl transition shadow-lg"
            >
              <Download className="w-4 h-4" />
              <span>Descargar</span>
            </a>
            <button
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // VENTANA DE CONFIGURACIÓN MINIMALISTA (SIN TEXTOS LARGOS)
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-100">Exportar</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Formato */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              onClick={() => setExportFormat("mp4")}
              className={`flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border transition cursor-pointer ${
                exportFormat === "mp4"
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                  : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Film className="w-3.5 h-3.5" /> MP4
            </button>
            <button
              onClick={() => setExportFormat("mp3")}
              className={`flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border transition cursor-pointer ${
                exportFormat === "mp3"
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                  : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Music className="w-3.5 h-3.5" /> MP3
            </button>
            <button
              onClick={() => setExportFormat("gif")}
              className={`flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border transition cursor-pointer ${
                exportFormat === "gif"
                  ? "bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200 font-semibold"
                  : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" /> GIF
            </button>
          </div>

          {exportFormat === "mp4" && (
            <>
              {/* Resolución */}
              <div className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Resolución
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "720p", label: "720p" },
                      { id: "1080p", label: "1080p" },
                      { id: "2k", label: "2K" },
                      { id: "4k", label: "4K" },
                    ] as Array<{ id: ExportQuality; label: string }>
                  ).map((q) => (
                    <button
                      key={q.id}
                      onClick={() => setExportQuality(q.id)}
                      className={`text-xs py-2 rounded-xl border transition cursor-pointer ${
                        exportQuality === q.id
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                          : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Calidad y FPS */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Calidad
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "standard", label: "Normal" },
                        { id: "high", label: "Alta" },
                        { id: "master", label: "Máx." },
                      ] as Array<{ id: ExportBitrateProfile; label: string }>
                    ).map((b) => (
                      <button
                        key={b.id}
                        onClick={() => setExportBitrate(b.id)}
                        className={`text-[11px] py-2 rounded-xl border transition cursor-pointer ${
                          exportBitrate === b.id
                            ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                            : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    FPS
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {([30, 60] as const).map((rate) => (
                      <button
                        key={rate}
                        onClick={() => setFps(rate)}
                        className={`text-xs py-2 rounded-xl border transition cursor-pointer ${
                          fps === rate
                            ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                            : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {rate}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {hasLocalOnly && (
          <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Cargando archivos...</span>
          </div>
        )}

        {(error || job?.status === "error") && (
          <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 px-3 py-2 rounded-xl">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error || "Error al generar."}</span>
          </div>
        )}

        <button
          onClick={handleStartRender}
          disabled={starting || hasLocalOnly || !hasContent}
          className="w-full viea-btn-primary py-3 rounded-xl text-sm font-bold transition cursor-pointer disabled:opacity-40 shadow-lg"
        >
          {starting ? "..." : "Generar"}
        </button>
      </div>
    </div>
  );
}
