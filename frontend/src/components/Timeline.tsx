import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Bookmark,
  Copy,
  Crop,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  Music,
  Plus,
  Rewind,
  Rows3,
  Scissors,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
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
  getVideoOverlayDuration,
  useEditorStore,
} from "../store/useEditorStore";
import { AudioTrackId } from "../types/editor";
import { importMediaFileWithPersistence } from "../utils/cloudSync";
import {
  ensureFilmstrip,
  ensureRealWaveform,
  getCachedFilmstrip,
  getCachedWaveform,
  selectClipFrames,
  sliceWaveformForClip,
  subscribeFilmstrips,
  subscribeWaveforms,
} from "../utils/mediaPreviews";
import { VideoCropModal } from "./VideoCropModal";
import { AudioEditorModal } from "./AudioEditorModal";
import { Inspector } from "./Inspector";

interface ContextMenuState {
  x: number;
  y: number;
  kind: "video" | "pip" | "audio" | "image" | "text";
  id: string;
  atTime: number;
}

export function Timeline() {
  const {
    assets,
    clips,
    overlayVideos,
    audioClips,
    imageOverlays,
    overlays,
    markers,
    tracks,
    selectedClipId,
    selectedVideoOverlayId,
    selectedAudioId,
    selectedImageId,
    selectedOverlayId,
    currentTime,
    zoom,
    snapEnabled,
    activeTool,
    bottomTab,
    expandedPreview,
    setZoom,
    setSnapEnabled,
    setActiveTool,
    setBottomTab,
    toggleTrackControl,
    setCurrentTime,
    setIsPlaying,
    selectClip,
    selectVideoOverlay,
    selectAudio,
    selectImage,
    selectOverlay,
    addClipFromAsset,
    addVideoOverlayFromAsset,
    addAudioFromAsset,
    addImageOverlayFromAsset,
    extractAudioFromClip,
    splitAtTime,
    reorderClip,
    duplicateClip,
    duplicateAudioClip,
    deleteClip,
    deleteVideoOverlay,
    deleteAudioClip,
    deleteImageOverlay,
    deleteOverlay,
    addTextOverlay,
    addMarker,
    removeMarker,
    updateClip,
    updateVideoOverlay,
    updateAudioClip,
    updateImageOverlay,
    updateOverlay,
  } = useEditorStore();

  const tracksRef = useRef<HTMLDivElement>(null);
  const headersRef = useRef<HTMLDivElement>(null);
  const [draggedVideoIdx, setDraggedVideoIdx] = useState<number | null>(null);
  const [hoverTrack, setHoverTrack] = useState<string | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [cropModalClipId, setCropModalClipId] = useState<string | null>(null);
  const [audioModalClipId, setAudioModalClipId] = useState<string | null>(null);
  const [dockHeight, setDockHeight] = useState<number>(296);
  const [, setPreviewTick] = useState(0);

  const startDockResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const initH = dockHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(210, Math.min(520, initH + (startY - ev.clientY)));
      setDockHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    const unsubF = subscribeFilmstrips(() => setPreviewTick((n) => n + 1));
    const unsubW = subscribeWaveforms(() => setPreviewTick((n) => n + 1));
    return () => {
      unsubF();
      unsubW();
    };
  }, []);

  // Extrae tiras reales de fotogramas para V1/V2 y formas de onda reales para A1/A2 (en cola secuencial)
  useEffect(() => {
    for (const c of clips) {
      if (c.sourceId && c.previewUrl) ensureFilmstrip(c.sourceId, c.previewUrl, 10);
    }
    for (const v of overlayVideos) {
      if (v.sourceId && v.previewUrl) ensureFilmstrip(v.sourceId, v.previewUrl, 8);
    }
  }, [clips, overlayVideos]);

  useEffect(() => {
    for (const a of audioClips) {
      if (a.sourceId && a.previewUrl) ensureRealWaveform(a.sourceId, a.previewUrl, 220);
    }
  }, [audioClips]);

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const totalDuration = useMemo(
    () =>
      getTotalTimelineDuration(
        clips,
        audioClips,
        overlays,
        imageOverlays,
        overlayVideos
      ),
    [clips, audioClips, overlays, imageOverlays, overlayVideos]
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
    for (const v of overlayVideos) {
      pts.push(v.timelineStart);
      pts.push(v.timelineStart + getVideoOverlayDuration(v));
    }
    for (const a of audioClips) {
      pts.push(a.timelineStart);
      pts.push(a.timelineStart + getAudioClipDuration(a));
    }
    return pts;
  }, [clips, overlayVideos, audioClips, currentTime, markers]);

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
    e.preventDefault();
    e.stopPropagation();
    setIsScrubbing(true);
    const seek = (clientX: number) => {
      setIsPlaying(false);
      setCurrentTime(clientXToTime(clientX));
    };
    seek(e.clientX);
    const onMove = (ev: MouseEvent) => {
      ev.preventDefault();
      seek(ev.clientX);
    };
    const onUp = (ev: MouseEvent) => {
      seek(ev.clientX);
      setIsScrubbing(false);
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
    speed: number,
    clipTimelineStart: number,
    otherEdgeVal: number,
    sourceDuration: number
  ) => {
    e.stopPropagation();
    if (tracks.V1.locked) return;
    setIsPlaying(false);
    selectClip(clipId);
    const startX = e.clientX;
    const spd = speed || 1;
    const onMove = (ev: MouseEvent) => {
      const deltaSrc = ((ev.clientX - startX) / zoom) * spd;
      if (edge === "start") {
        const nextStart = Math.max(0, Math.min(otherEdgeVal - 0.15, initialVal + deltaSrc));
        updateClip(clipId, { sourceStart: nextStart });
        setCurrentTime(clipTimelineStart + 0.01);
      } else {
        const nextEnd = Math.max(otherEdgeVal + 0.15, Math.min(sourceDuration, initialVal + deltaSrc));
        updateClip(clipId, { sourceEnd: nextEnd });
        const nextDur = Math.max(0.1, (nextEnd - otherEdgeVal) / spd);
        setCurrentTime(Math.max(clipTimelineStart, clipTimelineStart + nextDur - 0.03));
      }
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
    if (e.button !== 0) return;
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
    if (e.button !== 0) return;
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
    if (e.button !== 0) return;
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

  const startPipMove = (
    e: React.MouseEvent,
    pipId: string,
    initialTimelineStart: number
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    selectVideoOverlay(pipId);
    if (tracks.V2.locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const rawTime = initialTimelineStart + (ev.clientX - startX) / zoom;
      updateVideoOverlay(pipId, { timelineStart: applySnap(rawTime) });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startPipTrim = (
    e: React.MouseEvent,
    pipId: string,
    edge: "start" | "end",
    initialVal: number,
    initialTimelineStart: number
  ) => {
    e.stopPropagation();
    if (tracks.V2.locked) return;
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const delta = (ev.clientX - startX) / zoom;
      if (edge === "start") {
        const nextSrcStart = Math.max(0, initialVal + delta);
        const shift = nextSrcStart - initialVal;
        updateVideoOverlay(pipId, {
          sourceStart: nextSrcStart,
          timelineStart: Math.max(0, initialTimelineStart + shift),
        });
      } else {
        updateVideoOverlay(pipId, { sourceEnd: initialVal + delta });
      }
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
    targetTrack: "I1" | "V2" | "V1" | "A1" | "A2"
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
      } else if (targetTrack === "V2" && asset.kind === "video") {
        addVideoOverlayFromAsset(asset, dropTime);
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
        await importMediaFileWithPersistence(file, {
          addToTimeline: true,
          targetTrack,
          dropTime,
        });
      }
    }
  };

  const handleTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom(zoom + (e.deltaY < 0 ? 12 : -12));
    }
  };

  const handleFitZoom = () => {
    const el = tracksRef.current;
    if (!el || totalDuration <= 0) return;
    setZoom((el.clientWidth - 60) / Math.max(5, totalDuration));
  };

  const handleDeleteSelected = () => {
    if (selectedClipId) deleteClip(selectedClipId);
    else if (selectedVideoOverlayId) deleteVideoOverlay(selectedVideoOverlayId);
    else if (selectedAudioId) deleteAudioClip(selectedAudioId);
    else if (selectedImageId) deleteImageOverlay(selectedImageId);
    else if (selectedOverlayId) deleteOverlay(selectedOverlayId);
  };

  const handleDuplicateSelected = () => {
    if (selectedClipId) duplicateClip(selectedClipId);
    else if (selectedAudioId) duplicateAudioClip(selectedAudioId);
  };

  const selectedVideoClip = clips.find((c) => c.id === selectedClipId) || null;
  const cropModalClip = clips.find((c) => c.id === cropModalClipId) || null;
  const audioModalClip = audioClips.find((a) => a.id === audioModalClipId) || null;
  const hasAnySelection = Boolean(
    selectedClipId ||
      selectedVideoOverlayId ||
      selectedAudioId ||
      selectedImageId ||
      selectedOverlayId
  );

  const tickStep = zoom >= 70 ? 1 : zoom >= 30 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= rulerDuration; s += tickStep) ticks.push(s);

  const renderAudioTrack = (trackId: AudioTrackId) => {
    const trackClips = audioClips.filter((a) => a.track === trackId);
    const isMuted = tracks[trackId].muted;
    const isLocked = tracks[trackId].locked;
    const isMusic = trackId === "A1";

    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setHoverTrack(trackId);
        }}
        onDragLeave={() => setHoverTrack(null)}
        onDrop={(e) => handleTrackDrop(e, trackId)}
        className={`${isMusic ? "h-10" : "h-9"} border-b border-zinc-800/70 relative transition ${
          hoverTrack === trackId
            ? "bg-emerald-500/10 ring-1 ring-inset ring-emerald-400/50"
            : isMusic
              ? "bg-[#09100d]"
              : "bg-[#090f12]"
        } ${isMuted ? "opacity-45" : ""}`}
      >
        {trackClips.length === 0 && (
          <div className="absolute inset-0 flex items-center pl-4 text-[10px] text-zinc-700 pointer-events-none">
            Arrastra aquí música o audios ({isMusic ? "Música" : "Voz / SFX"})
          </div>
        )}

        {trackClips.map((aclip) => {
          const dur = getAudioClipDuration(aclip);
          const left = aclip.timelineStart * zoom;
          const width = Math.max(32, dur * zoom);
          const selected = aclip.id === selectedAudioId;
          const fullPeaks = getCachedWaveform(aclip.sourceId) || aclip.waveform || [];
          const barCount = Math.max(16, Math.min(120, Math.round(width / 3.8)));
          const bars = sliceWaveformForClip(
            fullPeaks,
            aclip.sourceStart,
            aclip.sourceEnd,
            aclip.sourceDuration,
            barCount
          );

          return (
            <div
              key={aclip.id}
              onMouseDown={(e) =>
                startAudioMove(e, aclip.id, trackId, aclip.timelineStart)
              }
              onDoubleClick={(e) => {
                e.stopPropagation();
                selectAudio(aclip.id);
                setAudioModalClipId(aclip.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                selectAudio(aclip.id);
                setCtxMenu({
                  x: e.clientX,
                  y: e.clientY,
                  kind: "audio",
                  id: aclip.id,
                  atTime: clientXToTime(e.clientX),
                });
              }}
              className={`group absolute top-1 bottom-1 rounded-md border overflow-hidden select-none transition ${
                activeTool === "razor"
                  ? "cursor-crosshair"
                  : isLocked
                    ? "cursor-not-allowed"
                    : "cursor-grab active:cursor-grabbing"
              } ${
                selected
                  ? isMusic
                    ? "bg-emerald-950/90 border-white ring-1 ring-white z-10"
                    : "bg-teal-950/90 border-white ring-1 ring-white z-10"
                  : isMusic
                    ? "bg-emerald-950/75 border-emerald-500/60 hover:border-emerald-400"
                    : "bg-teal-950/75 border-teal-500/60 hover:border-teal-400"
              }`}
              style={{ left: `${left}px`, width: `${width}px` }}
              title={`${aclip.name} (${dur.toFixed(1)}s) — Doble clic o «Editar» para abrir el editor de onda`}
            >
              {/* Línea central + forma de onda real recortada al fragmento */}
              <div className="absolute inset-x-1 top-3.5 bottom-1 pointer-events-none flex items-center">
                <div className="absolute inset-x-0 top-1/2 h-[1px] bg-white/10" />
                <div className="w-full h-full flex items-center gap-[1px]">
                  {bars.map((p, idx) => (
                    <div
                      key={idx}
                      className={`flex-1 rounded-full ${
                        isMusic ? "bg-emerald-400/85" : "bg-teal-300/85"
                      }`}
                      style={{ height: `${Math.max(12, Math.round(p * 94))}%` }}
                    />
                  ))}
                </div>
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
                className="absolute left-0 top-0 bottom-0 w-2 bg-white/20 hover:bg-white/70 cursor-ew-resize z-20"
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
                className="absolute right-0 top-0 bottom-0 w-2 bg-white/20 hover:bg-white/70 cursor-ew-resize z-20"
              />

              <div className="relative z-10 px-2 pt-0.5 flex items-center justify-between gap-1 text-[10px] font-medium text-emerald-50 bg-gradient-to-b from-black/65 to-transparent">
                <span className="truncate inline-flex items-center gap-1 drop-shadow">
                  <Music className="w-2.5 h-2.5 shrink-0 text-emerald-300" />
                  <span className="truncate">{aclip.name}</span>
                  <span className="text-[9px] font-mono text-emerald-200/80 shrink-0">
                    {dur.toFixed(1)}s
                  </span>
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {aclip.muted && <VolumeX className="w-2.5 h-2.5 text-rose-300" />}
                  {width >= 78 && (
                    <button
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectAudio(aclip.id);
                        setAudioModalClipId(aclip.id);
                      }}
                      className="viea-keep-white inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-500/85 hover:bg-emerald-400 text-zinc-950 font-bold text-[9px] shadow cursor-pointer"
                      title="Abrir panel independiente para escuchar y recortar este audio"
                    >
                      <SlidersHorizontal className="w-2.5 h-2.5" />
                      Editar
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const selectedKindBadge = selectedClipId
    ? "Video"
    : selectedVideoOverlayId
      ? "B-Roll"
      : selectedAudioId
        ? "Audio"
        : selectedImageId
          ? "Imagen"
          : selectedOverlayId
            ? "Texto"
            : null;

  return (
    <section
      style={{ height: expandedPreview ? "46px" : `${dockHeight}px` }}
      className="border-t border-zinc-800 bg-[#0b0b0e] flex flex-col shrink-0 select-none relative transition-[height] duration-100"
    >
      {/* Tirador superior para ajustar la altura del panel inferior y darle más espacio al video */}
      {!expandedPreview && (
        <div
          onMouseDown={startDockResize}
          className="absolute -top-1 left-0 right-0 h-2 cursor-ns-resize z-40 group flex items-center justify-center"
          title="Arrastra arriba o abajo para ajustar el tamaño del reproductor y del panel inferior"
        >
          <div className="w-12 h-0.5 rounded-full bg-zinc-700/70 group-hover:bg-cyan-400 transition" />
        </div>
      )}

      {/* BARRA INFERIOR COMPACTA: Selector Pistas / Propiedades + Herramientas con icono y nombre */}
      <div className="h-[46px] border-b border-zinc-800/90 px-2.5 flex items-center justify-between gap-2 bg-[#0e0e13] overflow-x-auto shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          {/* SELECTOR COMPACTO: PISTAS vs PROPIEDADES (libera el lateral derecho para el video) */}
          <div className="flex items-center gap-0.5 bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
            <button
              onClick={() => setBottomTab("timeline")}
              className={`h-[32px] px-2.5 rounded-md inline-flex items-center gap-1.5 text-[11px] font-semibold transition cursor-pointer ${
                bottomTab === "timeline" && !expandedPreview
                  ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-200"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
              title="Ver línea de tiempo y pistas"
            >
              <Rows3 className="w-3.5 h-3.5" />
              <span>Pistas</span>
            </button>

            <button
              onClick={() => setBottomTab("properties")}
              className={`h-[32px] px-2.5 rounded-md inline-flex items-center gap-1.5 text-[11px] font-semibold transition cursor-pointer ${
                bottomTab === "properties" && !expandedPreview
                  ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-200"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
              title="Abrir panel compacto de propiedades del elemento seleccionado"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Propiedades</span>
              {selectedKindBadge && (
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono">
                  {selectedKindBadge}
                </span>
              )}
            </button>
          </div>

          {/* GRUPO 1: MODO */}
          <div className="flex items-center gap-1 bg-zinc-950/80 border border-zinc-800/90 rounded-lg p-0.5">
            <button
              onClick={() => setActiveTool("select")}
              className={`h-[32px] px-2 rounded-md inline-flex items-center gap-1 border text-[11px] font-medium transition cursor-pointer ${
                activeTool === "select"
                  ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-300"
                  : "bg-transparent border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              }`}
              title="Seleccionar y mover clips (Tecla V)"
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span>Mover</span>
            </button>

            <button
              onClick={() => setActiveTool("razor")}
              className={`h-[32px] px-2 rounded-md inline-flex items-center gap-1 border text-[11px] font-medium transition cursor-pointer ${
                activeTool === "razor"
                  ? "bg-rose-500/20 border-rose-500/50 text-rose-300"
                  : "bg-transparent border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              }`}
              title="Herramienta Cuchilla: clic sobre clip para cortar (Tecla C)"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cuchilla</span>
            </button>
          </div>

          {/* GRUPO 2: EDICIÓN DE CLIP */}
          <div className="flex items-center gap-1 bg-zinc-950/80 border border-zinc-800/90 rounded-lg p-0.5">
            <button
              onClick={() => splitAtTime()}
              disabled={clips.length === 0 && audioClips.length === 0}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-[11px] font-medium transition cursor-pointer disabled:opacity-35"
              title="Dividir en el cabezal (Tecla S)"
            >
              <Scissors className="w-3.5 h-3.5 text-cyan-400" />
              <span>Dividir</span>
            </button>

            <button
              onClick={() => {
                const targetId = selectedClipId || clips[0]?.id;
                if (targetId) {
                  selectClip(targetId);
                  setCropModalClipId(targetId);
                }
              }}
              disabled={clips.length === 0}
              className="h-[32px] px-2.5 rounded-md inline-flex items-center gap-1 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-30"
              title="Recorte visual de encuadre y tiempo (+): dibuja con el mouse el área del video a conservar"
            >
              <Plus className="w-3 h-3 text-cyan-300" />
              <Crop className="w-3.5 h-3.5 text-cyan-300" />
              <span>Recorte</span>
            </button>

            <button
              onClick={() => {
                const targetId = selectedAudioId || audioClips[0]?.id;
                if (targetId) {
                  selectAudio(targetId);
                  setAudioModalClipId(targetId);
                }
              }}
              disabled={audioClips.length === 0}
              className="h-[32px] px-2.5 rounded-md inline-flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/45 text-emerald-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-30"
              title="Abrir panel independiente para ver la onda, escuchar y recortar el audio"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-300" />
              <span>Audio</span>
            </button>

            <button
              onClick={() => selectedClipId && extractAudioFromClip(selectedClipId)}
              disabled={!selectedClipId}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium transition cursor-pointer disabled:opacity-30"
              title="Separar audio del clip de video seleccionado a pista A1/A2"
            >
              <AudioLines className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Extraer</span>
            </button>

            <button
              onClick={handleDuplicateSelected}
              disabled={!selectedClipId && !selectedAudioId}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-[11px] font-medium transition cursor-pointer disabled:opacity-30"
              title="Duplicar clip seleccionado"
            >
              <Copy className="w-3.5 h-3.5 text-zinc-300" />
              <span className="hidden 2xl:inline">Duplicar</span>
            </button>

            <button
              onClick={() =>
                selectedVideoClip &&
                updateClip(
                  selectedVideoClip.id,
                  { reverse: !selectedVideoClip.reverse },
                  true
                )
              }
              disabled={!selectedVideoClip}
              className={`h-[32px] px-2 rounded-md inline-flex items-center gap-1 border text-[11px] font-medium transition cursor-pointer disabled:opacity-30 ${
                selectedVideoClip?.reverse
                  ? "bg-indigo-500/20 border-indigo-400/50 text-indigo-200"
                  : "bg-zinc-900/70 hover:bg-zinc-800 border-zinc-800/80 text-zinc-200"
              }`}
              title="Invertir reproducción del video seleccionado"
            >
              <Rewind className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden 2xl:inline">Reversa</span>
            </button>

            <button
              onClick={handleDeleteSelected}
              disabled={!hasAnySelection}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[11px] font-medium transition cursor-pointer disabled:opacity-30"
              title="Eliminar elemento seleccionado (Supr)"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Eliminar</span>
            </button>
          </div>

          {/* GRUPO 3: ESCENA */}
          <div className="flex items-center gap-1 bg-zinc-950/80 border border-zinc-800/90 rounded-lg p-0.5">
            <button
              onClick={() => addTextOverlay()}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-[11px] font-medium transition cursor-pointer"
              title="Insertar texto rápido en el cabezal"
            >
              <Type className="w-3.5 h-3.5 text-amber-400" />
              <span>+ Texto</span>
            </button>

            <button
              onClick={() => addMarker()}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-[11px] font-medium transition cursor-pointer"
              title="Insertar marcador de ritmo (Tecla M)"
            >
              <Bookmark className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden lg:inline">Marcador</span>
            </button>
          </div>
        </div>

        {/* GRUPO 4: VISTA Y ZOOM DE PISTAS */}
        {bottomTab === "timeline" && !expandedPreview && (
          <div className="flex items-center gap-1 bg-zinc-950/80 border border-zinc-800/90 rounded-lg p-0.5 shrink-0">
            <button
              onClick={() => setSnapEnabled(!snapEnabled)}
              className={`h-[32px] px-2 rounded-md inline-flex items-center gap-1 border text-[11px] font-medium transition cursor-pointer ${
                snapEnabled
                  ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-300"
                  : "bg-transparent border-transparent text-zinc-500 hover:text-zinc-300"
              }`}
              title="Imán magnético de alineación"
            >
              <Magnet className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Imán</span>
            </button>

            <button
              onClick={handleFitZoom}
              className="h-[32px] px-2 rounded-md inline-flex items-center gap-1 bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800/80 text-zinc-200 text-[11px] font-medium transition cursor-pointer"
              title="Ajustar timeline al ancho visible"
            >
              <Maximize2 className="w-3.5 h-3.5 text-zinc-300" />
              <span className="hidden lg:inline">Ajustar</span>
            </button>

            <div className="flex items-center gap-1 px-1.5">
              <button
                onClick={() => setZoom(zoom - 12)}
                className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
                title="Alejar zoom de pistas"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={14}
                max={160}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-16 accent-cyan-500"
                title="Zoom horizontal de la línea de tiempo"
              />
              <button
                onClick={() => setZoom(zoom + 12)}
                className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
                title="Acercar zoom de pistas"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[10px] text-cyan-400 w-8 text-right">
                {Math.round((zoom / 42) * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Cuerpo inferior: Pistas multipista O Propiedades compactas en horizontal */}
      {!expandedPreview && bottomTab === "properties" ? (
        <Inspector />
      ) : !expandedPreview ? (
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Cabeceras de pista */}
        <div
          ref={headersRef}
          className="w-32 border-r border-zinc-800/90 bg-[#0d0d11] shrink-0 flex flex-col text-[10.5px] overflow-y-hidden"
        >
          <div className="h-6 border-b border-zinc-800/90 px-2 flex items-center text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0">
            Pistas
          </div>

          <div className="h-7 border-b border-zinc-800/70 px-2 flex items-center justify-between shrink-0">
            <span className="font-semibold text-amber-400/90">T1 · Texto</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("T1", "hidden")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.T1.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("T1", "locked")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.T1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-9 border-b border-zinc-800/70 px-2 flex items-center justify-between shrink-0">
            <span className="font-semibold text-fuchsia-400/90">I1 · Imagen</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("I1", "hidden")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.I1.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("I1", "locked")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.I1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-9 border-b border-zinc-800/70 px-2 flex items-center justify-between shrink-0">
            <span className="font-semibold text-indigo-400/95">V2 · B-Roll</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("V2", "hidden")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V2.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("V2", "muted")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V2.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("V2", "locked")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V2.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-12 border-b border-zinc-800/70 px-2 flex items-center justify-between shrink-0">
            <span className="font-semibold text-cyan-400/90">V1 · Video</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("V1", "hidden")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V1.hidden ? (
                  <EyeOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("V1", "muted")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V1.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("V1", "locked")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.V1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-10 border-b border-zinc-800/70 px-2 flex items-center justify-between shrink-0">
            <span className="font-semibold text-emerald-400/90">A1 · Música</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("A1", "muted")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A1.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("A1", "locked")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A1.locked ? (
                  <Lock className="w-3 h-3 text-amber-400" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          <div className="h-9 border-b border-zinc-800/70 px-2 flex items-center justify-between shrink-0">
            <span className="font-semibold text-teal-400/90">A2 · Voz/SFX</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => toggleTrackControl("A2", "muted")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                {tracks.A2.muted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={() => toggleTrackControl("A2", "locked")}
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 cursor-pointer"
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
        <div
          ref={tracksRef}
          onWheel={handleTimelineWheel}
          onScroll={(e) => {
            if (headersRef.current) {
              headersRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          className="flex-1 overflow-x-auto overflow-y-auto relative"
        >
          <div className="relative min-h-full" style={{ width: `${timelineWidth}px` }}>
            {/* Regla de tiempo + Marcadores */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="h-6 border-b border-zinc-800/90 bg-zinc-900/70 relative cursor-ew-resize sticky top-0 z-20"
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
              className={`h-7 border-b border-zinc-800/70 relative bg-[#0c0c10] ${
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
                    onContextMenu={(e) => {
                      e.preventDefault();
                      selectOverlay(ov.id);
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        kind: "text",
                        id: ov.id,
                        atTime: clientXToTime(e.clientX),
                      });
                    }}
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

            {/* Pista I1: Imágenes / Logos con miniatura real */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setHoverTrack("I1");
              }}
              onDragLeave={() => setHoverTrack(null)}
              onDrop={(e) => handleTrackDrop(e, "I1")}
              className={`h-9 border-b border-zinc-800/70 relative transition ${
                hoverTrack === "I1"
                  ? "bg-fuchsia-500/15 ring-1 ring-inset ring-fuchsia-400/50"
                  : "bg-[#100c14]"
              } ${tracks.I1.hidden ? "opacity-40" : ""}`}
            >
              {imageOverlays.length === 0 && (
                <div className="absolute inset-0 flex items-center pl-4 text-[10px] text-zinc-700 pointer-events-none">
                  Arrastra aquí logos, imágenes PNG o usa «Congelar» en el lienzo
                </div>
              )}
              {imageOverlays.map((img) => {
                const left = img.startTime * zoom;
                const width = Math.max(36, (img.endTime - img.startTime) * zoom);
                const selected = img.id === selectedImageId;
                return (
                  <div
                    key={img.id}
                    onMouseDown={(e) => startImageMove(e, img.id, img.startTime, img.endTime)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      selectImage(img.id);
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        kind: "image",
                        id: img.id,
                        atTime: clientXToTime(e.clientX),
                      });
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center gap-1.5 text-[10px] font-medium overflow-hidden border transition cursor-grab active:cursor-grabbing ${
                      selected
                        ? "bg-fuchsia-950/90 border-white text-white ring-1 ring-white z-10"
                        : "bg-fuchsia-950/65 border-fuchsia-500/55 text-fuchsia-100 hover:bg-fuchsia-900/70"
                    }`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    title={`${img.name} (${(img.endTime - img.startTime).toFixed(1)}s)`}
                  >
                    <div
                      onMouseDown={(e) => startImageTrim(e, img.id, "start", img.startTime)}
                      className="absolute left-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/75 cursor-ew-resize z-20"
                    />
                    {img.previewUrl ? (
                      <img
                        src={img.previewUrl}
                        alt={img.name}
                        draggable={false}
                        className="w-7 h-7 rounded object-cover shrink-0 border border-white/30 bg-black/50"
                      />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 shrink-0 text-fuchsia-300" />
                    )}
                    {width >= 64 && (
                      <div className="min-w-0 flex flex-col leading-tight">
                        <span className="truncate font-semibold">{img.name}</span>
                        <span className="text-[9px] font-mono text-fuchsia-200/75">
                          {(img.endTime - img.startTime).toFixed(1)}s
                        </span>
                      </div>
                    )}
                    <div
                      onMouseDown={(e) => startImageTrim(e, img.id, "end", img.endTime)}
                      className="absolute right-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/75 cursor-ew-resize z-20"
                    />
                  </div>
                );
              })}
            </div>

            {/* Pista V2: Video superpuesto (B-Roll / PiP / Chroma Key) con tira de fotogramas */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setHoverTrack("V2");
              }}
              onDragLeave={() => setHoverTrack(null)}
              onDrop={(e) => handleTrackDrop(e, "V2")}
              className={`h-9 border-b border-zinc-800/70 relative transition ${
                hoverTrack === "V2"
                  ? "bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/60"
                  : "bg-[#0d0c16]"
              } ${tracks.V2.hidden ? "opacity-40" : ""}`}
            >
              {overlayVideos.length === 0 && (
                <div className="absolute inset-0 flex items-center pl-4 text-[10px] text-zinc-700 pointer-events-none">
                  Arrastra aquí videos B-Roll, reacciones PiP o pantalla verde (Chroma Key)
                </div>
              )}
              {overlayVideos.map((pip) => {
                const dur = getVideoOverlayDuration(pip);
                const left = pip.timelineStart * zoom;
                const width = Math.max(36, dur * zoom);
                const selected = pip.id === selectedVideoOverlayId;
                const pipFrames = selectClipFrames(
                  getCachedFilmstrip(pip.sourceId),
                  pip.sourceStart,
                  pip.sourceEnd,
                  Math.max(2, Math.min(10, Math.ceil(width / 54)))
                );
                return (
                  <div
                    key={pip.id}
                    onMouseDown={(e) => startPipMove(e, pip.id, pip.timelineStart)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      selectVideoOverlay(pip.id);
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        kind: "pip",
                        id: pip.id,
                        atTime: clientXToTime(e.clientX),
                      });
                    }}
                    className={`absolute top-1 bottom-1 rounded-md border overflow-hidden select-none flex items-center justify-between px-2 gap-1.5 text-[10px] font-medium transition ${
                      tracks.V2.locked
                        ? "cursor-not-allowed"
                        : "cursor-grab active:cursor-grabbing"
                    } ${
                      selected
                        ? "bg-indigo-950 border-white text-white ring-1 ring-white z-10"
                        : "bg-indigo-950/85 border-indigo-400/65 text-indigo-100 hover:border-indigo-300"
                    }`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    {pipFrames.length > 0 && (
                      <div className="absolute inset-0 flex overflow-hidden pointer-events-none">
                        {pipFrames.map((f, i) => (
                          <img
                            key={i}
                            src={f.dataUrl}
                            alt=""
                            draggable={false}
                            className="h-full flex-1 min-w-0 object-cover border-r border-black/35 last:border-r-0"
                          />
                        ))}
                        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/15 to-black/60" />
                      </div>
                    )}
                    <div
                      onMouseDown={(e) =>
                        startPipTrim(
                          e,
                          pip.id,
                          "start",
                          pip.sourceStart,
                          pip.timelineStart
                        )
                      }
                      className="absolute left-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/75 cursor-ew-resize z-20"
                    />
                    <span className="truncate inline-flex items-center gap-1 relative z-10 drop-shadow">
                      <Film className="w-3 h-3 shrink-0 text-indigo-300" />
                      {pip.name}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0 relative z-10">
                      {pip.chromaKey && (
                        <span className="px-1 py-0.2 rounded bg-emerald-500/80 border border-emerald-300/60 text-[8px] text-zinc-950 font-bold">
                          CK
                        </span>
                      )}
                      {(pip.muted || tracks.V2.muted) && (
                        <VolumeX className="w-2.5 h-2.5 text-zinc-200" />
                      )}
                    </span>
                    <div
                      onMouseDown={(e) =>
                        startPipTrim(
                          e,
                          pip.id,
                          "end",
                          pip.sourceEnd,
                          pip.timelineStart
                        )
                      }
                      className="absolute right-0 top-0 bottom-0 w-1.5 bg-white/25 hover:bg-white/75 cursor-ew-resize z-20"
                    />
                  </div>
                );
              })}
            </div>

            {/* Pista V1: Video principal con tira real de fotogramas */}
            <div
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && e.button === 0) {
                  handleRulerMouseDown(e);
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setHoverTrack("V1");
              }}
              onDragLeave={() => setHoverTrack(null)}
              onDrop={(e) => handleTrackDrop(e, "V1")}
              className={`h-12 border-b border-zinc-800/70 relative transition ${
                hoverTrack === "V1"
                  ? "bg-cyan-500/10 ring-1 ring-inset ring-cyan-400/50"
                  : "bg-[#0d1014]"
              } ${tracks.V1.hidden ? "opacity-40" : ""}`}
            >
              {positionedClips.length === 0 && (
                <div className="absolute inset-0 flex items-center pl-4 text-[11px] text-zinc-600 pointer-events-none">
                  Arrastra aquí tus clips de video desde tu PC o desde Medios
                </div>
              )}

              {positionedClips.map(({ clip, index, start, duration }) => {
                const left = start * zoom;
                const width = Math.max(32, duration * zoom);
                const selected = clip.id === selectedClipId;
                const frameCount = Math.max(2, Math.min(12, Math.ceil(width / 58)));
                const frames = selectClipFrames(
                  getCachedFilmstrip(clip.sourceId),
                  clip.sourceStart,
                  clip.sourceEnd,
                  frameCount
                );
                const hasCrop =
                  clip.cropTop > 0 ||
                  clip.cropBottom > 0 ||
                  clip.cropLeft > 0 ||
                  clip.cropRight > 0;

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
                    onContextMenu={(e) => {
                      e.preventDefault();
                      selectClip(clip.id);
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        kind: "video",
                        id: clip.id,
                        atTime: clientXToTime(e.clientX),
                      });
                    }}
                    className={`group absolute top-1 bottom-1 rounded-lg border bg-gradient-to-b overflow-hidden flex flex-col justify-between px-2 py-0.5 transition ${
                      clip.color
                    } ${
                      activeTool === "razor"
                        ? "cursor-crosshair"
                        : "cursor-grab active:cursor-grabbing"
                    } ${selected ? "ring-2 ring-white border-white z-10" : "opacity-95 hover:opacity-100"}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                  >
                    {/* Tira de fotogramas reales distribuidos a lo largo del clip */}
                    {frames.length > 0 ? (
                      <div className="absolute inset-0 flex overflow-hidden pointer-events-none bg-black">
                        {frames.map((frame, fIdx) => (
                          <img
                            key={fIdx}
                            src={frame.dataUrl}
                            alt=""
                            draggable={false}
                            className="h-full flex-1 min-w-0 object-cover border-r border-black/40 last:border-r-0"
                          />
                        ))}
                        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/10 to-black/75" />
                      </div>
                    ) : clip.thumbnailUrl ? (
                      <div
                        className="absolute inset-0 opacity-45 bg-repeat-x bg-center pointer-events-none"
                        style={{
                          backgroundImage: `url(${clip.thumbnailUrl})`,
                          backgroundSize: "auto 100%",
                        }}
                      />
                    ) : null}

                    {/* Franja superior de color para distinguir fácilmente clips adyacentes */}
                    <div
                      className={`absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r ${clip.color} pointer-events-none z-10`}
                    />

                    <div
                      onMouseDown={(e) =>
                        startVideoTrim(
                          e,
                          clip.id,
                          "start",
                          clip.sourceStart,
                          clip.speed,
                          start,
                          clip.sourceEnd,
                          clip.sourceDuration
                        )
                      }
                      className="absolute left-0 top-0 bottom-0 w-2 bg-white/25 hover:bg-white/80 cursor-ew-resize z-20"
                    />
                    <div
                      onMouseDown={(e) =>
                        startVideoTrim(
                          e,
                          clip.id,
                          "end",
                          clip.sourceEnd,
                          clip.speed,
                          start,
                          clip.sourceStart,
                          clip.sourceDuration
                        )
                      }
                      className="absolute right-0 top-0 bottom-0 w-2 bg-white/25 hover:bg-white/80 cursor-ew-resize z-20"
                    />

                    <div className="relative z-10 flex items-center justify-between gap-1 pt-0.5">
                      <p className="viea-keep-white text-[10px] font-semibold text-white truncate drop-shadow">
                        {clip.name}
                      </p>
                      {width >= 76 && (
                        <button
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectClip(clip.id);
                            setCropModalClipId(clip.id);
                          }}
                          className={`viea-keep-white inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold shadow transition cursor-pointer shrink-0 ${
                            selected
                              ? "bg-cyan-400 hover:bg-cyan-300 text-zinc-950"
                              : "bg-black/65 hover:bg-cyan-400 text-white hover:text-zinc-950 opacity-0 group-hover:opacity-100"
                          }`}
                          title="Abrir recorte visual de encuadre y tiempo (+)"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <Crop className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>

                    <div className="relative z-10 viea-keep-white flex items-center gap-1.5 text-[9.5px] text-white/95 font-mono drop-shadow pb-0.5">
                      <span className="bg-black/55 px-1 rounded">{duration.toFixed(1)}s</span>
                      {clip.speed !== 1 && (
                        <span className="bg-black/55 px-1 rounded">{clip.speed}x</span>
                      )}
                      {hasCrop && (
                        <span
                          className="bg-cyan-500/80 text-zinc-950 font-bold px-1 rounded text-[8.5px]"
                          title="Recorte de encuadre activo"
                        >
                          CROP
                        </span>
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

            {/* Cabezal arrastrable con etiqueta de tiempo precisa */}
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-rose-500 pointer-events-none z-30 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
              style={{ left: `${currentTime * zoom}px` }}
            >
              <div
                onMouseDown={handleRulerMouseDown}
                className="absolute top-0 -left-[9px] w-[20px] h-7 pointer-events-auto cursor-ew-resize flex items-start justify-center"
                title="Arrastra el cabezal para explorar fotograma a fotograma"
              >
                <div className="w-3.5 h-3.5 bg-rose-500 rotate-45 -mt-1.5 rounded-[2px] border border-white/70 shadow" />
              </div>
              {isScrubbing && (
                <div className="viea-keep-white absolute top-7 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] font-bold shadow-lg whitespace-nowrap">
                  {currentTime.toFixed(2)}s
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      ) : null}

      {/* Menú contextual con clic derecho estilo Premiere / Figma */}
      {ctxMenu && (
        <div
          style={{
            left: `${Math.min(ctxMenu.x, window.innerWidth - 200)}px`,
            top: `${Math.min(ctxMenu.y, window.innerHeight - 240)}px`,
          }}
          className="fixed z-50 w-48 rounded-xl border border-zinc-700/80 bg-zinc-950/95 backdrop-blur-md shadow-2xl p-1 text-xs"
        >
          <button
            onClick={() => setBottomTab("properties")}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-cyan-300 hover:bg-zinc-800 cursor-pointer font-medium"
          >
            <Sliders className="w-3.5 h-3.5" /> Propiedades
          </button>
          {(ctxMenu.kind === "video" || ctxMenu.kind === "audio") && (
            <button
              onClick={() => splitAtTime(ctxMenu.atTime)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-cyan-400" /> Dividir aquí
            </button>
          )}
          {ctxMenu.kind === "video" && (
            <>
              <button
                onClick={() => setCropModalClipId(ctxMenu.id)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-cyan-300 hover:bg-zinc-800 cursor-pointer font-medium"
              >
                <Crop className="w-3.5 h-3.5" /> Recorte visual (+)
              </button>
              <button
                onClick={() => extractAudioFromClip(ctxMenu.id)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-emerald-300 hover:bg-zinc-800 cursor-pointer"
              >
                <AudioLines className="w-3.5 h-3.5" /> Extraer audio
              </button>
              <button
                onClick={() => duplicateClip(ctxMenu.id)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicar clip
              </button>
              <button
                onClick={() => {
                  const target = clips.find((c) => c.id === ctxMenu.id);
                  if (target) updateClip(target.id, { muted: !target.muted }, true);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <VolumeX className="w-3.5 h-3.5" /> Silenciar / Activar
              </button>
            </>
          )}
          {ctxMenu.kind === "pip" && (
            <button
              onClick={() => {
                const target = overlayVideos.find((v) => v.id === ctxMenu.id);
                if (target) updateVideoOverlay(target.id, { muted: !target.muted }, true);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" /> Silenciar / Activar B-Roll
            </button>
          )}
          {ctxMenu.kind === "audio" && (
            <>
              <button
                onClick={() => setAudioModalClipId(ctxMenu.id)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-emerald-300 hover:bg-zinc-800 cursor-pointer font-medium"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Editar y recortar audio
              </button>
              <button
                onClick={() => duplicateAudioClip(ctxMenu.id)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicar audio
              </button>
            </>
          )}
          <div className="my-1 border-t border-zinc-800" />
          <button
            onClick={() => {
              if (ctxMenu.kind === "video") deleteClip(ctxMenu.id);
              else if (ctxMenu.kind === "pip") deleteVideoOverlay(ctxMenu.id);
              else if (ctxMenu.kind === "audio") deleteAudioClip(ctxMenu.id);
              else if (ctxMenu.kind === "image") deleteImageOverlay(ctxMenu.id);
              else deleteOverlay(ctxMenu.id);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Eliminar
          </button>
        </div>
      )}
      {cropModalClip && (
        <VideoCropModal clip={cropModalClip} onClose={() => setCropModalClipId(null)} />
      )}
      {audioModalClip && (
        <AudioEditorModal audioClip={audioModalClip} onClose={() => setAudioModalClipId(null)} />
      )}
    </section>
  );
}
