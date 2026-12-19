import {
  CloudJobStatus,
  ConnectionSettings,
  MediaAsset,
  RenderedFileItem,
  TimelineProjectPayload,
} from "../types/editor";
import { detectMediaKind, generateFallbackWaveform } from "../utils/media";

const STORAGE_KEY = "mi_editor_connection_v1";
export const DEFAULT_API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://josesaraviahuaman--mi-editor-video-web-api.modal.run"
).replace(/\/+$/, "");

export function loadConnectionSettings(): ConnectionSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionSettings>;
      return {
        apiUrl: (parsed.apiUrl || DEFAULT_API_URL).replace(/\/+$/, ""),
        appSecret: parsed.appSecret || "",
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    apiUrl: DEFAULT_API_URL,
    appSecret: "",
  };
}

export function saveConnectionSettings(settings: ConnectionSettings): void {
  const clean: ConnectionSettings = {
    apiUrl: settings.apiUrl.trim().replace(/\/+$/, ""),
    appSecret: settings.appSecret.trim(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
}

function buildHeaders(
  settings: ConnectionSettings,
  includeJsonContentType = true
): HeadersInit {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }
  if (settings.appSecret) {
    headers["X-App-Secret"] = settings.appSecret;
  }
  return headers;
}

export function buildProxyStreamUrl(
  settings: ConnectionSettings,
  proxyId: string
): string {
  const base = settings.apiUrl.replace(/\/+$/, "");
  const tokenParam = settings.appSecret
    ? `?token=${encodeURIComponent(settings.appSecret)}`
    : "";
  return `${base}/api/proxy-stream/${encodeURIComponent(proxyId)}${tokenParam}`;
}

export function buildRenderStreamUrl(
  settings: ConnectionSettings,
  fileId: string,
  opts?: { download?: boolean; name?: string }
): string {
  const base = settings.apiUrl.replace(/\/+$/, "");
  const params = new URLSearchParams();
  if (settings.appSecret) params.set("token", settings.appSecret);
  if (opts?.download) params.set("download", "1");
  if (opts?.name) params.set("name", opts.name);
  const qs = params.toString();
  return `${base}/api/renders/${encodeURIComponent(fileId)}/stream${qs ? `?${qs}` : ""}`;
}

export function buildRenderThumbUrl(
  settings: ConnectionSettings,
  fileId: string
): string {
  const base = settings.apiUrl.replace(/\/+$/, "");
  const params = new URLSearchParams();
  if (settings.appSecret) params.set("token", settings.appSecret);
  const qs = params.toString();
  return `${base}/api/renders/${encodeURIComponent(fileId)}/thumb${qs ? `?${qs}` : ""}`;
}

export async function fetchRenderedFiles(
  settings: ConnectionSettings
): Promise<RenderedFileItem[]> {
  const res = await apiFetch<{ renders: RenderedFileItem[] }>(settings, "/api/renders");
  return res.renders || [];
}

async function apiFetch<T>(
  settings: ConnectionSettings,
  path: string,
  init?: RequestInit,
  isFormData = false
): Promise<T> {
  if (!settings.apiUrl) {
    throw new Error("Configura primero la URL de tu servidor Modal en Ajustes.");
  }
  const res = await fetch(`${settings.apiUrl}${path}`, {
    ...init,
    headers: {
      ...buildHeaders(settings, !isFormData),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `Error HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) detail = errJson.detail;
    } catch {
      // keep status text
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function testConnection(settings: ConnectionSettings): Promise<boolean> {
  const res = await apiFetch<{ ok: boolean }>(settings, "/api/health");
  return Boolean(res.ok);
}

export async function fetchDriveFiles(
  settings: ConnectionSettings
): Promise<MediaAsset[]> {
  interface DriveApiResponse {
    files: Array<{
      id: string;
      name: string;
      mimeType: string;
      size: number;
      hasProxy: boolean;
      proxyId?: string | null;
      duration?: number | null;
      width?: number | null;
      height?: number | null;
    }>;
  }
  const data = await apiFetch<DriveApiResponse>(settings, "/api/drive/files");
  return data.files.map((f) => {
    const kind = detectMediaKind({ type: f.mimeType, name: f.name }) ?? "video";
    return {
      id: f.id,
      name: f.name,
      kind,
      origin: "drive",
      mimeType: f.mimeType,
      size: f.size,
      hasProxy: f.hasProxy,
      proxyId: f.proxyId ?? null,
      previewUrl: f.proxyId ? buildProxyStreamUrl(settings, f.proxyId) : undefined,
      waveform: kind === "audio" ? generateFallbackWaveform(80) : undefined,
      duration: f.duration ?? 10,
      width: f.width ?? undefined,
      height: f.height ?? undefined,
    };
  });
}

export function uploadMediaToDrive(
  settings: ConnectionSettings,
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  file: { id: string; name: string; size?: string };
  proxyJobId: string | null;
  proxyId?: string | null;
  hasProxy?: boolean;
}> {
  if (!settings.apiUrl) {
    return Promise.reject(new Error("Configura la URL de Modal primero."));
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${settings.apiUrl}/api/drive/upload`);
    if (settings.appSecret) {
      xhr.setRequestHeader("X-App-Secret", settings.appSecret);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          if (onProgress) onProgress(100);
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error("Respuesta inválida al subir archivo."));
        }
      } else {
        reject(new Error(`Error subiendo (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Error de red al subir a Google Drive."));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export async function requestTranscription(
  settings: ConnectionSettings,
  params: {
    sourceId: string;
    sourceStart: number;
    sourceEnd: number;
    timelineOffset: number;
    language?: string;
  }
): Promise<string> {
  const res = await apiFetch<{ jobId: string }>(settings, "/api/transcribe", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return res.jobId;
}

export async function requestSilenceAnalysis(
  settings: ConnectionSettings,
  params: {
    sourceId: string;
    sourceStart: number;
    sourceEnd: number;
    noiseDb?: number;
    minSilenceDur?: number;
  }
): Promise<Array<{ start: number; end: number }>> {
  const res = await apiFetch<{ segments: Array<{ start: number; end: number }> }>(
    settings,
    "/api/analyze/silences",
    {
      method: "POST",
      body: JSON.stringify(params),
    }
  );
  return res.segments || [];
}

export async function generateAiVoiceover(
  settings: ConnectionSettings,
  params: { text: string; voice: string; rate?: string }
): Promise<{
  file: { id: string; name: string; size?: string };
  proxyId: string;
  duration: number;
}> {
  return apiFetch(settings, "/api/tts", {
    method: "POST",
    body: JSON.stringify({
      text: params.text,
      voice: params.voice,
      rate: params.rate ?? "+0%",
    }),
  });
}

export async function requestProxyGeneration(
  settings: ConnectionSettings,
  sourceId: string,
  sourceName: string
): Promise<string> {
  const res = await apiFetch<{ jobId: string }>(settings, "/api/proxy", {
    method: "POST",
    body: JSON.stringify({ sourceId, sourceName }),
  });
  return res.jobId;
}

export async function requestCloudRender(
  settings: ConnectionSettings,
  timeline: TimelineProjectPayload
): Promise<string> {
  const res = await apiFetch<{ jobId: string }>(settings, "/api/render", {
    method: "POST",
    body: JSON.stringify(timeline),
  });
  return res.jobId;
}

export async function fetchJobStatus(
  settings: ConnectionSettings,
  jobId: string
): Promise<CloudJobStatus> {
  return apiFetch<CloudJobStatus>(settings, `/api/jobs/${encodeURIComponent(jobId)}`);
}

export interface DriveProjectItem {
  id: string;
  name: string;
  modifiedTime?: string;
}

export async function fetchDriveProjects(
  settings: ConnectionSettings
): Promise<DriveProjectItem[]> {
  const res = await apiFetch<{ projects: DriveProjectItem[] }>(
    settings,
    "/api/projects"
  );
  return res.projects || [];
}

export async function loadDriveProject(
  settings: ConnectionSettings,
  fileId: string
): Promise<TimelineProjectPayload> {
  const res = await apiFetch<{ timeline: TimelineProjectPayload }>(
    settings,
    `/api/projects/${encodeURIComponent(fileId)}`
  );
  return res.timeline;
}

export async function saveProjectToDrive(
  settings: ConnectionSettings,
  name: string,
  timeline: TimelineProjectPayload
): Promise<{ id: string; name: string }> {
  const res = await apiFetch<{ saved: { id: string; name: string } }>(
    settings,
    "/api/projects",
    {
      method: "POST",
      body: JSON.stringify({ name, timeline }),
    }
  );
  return res.saved;
}
