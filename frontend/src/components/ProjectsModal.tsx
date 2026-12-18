import { useEffect, useRef, useState } from "react";
import {
  Cloud,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  Upload,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  DriveProjectItem,
  fetchDriveFiles,
  fetchDriveProjects,
  loadDriveProject,
  saveProjectToDrive,
} from "../services/api";
import { TimelineProjectPayload } from "../types/editor";

function formatDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("es-PE", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ProjectsModal({
  onClose,
  onOpenSettings,
}: {
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const {
    connection,
    projectName,
    lastSavedAt,
    exportProjectPayload,
    restoreFromProjectPayload,
    resetProject,
    setSaveStatus,
  } = useEditorStore();

  const [projects, setProjects] = useState<DriveProjectItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingCloud, setSavingCloud] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const loadList = async () => {
    if (!connection.apiUrl || !connection.appSecret) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchDriveProjects(connection);
      setProjects(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron listar los proyectos de Drive."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCurrentToDrive = async () => {
    if (!connection.apiUrl || !connection.appSecret) {
      onClose();
      onOpenSettings();
      return;
    }
    setSavingCloud(true);
    setError(null);
    try {
      const payload = exportProjectPayload();
      const saved = await saveProjectToDrive(connection, projectName, payload);
      setSaveStatus("cloud-saved", Date.now());
      setMessage(`Proyecto «${saved.name}» guardado en Google Drive (03_Proyectos).`);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando en Google Drive.");
    } finally {
      setSavingCloud(false);
    }
  };

  const handleOpenDriveProject = async (proj: DriveProjectItem) => {
    setBusyId(proj.id);
    setError(null);
    try {
      const [payload, driveMedia] = await Promise.all([
        loadDriveProject(connection, proj.id),
        fetchDriveFiles(connection),
      ]);
      restoreFromProjectPayload(payload, driveMedia);
      setMessage(`Proyecto «${proj.name}» restaurado.`);
      setTimeout(onClose, 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando el proyecto.");
    } finally {
      setBusyId(null);
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<TimelineProjectPayload>;
      let driveMedia = undefined;
      if (connection.apiUrl && connection.appSecret) {
        driveMedia = await fetchDriveFiles(connection).catch(() => undefined);
      }
      restoreFromProjectPayload(parsed, driveMedia);
      onClose();
    } catch {
      setError("El archivo seleccionado no es un proyecto .json válido.");
    }
    e.target.value = "";
  };

  const handleNewProject = async () => {
    if (
      !window.confirm(
        "¿Empezar un proyecto nuevo vacío? (Tus proyectos guardados en Google Drive no se borran)."
      )
    ) {
      return;
    }
    await resetProject();
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Proyectos Guardados y Recuperación
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Estado de autoguardado local */}
        <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-zinc-100 truncate">
                Autoguardado local activo ({projectName})
              </p>
              <p className="text-[11px] text-zinc-400">
                {lastSavedAt
                  ? `Última copia local: ${new Date(lastSavedAt).toLocaleTimeString()}`
                  : "Tus ediciones y archivos se guardan solos al editar."}
              </p>
            </div>
          </div>
          <button
            onClick={handleNewProject}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 px-2.5 py-1.5 rounded-lg shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Nuevo
          </button>
        </div>

        {/* Acciones rápidas */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleSaveCurrentToDrive}
            disabled={savingCloud}
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 py-2 rounded-lg transition cursor-pointer disabled:opacity-50"
          >
            {savingCloud ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar actual en Drive
          </button>

          <button
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 py-2 rounded-lg transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            Abrir archivo .json
          </button>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
        </div>

        {message && (
          <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 p-2.5 rounded-lg">
            {message}
          </div>
        )}
        {error && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 p-2.5 rounded-lg">
            {error}
          </div>
        )}

        {/* Lista de proyectos en Google Drive (03_Proyectos) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-cyan-400" />
              Proyectos en Google Drive (03_Proyectos)
            </span>
            <button
              onClick={loadList}
              disabled={loading}
              className="text-[11px] text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
              Actualizar
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {!connection.apiUrl || !connection.appSecret ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 text-center space-y-2">
                <p className="text-xs text-zinc-400">
                  Conecta tu clave de Modal para guardar y retomar proyectos desde cualquier PC.
                </p>
                <button
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="text-xs font-semibold text-cyan-300 hover:underline cursor-pointer"
                >
                  Configurar clave de Modal →
                </button>
              </div>
            ) : loading ? (
              <div className="py-8 flex items-center justify-center text-xs text-zinc-400 gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                Cargando proyectos de Google Drive...
              </div>
            ) : projects.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-center text-xs text-zinc-500">
                Aún no has guardado proyectos en Drive. Pulsa{" "}
                <strong className="text-zinc-300">Guardar actual en Drive</strong> para guardar tu
                primera edición en la nube.
              </div>
            ) : (
              projects.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 px-3 py-2.5 transition"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-100 truncate">
                      {p.name.replace(/\.json$/i, "")}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      Actualizado: {formatDate(p.modifiedTime)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleOpenDriveProject(p)}
                    disabled={busyId === p.id}
                    className="inline-flex items-center gap-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 px-3 py-1.5 rounded-lg shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {busyId === p.id && <Loader2 className="w-3 h-3 animate-spin" />}
                    Continuar
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
