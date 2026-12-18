import {
  buildProxyStreamUrl,
  fetchJobStatus,
  uploadMediaToDrive,
} from "../services/api";
import { getMediaBlob } from "../storage/localDb";
import { useEditorStore } from "../store/useEditorStore";
import { AudioTrackId, MediaAsset } from "../types/editor";
import { createLocalAssetFromFile, detectMediaKind } from "./media";

type SyncListener = (assetId: string, state: string | null) => void;
const listeners = new Set<SyncListener>();
const activeUploads = new Map<string, string>();

function notify(assetId: string, state: string | null) {
  if (state === null) activeUploads.delete(assetId);
  else activeUploads.set(assetId, state);
  for (const fn of listeners) fn(assetId, state);
}

export function subscribeUploadState(fn: SyncListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getActiveUploadsSnapshot(): Record<string, string> {
  return Object.fromEntries(activeUploads.entries());
}

async function pollProxyAndAttach(driveId: string, jobId: string) {
  const poll = async () => {
    const { connection, updateAsset } = useEditorStore.getState();
    try {
      const st = await fetchJobStatus(connection, jobId);
      if (st.status === "done" && st.proxyId) {
        const meta = (st.meta || {}) as {
          duration?: number;
          width?: number;
          height?: number;
        };
        updateAsset(driveId, {
          hasProxy: true,
          proxyId: st.proxyId,
          previewUrl:
            useEditorStore
              .getState()
              .assets.find((a) => a.id === driveId)?.previewUrl ||
            buildProxyStreamUrl(connection, st.proxyId),
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
        });
        notify(driveId, null);
        return;
      }
      if (st.status === "error") {
        notify(driveId, null);
        return;
      }
      notify(driveId, `Proxy ${st.progress}%`);
      setTimeout(poll, 2500);
    } catch {
      notify(driveId, null);
    }
  };
  setTimeout(poll, 2000);
}

/**
 * Sube un archivo ya guardado localmente (por ID en IndexedDB) a Google Drive
 * y promueve automáticamente el asset y todos sus clips en el timeline a Drive.
 */
export async function syncLocalAssetToDrive(
  localAsset: MediaAsset,
  rawFile?: File
): Promise<void> {
  const state = useEditorStore.getState();
  if (!state.connection.apiUrl) return;

  let fileToUpload = rawFile;
  if (!fileToUpload) {
    const blob = await getMediaBlob(localAsset.id);
    if (!blob) {
      throw new Error("No se encontró el archivo local en el almacenamiento del navegador.");
    }
    fileToUpload = new File([blob], localAsset.name, {
      type: localAsset.mimeType || blob.type || "application/octet-stream",
    });
  }

  notify(localAsset.id, "Subiendo 0%...");
  try {
    const res = await uploadMediaToDrive(state.connection, fileToUpload, (pct) => {
      notify(localAsset.id, `Subiendo a Drive ${pct}%`);
    });
    const driveId = res.file.id;
    useEditorStore
      .getState()
      .promoteLocalAssetToDrive(localAsset.id, driveId, res.proxyId ?? null);
    notify(localAsset.id, null);

    if (res.proxyJobId) {
      notify(driveId, "Creando proxy...");
      pollProxyAndAttach(driveId, res.proxyJobId);
    }
  } catch (err) {
    notify(localAsset.id, null);
    throw err;
  }
}

/**
 * Importa cualquier archivo desde Windows Explorer:
 * 1) Lo guarda de inmediato en IndexedDB para editarlo sin esperar (0 lag).
 * 2) Opcionalmente lo agrega a la pista correspondiente.
 * 3) Si Modal está conectado y autoUploadToDrive está activo, lo sube a Google Drive en segundo plano.
 */
export async function importMediaFileWithPersistence(
  file: File,
  options?: {
    addToTimeline?: boolean;
    targetTrack?: "I1" | "V2" | "V1" | "A1" | "A2";
    dropTime?: number;
  }
): Promise<MediaAsset | null> {
  if (!detectMediaKind(file)) return null;
  const asset = await createLocalAssetFromFile(file);
  if (!asset) return null;

  const store = useEditorStore.getState();
  store.addLocalAsset(asset);

  if (options?.addToTimeline) {
    const target = options.targetTrack;
    if (asset.kind === "image" || target === "I1") {
      if (asset.kind === "image") {
        store.addImageOverlayFromAsset(asset, options.dropTime);
      }
    } else if (asset.kind === "video" && target === "V2") {
      store.addVideoOverlayFromAsset(asset, options.dropTime);
    } else if (asset.kind === "video" && (!target || target === "V1")) {
      store.addClipFromAsset(asset);
    } else {
      const audioTrack: AudioTrackId = target === "A2" ? "A2" : "A1";
      store.addAudioFromAsset(asset, audioTrack, options.dropTime);
    }
  }

  // Auto-subida a Google Drive en segundo plano si Modal está configurado con clave
  const fresh = useEditorStore.getState();
  if (fresh.autoUploadToDrive && fresh.connection.apiUrl && fresh.connection.appSecret) {
    syncLocalAssetToDrive(asset, file).catch(() => {
      // Si falla la subida en segundo plano, el archivo sigue intacto en IndexedDB
      // y el usuario puede reintentar con el botón "Subir a Drive"
    });
  }

  return asset;
}
