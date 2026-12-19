import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Download,
  Film,
  HardDrive,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  RefreshCw,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  buildRenderStreamUrl,
  buildRenderThumbUrl,
  fetchRenderedFiles,
} from "../services/api";
import { RenderedFileItem } from "../types/editor";

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec?: number | null): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getResolutionBadge(item: RenderedFileItem): string {
  if (item.mimeType.startsWith("audio/")) return "MP3";
  if (item.mimeType === "image/gif") return "GIF";
  const maxDim = Math.max(item.width || 0, item.height || 0);
  if (maxDim >= 3800) return "4K";
  if (maxDim >= 2500) return "2K";
  if (maxDim >= 1900) return "1080p";
  if (maxDim >= 1200) return "720p";
  return "MP4";
}

function cleanDisplayName(name: string): string {
  return name
    .replace(/_\d{8}_\d{6}(?=\.[^.]+$)/, "")
    .replace(/\.[^.]+$/, "");
}

function formatDateShort(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString([], {
      day: "2-digit",
      month: "short",
    });
  } catch {
    return "";
  }
}

export function GeneratedVideosView({
  onBack,
  backLabel = "Volver",
}: {
  onBack?: () => void;
  backLabel?: string;
}) {
  const { connection } = useEditorStore();
  const [items, setItems] = useState<RenderedFileItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [liveDurations, setLiveDurations] = useState<Record<string, number>>({});
  const [playerState, setPlayerState] = useState<"loading" | "ready" | "buffering">("loading");
  const [isPlaying, setIsPlaying] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);

  const loadVideos = async () => {
    if (!connection.apiUrl) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchRenderedFiles(connection);
      setItems(list);
      setSelectedId((prev) =>
        prev && list.some((i) => i.id === prev) ? prev : list[0]?.id ?? null
      );
    } catch {
      // silencioso
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVideos();
  }, [connection.apiUrl, connection.appSecret]);

  const activeItem = items.find((i) => i.id === selectedId) || items[0] || null;

  // Reiniciar estado de carga coherente al cambiar de video seleccionado
  useEffect(() => {
    setPlayerState("loading");
    setIsPlaying(false);
  }, [activeItem?.id]);

  const activeStreamUrl = activeItem
    ? buildRenderStreamUrl(connection, activeItem.id, { name: activeItem.name })
    : null;
  const activeDownloadUrl = activeItem
    ? buildRenderStreamUrl(connection, activeItem.id, {
        download: true,
        name: activeItem.name,
      })
    : null;
  const activeThumbUrl =
    activeItem &&
    !activeItem.mimeType.startsWith("audio/") &&
    !failedThumbs[activeItem.id]
      ? buildRenderThumbUrl(connection, activeItem.id)
      : null;

  const activeDuration = activeItem
    ? liveDurations[activeItem.id] ?? activeItem.duration
    : null;

  const handleTogglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08080c] text-zinc-100 overflow-hidden">
      {/* Cabecera minimalista */}
      <div className="h-14 border-b border-zinc-800/80 px-5 flex items-center justify-between gap-3 shrink-0 bg-[#0b0b10]">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
              <span>{backLabel}</span>
            </button>
          )}
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-zinc-100">Videos</h1>
            {!loading && items.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-mono font-semibold text-cyan-300">
                {items.length}
              </span>
            )}
          </div>
        </div>

        <button
          onClick={loadVideos}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 transition cursor-pointer disabled:opacity-50"
          title="Actualizar"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${loading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Actualizar</span>
        </button>
      </div>

      {/* Contenido en 2 columnas */}
      <div className="flex-1 overflow-y-auto p-5">
        {loading && items.length === 0 ? (
          /* Skeleton inicial coherente con el tema oscuro/cian */
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-zinc-800/80 bg-[#0d0d13] overflow-hidden">
              <div className="aspect-video bg-gradient-to-br from-zinc-900 via-[#0d1520] to-zinc-950 animate-pulse relative overflow-hidden">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(34,211,238,0.12),transparent_60%)]" />
              </div>
              <div className="p-4 flex items-center justify-between gap-4 border-t border-zinc-800/70">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-48 rounded-lg bg-zinc-800/80 animate-pulse" />
                  <div className="h-3 w-32 rounded-lg bg-zinc-900 animate-pulse" />
                </div>
                <div className="h-9 w-28 rounded-xl bg-cyan-500/20 animate-pulse" />
              </div>
            </div>
            <div className="lg:col-span-5 xl:col-span-4 space-y-3">
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-2.5 flex gap-3"
                >
                  <div className="w-28 aspect-video rounded-xl bg-zinc-800/70 animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3.5 w-3/4 rounded bg-zinc-800/80 animate-pulse" />
                    <div className="h-2.5 w-1/2 rounded bg-zinc-900 animate-pulse" />
                    <div className="flex gap-1.5 pt-1">
                      <div className="h-6 w-14 rounded-lg bg-zinc-800/70 animate-pulse" />
                      <div className="h-6 w-20 rounded-lg bg-zinc-800/70 animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center gap-2.5 text-zinc-500">
            <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
              <Film className="w-7 h-7 text-cyan-400/50" />
            </div>
            <p className="text-sm font-medium text-zinc-300">Sin videos aún</p>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* COLUMNA IZQUIERDA: Reproductor principal con skeleton moderno */}
            {activeItem && activeStreamUrl && activeDownloadUrl && (
              <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-zinc-800/90 bg-[#0d0d13] overflow-hidden shadow-[0_14px_50px_rgba(0,0,0,0.65)]">
                <div className="relative bg-black flex items-center justify-center min-h-[300px] sm:min-h-[380px] max-h-[60vh] overflow-hidden">
                  {activeItem.mimeType.startsWith("audio/") ? (
                    <div className="w-full max-w-md p-8 flex flex-col items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
                        <Music className="w-8 h-8 text-emerald-400" />
                      </div>
                      <audio
                        key={activeItem.id}
                        controls
                        src={activeStreamUrl}
                        onCanPlay={() => setPlayerState("ready")}
                        className="w-full"
                      />
                    </div>
                  ) : activeItem.mimeType === "image/gif" ? (
                    <img
                      key={activeItem.id}
                      src={activeStreamUrl}
                      alt={activeItem.name}
                      onLoad={() => setPlayerState("ready")}
                      className="max-h-[58vh] object-contain"
                    />
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        key={activeItem.id}
                        controls
                        playsInline
                        preload="metadata"
                        poster={activeThumbUrl || undefined}
                        src={activeStreamUrl}
                        onLoadStart={() => setPlayerState("loading")}
                        onLoadedMetadata={(e) => {
                          const d = e.currentTarget.duration;
                          if (Number.isFinite(d) && d > 0) {
                            setLiveDurations((prev) => ({ ...prev, [activeItem.id]: d }));
                          }
                        }}
                        onLoadedData={() => setPlayerState("ready")}
                        onCanPlay={() => setPlayerState("ready")}
                        onWaiting={() => setPlayerState("buffering")}
                        onPlaying={() => {
                          setPlayerState("ready");
                          setIsPlaying(true);
                        }}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        className={`w-full max-h-[58vh] bg-black transition-opacity duration-300 ${
                          playerState === "loading" ? "opacity-0" : "opacity-100"
                        }`}
                      />

                      {/* Skeleton / estado de carga elegante (reemplaza al spinner gris plano) */}
                      {playerState !== "ready" && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center overflow-hidden pointer-events-none bg-[#090a10]">
                          {activeThumbUrl && (
                            <img
                              src={activeThumbUrl}
                              alt=""
                              className="absolute inset-0 w-full h-full object-cover scale-105 blur-xl opacity-35"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-tr from-zinc-950/90 via-cyan-950/20 to-zinc-950/90 animate-pulse" />

                          {/* Indicador luminoso minimalista cian */}
                          <div className="relative flex flex-col items-center gap-3">
                            <div className="relative w-14 h-14 flex items-center justify-center">
                              <div className="absolute inset-0 rounded-full border-2 border-cyan-500/20" />
                              <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-cyan-400 border-r-sky-400 animate-spin drop-shadow-[0_0_10px_rgba(34,211,238,0.75)]" />
                              <Play className="w-5 h-5 text-cyan-300 fill-current ml-0.5 opacity-80" />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="h-1.5 w-10 rounded-full bg-cyan-400/35 animate-pulse" />
                              <span className="h-1.5 w-5 rounded-full bg-sky-400/25 animate-pulse" />
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Pie limpio con metadatos y acciones claras */}
                <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 bg-[#0c0c12]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-zinc-100 truncate">
                        {cleanDisplayName(activeItem.name)}
                      </h2>
                      <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-300 shrink-0">
                        {getResolutionBadge(activeItem)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 font-mono">
                      {activeDuration ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-cyan-400/80" />
                          {formatDuration(activeDuration)}
                        </span>
                      ) : null}
                      {activeItem.size > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <HardDrive className="w-3 h-3 text-zinc-500" />
                          {formatFileSize(activeItem.size)}
                        </span>
                      )}
                      {activeItem.modifiedTime && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-zinc-500" />
                          {formatDateShort(activeItem.modifiedTime)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {activeItem.mimeType.startsWith("video/") && (
                      <button
                        onClick={handleTogglePlay}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 px-3.5 py-2.5 rounded-xl transition cursor-pointer"
                      >
                        {isPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5 fill-current text-cyan-400" />
                            <span>Pausar</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current text-cyan-400" />
                            <span>Reproducir</span>
                          </>
                        )}
                      </button>
                    )}

                    <a
                      href={activeDownloadUrl}
                      download={activeItem.name}
                      className="viea-btn-primary inline-flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-xl transition shadow-lg"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* COLUMNA DERECHA: Tarjetas visuales modernas con miniatura, duración, peso y fecha */}
            <div className="lg:col-span-5 xl:col-span-4 space-y-2.5">
              {items.map((item) => {
                const selected = item.id === activeItem?.id;
                const isAudio = item.mimeType.startsWith("audio/");
                const isGif = item.mimeType === "image/gif";
                const thumbUrl =
                  !isAudio && !failedThumbs[item.id]
                    ? buildRenderThumbUrl(connection, item.id)
                    : null;
                const dlUrl = buildRenderStreamUrl(connection, item.id, {
                  download: true,
                  name: item.name,
                });
                const dur = liveDurations[item.id] ?? item.duration;
                const resBadge = getResolutionBadge(item);

                return (
                  <article
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`group relative rounded-2xl border p-2.5 flex gap-3 transition-all duration-200 cursor-pointer overflow-hidden ${
                      selected
                        ? "bg-gradient-to-r from-cyan-500/14 via-sky-500/8 to-zinc-900/90 border-cyan-400/65 ring-1 ring-cyan-400/20 shadow-[0_0_24px_rgba(34,211,238,0.12)]"
                        : "bg-[#0e0e14] border-zinc-800/85 hover:border-cyan-500/40 hover:bg-[#12121a]"
                    }`}
                  >
                    {/* Indicador lateral activo */}
                    {selected && (
                      <span className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
                    )}

                    {/* Miniatura real con duración y formato */}
                    <div className="relative w-28 sm:w-32 aspect-video rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800/90 shrink-0 flex items-center justify-center">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt=""
                          loading="lazy"
                          onError={() =>
                            setFailedThumbs((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-zinc-950 flex items-center justify-center">
                          {isAudio ? (
                            <Music className="w-6 h-6 text-emerald-400/80" />
                          ) : isGif ? (
                            <ImageIcon className="w-6 h-6 text-fuchsia-400/80" />
                          ) : (
                            <Film className="w-6 h-6 text-cyan-400/60" />
                          )}
                        </div>
                      )}

                      {/* Overlay Play al pasar el mouse o al estar activo */}
                      <div
                        className={`absolute inset-0 flex items-center justify-center transition ${
                          selected
                            ? "bg-black/25"
                            : "bg-black/40 opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition ${
                            selected
                              ? "bg-cyan-400 text-zinc-950"
                              : "bg-black/75 text-white border border-white/25"
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      </div>

                      {/* Badge de resolución / formato */}
                      <span className="viea-keep-white absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-sm text-[9px] font-mono font-bold text-cyan-200">
                        {resBadge}
                      </span>

                      {/* Badge de duración */}
                      {dur ? (
                        <span className="viea-keep-white absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[9.5px] font-mono font-semibold text-white">
                          {formatDuration(dur)}
                        </span>
                      ) : null}
                    </div>

                    {/* Contenido y acciones */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                      <div>
                        <h3
                          className={`text-xs font-bold truncate transition ${
                            selected ? "text-white" : "text-zinc-200 group-hover:text-white"
                          }`}
                          title={cleanDisplayName(item.name)}
                        >
                          {cleanDisplayName(item.name)}
                        </h3>
                        <p className="text-[10.5px] font-mono text-zinc-400 mt-1">
                          {[formatFileSize(item.size), formatDateShort(item.modifiedTime)]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 pt-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(item.id);
                          }}
                          className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                            selected
                              ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                              : "bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300"
                          }`}
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>{selected ? "Viendo" : "Ver"}</span>
                        </button>

                        <a
                          href={dlUrl}
                          download={item.name}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/35 hover:border-emerald-400 text-emerald-300 hover:text-zinc-950 transition"
                        >
                          <Download className="w-2.5 h-2.5" />
                          <span>Descargar</span>
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
