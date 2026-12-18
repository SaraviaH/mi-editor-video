import { TextOverlay } from "../types/editor";

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, "0");
  return `${pad(hours)}:${pad(mins)}:${pad(secs)},${pad(Math.min(999, ms), 3)}`;
}

function parseSrtTime(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length !== 3) return 0;
  const h = parseFloat(parts[0]) || 0;
  const m = parseFloat(parts[1]) || 0;
  const s = parseFloat(parts[2]) || 0;
  return h * 3600 + m * 60 + s;
}

export function exportOverlaysToSrt(overlays: TextOverlay[]): string {
  const sorted = [...overlays].sort((a, b) => a.startTime - b.startTime);
  return sorted
    .map((ov, i) => {
      const start = formatSrtTime(ov.startTime);
      const end = formatSrtTime(Math.max(ov.startTime + 0.2, ov.endTime));
      return `${i + 1}\n${start} --> ${end}\n${ov.text.trim()}\n`;
    })
    .join("\n");
}

export function parseSrtContent(
  srtText: string
): Array<{ text: string; startTime: number; endTime: number }> {
  const blocks = srtText
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/);

  const items: Array<{ text: string; startTime: number; endTime: number }> = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIdx < 0) continue;

    const [rawStart, rawEnd] = lines[timeLineIdx].split("-->");
    const startTime = parseSrtTime(rawStart || "");
    const endTime = Math.max(startTime + 0.3, parseSrtTime(rawEnd || ""));
    const text = lines.slice(timeLineIdx + 1).join(" ").trim();
    if (!text) continue;

    items.push({
      text,
      startTime: Number(startTime.toFixed(2)),
      endTime: Number(endTime.toFixed(2)),
    });
  }
  return items;
}
