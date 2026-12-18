/**
 * Caché ligera en memoria (Blob URL) para proxies remotos de Google Drive/Modal.
 *
 * Mientras un proxy remoto se reproduce vía HTTP Range, se descarga una sola vez
 * en segundo plano (hasta 80 MB por archivo / 160 MB totales LRU). Al completarse,
 * el reproductor pasa a usar la URL blob: local -> scrubbing instantáneo a 0 ms
 * sin peticiones de red al mover el cabezal.
 */

interface CacheEntry {
  blobUrl: string;
  size: number;
  lastUsed: number;
}

const MAX_SINGLE_BYTES = 80 * 1024 * 1024; // 80 MB máx. por proxy
const MAX_TOTAL_BYTES = 160 * 1024 * 1024; // 160 MB máx. en RAM (seguro para laptop 12 GB)

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<(remoteUrl: string, blobUrl: string) => void>();

function getTotalBytes(): number {
  let sum = 0;
  for (const e of cache.values()) sum += e.size;
  return sum;
}

function evictIfNeeded(incomingBytes: number) {
  while (cache.size > 0 && getTotalBytes() + incomingBytes > MAX_TOTAL_BYTES) {
    let oldestKey: string | null = null;
    let oldestTs = Infinity;
    for (const [k, v] of cache.entries()) {
      if (v.lastUsed < oldestTs) {
        oldestTs = v.lastUsed;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    const removed = cache.get(oldestKey);
    if (removed) URL.revokeObjectURL(removed.blobUrl);
    cache.delete(oldestKey);
  }
}

export function getPlayableUrl(url: string): string {
  if (!url || url.startsWith("blob:") || url.startsWith("data:")) return url;
  const hit = cache.get(url);
  if (hit) {
    hit.lastUsed = Date.now();
    return hit.blobUrl;
  }
  return url;
}

export function subscribeProxyCache(
  fn: (remoteUrl: string, blobUrl: string) => void
): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function warmProxyInBackground(remoteUrl: string): void {
  if (
    !remoteUrl ||
    remoteUrl.startsWith("blob:") ||
    remoteUrl.startsWith("data:") ||
    cache.has(remoteUrl) ||
    inFlight.has(remoteUrl)
  ) {
    return;
  }

  const job = (async (): Promise<string | null> => {
    try {
      const res = await fetch(remoteUrl);
      if (!res.ok) return null;
      const contentLen = Number(res.headers.get("content-length") || 0);
      if (contentLen > MAX_SINGLE_BYTES) return null;

      const blob = await res.blob();
      if (blob.size === 0 || blob.size > MAX_SINGLE_BYTES) return null;

      evictIfNeeded(blob.size);
      const blobUrl = URL.createObjectURL(blob);
      cache.set(remoteUrl, {
        blobUrl,
        size: blob.size,
        lastUsed: Date.now(),
      });
      for (const fn of listeners) fn(remoteUrl, blobUrl);
      return blobUrl;
    } catch {
      return null;
    } finally {
      inFlight.delete(remoteUrl);
    }
  })();

  inFlight.set(remoteUrl, job);
}
