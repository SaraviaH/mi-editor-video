import { create } from "zustand";

export type ThemeMode = "dark" | "light";
export type FontScale = "sm" | "md" | "lg" | "xl";
export type AccentTheme = "cyan" | "indigo" | "emerald" | "amber" | "rose";

export interface VieaPreferences {
  theme: ThemeMode;
  fontSize: FontScale;
  accent: AccentTheme;
  highContrast: boolean;
  reducedMotion: boolean;
  autoSyncDriveOnExit: boolean;
}

const PREFS_KEY = "viea_preferences_v1";

const DEFAULT_PREFS: VieaPreferences = {
  theme: "dark",
  fontSize: "md",
  accent: "cyan",
  highContrast: false,
  reducedMotion: false,
  autoSyncDriveOnExit: true,
};

function loadPreferences(): VieaPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<VieaPreferences>) };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_PREFS };
}

export function applyPreferencesToDom(prefs: VieaPreferences): void {
  const root = document.documentElement;
  root.setAttribute("data-theme", prefs.theme);
  root.setAttribute("data-font-size", prefs.fontSize);
  root.setAttribute("data-accent", prefs.accent);
  root.setAttribute("data-contrast", prefs.highContrast ? "high" : "normal");
  root.setAttribute("data-motion", prefs.reducedMotion ? "reduced" : "normal");
  if (prefs.theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

interface PreferencesStore extends VieaPreferences {
  setTheme: (theme: ThemeMode) => void;
  setFontSize: (fontSize: FontScale) => void;
  setAccent: (accent: AccentTheme) => void;
  setHighContrast: (highContrast: boolean) => void;
  setReducedMotion: (reducedMotion: boolean) => void;
  setAutoSyncDriveOnExit: (enabled: boolean) => void;
  resetPreferences: () => void;
}

const initial = loadPreferences();
applyPreferencesToDom(initial);

function persist(next: VieaPreferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  applyPreferencesToDom(next);
}

export const usePreferencesStore = create<PreferencesStore>((set, get) => ({
  ...initial,

  setTheme: (theme) => {
    const next = { ...get(), theme };
    persist(next);
    set({ theme });
  },
  setFontSize: (fontSize) => {
    const next = { ...get(), fontSize };
    persist(next);
    set({ fontSize });
  },
  setAccent: (accent) => {
    const next = { ...get(), accent };
    persist(next);
    set({ accent });
  },
  setHighContrast: (highContrast) => {
    const next = { ...get(), highContrast };
    persist(next);
    set({ highContrast });
  },
  setReducedMotion: (reducedMotion) => {
    const next = { ...get(), reducedMotion };
    persist(next);
    set({ reducedMotion });
  },
  setAutoSyncDriveOnExit: (autoSyncDriveOnExit) => {
    const next = { ...get(), autoSyncDriveOnExit };
    persist(next);
    set({ autoSyncDriveOnExit });
  },
  resetPreferences: () => {
    persist(DEFAULT_PREFS);
    set({ ...DEFAULT_PREFS });
  },
}));
