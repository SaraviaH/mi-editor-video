import { useEffect, useState } from "react";
import { Header } from "./components/Header";
import { MediaBin } from "./components/MediaBin";
import { VideoPreview } from "./components/VideoPreview";
import { Inspector } from "./components/Inspector";
import { Timeline } from "./components/Timeline";
import { SettingsModal } from "./components/SettingsModal";
import { RenderModal } from "./components/RenderModal";
import { useEditorStore } from "./store/useEditorStore";

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renderOpen, setRenderOpen] = useState(false);

  // Atajos de teclado globales (Espacio, S para dividir, Supr, Ctrl+Z/Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (e.code === "Space") {
        e.preventDefault();
        state.togglePlay();
      } else if ((e.key === "s" || e.key === "S") && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.splitClipAtPlayhead();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (state.selectedClipId) {
          e.preventDefault();
          state.deleteClip(state.selectedClipId);
        } else if (state.selectedOverlayId) {
          e.preventDefault();
          state.deleteOverlay(state.selectedOverlayId);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        state.redo();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      <Header
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenRender={() => setRenderOpen(true)}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <MediaBin onOpenSettings={() => setSettingsOpen(true)} />
        <VideoPreview />
        <Inspector />
      </main>

      <Timeline />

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
