import { useRef, useState } from "react";
import {
  Check,
  Cloud,
  Download,
  Film,
  FolderOpen,
  Redo2,
  Save,
  Search,
  Settings,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { saveProjectToDrive } from "../services/api";
import { AspectRatio, TimelineProjectPayload } from "../types/editor";

interface HeaderProps {
  onOpenSettings: () => void;
  onOpenRender: () => void;
  onOpenCommands: () => void;
}

export function Header({
  onOpenSettings,
  onOpenRender,
  onOpenCommands,
}: HeaderProps) {
  const {
    projectName,
    setProjectName,
    aspectRatio,
    setAspectRatio,
    clips,
    past,
    future,
    undo,
    redo,
    connection,
    exportProjectPayload,
    importProjectMetadata,
  } = useEditorStore();

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 3000);
  };

  const handleSave = async () => {
    const payload = exportProjectPayload();
    if (connection.apiUrl) {
      setSaving(true);
      try {
        const res = await saveProjectToDrive(connection, projectName, payload);
        showToast(`Guardado en Drive: ${res.name}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error guardando");
      } finally {
        setSaving(false);
      }
      return;
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/\s+/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Proyecto .json descargado");
  };

  const handleOpenJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<TimelineProjectPayload>;
      importProjectMetadata(parsed);
      showToast(`Proyecto cargado: ${parsed.projectName || file.name}`);
    } catch {
      showToast("Archivo JSON inválido");
    }
    e.target.value = "";
  };

  return (
    <header className="h-13 border-b border-zinc-800/90 bg-[#09090c] px-3 flex items-center justify-between gap-3 shrink-0 select-none">
      {/* Izquierda: Identidad + Proyecto + Archivo */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-md">
          <Film className="w-4 h-4 text-white" />
        </div>

        <input
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          className="bg-transparent text-xs font-semibold text-zinc-100 border border-transparent hover:border-zinc-700 focus:border-cyan-500 focus:bg-zinc-900 rounded-md px-2 py-1 outline-none w-36 sm:w-44 truncate"
          title="Nombre del proyecto"
        />

        <div className="hidden sm:flex items-center gap-1 border-l border-zinc-800 pl-2">
          <button
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
            title="Abrir proyecto JSON guardado"
          >
            <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
            <span>Abrir</span>
          </button>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleOpenJson}
            className="hidden"
          />

          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-50"
          >
            {connection.apiUrl ? (
              <Save className="w-3.5 h-3.5 text-cyan-400" />
            ) : (
              <Download className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span>{saving ? "Guardando..." : "Guardar"}</span>
          </button>
        </div>
      </div>

      {/* Centro: Historial + Comandos Ctrl+K + Formato */}
      <div className="flex items-center gap-2">
        <div className="hidden md:flex items-center gap-1">
          <button
            onClick={undo}
            disabled={past.length === 0}
            className="inline-flex items-center gap-1 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-35"
            title="Deshacer (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Deshacer</span>
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="inline-flex items-center gap-1 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-35"
            title="Rehacer (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Rehacer</span>
          </button>
        </div>

        <button
          onClick={onOpenCommands}
          className="inline-flex items-center gap-2 text-[11px] bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
          title="Buscar cualquier herramienta o filtro (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden lg:inline">Buscar herramienta</span>
          <kbd className="text-[10px] font-mono text-zinc-400 bg-zinc-950 border border-zinc-800 px-1.5 py-0.5 rounded">
            Ctrl K
          </kbd>
        </button>

        <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
          {(["16:9", "9:16", "1:1"] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              onClick={() => setAspectRatio(ratio)}
              className={`px-2 py-1 rounded-md transition cursor-pointer ${
                aspectRatio === ratio
                  ? "bg-zinc-800 text-cyan-300 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>

      {/* Derecha: Estado + Modal + Exportar */}
      <div className="flex items-center gap-1.5">
        {savedToast && (
          <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
            <Check className="w-3 h-3" />
            {savedToast}
          </span>
        )}

        <button
          onClick={onOpenSettings}
          className={`inline-flex items-center gap-1.5 text-[11px] font-medium border px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
            connection.apiUrl
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20"
              : "bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800"
          }`}
          title="Configurar servidor Modal.com y Google Drive"
        >
          {connection.apiUrl ? (
            <Cloud className="w-3.5 h-3.5" />
          ) : (
            <Settings className="w-3.5 h-3.5 text-zinc-400" />
          )}
          <span>{connection.apiUrl ? "Modal OK" : "Conectar Modal"}</span>
        </button>

        <button
          onClick={onOpenRender}
          disabled={clips.length === 0}
          className="inline-flex items-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-3.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Exportar GPU</span>
        </button>
      </div>
    </header>
  );
}
