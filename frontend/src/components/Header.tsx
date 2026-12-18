import { useState } from "react";
import {
  ArrowLeft,
  Check,
  Cloud,
  Download,
  Loader2,
  Redo2,
  Save,
  Search,
  Settings,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { saveProjectToDrive } from "../services/api";
import { updateLocalProjectMeta } from "../storage/localDb";
import { AspectRatio } from "../types/editor";
import { VieaLogo } from "./VieaLogo";

interface HeaderProps {
  onBackToHub: () => void;
  onOpenSettings: () => void;
  onOpenRender: () => void;
  onOpenCommands: () => void;
}

export function Header({
  onBackToHub,
  onOpenSettings,
  onOpenRender,
  onOpenCommands,
}: HeaderProps) {
  const {
    currentProjectId,
    projectName,
    setProjectName,
    setDriveProjectId,
    aspectRatio,
    setAspectRatio,
    clips,
    audioClips,
    past,
    future,
    undo,
    redo,
    connection,
    saveStatus,
    lastSavedAt,
    setSaveStatus,
    persistNowToIndexedDb,
    exportProjectPayload,
  } = useEditorStore();
  const { autoSyncDriveOnExit } = usePreferencesStore();

  const [saving, setSaving] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 3000);
  };

  const handleSave = async () => {
    await persistNowToIndexedDb();
    const payload = exportProjectPayload();

    if (connection.apiUrl && connection.appSecret) {
      setSaving(true);
      try {
        const res = await saveProjectToDrive(connection, projectName, payload);
        setDriveProjectId(res.id);
        await updateLocalProjectMeta(currentProjectId, {
          driveFileId: res.id,
          cloudSynced: true,
        });
        setSaveStatus("cloud-saved", Date.now());
        showToast(`Guardado en Drive: ${res.name}`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Guardado local OK (error en Drive)"
        );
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
    showToast("Guardado local + respaldo .json");
  };

  const handleBackToHub = async () => {
    setExiting(true);
    try {
      await persistNowToIndexedDb();
      if (
        autoSyncDriveOnExit &&
        connection.apiUrl &&
        connection.appSecret &&
        (clips.length > 0 || audioClips.length > 0)
      ) {
        try {
          const payload = exportProjectPayload();
          const res = await saveProjectToDrive(connection, projectName, payload);
          setDriveProjectId(res.id);
          await updateLocalProjectMeta(currentProjectId, {
            driveFileId: res.id,
            cloudSynced: true,
          });
        } catch {
          // sigue guardado localmente en IndexedDB
        }
      }
    } finally {
      setExiting(false);
      onBackToHub();
    }
  };

  const timeLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <header className="h-13 border-b border-zinc-800/90 bg-[#09090c] px-3 flex items-center justify-between gap-2.5 shrink-0 select-none">
      {/* Izquierda: Volver a Mis Ediciones + Logo VIEA + Nombre + Guardar */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={handleBackToHub}
          disabled={exiting}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer shrink-0"
          title="Guardar y volver al panel de Mis Ediciones"
        >
          {exiting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
          ) : (
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
          )}
          <span className="hidden sm:inline">Mis Ediciones</span>
        </button>

        <div className="hidden md:block">
          <VieaLogo size="sm" showWordmark={true} />
        </div>

        <input
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          className="bg-transparent text-xs font-semibold text-zinc-100 border border-transparent hover:border-zinc-700 focus:border-cyan-500 focus:bg-zinc-900 rounded-md px-2 py-1 outline-none w-32 sm:w-44 truncate"
          title="Nombre de esta edición"
        />

        {/* Indicador en vivo de autoguardado */}
        <span
          className={`hidden xl:inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border shrink-0 ${
            saveStatus === "saving"
              ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
              : saveStatus === "cloud-saved"
                ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-300"
                : saveStatus === "saved"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-zinc-900 border-zinc-800 text-zinc-500"
          }`}
        >
          {saveStatus === "saving" ? (
            <>
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
              Guardando...
            </>
          ) : saveStatus === "cloud-saved" ? (
            <>
              <Cloud className="w-3 h-3" />
              Drive {timeLabel}
            </>
          ) : saveStatus === "saved" ? (
            <>
              <Check className="w-3 h-3" />
              Guardado {timeLabel}
            </>
          ) : (
            "Listo"
          )}
        </span>

        <button
          onClick={handleSave}
          disabled={saving}
          className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-50"
          title="Guardar edición actual en Google Drive (03_Proyectos)"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
          ) : connection.apiUrl && connection.appSecret ? (
            <Save className="w-3.5 h-3.5 text-cyan-400" />
          ) : (
            <Download className="w-3.5 h-3.5 text-cyan-400" />
          )}
          <span>{saving ? "Guardando..." : "Guardar"}</span>
        </button>
      </div>

      {/* Centro: Historial + Ctrl+K + Formato */}
      <div className="flex items-center gap-1.5">
        <div className="hidden md:flex items-center gap-1">
          <button
            onClick={undo}
            disabled={past.length === 0}
            className="inline-flex items-center gap-1 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-35"
            title="Deshacer (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Deshacer</span>
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="inline-flex items-center gap-1 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-35"
            title="Rehacer (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Rehacer</span>
          </button>
        </div>

        <button
          onClick={onOpenCommands}
          className="inline-flex items-center gap-1.5 text-[11px] bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
          title="Buscar herramienta o filtro (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 text-cyan-400" />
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

      {/* Derecha: Ajustes + Exportar */}
      <div className="flex items-center gap-1.5">
        {savedToast && (
          <span className="hidden 2xl:inline-flex items-center gap-1 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
            <Check className="w-3 h-3" />
            {savedToast}
          </span>
        )}

        <button
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
          title="Ajustes visuales (Modo Blanco/Negro, tamaño de letra) y Nube"
        >
          <Settings className="w-3.5 h-3.5 text-cyan-400" />
          <span>Ajustes</span>
          {connection.apiUrl && connection.appSecret && (
            <span className="w-2 h-2 rounded-full bg-emerald-400" title="Nube conectada" />
          )}
        </button>

        <button
          onClick={onOpenRender}
          disabled={clips.length === 0 && audioClips.length === 0}
          className="viea-btn-primary inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
}
