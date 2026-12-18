import { create } from "zustand";
import {
  AspectRatio,
  ConnectionSettings,
  MediaAsset,
  TextOverlay,
  TimelineClip,
  TimelineProjectPayload,
} from "../types/editor";
import { loadConnectionSettings, saveConnectionSettings } from "../services/api";

const CLIP_COLORS = [
  "bg-cyan-600/80 border-cyan-400/70",
  "bg-indigo-600/80 border-indigo-400/70",
  "bg-emerald-600/80 border-emerald-400/70",
  "bg-amber-600/80 border-amber-400/70",
  "bg-rose-600/80 border-rose-400/70",
];

interface HistorySnapshot {
  clips: TimelineClip[];
  overlays: TextOverlay[];
}

export function getClipDuration(clip: TimelineClip): number {
  return Math.max(0.1, (clip.sourceEnd - clip.sourceStart) / (clip.speed || 1));
}

export function getTotalTimelineDuration(clips: TimelineClip[]): number {
  return clips.reduce((sum, c) => sum + getClipDuration(c), 0);
}

export function getClipAtTimelineTime(
  clips: TimelineClip[],
  time: number
): { clip: TimelineClip; index: number; clipStartOnTimeline: number; sourceTime: number } | null {
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const dur = getClipDuration(clip);
    if (time >= cursor && time <= cursor + dur + 0.0001) {
      const offsetInClip = Math.max(0, Math.min(dur, time - cursor));
      const sourceTime = clip.sourceStart + offsetInClip * (clip.speed || 1);
      return { clip, index: i, clipStartOnTimeline: cursor, sourceTime };
    }
    cursor += dur;
  }
  return null;
}

interface EditorState {
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  assets: MediaAsset[];
  clips: TimelineClip[];
  overlays: TextOverlay[];
  selectedClipId: string | null;
  selectedOverlayId: string | null;
  currentTime: number;
  isPlaying: boolean;
  zoom: number; // píxeles por segundo
  connection: ConnectionSettings;
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  setProjectName: (name: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setZoom: (zoom: number) => void;
  setCurrentTime: (t: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setConnection: (settings: ConnectionSettings) => void;

  setDriveAssets: (driveAssets: MediaAsset[]) => void;
  addLocalAsset: (asset: MediaAsset) => void;
  updateAsset: (id: string, patch: Partial<MediaAsset>) => void;

  addClipFromAsset: (asset: MediaAsset) => void;
  selectClip: (id: string | null) => void;
  updateClip: (id: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  splitClipAtPlayhead: () => void;
  moveClip: (id: string, direction: -1 | 1) => void;
  duplicateClip: (id: string) => void;
  deleteClip: (id: string) => void;

  addTextOverlay: () => void;
  selectOverlay: (id: string | null) => void;
  updateOverlay: (id: string, patch: Partial<TextOverlay>, recordHistory?: boolean) => void;
  deleteOverlay: (id: string) => void;

  undo: () => void;
  redo: () => void;
  exportProjectPayload: () => TimelineProjectPayload;
}

function pushHistory(state: EditorState): Pick<EditorState, "past" | "future"> {
  const snap: HistorySnapshot = {
    clips: structuredClone(state.clips),
    overlays: structuredClone(state.overlays),
  };
  return {
    past: [...state.past.slice(-29), snap],
    future: [],
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectName: "Mi Video 01",
  aspectRatio: "16:9",
  fps: 30,
  assets: [],
  clips: [],
  overlays: [],
  selectedClipId: null,
  selectedOverlayId: null,
  currentTime: 0,
  isPlaying: false,
  zoom: 40,
  connection: loadConnectionSettings(),
  past: [],
  future: [],

  setProjectName: (projectName) => set({ projectName }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setZoom: (zoom) => set({ zoom: Math.max(12, Math.min(160, zoom)) }),
  setCurrentTime: (t) => {
    const total = getTotalTimelineDuration(get().clips);
    set({ currentTime: Math.max(0, Math.min(total, t)) });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => {
    const { isPlaying, clips, currentTime } = get();
    if (!clips.length) return;
    const total = getTotalTimelineDuration(clips);
    if (!isPlaying && currentTime >= total - 0.05) {
      set({ currentTime: 0, isPlaying: true });
    } else {
      set({ isPlaying: !isPlaying });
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

  addClipFromAsset: (asset) =>
    set((state) => {
      if (!asset.previewUrl) return state;
      const clip: TimelineClip = {
        id: `clip_${crypto.randomUUID().slice(0, 8)}`,
        sourceId: asset.id,
        name: asset.name,
        origin: asset.origin,
        previewUrl: asset.previewUrl,
        sourceDuration: Math.max(0.5, asset.duration || 10),
        sourceStart: 0,
        sourceEnd: Math.max(0.5, asset.duration || 10),
        volume: 1,
        muted: false,
        speed: 1,
        color: CLIP_COLORS[state.clips.length % CLIP_COLORS.length],
      };
      return {
        ...pushHistory(state),
        clips: [...state.clips, clip],
        selectedClipId: clip.id,
        selectedOverlayId: null,
      };
    }),

  selectClip: (id) => set({ selectedClipId: id, selectedOverlayId: null }),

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

  splitClipAtPlayhead: () =>
    set((state) => {
      const hit = getClipAtTimelineTime(state.clips, state.currentTime);
      if (!hit) return state;
      const { clip, index, sourceTime } = hit;
      // Evitar cortes demasiado cerca del borde (<0.15s)
      if (sourceTime - clip.sourceStart < 0.15 || clip.sourceEnd - sourceTime < 0.15) {
        return state;
      }
      const left: TimelineClip = {
        ...clip,
        sourceEnd: Number(sourceTime.toFixed(3)),
      };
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
        selectedOverlayId: null,
      };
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
      const total = getTotalTimelineDuration(next);
      return {
        ...pushHistory(state),
        clips: next,
        selectedClipId: state.selectedClipId === id ? null : state.selectedClipId,
        currentTime: Math.min(state.currentTime, total),
        isPlaying: next.length === 0 ? false : state.isPlaying,
      };
    }),

  addTextOverlay: () =>
    set((state) => {
      const total = Math.max(5, getTotalTimelineDuration(state.clips));
      const start = Number(Math.min(state.currentTime, Math.max(0, total - 1)).toFixed(2));
      const end = Number(Math.min(total, start + 3).toFixed(2));
      const overlay: TextOverlay = {
        id: `txt_${crypto.randomUUID().slice(0, 8)}`,
        text: "Tu título aquí",
        startTime: start,
        endTime: Math.max(start + 0.5, end),
        fontSize: 54,
        color: "#FFFFFF",
        position: "bottom",
      };
      return {
        ...pushHistory(state),
        overlays: [...state.overlays, overlay],
        selectedOverlayId: overlay.id,
        selectedClipId: null,
      };
    }),

  selectOverlay: (id) => set({ selectedOverlayId: id, selectedClipId: null }),

  updateOverlay: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      overlays: state.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    })),

  deleteOverlay: (id) =>
    set((state) => ({
      ...pushHistory(state),
      overlays: state.overlays.filter((o) => o.id !== id),
      selectedOverlayId: state.selectedOverlayId === id ? null : state.selectedOverlayId,
    })),

  undo: () =>
    set((state) => {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      const currentSnap: HistorySnapshot = {
        clips: structuredClone(state.clips),
        overlays: structuredClone(state.overlays),
      };
      return {
        clips: previous.clips,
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
        overlays: structuredClone(state.overlays),
      };
      return {
        clips: next.clips,
        overlays: next.overlays,
        past: [...state.past, currentSnap],
        future: state.future.slice(1),
      };
    }),

  exportProjectPayload: () => {
    const { projectName, aspectRatio, fps, clips, overlays } = get();
    const posToY: Record<TextOverlay["position"], string> = {
      top: "h*0.12",
      center: "(h-text_h)/2",
      bottom: "h*0.82",
    };
    return {
      version: 1,
      projectName,
      aspectRatio,
      fps,
      clips: clips.map((c) => ({
        id: c.id,
        sourceId: c.sourceId,
        name: c.name,
        sourceStart: Number(c.sourceStart.toFixed(3)),
        sourceEnd: Number(c.sourceEnd.toFixed(3)),
        volume: Number(c.volume.toFixed(2)),
        muted: c.muted,
        speed: Number(c.speed.toFixed(2)),
      })),
      overlays: overlays.map((o) => ({
        id: o.id,
        text: o.text,
        startTime: Number(o.startTime.toFixed(3)),
        endTime: Number(o.endTime.toFixed(3)),
        fontSize: o.fontSize,
        color: o.color,
        yExpr: posToY[o.position],
      })),
    };
  },
}));
