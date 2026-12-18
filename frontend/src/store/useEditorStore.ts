import { create } from "zustand";
import {
  AspectRatio,
  AudioClip,
  AudioTrackId,
  ConnectionSettings,
  MediaAsset,
  TextOverlay,
  TimelineClip,
  TimelineProjectPayload,
  ToolMode,
  TrackControlState,
} from "../types/editor";
import { loadConnectionSettings, saveConnectionSettings } from "../services/api";

const CLIP_COLORS = [
  "from-cyan-600/85 to-sky-700/85 border-cyan-400/70",
  "from-indigo-600/85 to-violet-700/85 border-indigo-400/70",
  "from-teal-600/85 to-emerald-700/85 border-teal-400/70",
  "from-blue-600/85 to-indigo-700/85 border-blue-400/70",
  "from-fuchsia-600/85 to-purple-700/85 border-fuchsia-400/70",
];

type TrackKey = "T1" | "V1" | "A1" | "A2";

interface HistorySnapshot {
  clips: TimelineClip[];
  audioClips: AudioClip[];
  overlays: TextOverlay[];
}

export function getClipDuration(clip: TimelineClip): number {
  return Math.max(0.1, (clip.sourceEnd - clip.sourceStart) / (clip.speed || 1));
}

export function getAudioClipDuration(clip: AudioClip): number {
  return Math.max(0.1, clip.sourceEnd - clip.sourceStart);
}

export function getTotalTimelineDuration(
  clips: TimelineClip[],
  audioClips: AudioClip[] = [],
  overlays: TextOverlay[] = []
): number {
  const videoEnd = clips.reduce((sum, c) => sum + getClipDuration(c), 0);
  const audioEnd = audioClips.reduce(
    (max, a) => Math.max(max, a.timelineStart + getAudioClipDuration(a)),
    0
  );
  const overlayEnd = overlays.reduce((max, o) => Math.max(max, o.endTime), 0);
  return Math.max(videoEnd, audioEnd, overlayEnd);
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
  audioClips: AudioClip[];
  overlays: TextOverlay[];
  tracks: Record<TrackKey, TrackControlState>;
  selectedClipId: string | null;
  selectedAudioId: string | null;
  selectedOverlayId: string | null;
  currentTime: number;
  isPlaying: boolean;
  zoom: number;
  snapEnabled: boolean;
  activeTool: ToolMode;
  showSafeArea: boolean;
  masterVolume: number;
  connection: ConnectionSettings;
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  setProjectName: (name: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setZoom: (zoom: number) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setActiveTool: (tool: ToolMode) => void;
  setShowSafeArea: (show: boolean) => void;
  setMasterVolume: (vol: number) => void;
  toggleTrackControl: (track: TrackKey, field: keyof TrackControlState) => void;
  setCurrentTime: (t: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setConnection: (settings: ConnectionSettings) => void;

  setDriveAssets: (driveAssets: MediaAsset[]) => void;
  addLocalAsset: (asset: MediaAsset) => void;
  updateAsset: (id: string, patch: Partial<MediaAsset>) => void;

  addClipFromAsset: (asset: MediaAsset, insertIndex?: number) => void;
  addAudioFromAsset: (asset: MediaAsset, track?: AudioTrackId, atTime?: number) => void;
  selectClip: (id: string | null) => void;
  selectAudio: (id: string | null) => void;
  selectOverlay: (id: string | null) => void;

  updateClip: (id: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  reorderClip: (fromIndex: number, toIndex: number) => void;
  moveClip: (id: string, direction: -1 | 1) => void;
  duplicateClip: (id: string) => void;
  deleteClip: (id: string) => void;

  updateAudioClip: (id: string, patch: Partial<AudioClip>, recordHistory?: boolean) => void;
  duplicateAudioClip: (id: string) => void;
  deleteAudioClip: (id: string) => void;

  splitAtTime: (time?: number) => void;

  addTextOverlay: (atTime?: number) => void;
  updateOverlay: (id: string, patch: Partial<TextOverlay>, recordHistory?: boolean) => void;
  deleteOverlay: (id: string) => void;

  undo: () => void;
  redo: () => void;
  exportProjectPayload: () => TimelineProjectPayload;
}

function pushHistory(state: EditorState): Pick<EditorState, "past" | "future"> {
  const snap: HistorySnapshot = {
    clips: structuredClone(state.clips),
    audioClips: structuredClone(state.audioClips),
    overlays: structuredClone(state.overlays),
  };
  return {
    past: [...state.past.slice(-29), snap],
    future: [],
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectName: "Mi Proyecto Pro",
  aspectRatio: "16:9",
  fps: 30,
  assets: [],
  clips: [],
  audioClips: [],
  overlays: [],
  tracks: {
    T1: { muted: false, hidden: false, locked: false },
    V1: { muted: false, hidden: false, locked: false },
    A1: { muted: false, hidden: false, locked: false },
    A2: { muted: false, hidden: false, locked: false },
  },
  selectedClipId: null,
  selectedAudioId: null,
  selectedOverlayId: null,
  currentTime: 0,
  isPlaying: false,
  zoom: 42,
  snapEnabled: true,
  activeTool: "select",
  showSafeArea: false,
  masterVolume: 1,
  connection: loadConnectionSettings(),
  past: [],
  future: [],

  setProjectName: (projectName) => set({ projectName }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setZoom: (zoom) => set({ zoom: Math.max(12, Math.min(180, zoom)) }),
  setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setShowSafeArea: (showSafeArea) => set({ showSafeArea }),
  setMasterVolume: (masterVolume) =>
    set({ masterVolume: Math.max(0, Math.min(1, masterVolume)) }),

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
    const { clips, audioClips, overlays } = get();
    const total = getTotalTimelineDuration(clips, audioClips, overlays);
    set({ currentTime: Math.max(0, Math.min(Math.max(total, 0), t)) });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => {
    const { isPlaying, clips, audioClips, overlays, currentTime } = get();
    const total = getTotalTimelineDuration(clips, audioClips, overlays);
    if (total <= 0) return;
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

  addClipFromAsset: (asset, insertIndex) =>
    set((state) => {
      if (!asset.previewUrl) return state;
      if (asset.kind === "audio") {
        // Si arrastran un audio a la función genérica, añadirlo a A1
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
          fadeIn: 0,
          fadeOut: 0,
        };
        return {
          ...pushHistory(state),
          audioClips: [...state.audioClips, audioClip],
          selectedAudioId: audioClip.id,
          selectedClipId: null,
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
        speed: 1,
        brightness: 0,
        contrast: 1,
        saturation: 1,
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
        selectedAudioId: null,
        selectedOverlayId: null,
      };
    }),

  addAudioFromAsset: (asset, track = "A1", atTime) =>
    set((state) => {
      if (!asset.previewUrl) return state;
      const dur = Math.max(0.5, asset.duration || 10);
      const timelineStart =
        typeof atTime === "number" ? Math.max(0, Number(atTime.toFixed(2))) : Number(state.currentTime.toFixed(2));
      const audioClip: AudioClip = {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        track,
        sourceId: asset.id,
        name: asset.name,
        origin: asset.origin,
        previewUrl: asset.previewUrl,
        waveform: asset.waveform,
        sourceDuration: dur,
        sourceStart: 0,
        sourceEnd: dur,
        timelineStart,
        volume: 0.85,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
      };
      return {
        ...pushHistory(state),
        audioClips: [...state.audioClips, audioClip],
        selectedAudioId: audioClip.id,
        selectedClipId: null,
        selectedOverlayId: null,
      };
    }),

  selectClip: (id) => set({ selectedClipId: id, selectedAudioId: null, selectedOverlayId: null }),
  selectAudio: (id) => set({ selectedAudioId: id, selectedClipId: null, selectedOverlayId: null }),
  selectOverlay: (id) => set({ selectedOverlayId: id, selectedClipId: null, selectedAudioId: null }),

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
      const total = getTotalTimelineDuration(next, state.audioClips, state.overlays);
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
        timelineStart: Number((target.timelineStart + getAudioClipDuration(target) + 0.2).toFixed(2)),
      };
      return {
        ...pushHistory(state),
        audioClips: [...state.audioClips, copy],
        selectedAudioId: copy.id,
      };
    }),

  deleteAudioClip: (id) =>
    set((state) => {
      const next = state.audioClips.filter((a) => a.id !== id);
      return {
        ...pushHistory(state),
        audioClips: next,
        selectedAudioId: state.selectedAudioId === id ? null : state.selectedAudioId,
      };
    }),

  splitAtTime: (overrideTime) =>
    set((state) => {
      const targetTime = typeof overrideTime === "number" ? overrideTime : state.currentTime;

      // Si hay un clip de audio seleccionado y el cabezal está encima, dividir ese audio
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

      // Dividir el clip de video bajo el cabezal (si V1 no está bloqueada)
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
              selectedOverlayId: null,
            };
          }
        }
      }

      return state;
    }),

  addTextOverlay: (atTime) =>
    set((state) => {
      const total = Math.max(
        5,
        getTotalTimelineDuration(state.clips, state.audioClips, state.overlays)
      );
      const start = Number(
        Math.max(0, typeof atTime === "number" ? atTime : state.currentTime).toFixed(2)
      );
      const end = Number(Math.max(start + 0.8, Math.min(total + 3, start + 3)).toFixed(2));
      const overlay: TextOverlay = {
        id: `txt_${crypto.randomUUID().slice(0, 8)}`,
        text: "Tu título aquí",
        startTime: start,
        endTime: end,
        fontSize: 54,
        color: "#FFFFFF",
        position: "bottom",
      };
      return {
        ...pushHistory(state),
        overlays: [...state.overlays, overlay],
        selectedOverlayId: overlay.id,
        selectedClipId: null,
        selectedAudioId: null,
      };
    }),

  updateOverlay: (id, patch, recordHistory = false) =>
    set((state) => ({
      ...(recordHistory ? pushHistory(state) : {}),
      overlays: state.overlays.map((o) => {
        if (o.id !== id) return o;
        const next = { ...o, ...patch };
        next.startTime = Math.max(0, Number(next.startTime.toFixed(3)));
        next.endTime = Math.max(next.startTime + 0.2, Number(next.endTime.toFixed(3)));
        return next;
      }),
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
        audioClips: structuredClone(state.audioClips),
        overlays: structuredClone(state.overlays),
      };
      return {
        clips: previous.clips,
        audioClips: previous.audioClips,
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
        audioClips: structuredClone(state.audioClips),
        overlays: structuredClone(state.overlays),
      };
      return {
        clips: next.clips,
        audioClips: next.audioClips,
        overlays: next.overlays,
        past: [...state.past, currentSnap],
        future: state.future.slice(1),
      };
    }),

  exportProjectPayload: () => {
    const { projectName, aspectRatio, fps, clips, audioClips, overlays, tracks } = get();
    const posToY: Record<TextOverlay["position"], string> = {
      top: "h*0.12",
      center: "(h-text_h)/2",
      bottom: "h*0.82",
    };
    return {
      version: 2,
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
        muted: c.muted || tracks.V1.muted,
        speed: Number(c.speed.toFixed(2)),
        brightness: Number(c.brightness.toFixed(3)),
        contrast: Number(c.contrast.toFixed(3)),
        saturation: Number(c.saturation.toFixed(3)),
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
        fadeIn: Number(a.fadeIn.toFixed(2)),
        fadeOut: Number(a.fadeOut.toFixed(2)),
      })),
      overlays: tracks.T1.hidden
        ? []
        : overlays.map((o) => ({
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
