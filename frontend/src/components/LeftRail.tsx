import {
  FolderKanban,
  Layers,
  Mic,
  Palette,
  Sparkles,
  Type,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { SidebarTab } from "../types/editor";

const RAIL_ITEMS: Array<{
  id: SidebarTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  { id: "media", label: "Medios", icon: FolderKanban, accent: "text-cyan-400" },
  { id: "text", label: "Texto", icon: Type, accent: "text-amber-400" },
  { id: "audio", label: "Audio IA", icon: Mic, accent: "text-rose-400" },
  { id: "filters", label: "Filtros", icon: Palette, accent: "text-fuchsia-400" },
  { id: "transitions", label: "Transic.", icon: Sparkles, accent: "text-indigo-400" },
  { id: "layers", label: "Capas", icon: Layers, accent: "text-emerald-400" },
];

export function LeftRail() {
  const { activeSidebarTab, leftPanelOpen, setActiveSidebarTab } = useEditorStore();

  return (
    <nav
      aria-label="Herramientas principales"
      className="w-[74px] border-r border-zinc-800/90 bg-[#09090c] flex flex-col items-center py-2.5 gap-1.5 shrink-0 select-none"
    >
      {RAIL_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = leftPanelOpen && activeSidebarTab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => setActiveSidebarTab(item.id)}
            className={`relative w-[60px] h-[56px] rounded-xl flex flex-col items-center justify-center gap-1 border transition cursor-pointer ${
              active
                ? "bg-zinc-800/90 border-zinc-700 text-white shadow-sm"
                : "bg-transparent border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 hover:border-zinc-800/80"
            }`}
            title={item.label}
          >
            {active && (
              <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-cyan-400" />
            )}
            <Icon className={`w-4 h-4 ${active ? item.accent : ""}`} />
            <span className="text-[10px] font-medium leading-none tracking-tight">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
