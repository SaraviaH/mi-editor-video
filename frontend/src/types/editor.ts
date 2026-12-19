export type AspectRatio = "16:9" | "9:16" | "1:1";
export type MediaKind = "video" | "audio" | "image";
export type AudioTrackId = "A1" | "A2";
export type ToolMode = "select" | "razor";
export type FitMode = "contain" | "cover" | "blur-fill";
export type SidebarTab =
  | "media"
  | "text"
  | "audio"
  | "filters"
  | "transitions"
  | "layers";
export type TransitionType =
  | "none"
  | "fade"
  | "dissolve"
  | "slide-left"
  | "slide-right"
  | "zoom"
  | "wipe-left"
  | "flash-white"
  | "circle";
export type FilterPresetId =
  | "normal"
  | "cinema"
  | "bw"
  | "vintage"
  | "vivid"
  | "cold"
  | "dramatic";
export type QualityPresetId =
  | "none"
  | "hd_sharp"
  | "denoise_lowlight"
  | "ultra_detail"
  | "anime_crisp";
export type ExportQuality = "720p" | "1080p" | "2k" | "4k";
export type ExportBitrateProfile = "standard" | "high" | "master";

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  origin: "drive" | "local";
  mimeType: string;
  size: number;
  hasProxy: boolean;
  proxyId?: string | null;
  previewUrl?: string;
  thumbnailUrl?: string;
  waveform?: number[];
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
  reverse: boolean;
  // Recorte (Crop %)
  cropTop: number; // 0 .. 45
  cropBottom: number; // 0 .. 45
  cropLeft: number; // 0 .. 45
  cropRight: number; // 0 .. 45
  // Transformación & Keyframes
  fitMode: FitMode;
  scale: number; // 0.5 .. 3.0 (inicio)
  zoomEnd: number; // 0.5 .. 3.0 (fin -> animación Ken Burns si difiere de scale)
  posX: number; // -50 .. 50 (%)
  posY: number; // -50 .. 50 (%)
  rotation: number; // 0, 90, 180, 270
  flipH: boolean;
  flipV: boolean;
  voiceEnhance: boolean;
  // Mejora de Calidad Extra (HD+ / Denoise / CAS / Estabilizar)
  qualityPreset: QualityPresetId;
  sharpness: number; // 0.0 .. 1.0
  denoise: number; // 0.0 .. 1.0
  stabilize: boolean;
  // Color & Efectos
  filterPreset: FilterPresetId;
  brightness: number; // -0.5 .. 0.5
  contrast: number; // 0.5 .. 2.0
  saturation: number; // 0.0 .. 2.5
  hue: number; // -180 .. 180
  blur: number; // 0 .. 20
  sepia: number; // 0 .. 1
  vignette: boolean;
  opacity: number; // 0.1 .. 1.0
  // Transiciones
  transitionIn: TransitionType;
  transitionOut: "none" | "fade";
  transitionDuration: number; // 0.2 .. 2.0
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
  timelineStart: number;
  volume: number; // 0.0 .. 2.0
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  voiceEnhance: boolean;
  extractedFromVideo?: boolean;
}

export interface VideoOverlayClip {
  id: string;
  sourceId: string;
  name: string;
  origin: "drive" | "local";
  previewUrl: string;
  thumbnailUrl?: string;
  sourceDuration: number;
  sourceStart: number;
  sourceEnd: number;
  timelineStart: number;
  x: number; // 0 .. 100 (%)
  y: number; // 0 .. 100 (%)
  scale: number; // 10 .. 100 (% ancho)
  opacity: number; // 0.1 .. 1.0
  volume: number; // 0 .. 2
  muted: boolean;
  chromaKey: boolean;
  chromaColor: string;
  chromaSimilarity: number; // 0.05 .. 0.6
}

export interface ImageOverlay {
  id: string;
  sourceId: string;
  name: string;
  origin: "drive" | "local";
  previewUrl: string;
  startTime: number;
  endTime: number;
  x: number; // 0 .. 100 (%)
  y: number; // 0 .. 100 (%)
  scale: number; // 10 .. 150 (% ancho)
  opacity: number; // 0.1 .. 1.0
}

export interface TextOverlay {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  fontSize: number;
  fontFamily: "sans" | "serif" | "mono";
  color: string;
  strokeWidth: number; // 0 .. 8 px
  strokeColor: string;
  bgOpacity: number; // 0 .. 1
  x: number; // 0 .. 100 (%)
  y: number; // 0 .. 100 (%)
  position: "top" | "center" | "bottom";
  animation: "none" | "fade" | "pop";
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export interface TrackControlState {
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface TimelineProjectPayload {
  version: number;
  projectId?: string;
  projectName: string;
  projectFolder?: string;
  aspectRatio: AspectRatio;
  fps: number;
  exportFormat?: "mp4" | "mp3" | "gif";
  exportQuality?: ExportQuality;
  exportBitrate?: ExportBitrateProfile;
  autoDucking?: boolean;
  clips: Array<{
    id: string;
    sourceId: string;
    name: string;
    sourceStart: number;
    sourceEnd: number;
    volume: number;
    muted: boolean;
    voiceEnhance: boolean;
    qualityPreset: QualityPresetId;
    sharpness: number;
    denoise: number;
    stabilize: boolean;
    speed: number;
    reverse: boolean;
    cropTop: number;
    cropBottom: number;
    cropLeft: number;
    cropRight: number;
    fitMode: FitMode;
    scale: number;
    zoomEnd: number;
    posX: number;
    posY: number;
    rotation: number;
    flipH: boolean;
    flipV: boolean;
    brightness: number;
    contrast: number;
    saturation: number;
    hue: number;
    blur: number;
    sepia: number;
    vignette: boolean;
    opacity: number;
    transitionIn: TransitionType;
    transitionOut: "none" | "fade";
    transitionDuration: number;
  }>;
  overlayVideos: Array<{
    id: string;
    sourceId: string;
    name: string;
    timelineStart: number;
    sourceStart: number;
    sourceEnd: number;
    x: number;
    y: number;
    scale: number;
    opacity: number;
    volume: number;
    muted: boolean;
    chromaKey: boolean;
    chromaColor: string;
    chromaSimilarity: number;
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
    voiceEnhance: boolean;
    fadeIn: number;
    fadeOut: number;
  }>;
  imageOverlays: Array<{
    id: string;
    sourceId: string;
    name: string;
    startTime: number;
    endTime: number;
    x: number;
    y: number;
    scale: number;
    opacity: number;
  }>;
  overlays: Array<{
    id: string;
    text: string;
    startTime: number;
    endTime: number;
    fontSize: number;
    fontFamily: "sans" | "serif" | "mono";
    color: string;
    strokeWidth: number;
    strokeColor: string;
    bgOpacity: number;
    xExpr: string;
    yExpr: string;
  }>;
}

export interface CloudJobStatus {
  id: string;
  type: "proxy" | "render" | "transcribe";
  status: "queued" | "running" | "done" | "error";
  progress: number;
  message: string;
  proxyId?: string;
  driveUrl?: string;
  driveFileId?: string;
  outputName?: string;
  fileSize?: number;
  mimeType?: string;
  exportFormat?: "mp4" | "mp3" | "gif";
  subtitles?: Array<{
    text: string;
    startTime: number;
    endTime: number;
    sourceStart?: number;
    sourceEnd?: number;
  }>;
  meta?: Record<string, unknown>;
}

export interface RenderedFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime?: string;
  duration?: number | null;
  width?: number | null;
  height?: number | null;
  resolution?: string | null;
  hasThumbnail?: boolean;
}

export interface ConnectionSettings {
  apiUrl: string;
  appSecret: string;
}
