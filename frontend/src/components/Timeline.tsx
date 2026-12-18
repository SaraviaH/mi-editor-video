import { useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Bookmark,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  Music,
  Redo2,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  getAudioClipDuration,
  getClipDuration,
  getTotalTimelineDuration,
  useEditorStore,
} from "../store/useEditorStore";
import { AudioTrackId } from "../types/editor";
import { createLocalAssetFromFile, detectMediaKind } from "../utils/media";

export function Timeline() {
  const {
    assets,
    clips,
    audioClips,
    imageOverlays,
    overlays,
    markers,
    tracks,
    selectedClipId,
    selectedAudioId,
    selectedImageId,
    selectedOverlayId,
    currentTime,
    zoom,
    snapEnabled,
    activeTool,
    past,
    future,
    setZoom,
    setSnapEnabled,
    setActiveTool,
    toggleTrackControl,
    setCurrentTime,
    setIsPlaying,
    selectClip,
    selectAudio,
    selectImage,
    selectOverlay,
    addLocalAsset,
    addClipFromAsset,
    addAudioFromAsset,
    addImageOverlayFromAsset,
    extractAudioFromClip,
    splitAtTime,
    reorderClip,
    deleteClip,
    deleteAudioClip,
    deleteImageOverlay,
    deleteOverlay,
    addTextOverlay,
    addMarker,
    removeMarker,
    updateClip,
    updateAudioClip,
    updateImageOverlay,
    updateOverlay,
    undo,
    redo,
  } = useEditorStore();

  const tracksRef = useRef<HTMLDivElement>(null);
  const [draggedVideoIdx, setDraggedVideoIdx] = useState<number | null>(null);
  const [hoverTrack, setHoverTrack] = useState<string | null>(null);

  const totalDuration = useMemo(
    () => getTotalTimelineDuration(clips, audioClips, overlays, imageOverlays),
    [clips, audioClips, overlays, imageOverlays]
  );
  const rulerDuration = Math.max(20, Math.ceil(totalDuration + 10));
  const timelineWidth = rulerDuration * zoom;

  let cursor = 0;
  const positionedClips = clips.map((clip, index) => {
    const start = cursor;
    const duration = getClipDuration(clip);
    cursor += duration;
    return { clip, index, start, duration };
  });

  const snapPoints = useMemo(() => {
    const pts = [0, currentTime, ...markers.map((m) => m.time)];
    let c = 0;
    for (const clip of clips) {
      pts.push(c);
      c += getClipDuration(clip);
      pts.push(c);
    }
    for (const a of audioClips) {
      pts.push(a.timelineStart);
      pts.push(a.timelineStart + getAudioClipDuration(a));
    }
    return pts;
  }, [clips, audioClips, currentTime, markers]);

  const applySnap = (time: number): number => {
    if (!snapEnabled) return Math.max(0, time);
    const thresholdSec = 10 / zoom;
    let best = time;
    let minDist = thresholdSec;
    for (const p of snapPoints) {
      const dist = Math.abs(time - p);
      if (dist < minDist) {
        minDist = dist;
        best = p;
      }
    }
    return Math.max(0, best);
  };

  const clientXToTime = (clientX: number): number => {
    const el = tracksRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, x / zoom);
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    const seek = (clientX: number) => {
      setIsPlaying(false);
      setCurrentTime(clientXToTime(clientX));
    };
    seek(e.clientX);
    const onMove = (ev: MouseEvent) => seek(ev.clientX);
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startVideoTrim = (
    e: React.MouseEvent,
    clipId: string,
    edge: "start" | "end",
    initialVal: number,
    speed: number
  ) => {
    e.stopPropagation();
    if (tracks.V1.locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const deltaSrc = ((ev.clientX - startX) / zoom) * (speed || 1);
      if (edge === "start") updateClip(clipId, { sourceStart: initialVal + deltaSrc });
      else updateClip(clipId, { sourceEnd: initialVal + deltaSrc });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startAudioMove = (
    e: React.MouseEvent,
    audioId: string,
    track: AudioTrackId,
    initialTimelineStart: number
  ) => {
    if (activeTool === "razor") {
      e.stopPropagation();
      selectAudio(audioId);
      splitAtTime(clientXToTime(e.clientX));
      return;
    }
    e.stopPropagation();
    selectAudio(audioId);
    if (tracks[track].locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const rawTime = initialTimelineStart + (ev.clientX - startX) / zoom;
      updateAudioClip(audioId, { timelineStart: applySnap(rawTime) });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startAudioTrim = (
    e: React.MouseEvent,
    audioId: string,
    track: AudioTrackId,
    edge: "start" | "end",
    initialVal: number,
    initialTimelineStart: number
  ) => {
    e.stopPropagation();
    if (tracks[track].locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const delta = (ev.clientX - startX) / zoom;
      if (edge === "start") {
        const nextSrcStart = Math.max(0, initialVal + delta);
        const shift = nextSrcStart - initialVal;
        updateAudioClip(audioId, {
          sourceStart: nextSrcStart,
          timelineStart: Math.max(0, initialTimelineStart + shift),
        });
      } else {
        updateAudioClip(audioId, { sourceEnd: initialVal + delta });
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startOverlayMove = (
    e: React.MouseEvent,
    ovId: string,
    initialStart: number,
    initialEnd: number
  ) => {
    e.stopPropagation();
    selectOverlay(ovId);
    if (tracks.T1.locked) return;
    const startX = e.clientX;
    const dur = initialEnd - initialStart;
    const onMove = (ev: MouseEvent) => {
      const nextStart = applySnap(initialStart + (ev.clientX - startX) / zoom);
      updateOverlay(ovId, { startTime: nextStart, endTime: nextStart + dur });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startOverlayTrim = (
    e: React.MouseEvent,
    ovId: string,
    edge: "start" | "end",
    initialVal: number
  ) => {
    e.stopPropagation();
    if (tracks.T1.locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const nextVal = applySnap(initialVal + (ev.clientX - startX) / zoom);
      if (edge === "start") updateOverlay(ovId, { startTime: nextVal });
      else updateOverlay(ovId, { endTime: nextVal });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startImageMove = (
    e: React.MouseEvent,
    imgId: string,
    initialStart: number,
    initialEnd: number
  ) => {
    e.stopPropagation();
    selectImage(imgId);
    if (tracks.I1.locked) return;
    const startX = e.clientX;
    const dur = initialEnd - initialStart;
    const onMove = (ev: MouseEvent) => {
      const nextStart = applySnap(initialStart + (ev.clientX - startX) / zoom);
      updateImageOverlay(imgId, { startTime: nextStart, endTime: nextStart + dur });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startImageTrim = (
    e: React.MouseEvent,
    imgId: string,
    edge: "start" | "end",
    initialVal: number
  ) => {
    e.stopPropagation();
    if (tracks.I1.locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const nextVal = applySnap(initialVal + (ev.clientX - startX) / zoom);
      if (edge === "start") updateImageOverlay(imgId, { startTime: nextVal });
      else updateImageOverlay(imgId, { endTime: nextVal });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleTrackDrop = async (
    e: React.DragEvent,
    targetTrack: "I1" | "V1" | "A1" | "A2"
  ) => {
    e.preventDefault();
    setHoverTrack(null);
    const dropTime = applySnap(clientXToTime(e.clientX));

    const assetId = e.dataTransfer.getData("application/x-editor-asset");
    if (assetId) {
      const asset = assets.find((a) => a.id === assetId);
      if (!asset || !asset.hasProxy) return;
      if (asset.kind === "image" || targetTrack === "I1") {
        if (asset.kind === "image") addImageOverlayFromAsset(asset, dropTime);
      } else if (targetTrack === "V1" && asset.kind === "video") {
        addClipFromAsset(asset);
      } else {
        const audioTrack: AudioTrackId = targetTrack === "A2" ? "A2" : "A1";
        addAudioFromAsset(asset, audioTrack, dropTime);
      }
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (const file of Array.from(e.dataTransfer.files)) {
        const kind = detectMediaKind(file);
        if (!kind) continue;
        const created = await createLocalAssetFromFile(file);
        if (!created) continue;
        addLocalAsset(created);
        if (created.kind === "image") {
          addImageOverlayFromAsset(created, dropTime);
        } else if (created.kind === "video" && targetTrack === "V1") {
          addClipFromAsset(created);
        } else {
          const audioTrack: AudioTrackId = targetTrack === "A2" ? "A2" : "A1";
          addAudioFromAsset(created, audioTrack, dropTime);
        }
      }
    }
  };

  const handleFitZoom = () => {
    const el = tracksRef.current;
    if (!el || totalDuration <= 0) return;
    setZoom((el.clientWidth - 60) / Math.max(5, totalDuration));
  };

  const tickStep = zoom >= 70 ? 1 : zoom >= 30 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= rulerDuration; s += tickStep) ticks.push(s);

  const renderAudioTrack = (trackId: AudioTrackId) => {
    const trackClips = audioClips.filter((a) => a.track === trackId);
    const isMuted = tracks[trackId].muted;
    const isLocked = tracks[trackId].locked;

    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setHoverTrack(trackId);
        }}
        onDragLeave={() => setHoverTrack(null)}
        onDrop={(e) => handleTrackDrop(e, trackId)}
        className={`h-12 border-b border-zinc-800/70 relative transition ${
          hoverTrack === trackId
            ? "bg-emerald-500/10 ring-1 ring-inset ring-emerald-400/50"
            : "bg-[#0b0e0d]"
        } ${isMuted ? "opacity-45" : ""}`}
      >
        {trackClips.length === 0 && (
          <div className="absolute inset-0 flex items-center pl-4 text-[10px] text-zinc-700 pointer-events-none">
            Arrastra aquí música o audios ({trackId === "A1" ? "Música" : "Voz / SFX"})
          </div>
        )}

        {trackClips.map((aclip) => {
          const dur = getAudioClipDuration(aclip);
          const left = aclip.timelineStart * zoom;
          const width = Math.max(26, dur * zoom);
          const selected = aclip.id === selectedAudioId;

          return (
            <div
              key={aclip.id}
              onMouseDown={(e) =>
                startAudioMove(e, aclip.id, trackId, aclip.timelineStart)
              }
              className={`absolute top-1 bottom-1 rounded-md border overflow-hidden select-none transition ${
                activeTool === "razor"
                  ? "cursor-crosshair"
                  : isLocked
                    ? "cursor-not-allowed"
                    : "cursor-grab active:cursor-grabbing"
              } ${
                selected
                  ? "bg-emerald-700/75 border-white ring-1 ring-white"
                  : "bg-emerald-800/55 border-emerald-500/60 hover:bg-emerald-700/60"
              }`}
              style={{ left: `${left}px`, width: `${width}px` }}
            >
              <div className="absolute inset-0 flex items-center gap-[1px] px-1 opacity-55 pointer-events-none">
                {(aclip.waveform || []).slice(0, 64).map((p, idx) => (
                  <div
                    key={idx}
                    className="flex-1 bg-emerald-300 rounded-full"
                    style={{ height: `${Math.max(10, Math.round(p * 82))}%` }}
                  />
                ))}
              </div>
              <div
                onMouseDown={(e) =>
                  startAudioTrim(
                    e,
                    aclip.id,
                    trackId,
                    "start",
                    aclip.sourceStart,
                    aclip.timelineStart
                  )
                }
                className="absolute left-0 top-0 bottom-0 w-2 bg-white/20 hover:bg-white/60 cursor-ew-resize z-10"
              />
              <div
                onMouseDown={(e) =>
                  startAudioTrim(
                    e,
                    aclip.id,
                    trackId,
                    "end",
                    aclip.sourceEnd,
                    aclip.timelineStart
                  )
                }
                className="absolute right-0 top-0 bottom-0 w-2 bg-white/20 hover:bg-white/60 cursor-ew-resize z-10"
              />
              <div className="relative z-10 px-2 py-0.5 flex items-center justify-between text-[10px] font-medium text-emerald-50 drop-shadow">
                <span className="truncate inline-flex items-center gap-1">
                  <Music className="w-2.5 h-2.5 shrink-0" />
                  {aclip.name}
                </span>
                {aclip.muted && <VolumeX className="w-3 h-3 shrink-0" />}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="h-80 border-t border-zinc-800 bg-[#0b0b0e] flex flex-col shrink-0 select-none">
      {/* Barra de herramientas Pro */}
      <div className="h-10 border-b border-zinc-800/90 px-3 flex items-center justify-between gap-2 bg-[#0e0e12] overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-md p-0.5">
            <button
              onClick={() => setActiveTool("select")}
              className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded transition cursor-pointer ${
                activeTool === "select"
                  ? "bg-zinc-800 text-cyan-300 font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Mover (V)"
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mover</span>
            </button>
            <button
              onClick={() => setActiveTool("razor")}
              className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded transition cursor-pointer ${
                activeTool === "razor"
                  ? "bg-rose-500/20 text-rose-300 font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Cuchilla: clic sobre clip para cortar (C)"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cuchilla</span>
            </button>
          </div>

          <button
            onClick={() => splitAtTime()}
            disabled={clips.length === 0 && audioClips.length === 0}
            className="inline-flex items-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2 py-1 rounded-md cursor-pointer disabled:opacity-35"
            title="Dividir en el cabezal (S)"
          >
            <Scissors className="w-3.5 h-3.5 text-cyan-400" />
            <span>Dividir (S)</span>
          </button>

          <button
            onClick={() => selectedClipId && extractAudioFromClip(selectedClipId)}
            disabled={!selectedClipId}
            className="inline-flex items-center gap-1 text-[11px] bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 px-2 py-1 rounded-md cursor-pointer disabled:opacity-30"
            title="Extraer el audio del clip de video seleccionado a A1/A2"
          >
            <AudioLines className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Extraer Audio</span>
          </button>

          <button
            onClick={() => addTextOverlay()}
            className="inline-flex items-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2 py-1 rounded-md cursor-pointer"
            title="Agregar texto o subtítulo"
          >
            <Type className="w-3.5 h-3.5 text-amber-400" />
            <span>+ Texto</span>
          </button>

          <button
            onClick={() => addMarker()}
            className="inline-flex items-center gap-1 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 px-2 py-1 rounded-md cursor-pointer"
            title="Añadir marcador en el cabezal (M)"
          >
            <Bookmark className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden lg:inline">Marcador (M)</span>
          </button>

          <button
            onClick={() => {
              if (selectedClipId) deleteClip(selectedClipId);
              else if (selectedAudioId) deleteAudioClip(selectedAudioId);
              else if (selectedImageId) deleteImageOverlay(selectedImageId);
              else if (selectedOverlayId) deleteOverlay(selectedOverlayId);
            }}
            disabled={
              !selectedClipId &&
              !selectedAudioId &&
              !selectedImageId &&
              !selectedOverlayId
            }
            className="p-1.5 rounded-md bg-zinc-900 hover:bg-rose-500/20 border border-zinc-800 text-zinc-300 hover:text-rose-300 cursor-pointer disabled:opacity-30"
            title="Eliminar seleccionado (Supr)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-zinc-800 mx-0.5" />

          <button
            onClick={undo}
            disabled={past.length === 0}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
            title="Deshacer (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
            title="Rehacer (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setSnapEnabled(!snapEnabled)}
            className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border transition cursor-pointer ${
              snapEnabled
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-zinc-900 border-zinc-800 text-zinc-500"
            }`}
            title="Imán (snapping)"
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Imán</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setZoom(zoom - 12)}
              className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={14}
              max={160}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-20 accent-cyan-500"
            />
            <button
              onClick={() => setZoom(zoom + 12)}
              className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleFitZoom}
              className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
              title="Ajustar zoom al proyecto"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Cuerpo multipista */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Cabeceras de pista */}
        <div className="w-36 border-r border-zinc-800/90 bg-[#0d0d11] shrink-0 flex flex-col text-[11px] overflow-y-hidden">
          <div className="h-7 border-b border-zinc-800/90 px-2.5 flex items-center text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Pistas
          </div>

          <div className="h-9 border-b border-zinc-800/70 px-2.5 flex items-center justify-between">
            <span className="font-semibold text-amber-400/90">T1 · Texto</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("T1", "hidden")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.T1.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("T1", "locked")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.T1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-10 border-b border-zinc-800/70 px-2.5 flex items-center justify-between">
            <span className="font-semibold text-fuchsia-400/90">I1 · Imagen</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("I1", "hidden")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.I1.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("I1", "locked")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.I1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-14 border-b border-zinc-800/70 px-2.5 flex items-center justify-between">
            <span className="font-semibold text-cyan-400/90">V1 · Video</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("V1", "hidden")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V1.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("V1", "muted")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V1.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("V1", "locked")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-12 border-b border-zinc-800/70 px-2.5 flex items-center justify-between">
            <span className="font-semibold text-emerald-400/90">A1 · Música</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("A1", "muted")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A1.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("A1", "locked")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-12 border-b border-zinc-800/70 px-2.5 flex items-center justify-between">
            <span className="font-semibold text-teal-400/90">A2 · Voz/SFX</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("A2", "muted")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A2.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("A2", "locked")}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A2.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Carriles */}
        <div ref={tracksRef} className="flex-1 overflow-x-auto overflow-y-auto relative">
          <div className="relative min-h-full" style={{ width: `${timelineWidth}px` }}>
            {/* Regla de tiempo + Marcadores */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="h-7 border-b border-zinc-800/90 bg-zinc-900/70 relative cursor-ew-resize sticky top-0 z-20"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 h-full border-l border-zinc-700/70 pl-1 text-[10px] font-mono text-zinc-400 flex items-center"
                  style={{ left: `${sec * zoom}px` }}
                >
                  {sec}s
                </div>
              ))}
              {markers.map((m) => (
                <button
                  key={m.id}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (e.button === 2) removeMarker(m.id);
                    else setCurrentTime(m.time);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    removeMarker(m.id);
                  }}
                  className="absolute top-0.5 -ml-2 px-1 py-0.5 rounded bg-cyan-500 text-zinc-950 font-bold text-[9px] shadow cursor-pointer hover:bg-cyan-300 z-30"
                  style={{ left: `${m.time * zoom}px` }}
                  title={`${m.label} (${m.time}s) — Clic para ir, clic derecho para borrar`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Pista T1: Textos */}
            <div
              className={`h-9 border-b border-zinc-800/70 relative bg-[#0c0c10] ${
                tracks.T1.hidden ? "opacity-40" : ""
              }`}
            >
              {overlays.map((ov) => {
                const left = ov.startTime * zoom;
                const width = Math.max(28, (ov.endTime - ov.startTime) * zoom);
                const selected = ov.id === selectedOverlayId;
                return (
                  <div
                    key={ov.id}
                    onMouseDown={(e) => startOverlayMove(e, ov.id, ov.startTime, ov.endTime)}
                    className={`absolute top-1 bottom-1 rounded-md px-2 flex items-center text-[11px] font-medium truncate border transition cursor-grab active:cursor-grabbing ${
                      selected
                        ? "bg-amber-500/40 border-white text-amber-50 ring-1 ring-white"
                        : "bg-amber-500/20 border-amber-500/45 text-amber-200 hover:bg-amber-500/30"
                    }`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    <div
                      onMouseDown={(e) => startOverlayTrim(e, ov.id, "start", ov.startTime)}
                      className="absolute left-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/70 cursor-ew-resize"
                    />
                    <span className="truncate">{ov.text}</span>
                    <div
                      onMouseDown={(e) => startOverlayTrim(e, ov.id, "end", ov.endTime)}
                      className="absolute right-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/70 cursor-ew-resize"
                    />
                  </div>
                );
              })}
            </div>

            {/* Pista I1: Imágenes / Logos / Freeze Frame */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setHoverTrack("I1");
              }}
              onDragLeave={() => setHoverTrack(null)}
              onDrop={(e) => handleTrackDrop(e, "I1")}
              className={`h-10 border-b border-zinc-800/70 relative transition ${
                hoverTrack === "I1"
                  ? "bg-fuchsia-500/15 ring-1 ring-inset ring-fuchsia-400/50"
                  : "bg-[#100c14]"
              } ${tracks.I1.hidden ? "opacity-40" : ""}`}
            >
              {imageOverlays.length === 0 && (
                <div className="absolute inset-0 flex items-center pl-4 text-[10px] text-zinc-700 pointer-events-none">
                  Arrastra aquí logos, imágenes PNG o usa «Congelar» en el monitor
                </div>
              )}
              {imageOverlays.map((img) => {
                const left = img.startTime * zoom;
                const width = Math.max(28, (img.endTime - img.startTime) * zoom);
                const selected = img.id === selectedImageId;
                return (
                  <div
                    key={img.id}
                    onMouseDown={(e) => startImageMove(e, img.id, img.startTime, img.endTime)}
                    className={`absolute top-1 bottom-1 rounded-md px-2 flex items-center gap-1.5 text-[11px] font-medium truncate border transition cursor-grab active:cursor-grabbing ${
                      selected
                        ? "bg-fuchsia-600/55 border-white text-white ring-1 ring-white"
                        : "bg-fuchsia-700/35 border-fuchsia-500/50 text-fuchsia-100 hover:bg-fuchsia-600/45"
                    }`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    <div
                      onMouseDown={(e) => startImageTrim(e, img.id, "start", img.startTime)}
                      className="absolute left-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/70 cursor-ew-resize"
                    />
                    <ImageIcon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{img.name}</span>
                    <div
                      onMouseDown={(e) => startImageTrim(e, img.id, "end", img.endTime)}
                      className="absolute right-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/70 cursor-ew-resize"
                    />
                  </div>
                );
              })}
            </div>

            {/* Pista V1: Video */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setHoverTrack("V1");
              }}
              onDragLeave={() => setHoverTrack(null)}
              onDrop={(e) => handleTrackDrop(e, "V1")}
              className={`h-14 border-b border-zinc-800/70 relative transition ${
                hoverTrack === "V1"
                  ? "bg-cyan-500/10 ring-1 ring-inset ring-cyan-400/50"
                  : "bg-[#0d1014]"
              } ${tracks.V1.hidden ? "opacity-40" : ""}`}
            >
              {positionedClips.length === 0 && (
                <div className="absolute inset-0 flex items-center pl-4 text-[11px] text-zinc-600 pointer-events-none">
                  Arrastra aquí tus clips de video desde tu PC o desde la Bandeja de Medios
                </div>
              )}

              {positionedClips.map(({ clip, index, start, duration }) => {
                const left = start * zoom;
                const width = Math.max(28, duration * zoom);
                const selected = clip.id === selectedClipId;
                return (
                  <div
                    key={clip.id}
                    draggable={activeTool === "select" && !tracks.V1.locked}
                    onDragStart={(e) => {
                      setDraggedVideoIdx(index);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      if (draggedVideoIdx !== null && draggedVideoIdx !== index) {
                        e.preventDefault();
                      }
                    }}
                    onDrop={(e) => {
                      if (draggedVideoIdx !== null && draggedVideoIdx !== index) {
                        e.preventDefault();
                        e.stopPropagation();
                        reorderClip(draggedVideoIdx, index);
                        setDraggedVideoIdx(null);
                      }
                    }}
                    onDragEnd={() => setDraggedVideoIdx(null)}
                    onClick={(e) => {
                      if (activeTool === "razor") {
                        e.stopPropagation();
                        selectClip(clip.id);
                        splitAtTime(clientXToTime(e.clientX));
                      } else {
                        selectClip(clip.id);
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-lg border bg-gradient-to-b overflow-hidden flex flex-col justify-between px-2.5 py-1 transition ${
                      clip.color
                    } ${
                      activeTool === "razor"
                        ? "cursor-crosshair"
                        : "cursor-grab active:cursor-grabbing"
                    } ${selected ? "ring-2 ring-white border-white z-10" : "opacity-92 hover:opacity-100"}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    {clip.thumbnailUrl && (
                      <div
                        className="absolute inset-0 opacity-25 bg-repeat-x bg-center pointer-events-none"
                        style={{
                          backgroundImage: `url(${clip.thumbnailUrl})`,
                          backgroundSize: "auto 100%",
                        }}
                      />
                    )}
                    <div
                      onMouseDown={(e) =>
                        startVideoTrim(e, clip.id, "start", clip.sourceStart, clip.speed)
                      }
                      className="absolute left-0 top-0 bottom-0 w-2 bg-white/25 hover:bg-white/75 cursor-ew-resize z-20"
                    />
                    <div
                      onMouseDown={(e) =>
                        startVideoTrim(e, clip.id, "end", clip.sourceEnd, clip.speed)
                      }
                      className="absolute right-0 top-0 bottom-0 w-2 bg-white/25 hover:bg-white/75 cursor-ew-resize z-20"
                    />

                    <p className="relative z-10 text-[11px] font-semibold text-white truncate drop-shadow pr-1">
                      {clip.name}
                    </p>
                    <div className="relative z-10 flex items-center gap-1.5 text-[10px] text-white/90 font-mono drop-shadow">
                      <span>{duration.toFixed(1)}s</span>
                      {clip.speed !== 1 && (
                        <span className="bg-black/40 px-1 rounded">{clip.speed}x</span>
                      )}
                      {clip.transitionIn !== "none" && (
                        <Sparkles className="w-3 h-3 text-amber-300" />
                      )}
                      {(clip.muted || tracks.V1.muted) && <VolumeX className="w-3 h-3" />}
                    </div>
                  </div>
                );
              })}
            </div>

            {renderAudioTrack("A1")}
            {renderAudioTrack("A2")}

            {/* Cabezal (Playhead) */}
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-rose-500 pointer-events-none z-30 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
              style={{ left: `${currentTime * zoom}px` }}
            >
              <div className="w-3 h-3 -ml-[5px] bg-rose-500 rotate-45 -mt-1.5 rounded-[2px]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
