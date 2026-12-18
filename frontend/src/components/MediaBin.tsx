import { useRef, useState } from "react";
import {
  Cloud,
  Cpu,
  FolderOpen,
  HardDrive,
  Loader2,
  Plus,
  RefreshCw,
  Video,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  buildProxyStreamUrl,
  fetchDriveFiles,
  fetchJobStatus,
  requestProxyGeneration,
} from "../services/api";
import { MediaAsset } from "../types/editor";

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

function readLocalVideoDuration(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      resolve({
        duration: Number.isFinite(v.duration) ? v.duration : 10,
        width: v.videoWidth || 0,
        height: v.videoHeight || 0,
      });
    };
    v.onerror = () => resolve({ duration: 10, width: 0, height: 0 });
    v.src = url;
  });
}

export function MediaBin({ onOpenSettings }: { onOpenSettings: () => void }) {
  const {
    assets,
    connection,
    setDriveAssets,
    addLocalAsset,
    updateAsset,
    addClipFromAsset,
  } = useEditorStore();
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proxyJobs, setProxyJobs] = useState<Record<string, { progress: number; message: string }>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSyncDrive = async () => {
    if (!connection.apiUrl) {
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
      [asset.id]: { progress: 5, message: "Iniciando GPU..." },
    }));

    try {
      const jobId = await requestProxyGeneration(connection, asset.id, asset.name);
      const poll = async () => {
        const st = await fetchJobStatus(connection, jobId);
        if (st.status === "done" && st.proxyId) {
          const meta = (st.meta || {}) as { duration?: number; width?: number; height?: number };
          updateAsset(asset.id, {
            hasProxy: true,
            proxyId: st.proxyId,
            previewUrl: buildProxyStreamUrl(connection, st.proxyId),
            duration: meta.duration ?? asset.duration,
            width: meta.width ?? asset.width,
            height: meta.height ?? asset.height,
          });
          setProxyJobs((prev) => {
            const copy = { ...prev };
            delete copy[asset.id];
            return copy;
          });
          return;
        }
        if (st.status === "error") {
          setError(st.message || "Error al generar proxy.");
          setProxyJobs((prev) => {
            const copy = { ...prev };
            delete copy[asset.id];
            return copy;
          });
          return;
        }
        setProxyJobs((prev) => ({
          ...prev,
          [asset.id]: { progress: st.progress, message: st.message },
        }));
        setTimeout(poll, 2000);
      };
      setTimeout(poll, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error creando proxy.");
      setProxyJobs((prev) => {
        const copy = { ...prev };
        delete copy[asset.id];
        return copy;
      });
    }
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    const meta = await readLocalVideoDuration(blobUrl);
    const asset: MediaAsset = {
      id: `local_${crypto.randomUUID().slice(0, 8)}`,
      name: file.name,
      origin: "local",
      mimeType: file.type || "video/mp4",
      size: file.size,
      hasProxy: true,
      previewUrl: blobUrl,
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
    };
    addLocalAsset(asset);
    e.target.value = "";
  };

  return (
    <aside className="w-72 border-r border-zinc-800 bg-zinc-950/80 flex flex-col shrink-0 min-h-0">
      <div className="p-3 border-b border-zinc-800 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Medios y Clips
          </h2>
          <button
            onClick={handleSyncDrive}
            disabled={loadingDrive}
            className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
            title="Sincronizar carpeta 01_Originales de Google Drive"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDrive ? "animate-spin" : ""}`} />
            <span>Drive</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={handleSyncDrive}
            disabled={loadingDrive}
            className="flex items-center justify-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 py-1.5 px-2 rounded-lg transition cursor-pointer"
          >
            <Cloud className="w-3.5 h-3.5 text-cyan-400" />
            <span>Leer Drive</span>
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 py-1.5 px-2 rounded-lg transition cursor-pointer"
            title="Carga un video de tu PC solo para probar la interfaz"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Prueba local</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleLocalFileChange}
            className="hidden"
          />
        </div>

        {error && (
          <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-md p-2">
            {error}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {assets.length === 0 ? (
          <div className="text-center py-10 px-3 text-zinc-500 space-y-2">
            <Video className="w-8 h-8 mx-auto opacity-40" />
            <p className="text-xs leading-relaxed">
              Sube tus videos a{" "}
              <span className="text-zinc-300 font-medium">
                MiEditorVideo/01_Originales
              </span>{" "}
              en Google Drive y pulsa <strong>Leer Drive</strong>.
            </p>
            <p className="text-[11px] text-zinc-500">
              O usa <strong>Prueba local</strong> para probar cortes ahora mismo.
            </p>
          </div>
        ) : (
          assets.map((asset) => {
            const job = proxyJobs[asset.id];
            return (
              <div
                key={asset.id}
                className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 space-y-2 hover:border-zinc-700 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className="text-xs font-medium text-zinc-100 truncate"
                      title={asset.name}
                    >
                      {asset.name}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        {asset.origin === "drive" ? (
                          <Cloud className="w-3 h-3 text-cyan-400" />
                        ) : (
                          <HardDrive className="w-3 h-3 text-amber-400" />
                        )}
                        {asset.origin === "drive" ? "Drive" : "Local"}
                      </span>
                      {asset.size > 0 && <span>{formatBytes(asset.size)}</span>}
                      {asset.hasProxy && <span>{formatDuration(asset.duration)}</span>}
                    </div>
                  </div>
                </div>

                {job ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-cyan-300">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        {job.message}
                      </span>
                      <span>{job.progress}%</span>
                    </div>
                    <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-cyan-500 transition-all"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  </div>
                ) : asset.hasProxy ? (
                  <button
                    onClick={() => addClipFromAsset(asset)}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 py-1.5 rounded-md transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir al timeline
                  </button>
                ) : (
                  <button
                    onClick={() => handleGenerateProxy(asset)}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 py-1.5 rounded-md transition cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    Generar Proxy 480p (GPU)
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
