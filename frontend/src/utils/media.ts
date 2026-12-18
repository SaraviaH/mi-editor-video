import { FilterPresetId, MediaAsset, MediaKind } from "../types/editor";
import { saveMediaBlob } from "../storage/localDb";

export const FILTER_PRESETS: Record<
  FilterPresetId,
  {
    label: string;
    brightness: number;
    contrast: number;
    saturation: number;
    hue: number;
    sepia: number;
    vignette: boolean;
  }
> = {
  normal: {
    label: "Normal",
    brightness: 0,
    contrast: 1,
    saturation: 1,
    hue: 0,
    sepia: 0,
    vignette: false,
  },
  cinema: {
    label: "Cine",
    brightness: -0.03,
    contrast: 1.22,
    saturation: 1.15,
    hue: -6,
    sepia: 0.1,
    vignette: true,
  },
  bw: {
    label: "B & N",
    brightness: 0,
    contrast: 1.25,
    saturation: 0,
    hue: 0,
    sepia: 0,
    vignette: true,
  },
  vintage: {
    label: "Vintage",
    brightness: 0.04,
    contrast: 0.92,
    saturation: 0.78,
    hue: 6,
    sepia: 0.55,
    vignette: true,
  },
  vivid: {
    label: "Vívido",
    brightness: 0.04,
    contrast: 1.15,
    saturation: 1.55,
    hue: 0,
    sepia: 0,
    vignette: false,
  },
  cold: {
    label: "Nocturno",
    brightness: -0.05,
    contrast: 1.12,
    saturation: 0.9,
    hue: -18,
    sepia: 0,
    vignette: true,
  },
  dramatic: {
    label: "Dramático",
    brightness: -0.08,
    contrast: 1.45,
    saturation: 0.72,
    hue: 0,
    sepia: 0.08,
    vignette: true,
  },
};

export function detectMediaKind(file: { type?: string; name: string }): MediaKind | null {
  const mime = (file.type || "").toLowerCase();
  const ext = file.name.toLowerCase().split(".").pop() || "";

  if (mime.startsWith("video/") || ["mp4", "mov", "webm", "mkv", "avi", "m4v"].includes(ext)) {
    return "video";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg", "aac", "flac"].includes(ext)) {
    return "audio";
  }
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    return "image";
  }
  return null;
}

export function extractVideoMetadataAndThumb(
  url: string
): Promise<{ duration: number; width: number; height: number; thumbnailUrl?: string }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";

    let settled = false;
    const finish = (result: {
      duration: number;
      width: number;
      height: number;
      thumbnailUrl?: string;
    }) => {
      if (settled) return;
      settled = true;
      video.src = "";
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({ duration: 10, width: 0, height: 0 });
    }, 6000);

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      const seekTo = Math.min(1, Math.max(0.1, duration * 0.1));

      video.onseeked = () => {
        clearTimeout(timer);
        try {
          const canvas = document.createElement("canvas");
          const thumbW = 192;
          const thumbH = width > 0 && height > 0 ? Math.round((thumbW * height) / width) : 108;
          canvas.width = thumbW;
          canvas.height = Math.max(60, Math.min(200, thumbH));
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.72);
            finish({ duration, width, height, thumbnailUrl });
            return;
          }
        } catch {
          // ignore tainted canvas
        }
        finish({ duration, width, height });
      };

      try {
        video.currentTime = seekTo;
      } catch {
        clearTimeout(timer);
        finish({ duration, width, height });
      }
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish({ duration: 10, width: 0, height: 0 });
    };

    video.src = url;
  });
}

export async function extractAudioMetadataAndWaveform(
  file: File,
  url: string,
  buckets = 96
): Promise<{ duration: number; waveform: number[] }> {
  const durationFromEl = await new Promise<number>((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () =>
      resolve(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 10);
    audio.onerror = () => resolve(10);
    audio.src = url;
  });

  if (file.size <= 45 * 1024 * 1024) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const channel = decoded.getChannelData(0);
      const step = Math.max(1, Math.floor(channel.length / buckets));
      const peaks: number[] = [];
      let maxPeak = 0.01;
      for (let i = 0; i < buckets; i++) {
        let sum = 0;
        const start = i * step;
        const end = Math.min(channel.length, start + step);
        for (let j = start; j < end; j += Math.max(1, Math.floor(step / 40))) {
          const val = Math.abs(channel[j]);
          if (val > sum) sum = val;
        }
        peaks.push(sum);
        if (sum > maxPeak) maxPeak = sum;
      }
      await ctx.close();
      return {
        duration: decoded.duration || durationFromEl,
        waveform: peaks.map((p) => Math.max(0.08, p / maxPeak)),
      };
    } catch {
      // Fallback
    }
  }

  return {
    duration: durationFromEl,
    waveform: generateFallbackWaveform(buckets),
  };
}

export function generateFallbackWaveform(buckets = 80): number[] {
  const out: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const v = 0.22 + 0.62 * Math.abs(Math.sin(i * 0.45) * Math.cos(i * 0.17));
    out.push(Number(v.toFixed(2)));
  }
  return out;
}

export async function createLocalAssetFromFile(file: File): Promise<MediaAsset | null> {
  const kind = detectMediaKind(file);
  if (!kind) return null;

  const assetId = `local_${crypto.randomUUID().slice(0, 8)}`;
  const blobUrl = URL.createObjectURL(file);

  // Guardar el archivo real en IndexedDB para sobrevivir a recargas (F5) y cierres
  saveMediaBlob(assetId, file, file.name).catch(() => {
    // Si la cuota del navegador está llena, seguir funcionando en sesión
  });

  if (kind === "image") {
    return {
      id: assetId,
      name: file.name,
      kind: "image",
      origin: "local",
      mimeType: file.type || "image/png",
      size: file.size,
      hasProxy: true,
      previewUrl: blobUrl,
      thumbnailUrl: blobUrl,
      duration: 4,
    };
  }

  if (kind === "video") {
    const meta = await extractVideoMetadataAndThumb(blobUrl);
    return {
      id: assetId,
      name: file.name,
      kind: "video",
      origin: "local",
      mimeType: file.type || "video/mp4",
      size: file.size,
      hasProxy: true,
      previewUrl: blobUrl,
      thumbnailUrl: meta.thumbnailUrl,
      waveform: generateFallbackWaveform(80),
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
    };
  }

  const audioMeta = await extractAudioMetadataAndWaveform(file, blobUrl);
  return {
    id: assetId,
    name: file.name,
    kind: "audio",
    origin: "local",
    mimeType: file.type || "audio/mpeg",
    size: file.size,
    hasProxy: true,
    previewUrl: blobUrl,
    waveform: audioMeta.waveform,
    duration: audioMeta.duration,
  };
}

/**
 * Detecta tramos hablados localmente usando Web Audio API (sin subir nada),
 * devolviendo los segmentos [start, end] dentro del clip sin silencios largos.
 */
export async function detectSpeechSegmentsLocally(
  blob: Blob,
  clipStart: number,
  clipEnd: number,
  threshold = 0.022,
  minSilenceSec = 0.45,
  padding = 0.08
): Promise<Array<{ start: number; end: number }>> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0);
    const sr = buf.sampleRate;
    const winSec = 0.05;
    const winSamples = Math.max(1, Math.floor(sr * winSec));

    const startIdx = Math.max(0, Math.floor(clipStart * sr));
    const endIdx = Math.min(data.length, Math.floor(clipEnd * sr));

    const silentWindows: Array<{ s: number; e: number }> = [];
    let silenceStart: number | null = null;

    for (let i = startIdx; i < endIdx; i += winSamples) {
      let peak = 0;
      const lim = Math.min(endIdx, i + winSamples);
      for (let j = i; j < lim; j += 8) {
        const v = Math.abs(data[j]);
        if (v > peak) peak = v;
      }
      const t = i / sr;
      if (peak < threshold) {
        if (silenceStart === null) silenceStart = t;
      } else {
        if (silenceStart !== null && t - silenceStart >= minSilenceSec) {
          silentWindows.push({ s: silenceStart, e: t });
        }
        silenceStart = null;
      }
    }
    if (silenceStart !== null && clipEnd - silenceStart >= minSilenceSec) {
      silentWindows.push({ s: silenceStart, e: clipEnd });
    }

    const speech: Array<{ start: number; end: number }> = [];
    let cursor = clipStart;
    for (const sw of silentWindows) {
      const s = Math.max(clipStart, cursor - padding);
      const e = Math.min(clipEnd, sw.s + padding);
      if (e - s >= 0.2) {
        speech.push({ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)) });
      }
      cursor = Math.max(cursor, sw.e);
    }
    if (clipEnd - cursor >= 0.2) {
      speech.push({
        start: Number(Math.max(clipStart, cursor - padding).toFixed(3)),
        end: Number(clipEnd.toFixed(3)),
      });
    }
    return speech;
  } finally {
    await ctx.close();
  }
}
