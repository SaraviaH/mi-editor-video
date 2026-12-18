import {
  Contrast,
  Lock,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Type,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  AccentTheme,
  FontScale,
  usePreferencesStore,
} from "../store/usePreferencesStore";

const ACCENTS: Array<{ id: AccentTheme; label: string; color: string }> = [
  { id: "cyan", label: "Cyan", color: "#06b6d4" },
  { id: "indigo", label: "Índigo", color: "#6366f1" },
  { id: "emerald", label: "Esmeralda", color: "#10b981" },
  { id: "amber", label: "Ámbar", color: "#f59e0b" },
  { id: "rose", label: "Rosa", color: "#f43f5e" },
];

const FONT_SCALES: Array<{ id: FontScale; label: string; sample: string }> = [
  { id: "sm", label: "Pequeño", sample: "90%" },
  { id: "md", label: "Normal", sample: "100%" },
  { id: "lg", label: "Grande", sample: "112%" },
  { id: "xl", label: "Muy Grande", sample: "125%" },
];

export function SettingsModal({
  onClose,
  onLockSession,
}: {
  onClose: () => void;
  onLockSession?: () => void;
}) {
  const { autoUploadToDrive, setAutoUploadToDrive } = useEditorStore();
  const {
    theme,
    fontSize,
    accent,
    highContrast,
    reducedMotion,
    autoSyncDriveOnExit,
    setTheme,
    setFontSize,
    setAccent,
    setHighContrast,
    setReducedMotion,
    setAutoSyncDriveOnExit,
    resetPreferences,
  } = usePreferencesStore();

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-2xl"
      >
        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-zinc-100">Ajustes de VIEA</h3>
              <p className="text-[11px] text-zinc-400">
                Personaliza colores, tamaño de letra y guardado automático
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* 1. Tema Blanco / Negro */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-zinc-200 block">
              Modo de color (Tema)
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => setTheme("dark")}
                className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition cursor-pointer ${
                  theme === "dark"
                    ? "bg-cyan-500/15 border-cyan-400 text-zinc-100"
                    : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800"
                }`}
              >
                <div className="w-9 h-9 rounded-xl bg-zinc-950 border border-zinc-700 flex items-center justify-center shrink-0">
                  <Moon className="w-4 h-4 text-indigo-400" />
                </div>
                <div>
                  <div className="text-xs font-bold">Modo Negro</div>
                  <div className="text-[10px] opacity-75">Oscuro de estudio</div>
                </div>
              </button>

              <button
                onClick={() => setTheme("light")}
                className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition cursor-pointer ${
                  theme === "light"
                    ? "bg-cyan-500/15 border-cyan-400 text-zinc-100"
                    : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800"
                }`}
              >
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-300 flex items-center justify-center shrink-0">
                  <Sun className="w-4 h-4 text-amber-500" />
                </div>
                <div>
                  <div className="text-xs font-bold">Modo Blanco</div>
                  <div className="text-[10px] opacity-75">Claro y limpio</div>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Tamaño de letra */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-cyan-400" />
                Tamaño de letra e interfaz
              </span>
              <span className="text-[11px] font-mono text-cyan-400">
                {FONT_SCALES.find((f) => f.id === fontSize)?.sample}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {FONT_SCALES.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFontSize(f.id)}
                  className={`py-2 px-1.5 rounded-xl border text-center transition cursor-pointer ${
                    fontSize === f.id
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-bold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800"
                  }`}
                >
                  <div className="text-xs">{f.label}</div>
                  <div className="text-[10px] font-mono opacity-75">{f.sample}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Color de acento */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Color de acento
            </span>
            <div className="grid grid-cols-5 gap-2">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setAccent(a.id)}
                  className={`flex flex-col items-center gap-1.5 py-2 rounded-xl border transition cursor-pointer ${
                    accent === a.id
                      ? "bg-zinc-800 border-cyan-400 text-zinc-100 font-semibold"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800"
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-full shadow-sm border border-white/25"
                    style={{ backgroundColor: a.color }}
                  />
                  <span className="text-[10px]">{a.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Confort visual, rendimiento y autoguardado */}
          <div className="space-y-2 pt-2 border-t border-zinc-800/80">
            <button
              onClick={() => setHighContrast(!highContrast)}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 transition cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5">
                <Contrast className="w-4 h-4 text-cyan-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Alto contraste</div>
                  <div className="text-[10px] text-zinc-400">
                    Bordes más marcados y texto más legible
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  highContrast
                    ? "bg-cyan-500/20 text-cyan-300"
                    : "bg-zinc-800 text-zinc-500"
                }`}
              >
                {highContrast ? "ON" : "OFF"}
              </span>
            </button>

            <button
              onClick={() => setReducedMotion(!reducedMotion)}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 transition cursor-pointer text-left"
            >
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  Reducir animaciones (Modo Ligero)
                </div>
                <div className="text-[10px] text-zinc-400">
                  Mayor fluidez visual en laptops antiguas
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  reducedMotion
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-zinc-800 text-zinc-500"
                }`}
              >
                {reducedMotion ? "ON" : "OFF"}
              </span>
            </button>

            <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-200 cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <Save className="w-3.5 h-3.5 text-emerald-400" />
                Respaldar automáticamente videos y proyectos
              </span>
              <input
                type="checkbox"
                checked={autoUploadToDrive && autoSyncDriveOnExit}
                onChange={(e) => {
                  setAutoUploadToDrive(e.target.checked);
                  setAutoSyncDriveOnExit(e.target.checked);
                }}
                className="accent-cyan-500"
              />
            </label>
          </div>

          {/* Pie de modal */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
            <div className="flex items-center gap-3">
              <button
                onClick={resetPreferences}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restablecer
              </button>
              {onLockSession && (
                <button
                  onClick={() => {
                    onClose();
                    onLockSession();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" /> Bloquear (PIN)
                </button>
              )}
            </div>

            <button
              onClick={onClose}
              className="viea-btn-primary text-xs font-bold px-5 py-2 rounded-xl cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
