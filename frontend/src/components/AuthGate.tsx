import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { DEFAULT_API_URL, fetchDriveProjects } from "../services/api";
import { VieaLogo } from "./VieaLogo";

const SESSION_KEY = "viea_session_unlocked_v2";
const PIN_LENGTH = 5;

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
  const { setConnection } = useEditorStore();
  const { theme, setTheme } = usePreferencesStore();

  const [digits, setDigits] = useState<string[]>(Array(PIN_LENGTH).fill(""));
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const verifyPin = async (pin: string) => {
    if (pin.length !== PIN_LENGTH || loading) return;
    setLoading(true);
    setError(null);
    try {
      await fetchDriveProjects({ apiUrl: DEFAULT_API_URL, appSecret: pin });
      setConnection({ apiUrl: DEFAULT_API_URL, appSecret: pin });
      setSessionUnlocked(remember);
      onUnlocked();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg.includes("401") || msg.toLowerCase().includes("inválida")
          ? "PIN incorrecto. Inténtalo de nuevo."
          : "No se pudo verificar el PIN. Reintenta en un momento."
      );
      setDigits(Array(PIN_LENGTH).fill(""));
      setTimeout(() => inputRefs.current[0]?.focus(), 30);
    } finally {
      setLoading(false);
    }
  };

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[idx] = "";
      setDigits(next);
      return;
    }

    // Si pegó varios dígitos
    if (clean.length > 1) {
      const next = Array(PIN_LENGTH).fill("");
      for (let i = 0; i < PIN_LENGTH && i < clean.length; i++) {
        next[i] = clean[i];
      }
      setDigits(next);
      const joined = next.join("");
      if (joined.length === PIN_LENGTH) {
        verifyPin(joined);
      } else {
        inputRefs.current[Math.min(clean.length, PIN_LENGTH - 1)]?.focus();
      }
      return;
    }

    const next = [...digits];
    next[idx] = clean;
    setDigits(next);
    setError(null);

    if (idx < PIN_LENGTH - 1) {
      inputRefs.current[idx + 1]?.focus();
    } else {
      const joined = next.join("");
      if (joined.length === PIN_LENGTH) {
        verifyPin(joined);
      }
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < PIN_LENGTH - 1) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pin = digits.join("");
    if (pin.length < PIN_LENGTH) {
      setError("Ingresa los 5 dígitos de tu PIN.");
      return;
    }
    verifyPin(pin);
  };

  const pinComplete = digits.every((d) => d.length === 1);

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
        <VieaLogo size="md" subtitle="Estudio de Video" />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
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

      {/* Tarjeta central minimalista con PIN de 5 dígitos */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl border border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md p-7 shadow-2xl space-y-6">
          <div className="text-center space-y-3">
            <div className="flex justify-center">
              <VieaLogo size="lg" showWordmark={false} />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-zinc-100">
                Bienvenido a VIEA
              </h1>
              <p className="text-xs text-zinc-400 mt-1">
                Ingresa tu PIN de 5 dígitos para continuar
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* 5 casillas de PIN */}
            <div className="flex items-center justify-center gap-2.5">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={PIN_LENGTH}
                  value={digit}
                  disabled={loading}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  className={`w-12 h-14 text-center text-xl font-bold rounded-2xl bg-zinc-900 border outline-none transition ${
                    digit
                      ? "border-cyan-400 text-zinc-100 ring-1 ring-cyan-400/40"
                      : "border-zinc-800 text-zinc-100 focus:border-cyan-400"
                  }`}
                  aria-label={`Dígito ${idx + 1} del PIN`}
                />
              ))}
            </div>

            <label className="flex items-center justify-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="accent-cyan-500 rounded"
              />
              <span>Mantener sesión abierta en este navegador</span>
            </label>

            {error && (
              <div className="flex items-center justify-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !pinComplete}
              className="w-full viea-btn-primary inline-flex items-center justify-center gap-2 text-sm font-bold py-3 rounded-xl transition cursor-pointer disabled:opacity-40 shadow-lg"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Entrando...</span>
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
        </div>
      </main>
    </div>
  );
}
