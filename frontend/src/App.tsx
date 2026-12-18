import { useEffect, useState } from "react";
import { UploadCloud } from "lucide-react";
import { Header } from "./components/Header";
import { LeftRail } from "./components/LeftRail";
import { LeftPanel } from "./components/LeftPanel";
import { VideoPreview } from "./components/VideoPreview";
import { Inspector } from "./components/Inspector";
import { Timeline } from "./components/Timeline";
import { SettingsModal } from "./components/SettingsModal";
import { RenderModal } from "./components/RenderModal";
import { CommandPalette } from "./components/CommandPalette";
import { useEditorStore } from "./store/useEditorStore";
import { createLocalAssetFromFile, detectMediaKind } from "./utils/media";

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renderOpen, setRenderOpen] = useState(false);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [globalDragging, setGlobalDragging] = useState(false);

  // Atajos de teclado Pro (Espacio, V, C, S, M, Supr, Ctrl+K, Ctrl+Z/Y)
  useEffect(() => {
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
        state.togglePlay();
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
  }, []);

  // Drag & Drop global
  useEffect(() => {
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

      const state = useEditorStore.getState();
      for (const file of Array.from(e.dataTransfer.files)) {
        if (!detectMediaKind(file)) continue;
        const asset = await createLocalAssetFromFile(file);
        if (!asset) continue;
        state.addLocalAsset(asset);
        if (asset.kind === "video") {
          state.addClipFromAsset(asset);
        } else if (asset.kind === "image") {
          state.addImageOverlayFromAsset(asset);
        } else {
          state.addAudioFromAsset(asset, "A1");
        }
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
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden relative">
      <Header
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenRender={() => setRenderOpen(true)}
        onOpenCommands={() => setCommandsOpen(true)}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <LeftRail />
        <LeftPanel onOpenSettings={() => setSettingsOpen(true)} />
        <VideoPreview />
        <Inspector />
      </main>

      <Timeline />

      {globalDragging && (
        <div className="fixed inset-0 z-40 pointer-events-none bg-cyan-950/55 backdrop-blur-[2px] border-4 border-dashed border-cyan-400 flex items-center justify-center">
          <div className="bg-zinc-950/90 border border-cyan-500/50 rounded-2xl px-8 py-6 text-center shadow-2xl space-y-2">
            <UploadCloud className="w-10 h-10 text-cyan-400 mx-auto" />
            <p className="text-base font-semibold text-white">
              Suelta tus videos, audios o imágenes aquí
            </p>
            <p className="text-xs text-zinc-400">
              Se importarán automáticamente listos para editar en sus pistas
            </p>
          </div>
        </div>
      )}

      {commandsOpen && (
        <CommandPalette
          onClose={() => setCommandsOpen(false)}
          onOpenRender={() => setRenderOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {renderOpen && (
        <RenderModal
          onClose={() => setRenderOpen(false)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
    </div>
  );
}
