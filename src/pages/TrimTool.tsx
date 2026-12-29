import { useState, useRef, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand, formatTimecode, formatTime } from '@/lib/ffmpeg';
import { parseTimecodeInput } from '@/lib/frameSnapshot';
import { buildTrimArgs, clampTrimRange } from '@/lib/standaloneToolBuilders';

function formatTrimDraft(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00';
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const secs = (seconds % 60).toFixed(2).padStart(5, '0');
    return `${mins}:${secs}`;
  }
  return seconds.toFixed(2);
}
import { Button } from '@/components/ui/button';
import { Play, Pause, AlertCircle, SkipBack, SkipForward } from 'lucide-react';

export default function TrimTool() {
  const { file, fileUrl, fileDuration, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      isProcessing: s.isProcessing,
    })),
  );
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);
  const [startDraft, setStartDraft] = useState('0.00');
  const [endDraft, setEndDraft] = useState('0.00');
  const [startFocused, setStartFocused] = useState(false);
  const [endFocused, setEndFocused] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [previewingSelection, setPreviewingSelection] = useState(false);
  const [fastTrim, setFastTrim] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (fileDuration > 0) {
      const roundedEnd = Number(fileDuration.toFixed(2));
      setStartTime(0);
      setEndTime(roundedEnd);
      setStartDraft('0.00');
      setEndDraft(formatTrimDraft(roundedEnd));
    }
  }, [fileDuration, fileUrl]);

  useEffect(() => {
    if (!startFocused) setStartDraft(formatTrimDraft(startTime));
  }, [startTime, startFocused]);

  useEffect(() => {
    if (!endFocused) setEndDraft(formatTrimDraft(endTime));
  }, [endTime, endFocused]);

  const onLoaded = () => {
    if (videoRef.current && Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0) {
      const roundedEnd = Number(videoRef.current.duration.toFixed(2));
      setEndTime(roundedEnd);
      setStartTime(0);
      setStartDraft('0.00');
      setEndDraft(formatTrimDraft(roundedEnd));
    }
  };

  const effectiveDuration = Math.max(fileDuration, endTime, 0);
  const { error: validationError } = clampTrimRange(
    startTime,
    endTime,
    fileDuration > 0 ? fileDuration : undefined
  );

  const selectedDuration = Math.max(0, endTime - startTime);
  const startPct = effectiveDuration > 0 ? Math.min(100, (startTime / effectiveDuration) * 100) : 0;
  const endPct = effectiveDuration > 0 ? Math.min(100, (endTime / effectiveDuration) * 100) : 100;

  const togglePlay = () => {
    if (!videoRef.current) return;
    setPreviewingSelection(false);
    if (playing) {
      videoRef.current.pause();
    } else {
      videoRef.current.play();
    }
    setPlaying(!playing);
  };

  const seekTo = (sec: number) => {
    const clamped = Math.max(0, effectiveDuration > 0 ? Math.min(sec, effectiveDuration) : sec);
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const handlePreviewSelection = () => {
    if (!videoRef.current || validationError) return;
    videoRef.current.currentTime = startTime;
    setPreviewingSelection(true);
    videoRef.current.play();
    setPlaying(true);
  };

  const handleTrim = async () => {
    if (!file) return;
    const ext = file.name.split('.').pop() || 'mp4';
    const { args, outputFileName, error } = buildTrimArgs({
      startTime,
      endTime,
      duration: fileDuration > 0 ? fileDuration : undefined,
      fastCopy: fastTrim,
      inputExt: ext,
    });
    if (error) return;

    useVideoStore.getState().setProcessing(true, 'Trimming video...');
    await runFFmpegCommand(file, args, outputFileName, {
      label: fastTrim ? 'Fast trimming video...' : 'Frame-accurate trimming...',
    });
  };

  return (
    <ToolPageShell title="Trim Video" description="Cut your video to the perfect length">
      {file && fileUrl && (
        <>
          {/* Video Preview */}
          <div className="rounded-lg bg-card border border-border overflow-hidden">
            <div className="aspect-video bg-muted">
              <video
                ref={videoRef}
                src={fileUrl}
                className="w-full h-full"
                onLoadedMetadata={onLoaded}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setCurrentTime(t);
                  if (previewingSelection && t >= endTime) {
                    e.currentTarget.pause();
                    setPlaying(false);
                    setPreviewingSelection(false);
                  }
                }}
                onEnded={() => {
                  setPlaying(false);
                  setPreviewingSelection(false);
                }}
              />
            </div>
            <div className="p-3 flex flex-wrap items-center justify-between gap-2 border-t border-border">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={playing ? 'Pause preview' : 'Play preview'}
                  onClick={togglePlay}
                  className="p-2 rounded-md hover:bg-surface-elevated transition-colors"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <span className="text-sm font-mono text-muted-foreground">
                  {formatTimecode(currentTime)} / {formatTime(fileDuration)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button type="button" variant="outline" size="sm" onClick={() => seekTo(startTime)}>
                  <SkipBack className="w-3.5 h-3.5 mr-1" /> Start
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStartTime(Number(Math.min(currentTime, Math.max(0, endTime - 0.1)).toFixed(2)))}
                >
                  Set In
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEndTime(Number(Math.max(currentTime, startTime + 0.1).toFixed(2)))}
                >
                  Set Out
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => seekTo(endTime)}>
                  End <SkipForward className="w-3.5 h-3.5 ml-1" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={Boolean(validationError)}
                  onClick={handlePreviewSelection}
                >
                  Preview Clip
                </Button>
              </div>
            </div>
          </div>

          {/* Timeline / Range */}
          <div className="rounded-lg bg-card border border-border p-4 space-y-4">
            {/* Visual selected range bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 rounded-full bg-surface-elevated border border-border relative overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 bg-primary/70 rounded-full"
                  style={{
                    left: `${startPct}%`,
                    width: `${Math.max(0, endPct - startPct)}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span>In: {formatTimecode(startTime)}</span>
                <span className="text-foreground font-semibold">
                  Selected Duration: {formatTime(selectedDuration)} ({selectedDuration.toFixed(1)}s)
                </span>
                <span>Out: {formatTimecode(endTime)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="trim-start-input" className="text-sm text-muted-foreground">Start Time (s)</label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Nudge start time back 0.5 seconds"
                      data-testid="trim-start-nudge-back"
                      disabled={startTime <= 0}
                      onClick={() => {
                        const next = Number(Math.max(0, startTime - 0.5).toFixed(2));
                        setStartTime(next);
                        seekTo(next);
                      }}
                      className="h-7 min-h-[24px] min-w-[24px] px-1.5 text-xs font-mono"
                    >
                      −0.5s
                    </Button>
                    <input
                      id="trim-start-input"
                      type="text"
                      inputMode="decimal"
                      placeholder="0:00.00"
                      value={startDraft}
                      onFocus={() => setStartFocused(true)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setStartDraft(raw);
                        const maxBound = fileDuration > 0 ? fileDuration : 86400;
                        const parsed = parseTimecodeInput(raw, 30, maxBound);
                        if (parsed !== null) {
                          const rounded = Number(parsed.toFixed(2));
                          setStartTime(rounded);
                          seekTo(rounded);
                        }
                      }}
                      onBlur={() => {
                        setStartFocused(false);
                        const maxBound = fileDuration > 0 ? fileDuration : 86400;
                        const parsed = parseTimecodeInput(startDraft, 30, maxBound);
                        if (parsed === null) {
                          setStartDraft(formatTrimDraft(startTime));
                          return;
                        }
                        const maxStart = endTime > 0.1 ? Math.min(maxBound, endTime - 0.1) : maxBound;
                        const clamped = Number(Math.max(0, Math.min(maxStart, parsed)).toFixed(2));
                        setStartTime(clamped);
                        setStartDraft(formatTrimDraft(clamped));
                        seekTo(clamped);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setStartDraft(formatTrimDraft(startTime));
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-24 bg-surface-elevated border border-border rounded px-2 py-1 font-mono text-xs text-right"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Nudge start time forward 0.5 seconds"
                      data-testid="trim-start-nudge-forward"
                      disabled={endTime > 0 && startTime >= Math.max(0, endTime - 0.1)}
                      onClick={() => {
                        const maxStart = endTime > 0.1 ? endTime - 0.1 : effectiveDuration;
                        const next = Number(Math.min(maxStart, startTime + 0.5).toFixed(2));
                        setStartTime(next);
                        seekTo(next);
                      }}
                      className="h-7 min-h-[24px] min-w-[24px] px-1.5 text-xs font-mono"
                    >
                      +0.5s
                    </Button>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Start time slider"
                  min={0}
                  max={fileDuration || 0}
                  step={0.1}
                  value={Math.min(startTime, fileDuration || startTime)}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setStartTime(Math.min(v, Math.max(0, endTime - 0.1)));
                    seekTo(v);
                  }}
                  className="w-full accent-primary"
                  style={{ accentColor: 'hsl(0 100% 62%)' }}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="trim-end-input" className="text-sm text-muted-foreground">End Time (s)</label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Nudge end time back 0.5 seconds"
                      data-testid="trim-end-nudge-back"
                      disabled={endTime <= startTime + 0.1}
                      onClick={() => {
                        const next = Number(Math.max(startTime + 0.1, endTime - 0.5).toFixed(2));
                        setEndTime(next);
                        seekTo(next);
                      }}
                      className="h-7 min-h-[24px] min-w-[24px] px-1.5 text-xs font-mono"
                    >
                      −0.5s
                    </Button>
                    <input
                      id="trim-end-input"
                      type="text"
                      inputMode="decimal"
                      placeholder="0:00.00"
                      value={endDraft}
                      onFocus={() => setEndFocused(true)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setEndDraft(raw);
                        const maxBound = fileDuration > 0 ? fileDuration : 86400;
                        const parsed = parseTimecodeInput(raw, 30, maxBound);
                        if (parsed !== null) {
                          const rounded = Number(parsed.toFixed(2));
                          setEndTime(rounded);
                          seekTo(rounded);
                        }
                      }}
                      onBlur={() => {
                        setEndFocused(false);
                        const maxBound = fileDuration > 0 ? fileDuration : 86400;
                        const parsed = parseTimecodeInput(endDraft, 30, maxBound);
                        if (parsed === null) {
                          setEndDraft(formatTrimDraft(endTime));
                          return;
                        }
                        const minEnd = Math.min(maxBound, startTime + 0.1);
                        const clamped = Number(Math.max(minEnd, Math.min(maxBound, parsed)).toFixed(2));
                        setEndTime(clamped);
                        setEndDraft(formatTrimDraft(clamped));
                        seekTo(clamped);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEndDraft(formatTrimDraft(endTime));
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-24 bg-surface-elevated border border-border rounded px-2 py-1 font-mono text-xs text-right"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Nudge end time forward 0.5 seconds"
                      data-testid="trim-end-nudge-forward"
                      disabled={fileDuration > 0 && endTime >= fileDuration}
                      onClick={() => {
                        const maxEnd = fileDuration > 0 ? fileDuration : endTime + 0.5;
                        const next = Number(Math.min(maxEnd, endTime + 0.5).toFixed(2));
                        setEndTime(next);
                        seekTo(next);
                      }}
                      className="h-7 min-h-[24px] min-w-[24px] px-1.5 text-xs font-mono"
                    >
                      +0.5s
                    </Button>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="End time slider"
                  min={0}
                  max={fileDuration || 0}
                  step={0.1}
                  value={Math.min(endTime, fileDuration || endTime)}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setEndTime(Math.max(v, startTime + 0.1));
                    seekTo(v);
                  }}
                  className="w-full"
                  style={{ accentColor: 'hsl(0 100% 62%)' }}
                />
              </div>
            </div>

            {validationError && (
              <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Mode selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFastTrim(true)}
                className={`text-left rounded-lg border p-3 transition-all ${
                  fastTrim
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                    : 'border-border bg-surface-elevated hover:border-muted-foreground'
                }`}
              >
                <p className="text-sm font-medium">Fast Stream Copy</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Instant &amp; lossless, cuts on nearest keyframe
                </p>
              </button>
              <button
                type="button"
                onClick={() => setFastTrim(false)}
                className={`text-left rounded-lg border p-3 transition-all ${
                  !fastTrim
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                    : 'border-border bg-surface-elevated hover:border-muted-foreground'
                }`}
              >
                <p className="text-sm font-medium">Frame-Accurate Re-encode</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Exact millisecond precision with H.264 + AAC
                </p>
              </button>
            </div>

            <Button
              onClick={handleTrim}
              disabled={isProcessing || Boolean(validationError)}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              Trim Video ({formatTime(selectedDuration)})
            </Button>
          </div>
        </>
      )}
    </ToolPageShell>
  );
}
