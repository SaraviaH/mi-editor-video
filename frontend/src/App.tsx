import { useEffect, useState } from "react";
import { UploadCloud } from "lucide-react";
import { Header } from "./components/Header";
import { LeftRail } from "./components/LeftRail";
import { LeftPanel } from "./components/LeftPanel";
import { VideoPreview } from "./components/VideoPreview";
import { Timeline } from "./components/Timeline";
import { SettingsModal } from "./components/SettingsModal";
import { RenderModal } from "./components/RenderModal";
import { CommandPalette } from "./components/CommandPalette";
import {
  AuthGate,
  clearSessionUnlocked,
  isSessionUnlocked,
} from "./components/AuthGate";
import { ProjectsHub } from "./components/ProjectsHub";
import { GeneratedVideosView } from "./components/GeneratedVideosView";
import { useEditorStore } from "./store/useEditorStore";
import { importMediaFileWithPersistence } from "./utils/cloudSync";

type AppView = "hub" | "editor";

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isSessionUnlocked());
  const [view, setView] = useState<AppView>("hub");
  const [editorSection, setEditorSection] = useState<"edit" | "videos">("edit");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renderOpen, setRenderOpen] = useState(false);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [globalDragging, setGlobalDragging] = useState(false);

  const openSettings = () => {
    setSettingsOpen(true);
  };

  const handleLockSession = () => {
    clearSessionUnlocked();
    setView("hub");
    setUnlocked(false);
  };

  // 1. Autoguardado automático en IndexedDB cuando el usuario está dentro del editor
  useEffect(() => {
    if (!unlocked || view !== "editor") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = useEditorStore.subscribe((state, prev) => {
      if (!state.hydrated) return;
      const changed =
        state.projectName !== prev.projectName ||
        state.projectFolder !== prev.projectFolder ||
        state.aspectRatio !== prev.aspectRatio ||
        state.autoDucking !== prev.autoDucking ||
        state.assets !== prev.assets ||
        state.clips !== prev.clips ||
        state.overlayVideos !== prev.overlayVideos ||
        state.audioClips !== prev.audioClips ||
        state.imageOverlays !== prev.imageOverlays ||
        state.overlays !== prev.overlays ||
        state.markers !== prev.markers ||
        state.tracks !== prev.tracks;

      if (!changed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        useEditorStore.getState().persistNowToIndexedDb();
      }, 700);
    });

    const onBeforeUnload = () => {
      useEditorStore.getState().persistNowToIndexedDb();
    };
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (timer) clearTimeout(timer);
    };
  }, [unlocked, view]);

  // 2. Atajos de teclado Pro (activos únicamente en la vista del editor)
  useEffect(() => {
    if (!unlocked || view !== "editor") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandsOpen((open) => !open);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const state = useEditorStore.getState();
      const key = e.key.toLowerCase();

      if (e.code === "Space") {
        e.preventDefault();
        state.setPlaybackSpeed(1);
        state.togglePlay();
      } else if (key === "j" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setPlaybackSpeed(1);
        state.setCurrentTime(Math.max(0, state.currentTime - 2));
      } else if (key === "k" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setPlaybackSpeed(1);
      } else if (key === "l" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (state.isPlaying) {
          state.setPlaybackSpeed(state.playbackSpeed >= 2 ? 1 : 2);
        } else {
          state.setPlaybackSpeed(1);
          state.setIsPlaying(true);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        state.setIsPlaying(false);
        const step = e.shiftKey ? 1 : 1 / (state.fps || 30);
        state.setCurrentTime(Math.max(0, state.currentTime - step));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        state.setIsPlaying(false);
        const step = e.shiftKey ? 1 : 1 / (state.fps || 30);
        state.setCurrentTime(state.currentTime + step);
      } else if (key === "v" && !e.ctrlKey && !e.metaKey) {
        state.setActiveTool("select");
      } else if (key === "c" && !e.ctrlKey && !e.metaKey) {
        state.setActiveTool("razor");
      } else if (key === "s" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.splitAtTime();
      } else if (key === "m" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.addMarker();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (state.selectedClipId) {
          e.preventDefault();
          state.deleteClip(state.selectedClipId);
        } else if (state.selectedVideoOverlayId) {
          e.preventDefault();
          state.deleteVideoOverlay(state.selectedVideoOverlayId);
        } else if (state.selectedAudioId) {
          e.preventDefault();
          state.deleteAudioClip(state.selectedAudioId);
        } else if (state.selectedImageId) {
          e.preventDefault();
          state.deleteImageOverlay(state.selectedImageId);
        } else if (state.selectedOverlayId) {
          e.preventDefault();
          state.deleteOverlay(state.selectedOverlayId);
        }
      } else if ((e.ctrlKey || e.metaKey) && key === "z") {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
      } else if ((e.ctrlKey || e.metaKey) && key === "y") {
        e.preventDefault();
        state.redo();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlocked, view]);

  // 3. Drag & Drop global (solo dentro del editor)
  useEffect(() => {
    if (!unlocked || view !== "editor") return;
    let dragCounter = 0;

    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        dragCounter++;
        setGlobalDragging(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
      }
    };
    const onDragLeave = () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setGlobalDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      dragCounter = 0;
      setGlobalDragging(false);
      if (e.defaultPrevented) return;
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();

      for (const file of Array.from(e.dataTransfer.files)) {
        await importMediaFileWithPersistence(file, { addToTimeline: true });
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [unlocked, view]);

  // PANTALLA 1: ACCESO CON PIN DE 5 DÍGITOS (VIEA GATE)
  if (!unlocked) {
    return (
      <>
        <AuthGate
          onUnlocked={() => {
            setUnlocked(true);
            setView("hub");
          }}
          onOpenSettings={openSettings}
        />
        {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      </>
    );
  }

  // PANTALLA 2: HUB DE MIS EDICIONES (ORGANIZAR, CONTINUAR, CREAR)
  if (view === "hub") {
    return (
      <>
        <ProjectsHub
          onEnterEditor={() => setView("editor")}
          onOpenSettings={openSettings}
          onLockSession={handleLockSession}
        />
        {settingsOpen && (
          <SettingsModal
            onClose={() => setSettingsOpen(false)}
            onLockSession={handleLockSession}
          />
        )}
      </>
    );
  }

  // PANTALLA 3: ESTUDIO EDITOR VIEA
  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden relative">
      <Header
        onBackToHub={() => {
          setEditorSection("edit");
          setView("hub");
        }}
        onOpenSettings={openSettings}
        onOpenRender={() => setRenderOpen(true)}
        onOpenCommands={() => setCommandsOpen(true)}
        activeSection={editorSection}
        onToggleSection={() =>
          setEditorSection((s) => (s === "videos" ? "edit" : "videos"))
        }
      />

      {editorSection === "videos" ? (
        <GeneratedVideosView
          onBack={() => setEditorSection("edit")}
          backLabel="Volver al editor"
        />
      ) : (
        <>
          <main className="flex-1 flex min-h-0 overflow-hidden">
            <LeftRail />
            <LeftPanel onOpenSettings={openSettings} />
            <VideoPreview />
          </main>

          <Timeline />
        </>
      )}

      {globalDragging && (
        <div className="fixed inset-0 z-40 pointer-events-none bg-cyan-950/55 backdrop-blur-[2px] border-4 border-dashed border-cyan-400 flex items-center justify-center">
          <div className="bg-zinc-950/90 border border-cyan-500/50 rounded-2xl px-8 py-6 text-center shadow-2xl space-y-2">
            <UploadCloud className="w-10 h-10 text-cyan-400 mx-auto" />
            <p className="text-base font-semibold text-white">Suelta tus archivos aquí</p>
          </div>
        </div>
      )}

      {commandsOpen && (
        <CommandPalette
          onClose={() => setCommandsOpen(false)}
          onOpenRender={() => setRenderOpen(true)}
          onOpenSettings={openSettings}
        />
      )}
      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onLockSession={handleLockSession}
        />
      )}
      {renderOpen && (
        <RenderModal
          onClose={() => setRenderOpen(false)}
          onOpenSettings={openSettings}
        />
      )}
    </div>
  );
}
