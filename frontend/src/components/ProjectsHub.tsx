import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Cloud,
  CloudUpload,
  Copy,
  Edit3,
  Film,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteLocalProject,
  listLocalProjects,
  SavedProjectRecord,
  saveLocalProject,
  updateLocalProjectMeta,
} from "../storage/localDb";
import {
  DriveProjectItem,
  fetchDriveFiles,
  fetchDriveProjects,
  loadDriveProject,
  saveProjectToDrive,
} from "../services/api";
import { useEditorStore } from "../store/useEditorStore";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { AspectRatio } from "../types/editor";
import { VieaLogo } from "./VieaLogo";

const DEFAULT_FOLDERS = [
  "General",
  "YouTube",
  "Shorts / Reels",
  "Manga / Anime",
  "Personal",
];

const CUSTOM_FOLDERS_KEY = "viea_custom_folders_v1";

function loadCustomFolders(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDERS_KEY);
    if (raw) return JSON.parse(raw) as string[];
  } catch {
    // ignore
  }
  return [];
}

function saveCustomFolders(folders: string[]): void {
  try {
    localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // ignore
  }
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

interface UnifiedProject {
  key: string;
  localId?: string;
  driveFileId?: string;
  name: string;
  folder: string;
  aspectRatio: AspectRatio;
  thumbnail?: string;
  duration: number;
  clipCount: number;
  updatedAt: number;
  source: "both" | "local" | "drive";
  localRecord?: SavedProjectRecord;
}

export function ProjectsHub({
  onEnterEditor,
  onOpenSettings,
  onLockSession,
}: {
  onEnterEditor: () => void;
  onOpenSettings: () => void;
  onLockSession: () => void;
}) {
  const {
    connection,
    openLocalProjectById,
    createNewProject,
    restoreFromProjectPayload,
    setDriveProjectId,
    persistNowToIndexedDb,
    exportProjectPayload,
  } = useEditorStore();
  const { theme, setTheme } = usePreferencesStore();

  const [localProjects, setLocalProjects] = useState<SavedProjectRecord[]>([]);
  const [driveProjects, setDriveProjects] = useState<DriveProjectItem[]>([]);
  const [customFolders, setCustomFolders] = useState<string[]>(loadCustomFolders);
  const [activeFolder, setActiveFolder] = useState<string>("__all__");
  const [sourceFilter, setSourceFilter] = useState<"all" | "cloud" | "local">("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modal Nuevo Proyecto
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newFolder, setNewFolder] = useState("General");
  const [newRatio, setNewRatio] = useState<AspectRatio>("16:9");

  // Renombrar proyecto
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  // Nueva carpeta rápida
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState("");

  const hasCloud = Boolean(connection.apiUrl && connection.appSecret);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const allFolders = useMemo(() => {
    const set = new Set([...DEFAULT_FOLDERS, ...customFolders]);
    for (const p of localProjects) {
      if (p.folder) set.add(p.folder);
    }
    return Array.from(set);
  }, [customFolders, localProjects]);

  const refreshAll = async () => {
    setLoading(true);
    try {
      const locals = await listLocalProjects();
      setLocalProjects(locals);
      if (hasCloud) {
        try {
          const drives = await fetchDriveProjects(connection);
          setDriveProjects(drives);
        } catch {
          // sigue funcionando con los locales
        }
      } else {
        setDriveProjects([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection.apiUrl, connection.appSecret]);

  // Unificar proyectos Locales (IndexedDB) + Nube (Google Drive 03_Proyectos) sin duplicados
  const unifiedProjects = useMemo<UnifiedProject[]>(() => {
    const list: UnifiedProject[] = [];
    const matchedDriveIds = new Set<string>();
    const matchedDriveNames = new Set<string>();

    for (const loc of localProjects) {
      const cleanLocalName = loc.projectName.trim().toLowerCase();
      const matchingDrive = driveProjects.find(
        (d) =>
          (loc.driveFileId && d.id === loc.driveFileId) ||
          d.name.replace(/\.json$/i, "").trim().toLowerCase() === cleanLocalName
      );
      if (matchingDrive) {
        matchedDriveIds.add(matchingDrive.id);
        matchedDriveNames.add(matchingDrive.name.toLowerCase());
      }
      list.push({
        key: `loc_${loc.id}`,
        localId: loc.id,
        driveFileId: matchingDrive?.id || loc.driveFileId || undefined,
        name: loc.projectName,
        folder: loc.folder || "General",
        aspectRatio: loc.aspectRatio || "16:9",
        thumbnail: loc.thumbnail,
        duration: loc.duration || 0,
        clipCount: loc.clipCount || 0,
        updatedAt: Math.max(
          loc.updatedAt || 0,
          matchingDrive?.modifiedTime ? Date.parse(matchingDrive.modifiedTime) : 0
        ),
        source: matchingDrive || loc.cloudSynced ? "both" : "local",
        localRecord: loc,
      });
    }

    for (const drv of driveProjects) {
      if (matchedDriveIds.has(drv.id) || matchedDriveNames.has(drv.name.toLowerCase())) {
        continue;
      }
      list.push({
        key: `drv_${drv.id}`,
        driveFileId: drv.id,
        name: drv.name.replace(/\.json$/i, ""),
        folder: "General",
        aspectRatio: "16:9",
        duration: 0,
        clipCount: 0,
        updatedAt: drv.modifiedTime ? Date.parse(drv.modifiedTime) : 0,
        source: "drive",
      });
    }

    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  }, [localProjects, driveProjects]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedProjects.filter((p) => {
      if (activeFolder !== "__all__" && p.folder !== activeFolder) return false;
      if (sourceFilter === "cloud" && p.source === "local") return false;
      if (sourceFilter === "local" && p.source === "drive") return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.folder.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [unifiedProjects, activeFolder, sourceFilter, search]);

  const handleOpenProject = async (proj: UnifiedProject) => {
    setBusyKey(proj.key);
    try {
      if (proj.localId) {
        const ok = await openLocalProjectById(proj.localId);
        if (ok) {
          if (proj.driveFileId) setDriveProjectId(proj.driveFileId);
          onEnterEditor();
          return;
        }
      }
      if (proj.driveFileId && hasCloud) {
        const [driveAssets, payload] = await Promise.all([
          fetchDriveFiles(connection),
          loadDriveProject(connection, proj.driveFileId),
        ]);
        restoreFromProjectPayload(payload, driveAssets);
        setDriveProjectId(proj.driveFileId);
        await persistNowToIndexedDb();
        onEnterEditor();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "No se pudo abrir el proyecto.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newName.trim() || `Edición ${unifiedProjects.length + 1}`;
    await createNewProject({
      name: title,
      folder: newFolder,
      aspectRatio: newRatio,
    });
    setNewModalOpen(false);
    setNewName("");
    onEnterEditor();
  };

  const handleSyncToDrive = async (proj: UnifiedProject) => {
    if (!hasCloud) {
      showToast("Conecta tu clave de Modal en Ajustes para subir a Drive.");
      onOpenSettings();
      return;
    }
    if (!proj.localId) return;
    setBusyKey(proj.key);
    try {
      await openLocalProjectById(proj.localId);
      const payload = exportProjectPayload();
      const saved = await saveProjectToDrive(connection, proj.name, payload);
      await updateLocalProjectMeta(proj.localId, {
        driveFileId: saved.id,
        cloudSynced: true,
      });
      showToast(`«${proj.name}» respaldado en Google Drive. Ya puedes abrirlo desde cualquier PC.`);
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error subiendo a Drive.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDuplicate = async (proj: UnifiedProject) => {
    if (!proj.localRecord) return;
    const copyId = `proj_${crypto.randomUUID().slice(0, 8)}`;
    const copyName = `${proj.name} (Copia)`;
    const now = Date.now();
    await saveLocalProject({
      ...proj.localRecord,
      id: copyId,
      projectName: copyName,
      updatedAt: now,
      driveFileId: null,
      cloudSynced: false,
      snapshot: {
        ...proj.localRecord.snapshot,
        projectId: copyId,
        projectName: copyName,
        driveProjectId: null,
        updatedAt: now,
      },
    });
    showToast(`Copia «${copyName}» creada.`);
    await refreshAll();
  };

  const handleDelete = async (proj: UnifiedProject) => {
    if (!proj.localId) {
      showToast("Los archivos solo en Drive se borran desde tu carpeta 03_Proyectos en Google Drive.");
      return;
    }
    if (!window.confirm(`¿Eliminar la edición local «${proj.name}»?`)) return;
    await deleteLocalProject(proj.localId);
    showToast(`Proyecto «${proj.name}» eliminado.`);
    await refreshAll();
  };

  const handleMoveFolder = async (proj: UnifiedProject, folder: string) => {
    if (!proj.localId) return;
    await updateLocalProjectMeta(proj.localId, { folder });
    await refreshAll();
    showToast(`Movido a carpeta «${folder}».`);
  };

  const handleFinishRename = async (projId: string) => {
    const clean = renameText.trim();
    setRenamingId(null);
    if (!clean) return;
    await updateLocalProjectMeta(projId, { projectName: clean });
    await refreshAll();
  };

  const handleAddFolder = () => {
    const clean = newFolderInput.trim();
    if (!clean) return;
    if (!allFolders.includes(clean)) {
      const next = [...customFolders, clean];
      setCustomFolders(next);
      saveCustomFolders(next);
    }
    setActiveFolder(clean);
    setNewFolderInput("");
    setAddingFolder(false);
  };

  return (
    <div className="h-screen w-screen bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden">
      {/* Cabecera del Hub VIEA */}
      <header className="h-16 border-b border-zinc-800/90 bg-[#09090c] px-5 flex items-center justify-between gap-4 shrink-0">
        <VieaLogo size="md" subtitle="Mis Ediciones" />

        {/* Buscador */}
        <div className="flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar edición por nombre o carpeta..."
            className="w-full bg-zinc-900 border border-zinc-800 focus:border-cyan-400 rounded-xl pl-10 pr-4 py-2 text-xs text-zinc-100 outline-none transition"
          />
        </div>

        {/* Acciones de cabecera */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-2 rounded-xl transition cursor-pointer"
            title="Cambiar entre modo blanco y modo negro"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-400" />
            )}
            <span className="hidden lg:inline">
              {theme === "dark" ? "Claro" : "Oscuro"}
            </span>
          </button>

          <button
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-2 rounded-xl transition cursor-pointer"
            title="Personalizar tema, letra y nube"
          >
            <Settings className="w-4 h-4 text-cyan-400" />
            <span className="hidden md:inline">Ajustes</span>
          </button>

          <button
            onClick={onLockSession}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-3 py-2 rounded-xl transition cursor-pointer"
            title="Bloquear pantalla y pedir clave al volver"
          >
            <Lock className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden xl:inline">Bloquear</span>
          </button>

          <button
            onClick={() => setNewModalOpen(true)}
            className="viea-btn-primary inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Proyecto</span>
          </button>
        </div>
      </header>

      {/* Cuerpo principal: Sidebar Carpetas + Grid de Proyectos */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Panel lateral de organización */}
        <aside className="w-60 border-r border-zinc-800/90 bg-[#0c0c0f] p-4 flex flex-col gap-5 shrink-0 overflow-y-auto hidden md:flex">
          <div className="space-y-1">
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Carpetas
              </span>
              <button
                onClick={() => setAddingFolder((v) => !v)}
                className="text-zinc-400 hover:text-cyan-400 cursor-pointer"
                title="Crear nueva carpeta"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {addingFolder && (
              <div className="flex items-center gap-1 px-1 mb-2">
                <input
                  value={newFolderInput}
                  onChange={(e) => setNewFolderInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddFolder()}
                  placeholder="Nombre carpeta..."
                  autoFocus
                  className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-zinc-100 outline-none"
                />
                <button
                  onClick={handleAddFolder}
                  className="p-1.5 rounded-lg bg-cyan-500 text-zinc-950 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              onClick={() => setActiveFolder("__all__")}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                activeFolder === "__all__"
                  ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                  : "text-zinc-300 hover:bg-zinc-900 border border-transparent"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Film className="w-4 h-4" />
                Todas las ediciones
              </span>
              <span className="text-[10px] font-mono opacity-75">
                {unifiedProjects.length}
              </span>
            </button>

            {allFolders.map((folder) => {
              const count = unifiedProjects.filter((p) => p.folder === folder).length;
              return (
                <button
                  key={folder}
                  onClick={() => setActiveFolder(folder)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                    activeFolder === folder
                      ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Folder className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{folder}</span>
                  </span>
                  <span className="text-[10px] font-mono opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 pt-4 border-t border-zinc-800/80">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 px-2">
              Ubicación
            </span>
            {(
              [
                ["all", "Todos los proyectos", Film],
                ["cloud", "En Google Drive (Nube)", Cloud],
                ["local", "Guardados en este PC", HardDrive],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setSourceFilter(id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                  sourceFilter === id
                    ? "bg-zinc-800 text-zinc-100 font-semibold"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-cyan-400" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="mt-auto rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-1.5 text-[11px] text-zinc-400">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
              <span>{hasCloud ? "Nube Drive activa" : "Modo solo local"}</span>
            </div>
            <p className="leading-relaxed">
              {hasCloud
                ? "Respalda tus proyectos en Drive para continuar editando y exportar desde cualquier computadora."
                : "Conecta tu clave de Modal en Ajustes para sincronizar tus ediciones en Google Drive."}
            </p>
          </div>
        </aside>

        {/* Área principal de proyectos */}
        <main className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
          {/* Título + filtros rápidos + vista */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-zinc-100">
                {activeFolder === "__all__" ? "Mis Ediciones" : `Carpeta: ${activeFolder}`}
              </h1>
              <p className="text-xs text-zinc-400">
                {filteredProjects.length} proyecto(s) de edición listo(s) para continuar o
                exportar
              </p>
            </div>

            <div className="flex items-center gap-2">
              {toast && (
                <span className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 rounded-xl">
                  {toast}
                </span>
              )}

              <button
                onClick={refreshAll}
                disabled={loading}
                className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-3 py-1.5 rounded-xl cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                <span>Actualizar</span>
              </button>

              <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-xl p-0.5">
                <button
                  onClick={() => setViewMode("grid")}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    viewMode === "grid"
                      ? "bg-zinc-800 text-cyan-400"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  title="Vista en tarjetas"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setViewMode("list")}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    viewMode === "list"
                      ? "bg-zinc-800 text-cyan-400"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  title="Vista en lista"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Contenido */}
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-400">
              <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
              <p className="text-xs">Cargando tus proyectos guardados...</p>
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/30 py-16 px-6 text-center space-y-4 max-w-xl mx-auto mt-6">
              <div className="flex justify-center">
                <VieaLogo size="lg" showWordmark={false} />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-zinc-100">
                  Aún no hay ediciones en esta vista
                </h2>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                  Crea tu primer proyecto de video en VIEA. Todo lo que edites se guardará
                  aquí automáticamente para que puedas continuar cuando quieras.
                </p>
              </div>
              <button
                onClick={() => setNewModalOpen(true)}
                className="viea-btn-primary inline-flex items-center gap-2 text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer shadow-md"
              >
                <Plus className="w-4 h-4" />
                <span>Crear mi primer proyecto</span>
              </button>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredProjects.map((proj) => {
                const isBusy = busyKey === proj.key;
                const isRenaming = renamingId === proj.localId;
                return (
                  <article
                    key={proj.key}
                    className="group rounded-2xl border border-zinc-800/90 hover:border-cyan-500/50 bg-zinc-900/50 overflow-hidden flex flex-col transition shadow-sm"
                  >
                    {/* Miniatura */}
                    <div
                      onClick={() => !isBusy && handleOpenProject(proj)}
                      className="aspect-video viea-stage-dark bg-zinc-950 relative overflow-hidden cursor-pointer flex items-center justify-center"
                    >
                      {proj.thumbnail ? (
                        <img
                          src={proj.thumbnail}
                          alt={proj.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-zinc-500">
                          <Film className="w-8 h-8 opacity-40" />
                          <span className="text-[10px] font-mono uppercase">
                            {proj.source === "drive" ? "Proyecto en Drive" : "Sin clips aún"}
                          </span>
                        </div>
                      )}

                      {/* Overlay botón play al pasar el mouse */}
                      <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                        <span className="viea-keep-white inline-flex items-center gap-1.5 bg-cyan-500 text-zinc-950 font-bold text-xs px-3.5 py-2 rounded-xl shadow-lg">
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current" />
                          )}
                          Continuar
                        </span>
                      </div>

                      {/* Badges */}
                      <span className="viea-keep-white absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-white font-mono text-[10px] font-semibold">
                        {proj.aspectRatio}
                      </span>
                      {proj.duration > 0 && (
                        <span className="viea-keep-white absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/80 text-white font-mono text-[10px]">
                          {formatDuration(proj.duration)}
                        </span>
                      )}
                      <span
                        className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          proj.source === "both"
                            ? "bg-emerald-500/85 text-zinc-950"
                            : proj.source === "drive"
                              ? "bg-cyan-500/85 text-zinc-950"
                              : "bg-zinc-800/90 text-zinc-200"
                        }`}
                      >
                        {proj.source === "local" ? (
                          <>
                            <HardDrive className="w-2.5 h-2.5" /> Local
                          </>
                        ) : (
                          <>
                            <Cloud className="w-2.5 h-2.5" />{" "}
                            {proj.source === "both" ? "Nube + Local" : "En Drive"}
                          </>
                        )}
                      </span>
                    </div>

                    {/* Detalles */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        {isRenaming && proj.localId ? (
                          <div className="flex items-center gap-1">
                            <input
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              onKeyDown={(e) =>
                                e.key === "Enter" && handleFinishRename(proj.localId!)
                              }
                              autoFocus
                              className="flex-1 min-w-0 bg-zinc-950 border border-cyan-400 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none"
                            />
                            <button
                              onClick={() => handleFinishRename(proj.localId!)}
                              className="p-1 rounded bg-cyan-500 text-zinc-950 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-bold text-zinc-100 truncate">
                              {proj.name}
                            </h3>
                            {proj.localId && (
                              <button
                                onClick={() => {
                                  setRenamingId(proj.localId!);
                                  setRenameText(proj.name);
                                }}
                                className="text-zinc-500 hover:text-cyan-400 cursor-pointer shrink-0"
                                title="Renombrar proyecto"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {proj.updatedAt
                              ? new Date(proj.updatedAt).toLocaleDateString()
                              : "Reciente"}
                          </span>

                          {proj.localId ? (
                            <select
                              value={proj.folder}
                              onChange={(e) => handleMoveFolder(proj, e.target.value)}
                              className="bg-zinc-950 border border-zinc-800 rounded-md px-1.5 py-0.5 text-[10px] text-zinc-300 outline-none cursor-pointer"
                              title="Cambiar carpeta del proyecto"
                            >
                              {allFolders.map((f) => (
                                <option key={f} value={f}>
                                  {f}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[10px] text-zinc-500">{proj.folder}</span>
                          )}
                        </div>
                      </div>

                      {/* Botones de acción */}
                      <div className="flex items-center gap-1.5 pt-2 border-t border-zinc-800/70">
                        <button
                          onClick={() => handleOpenProject(proj)}
                          disabled={isBusy}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>Abrir</span>
                        </button>

                        {proj.localId && proj.source === "local" && (
                          <button
                            onClick={() => handleSyncToDrive(proj)}
                            disabled={isBusy}
                            className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 cursor-pointer"
                            title="Subir edición a Google Drive para continuar desde otro dispositivo"
                          >
                            <CloudUpload className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {proj.localId && (
                          <>
                            <button
                              onClick={() => handleDuplicate(proj)}
                              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                              title="Duplicar edición"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(proj)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 cursor-pointer"
                              title="Eliminar edición local"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* Vista en lista compacta */
            <div className="space-y-2">
              {filteredProjects.map((proj) => {
                const isBusy = busyKey === proj.key;
                return (
                  <div
                    key={proj.key}
                    className="flex items-center justify-between gap-4 p-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 hover:border-cyan-500/40 transition"
                  >
                    <div
                      onClick={() => !isBusy && handleOpenProject(proj)}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="w-20 h-12 rounded-lg viea-stage-dark bg-zinc-950 overflow-hidden shrink-0 flex items-center justify-center">
                        {proj.thumbnail ? (
                          <img
                            src={proj.thumbnail}
                            alt={proj.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-zinc-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-zinc-100 truncate">
                          {proj.name}
                        </h3>
                        <p className="text-[11px] text-zinc-400">
                          {proj.folder} · {proj.aspectRatio} ·{" "}
                          {proj.duration > 0 ? formatDuration(proj.duration) : "Drive"} ·{" "}
                          {proj.updatedAt
                            ? new Date(proj.updatedAt).toLocaleDateString()
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleOpenProject(proj)}
                        disabled={isBusy}
                        className="viea-btn-primary text-xs font-bold px-3.5 py-1.5 rounded-lg cursor-pointer"
                      >
                        {isBusy ? "Abriendo..." : "Continuar"}
                      </button>
                      {proj.localId && (
                        <button
                          onClick={() => handleDelete(proj)}
                          className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Modal Crear Nuevo Proyecto */}
      {newModalOpen && (
        <div
          onClick={() => setNewModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateNew}
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-cyan-400" />
                <h2 className="text-base font-bold text-zinc-100">
                  Nuevo Proyecto en VIEA
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-300">
                  Nombre de la edición
                </span>
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Resumen Manga Cap. 12"
                  className="w-full bg-zinc-900 border border-zinc-800 focus:border-cyan-400 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-300">Carpeta</span>
                <select
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-100 outline-none"
                >
                  {allFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-zinc-300">
                  Formato de pantalla
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "16:9", label: "16:9", desc: "YouTube / PC" },
                      { id: "9:16", label: "9:16", desc: "TikTok / Reels" },
                      { id: "1:1", label: "1:1", desc: "Cuadrado" },
                    ] as Array<{ id: AspectRatio; label: string; desc: string }>
                  ).map((fmt) => (
                    <button
                      type="button"
                      key={fmt.id}
                      onClick={() => setNewRatio(fmt.id)}
                      className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                        newRatio === fmt.id
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                          : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      <div className="text-sm font-bold">{fmt.label}</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5">{fmt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-4 py-2 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="viea-btn-primary text-xs font-bold px-5 py-2 rounded-xl cursor-pointer shadow-md"
              >
                Crear y abrir editor
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
