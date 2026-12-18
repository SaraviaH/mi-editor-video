import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  Server,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { fetchDriveProjects } from "../services/api";
import { VieaLogo } from "./VieaLogo";

const SESSION_KEY = "viea_session_unlocked_v1";

export function isSessionUnlocked(): boolean {
  try {
    return (
      localStorage.getItem(SESSION_KEY) === "1" ||
      sessionStorage.getItem(SESSION_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function setSessionUnlocked(remember: boolean): void {
  try {
    if (remember) {
      localStorage.setItem(SESSION_KEY, "1");
    } else {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.setItem(SESSION_KEY, "1");
    }
  } catch {
    // ignore
  }
}

export function clearSessionUnlocked(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function AuthGate({
  onUnlocked,
  onOpenSettings,
}: {
  onUnlocked: () => void;
  onOpenSettings: () => void;
}) {
  const { connection, setConnection } = useEditorStore();
  const { theme, setTheme } = usePreferencesStore();

  const [apiUrl, setApiUrl] = useState(
    connection.apiUrl || import.meta.env.VITE_API_URL || ""
  );
  const [secret, setSecret] = useState(connection.appSecret || "");
  const [showKey, setShowKey] = useState(false);
  const [showServer, setShowServer] = useState(!apiUrl);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSecret = secret.trim();
    const cleanUrl = apiUrl.trim().replace(/\/+$/, "");

    if (!cleanSecret) {
      setError("Ingresa tu clave de acceso para entrar a VIEA.");
      return;
    }

    if (!cleanUrl) {
      setError("Configura la URL del servidor Modal.");
      setShowServer(true);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // Valida directamente contra Modal (requiere APP_SECRET correcto)
      await fetchDriveProjects({ apiUrl: cleanUrl, appSecret: cleanSecret });
      setConnection({ apiUrl: cleanUrl, appSecret: cleanSecret });
      setSessionUnlocked(remember);
      onUnlocked();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo verificar la clave.";
      setError(
        msg.includes("401") || msg.toLowerCase().includes("inválida")
          ? "Clave incorrecta. Verifica tu clave de acceso (APP_SECRET)."
          : msg
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLocalMode = () => {
    setSessionUnlocked(false);
    onUnlocked();
  };

  return (
    <div className="h-screen w-screen bg-zinc-950 text-zinc-100 flex flex-col overflow-y-auto relative">
      {/* Fondo ambiental sutil */}
      <div
        className="pointer-events-none fixed inset-0 opacity-30"
        style={{
          background:
            "radial-gradient(circle at 20% 20%, var(--viea-accent-soft, rgba(6,182,212,0.2)), transparent 45%), radial-gradient(circle at 80% 80%, rgba(99,102,241,0.18), transparent 45%)",
        }}
      />

      {/* Barra superior rápida */}
      <header className="relative z-10 px-6 py-4 flex items-center justify-between">
        <VieaLogo size="md" subtitle="Estudio de Video en la Nube" />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
            title="Cambiar entre modo oscuro y modo claro"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Modo Blanco</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-400" />
                <span>Modo Negro</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-cyan-400" />
            <span>Ajustes</span>
          </button>
        </div>
      </header>

      {/* Tarjeta central de acceso */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md p-7 shadow-2xl space-y-6">
          <div className="text-center space-y-3">
            <div className="flex justify-center">
              <VieaLogo size="lg" showWordmark={false} />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-zinc-100">
                Bienvenido a VIEA
              </h1>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Ingresa tu clave privada para acceder a tus proyectos guardados, continuar
                tus ediciones y renderizar desde cualquier dispositivo.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                Clave de acceso
              </label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  autoFocus
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Ingresa tu clave secreta..."
                  className="w-full bg-zinc-900 border border-zinc-800 focus:border-cyan-400 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-zinc-100 outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                  title={showKey ? "Ocultar clave" : "Mostrar clave"}
                >
                  {showKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {showServer ? (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-indigo-400" />
                  Servidor Cloud (Modal)
                </label>
                <input
                  type="url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="https://...modal.run"
                  className="w-full bg-zinc-900 border border-zinc-800 focus:border-cyan-400 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none"
                />
              </div>
            ) : (
              <div className="flex items-center justify-between text-[11px] text-zinc-400 bg-zinc-900/60 border border-zinc-800/80 rounded-xl px-3 py-2">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Nube Modal + Google Drive conectada</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowServer(true)}
                  className="text-cyan-400 hover:underline shrink-0 ml-2 cursor-pointer"
                >
                  Cambiar URL
                </button>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="accent-cyan-500 rounded"
              />
              <span>Mantener sesión abierta en este navegador</span>
            </label>

            {error && (
              <div className="flex items-start gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full viea-btn-primary inline-flex items-center justify-center gap-2 text-sm font-bold py-3 rounded-xl transition cursor-pointer disabled:opacity-50 shadow-lg"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verificando acceso...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Entrar a mis proyectos</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-500">
            <span>¿Solo quieres probar sin nube?</span>
            <button
              type="button"
              onClick={handleLocalMode}
              className="text-zinc-300 hover:text-cyan-400 font-medium cursor-pointer"
            >
              Entrar en modo local →
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
