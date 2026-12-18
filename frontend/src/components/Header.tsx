import { useState } from "react";
import {
  Cloud,
  Download,
  Film,
  Save,
  Settings,
  Sparkles,
  Check,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { saveProjectToDrive } from "../services/api";
import { AspectRatio } from "../types/editor";

interface HeaderProps {
  onOpenSettings: () => void;
  onOpenRender: () => void;
}

export function Header({ onOpenSettings, onOpenRender }: HeaderProps) {
  const {
    projectName,
    setProjectName,
    aspectRatio,
    setAspectRatio,
    clips,
    connection,
    exportProjectPayload,
  } = useEditorStore();
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const handleSave = async () => {
    const payload = exportProjectPayload();
    if (connection.apiUrl) {
      setSaving(true);
      try {
        const res = await saveProjectToDrive(connection, projectName, payload);
        setSavedToast(`Guardado en Drive: ${res.name}`);
      } catch (err) {
        setSavedToast(
          err instanceof Error ? err.message : "Error guardando en Drive"
        );
      } finally {
        setSaving(false);
        setTimeout(() => setSavedToast(null), 3500);
      }
      return;
    }

    // Modo local: descarga el JSON del proyecto
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/\s+/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSavedToast("Proyecto .json descargado");
    setTimeout(() => setSavedToast(null), 2500);
  };

  const hasCloudClips = clips.some((c) => c.origin === "drive");

  return (
    <header className="h-14 border-b border-zinc-800 bg-zinc-950 px-4 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shrink-0">
          <Film className="w-4 h-4 text-white" />
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            className="bg-transparent text-sm font-semibold text-zinc-100 border border-transparent hover:border-zinc-700 focus:border-cyan-500 focus:bg-zinc-900 rounded px-2 py-1 outline-none w-44 sm:w-56 truncate"
            title="Nombre del proyecto"
          />
          <span
            className={`hidden md:inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full border ${
              connection.apiUrl
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : "bg-amber-500/10 text-amber-400 border-amber-500/30"
            }`}
          >
            <Cloud className="w-3 h-3" />
            {connection.apiUrl ? "Modal conectado" : "Modo prueba local"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {savedToast && (
          <span className="hidden lg:inline-flex items-center gap-1 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-md">
            <Check className="w-3.5 h-3.5" />
            {savedToast}
          </span>
        )}

        <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-xs">
          {(["16:9", "9:16", "1:1"] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              onClick={() => setAspectRatio(ratio)}
              className={`px-2 py-1 rounded-md transition cursor-pointer ${
                aspectRatio === ratio
                  ? "bg-zinc-800 text-cyan-400 font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title={`Formato ${ratio}`}
            >
              {ratio}
            </button>
          ))}
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-50"
          title={
            connection.apiUrl
              ? "Guardar proyecto JSON en Google Drive"
              : "Descargar proyecto JSON"
          }
        >
          {connection.apiUrl ? (
            <Save className="w-3.5 h-3.5" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">
            {saving ? "Guardando..." : "Guardar"}
          </span>
        </button>

        <button
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
          title="Configurar Modal.com y clave de acceso"
        >
          <Settings className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Modal</span>
        </button>

        <button
          onClick={onOpenRender}
          disabled={clips.length === 0}
          className="inline-flex items-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-3.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          title={
            hasCloudClips
              ? "Renderizar en alta calidad con GPU NVIDIA T4 y guardar en Google Drive"
              : "Conecta Modal y clips de Drive para renderizar en la nube"
          }
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Exportar GPU</span>
        </button>
      </div>
    </header>
  );
}
