import {
  CloudJobStatus,
  ConnectionSettings,
  MediaAsset,
  TimelineProjectPayload,
} from "../types/editor";
import { detectMediaKind, generateFallbackWaveform } from "../utils/media";

const STORAGE_KEY = "mi_editor_connection_v1";

export function loadConnectionSettings(): ConnectionSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionSettings>;
      return {
        apiUrl: (parsed.apiUrl || import.meta.env.VITE_API_URL || "").replace(/\/+$/, ""),
        appSecret: parsed.appSecret || "",
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    apiUrl: (import.meta.env.VITE_API_URL || "").replace(/\/+$/, ""),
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

export async function uploadMediaToDrive(
  settings: ConnectionSettings,
  file: File
): Promise<{
  file: { id: string; name: string; size?: string };
  proxyJobId: string | null;
  proxyId?: string | null;
  hasProxy?: boolean;
}> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch(
    settings,
    "/api/drive/upload",
    {
      method: "POST",
      body: form,
    },
    true
  );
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
