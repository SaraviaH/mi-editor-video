import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Play,
  RefreshCw,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { buildRenderStreamUrl, fetchRenderedFiles } from "../services/api";
import { RenderedFileItem } from "../types/editor";

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  const activeStreamUrl = activeItem
    ? buildRenderStreamUrl(connection, activeItem.id, { name: activeItem.name })
    : null;
  const activeDownloadUrl = activeItem
    ? buildRenderStreamUrl(connection, activeItem.id, {
        download: true,
        name: activeItem.name,
      })
    : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Cabecera minimalista */}
      <div className="h-14 border-b border-zinc-800/80 px-5 flex items-center justify-between gap-3 shrink-0 bg-[#0b0b0f]">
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
          <h1 className="text-base font-bold text-zinc-100">Videos</h1>
        </div>

        <button
          onClick={loadVideos}
          disabled={loading}
          className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition cursor-pointer disabled:opacity-50"
          title="Actualizar"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Cuerpo visual limpio */}
      <div className="flex-1 overflow-y-auto p-5">
        {loading && items.length === 0 ? (
          <div className="h-full min-h-[260px] flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
          </div>
        ) : items.length === 0 ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-2 text-zinc-500">
            <Film className="w-10 h-10 opacity-30" />
            <p className="text-sm font-medium text-zinc-400">Sin videos aún</p>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Reproductor principal del video seleccionado */}
            {activeItem && activeStreamUrl && activeDownloadUrl && (
              <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-zinc-800/90 bg-[#0d0d12] overflow-hidden shadow-2xl">
                <div className="bg-black flex items-center justify-center min-h-[260px] max-h-[60vh]">
                  {activeItem.mimeType.startsWith("audio/") ? (
                    <div className="w-full max-w-md p-8 flex flex-col items-center gap-4">
                      <Music className="w-12 h-12 text-emerald-400" />
                      <audio
                        key={activeItem.id}
                        controls
                        src={activeStreamUrl}
                        className="w-full"
                      />
                    </div>
                  ) : activeItem.mimeType === "image/gif" ? (
                    <img
                      key={activeItem.id}
                      src={activeStreamUrl}
                      alt={activeItem.name}
                      className="max-h-[58vh] object-contain"
                    />
                  ) : (
                    <video
                      key={activeItem.id}
                      controls
                      playsInline
                      preload="metadata"
                      src={activeStreamUrl}
                      className="w-full max-h-[58vh] bg-black"
                    />
                  )}
                </div>

                <div className="px-4 py-3.5 flex items-center justify-between gap-3 border-t border-zinc-800/80">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-zinc-100 truncate">
                      {cleanDisplayName(activeItem.name)}
                    </h2>
                    <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                      {[formatFileSize(activeItem.size), formatDateShort(activeItem.modifiedTime)]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>

                  <a
                    href={activeDownloadUrl}
                    download={activeItem.name}
                    className="viea-btn-primary inline-flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-xl transition shrink-0 shadow-md"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar</span>
                  </a>
                </div>
              </div>
            )}

            {/* Lista visual de videos generados */}
            <div className="lg:col-span-5 xl:col-span-4 space-y-2">
              {items.map((item) => {
                const selected = item.id === activeItem?.id;
                const isAudio = item.mimeType.startsWith("audio/");
                const isGif = item.mimeType === "image/gif";
                const dlUrl = buildRenderStreamUrl(connection, item.id, {
                  download: true,
                  name: item.name,
                });

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition cursor-pointer ${
                      selected
                        ? "bg-cyan-500/12 border-cyan-500/50"
                        : "bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          selected
                            ? "bg-cyan-500 text-zinc-950"
                            : "bg-zinc-950 border border-zinc-800 text-cyan-400"
                        }`}
                      >
                        {isAudio ? (
                          <Music className="w-4 h-4" />
                        ) : isGif ? (
                          <ImageIcon className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {cleanDisplayName(item.name)}
                        </p>
                        <p className="text-[10px] font-mono text-zinc-400">
                          {[formatFileSize(item.size), formatDateShort(item.modifiedTime)]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>

                    <a
                      href={dlUrl}
                      download={item.name}
                      onClick={(e) => e.stopPropagation()}
                      className="p-2 rounded-lg bg-zinc-950 hover:bg-emerald-500 border border-zinc-800 hover:border-emerald-400 text-zinc-300 hover:text-zinc-950 transition shrink-0"
                      title="Descargar"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
