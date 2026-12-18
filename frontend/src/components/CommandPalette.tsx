import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Bookmark,
  Grid,
  Layers,
  Magnet,
  Palette,
  Redo2,
  Scissors,
  Search,
  Sparkles,
  Type,
  Undo2,
  Wand2,
} from "lucide-react";
import { getClipAtTimelineTime, useEditorStore } from "../store/useEditorStore";
import { FilterPresetId } from "../types/editor";
import { FILTER_PRESETS } from "../utils/media";

interface CommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({
  onClose,
  onOpenRender,
  onOpenSettings,
}: {
  onClose: () => void;
  onOpenRender: () => void;
  onOpenSettings: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const store = useEditorStore();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const targetClipId = useMemo(() => {
    if (store.selectedClipId) return store.selectedClipId;
    const hit = getClipAtTimelineTime(store.clips, store.currentTime);
    return hit?.clip.id ?? store.clips[0]?.id ?? null;
  }, [store.selectedClipId, store.clips, store.currentTime]);

  const commands = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [
      {
        id: "split",
        label: "Dividir clip en el cabezal",
        category: "Edición",
        shortcut: "S",
        icon: <Scissors className="w-4 h-4 text-cyan-400" />,
        run: () => store.splitAtTime(),
      },
      {
        id: "extract-audio",
        label: "Extraer audio del clip seleccionado",
        category: "Audio",
        icon: <AudioLines className="w-4 h-4 text-emerald-400" />,
        run: () => targetClipId && store.extractAudioFromClip(targetClipId),
      },
      {
        id: "add-title",
        label: "Añadir Título de Impacto",
        category: "Texto",
        icon: <Type className="w-4 h-4 text-amber-400" />,
        run: () =>
          store.addTextOverlay(undefined, {
            text: "TÍTULO PRINCIPAL",
            fontSize: 72,
            position: "center",
            y: 45,
            bgOpacity: 0,
            animation: "pop",
          }),
      },
      {
        id: "add-sub",
        label: "Añadir Subtítulo Viral",
        category: "Texto",
        icon: <Type className="w-4 h-4 text-yellow-300" />,
        run: () =>
          store.addTextOverlay(undefined, {
            text: "Subtítulo llamativo aquí",
            fontSize: 52,
            color: "#FDE047",
            position: "bottom",
            y: 82,
            bgOpacity: 0.75,
            animation: "pop",
          }),
      },
      {
        id: "marker",
        label: "Insertar marcador en el cabezal",
        category: "Timeline",
        shortcut: "M",
        icon: <Bookmark className="w-4 h-4 text-cyan-400" />,
        run: () => store.addMarker(),
      },
      {
        id: "snap",
        label: store.snapEnabled ? "Desactivar Imán (Snapping)" : "Activar Imán (Snapping)",
        category: "Vista",
        icon: <Magnet className="w-4 h-4 text-cyan-300" />,
        run: () => store.setSnapEnabled(!store.snapEnabled),
      },
      {
        id: "guides",
        label: store.showSafeArea ? "Ocultar Guías de zona segura" : "Mostrar Guías de zona segura",
        category: "Vista",
        icon: <Grid className="w-4 h-4 text-zinc-300" />,
        run: () => store.setShowSafeArea(!store.showSafeArea),
      },
      {
        id: "layers",
        label: "Abrir panel de Capas (Layers)",
        category: "Paneles",
        icon: <Layers className="w-4 h-4 text-indigo-400" />,
        run: () => store.setActiveSidebarTab("layers"),
      },
      {
        id: "undo",
        label: "Deshacer último cambio",
        category: "Historial",
        shortcut: "Ctrl+Z",
        icon: <Undo2 className="w-4 h-4 text-zinc-300" />,
        run: () => store.undo(),
      },
      {
        id: "redo",
        label: "Rehacer cambio",
        category: "Historial",
        shortcut: "Ctrl+Y",
        icon: <Redo2 className="w-4 h-4 text-zinc-300" />,
        run: () => store.redo(),
      },
      {
        id: "export",
        label: "Exportar video en GPU (Modal.com)",
        category: "Exportar",
        icon: <Sparkles className="w-4 h-4 text-cyan-400" />,
        run: onOpenRender,
      },
      {
        id: "modal-settings",
        label: "Configurar conexión de Modal.com",
        category: "Ajustes",
        icon: <Wand2 className="w-4 h-4 text-indigo-400" />,
        run: onOpenSettings,
      },
    ];

    // Presets de color en el buscador rápido
    for (const key of Object.keys(FILTER_PRESETS) as FilterPresetId[]) {
      list.push({
        id: `filter-${key}`,
        label: `Aplicar filtro: ${FILTER_PRESETS[key].label}`,
        category: "Filtros",
        icon: <Palette className="w-4 h-4 text-amber-400" />,
        run: () => targetClipId && store.applyFilterPreset(targetClipId, key),
      });
    }

    return list;
  }, [store, targetClipId, onOpenRender, onOpenSettings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && filtered[activeIdx]) {
      e.preventDefault();
      filtered[activeIdx].run();
      onClose();
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg rounded-2xl border border-zinc-700/80 bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-800">
          <Search className="w-4 h-4 text-cyan-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar herramienta, filtro o acción... (ej. dividir, audio, cine)"
            className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none"
          />
          <kbd className="text-[10px] font-mono text-zinc-500 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="text-center py-8 text-xs text-zinc-500">
              No se encontraron herramientas para «{query}».
            </div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  cmd.run();
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition cursor-pointer ${
                  idx === activeIdx
                    ? "bg-cyan-500/15 text-zinc-100"
                    : "text-zinc-300 hover:bg-zinc-900"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {cmd.icon}
                  <span className="text-xs font-medium truncate">{cmd.label}</span>
                  <span className="text-[10px] text-zinc-500 bg-zinc-900 px-1.5 py-0.5 rounded">
                    {cmd.category}
                  </span>
                </div>
                {cmd.shortcut && (
                  <kbd className="text-[10px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded shrink-0">
                    {cmd.shortcut}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
