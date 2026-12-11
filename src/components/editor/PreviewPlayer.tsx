import { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { usePlayheadEngine } from '@/hooks/usePlayheadEngine';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Upload,
  Film,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { formatTimecode } from '@/lib/ffmpeg';
import { buildMediaFile } from '@/lib/mediaImport';
import {
  buildClipVisualEffects,
  clampMediaPlaybackRate,
  clampMediaVolume,
  evaluateTimelineAtPlayhead,
  extractActiveTextOverlays,
  formatShuttleIndicator,
  getTimelineDuration,
  type NormalizedTextOverlay,
} from '@/lib/previewEngine';
import { CaptionOverlay } from './CaptionOverlay';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';
import { CaptionPropertiesPanel } from './CaptionPropertiesPanel';

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4, 8];
const REVERSE_SEEK_THROTTLE_MS = 66;

/** Renders normalized live text overlays for all active clips at the playhead */
function TextOverlays({ overlays }: { overlays: NormalizedTextOverlay[] }) {
  if (overlays.length === 0) return null;

  return (
    <>
      {overlays.map((o) => {
        const textShadow = o.shadow
          ? `${o.shadowX}px ${o.shadowY}px 8px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.65)`
          : undefined;

        return (
          <div
            key={`${o.clipId}-${o.id}`}
            data-testid="preview-text-overlay"
            className="absolute pointer-events-none select-none text-center"
            style={{
              left: `${o.xPercent}%`,
              top: `${o.yPercent}%`,
              transform: 'translate(-50%, -50%)',
              fontSize: `${o.fontSize}px`,
              color: o.color,
              textShadow,
              WebkitTextStroke: o.outline > 0 ? `${o.outline}px ${o.outlineColor}` : undefined,
              backgroundColor: o.bg ? o.bgColor : undefined,
              padding: o.bg ? '4px 10px' : undefined,
              borderRadius: o.bg ? '4px' : undefined,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              zIndex: 20,
            }}
          >
            {o.text}
          </div>
        );
      })}
    </>
  );
}

/** Collect interpolated keyframe properties for a clip at the current playhead */
function getClipKeyframeProps(clipId: string, playhead: number): Record<string, number> {
  const kfStore = useKeyframeStore.getState();
  const kfs = kfStore.getClipKeyframes(clipId);
  if (kfs.length === 0) return {};

  const props: Record<string, number> = {};
  const properties = [...new Set(kfs.map((k) => k.property))];
  for (const prop of properties) {
    props[prop] = kfStore.getInterpolatedValue(clipId, prop, playhead);
  }
  return props;
}

export function PreviewPlayer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoAreaRef = useRef<HTMLDivElement>(null);
  const videoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const lastReverseSeekRef = useRef<number>(0);

  const {
    playhead,
    setPlayhead,
    isPlaying,
    setPlaying,
    mediaFiles,
    tracks,
    clips,
    playbackRate,
    setPlaybackRate,
    importAndAddToTimeline,
  } = useEditorStore();
  const keyframes = useKeyframeStore((s) => s.keyframes);
  const hasCaptions = useCaptionsStore((s) => s.segments.length > 0);

  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoMeta, setVideoMeta] = useState<{ w: number; h: number; dur: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [showCaptionProps, setShowCaptionProps] = useState(false);

  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  volumeRef.current = volume;
  mutedRef.current = muted;

  const hasContent = mediaFiles.length > 0 || Object.keys(clips).length > 0;

  const evaluation = useMemo(
    () => evaluateTimelineAtPlayhead(tracks, clips, mediaFiles, playhead),
    [tracks, clips, mediaFiles, playhead],
  );

  const timelineDuration = useMemo(
    () => getTimelineDuration(clips, videoMeta?.dur || 0),
    [clips, videoMeta],
  );

  const activeTextOverlays = useMemo(
    () => extractActiveTextOverlays(evaluation.allActiveClips, videoMeta?.w || 1920, videoMeta?.h || 1080),
    [evaluation.allActiveClips, videoMeta],
  );

  const exportOnlyFilters = evaluation.exportOnlyFilters;
  const shuttleIndicator = formatShuttleIndicator(isPlaying, playbackRate);

  const syncMediaElements = useCallback(
    (currentPlayhead: number, timestamp: number, currentRate: number, forceSeek = false) => {
      const state = useEditorStore.getState();
      const evalState = evaluateTimelineAtPlayhead(
        state.tracks,
        state.clips,
        state.mediaFiles,
        currentPlayhead,
      );
      const isReverse = currentRate < 0;
      const playing = state.isPlaying;
      const activeVisualTrackIds = new Set<string>();
      const activeAudioTrackIds = new Set<string>();

      const syncElement = (
        el: HTMLMediaElement,
        sourceTime: number,
        clipSpeed: number,
        clipVolume: number,
        trackMuted: boolean,
      ) => {
        const effectiveMuted = mutedRef.current || trackMuted || isReverse;
        const effectiveVolume = clampMediaVolume(clipVolume, volumeRef.current, effectiveMuted);

        if (el.muted !== effectiveMuted) {
          el.muted = effectiveMuted;
        }
        if (Math.abs(el.volume - effectiveVolume) > 0.001) {
          el.volume = effectiveVolume;
        }

        if (isReverse) {
          // Never assign a negative playbackRate (throws NotSupportedError in Chromium/Firefox).
          // Pause native playback and throttle currentTime seeks so main thread stays responsive.
          if (!el.paused) {
            el.pause();
          }
          if (
            forceSeek ||
            timestamp - lastReverseSeekRef.current >= REVERSE_SEEK_THROTTLE_MS
          ) {
            if (
              el.readyState >= 1 &&
              !el.seeking &&
              Math.abs(el.currentTime - sourceTime) > 0.04
            ) {
              el.currentTime = sourceTime;
            }
            lastReverseSeekRef.current = timestamp;
          }
          return;
        }

        const safeRate = clampMediaPlaybackRate(currentRate * (clipSpeed || 1));
        if (Math.abs(el.playbackRate - safeRate) > 0.001) {
          el.playbackRate = safeRate;
        }

        if (playing) {
          if (
            el.readyState >= 1 &&
            (forceSeek || Math.abs(el.currentTime - sourceTime) > 0.25)
          ) {
            el.currentTime = sourceTime;
          }
          if (el.paused) {
            el.play().catch(() => {});
          }
        } else {
          if (!el.paused) {
            el.pause();
          }
          if (
            el.readyState >= 1 &&
            (forceSeek || Math.abs(el.currentTime - sourceTime) > 0.03)
          ) {
            el.currentTime = sourceTime;
          }
        }
      };

      for (const active of evalState.visualClips) {
        if (active.media?.type !== 'video') continue;
        activeVisualTrackIds.add(active.track.id);
        const el = videoElsRef.current.get(active.track.id);
        if (!el) continue;
        const kfProps = getClipKeyframeProps(active.clip.id, currentPlayhead);
        const clipVol = kfProps.volume !== undefined ? kfProps.volume : active.clip.volume;
        syncElement(el, active.sourceTime, active.clip.speed, clipVol, active.effectiveMuted);
      }

      for (const active of evalState.audioClips) {
        activeAudioTrackIds.add(active.track.id);
        const el = audioElsRef.current.get(active.track.id);
        if (!el) continue;
        const kfProps = getClipKeyframeProps(active.clip.id, currentPlayhead);
        const clipVol = kfProps.volume !== undefined ? kfProps.volume : active.clip.volume;
        syncElement(el, active.sourceTime, active.clip.speed, clipVol, active.effectiveMuted);
      }

      // Pause any mounted elements that are no longer active at the playhead
      for (const [trackId, el] of videoElsRef.current.entries()) {
        if (!activeVisualTrackIds.has(trackId) && !el.paused) {
          el.pause();
        }
      }
      for (const [trackId, el] of audioElsRef.current.entries()) {
        if (!activeAudioTrackIds.has(trackId) && !el.paused) {
          el.pause();
        }
      }
    },
    [],
  );

  // Connect timeline playhead engine
  usePlayheadEngine({
    onFrame: (ph, ts, rate) => {
      syncMediaElements(ph, ts, rate, false);
    },
  });

  // Sync media elements immediately whenever playback, timeline, volume, or keyframe state changes
  useEffect(() => {
    syncMediaElements(playhead, performance.now(), playbackRate, !isPlaying || scrubbing);
  }, [
    playhead,
    isPlaying,
    playbackRate,
    volume,
    muted,
    tracks,
    clips,
    mediaFiles,
    keyframes,
    scrubbing,
    syncMediaElements,
  ]);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      setPlaying(false);
      if (playbackRate < 0) {
        setPlaybackRate(1);
      }
      return;
    }
    if (playbackRate < 0) {
      setPlaybackRate(1);
    }
    if (timelineDuration > 0 && playhead >= timelineDuration - 0.01) {
      setPlayhead(0);
    }
    setPlaying(true);
  }, [isPlaying, playbackRate, playhead, setPlaybackRate, setPlayhead, setPlaying, timelineDuration]);

  const handleScrub = useCallback(
    (values: number[]) => {
      const time = values[0];
      setScrubbing(true);
      setPlayhead(time);
      syncMediaElements(time, performance.now(), playbackRate, true);
    },
    [playbackRate, setPlayhead, syncMediaElements],
  );

  const handleScrubEnd = useCallback(() => {
    setScrubbing(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    const target = videoAreaRef.current || containerRef.current;
    if (!target) return;
    target.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
      containerRef.current?.requestFullscreen().catch(() => {});
    });
  }, []);

  const handleImportFiles = useCallback(
    async (files: FileList | null) => {
      if (!files) return;
      for (const file of Array.from(files)) {
        const media = await buildMediaFile(file);
        importAndAddToTimeline(media);
      }
    },
    [importAndAddToTimeline],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files.length > 0) handleImportFiles(e.dataTransfer.files);
    },
    [handleImportFiles],
  );

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const aspectRatio =
    videoMeta && videoMeta.w > 0 && videoMeta.h > 0
      ? `${Math.round(videoMeta.w / gcd(videoMeta.w, videoMeta.h))}:${Math.round(videoMeta.h / gcd(videoMeta.w, videoMeta.h))}`
      : '';

  const selectRate =
    playbackRate > 0 && PLAYBACK_RATES.includes(playbackRate) ? playbackRate : 1;

  return (
    <div ref={containerRef} className="h-full flex bg-background">
      {/* Main preview area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Preview stage */}
        <div
          ref={videoAreaRef}
          className="flex-1 flex items-center justify-center bg-muted/30 dark:bg-black relative overflow-hidden"
          onDrop={handleDrop}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
        >
          {hasContent ? (
            <div
              className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden cursor-pointer"
              onClick={handleTogglePlay}
              data-testid="preview-stage"
            >
              {evaluation.visualClips.length === 0 ? (
                <div
                  className="w-full h-full bg-black"
                  data-testid="preview-black-frame"
                />
              ) : (
                evaluation.visualClips.map((active) => {
                  const kfProps = getClipKeyframeProps(active.clip.id, playhead);
                  const effects = buildClipVisualEffects(active.clip, playhead, kfProps);
                  const mediaStyle: React.CSSProperties = {
                    filter: effects.filter,
                    transform: effects.transform,
                    opacity: effects.opacity,
                  };

                  if (active.media?.type === 'image') {
                    return (
                      <div
                        key={active.track.id}
                        className="absolute inset-0 flex items-center justify-center"
                        data-testid={`preview-visual-clip-${active.clip.id}`}
                      >
                        <img
                          src={active.media.url}
                          alt={active.clip.label}
                          className="max-w-full max-h-full object-contain"
                          style={mediaStyle}
                        />
                        {effects.vignetteIntensity > 0 && (
                          <div
                            className="absolute inset-0 pointer-events-none"
                            style={{
                              background: `radial-gradient(circle, transparent 45%, rgba(0,0,0,${(effects.vignetteIntensity * 0.85).toFixed(3)}) 100%)`,
                            }}
                          />
                        )}
                      </div>
                    );
                  }

                  if (active.media?.type === 'video') {
                    const effectiveMuted = muted || active.effectiveMuted || playbackRate < 0;
                    return (
                      <div
                        key={active.track.id}
                        className="absolute inset-0 flex items-center justify-center"
                        data-testid={`preview-visual-clip-${active.clip.id}`}
                      >
                        <video
                          ref={(node) => {
                            if (node) {
                              videoElsRef.current.set(active.track.id, node);
                            } else {
                              videoElsRef.current.delete(active.track.id);
                            }
                          }}
                          src={active.media.url}
                          className="max-w-full max-h-full object-contain"
                          style={mediaStyle}
                          muted={effectiveMuted}
                          playsInline
                          preload="auto"
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              setVideoMeta({
                                w: v.videoWidth,
                                h: v.videoHeight,
                                dur: Number.isFinite(v.duration) ? v.duration : 0,
                              });
                            }
                            syncMediaElements(
                              useEditorStore.getState().playhead,
                              performance.now(),
                              useEditorStore.getState().playbackRate,
                              true,
                            );
                          }}
                        />
                        {effects.vignetteIntensity > 0 && (
                          <div
                            className="absolute inset-0 pointer-events-none"
                            style={{
                              background: `radial-gradient(circle, transparent 45%, rgba(0,0,0,${(effects.vignetteIntensity * 0.85).toFixed(3)}) 100%)`,
                            }}
                          />
                        )}
                      </div>
                    );
                  }

                  return null;
                })
              )}

              {/* Hidden audio elements for active audio tracks */}
              {evaluation.audioClips.map((active) => {
                if (!active.media) return null;
                const effectiveMuted = muted || active.effectiveMuted || playbackRate < 0;
                return (
                  <audio
                    key={active.track.id}
                    ref={(node) => {
                      if (node) {
                        audioElsRef.current.set(active.track.id, node);
                      } else {
                        audioElsRef.current.delete(active.track.id);
                      }
                    }}
                    src={active.media.url}
                    muted={effectiveMuted}
                    preload="auto"
                    onLoadedMetadata={() => {
                      syncMediaElements(
                        useEditorStore.getState().playhead,
                        performance.now(),
                        useEditorStore.getState().playbackRate,
                        true,
                      );
                    }}
                  />
                );
              })}

              {/* Live text overlays from all active clips at playhead */}
              <TextOverlays overlays={activeTextOverlays} />

              {/* Caption overlay on video */}
              {hasCaptions && (
                <CaptionOverlay
                  captionStyle={captionStyle}
                  onStyleChange={setCaptionStyle}
                  onCaptionClick={() => setShowCaptionProps(true)}
                  containerRef={videoAreaRef}
                />
              )}
            </div>
          ) : (
            <label
              className={`flex flex-col items-center justify-center gap-4 cursor-pointer w-full h-full transition-colors rounded-lg border-2 border-dashed ${
                dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground/40'
              }`}
            >
              <div className="w-20 h-20 rounded-2xl bg-muted/50 flex items-center justify-center">
                <Upload className="w-10 h-10 text-muted-foreground" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-foreground">Drop video here or click to import</p>
                <p className="text-xs text-muted-foreground mt-1">MP4, WebM, MOV, AVI, MKV, MP3, WAV</p>
              </div>
              <Button variant="outline" size="sm" className="gap-2 pointer-events-none">
                <Film className="w-4 h-4" /> Choose File
              </Button>
              <input
                type="file"
                multiple
                accept="video/*,audio/*,image/*"
                className="hidden"
                onChange={(e) => {
                  handleImportFiles(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          )}

          {dragOver && hasContent && (
            <div className="absolute inset-0 bg-primary/10 border-2 border-dashed border-primary rounded-lg flex items-center justify-center z-30">
              <p className="text-sm font-medium text-primary">Drop to import</p>
            </div>
          )}
        </div>

        {/* Everything below is OUTSIDE the video area */}
        {hasContent && (
          <div className="bg-card border-t border-border flex-shrink-0">
            {/* Info bar: timecode + export-only filter badge left, resolution right */}
            <div className="flex items-center justify-between px-3 py-1 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-mono text-muted-foreground">
                  {formatTimecode(playhead)} · F{Math.floor(playhead * 30)}
                </span>
                {exportOnlyFilters.length > 0 && (
                  <span
                    data-testid="export-only-filter-badge"
                    title={`Export-only filters (${exportOnlyFilters.join(', ')}) apply during export`}
                    className="px-2 py-0.5 rounded bg-muted/70 border border-border text-[10px] text-muted-foreground whitespace-nowrap"
                  >
                    {exportOnlyFilters.length} export-only {exportOnlyFilters.length === 1 ? 'filter' : 'filters'}
                  </span>
                )}
              </div>
              {videoMeta && aspectRatio && (
                <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                  {aspectRatio} · {videoMeta.h}p
                </span>
              )}
            </div>

            {/* Scrubber bar (driven by timeline duration) */}
            {timelineDuration > 0 && (
              <div className="px-3 pb-1">
                <Slider
                  value={[Math.min(playhead, timelineDuration)]}
                  onValueChange={handleScrub}
                  onValueCommit={handleScrubEnd}
                  max={timelineDuration}
                  step={0.01}
                  className="h-2"
                />
              </div>
            )}

            {/* Transport controls */}
            <div className="px-3 py-1.5 flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPlayhead(0)}
                title="Skip to start"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleTogglePlay}
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPlayhead(timelineDuration)}
                title="Skip to end"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </Button>

              <span
                className="font-mono text-[10px] text-muted-foreground min-w-[80px]"
                data-testid="preview-timecode"
              >
                {formatTimecode(playhead)}{' '}
                <span className="opacity-50">/ {formatTimecode(timelineDuration)}</span>
              </span>

              <div className="flex items-center gap-1.5 ml-1">
                {shuttleIndicator && (
                  <span
                    data-testid="shuttle-speed-badge"
                    className={
                      shuttleIndicator.direction === 'reverse'
                        ? 'px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-400 text-[10px] font-semibold font-mono whitespace-nowrap'
                        : 'px-2 py-0.5 rounded-full bg-primary/15 border border-primary/40 text-primary text-[10px] font-semibold font-mono whitespace-nowrap'
                    }
                  >
                    {shuttleIndicator.label}
                  </span>
                )}

                <select
                  aria-label="Playback rate"
                  value={selectRate}
                  onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                  className="h-6 text-[10px] font-mono bg-transparent border border-border rounded px-1 text-muted-foreground cursor-pointer"
                >
                  {PLAYBACK_RATES.map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1" />

              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setMuted(!muted)}
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </Button>
              <div className="w-16">
                <Slider
                  value={[muted ? 0 : volume * 100]}
                  onValueChange={([v]) => {
                    setVolume(v / 100);
                    setMuted(false);
                  }}
                  max={100}
                  step={1}
                />
              </div>

              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Caption properties panel */}
      {showCaptionProps && hasCaptions && (
        <div className="w-[260px] border-l border-border flex-shrink-0 overflow-hidden">
          <CaptionPropertiesPanel
            style={captionStyle}
            onChange={setCaptionStyle}
            onClose={() => setShowCaptionProps(false)}
          />
        </div>
      )}
    </div>
  );
}
