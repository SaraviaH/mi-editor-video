import { create } from "zustand";
import {
  AspectRatio,
  AudioClip,
  AudioTrackId,
  ConnectionSettings,
  ExportBitrateProfile,
  ExportQuality,
  FilterPresetId,
  ImageOverlay,
  MediaAsset,
  QualityPresetId,
  SidebarTab,
  TextOverlay,
  TimelineClip,
  TimelineMarker,
  TimelineProjectPayload,
  ToolMode,
  TrackControlState,
  VideoOverlayClip,
} from "../types/editor";
import {
  buildProxyStreamUrl,
  loadConnectionSettings,
  saveConnectionSettings,
} from "../services/api";
import { FILTER_PRESETS, generateFallbackWaveform } from "../utils/media";
import {
  clearLocalWorkspace,
  getAllMediaBlobs,
  getLocalProject,
  loadWorkspaceSnapshot,
  SavedWorkspaceSnapshot,
  saveLocalProject,
  saveMediaBlob,
  saveWorkspaceSnapshot,
} from "../storage/localDb";

const CLIP_COLORS = [
  "from-cyan-600/85 to-sky-700/85 border-cyan-400/70",
  "from-indigo-600/85 to-violet-700/85 border-indigo-400/70",
  "from-teal-600/85 to-emerald-700/85 border-teal-400/70",
  "from-blue-600/85 to-indigo-700/85 border-blue-400/70",
  "from-fuchsia-600/85 to-purple-700/85 border-fuchsia-400/70",
];

type TrackKey = "T1" | "I1" | "V2" | "V1" | "A1" | "A2";

interface HistorySnapshot {
  clips: TimelineClip[];
  overlayVideos: VideoOverlayClip[];
  audioClips: AudioClip[];
  imageOverlays: ImageOverlay[];
  overlays: TextOverlay[];
}

export function getClipDuration(clip: TimelineClip): number {
  return Math.max(0.1, (clip.sourceEnd - clip.sourceStart) / (clip.speed || 1));
}

export function getAudioClipDuration(clip: AudioClip): number {
  return Math.max(0.1, clip.sourceEnd - clip.sourceStart);
}

export function getVideoOverlayDuration(clip: VideoOverlayClip): number {
  return Math.max(0.1, clip.sourceEnd - clip.sourceStart);
}

export function getTotalTimelineDuration(
  clips: TimelineClip[],
  audioClips: AudioClip[] = [],
  overlays: TextOverlay[] = [],
  imageOverlays: ImageOverlay[] = [],
  overlayVideos: VideoOverlayClip[] = []
): number {
  const videoEnd = clips.reduce((sum, c) => sum + getClipDuration(c), 0);
  const pipEnd = overlayVideos.reduce(
    (max, v) => Math.max(max, v.timelineStart + getVideoOverlayDuration(v)),
    0
  );
  const audioEnd = audioClips.reduce(
    (max, a) => Math.max(max, a.timelineStart + getAudioClipDuration(a)),
    0
  );
  const overlayEnd = overlays.reduce((max, o) => Math.max(max, o.endTime), 0);
  const imageEnd = imageOverlays.reduce((max, i) => Math.max(max, i.endTime), 0);
  return Math.max(videoEnd, pipEnd, audioEnd, overlayEnd, imageEnd);
}

export function getClipAtTimelineTime(
  clips: TimelineClip[],
  time: number
): {
  clip: TimelineClip;
  index: number;
  clipStartOnTimeline: number;
  clipDuration: number;
  offsetInClip: number;
  sourceTime: number;
} | null {
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const dur = getClipDuration(clip);
    if (time >= cursor && time <= cursor + dur + 0.0001) {
      const offsetInClip = Math.max(0, Math.min(dur, time - cursor));
      const rawSource = clip.reverse
        ? clip.sourceEnd - offsetInClip * (clip.speed || 1)
        : clip.sourceStart + offsetInClip * (clip.speed || 1);
      const sourceTime = Math.max(clip.sourceStart, Math.min(clip.sourceEnd, rawSource));
      return {
        clip,
        index: i,
        clipStartOnTimeline: cursor,
        clipDuration: dur,
        offsetInClip,
        sourceTime,
      };
    }
    cursor += dur;
  }
  return null;
}

interface EditorState {
  currentProjectId: string;
  projectName: string;
  projectFolder: string;
  driveProjectId: string | null;
  aspectRatio: AspectRatio;
  fps: number;
  assets: MediaAsset[];
  clips: TimelineClip[];
  overlayVideos: VideoOverlayClip[];
  audioClips: AudioClip[];
  imageOverlays: ImageOverlay[];
  overlays: TextOverlay[];
  markers: TimelineMarker[];
  tracks: Record<TrackKey, TrackControlState>;
  selectedClipId: string | null;
  selectedVideoOverlayId: string | null;
  selectedAudioId: string | null;
  selectedImageId: string | null;
  selectedOverlayId: string | null;
  currentTime: number;
  isPlaying: boolean;
  playbackSpeed: number; // 1 | 2 para atajos J/K/L
  zoom: number;
  snapEnabled: boolean;
  activeTool: ToolMode;
  showSafeArea: boolean;
  masterVolume: number;
  autoDucking: boolean;
  activeSidebarTab: SidebarTab;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  bottomTab: "timeline" | "properties";
  expandedPreview: boolean;
  hydrated: boolean;
  saveStatus: "idle" | "saving" | "saved" | "cloud-saved" | "error";
  lastSavedAt: number | null;
  autoUploadToDrive: boolean;
  connection: ConnectionSettings;
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  setProjectName: (name: string) => void;
  setProjectFolder: (folder: string) => void;
  setDriveProjectId: (id: string | null) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setZoom: (zoom: number) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setActiveTool: (tool: ToolMode) => void;
  setShowSafeArea: (show: boolean) => void;
  setMasterVolume: (vol: number) => void;
  setAutoDucking: (enabled: boolean) => void;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  setAutoUploadToDrive: (enabled: boolean) => void;
  setSaveStatus: (
    status: "idle" | "saving" | "saved" | "cloud-saved" | "error",
    ts?: number
  ) => void;
  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;
  setBottomTab: (tab: "timeline" | "properties") => void;
  toggleExpandedPreview: () => void;
  toggleTrackControl: (track: TrackKey, field: keyof TrackControlState) => void;
  setCurrentTime: (t: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  togglePlay: () => void;
  setConnection: (settings: ConnectionSettings) => void;

  hydrateFromIndexedDb: () => Promise<void>;
  openLocalProjectById: (projectId: string) => Promise<boolean>;
  createNewProject: (opts: {
    name: string;
    folder?: string;
    aspectRatio: AspectRatio;
  }) => Promise<string>;
  persistNowToIndexedDb: () => Promise<void>;
  resetProject: () => Promise<void>;
  promoteLocalAssetToDrive: (
    localId: string,
    driveId: string,
    proxyId?: string | null
  ) => void;
  restoreFromProjectPayload: (
    payload: Partial<TimelineProjectPayload>,
    availableDriveAssets?: MediaAsset[]
  ) => void;

  setDriveAssets: (driveAssets: MediaAsset[]) => void;
  addLocalAsset: (asset: MediaAsset) => void;
  updateAsset: (id: string, patch: Partial<MediaAsset>) => void;

  addClipFromAsset: (asset: MediaAsset, insertIndex?: number) => void;
  addVideoOverlayFromAsset: (asset: MediaAsset, atTime?: number) => void;
  addAudioFromAsset: (asset: MediaAsset, track?: AudioTrackId, atTime?: number) => void;
  addImageOverlayFromAsset: (asset: MediaAsset, atTime?: number) => void;
  addFreezeFrame: (dataUrl: string, label?: string) => void;

  selectClip: (id: string | null) => void;
  selectVideoOverlay: (id: string | null) => void;
  selectAudio: (id: string | null) => void;
  selectImage: (id: string | null) => void;
  selectOverlay: (id: string | null) => void;

  updateClip: (id: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  applyFilterPreset: (clipId: string, preset: FilterPresetId) => void;
  applyQualityPreset: (clipId: string, preset: QualityPresetId) => void;
  extractAudioFromClip: (clipId: string) => void;
  applySpeechSegmentsToClip: (
    clipId: string,
    segments: Array<{ start: number; end: number }>
  ) => void;
  addSubtitlesBatch: (
    subtitles: Array<{ text: string; startTime: number; endTime: number }>
  ) => void;
  reorderClip: (fromIndex: number, toIndex: number) => void;
  moveClip: (id: string, direction: -1 | 1) => void;
  duplicateClip: (id: string) => void;
  deleteClip: (id: string) => void;

  updateVideoOverlay: (
    id: string,
    patch: Partial<VideoOverlayClip>,
    recordHistory?: boolean
  ) => void;
  deleteVideoOverlay: (id: string) => void;

  updateAudioClip: (id: string, patch: Partial<AudioClip>, recordHistory?: boolean) => void;
  duplicateAudioClip: (id: string) => void;
  deleteAudioClip: (id: string) => void;

  updateImageOverlay: (id: string, patch: Partial<ImageOverlay>, recordHistory?: boolean) => void;
  deleteImageOverlay: (id: string) => void;

  splitAtTime: (time?: number) => void;

  addTextOverlay: (atTime?: number, preset?: Partial<TextOverlay>) => void;
  updateOverlay: (id: string, patch: Partial<TextOverlay>, recordHistory?: boolean) => void;
  applyStyleToAllOverlays: (style: Partial<TextOverlay>) => void;
  deleteOverlay: (id: string) => void;
  importProjectMetadata: (payload: Partial<TimelineProjectPayload>) => void;

  addMarker: (time?: number, label?: string) => void;
  removeMarker: (id: string) => void;

  undo: () => void;
  redo: () => void;
  exportProjectPayload: (opts?: {
    exportFormat?: "mp4" | "mp3" | "gif";
    exportQuality?: ExportQuality;
    exportBitrate?: ExportBitrateProfile;
    fps?: number;
  }) => TimelineProjectPayload;
}

function pushHistory(state: EditorState): Pick<EditorState, "past" | "future"> {
  const snap: HistorySnapshot = {
    clips: structuredClone(state.clips),
    overlayVideos: structuredClone(state.overlayVideos),
    audioClips: structuredClone(state.audioClips),
    imageOverlays: structuredClone(state.imageOverlays),
    overlays: structuredClone(state.overlays),
  };
  return {
    past: [...state.past.slice(-29), snap],
    future: [],
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  currentProjectId: `proj_${crypto.randomUUID().slice(0, 8)}`,
  projectName: "Mi Proyecto VIEA",
  projectFolder: "General",
  driveProjectId: null,
  aspectRatio: "16:9",
  fps: 30,
  assets: [],
  clips: [],
  overlayVideos: [],
  audioClips: [],
  imageOverlays: [],
  overlays: [],
  markers: [],
  tracks: {
    T1: { muted: false, hidden: false, locked: false },
    I1: { muted: false, hidden: false, locked: false },
    V2: { muted: false, hidden: false, locked: false },
    V1: { muted: false, hidden: false, locked: false },
    A1: { muted: false, hidden: false, locked: false },
    A2: { muted: false, hidden: false, locked: false },
  },
  selectedClipId: null,
  selectedVideoOverlayId: null,
  selectedAudioId: null,
  selectedImageId: null,
  selectedOverlayId: null,
  currentTime: 0,
  isPlaying: false,
  playbackSpeed: 1,
  zoom: 42,
  snapEnabled: true,
  activeTool: "select",
  showSafeArea: false,
  masterVolume: 1,
  autoDucking: false,
  activeSidebarTab: "media",
  leftPanelOpen: true,
  rightPanelOpen: false,
  bottomTab: "timeline",
  expandedPreview: false,
  hydrated: false,
  saveStatus: "idle",
  lastSavedAt: null,
  autoUploadToDrive: true,
  connection: loadConnectionSettings(),
  past: [],
  future: [],

  setProjectName: (projectName) => set({ projectName }),
  setProjectFolder: (projectFolder) => set({ projectFolder }),
  setDriveProjectId: (driveProjectId) => set({ driveProjectId }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setZoom: (zoom) => set({ zoom: Math.max(12, Math.min(180, zoom)) }),
  setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setShowSafeArea: (showSafeArea) => set({ showSafeArea }),
  setMasterVolume: (masterVolume) =>
    set({ masterVolume: Math.max(0, Math.min(1, masterVolume)) }),
  setAutoDucking: (autoDucking) => set({ autoDucking }),

  setActiveSidebarTab: (tab) =>
    set((state) => ({
      activeSidebarTab: tab,
      leftPanelOpen:
        state.activeSidebarTab === tab ? !state.leftPanelOpen : true,
    })),

  setAutoUploadToDrive: (autoUploadToDrive) => set({ autoUploadToDrive }),
  setSaveStatus: (saveStatus, ts) =>
    set((state) => ({
      saveStatus,
      lastSavedAt: ts ?? (saveStatus === "saved" || saveStatus === "cloud-saved" ? Date.now() : state.lastSavedAt),
    })),

  toggleLeftPanel: () => set((state) => ({ leftPanelOpen: !state.leftPanelOpen })),
  toggleRightPanel: () =>
    set((state) => {
      const nextTab = state.bottomTab === "properties" ? "timeline" : "properties";
      return {
        bottomTab: nextTab,
        rightPanelOpen: nextTab === "properties",
        expandedPreview: false,
      };
    }),
  setBottomTab: (bottomTab) =>
    set({
      bottomTab,
      rightPanelOpen: bottomTab === "properties",
      expandedPreview: false,
    }),
  toggleExpandedPreview: () =>
    set((state) => ({
      expandedPreview: !state.expandedPreview,
      leftPanelOpen: !state.expandedPreview ? false : true,
    })),

  hydrateFromIndexedDb: async () => {
    try {
      const [snapshot, blobMap] = await Promise.all([
        loadWorkspaceSnapshot(),
        getAllMediaBlobs(),
      ]);
      if (!snapshot) {
        set({ hydrated: true });
        return;
      }

      const connection = get().connection;
      const liveUrlById = new Map<string, string>();
      const thumbById = new Map<string, string>();

      const restoredAssets: MediaAsset[] = [];
      for (const a of snapshot.assets || []) {
        if (a.origin === "local") {
          const blob = blobMap.get(a.id);
          if (blob) {
            const url = URL.createObjectURL(blob);
            liveUrlById.set(a.id, url);
            const thumb = a.kind === "image" ? url : a.thumbnailUrl;
            if (thumb) thumbById.set(a.id, thumb);
            restoredAssets.push({
              ...a,
              previewUrl: url,
              thumbnailUrl: thumb,
            });
          }
        } else {
          const proxyUrl =
            a.proxyId && connection.apiUrl
              ? buildProxyStreamUrl(connection, a.proxyId)
              : a.previewUrl;
          if (proxyUrl) liveUrlById.set(a.id, proxyUrl);
          if (a.thumbnailUrl) thumbById.set(a.id, a.thumbnailUrl);
          restoredAssets.push({
            ...a,
            previewUrl: proxyUrl,
          });
        }
      }

      const restoredClips = (snapshot.clips || [])
        .map((c): TimelineClip | null => {
          const url = liveUrlById.get(c.sourceId) || (c.origin === "drive" ? c.previewUrl : "");
          if (!url) return null;
          return {
            ...c,
            zoomEnd: c.zoomEnd ?? c.scale ?? 1,
            voiceEnhance: Boolean(c.voiceEnhance),
            qualityPreset: c.qualityPreset ?? "none",
            sharpness: c.sharpness ?? 0,
            denoise: c.denoise ?? 0,
            stabilize: Boolean(c.stabilize),
            previewUrl: url,
            thumbnailUrl: thumbById.get(c.sourceId) || c.thumbnailUrl,
          };
        })
        .filter((c): c is TimelineClip => c !== null);

      const restoredOverlayVideos = (snapshot.overlayVideos || [])
        .map((v): VideoOverlayClip | null => {
          const url = liveUrlById.get(v.sourceId) || (v.origin === "drive" ? v.previewUrl : "");
          if (!url) return null;
          return {
            ...v,
            previewUrl: url,
            thumbnailUrl: thumbById.get(v.sourceId) || v.thumbnailUrl,
          };
        })
        .filter((v): v is VideoOverlayClip => v !== null);

      const restoredAudio = (snapshot.audioClips || [])
        .map((a): AudioClip | null => {
          const url = liveUrlById.get(a.sourceId) || (a.origin === "drive" ? a.previewUrl : "");
          if (!url) return null;
          return { ...a, voiceEnhance: Boolean(a.voiceEnhance), previewUrl: url };
        })
        .filter((a): a is AudioClip => a !== null);

      const restoredImages = (snapshot.imageOverlays || [])
        .map((img): ImageOverlay | null => {
          const url =
            liveUrlById.get(img.sourceId) ||
            (img.previewUrl.startsWith("data:") ? img.previewUrl : "");
          if (!url) return null;
          return { ...img, previewUrl: url };
        })
        .filter((i): i is ImageOverlay => i !== null);

      set({
        currentProjectId: snapshot.projectId || `proj_${crypto.randomUUID().slice(0, 8)}`,
        projectName: snapshot.projectName || "Mi Proyecto VIEA",
        projectFolder: snapshot.projectFolder || "General",
        driveProjectId: snapshot.driveProjectId ?? null,
        aspectRatio: snapshot.aspectRatio || "16:9",
        fps: snapshot.fps || 30,
        currentTime: snapshot.currentTime || 0,
        autoDucking: Boolean(snapshot.autoDucking),
        assets: restoredAssets,
        clips: restoredClips,
        overlayVideos: restoredOverlayVideos,
        audioClips: restoredAudio,
        imageOverlays: restoredImages,
        overlays: (snapshot.overlays || []).map((o) => ({
          ...o,
          strokeWidth: o.strokeWidth ?? 0,
          strokeColor: o.strokeColor ?? "#000000",
        })),
        markers: snapshot.markers || [],
        tracks: { ...get().tracks, ...(snapshot.tracks || {}) },
        hydrated: true,
        saveStatus: "saved",
        lastSavedAt: snapshot.updatedAt || Date.now(),
      });
    } catch {
      set({ hydrated: true });
    }
  },

  openLocalProjectById: async (projectId) => {
    try {
      const rec = await getLocalProject(projectId);
      if (!rec) return false;
      const snapshot = rec.snapshot;
      const blobMap = await getAllMediaBlobs();
      const connection = get().connection;
      const liveUrlById = new Map<string, string>();
      const thumbById = new Map<string, string>();

      const restoredAssets: MediaAsset[] = [];
      for (const a of snapshot.assets || []) {
        if (a.origin === "local") {
          const blob = blobMap.get(a.id);
          if (blob) {
            const url = URL.createObjectURL(blob);
            liveUrlById.set(a.id, url);
            const thumb = a.kind === "image" ? url : a.thumbnailUrl;
            if (thumb) thumbById.set(a.id, thumb);
            restoredAssets.push({ ...a, previewUrl: url, thumbnailUrl: thumb });
          }
        } else {
          const proxyUrl =
            a.proxyId && connection.apiUrl
              ? buildProxyStreamUrl(connection, a.proxyId)
              : a.previewUrl;
          if (proxyUrl) liveUrlById.set(a.id, proxyUrl);
          if (a.thumbnailUrl) thumbById.set(a.id, a.thumbnailUrl);
          restoredAssets.push({ ...a, previewUrl: proxyUrl });
        }
      }

      const restoredClips = (snapshot.clips || [])
        .map((c): TimelineClip | null => {
          const url = liveUrlById.get(c.sourceId) || (c.origin === "drive" ? c.previewUrl : "");
          if (!url) return null;
          return {
            ...c,
            zoomEnd: c.zoomEnd ?? c.scale ?? 1,
            voiceEnhance: Boolean(c.voiceEnhance),
            qualityPreset: c.qualityPreset ?? "none",
            sharpness: c.sharpness ?? 0,
            denoise: c.denoise ?? 0,
            stabilize: Boolean(c.stabilize),
            previewUrl: url,
            thumbnailUrl: thumbById.get(c.sourceId) || c.thumbnailUrl,
          };
        })
        .filter((c): c is TimelineClip => c !== null);

      const restoredOverlayVideos = (snapshot.overlayVideos || [])
        .map((v): VideoOverlayClip | null => {
          const url = liveUrlById.get(v.sourceId) || (v.origin === "drive" ? v.previewUrl : "");
          if (!url) return null;
          return {
            ...v,
            previewUrl: url,
            thumbnailUrl: thumbById.get(v.sourceId) || v.thumbnailUrl,
          };
        })
        .filter((v): v is VideoOverlayClip => v !== null);

      const restoredAudio = (snapshot.audioClips || [])
        .map((a): AudioClip | null => {
          const url = liveUrlById.get(a.sourceId) || (a.origin === "drive" ? a.previewUrl : "");
          if (!url) return null;
          return { ...a, voiceEnhance: Boolean(a.voiceEnhance), previewUrl: url };
        })
        .filter((a): a is AudioClip => a !== null);

      const restoredImages = (snapshot.imageOverlays || [])
        .map((img): ImageOverlay | null => {
          const url =
            liveUrlById.get(img.sourceId) ||
            (img.previewUrl.startsWith("data:") ? img.previewUrl : "");
          if (!url) return null;
          return { ...img, previewUrl: url };
        })
        .filter((i): i is ImageOverlay => i !== null);

      set({
        currentProjectId: rec.id,
        projectName: rec.projectName,
        projectFolder: rec.folder || "General",
        driveProjectId: rec.driveFileId ?? null,
        aspectRatio: rec.aspectRatio || "16:9",
        fps: rec.fps || 30,
        currentTime: snapshot.currentTime || 0,
        autoDucking: Boolean(snapshot.autoDucking),
        assets: restoredAssets,
        clips: restoredClips,
        overlayVideos: restoredOverlayVideos,
        audioClips: restoredAudio,
        imageOverlays: restoredImages,
        overlays: (snapshot.overlays || []).map((o) => ({
          ...o,
          strokeWidth: o.strokeWidth ?? 0,
          strokeColor: o.strokeColor ?? "#000000",
        })),
        markers: snapshot.markers || [],
        tracks: { ...get().tracks, ...(snapshot.tracks || {}) },
        selectedClipId: restoredClips[0]?.id ?? null,
        selectedVideoOverlayId: null,
        selectedAudioId: null,
        selectedImageId: null,
        selectedOverlayId: null,
        isPlaying: false,
        past: [],
        future: [],
        hydrated: true,
        saveStatus: rec.cloudSynced ? "cloud-saved" : "saved",
        lastSavedAt: rec.updatedAt || Date.now(),
      });
      return true;
    } catch {
      return false;
    }
  },

  createNewProject: async ({ name, folder = "General", aspectRatio }) => {
    const newId = `proj_${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();
    const freshTracks = {
      T1: { muted: false, hidden: false, locked: false },
      I1: { muted: false, hidden: false, locked: false },
      V2: { muted: false, hidden: false, locked: false },
      V1: { muted: false, hidden: false, locked: false },
      A1: { muted: false, hidden: false, locked: false },
      A2: { muted: false, hidden: false, locked: false },
    };
    set({
      currentProjectId: newId,
      projectName: name.trim() || "Nuevo Proyecto",
      projectFolder: folder,
      driveProjectId: null,
      aspectRatio,
      fps: 30,
      autoDucking: false,
      assets: [],
      clips: [],
      overlayVideos: [],
      audioClips: [],
      imageOverlays: [],
      overlays: [],
      markers: [],
      tracks: freshTracks,
      selectedClipId: null,
      selectedVideoOverlayId: null,
      selectedAudioId: null,
      selectedImageId: null,
      selectedOverlayId: null,
      currentTime: 0,
      isPlaying: false,
      past: [],
      future: [],
      hydrated: true,
      saveStatus: "saved",
      lastSavedAt: now,
    });
    await get().persistNowToIndexedDb();
    return newId;
  },

  persistNowToIndexedDb: async () => {
    const s = get();
    if (!s.hydrated) return;
    set({ saveStatus: "saving" });
    try {
      const updatedAt = Date.now();
      const snapshot: SavedWorkspaceSnapshot = {
        version: 6,
        updatedAt,
        projectId: s.currentProjectId,
        projectName: s.projectName,
        projectFolder: s.projectFolder,
        driveProjectId: s.driveProjectId,
        aspectRatio: s.aspectRatio,
        fps: s.fps,
        currentTime: s.currentTime,
        autoDucking: s.autoDucking,
        assets: s.assets,
        clips: s.clips,
        overlayVideos: s.overlayVideos,
        audioClips: s.audioClips,
        imageOverlays: s.imageOverlays,
        overlays: s.overlays,
        markers: s.markers,
        tracks: s.tracks,
      };
      const duration = getTotalTimelineDuration(
        s.clips,
        s.audioClips,
        s.overlays,
        s.imageOverlays,
        s.overlayVideos
      );
      const thumb =
        s.clips.find((c) => c.thumbnailUrl)?.thumbnailUrl ||
        s.assets.find((a) => a.thumbnailUrl)?.thumbnailUrl;

      await Promise.all([
        saveWorkspaceSnapshot(snapshot),
        saveLocalProject({
          id: s.currentProjectId,
          projectName: s.projectName,
          folder: s.projectFolder || "General",
          aspectRatio: s.aspectRatio,
          fps: s.fps,
          thumbnail: thumb,
          duration: Number(duration.toFixed(2)),
          clipCount: s.clips.length + s.overlayVideos.length + s.audioClips.length,
          updatedAt,
          driveFileId: s.driveProjectId,
          cloudSynced: s.saveStatus === "cloud-saved" && Boolean(s.driveProjectId),
          snapshot,
        }),
      ]);
      set({ saveStatus: "saved", lastSavedAt: updatedAt });
    } catch {
      set({ saveStatus: "error" });
    }
  },

  resetProject: async () => {
    await clearLocalWorkspace().catch(() => {});
    set({
      currentProjectId: `proj_${crypto.randomUUID().slice(0, 8)}`,
      projectName: "Nuevo Proyecto",
      projectFolder: "General",
      driveProjectId: null,
      aspectRatio: "16:9",
      clips: [],
      overlayVideos: [],
      audioClips: [],
      imageOverlays: [],
      overlays: [],
      markers: [],
      selectedClipId: null,
      selectedVideoOverlayId: null,
      selectedAudioId: null,
      selectedImageId: null,
      selectedOverlayId: null,
      currentTime: 0,
      isPlaying: false,
      past: [],
      future: [],
      saveStatus: "idle",
      lastSavedAt: null,
    });
  },

  promoteLocalAssetToDrive: (localId, driveId, proxyId) =>
    set((state) => {
      const streamUrl =
        proxyId && state.connection.apiUrl
          ? buildProxyStreamUrl(state.connection, proxyId)
          : undefined;
      return {
        assets: state.assets.map((a) =>
          a.id === localId
            ? {
                ...a,
                id: driveId,
                origin: "drive",
                proxyId: proxyId ?? a.proxyId ?? null,
                hasProxy: Boolean(proxyId) || a.hasProxy,
                previewUrl: a.previewUrl || streamUrl,
              }
            : a
        ),
        clips: state.clips.map((c) =>
          c.sourceId === localId
            ? { ...c, sourceId: driveId, origin: "drive" }
            : c
        ),
        overlayVideos: state.overlayVideos.map((v) =>
          v.sourceId === localId
            ? { ...v, sourceId: driveId, origin: "drive" }
            : v
        ),
        audioClips: state.audioClips.map((a) =>
          a.sourceId === localId
            ? { ...a, sourceId: driveId, origin: "drive" }
            : a
        ),
        imageOverlays: state.imageOverlays.map((img) =>
          img.sourceId === localId
            ? { ...img, sourceId: driveId, origin: "drive" }
            : img
        ),
      };
    }),

  restoreFromProjectPayload: (payload, availableDriveAssets) =>
    set((state) => {
      const mergedAssets = availableDriveAssets
        ? [
            ...availableDriveAssets,
            ...state.assets.filter(
              (existing) => !availableDriveAssets.some((d) => d.id === existing.id)
            ),
          ]
        : state.assets;

      const assetById = new Map(mergedAssets.map((a) => [a.id, a]));

      const restoredClips: TimelineClip[] = (payload.clips || []).map((c, idx) => {
        const asset = assetById.get(c.sourceId);
        return {
          id: c.id || `clip_${crypto.randomUUID().slice(0, 8)}`,
          sourceId: c.sourceId,
          name: c.name || asset?.name || `Clip ${idx + 1}`,
          origin: asset?.origin ?? "drive",
          previewUrl: asset?.previewUrl || "",
          thumbnailUrl: asset?.thumbnailUrl,
          sourceDuration: Math.max(c.sourceEnd || 10, asset?.duration || 10),
          sourceStart: c.sourceStart ?? 0,
          sourceEnd: c.sourceEnd ?? asset?.duration ?? 10,
          volume: c.volume ?? 1,
          muted: Boolean(c.muted),
          voiceEnhance: Boolean(c.voiceEnhance),
          qualityPreset: c.qualityPreset ?? "none",
          sharpness: c.sharpness ?? 0,
          denoise: c.denoise ?? 0,
          stabilize: Boolean(c.stabilize),
          speed: c.speed ?? 1,
          reverse: Boolean(c.reverse),
          cropTop: c.cropTop ?? 0,
          cropBottom: c.cropBottom ?? 0,
          cropLeft: c.cropLeft ?? 0,
          cropRight: c.cropRight ?? 0,
          fitMode: c.fitMode ?? "contain",
          scale: c.scale ?? 1,
          zoomEnd: c.zoomEnd ?? c.scale ?? 1,
          posX: c.posX ?? 0,
          posY: c.posY ?? 0,
          rotation: c.rotation ?? 0,
          flipH: Boolean(c.flipH),
          flipV: Boolean(c.flipV),
          filterPreset: "normal",
          brightness: c.brightness ?? 0,
          contrast: c.contrast ?? 1,
          saturation: c.saturation ?? 1,
          hue: c.hue ?? 0,
          blur: c.blur ?? 0,
          sepia: c.sepia ?? 0,
          vignette: Boolean(c.vignette),
          opacity: c.opacity ?? 1,
          transitionIn: c.transitionIn ?? "none",
          transitionOut: c.transitionOut ?? "none",
          transitionDuration: c.transitionDuration ?? 0.5,
          color: CLIP_COLORS[idx % CLIP_COLORS.length],
        };
      });

      const restoredOverlayVideos: VideoOverlayClip[] = (
        payload.overlayVideos || []
      ).map((v) => {
        const asset = assetById.get(v.sourceId);
        return {
          id: v.id || `pip_${crypto.randomUUID().slice(0, 8)}`,
          sourceId: v.sourceId,
          name: v.name || asset?.name || "B-Roll",
          origin: asset?.origin ?? "drive",
          previewUrl: asset?.previewUrl || "",
          thumbnailUrl: asset?.thumbnailUrl,
          sourceDuration: Math.max(v.sourceEnd || 10, asset?.duration || 10),
          sourceStart: v.sourceStart ?? 0,
          sourceEnd: v.sourceEnd ?? asset?.duration ?? 10,
          timelineStart: v.timelineStart ?? 0,
          x: v.x ?? 80,
          y: v.y ?? 76,
          scale: v.scale ?? 34,
          opacity: v.opacity ?? 1,
          volume: v.volume ?? 0.5,
          muted: v.muted ?? true,
          chromaKey: Boolean(v.chromaKey),
          chromaColor: v.chromaColor ?? "#00ff00",
          chromaSimilarity: v.chromaSimilarity ?? 0.25,
        };
      });

      const restoredAudio: AudioClip[] = (payload.audioClips || []).map((a) => {
        const asset = assetById.get(a.sourceId);
        return {
          id: a.id || `aud_${crypto.randomUUID().slice(0, 8)}`,
          track: a.track || "A1",
          sourceId: a.sourceId,
          name: a.name || asset?.name || "Audio",
          origin: asset?.origin ?? "drive",
          previewUrl: asset?.previewUrl || "",
          waveform: asset?.waveform || generateFallbackWaveform(80),
          sourceDuration: Math.max(a.sourceEnd || 10, asset?.duration || 10),
          sourceStart: a.sourceStart ?? 0,
          sourceEnd: a.sourceEnd ?? asset?.duration ?? 10,
          timelineStart: a.timelineStart ?? 0,
          volume: a.volume ?? 0.85,
          muted: Boolean(a.muted),
          voiceEnhance: Boolean(a.voiceEnhance),
          fadeIn: a.fadeIn ?? 0,
          fadeOut: a.fadeOut ?? 0,
        };
      });

      const restoredImages: ImageOverlay[] = (payload.imageOverlays || []).map((img) => {
        const asset = assetById.get(img.sourceId);
        return {
          id: img.id || `img_${crypto.randomUUID().slice(0, 8)}`,
          sourceId: img.sourceId,
          name: img.name || asset?.name || "Imagen",
          origin: asset?.origin ?? "drive",
          previewUrl: asset?.previewUrl || "",
          startTime: img.startTime ?? 0,
          endTime: img.endTime ?? 4,
          x: img.x ?? 50,
          y: img.y ?? 50,
          scale: img.scale ?? 30,
          opacity: img.opacity ?? 1,
        };
      });

      const restoredOverlays: TextOverlay[] = (payload.overlays || []).map((o) => ({
        id: o.id || `txt_${crypto.randomUUID().slice(0, 8)}`,
        text: o.text || "Texto",
        startTime: o.startTime ?? 0,
        endTime: o.endTime ?? 3,
        fontSize: o.fontSize ?? 54,
        fontFamily: o.fontFamily ?? "sans",
        color: o.color ?? "#FFFFFF",
        strokeWidth: o.strokeWidth ?? 0,
        strokeColor: o.strokeColor ?? "#000000",
        bgOpacity: o.bgOpacity ?? 0.55,
        x: 50,
        y: 84,
        position: "bottom",
        animation: "fade",
      }));

      return {
        ...pushHistory(state),
        assets: mergedAssets,
        currentProjectId: payload.projectId || `proj_${crypto.randomUUID().slice(0, 8)}`,
        projectName: payload.projectName || state.projectName,
        projectFolder: payload.projectFolder || "General",
        aspectRatio: payload.aspectRatio || state.aspectRatio,
        fps: payload.fps || 30,
        autoDucking: Boolean(payload.autoDucking),
        clips: restoredClips,
        overlayVideos: restoredOverlayVideos,
        audioClips: restoredAudio,
        imageOverlays: restoredImages,
        overlays: restoredOverlays,
        selectedClipId: restoredClips[0]?.id ?? null,
        selectedVideoOverlayId: null,
        selectedAudioId: null,
        selectedImageId: null,
        selectedOverlayId: null,
        currentTime: 0,
        isPlaying: false,
      };
    }),

  toggleTrackControl: (track, field) =>
    set((state) => ({
      tracks: {
        ...state.tracks,
        [track]: {
          ...state.tracks[track],
          [field]: !state.tracks[track][field],
        },
      },
    })),

  setCurrentTime: (t) => {
    const { clips, audioClips, overlays, imageOverlays, overlayVideos } = get();
    const total = getTotalTimelineDuration(
      clips,
      audioClips,
      overlays,
      imageOverlays,
      overlayVideos
    );
    set({ currentTime: Math.max(0, Math.min(Math.max(total, 0), t)) });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),
  togglePlay: () => {
    const { isPlaying, clips, audioClips, overlays, imageOverlays, overlayVideos, currentTime } =
      get();
    const total = getTotalTimelineDuration(
      clips,
      audioClips,
      overlays,
      imageOverlays,
      overlayVideos
    );
    if (total <= 0) return;
    if (!isPlaying && currentTime >= total - 0.05) {
      set({ currentTime: 0, isPlaying: true, playbackSpeed: 1 });
    } else {
      set({ isPlaying: !isPlaying, playbackSpeed: 1 });
    }
  },
  setConnection: (settings) => {
    saveConnectionSettings(settings);
    set({ connection: loadConnectionSettings() });
  },

  setDriveAssets: (driveAssets) =>
    set((state) => {
      const localOnly = state.assets.filter((a) => a.origin === "local");
      return { assets: [...driveAssets, ...localOnly] };
    }),

  addLocalAsset: (asset) =>
    set((state) => ({ assets: [asset, ...state.assets] })),

  updateAsset: (id, patch) =>
    set((state) => ({
      assets: state.assets.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    })),

  addClipFromAsset: (asset, insertIndex) =>
    set((state) => {
      if (!asset.previewUrl) return state;
      if (asset.kind === "audio") {
        const dur = Math.max(0.5, asset.duration || 10);
        const audioClip: AudioClip = {
          id: `aud_${crypto.randomUUID().slice(0, 8)}`,
          track: "A1",
          sourceId: asset.id,
          name: asset.name,
          origin: asset.origin,
          previewUrl: asset.previewUrl,
          waveform: asset.waveform,
          sourceDuration: dur,
          sourceStart: 0,
          sourceEnd: dur,
          timelineStart: Number(state.currentTime.toFixed(2)),
          volume: 0.85,
          muted: false,
          voiceEnhance: false,
          fadeIn: 0,
          fadeOut: 0,
        };
        return {
          ...pushHistory(state),
          audioClips: [...state.audioClips, audioClip],
          selectedAudioId: audioClip.id,
          selectedClipId: null,
          selectedVideoOverlayId: null,
          selectedImageId: null,
          selectedOverlayId: null,
        };
      }
      if (asset.kind === "image") {
        const start = Number(state.currentTime.toFixed(2));
        const imgOv: ImageOverlay = {
          id: `img_${crypto.randomUUID().slice(0, 8)}`,
          sourceId: asset.id,
          name: asset.name,
          origin: asset.origin,
          previewUrl: asset.previewUrl,
          startTime: start,
          endTime: Number((start + 4).toFixed(2)),
          x: 85,
          y: 15,
          scale: 24,
          opacity: 1,
        };
        return {
          ...pushHistory(state),
          imageOverlays: [...state.imageOverlays, imgOv],
          selectedImageId: imgOv.id,
          selectedClipId: null,
          selectedAudioId: null,
          selectedOverlayId: null,
        };
      }

      const dur = Math.max(0.5, asset.duration || 10);
      const clip: TimelineClip = {
        id: `clip_${crypto.randomUUID().slice(0, 8)}`,
        sourceId: asset.id,
        name: asset.name,
        origin: asset.origin,
        previewUrl: asset.previewUrl,
        thumbnailUrl: asset.thumbnailUrl,
        sourceDuration: dur,
        sourceStart: 0,
        sourceEnd: dur,
        volume: 1,
        muted: false,
        voiceEnhance: false,
        qualityPreset: "none",
        sharpness: 0,
        denoise: 0,
        stabilize: false,
        speed: 1,
        reverse: false,
        cropTop: 0,
        cropBottom: 0,
        cropLeft: 0,
        cropRight: 0,
        fitMode: "contain",
        scale: 1,
        zoomEnd: 1,
        posX: 0,
        posY: 0,
        rotation: 0,
        flipH: false,
        flipV: false,
        filterPreset: "normal",
        brightness: 0,
        contrast: 1,
        saturation: 1,
        hue: 0,
        blur: 0,
        sepia: 0,
        vignette: false,
        opacity: 1,
        transitionIn: "none",
        transitionOut: "none",
        transitionDuration: 0.5,
        color: CLIP_COLORS[state.clips.length % CLIP_COLORS.length],
      };
      const nextClips = [...state.clips];
      if (typeof insertIndex === "number" && insertIndex >= 0 && insertIndex <= nextClips.length) {
        nextClips.splice(insertIndex, 0, clip);
      } else {
        nextClips.push(clip);
      }
      return {
        ...pushHistory(state),
        clips: nextClips,
        selectedClipId: clip.id,
        selectedVideoOverlayId: null,
        selectedAudioId: null,
        selectedImageId: null,
        selectedOverlayId: null,
      };
    }),

  addVideoOverlayFromAsset: (asset, atTime) =>
    set((state) => {
      if (!asset.previewUrl || asset.kind !== "video") return state;
      const dur = Math.max(0.5, asset.duration || 8);
      const timelineStart =
        typeof atTime === "number"
          ? Math.max(0, Number(atTime.toFixed(2)))
          : Number(state.currentTime.toFixed(2));
      const pip: VideoOverlayClip = {
        id: `pip_${crypto.randomUUID().slice(0, 8)}`,
        sourceId: asset.id,
        name: asset.name,
        origin: asset.origin,
        previewUrl: asset.previewUrl,
        thumbnailUrl: asset.thumbnailUrl,
        sourceDuration: dur,
        sourceStart: 0,
        sourceEnd: dur,
        timelineStart,
        x: 80,
        y: 76,
        scale: 34,
        opacity: 1,
        volume: 0.6,
        muted: true,
        chromaKey: false,
        chromaColor: "#00ff00",
        chromaSimilarity: 0.25,
      };
      return {
        ...pushHistory(state),
        overlayVideos: [...state.overlayVideos, pip],
        selectedVideoOverlayId: pip.id,
        selectedClipId: null,
        selectedAudioId: null,
        selectedImageId: null,
        selectedOverlayId: null,
      };
    }),

  addAudioFromAsset: (asset, track = "A1", atTime) =>
    set((state) => {
      if (!asset.previewUrl) return state;
      const dur = Math.max(0.5, asset.duration || 10);
      const timelineStart =
        typeof atTime === "number"
          ? Math.max(0, Number(atTime.toFixed(2)))
          : Number(state.currentTime.toFixed(2));
      const audioClip: AudioClip = {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        track,
        sourceId: asset.id,
        name: asset.name,
        origin: asset.origin,
        previewUrl: asset.previewUrl,
        waveform: asset.waveform || generateFallbackWaveform(80),
        sourceDuration: dur,
        sourceStart: 0,
        sourceEnd: dur,
        timelineStart,
        volume: 0.85,
        muted: false,
        voiceEnhance: false,
        fadeIn: 0,
        fadeOut: 0,
      };
      return {
        ...pushHistory(state),
        audioClips: [...state.audioClips, audioClip],
        selectedAudioId: audioClip.id,
        selectedClipId: null,
        selectedVideoOverlayId: null,
        selectedImageId: null,
        selectedOverlayId: null,
      };
    }),

  addImageOverlayFromAsset: (asset, atTime) =>
    set((state) => {
      if (!asset.previewUrl) return state;
      const start = Number(
        Math.max(0, typeof atTime === "number" ? atTime : state.currentTime).toFixed(2)
      );
      const imgOv: ImageOverlay = {
        id: `img_${crypto.randomUUID().slice(0, 8)}`,
        sourceId: asset.id,
        name: asset.name,
        origin: asset.origin,
        previewUrl: asset.previewUrl,
        startTime: start,
        endTime: Number((start + 4).toFixed(2)),
        x: 50,
        y: 50,
        scale: 35,
        opacity: 1,
      };
      return {
        ...pushHistory(state),
        imageOverlays: [...state.imageOverlays, imgOv],
        selectedImageId: imgOv.id,
        selectedClipId: null,
        selectedAudioId: null,
        selectedOverlayId: null,
      };
    }),

  addFreezeFrame: (dataUrl, label = "Cuadro congelado") =>
    set((state) => {
      const id = `freeze_${crypto.randomUUID().slice(0, 8)}`;
      // Persistir la captura PNG también en IndexedDB
      fetch(dataUrl)
        .then((r) => r.blob())
        .then((b) => saveMediaBlob(id, b, `${label}.png`))
        .catch(() => {});
      const asset: MediaAsset = {
        id,
        name: `${label}.png`,
        kind: "image",
        origin: "local",
        mimeType: "image/png",
        size: Math.round(dataUrl.length * 0.75),
        hasProxy: true,
        previewUrl: dataUrl,
        thumbnailUrl: dataUrl,
        duration: 2.5,
      };
      const start = Number(state.currentTime.toFixed(2));
      const imgOv: ImageOverlay = {
        id: `img_${crypto.randomUUID().slice(0, 8)}`,
        sourceId: id,
        name: `${label}.png`,
        origin: "local",
        previewUrl: dataUrl,
        startTime: start,
        endTime: Number((start + 2.5).toFixed(2)),
        x: 50,
        y: 50,
        scale: 100,
        opacity: 1,
      };
      return {
        ...pushHistory(state),
        assets: [asset, ...state.assets],
        imageOverlays: [...state.imageOverlays, imgOv],
        selectedImageId: imgOv.id,
        selectedClipId: null,
        selectedAudioId: null,
        selectedOverlayId: null,
      };
    }),

  selectClip: (id) =>
    set({
      selectedClipId: id,
      selectedVideoOverlayId: null,
      selectedAudioId: null,
      selectedImageId: null,
      selectedOverlayId: null,
    }),
  selectVideoOverlay: (id) =>
    set({
      selectedVideoOverlayId: id,
      selectedClipId: null,
      selectedAudioId: null,
      selectedImageId: null,
      selectedOverlayId: null,
    }),
  selectAudio: (id) =>
    set({
      selectedAudioId: id,
      selectedClipId: null,
      selectedVideoOverlayId: null,
      selectedImageId: null,
      selectedOverlayId: null,
    }),
  selectImage: (id) =>
    set({
      selectedImageId: id,
      selectedClipId: null,
      selectedVideoOverlayId: null,
      selectedAudioId: null,
      selectedOverlayId: null,
    }),
  selectOverlay: (id) =>
    set({
      selectedOverlayId: id,
      selectedClipId: null,
      selectedVideoOverlayId: null,
      selectedAudioId: null,
      selectedImageId: null,
    }),

  updateClip: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      clips: state.clips.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        next.sourceStart = Math.max(0, Math.min(next.sourceDuration - 0.1, next.sourceStart));
        next.sourceEnd = Math.max(
          next.sourceStart + 0.1,
          Math.min(next.sourceDuration, next.sourceEnd)
        );
        return next;
      }),
    })),

  applyFilterPreset: (clipId, preset) =>
    set((state) => {
      const p = FILTER_PRESETS[preset];
      return {
        ...pushHistory(state),
        clips: state.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                filterPreset: preset,
                brightness: p.brightness,
                contrast: p.contrast,
                saturation: p.saturation,
                hue: p.hue,
                sepia: p.sepia,
                vignette: p.vignette,
              }
            : c
        ),
      };
    }),

  applyQualityPreset: (clipId, preset) =>
    set((state) => {
      const map: Record<QualityPresetId, { sharpness: number; denoise: number }> = {
        none: { sharpness: 0, denoise: 0 },
        hd_sharp: { sharpness: 0.45, denoise: 0.1 },
        denoise_lowlight: { sharpness: 0.25, denoise: 0.65 },
        ultra_detail: { sharpness: 0.72, denoise: 0.25 },
        anime_crisp: { sharpness: 0.6, denoise: 0.45 },
      };
      const cfg = map[preset];
      return {
        ...pushHistory(state),
        clips: state.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                qualityPreset: preset,
                sharpness: cfg.sharpness,
                denoise: cfg.denoise,
              }
            : c
        ),
      };
    }),

  extractAudioFromClip: (clipId) =>
    set((state) => {
      let cursor = 0;
      let targetClip: TimelineClip | null = null;
      let clipTimelineStart = 0;
      for (const c of state.clips) {
        if (c.id === clipId) {
          targetClip = c;
          clipTimelineStart = cursor;
          break;
        }
        cursor += getClipDuration(c);
      }
      if (!targetClip) return state;

      // Elegir A2 si ya hay audio en A1 en ese rango, o A1 por defecto
      const a1Busy = state.audioClips.some(
        (a) =>
          a.track === "A1" &&
          a.timelineStart < clipTimelineStart + getClipDuration(targetClip!) &&
          a.timelineStart + getAudioClipDuration(a) > clipTimelineStart
      );
      const track: AudioTrackId = a1Busy ? "A2" : "A1";

      const asset = state.assets.find((a) => a.id === targetClip!.sourceId);
      const extracted: AudioClip = {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        track,
        sourceId: targetClip.sourceId,
        name: `🔊 Audio · ${targetClip.name}`,
        origin: targetClip.origin,
        previewUrl: targetClip.previewUrl,
        waveform: asset?.waveform || generateFallbackWaveform(84),
        sourceDuration: targetClip.sourceDuration,
        sourceStart: targetClip.sourceStart,
        sourceEnd: targetClip.sourceEnd,
        timelineStart: Number(clipTimelineStart.toFixed(3)),
        volume: targetClip.volume,
        muted: false,
        voiceEnhance: targetClip.voiceEnhance,
        fadeIn: 0,
        fadeOut: 0,
        extractedFromVideo: true,
      };

      return {
        ...pushHistory(state),
        clips: state.clips.map((c) => (c.id === clipId ? { ...c, muted: true } : c)),
        audioClips: [...state.audioClips, extracted],
        selectedAudioId: extracted.id,
        selectedClipId: null,
        selectedVideoOverlayId: null,
        selectedImageId: null,
        selectedOverlayId: null,
      };
    }),

  applySpeechSegmentsToClip: (clipId, segments) =>
    set((state) => {
      if (!segments.length) return state;
      const idx = state.clips.findIndex((c) => c.id === clipId);
      if (idx < 0) return state;
      const base = state.clips[idx];
      const replacement: TimelineClip[] = segments.map((seg, i) => ({
        ...base,
        id: i === 0 ? base.id : `clip_${crypto.randomUUID().slice(0, 8)}`,
        sourceStart: Math.max(0, seg.start),
        sourceEnd: Math.min(base.sourceDuration, seg.end),
      }));
      const nextClips = [...state.clips];
      nextClips.splice(idx, 1, ...replacement);
      return {
        ...pushHistory(state),
        clips: nextClips,
        selectedClipId: replacement[0].id,
      };
    }),

  addSubtitlesBatch: (subtitles) =>
    set((state) => {
      if (!subtitles.length) return state;
      const created: TextOverlay[] = subtitles.map((sub) => ({
        id: `txt_${crypto.randomUUID().slice(0, 8)}`,
        text: sub.text,
        startTime: Number(Math.max(0, sub.startTime).toFixed(2)),
        endTime: Number(Math.max(sub.startTime + 0.35, sub.endTime).toFixed(2)),
        fontSize: 48,
        fontFamily: "sans",
        color: "#FDE047",
        strokeWidth: 3,
        strokeColor: "#000000",
        bgOpacity: 0.35,
        x: 50,
        y: 84,
        position: "bottom",
        animation: "pop",
      }));
      return {
        ...pushHistory(state),
        overlays: [...state.overlays, ...created],
        selectedOverlayId: created[0].id,
      };
    }),

  updateVideoOverlay: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      overlayVideos: state.overlayVideos.map((v) => {
        if (v.id !== id) return v;
        const next = { ...v, ...patch };
        next.timelineStart = Math.max(0, Number(next.timelineStart.toFixed(3)));
        next.sourceStart = Math.max(0, Math.min(next.sourceDuration - 0.1, next.sourceStart));
        next.sourceEnd = Math.max(
          next.sourceStart + 0.1,
          Math.min(next.sourceDuration, next.sourceEnd)
        );
        return next;
      }),
    })),

  deleteVideoOverlay: (id) =>
    set((state) => ({
      ...pushHistory(state),
      overlayVideos: state.overlayVideos.filter((v) => v.id !== id),
      selectedVideoOverlayId:
        state.selectedVideoOverlayId === id ? null : state.selectedVideoOverlayId,
    })),

  reorderClip: (fromIndex, toIndex) =>
    set((state) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.clips.length ||
        toIndex >= state.clips.length
      ) {
        return state;
      }
      const next = [...state.clips];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...pushHistory(state), clips: next };
    }),

  moveClip: (id, direction) =>
    set((state) => {
      const idx = state.clips.findIndex((c) => c.id === id);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= state.clips.length) return state;
      const next = [...state.clips];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...pushHistory(state), clips: next };
    }),

  duplicateClip: (id) =>
    set((state) => {
      const idx = state.clips.findIndex((c) => c.id === id);
      if (idx < 0) return state;
      const copy: TimelineClip = {
        ...state.clips[idx],
        id: `clip_${crypto.randomUUID().slice(0, 8)}`,
      };
      const next = [...state.clips];
      next.splice(idx + 1, 0, copy);
      return { ...pushHistory(state), clips: next, selectedClipId: copy.id };
    }),

  deleteClip: (id) =>
    set((state) => {
      const next = state.clips.filter((c) => c.id !== id);
      const total = getTotalTimelineDuration(
        next,
        state.audioClips,
        state.overlays,
        state.imageOverlays
      );
      return {
        ...pushHistory(state),
        clips: next,
        selectedClipId: state.selectedClipId === id ? null : state.selectedClipId,
        currentTime: Math.min(state.currentTime, total),
        isPlaying: total <= 0 ? false : state.isPlaying,
      };
    }),

  updateAudioClip: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      audioClips: state.audioClips.map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...patch };
        next.timelineStart = Math.max(0, Number(next.timelineStart.toFixed(3)));
        next.sourceStart = Math.max(0, Math.min(next.sourceDuration - 0.1, next.sourceStart));
        next.sourceEnd = Math.max(
          next.sourceStart + 0.1,
          Math.min(next.sourceDuration, next.sourceEnd)
        );
        return next;
      }),
    })),

  duplicateAudioClip: (id) =>
    set((state) => {
      const target = state.audioClips.find((a) => a.id === id);
      if (!target) return state;
      const copy: AudioClip = {
        ...target,
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        timelineStart: Number(
          (target.timelineStart + getAudioClipDuration(target) + 0.2).toFixed(2)
        ),
      };
      return {
        ...pushHistory(state),
        audioClips: [...state.audioClips, copy],
        selectedAudioId: copy.id,
      };
    }),

  deleteAudioClip: (id) =>
    set((state) => ({
      ...pushHistory(state),
      audioClips: state.audioClips.filter((a) => a.id !== id),
      selectedAudioId: state.selectedAudioId === id ? null : state.selectedAudioId,
    })),

  updateImageOverlay: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      imageOverlays: state.imageOverlays.map((img) => {
        if (img.id !== id) return img;
        const next = { ...img, ...patch };
        next.startTime = Math.max(0, Number(next.startTime.toFixed(3)));
        next.endTime = Math.max(next.startTime + 0.2, Number(next.endTime.toFixed(3)));
        return next;
      }),
    })),

  deleteImageOverlay: (id) =>
    set((state) => ({
      ...pushHistory(state),
      imageOverlays: state.imageOverlays.filter((i) => i.id !== id),
      selectedImageId: state.selectedImageId === id ? null : state.selectedImageId,
    })),

  splitAtTime: (overrideTime) =>
    set((state) => {
      const targetTime = typeof overrideTime === "number" ? overrideTime : state.currentTime;

      if (state.selectedAudioId) {
        const aIdx = state.audioClips.findIndex((a) => a.id === state.selectedAudioId);
        if (aIdx >= 0) {
          const a = state.audioClips[aIdx];
          if (!state.tracks[a.track].locked) {
            const dur = getAudioClipDuration(a);
            const offset = targetTime - a.timelineStart;
            if (offset > 0.15 && dur - offset > 0.15) {
              const splitSrc = Number((a.sourceStart + offset).toFixed(3));
              const left: AudioClip = { ...a, sourceEnd: splitSrc };
              const right: AudioClip = {
                ...a,
                id: `aud_${crypto.randomUUID().slice(0, 8)}`,
                timelineStart: Number(targetTime.toFixed(3)),
                sourceStart: splitSrc,
              };
              const nextAudio = [...state.audioClips];
              nextAudio.splice(aIdx, 1, left, right);
              return {
                ...pushHistory(state),
                audioClips: nextAudio,
                selectedAudioId: right.id,
              };
            }
          }
        }
      }

      if (!state.tracks.V1.locked) {
        const hit = getClipAtTimelineTime(state.clips, targetTime);
        if (hit) {
          const { clip, index, sourceTime } = hit;
          if (sourceTime - clip.sourceStart >= 0.15 && clip.sourceEnd - sourceTime >= 0.15) {
            const left: TimelineClip = { ...clip, sourceEnd: Number(sourceTime.toFixed(3)) };
            const right: TimelineClip = {
              ...clip,
              id: `clip_${crypto.randomUUID().slice(0, 8)}`,
              sourceStart: Number(sourceTime.toFixed(3)),
            };
            const nextClips = [...state.clips];
            nextClips.splice(index, 1, left, right);
            return {
              ...pushHistory(state),
              clips: nextClips,
              selectedClipId: right.id,
              selectedAudioId: null,
              selectedImageId: null,
              selectedOverlayId: null,
            };
          }
        }
      }

      return state;
    }),

  addTextOverlay: (atTime, preset) =>
    set((state) => {
      const total = Math.max(
        5,
        getTotalTimelineDuration(
          state.clips,
          state.audioClips,
          state.overlays,
          state.imageOverlays
        )
      );
      const start = Number(
        Math.max(0, typeof atTime === "number" ? atTime : state.currentTime).toFixed(2)
      );
      const end = Number(Math.max(start + 0.8, Math.min(total + 3, start + 3)).toFixed(2));
      const pos = preset?.position ?? "bottom";
      const defaultY = pos === "top" ? 14 : pos === "center" ? 50 : 84;
      const overlay: TextOverlay = {
        id: `txt_${crypto.randomUUID().slice(0, 8)}`,
        text: preset?.text ?? "Tu título aquí",
        startTime: start,
        endTime: end,
        fontSize: preset?.fontSize ?? 54,
        fontFamily: preset?.fontFamily ?? "sans",
        color: preset?.color ?? "#FFFFFF",
        strokeWidth: preset?.strokeWidth ?? 0,
        strokeColor: preset?.strokeColor ?? "#000000",
        bgOpacity: preset?.bgOpacity ?? 0.55,
        x: preset?.x ?? 50,
        y: preset?.y ?? defaultY,
        position: pos,
        animation: preset?.animation ?? "fade",
      };
      return {
        ...pushHistory(state),
        overlays: [...state.overlays, overlay],
        selectedOverlayId: overlay.id,
        selectedClipId: null,
        selectedAudioId: null,
        selectedImageId: null,
      };
    }),

  updateOverlay: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      overlays: state.overlays.map((o) => {
        if (o.id !== id) return o;
        const next = { ...o, ...patch };
        if (patch.position && patch.y === undefined) {
          next.y = patch.position === "top" ? 14 : patch.position === "center" ? 50 : 84;
        }
        next.x = Math.max(5, Math.min(95, Number((next.x ?? 50).toFixed(1))));
        next.y = Math.max(5, Math.min(95, Number((next.y ?? 84).toFixed(1))));
        next.startTime = Math.max(0, Number(next.startTime.toFixed(3)));
        next.endTime = Math.max(next.startTime + 0.2, Number(next.endTime.toFixed(3)));
        return next;
      }),
    })),

  applyStyleToAllOverlays: (style) =>
    set((state) => {
      if (!state.overlays.length) return state;
      return {
        ...pushHistory(state),
        overlays: state.overlays.map((o) => ({
          ...o,
          ...(style.fontSize !== undefined ? { fontSize: style.fontSize } : {}),
          ...(style.fontFamily !== undefined ? { fontFamily: style.fontFamily } : {}),
          ...(style.color !== undefined ? { color: style.color } : {}),
          ...(style.strokeWidth !== undefined ? { strokeWidth: style.strokeWidth } : {}),
          ...(style.strokeColor !== undefined ? { strokeColor: style.strokeColor } : {}),
          ...(style.bgOpacity !== undefined ? { bgOpacity: style.bgOpacity } : {}),
          ...(style.y !== undefined ? { y: style.y } : {}),
          ...(style.position !== undefined ? { position: style.position } : {}),
          ...(style.animation !== undefined ? { animation: style.animation } : {}),
        })),
      };
    }),

  deleteOverlay: (id) =>
    set((state) => ({
      ...pushHistory(state),
      overlays: state.overlays.filter((o) => o.id !== id),
      selectedOverlayId: state.selectedOverlayId === id ? null : state.selectedOverlayId,
    })),

  importProjectMetadata: (payload) =>
    set((state) => ({
      ...pushHistory(state),
      projectName: payload.projectName || state.projectName,
      aspectRatio: payload.aspectRatio || state.aspectRatio,
      overlays: Array.isArray(payload.overlays)
        ? payload.overlays.map((o) => ({
            id: o.id || `txt_${crypto.randomUUID().slice(0, 8)}`,
            text: o.text || "Texto",
            startTime: o.startTime ?? 0,
            endTime: o.endTime ?? 3,
            fontSize: o.fontSize ?? 54,
            fontFamily: o.fontFamily ?? "sans",
            color: o.color ?? "#FFFFFF",
            strokeWidth: o.strokeWidth ?? 0,
            strokeColor: o.strokeColor ?? "#000000",
            bgOpacity: o.bgOpacity ?? 0.55,
            x: 50,
            y: 84,
            position: "bottom",
            animation: "fade",
          }))
        : state.overlays,
    })),

  addMarker: (atTime, label) =>
    set((state) => {
      const t = Number(
        Math.max(0, typeof atTime === "number" ? atTime : state.currentTime).toFixed(2)
      );
      const marker: TimelineMarker = {
        id: `mk_${crypto.randomUUID().slice(0, 6)}`,
        time: t,
        label: label || `M${state.markers.length + 1}`,
        color: "#22d3ee",
      };
      return { markers: [...state.markers, marker] };
    }),

  removeMarker: (id) =>
    set((state) => ({ markers: state.markers.filter((m) => m.id !== id) })),

  undo: () =>
    set((state) => {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      const currentSnap: HistorySnapshot = {
        clips: structuredClone(state.clips),
        overlayVideos: structuredClone(state.overlayVideos),
        audioClips: structuredClone(state.audioClips),
        imageOverlays: structuredClone(state.imageOverlays),
        overlays: structuredClone(state.overlays),
      };
      return {
        clips: previous.clips,
        overlayVideos: previous.overlayVideos,
        audioClips: previous.audioClips,
        imageOverlays: previous.imageOverlays,
        overlays: previous.overlays,
        past: state.past.slice(0, -1),
        future: [currentSnap, ...state.future.slice(0, 29)],
      };
    }),

  redo: () =>
    set((state) => {
      if (!state.future.length) return state;
      const next = state.future[0];
      const currentSnap: HistorySnapshot = {
        clips: structuredClone(state.clips),
        overlayVideos: structuredClone(state.overlayVideos),
        audioClips: structuredClone(state.audioClips),
        imageOverlays: structuredClone(state.imageOverlays),
        overlays: structuredClone(state.overlays),
      };
      return {
        clips: next.clips,
        overlayVideos: next.overlayVideos,
        audioClips: next.audioClips,
        imageOverlays: next.imageOverlays,
        overlays: next.overlays,
        past: [...state.past, currentSnap],
        future: state.future.slice(1),
      };
    }),

  exportProjectPayload: (opts) => {
    const {
      currentProjectId,
      projectName,
      projectFolder,
      aspectRatio,
      fps,
      clips,
      overlayVideos,
      audioClips,
      imageOverlays,
      overlays,
      tracks,
      autoDucking,
    } = get();
    return {
      version: 6,
      projectId: currentProjectId,
      projectName,
      projectFolder,
      aspectRatio,
      fps: opts?.fps ?? fps,
      exportFormat: opts?.exportFormat ?? "mp4",
      exportQuality: opts?.exportQuality ?? "1080p",
      exportBitrate: opts?.exportBitrate ?? "high",
      autoDucking,
      clips: clips.map((c) => ({
        id: c.id,
        sourceId: c.sourceId,
        name: c.name,
        sourceStart: Number(c.sourceStart.toFixed(3)),
        sourceEnd: Number(c.sourceEnd.toFixed(3)),
        volume: Number(c.volume.toFixed(2)),
        muted: c.muted || tracks.V1.muted,
        voiceEnhance: Boolean(c.voiceEnhance),
        qualityPreset: c.qualityPreset ?? "none",
        sharpness: Number((c.sharpness ?? 0).toFixed(2)),
        denoise: Number((c.denoise ?? 0).toFixed(2)),
        stabilize: Boolean(c.stabilize),
        speed: Number(c.speed.toFixed(2)),
        reverse: c.reverse,
        cropTop: c.cropTop,
        cropBottom: c.cropBottom,
        cropLeft: c.cropLeft,
        cropRight: c.cropRight,
        fitMode: c.fitMode,
        scale: Number(c.scale.toFixed(2)),
        zoomEnd: Number((c.zoomEnd ?? c.scale).toFixed(2)),
        posX: Number(c.posX.toFixed(1)),
        posY: Number(c.posY.toFixed(1)),
        rotation: c.rotation,
        flipH: c.flipH,
        flipV: c.flipV,
        brightness: Number(c.brightness.toFixed(3)),
        contrast: Number(c.contrast.toFixed(3)),
        saturation: Number(c.saturation.toFixed(3)),
        hue: c.hue,
        blur: c.blur,
        sepia: c.sepia,
        vignette: c.vignette,
        opacity: c.opacity,
        transitionIn: c.transitionIn,
        transitionOut: c.transitionOut,
        transitionDuration: c.transitionDuration,
      })),
      overlayVideos: tracks.V2.hidden
        ? []
        : overlayVideos.map((v) => ({
            id: v.id,
            sourceId: v.sourceId,
            name: v.name,
            timelineStart: Number(v.timelineStart.toFixed(3)),
            sourceStart: Number(v.sourceStart.toFixed(3)),
            sourceEnd: Number(v.sourceEnd.toFixed(3)),
            x: v.x,
            y: v.y,
            scale: v.scale,
            opacity: v.opacity,
            volume: Number(v.volume.toFixed(2)),
            muted: v.muted || tracks.V2.muted,
            chromaKey: Boolean(v.chromaKey),
            chromaColor: v.chromaColor,
            chromaSimilarity: v.chromaSimilarity,
          })),
      audioClips: audioClips.map((a) => ({
        id: a.id,
        track: a.track,
        sourceId: a.sourceId,
        name: a.name,
        timelineStart: Number(a.timelineStart.toFixed(3)),
        sourceStart: Number(a.sourceStart.toFixed(3)),
        sourceEnd: Number(a.sourceEnd.toFixed(3)),
        volume: Number(a.volume.toFixed(2)),
        muted: a.muted || tracks[a.track].muted,
        voiceEnhance: Boolean(a.voiceEnhance),
        fadeIn: Number(a.fadeIn.toFixed(2)),
        fadeOut: Number(a.fadeOut.toFixed(2)),
      })),
      imageOverlays: tracks.I1.hidden
        ? []
        : imageOverlays.map((img) => ({
            id: img.id,
            sourceId: img.sourceId,
            name: img.name,
            startTime: Number(img.startTime.toFixed(3)),
            endTime: Number(img.endTime.toFixed(3)),
            x: img.x,
            y: img.y,
            scale: img.scale,
            opacity: img.opacity,
          })),
      overlays: tracks.T1.hidden
        ? []
        : overlays.map((o) => ({
            id: o.id,
            text: o.text,
            startTime: Number(o.startTime.toFixed(3)),
            endTime: Number(o.endTime.toFixed(3)),
            fontSize: o.fontSize,
            fontFamily: o.fontFamily,
            color: o.color,
            strokeWidth: o.strokeWidth ?? 0,
            strokeColor: o.strokeColor ?? "#000000",
            bgOpacity: o.bgOpacity,
            xExpr: `(w-text_w)*${((o.x ?? 50) / 100).toFixed(3)}`,
            yExpr: `(h-text_h)*${((o.y ?? 84) / 100).toFixed(3)}`,
          })),
    };
  },
}));
