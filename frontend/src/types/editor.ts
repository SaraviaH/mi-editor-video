export type AspectRatio = "16:9" | "9:16" | "1:1";

export interface MediaAsset {
  id: string; // Google Drive fileId o id local de prueba
  name: string;
  origin: "drive" | "local";
  mimeType: string;
  size: number;
  hasProxy: boolean;
  proxyId?: string | null;
  previewUrl?: string; // URL de streaming proxy (Modal) o blob:// local
  duration: number; // en segundos
  width?: number;
  height?: number;
}

export interface TimelineClip {
  id: string;
  sourceId: string;
  name: string;
  origin: "drive" | "local";
  previewUrl: string;
  sourceDuration: number;
  sourceStart: number; // segundos dentro del clip fuente
  sourceEnd: number; // segundos dentro del clip fuente
  volume: number; // 0.0 .. 2.0
  muted: boolean;
  speed: number; // 0.25 .. 4.0
  color: string;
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
