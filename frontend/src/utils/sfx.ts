/**
 * Generador instantáneo de efectos de sonido (SFX) libres de derechos en WAV
 * usando síntesis matemática pura (sin red, sin copyright, 0 lag).
 */

export type SfxId = "whoosh" | "pop" | "ding" | "impact" | "glitch" | "camera";

export interface SfxPreset {
  id: SfxId;
  label: string;
  desc: string;
  duration: number;
}

export const SFX_PRESETS: SfxPreset[] = [
  { id: "whoosh", label: "Whoosh", desc: "Transición aire", duration: 0.55 },
  { id: "pop", label: "Pop", desc: "Texto / Sticker", duration: 0.18 },
  { id: "ding", label: "Ding", desc: "Notificación", duration: 0.7 },
  { id: "impact", label: "Impacto", desc: "Golpe cine", duration: 0.85 },
  { id: "glitch", label: "Glitch", desc: "Error digital", duration: 0.35 },
  { id: "camera", label: "Cámara", desc: "Foto / Flash", duration: 0.25 },
];

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function generateSfxFile(id: SfxId): File {
  const sampleRate = 44100;
  const preset = SFX_PRESETS.find((p) => p.id === id) || SFX_PRESETS[0];
  const length = Math.floor(sampleRate * preset.duration);
  const data = new Float32Array(length);

  // Filtro simple low-pass para suavizar ruido
  let lp = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const p = i / length;

    if (id === "whoosh") {
      const env = Math.sin(Math.PI * p) ** 1.6;
      const noise = Math.random() * 2 - 1;
      const alpha = 0.04 + 0.28 * Math.sin(Math.PI * p);
      lp = lp + alpha * (noise - lp);
      const tone = Math.sin(2 * Math.PI * (140 + 380 * Math.sin(Math.PI * p)) * t) * 0.18;
      data[i] = (lp * 1.45 + tone) * env;
    } else if (id === "pop") {
      const env = Math.exp(-t * 28);
      const freq = 220 + 620 * Math.exp(-t * 35);
      data[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.9;
    } else if (id === "ding") {
      const env = Math.exp(-t * 5.2);
      const s1 = Math.sin(2 * Math.PI * 1046.5 * t);
      const s2 = Math.sin(2 * Math.PI * 2093.0 * t) * 0.4;
      const s3 = Math.sin(2 * Math.PI * 3136.0 * t) * 0.2;
      data[i] = (s1 + s2 + s3) * 0.55 * env;
    } else if (id === "impact") {
      const env = Math.exp(-t * 4.5);
      const subFreq = 135 * Math.exp(-t * 5.5) + 34;
      const sub = Math.sin(2 * Math.PI * subFreq * t);
      const hitNoise = (Math.random() * 2 - 1) * Math.exp(-t * 22) * 0.65;
      data[i] = Math.tanh((sub * 1.4 + hitNoise) * env);
    } else if (id === "glitch") {
      const step = Math.floor(t * 48);
      const freq = 180 + ((step * 277) % 1400);
      const sq = Math.sin(2 * Math.PI * freq * t) >= 0 ? 0.55 : -0.55;
      const burst = step % 3 === 0 ? 1 : 0.35;
      const env = 1 - p * 0.7;
      data[i] = sq * burst * env * 0.7;
    } else if (id === "camera") {
      const click1 = Math.exp(-Math.pow((t - 0.025) / 0.012, 2));
      const click2 = Math.exp(-Math.pow((t - 0.11) / 0.018, 2));
      const noise = Math.random() * 2 - 1;
      const mech = Math.sin(2 * Math.PI * 1800 * t) * 0.3;
      data[i] = (noise * 0.8 + mech) * (click1 + click2 * 0.75);
    }
  }

  const blob = encodeWav(data, sampleRate);
  return new File([blob], `SFX_${preset.label}.wav`, { type: "audio/wav" });
}
