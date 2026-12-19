import { useEffect, useRef, useState } from "react";
import {
  Cloud,
  CloudUpload,
  Cpu,
  Film,
  GripVertical,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Music,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  buildProxyStreamUrl,
  fetchDriveFiles,
  fetchJobStatus,
  requestProxyGeneration,
} from "../services/api";
import { MediaAsset } from "../types/editor";
import {
  getActiveUploadsSnapshot,
  importMediaFileWithPersistence,
  subscribeUploadState,
  syncLocalAssetToDrive,
} from "../utils/cloudSync";

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return "--:--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function MediaBin({
  onOpenSettings,
  onCollapse,
}: {
  onOpenSettings: () => void;
  onCollapse?: () => void;
}) {
  const {
    assets,
    connection,
    autoUploadToDrive,
    setAutoUploadToDrive,
    setDriveAssets,
    updateAsset,
    addClipFromAsset,
    addAudioFromAsset,
    addImageOverlayFromAsset,
  } = useEditorStore();

  const [filter, setFilter] = useState<"all" | "video" | "audio" | "image">("all");
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [dragOverBin, setDragOverBin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadStates, setUploadStates] = useState<Record<string, string>>(
    getActiveUploadsSnapshot
  );
  const [proxyJobs, setProxyJobs] = useState<
    Record<string, { progress: number; message: string }>
  >({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return subscribeUploadState((assetId, status) => {
      setUploadStates((prev) => {
        const next = { ...prev };
        if (status === null) delete next[assetId];
        else next[assetId] = status;
        return next;
      });
    });
  }, []);

  const pollProxyJob = (assetId: string, jobId: string, fallbackDuration = 10) => {
    const poll = async () => {
      try {
        const st = await fetchJobStatus(connection, jobId);
        if (st.status === "done" && st.proxyId) {
          const meta = (st.meta || {}) as {
            duration?: number;
            width?: number;
            height?: number;
          };
          updateAsset(assetId, {
            hasProxy: true,
            proxyId: st.proxyId,
            previewUrl: buildProxyStreamUrl(connection, st.proxyId),
            duration: meta.duration ?? fallbackDuration,
            width: meta.width,
            height: meta.height,
          });
          setProxyJobs((prev) => {
            const copy = { ...prev };
            delete copy[assetId];
            return copy;
          });
          return;
        }
        if (st.status === "error") {
          setError(st.message || "Error al generar proxy.");
          setProxyJobs((prev) => {
            const copy = { ...prev };
            delete copy[assetId];
            return copy;
          });
          return;
        }
        setProxyJobs((prev) => ({
          ...prev,
          [assetId]: { progress: st.progress, message: st.message },
        }));
        setTimeout(poll, 2000);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error consultando proxy.");
      }
    };
    setTimeout(poll, 1500);
  };

  const handleSyncDrive = async () => {
    if (!connection.apiUrl || !connection.appSecret) {
      onOpenSettings();
      return;
    }
    setLoadingDrive(true);
    setError(null);
    try {
      const files = await fetchDriveFiles(connection);
      setDriveAssets(files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo leer Google Drive.");
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleGenerateProxy = async (asset: MediaAsset) => {
    setError(null);
    setProxyJobs((prev) => ({
      ...prev,
      [asset.id]: { progress: 5, message: "Iniciando nube..." },
    }));
    try {
      const jobId = await requestProxyGeneration(connection, asset.id, asset.name);
      pollProxyJob(asset.id, jobId, asset.duration);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error creando proxy.");
      setProxyJobs((prev) => {
        const copy = { ...prev };
        delete copy[asset.id];
        return copy;
      });
    }
  };

  const handleManualUploadToDrive = async (asset: MediaAsset) => {
    if (!connection.apiUrl || !connection.appSecret) {
      onOpenSettings();
      return;
    }
    setError(null);
    try {
      await syncLocalAssetToDrive(asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error subiendo archivo a Drive.");
    }
  };

  const importFiles = async (fileList: FileList | File[]) => {
    setError(null);
    for (const file of Array.from(fileList)) {
      await importMediaFileWithPersistence(file, { addToTimeline: false });
    }
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverBin(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await importFiles(e.dataTransfer.files);
    }
  };

  const filteredAssets = assets.filter((a) =>
    filter === "all" ? true : a.kind === filter
  );
  const videoCount = assets.filter((a) => a.kind === "video").length;
  const audioCount = assets.filter((a) => a.kind === "audio").length;
  const imageCount = assets.filter((a) => a.kind === "image").length;
  const cloudReady = Boolean(connection.apiUrl && connection.appSecret);

  return (
    <aside
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOverBin(true);
        }
      }}
      onDragLeave={() => setDragOverBin(false)}
      onDrop={handleDropFiles}
      className={`w-60 border-r border-zinc-800/90 bg-[#0c0c0f] flex flex-col shrink-0 min-h-0 transition ${
        dragOverBin ? "ring-2 ring-inset ring-cyan-400 bg-cyan-950/20" : ""
      }`}
    >
      <div className="p-3 border-b border-zinc-800/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-zinc-300">
            Medios
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleSyncDrive}
              disabled={loadingDrive}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loadingDrive ? "animate-spin" : ""}`} />
              <span>Sync Drive</span>
            </button>
            {onCollapse && (
              <button
                onClick={onCollapse}
                className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
                title="Ocultar panel lateral"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 py-1.5 px-2 rounded-lg transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar</span>
          </button>
          <button
            onClick={handleSyncDrive}
            disabled={loadingDrive}
            className="flex items-center justify-center gap-1.5 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 py-1.5 px-2 rounded-lg transition cursor-pointer"
          >
            <Cloud className="w-3.5 h-3.5 text-indigo-400" />
            <span>Google Drive</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="video/*,audio/*,image/*"
            onChange={(e) => {
              if (e.target.files) importFiles(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />
        </div>

        {/* Toggle de auto-subida a Drive */}
        <label className="flex items-center justify-between gap-2 text-[11px] bg-zinc-900/70 border border-zinc-800/80 rounded-lg px-2.5 py-1.5 cursor-pointer">
          <span className="text-zinc-300 inline-flex items-center gap-1.5">
            <CloudUpload className="w-3.5 h-3.5 text-cyan-400" />
            Auto-subir a Drive
          </span>
          <input
            type="checkbox"
            checked={autoUploadToDrive}
            onChange={(e) => setAutoUploadToDrive(e.target.checked)}
            className="accent-cyan-500 cursor-pointer"
          />
        </label>

        {/* Pestañas de filtro */}
        <div className="grid grid-cols-4 bg-zinc-900/90 border border-zinc-800/80 rounded-lg p-0.5 text-[10px]">
          <button
            onClick={() => setFilter("all")}
            className={`py-1 rounded-md transition cursor-pointer ${
              filter === "all"
                ? "bg-zinc-800 text-zinc-100 font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Todo ({assets.length})
          </button>
          <button
            onClick={() => setFilter("video")}
            className={`py-1 rounded-md transition cursor-pointer ${
              filter === "video"
                ? "bg-zinc-800 text-cyan-300 font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Vid ({videoCount})
          </button>
          <button
            onClick={() => setFilter("audio")}
            className={`py-1 rounded-md transition cursor-pointer ${
              filter === "audio"
                ? "bg-zinc-800 text-emerald-300 font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Aud ({audioCount})
          </button>
          <button
            onClick={() => setFilter("image")}
            className={`py-1 rounded-md transition cursor-pointer ${
              filter === "image"
                ? "bg-zinc-800 text-fuchsia-300 font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Img ({imageCount})
          </button>
        </div>

        {error && (
          <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-md p-2">
            {error}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {filteredAssets.length === 0 ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-zinc-800 hover:border-cyan-500/50 rounded-xl p-6 text-center cursor-pointer transition space-y-2.5 mt-2 bg-zinc-900/30"
          >
            <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-800 mx-auto flex items-center justify-center">
              <Upload className="w-4 h-4 text-cyan-400" />
            </div>
            <p className="text-xs font-medium text-zinc-200">
              Arrastra videos, audios o logos aquí
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Se guardan solos en este navegador y (si conectaste Modal) se suben a tu
              Google Drive en segundo plano.
            </p>
          </div>
        ) : (
          filteredAssets.map((asset) => {
            const job = proxyJobs[asset.id];
            const uploadBadge = uploadStates[asset.id];
            const isAudio = asset.kind === "audio";
            const isImage = asset.kind === "image";
            const thumbSrc = asset.thumbnailUrl || (isImage ? asset.previewUrl : null);

            return (
              <div
                key={asset.id}
                draggable={asset.hasProxy}
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-editor-asset", asset.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                className={`group rounded-xl border border-zinc-800/90 bg-zinc-900/60 overflow-hidden hover:border-zinc-700 transition ${
                  asset.hasProxy ? "cursor-grab active:cursor-grabbing" : ""
                }`}
              >
                <div className="relative h-24 bg-zinc-950 flex items-center justify-center overflow-hidden">
                  {isAudio ? (
                    <div className="w-full h-full px-3 flex items-center gap-[2px] bg-gradient-to-br from-emerald-950/60 to-zinc-950">
                      {(asset.waveform || []).slice(0, 48).map((peak, i) => (
                        <div
                          key={i}
                          className="flex-1 bg-emerald-400/70 rounded-full"
                          style={{ height: `${Math.max(12, Math.round(peak * 78))}%` }}
                        />
                      ))}
                      <div className="absolute top-2 left-2 inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                        <Music className="w-2.5 h-2.5" />
                        AUDIO
                      </div>
                    </div>
                  ) : thumbSrc ? (
                    <>
                      <img
                        src={thumbSrc}
                        alt={asset.name}
                        className="w-full h-full object-cover"
                        draggable={false}
                      />
                      {isImage && (
                        <div className="absolute top-2 left-2 inline-flex items-center gap-1 text-[10px] font-semibold bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/40 px-1.5 py-0.5 rounded backdrop-blur-sm">
                          <ImageIcon className="w-2.5 h-2.5" />
                          IMG
                        </div>
                      )}
                    </>
                  ) : (
                    <Film className="w-7 h-7 text-zinc-700" />
                  )}

                  {!isImage && (
                    <div className="absolute bottom-1.5 right-1.5 bg-black/80 text-zinc-100 font-mono text-[10px] px-1.5 py-0.5 rounded">
                      {formatDuration(asset.duration)}
                    </div>
                  )}
                  <div className="absolute top-1.5 right-1.5 bg-black/75 text-zinc-300 text-[10px] px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                    {asset.origin === "drive" ? (
                      <Cloud className="w-2.5 h-2.5 text-cyan-400" />
                    ) : (
                      <HardDrive className="w-2.5 h-2.5 text-amber-400" />
                    )}
                    {formatBytes(asset.size)}
                  </div>

                  {asset.hasProxy && !job && (
                    <button
                      onClick={() => {
                        if (isAudio) addAudioFromAsset(asset, "A1");
                        else if (isImage) addImageOverlayFromAsset(asset);
                        else addClipFromAsset(asset);
                      }}
                      className="absolute bottom-1.5 left-1.5 w-6 h-6 rounded-md bg-cyan-500 hover:bg-cyan-400 text-zinc-950 flex items-center justify-center shadow-lg opacity-90 group-hover:opacity-100 transition cursor-pointer"
                      title="Añadir al timeline"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  )}
                </div>

                <div className="p-2 space-y-1.5">
                  <div className="flex items-center gap-1">
                    {asset.hasProxy && (
                      <GripVertical className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                    )}
                    <p
                      className="text-xs font-medium text-zinc-200 truncate"
                      title={asset.name}
                    >
                      {asset.name}
                    </p>
                  </div>

                  {uploadBadge ? (
                    <div className="flex items-center gap-1.5 text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 rounded px-2 py-1">
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      <span className="truncate">{uploadBadge}</span>
                    </div>
                  ) : job ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-cyan-300">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                          {job.message}
                        </span>
                        <span>{job.progress}%</span>
                      </div>
                      <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-cyan-500 transition-all"
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                    </div>
                  ) : !asset.hasProxy ? (
                    <button
                      onClick={() => handleGenerateProxy(asset)}
                      className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-medium bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 py-1 rounded-md transition cursor-pointer"
                    >
                      <Cpu className="w-3 h-3" />
                      Generar Proxy en nube
                    </button>
                  ) : asset.origin === "local" ? (
                    <button
                      onClick={() => handleManualUploadToDrive(asset)}
                      className="w-full inline-flex items-center justify-center gap-1.5 text-[10px] font-medium bg-zinc-800/80 hover:bg-cyan-500/20 text-zinc-300 hover:text-cyan-200 border border-zinc-700/80 hover:border-cyan-500/40 py-1 rounded-md transition cursor-pointer"
                      title={
                        cloudReady
                          ? "Subir este archivo a tu Google Drive para renderizar en la nube"
                          : "Configura tu clave de Modal para subir a Google Drive"
                      }
                    >
                      <CloudUpload className="w-3 h-3" />
                      Subir a Google Drive
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
