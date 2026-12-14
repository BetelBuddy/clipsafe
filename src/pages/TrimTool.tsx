import { useState, useRef, useEffect } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { runFFmpegCommand, formatTimecode, formatTime } from '@/lib/ffmpeg';
import { buildTrimArgs, clampTrimRange } from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { Play, Pause, AlertCircle, SkipBack, SkipForward } from 'lucide-react';

export default function TrimTool() {
  const { file, fileUrl, fileDuration, isProcessing } = useVideoStore();
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [previewingSelection, setPreviewingSelection] = useState(false);
  const [fastTrim, setFastTrim] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (fileDuration > 0) {
      setStartTime(0);
      setEndTime(Number(fileDuration.toFixed(2)));
    }
  }, [fileDuration, fileUrl]);

  const onLoaded = () => {
    if (videoRef.current && Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0) {
      setEndTime(Number(videoRef.current.duration.toFixed(2)));
      setStartTime(0);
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
    <div className="max-w-4xl mx-auto space-y-6 relative">
      <div>
        <h1 className="text-2xl font-bold">Trim Video</h1>
        <p className="text-sm text-muted-foreground mt-1">Cut your video to the perfect length</p>
      </div>

      <FileDropZone />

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
                <div className="flex items-center justify-between">
                  <label htmlFor="trim-start-input" className="text-sm text-muted-foreground">Start Time (s)</label>
                  <input
                    id="trim-start-input"
                    type="number"
                    min={0}
                    max={fileDuration || undefined}
                    step={0.1}
                    value={startTime}
                    onChange={(e) => {
                      const v = Math.max(0, parseFloat(e.target.value) || 0);
                      setStartTime(v);
                      seekTo(v);
                    }}
                    className="w-24 bg-surface-elevated border border-border rounded px-2 py-1 font-mono text-xs text-right"
                  />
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
                <div className="flex items-center justify-between">
                  <label htmlFor="trim-end-input" className="text-sm text-muted-foreground">End Time (s)</label>
                  <input
                    id="trim-end-input"
                    type="number"
                    min={0}
                    max={fileDuration || undefined}
                    step={0.1}
                    value={endTime}
                    onChange={(e) => {
                      const v = Math.max(0, parseFloat(e.target.value) || 0);
                      setEndTime(fileDuration > 0 ? Math.min(v, fileDuration) : v);
                      seekTo(v);
                    }}
                    className="w-24 bg-surface-elevated border border-border rounded px-2 py-1 font-mono text-xs text-right"
                  />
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

          <DownloadOutput />
        </>
      )}

      <ProcessingOverlay />
    </div>
  );
}
