import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { buildMediaFile } from '@/lib/mediaImport';
import { runFFmpegBatch, formatTime, formatBytes, triggerDownload } from '@/lib/ffmpeg';
import { createZipBlob } from '@/lib/ffmpegHelpers';
import {
  computeSplitSegments,
  buildSplitCommands,
  type SplitMode,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Download, Film, Archive, AlertCircle } from 'lucide-react';

export default function SplitTool() {
  const { file, fileDuration, isProcessing } = useVideoStore();
  const navigate = useNavigate();
  const [mode, setMode] = useState<SplitMode>('equal');
  const [parts, setParts] = useState(2);
  const [segmentDuration, setSegmentDuration] = useState(30);
  const [timestampsText, setTimestampsText] = useState('');
  const [fastCopy, setFastCopy] = useState(true);
  const [segments, setSegments] = useState<{ url: string; name: string; size: number }[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const plan = useMemo(
    () =>
      computeSplitSegments({
        mode,
        totalDuration: fileDuration,
        parts,
        segmentDuration,
        timestampsText,
      }),
    [mode, fileDuration, parts, segmentDuration, timestampsText]
  );

  const errorMsg = runtimeError || (file ? plan.error : null);

  const handleSplit = async () => {
    if (!file) return;
    if (plan.error || plan.segments.length === 0) {
      setRuntimeError(plan.error || 'No valid segments to split.');
      return;
    }
    setRuntimeError(null);
    const commands = buildSplitCommands(plan.segments, fastCopy);

    try {
      const results = await runFFmpegBatch(
        file,
        commands,
        `Splitting into ${commands.length} segments...`
      );
      setSegments(results);
    } catch (err) {
      setRuntimeError(err instanceof Error ? err.message : 'Failed to split video.');
    }
  };

  const handleDownloadAllZip = async () => {
    const entries: { name: string; data: Uint8Array }[] = [];
    for (const seg of segments) {
      const resp = await fetch(seg.url);
      const buf = new Uint8Array(await resp.arrayBuffer());
      entries.push({ name: seg.name, data: buf });
    }
    const zipBlob = createZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);
    triggerDownload(url, 'split_segments.zip');
  };

  const handleOpenInEditor = async (seg: { url: string; name: string }) => {
    const resp = await fetch(seg.url);
    const blob = await resp.blob();
    const f = new File([blob], seg.name, { type: 'video/mp4' });
    const media = await buildMediaFile(f);
    useEditorStore.getState().importAndAddToTimeline(media);
    navigate('/editor');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 relative">
      <ProcessingOverlay />
      <div>
        <h1 className="text-2xl font-bold">Video Splitter</h1>
        <p className="text-muted-foreground mt-1">
          Split a video into equal parts, fixed-duration chunks, or custom timestamps and export individually or as a ZIP.
        </p>
      </div>

      <FileDropZone />

      {errorMsg && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {file && segments.length === 0 && (
        <div className="space-y-4 rounded-lg bg-card border border-border p-6">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'equal', label: 'Equal Parts' },
                { id: 'duration', label: 'Fixed Duration' },
                { id: 'timestamps', label: 'Custom Timestamps' },
              ] as { id: SplitMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  setRuntimeError(null);
                }}
                className={cn(
                  'px-4 py-2 rounded-md text-sm border transition-colors',
                  mode === m.id
                    ? 'border-primary bg-primary/10 text-primary font-medium'
                    : 'border-border text-muted-foreground hover:text-foreground'
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {mode === 'equal' && (
            <div>
              <label className="text-sm font-medium mb-2 block">Number of parts: {parts}</label>
              <div className="flex flex-wrap items-center gap-2">
                {[2, 3, 4, 5, 10].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setParts(n)}
                    className={cn(
                      'px-3 py-1.5 rounded-md text-sm border',
                      parts === n
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground'
                    )}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="number"
                  aria-label="Custom number of parts"
                  min={2}
                  max={50}
                  value={parts}
                  onChange={(e) => setParts(Math.max(2, Math.min(50, Number(e.target.value) || 2)))}
                  className="w-20 bg-muted border border-border rounded px-2 py-1 text-sm font-mono-tech"
                />
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Each segment: ~{formatTime(fileDuration / Math.max(1, parts))}
              </p>
            </div>
          )}

          {mode === 'duration' && (
            <div>
              <label htmlFor="split-seg-dur" className="text-sm font-medium mb-2 block">
                Segment duration (seconds)
              </label>
              <input
                id="split-seg-dur"
                type="number"
                min={1}
                max={Math.max(1, Math.ceil(fileDuration))}
                value={segmentDuration}
                onChange={(e) => setSegmentDuration(Number(e.target.value))}
                className="w-28 bg-muted border border-border rounded px-2 py-1 text-sm font-mono-tech"
              />
              <p className="text-xs text-muted-foreground mt-2">
                Will create {plan.segments.length} segment{plan.segments.length === 1 ? '' : 's'}
              </p>
            </div>
          )}

          {mode === 'timestamps' && (
            <div className="space-y-2">
              <label htmlFor="split-timestamps-input" className="text-sm font-medium block">
                Split points (comma or newline separated — seconds or MM:SS)
              </label>
              <textarea
                id="split-timestamps-input"
                rows={3}
                value={timestampsText}
                onChange={(e) => setTimestampsText(e.target.value)}
                placeholder="e.g. 0:15, 0:45, 1:20 (or 15, 45, 80)"
                className="w-full bg-muted border border-border rounded-md p-2.5 text-sm font-mono-tech"
              />
              <p className="text-xs text-muted-foreground">
                Video duration: {formatTime(fileDuration)}. Points outside 0–{formatTime(fileDuration)} are ignored.
              </p>
            </div>
          )}

          {/* Segment preview list before splitting */}
          {plan.segments.length > 0 && (
            <div className="rounded-lg bg-surface-elevated border border-border p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Planned Segments ({plan.segments.length})</span>
                <span className="font-mono text-muted-foreground">Total: {formatTime(fileDuration)}</span>
              </div>
              <div className="max-h-40 overflow-y-auto divide-y divide-border/60 text-xs font-mono">
                {plan.segments.map((seg) => (
                  <div key={seg.index} className="flex items-center justify-between py-1.5">
                    <span>
                      #{seg.index} · {seg.outputFileName}
                    </span>
                    <span className="text-muted-foreground">
                      {formatTime(seg.start)} → {formatTime(seg.end)} ({seg.duration.toFixed(1)}s)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={fastCopy}
              onChange={(e) => setFastCopy(e.target.checked)}
              className="rounded accent-primary"
            />
            Fast stream copy (instant; uncheck for frame-accurate H.264 re-encode)
          </label>

          <Button
            onClick={handleSplit}
            disabled={isProcessing || Boolean(plan.error) || plan.segments.length === 0}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Split into {plan.segments.length} Segments
          </Button>
        </div>
      )}

      {segments.length > 0 && (
        <div className="rounded-lg bg-card border border-border p-6 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="font-medium text-emerald-600 dark:text-emerald-400">
              ✓ Split into {segments.length} segments
            </p>
            <Button size="sm" onClick={handleDownloadAllZip}>
              <Archive className="w-3.5 h-3.5 mr-1.5" /> Download All (ZIP)
            </Button>
          </div>
          {segments.map((seg, i) => (
            <div key={i} className="flex items-center justify-between py-2 border-b border-border last:border-0 gap-2">
              <span className="text-sm font-mono-tech">
                {seg.name} ({formatBytes(seg.size)})
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => handleOpenInEditor(seg)}>
                  <Film className="w-3 h-3 mr-1" /> Editor
                </Button>
                <Button size="sm" variant="outline" onClick={() => triggerDownload(seg.url, seg.name)}>
                  <Download className="w-3 h-3 mr-1" /> Download
                </Button>
              </div>
            </div>
          ))}
          <Button variant="outline" onClick={() => setSegments([])} className="w-full mt-2">
            Split Another
          </Button>
        </div>
      )}
    </div>
  );
}
