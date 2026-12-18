/**
 * Motor ligero de previsualizaciones reales para la línea de tiempo y los paneles dedicados:
 * - Extrae tiras de fotogramas reales (filmstrip) de videos locales o proxies de Drive.
 * - Extrae formas de onda reales (peaks) de audios locales o de Drive mediante Web Audio API.
 * - Cola secuencial (máximo 1 extracción a la vez) y caché en memoria para no sobrecargar
 *   laptops con poca RAM o sin GPU.
 */

import { getPlayableUrl, warmProxyInBackground } from "./proxyCache";

export interface FilmstripFrame {
  time: number;
  dataUrl: string;
}

const filmstripCache = new Map<string, FilmstripFrame[]>();
const filmstripPending = new Set<string>();
const filmstripListeners = new Set<() => void>();

const waveformCache = new Map<string, number[]>();
const waveformPending = new Set<string>();
const waveformListeners = new Set<() => void>();

// Cola secuencial de extracciones de video (1 a la vez para proteger RAM/CPU)
const videoQueue: Array<() => Promise<void>> = [];
let videoWorkerActive = false;

function notifyFilmstrips() {
  for (const fn of filmstripListeners) fn();
}

function notifyWaveforms() {
  for (const fn of waveformListeners) fn();
}

export function subscribeFilmstrips(fn: () => void): () => void {
  filmstripListeners.add(fn);
  return () => filmstripListeners.delete(fn);
}

export function subscribeWaveforms(fn: () => void): () => void {
  waveformListeners.add(fn);
  return () => waveformListeners.delete(fn);
}

export function getCachedFilmstrip(key: string): FilmstripFrame[] | null {
  return filmstripCache.get(key) ?? null;
}

export function getCachedWaveform(key: string): number[] | null {
  return waveformCache.get(key) ?? null;
}

function runVideoQueue() {
  if (videoWorkerActive) return;
  const next = videoQueue.shift();
  if (!next) return;
  videoWorkerActive = true;
  next()
    .catch(() => {})
    .finally(() => {
      videoWorkerActive = false;
      runVideoQueue();
    });
}

async function extractVideoFilmstripInternal(
  url: string,
  frameCount: number
): Promise<FilmstripFrame[]> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";

    const frames: FilmstripFrame[] = [];
    let finished = false;

    const cleanupAndResolve = () => {
      if (finished) return;
      finished = true;
      clearTimeout(globalTimer);
      video.pause();
      video.removeAttribute("src");
      video.load();
      resolve(frames);
    };

    // Límite máximo de tiempo por video para evitar bloqueos en conexiones lentas
    const globalTimer = setTimeout(cleanupAndResolve, 22000);

    video.onerror = cleanupAndResolve;

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      const vw = video.videoWidth || 160;
      const vh = video.videoHeight || 90;
      const thumbW = 112;
      const thumbH = Math.max(48, Math.min(96, Math.round((thumbW * vh) / vw)));

      const canvas = document.createElement("canvas");
      canvas.width = thumbW;
      canvas.height = thumbH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        cleanupAndResolve();
        return;
      }

      const timestamps: number[] = [];
      for (let i = 0; i < frameCount; i++) {
        const ratio = frameCount === 1 ? 0.1 : (i + 0.35) / frameCount;
        timestamps.push(Math.min(Math.max(0.05, dur * ratio), Math.max(0.05, dur - 0.1)));
      }

      let idx = 0;

      const seekNext = () => {
        if (finished || idx >= timestamps.length) {
          cleanupAndResolve();
          return;
        }
        try {
          video.currentTime = timestamps[idx];
        } catch {
          cleanupAndResolve();
        }
      };

      video.onseeked = () => {
        if (finished) return;
        try {
          ctx.drawImage(video, 0, 0, thumbW, thumbH);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.62);
          frames.push({ time: timestamps[idx], dataUrl });
        } catch {
          // Si falla CORS en algún frame, terminar limpiamente
          cleanupAndResolve();
          return;
        }
        idx++;
        seekNext();
      };

      seekNext();
    };

    video.src = url;
    video.load();
  });
}

/**
 * Solicita de forma asíncrona una tira de fotogramas reales para un video.
 * Usa la URL blob: cacheada si existe, o el proxy directo con CORS habilitado.
 */
export function ensureFilmstrip(
  sourceKey: string,
  previewUrl: string,
  frameCount = 10
): void {
  if (!sourceKey || !previewUrl) return;
  if (filmstripCache.has(sourceKey) || filmstripPending.has(sourceKey)) return;

  filmstripPending.add(sourceKey);
  warmProxyInBackground(previewUrl);

  videoQueue.push(async () => {
    try {
      const playable = getPlayableUrl(previewUrl);
      const frames = await extractVideoFilmstripInternal(playable, frameCount);
      if (frames.length > 0) {
        filmstripCache.set(sourceKey, frames);
        notifyFilmstrips();
      }
    } finally {
      filmstripPending.delete(sourceKey);
    }
  });
  runVideoQueue();
}

/**
 * Selecciona los fotogramas de la tira que corresponden exactamente al fragmento
 * recortado [sourceStart, sourceEnd] del clip, ajustados al ancho visible en pantalla.
 */
export function selectClipFrames(
  frames: FilmstripFrame[] | null,
  sourceStart: number,
  sourceEnd: number,
  desiredSlots: number
): FilmstripFrame[] {
  if (!frames || frames.length === 0) return [];
  const slots = Math.max(1, Math.min(18, desiredSlots));
  const span = Math.max(0.1, sourceEnd - sourceStart);
  const picked: FilmstripFrame[] = [];

  for (let i = 0; i < slots; i++) {
    const targetTime = sourceStart + ((i + 0.5) / slots) * span;
    let best = frames[0];
    let bestDist = Math.abs(frames[0].time - targetTime);
    for (let j = 1; j < frames.length; j++) {
      const d = Math.abs(frames[j].time - targetTime);
      if (d < bestDist) {
        bestDist = d;
        best = frames[j];
      }
    }
    picked.push(best);
  }
  return picked;
}

/**
 * Decodifica una forma de onda real (hasta 240 picos) desde cualquier URL local o remota.
 */
export function ensureRealWaveform(
  sourceKey: string,
  previewUrl: string,
  buckets = 200
): void {
  if (!sourceKey || !previewUrl) return;
  if (waveformCache.has(sourceKey) || waveformPending.has(sourceKey)) return;

  waveformPending.add(sourceKey);

  (async () => {
    let audioCtx: AudioContext | null = null;
    try {
      const playable = getPlayableUrl(previewUrl);
      const res = await fetch(playable);
      if (!res.ok) return;
      const contentLen = Number(res.headers.get("content-length") || 0);
      if (contentLen > 45 * 1024 * 1024) return;

      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > 45 * 1024 * 1024) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      const decoded = await audioCtx.decodeAudioData(buf.slice(0));
      const channel = decoded.getChannelData(0);
      const step = Math.max(1, Math.floor(channel.length / buckets));
      const peaks: number[] = [];
      let maxPeak = 0.005;

      for (let i = 0; i < buckets; i++) {
        let peak = 0;
        const start = i * step;
        const end = Math.min(channel.length, start + step);
        const stride = Math.max(1, Math.floor((end - start) / 48));
        for (let j = start; j < end; j += stride) {
          const v = Math.abs(channel[j]);
          if (v > peak) peak = v;
        }
        peaks.push(peak);
        if (peak > maxPeak) maxPeak = peak;
      }

      const normalized = peaks.map((p) => Number(Math.max(0.06, p / maxPeak).toFixed(3)));
      waveformCache.set(sourceKey, normalized);
      notifyWaveforms();
    } catch {
      // Silencioso: se mantiene la onda previa o fallback
    } finally {
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      waveformPending.delete(sourceKey);
    }
  })();
}

/**
 * Recorta los picos de una forma de onda al rango [sourceStart, sourceEnd] del clip,
 * remuestreando a `targetBars` barras limpias para la pista de audio.
 */
export function sliceWaveformForClip(
  fullPeaks: number[],
  sourceStart: number,
  sourceEnd: number,
  sourceDuration: number,
  targetBars: number
): number[] {
  if (!fullPeaks || fullPeaks.length === 0) return [];
  const dur = Math.max(0.1, sourceDuration);
  const sRatio = Math.max(0, Math.min(0.99, sourceStart / dur));
  const eRatio = Math.max(sRatio + 0.01, Math.min(1, sourceEnd / dur));

  const startIdx = Math.floor(sRatio * fullPeaks.length);
  const endIdx = Math.max(startIdx + 1, Math.ceil(eRatio * fullPeaks.length));
  const slice = fullPeaks.slice(startIdx, endIdx);
  if (slice.length === 0) return fullPeaks.slice(0, targetBars);

  const count = Math.max(12, Math.min(140, targetBars));
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const pos = (i / count) * slice.length;
    const from = Math.floor(pos);
    const to = Math.max(from + 1, Math.floor(((i + 1) / count) * slice.length));
    let peak = 0;
    for (let j = from; j < Math.min(slice.length, to); j++) {
      if (slice[j] > peak) peak = slice[j];
    }
    out.push(peak || 0.08);
  }
  return out;
}
