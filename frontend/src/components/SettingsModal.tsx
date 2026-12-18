import { useState } from "react";
import { CheckCircle2, Cloud, Loader2, X, XCircle } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { testConnection } from "../services/api";

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { connection, setConnection } = useEditorStore();
  const [apiUrl, setApiUrl] = useState(connection.apiUrl);
  const [appSecret, setAppSecret] = useState(connection.appSecret);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleSave = () => {
    setConnection({ apiUrl, appSecret });
    onClose();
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Conectar servidor Modal.com
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Pega aquí la URL que te devuelve <code className="text-cyan-300">modal deploy</code>{" "}
          y tu clave personal (<code className="text-cyan-300">APP_SECRET</code>). Se guardan
          solo en tu navegador.
        </p>

        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs text-zinc-300">URL de API en Modal</span>
            <input
              type="url"
              placeholder="https://tu-usuario--mi-editor-video-web-api.modal.run"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 outline-none focus:border-cyan-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-zinc-300">Clave personal (APP_SECRET)</span>
            <input
              type="password"
              placeholder="Tu contraseña secreta configurada en Modal"
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 outline-none focus:border-cyan-500"
            />
          </label>
        </div>

        {status && (
          <div
            className={`flex items-center gap-2 text-xs p-2.5 rounded-lg border ${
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

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={handleTest}
            disabled={!apiUrl || testing}
            className="inline-flex items-center gap-1.5 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 px-3 py-2 rounded-lg cursor-pointer disabled:opacity-40"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Probar conexión
          </button>
          <button
            onClick={handleSave}
            className="text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-4 py-2 rounded-lg cursor-pointer"
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
