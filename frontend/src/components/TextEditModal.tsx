import { useState } from "react";
import {
  CheckSquare,
  FileText,
  Loader2,
  Scissors,
  Sparkles,
  Square,
  Wand2,
  X,
} from "lucide-react";
import {
  getClipDuration,
  useEditorStore,
} from "../store/useEditorStore";
import { fetchJobStatus, requestTranscription } from "../services/api";
import { TimelineClip } from "../types/editor";

interface TranscriptItem {
  id: string;
  text: string;
  sourceStart: number;
  sourceEnd: number;
  keep: boolean;
}

const FILLER_REGEX =
  /^(eh+|em+|este|mmm+|um+|uh+|o sea|bueno|pues|entonces|ah+|ehh+)$/i;

export function TextEditModal({
  clip,
  onClose,
}: {
  clip: TimelineClip;
  onClose: () => void;
}) {
  const { clips, connection, applySpeechSegmentsToClip, addSubtitlesBatch } =
    useEditorStore();
  const [items, setItems] = useState<TranscriptItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [lang, setLang] = useState<"es" | "en" | "auto">("es");

  const handleTranscribe = async () => {
    if (clip.origin !== "drive" || !connection.apiUrl || !connection.appSecret) {
      setStatus("Conecta tu clave de Modal y espera a que el clip esté en Google Drive.");
      return;
    }
    setBusy(true);
    setStatus("Transcribiendo clip con Whisper en Modal...");
    let offset = 0;
    for (const c of clips) {
      if (c.id === clip.id) break;
      offset += getClipDuration(c);
    }

    try {
      const jobId = await requestTranscription(connection, {
        sourceId: clip.sourceId,
        sourceStart: clip.sourceStart,
        sourceEnd: clip.sourceEnd,
        timelineOffset: offset,
        language: lang,
      });

      const poll = async () => {
        const st = await fetchJobStatus(connection, jobId);
        if (st.status === "done") {
          const subs = st.subtitles || [];
          const mapped: TranscriptItem[] = subs.map((s, idx) => ({
            id: `seg_${idx}`,
            text: s.text,
            sourceStart:
              s.sourceStart ?? Math.max(clip.sourceStart, clip.sourceStart + (s.startTime - offset)),
            sourceEnd:
              s.sourceEnd ?? Math.min(clip.sourceEnd, clip.sourceStart + (s.endTime - offset)),
            keep: true,
          }));
          setItems(mapped);
          setStatus(
            mapped.length
              ? `¡${mapped.length} frases detectadas! Desmarca las que quieras cortar del video.`
              : "No se detectó voz en este clip."
          );
          setBusy(false);
          return;
        }
        if (st.status === "error") {
          setStatus(st.message || "Error transcribiendo.");
          setBusy(false);
          return;
        }
        setStatus(`${st.message} (${st.progress}%)`);
        setTimeout(poll, 2200);
      };
      setTimeout(poll, 1600);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error de conexión.");
      setBusy(false);
    }
  };

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, keep: !it.keep } : it))
    );
  };

  const handleAutoRemoveFillers = () => {
    let removed = 0;
    setItems((prev) =>
      prev.map((it) => {
        const clean = it.text.replace(/[.,!?¿¡]/g, "").trim();
        if (FILLER_REGEX.test(clean)) {
          removed++;
          return { ...it, keep: false };
        }
        return it;
      })
    );
    setStatus(
      removed > 0
        ? `Se desmarcaron ${removed} muletillas automáticamente.`
        : "No se detectaron frases que sean solo muletillas."
    );
  };

  const keptCount = items.filter((i) => i.keep).length;

  const handleApplyCuts = (alsoCreateSubtitles: boolean) => {
    const kept = items.filter((i) => i.keep);
    if (!kept.length) {
      setStatus("Debes mantener al menos una frase para aplicar los cortes.");
      return;
    }
    // Fusionar segmentos muy cercanos (< 0.25s) para cortes suaves
    const merged: Array<{ start: number; end: number }> = [];
    for (const seg of kept) {
      const prev = merged[merged.length - 1];
      if (prev && seg.sourceStart - prev.end < 0.25) {
        prev.end = Math.max(prev.end, seg.sourceEnd);
      } else {
        merged.push({ start: seg.sourceStart, end: seg.sourceEnd });
      }
    }

    applySpeechSegmentsToClip(clip.id, merged);

    if (alsoCreateSubtitles) {
      // Calcular nuevos tiempos en el timeline ya cortado
      let clipBase = 0;
      for (const c of clips) {
        if (c.id === clip.id) break;
        clipBase += getClipDuration(c);
      }
      let cursor = clipBase;
      const newSubs: Array<{ text: string; startTime: number; endTime: number }> = [];
      for (const seg of kept) {
        const dur = Math.max(0.35, seg.sourceEnd - seg.sourceStart);
        newSubs.push({
          text: seg.text,
          startTime: Number(cursor.toFixed(2)),
          endTime: Number((cursor + dur).toFixed(2)),
        });
        cursor += dur;
      }
      addSubtitlesBatch(newSubs);
    }

    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-zinc-800 bg-zinc-950 flex flex-col shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Editar Video por Texto (Estilo Descript)
              </h3>
              <p className="text-[11px] text-zinc-400 truncate max-w-md">
                Clip: {clip.name} — Desmarca las frases que quieras borrar del video
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 bg-zinc-900/40">
          <div className="flex items-center gap-1.5">
            {(
              [
                ["es", "Español"],
                ["en", "Inglés"],
                ["auto", "Auto"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                onClick={() => setLang(code)}
                className={`text-[11px] px-2.5 py-1 rounded-md border cursor-pointer ${
                  lang === code
                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                onClick={handleAutoRemoveFillers}
                className="inline-flex items-center gap-1.5 text-xs bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 px-3 py-1.5 rounded-lg cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" /> Quitar muletillas
              </button>
            )}
            <button
              onClick={handleTranscribe}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-3.5 py-1.5 rounded-lg cursor-pointer disabled:opacity-40"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {items.length ? "Volver a transcribir" : "Transcribir clip con IA"}
            </button>
          </div>
        </div>

        {status && (
          <div className="px-5 py-2 text-xs text-cyan-200 bg-cyan-500/10 border-b border-cyan-500/20">
            {status}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {items.length === 0 ? (
            <div className="text-center py-12 space-y-2 text-zinc-500">
              <FileText className="w-9 h-9 mx-auto opacity-30" />
              <p className="text-xs">
                Haz clic en <strong className="text-zinc-300">Transcribir clip con IA</strong>{" "}
                para ver todo lo que se dice en el video y cortar partes borrando texto.
              </p>
            </div>
          ) : (
            items.map((it) => (
              <button
                key={it.id}
                onClick={() => toggleItem(it.id)}
                className={`w-full text-left flex items-start gap-3 p-2.5 rounded-xl border transition cursor-pointer ${
                  it.keep
                    ? "bg-zinc-900/70 border-zinc-800 hover:border-cyan-500/40 text-zinc-100"
                    : "bg-rose-950/20 border-rose-500/30 text-zinc-500 line-through opacity-65"
                }`}
              >
                {it.keep ? (
                  <CheckSquare className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs leading-relaxed">{it.text}</p>
                  <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                    {it.sourceStart.toFixed(2)}s → {it.sourceEnd.toFixed(2)}s
                  </p>
                </div>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                    it.keep
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  {it.keep ? "Mantener" : "Cortar"}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="px-5 py-3 border-t border-zinc-800 flex items-center justify-between gap-2 bg-zinc-900/50">
          <span className="text-[11px] text-zinc-400">
            {items.length > 0
              ? `Manteniendo ${keptCount} de ${items.length} frases`
              : "Listo para transcribir"}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-3 py-1.5 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              onClick={() => handleApplyCuts(false)}
              disabled={keptCount === 0}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 px-3.5 py-1.5 rounded-lg cursor-pointer disabled:opacity-35"
            >
              <Scissors className="w-3.5 h-3.5 text-cyan-400" /> Aplicar cortes
            </button>
            <button
              onClick={() => handleApplyCuts(true)}
              disabled={keptCount === 0}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-3.5 py-1.5 rounded-lg cursor-pointer disabled:opacity-35"
            >
              <Sparkles className="w-3.5 h-3.5" /> Cortar + Subtítulos
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
