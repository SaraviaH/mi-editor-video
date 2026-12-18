import { useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Contrast,
  Eye,
  Loader2,
  Lock,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Type,
  X,
  XCircle,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  AccentTheme,
  FontScale,
  usePreferencesStore,
} from "../store/usePreferencesStore";
import { testConnection } from "../services/api";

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
  initialTab = "appearance",
}: {
  onClose: () => void;
  onLockSession?: () => void;
  initialTab?: "appearance" | "cloud";
}) {
  const {
    connection,
    setConnection,
    autoUploadToDrive,
    setAutoUploadToDrive,
  } = useEditorStore();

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

  const [tab, setTab] = useState<"appearance" | "cloud">(initialTab);
  const [apiUrl, setApiUrl] = useState(connection.apiUrl);
  const [appSecret, setAppSecret] = useState(connection.appSecret);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleSaveCloud = () => {
    setConnection({ apiUrl, appSecret });
    setStatus({ ok: true, msg: "Configuración guardada correctamente." });
  };

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const ok = await testConnection({ apiUrl, appSecret });
      setStatus({
        ok,
        msg: ok ? "Conexión exitosa con Modal.com" : "Respuesta inesperada.",
      });
    } catch (err) {
      setStatus({
        ok: false,
        msg: err instanceof Error ? err.message : "No se pudo conectar.",
      });
    } finally {
      setTesting(false);
    }
  };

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
                Personaliza la apariencia visual y la conexión a tu nube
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

        {/* Pestañas */}
        <div className="px-5 pt-3 border-b border-zinc-800 flex items-center gap-2 bg-zinc-900/40">
          <button
            onClick={() => setTab("appearance")}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 border-b-2 transition cursor-pointer ${
              tab === "appearance"
                ? "border-cyan-400 text-cyan-300"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Apariencia y Visual
          </button>
          <button
            onClick={() => setTab("cloud")}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 border-b-2 transition cursor-pointer ${
              tab === "cloud"
                ? "border-cyan-400 text-cyan-300"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            Nube, Clave y Sesión
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {tab === "appearance" ? (
            <>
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

              {/* 4. Opciones de confort visual y rendimiento */}
              <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                <button
                  onClick={() => setHighContrast(!highContrast)}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 transition cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <Contrast className="w-4 h-4 text-cyan-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">
                        Alto contraste
                      </div>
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
                      Desactiva transiciones visuales para mayor fluidez en laptops antiguas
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
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={resetPreferences}
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restablecer apariencia
                </button>
                <button
                  onClick={onClose}
                  className="viea-btn-primary text-xs font-bold px-5 py-2 rounded-xl cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Tu URL de Modal y clave personal (<code className="text-cyan-300">APP_SECRET</code>)
                conectan VIEA con tu Google Drive para guardar proyectos, continuar en otro
                dispositivo y renderizar sin gastar tu laptop.
              </p>

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-zinc-300">
                    URL de API en Modal
                  </span>
                  <input
                    type="url"
                    placeholder="https://tu-usuario--mi-editor-video-web-api.modal.run"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none focus:border-cyan-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-zinc-300">
                    Clave personal (APP_SECRET)
                  </span>
                  <input
                    type="password"
                    placeholder="Tu contraseña secreta configurada en Modal"
                    value={appSecret}
                    onChange={(e) => setAppSecret(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none focus:border-cyan-500"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-300 cursor-pointer">
                  <span>Auto-subir videos/audios nuevos a Google Drive</span>
                  <input
                    type="checkbox"
                    checked={autoUploadToDrive}
                    onChange={(e) => setAutoUploadToDrive(e.target.checked)}
                    className="accent-cyan-500"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-300 cursor-pointer">
                  <span>Auto-guardar edición en Drive al volver a Mis Proyectos</span>
                  <input
                    type="checkbox"
                    checked={autoSyncDriveOnExit}
                    onChange={(e) => setAutoSyncDriveOnExit(e.target.checked)}
                    className="accent-cyan-500"
                  />
                </label>
              </div>

              {status && (
                <div
                  className={`flex items-center gap-2 text-xs p-2.5 rounded-xl border ${
                    status.ok
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                  }`}
                >
                  {status.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{status.msg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
                {onLockSession ? (
                  <button
                    onClick={() => {
                      onClose();
                      onLockSession();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 px-3 py-2 rounded-xl cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" /> Bloquear / Cambiar clave
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTest}
                    disabled={!apiUrl || testing}
                    className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 px-3 py-2 rounded-xl cursor-pointer disabled:opacity-40"
                  >
                    {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Probar
                  </button>
                  <button
                    onClick={handleSaveCloud}
                    className="viea-btn-primary text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
