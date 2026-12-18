/**
 * Persistencia local robusta con IndexedDB:
 * - Guarda los archivos binarios reales (videos, audios, imágenes) que arrastras desde tu PC
 *   para que NO se pierdan al recargar la página (F5) o cerrar el navegador.
 * - Guarda automáticamente el estado completo del timeline (cortes, pistas, textos, filtros, recorte).
 */

import {
  AspectRatio,
  AudioClip,
  ImageOverlay,
  MediaAsset,
  TextOverlay,
  TimelineClip,
  TimelineMarker,
  TrackControlState,
  VideoOverlayClip,
} from "../types/editor";

const DB_NAME = "mi_editor_video_db";
const DB_VERSION = 1;
const STORE_BLOBS = "media_blobs";
const STORE_STATE = "workspace_state";
const CURRENT_KEY = "current_workspace";

export interface SavedWorkspaceSnapshot {
  version: number;
  updatedAt: number;
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  currentTime: number;
  assets: MediaAsset[];
  clips: TimelineClip[];
  overlayVideos?: VideoOverlayClip[];
  audioClips: AudioClip[];
  imageOverlays: ImageOverlay[];
  overlays: TextOverlay[];
  markers: TimelineMarker[];
  tracks: Record<"T1" | "I1" | "V2" | "V1" | "A1" | "A2", TrackControlState>;
}

interface StoredBlobRecord {
  id: string;
  blob: Blob;
  name: string;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveMediaBlob(
  assetId: string,
  blob: Blob,
  name: string
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, "readwrite");
    const rec: StoredBlobRecord = {
      id: assetId,
      blob,
      name,
      savedAt: Date.now(),
    };
    tx.objectStore(STORE_BLOBS).put(rec);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getMediaBlob(assetId: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, "readonly");
    const req = tx.objectStore(STORE_BLOBS).get(assetId);
    req.onsuccess = () => {
      db.close();
      const rec = req.result as StoredBlobRecord | undefined;
      resolve(rec?.blob ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function getAllMediaBlobs(): Promise<Map<string, Blob>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, "readonly");
    const req = tx.objectStore(STORE_BLOBS).getAll();
    req.onsuccess = () => {
      db.close();
      const map = new Map<string, Blob>();
      const rows = (req.result || []) as StoredBlobRecord[];
      for (const r of rows) {
        if (r.id && r.blob) map.set(r.id, r.blob);
      }
      resolve(map);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function saveWorkspaceSnapshot(
  snapshot: SavedWorkspaceSnapshot
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STATE, "readwrite");
    tx.objectStore(STORE_STATE).put(snapshot, CURRENT_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadWorkspaceSnapshot(): Promise<SavedWorkspaceSnapshot | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STATE, "readonly");
    const req = tx.objectStore(STORE_STATE).get(CURRENT_KEY);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as SavedWorkspaceSnapshot | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function clearLocalWorkspace(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_STATE, STORE_BLOBS], "readwrite");
    tx.objectStore(STORE_STATE).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
