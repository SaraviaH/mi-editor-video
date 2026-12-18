import { MediaAsset, MediaKind } from "../types/editor";

export function detectMediaKind(file: { type?: string; name: string }): MediaKind | null {
  const mime = (file.type || "").toLowerCase();
  const ext = file.name.toLowerCase().split(".").pop() || "";

  if (mime.startsWith("video/") || ["mp4", "mov", "webm", "mkv", "avi", "m4v"].includes(ext)) {
    return "video";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg", "aac", "flac"].includes(ext)) {
    return "audio";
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
  // Leer duración básica por elemento <audio>
  const durationFromEl = await new Promise<number>((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () =>
      resolve(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 10);
    audio.onerror = () => resolve(10);
    audio.src = url;
  });

  // Extraer picos reales para archivos ligeros (< 45 MB) para no cargar la RAM
  if (file.size <= 45 * 1024 * 1024) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      // Fallback visual suave si el códec no lo decodifica WebAudio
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
    const v = 0.25 + 0.55 * Math.abs(Math.sin(i * 0.45) * Math.cos(i * 0.17));
    out.push(Number(v.toFixed(2)));
  }
  return out;
}

export async function createLocalAssetFromFile(file: File): Promise<MediaAsset | null> {
  const kind = detectMediaKind(file);
  if (!kind) return null;

  const blobUrl = URL.createObjectURL(file);

  if (kind === "video") {
    const meta = await extractVideoMetadataAndThumb(blobUrl);
    return {
      id: `local_${crypto.randomUUID().slice(0, 8)}`,
      name: file.name,
      kind: "video",
      origin: "local",
      mimeType: file.type || "video/mp4",
      size: file.size,
      hasProxy: true,
      previewUrl: blobUrl,
      thumbnailUrl: meta.thumbnailUrl,
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
    };
  }

  const audioMeta = await extractAudioMetadataAndWaveform(file, blobUrl);
  return {
    id: `local_${crypto.randomUUID().slice(0, 8)}`,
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
