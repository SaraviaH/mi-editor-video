import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  Film,
  Image as ImageIcon,
  Music,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  buildRenderStreamUrl,
  fetchJobStatus,
  requestCloudRender,
} from "../services/api";
import {
  AspectRatio,
  CloudJobStatus,
  ExportBitrateProfile,
  ExportQuality,
} from "../types/editor";

interface MazeData {
  cols: number;
  rows: number;
  cellSize: number;
  pad: number;
  viewW: number;
  viewH: number;
  wallsPath: string;
  solutionPath: string;
  points: Array<{ x: number; y: number }>;
  borderPath: string;
}

/**
 * Genera un laberinto perfecto aleatorio adaptado al formato del video (16:9, 9:16 o 1:1)
 * y calcula el diámetro (camino más largo y sinuoso) para resolverlo de 0% a 100%.
 */
function generateRandomMaze(aspectRatio: AspectRatio): MazeData {
  const cols = aspectRatio === "16:9" ? 15 : aspectRatio === "9:16" ? 9 : 11;
  const rows = aspectRatio === "16:9" ? 9 : aspectRatio === "9:16" ? 15 : 11;
  const cellSize = 22;
  const pad = 14;
  const gridW = cols * cellSize;
  const gridH = rows * cellSize;
  const viewW = gridW + pad * 2;
  const viewH = gridH + pad * 2;

  const total = cols * rows;
  const visited = new Uint8Array(total);
  const adj: number[][] = Array.from({ length: total }, () => []);

  // Randomized DFS (Recursive Backtracker)
  const stack: number[] = [Math.floor(Math.random() * total)];
  visited[stack[0]] = 1;

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const neighbors: number[] = [];

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
        const ni = ny * cols + nx;
        if (!visited[ni]) neighbors.push(ni);
      }
    }

    if (neighbors.length > 0) {
      const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
      visited[pick] = 1;
      adj[cur].push(pick);
      adj[pick].push(cur);
      stack.push(pick);
    } else {
      stack.pop();
    }
  }

  // BFS doble para obtener el camino más largo posible dentro del laberinto (diámetro)
  const bfsFarthest = (startIdx: number) => {
    const dist = new Int32Array(total).fill(-1);
    const parent = new Int32Array(total).fill(-1);
    const q: number[] = [startIdx];
    dist[startIdx] = 0;
    let far = startIdx;
    for (let head = 0; head < q.length; head++) {
      const u = q[head];
      if (dist[u] > dist[far]) far = u;
      for (const v of adj[u]) {
        if (dist[v] === -1) {
          dist[v] = dist[u] + 1;
          parent[v] = u;
          q.push(v);
        }
      }
    }
    return { far, parent };
  };

  const pass1 = bfsFarthest(0);
  const pass2 = bfsFarthest(pass1.far);
  const pathCells: number[] = [];
  let node = pass2.far;
  while (node !== -1) {
    pathCells.push(node);
    node = pass2.parent[node];
  }
  pathCells.reverse();

  // Construir segmentos SVG solo de las paredes internas cerradas
  const linked = new Set<string>();
  for (let u = 0; u < total; u++) {
    for (const v of adj[u]) {
      const a = Math.min(u, v);
      const b = Math.max(u, v);
      linked.add(`${a}-${b}`);
    }
  }

  const wallSegs: string[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const x0 = pad + x * cellSize;
      const y0 = pad + y * cellSize;
      if (x + 1 < cols && !linked.has(`${idx}-${idx + 1}`)) {
        wallSegs.push(`M ${x0 + cellSize} ${y0} L ${x0 + cellSize} ${y0 + cellSize}`);
      }
      if (y + 1 < rows && !linked.has(`${idx}-${idx + cols}`)) {
        wallSegs.push(`M ${x0} ${y0 + cellSize} L ${x0 + cellSize} ${y0 + cellSize}`);
      }
    }
  }

  const points = pathCells.map((cell) => {
    const cx = cell % cols;
    const cy = Math.floor(cell / cols);
    return {
      x: pad + cx * cellSize + cellSize / 2,
      y: pad + cy * cellSize + cellSize / 2,
    };
  });

  const solutionPath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");

  // Contorno rectangular exterior adaptado al formato del video (empezando en el centro superior)
  const r = 14;
  const bx0 = pad - 4;
  const by0 = pad - 4;
  const bx1 = pad + gridW + 4;
  const by1 = pad + gridH + 4;
  const mx = (bx0 + bx1) / 2;
  const borderPath = `M ${mx} ${by0} L ${bx1 - r} ${by0} A ${r} ${r} 0 0 1 ${bx1} ${by0 + r} L ${bx1} ${by1 - r} A ${r} ${r} 0 0 1 ${bx1 - r} ${by1} L ${bx0 + r} ${by1} A ${r} ${r} 0 0 1 ${bx0} ${by1 - r} L ${bx0} ${by0 + r} A ${r} ${r} 0 0 1 ${bx0 + r} ${by0} Z`;

  return {
    cols,
    rows,
    cellSize,
    pad,
    viewW,
    viewH,
    wallsPath: wallSegs.join(" "),
    solutionPath,
    points,
    borderPath,
  };
}

function getPointAtProgress(
  points: Array<{ x: number; y: number }>,
  pct: number
): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1 || pct <= 0) return points[0];
  if (pct >= 100) return points[points.length - 1];
  const exact = (pct / 100) * (points.length - 1);
  const idx = Math.floor(exact);
  const frac = exact - idx;
  const a = points[idx];
  const b = points[Math.min(points.length - 1, idx + 1)];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
  };
}

function MazeContourLoader({
  progress,
  aspectRatio,
  seed,
}: {
  progress: number;
  aspectRatio: AspectRatio;
  seed: number;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(progress)));
  const maze = useMemo(() => generateRandomMaze(aspectRatio), [aspectRatio, seed]);
  const tip = useMemo(() => getPointAtProgress(maze.points, pct), [maze.points, pct]);
  const startPt = maze.points[0];
  const endPt = maze.points[maze.points.length - 1];

  const boxSizeClass =
    aspectRatio === "16:9"
      ? "w-[356px] max-w-[82vw]"
      : aspectRatio === "9:16"
        ? "w-[228px] max-w-[72vw]"
        : "w-[280px] max-w-[78vw]";

  return (
    <div className="relative flex flex-col items-center justify-center py-3 select-none">
      <div className={`relative ${boxSizeClass}`}>
        <svg
          viewBox={`0 0 ${maze.viewW} ${maze.viewH}`}
          className="w-full h-auto overflow-visible"
          aria-label={`Progreso ${pct}%`}
        >
          <defs>
            <linearGradient id="vieaMazeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="52%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#818cf8" />
            </linearGradient>
            <radialGradient id="vieaMazeAmbient" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="rgba(34,211,238,0.16)" />
              <stop offset="100%" stopColor="rgba(9,9,14,0.96)" />
            </radialGradient>
            <filter id="vieaMazeGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Fondo rectangular del formato del video */}
          <rect
            x={maze.pad - 4}
            y={maze.pad - 4}
            width={maze.cols * maze.cellSize + 8}
            height={maze.rows * maze.cellSize + 8}
            rx={14}
            fill="url(#vieaMazeAmbient)"
          />

          {/* Paredes internas del laberinto aleatorio */}
          <path
            d={maze.wallsPath}
            fill="none"
            stroke="rgba(148,163,184,0.22)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Marco rectangular exterior base */}
          <path
            d={maze.borderPath}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="2.5"
            pathLength={100}
          />

          {/* Contorno luminoso exterior sincronizado con el avance */}
          <path
            d={maze.borderPath}
            fill="none"
            stroke="url(#vieaMazeGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - pct}
            filter="url(#vieaMazeGlow)"
            style={{
              transition: "stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />

          {/* Halo suave del recorrido resuelto */}
          <path
            d={maze.solutionPath}
            fill="none"
            stroke="rgba(34,211,238,0.32)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - pct}
            style={{
              transition: "stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />

          {/* Trazo neón principal que resuelve el laberinto de 0% a 100% */}
          <path
            d={maze.solutionPath}
            fill="none"
            stroke="url(#vieaMazeGrad)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - pct}
            filter="url(#vieaMazeGlow)"
            style={{
              transition: "stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />

          {/* Nodo inicio */}
          {startPt && (
            <circle
              cx={startPt.x}
              cy={startPt.y}
              r="3.2"
              fill="#22d3ee"
              opacity="0.9"
            />
          )}

          {/* Nodo meta */}
          {endPt && (
            <circle
              cx={endPt.x}
              cy={endPt.y}
              r={pct >= 100 ? "4.5" : "3.2"}
              fill={pct >= 100 ? "#34d399" : "rgba(129,140,248,0.55)"}
              stroke="#e0f2fe"
              strokeWidth="1"
            />
          )}

          {/* Chispa luminosa en la punta activa del laberinto */}
          <circle
            cx={tip.x}
            cy={tip.y}
            r="6.5"
            fill="rgba(34,211,238,0.38)"
            className="animate-pulse"
          />
          <circle
            cx={tip.x}
            cy={tip.y}
            r="3.2"
            fill="#ffffff"
            filter="url(#vieaMazeGlow)"
          />
        </svg>

        {/* Porcentaje grande minimalista integrado al centro */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="px-4 py-1.5 rounded-2xl bg-zinc-950/75 backdrop-blur-md border border-cyan-400/25 shadow-[0_0_28px_rgba(0,0,0,0.85)] flex flex-col items-center">
            <span className="font-mono text-3xl sm:text-4xl font-black tracking-tight text-white tabular-nums drop-shadow-[0_0_16px_rgba(34,211,238,0.55)] leading-none">
              {pct}%
            </span>
            <span className="mt-1 text-[9px] font-mono tracking-widest uppercase text-cyan-300/80">
              {aspectRatio}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RenderModal({
  onClose,
  onOpenSettings,
}: {
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const {
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    aspectRatio,
    connection,
    exportProjectPayload,
  } = useEditorStore();

  const [job, setJob] = useState<CloudJobStatus | null>(null);
  const [mazeSeed, setMazeSeed] = useState<number>(() => Math.random());
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<"mp4" | "mp3" | "gif">("mp4");
  const [exportQuality, setExportQuality] = useState<ExportQuality>("1080p");
  const [exportBitrate, setExportBitrate] = useState<ExportBitrateProfile>("high");
  const [fps, setFps] = useState<30 | 60>(30);

  const hasLocalOnly =
    clips.some((c) => c.origin === "local") ||
    overlayVideos.some((v) => v.origin === "local") ||
    audioClips.some((a) => a.origin === "local") ||
    imageOverlays.some((i) => i.origin === "local");

  const hasContent =
    exportFormat === "mp3"
      ? clips.length > 0 || audioClips.length > 0
      : clips.length > 0;

  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error") return;
    const timer = setInterval(async () => {
      try {
        const latest = await fetchJobStatus(connection, job.id);
        setJob(latest);
      } catch {
        setError("Error de conexión.");
      }
    }, 1800);
    return () => clearInterval(timer);
  }, [job, connection]);

  const handleStartRender = async () => {
    if (!connection.apiUrl) {
      onClose();
      onOpenSettings();
      return;
    }
    setStarting(true);
    setError(null);
    setMazeSeed(Math.random());
    try {
      const payload = exportProjectPayload({
        exportFormat,
        exportQuality,
        exportBitrate,
        fps,
      });
      const jobId = await requestCloudRender(connection, payload);
      setJob({
        id: jobId,
        type: "render",
        status: "queued",
        progress: 2,
        exportFormat,
        message: "",
      });
    } catch {
      setError("No se pudo iniciar.");
    } finally {
      setStarting(false);
    }
  };

  const isLoading = Boolean(job && (job.status === "queued" || job.status === "running"));
  const isDone = Boolean(job && job.status === "done" && job.driveFileId);

  const doneStreamUrl =
    isDone && job?.driveFileId
      ? buildRenderStreamUrl(connection, job.driveFileId, {
          download: false,
          name: job.outputName,
        })
      : null;

  const doneDownloadUrl =
    isDone && job?.driveFileId
      ? buildRenderStreamUrl(connection, job.driveFileId, {
          download: true,
          name: job.outputName,
        })
      : null;

  const doneFormat =
    job?.exportFormat ||
    (job?.mimeType?.startsWith("audio/")
      ? "mp3"
      : job?.mimeType === "image/gif"
        ? "gif"
        : exportFormat);

  // VENTANA DE CARGA CON LABERINTO ALEATORIO ADAPTADO AL FORMATO DEL VIDEO (16:9 / 9:16 / 1:1)
  if (isLoading && job) {
    return (
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
        <div
          className={`rounded-3xl border border-zinc-800/90 bg-zinc-950/95 p-6 shadow-[0_0_60px_rgba(0,0,0,0.9)] flex flex-col items-center relative ${
            aspectRatio === "16:9" ? "w-full max-w-md" : "w-full max-w-xs"
          }`}
        >
          <button
            onClick={onClose}
            className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition cursor-pointer z-10"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>

          <MazeContourLoader
            progress={job.progress}
            aspectRatio={aspectRatio}
            seed={mazeSeed}
          />
        </div>
      </div>
    );
  }

  // VENTANA DE RESULTADO: SOLO EL VIDEO RECIÉN GENERADO + DESCARGA DIRECTA
  if (isDone && doneStreamUrl && doneDownloadUrl && job) {
    return (
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-2xl flex flex-col">
          <div className="px-4 py-3 flex items-center justify-between border-b border-zinc-800/80">
            <span className="text-sm font-semibold text-zinc-100">Listo</span>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-black flex items-center justify-center p-3">
            {doneFormat === "mp3" ? (
              <div className="w-full py-6 px-3 flex flex-col items-center gap-3">
                <Music className="w-10 h-10 text-emerald-400" />
                <audio controls src={doneStreamUrl} className="w-full" />
              </div>
            ) : doneFormat === "gif" ? (
              <img
                src={doneStreamUrl}
                alt="GIF"
                className="max-h-[55vh] rounded-xl object-contain"
              />
            ) : (
              <video
                controls
                playsInline
                autoPlay
                src={doneStreamUrl}
                className="w-full max-h-[55vh] rounded-xl bg-black"
              />
            )}
          </div>

          <div className="p-4 flex items-center gap-2.5 border-t border-zinc-800/80">
            <a
              href={doneDownloadUrl}
              download={job.outputName || "video.mp4"}
              className="flex-1 inline-flex items-center justify-center gap-2 text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 py-2.5 rounded-xl transition shadow-lg"
            >
              <Download className="w-4 h-4" />
              <span>Descargar</span>
            </a>
            <button
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // VENTANA DE CONFIGURACIÓN MINIMALISTA
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-100">Exportar</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Formato */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              onClick={() => setExportFormat("mp4")}
              className={`flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border transition cursor-pointer ${
                exportFormat === "mp4"
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                  : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Film className="w-3.5 h-3.5" /> MP4
            </button>
            <button
              onClick={() => setExportFormat("mp3")}
              className={`flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border transition cursor-pointer ${
                exportFormat === "mp3"
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                  : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Music className="w-3.5 h-3.5" /> MP3
            </button>
            <button
              onClick={() => setExportFormat("gif")}
              className={`flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border transition cursor-pointer ${
                exportFormat === "gif"
                  ? "bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200 font-semibold"
                  : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" /> GIF
            </button>
          </div>

          {exportFormat === "mp4" && (
            <>
              {/* Resolución */}
              <div className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Resolución
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "720p", label: "720p" },
                      { id: "1080p", label: "1080p" },
                      { id: "2k", label: "2K" },
                      { id: "4k", label: "4K" },
                    ] as Array<{ id: ExportQuality; label: string }>
                  ).map((q) => (
                    <button
                      key={q.id}
                      onClick={() => setExportQuality(q.id)}
                      className={`text-xs py-2 rounded-xl border transition cursor-pointer ${
                        exportQuality === q.id
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                          : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Calidad y FPS */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Calidad
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "standard", label: "Normal" },
                        { id: "high", label: "Alta" },
                        { id: "master", label: "Máx." },
                      ] as Array<{ id: ExportBitrateProfile; label: string }>
                    ).map((b) => (
                      <button
                        key={b.id}
                        onClick={() => setExportBitrate(b.id)}
                        className={`text-[11px] py-2 rounded-xl border transition cursor-pointer ${
                          exportBitrate === b.id
                            ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                            : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    FPS
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {([30, 60] as const).map((rate) => (
                      <button
                        key={rate}
                        onClick={() => setFps(rate)}
                        className={`text-xs py-2 rounded-xl border transition cursor-pointer ${
                          fps === rate
                            ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                            : "bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {rate}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {hasLocalOnly && (
          <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Cargando archivos...</span>
          </div>
        )}

        {(error || job?.status === "error") && (
          <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 px-3 py-2 rounded-xl">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error || "Error al generar."}</span>
          </div>
        )}

        <button
          onClick={handleStartRender}
          disabled={starting || hasLocalOnly || !hasContent}
          className="w-full viea-btn-primary py-3 rounded-xl text-sm font-bold transition cursor-pointer disabled:opacity-40 shadow-lg"
        >
          {starting ? "..." : "Generar"}
        </button>
      </div>
    </div>
  );
}
