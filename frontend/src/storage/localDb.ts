/**
 * Persistencia local robusta con IndexedDB (VIEA Studio v2):
 * - Guarda archivos binarios reales (videos, audios, imágenes) para editar sin lag ni pérdidas.
 * - Guarda MÚLTIPLES proyectos de edición independientes con nombre, carpeta, miniatura y estado Drive.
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
const DB_VERSION = 2;
const STORE_BLOBS = "media_blobs";
const STORE_STATE = "workspace_state";
const STORE_PROJECTS = "projects";
const CURRENT_KEY = "current_workspace";

export interface SavedWorkspaceSnapshot {
  version: number;
  updatedAt: number;
  projectId?: string;
  projectName: string;
  projectFolder?: string;
  driveProjectId?: string | null;
  aspectRatio: AspectRatio;
  fps: number;
  currentTime: number;
  autoDucking?: boolean;
  assets: MediaAsset[];
  clips: TimelineClip[];
  overlayVideos?: VideoOverlayClip[];
  audioClips: AudioClip[];
  imageOverlays: ImageOverlay[];
  overlays: TextOverlay[];
  markers: TimelineMarker[];
  tracks: Record<"T1" | "I1" | "V2" | "V1" | "A1" | "A2", TrackControlState>;
}

export interface SavedProjectRecord {
  id: string;
  projectName: string;
  folder: string;
  aspectRatio: AspectRatio;
  fps: number;
  thumbnail?: string;
  duration: number;
  clipCount: number;
  updatedAt: number;
  driveFileId?: string | null;
  cloudSynced?: boolean;
  snapshot: SavedWorkspaceSnapshot;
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
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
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

export async function saveLocalProject(record: SavedProjectRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    tx.objectStore(STORE_PROJECTS).put(record);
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

export async function getLocalProject(id: string): Promise<SavedProjectRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as SavedProjectRecord | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function listLocalProjects(): Promise<SavedProjectRecord[]> {
  const db = await openDb();
  const rows: SavedProjectRecord[] = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      db.close();
      resolve((req.result || []) as SavedProjectRecord[]);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });

  // Migración automática si el usuario tenía una edición previa en workspace_state
  if (rows.length === 0) {
    const legacy = await loadWorkspaceSnapshot();
    if (
      legacy &&
      (legacy.clips?.length ||
        legacy.audioClips?.length ||
        legacy.overlays?.length ||
        legacy.assets?.length)
    ) {
      const migratedId = legacy.projectId || `proj_${crypto.randomUUID().slice(0, 8)}`;
      const migrated: SavedProjectRecord = {
        id: migratedId,
        projectName: legacy.projectName || "Mi Edición Guardada",
        folder: legacy.projectFolder || "General",
        aspectRatio: legacy.aspectRatio || "16:9",
        fps: legacy.fps || 30,
        thumbnail: legacy.clips?.[0]?.thumbnailUrl,
        duration: (legacy.clips || []).reduce(
          (sum, c) => sum + Math.max(0.1, (c.sourceEnd - c.sourceStart) / (c.speed || 1)),
          0
        ),
        clipCount: (legacy.clips?.length || 0) + (legacy.audioClips?.length || 0),
        updatedAt: legacy.updatedAt || Date.now(),
        driveFileId: legacy.driveProjectId ?? null,
        cloudSynced: Boolean(legacy.driveProjectId),
        snapshot: { ...legacy, projectId: migratedId },
      };
      await saveLocalProject(migrated);
      return [migrated];
    }
  }

  return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function updateLocalProjectMeta(
  id: string,
  patch: Partial<
    Pick<SavedProjectRecord, "projectName" | "folder" | "driveFileId" | "cloudSynced">
  >
): Promise<void> {
  const existing = await getLocalProject(id);
  if (!existing) return;
  const updated: SavedProjectRecord = {
    ...existing,
    ...patch,
    updatedAt: Date.now(),
    snapshot: {
      ...existing.snapshot,
      projectName: patch.projectName ?? existing.snapshot.projectName,
      projectFolder: patch.folder ?? existing.snapshot.projectFolder,
      driveProjectId:
        patch.driveFileId !== undefined
          ? patch.driveFileId
          : existing.snapshot.driveProjectId,
    },
  };
  await saveLocalProject(updated);
}

export async function deleteLocalProject(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    tx.objectStore(STORE_PROJECTS).delete(id);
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

export async function clearLocalWorkspace(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_STATE], "readwrite");
    tx.objectStore(STORE_STATE).clear();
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
