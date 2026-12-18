export type AspectRatio = "16:9" | "9:16" | "1:1";
export type MediaKind = "video" | "audio";
export type AudioTrackId = "A1" | "A2";
export type ToolMode = "select" | "razor";

export interface MediaAsset {
  id: string; // Google Drive fileId o id local
  name: string;
  kind: MediaKind;
  origin: "drive" | "local";
  mimeType: string;
  size: number;
  hasProxy: boolean;
  proxyId?: string | null;
  previewUrl?: string;
  thumbnailUrl?: string; // Miniatura extraída del video
  waveform?: number[]; // Picos normalizados 0..1 para forma de onda
  duration: number;
  width?: number;
  height?: number;
}

export interface TimelineClip {
  id: string;
  sourceId: string;
  name: string;
  origin: "drive" | "local";
  previewUrl: string;
  thumbnailUrl?: string;
  sourceDuration: number;
  sourceStart: number;
  sourceEnd: number;
  volume: number; // 0.0 .. 2.0
  muted: boolean;
  speed: number; // 0.25 .. 4.0
  brightness: number; // -0.5 .. 0.5 (default 0)
  contrast: number; // 0.5 .. 2.0 (default 1)
  saturation: number; // 0.0 .. 2.5 (default 1)
  color: string;
}

export interface AudioClip {
  id: string;
  track: AudioTrackId;
  sourceId: string;
  name: string;
  origin: "drive" | "local";
  previewUrl: string;
  waveform?: number[];
  sourceDuration: number;
  sourceStart: number;
  sourceEnd: number;
  timelineStart: number; // posición libre en segundos sobre la línea de tiempo
  volume: number; // 0.0 .. 2.0
  muted: boolean;
  fadeIn: number; // segundos
  fadeOut: number; // segundos
}

export interface TextOverlay {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  fontSize: number;
  color: string;
  position: "top" | "center" | "bottom";
}

export interface TrackControlState {
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface TimelineProjectPayload {
  version: number;
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  clips: Array<{
    id: string;
    sourceId: string;
    name: string;
    sourceStart: number;
    sourceEnd: number;
    volume: number;
    muted: boolean;
    speed: number;
    brightness: number;
    contrast: number;
    saturation: number;
  }>;
  audioClips: Array<{
    id: string;
    track: AudioTrackId;
    sourceId: string;
    name: string;
    timelineStart: number;
    sourceStart: number;
    sourceEnd: number;
    volume: number;
    muted: boolean;
    fadeIn: number;
    fadeOut: number;
  }>;
  overlays: Array<{
    id: string;
    text: string;
    startTime: number;
    endTime: number;
    fontSize: number;
    color: string;
    yExpr: string;
  }>;
}

export interface CloudJobStatus {
  id: string;
  type: "proxy" | "render";
  status: "queued" | "running" | "done" | "error";
  progress: number;
  message: string;
  proxyId?: string;
  driveUrl?: string;
  driveFileId?: string;
  outputName?: string;
  meta?: Record<string, unknown>;
}

export interface ConnectionSettings {
  apiUrl: string;
  appSecret: string;
}
