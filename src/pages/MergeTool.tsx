import { useState, useCallback, useRef, useEffect } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegSession, fetchFile, formatBytes, formatTime } from '@/lib/ffmpeg';
import {
  MERGE_RESOLUTION_PRESETS,
  buildMergeNormalizedArgs,
  computeAspectRatio,
  type MergeClipMeta,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { ReorderButtons } from '@/components/ui/ReorderButtons';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import {
  formatRejectedFilesMessage,
  getSafeMediaExtension,
  partitionAcceptedFiles,
} from '@/lib/fileAccept';
import { X, GripVertical, AlertTriangle, CheckCircle, AlertCircle } from 'lucide-react';

interface MergeFile {
  id: string;
  file: File;
  url: string;
  duration: number;
  width: number;
  height: number;
}

type FocusTarget = {
  fileId: string;
  control: 'row' | 'up' | 'down';
};

function MergeFileRow({
  item,
  index,
  total,
  onDragStart,
  onDragOver,
  onDragEnd,
  onMove,
  onRemove,
  rowRef,
  upButtonRef,
  downButtonRef,
}: {
  item: MergeFile;
  index: number;
  total: number;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onMove: (fromIdx: number, toIdx: number, source: 'row' | 'up' | 'down') => void;
  onRemove: () => void;
  rowRef: (el: HTMLDivElement | null) => void;
  upButtonRef: (el: HTMLButtonElement | null) => void;
  downButtonRef: (el: HTMLButtonElement | null) => void;
}) {
  const { onKeyDown } = useAccessibleNudge({
    onUp: () => {
      if (index > 0) onMove(index, index - 1, 'row');
    },
    onDown: () => {
      if (index < total - 1) onMove(index, index + 1, 'row');
    },
    requireAlt: true,
  });

  const aspect = computeAspectRatio(item.width, item.height);

  return (
    <div
      ref={rowRef}
      tabIndex={0}
      role="listitem"
      aria-label={`${item.file.name}, position ${index + 1} of ${total}`}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onKeyDown={onKeyDown}
      className="flex items-center gap-3 rounded-lg bg-card border border-border p-3 cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <GripVertical className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
      <div className="w-20 h-12 rounded bg-muted overflow-hidden flex-shrink-0">
        <video src={item.url} className="w-full h-full object-cover" muted />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.file.name}</p>
        <p className="text-xs text-muted-foreground font-mono">
          {formatTime(item.duration)} · {item.width}×{item.height}
          {aspect ? ` (${aspect})` : ''} · {formatBytes(item.file.size)}
        </p>
      </div>
      <ReorderButtons
        index={index}
        total={total}
        itemLabel={item.file.name}
        onMoveUp={() => onMove(index, index - 1, 'up')}
        onMoveDown={() => onMove(index, index + 1, 'down')}
        upButtonRef={upButtonRef}
        downButtonRef={downButtonRef}
      />
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${item.file.name}`}
        className="p-1.5 rounded hover:bg-surface-hover text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function MergeTool() {
  const isProcessing = useVideoStore((s) => s.isProcessing);
  const [files, setFiles] = useState<MergeFile[]>([]);
  const [rejectedError, setRejectedError] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [pendingFocus, setPendingFocus] = useState<FocusTarget | null>(null);
  const [resPreset, setResPreset] = useState('match-first');
  const [targetFps, setTargetFps] = useState(30);
  const [fitMode, setFitMode] = useState<'pad' | 'crop'>('pad');
  const [forceNormalize, setForceNormalize] = useState(true);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const upRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const downRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!pendingFocus) return;
    const { fileId, control } = pendingFocus;
    const idx = files.findIndex((f) => f.id === fileId);
    if (idx !== -1) {
      if (control === 'row') {
        rowRefs.current[fileId]?.focus();
      } else if (control === 'up') {
        if (idx === 0) {
          downRefs.current[fileId]?.focus();
        } else {
          upRefs.current[fileId]?.focus();
        }
      } else if (control === 'down') {
        if (idx === files.length - 1) {
          upRefs.current[fileId]?.focus();
        } else {
          downRefs.current[fileId]?.focus();
        }
      }
    }
    setPendingFocus(null);
  }, [files, pendingFocus]);

  const addFiles = useCallback((fileList: FileList) => {
    const { accepted, rejected } = partitionAcceptedFiles(fileList, 'video/*');
    if (rejected.length > 0) {
      setRejectedError(formatRejectedFilesMessage(rejected, 'video/*'));
    } else {
      setRejectedError(null);
    }

    accepted.forEach((f) => {
      const url = URL.createObjectURL(f);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        setFiles((prev) => [
          ...prev,
          { id: crypto.randomUUID(), file: f, url, duration: video.duration, width: video.videoWidth, height: video.videoHeight },
        ]);
      };
      video.onerror = () => {
        setFiles((prev) => [
          ...prev,
          { id: crypto.randomUUID(), file: f, url, duration: 0, width: 0, height: 0 },
        ]);
      };
      video.src = url;
    });
  }, []);

  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));

  const moveFile = useCallback((fromIdx: number, toIdx: number, source: 'row' | 'up' | 'down') => {
    setFiles((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length || fromIdx === toIdx) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      setAnnouncement(`Moved ${moved.file.name} to position ${toIdx + 1} of ${next.length}`);
      setPendingFocus({ fileId: moved.id, control: source });
      return next;
    });
  }, []);

  const handleDragStart = (idx: number) => setDragIdx(idx);
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (dragIdx === null || dragIdx === idx) return;
    setFiles((prev) => {
      const newFiles = [...prev];
      const [moved] = newFiles.splice(dragIdx, 1);
      newFiles.splice(idx, 0, moved);
      return newFiles;
    });
    setDragIdx(idx);
  };

  const allSameRes =
    files.length > 1 &&
    files[0].width > 0 &&
    files[0].height > 0 &&
    files.every((f) => f.width === files[0].width && f.height === files[0].height);
  const allSameContainer =
    files.length > 1 &&
    files.every((f) => getSafeMediaExtension(f.file.name) === getSafeMediaExtension(files[0].file.name));
  const canFastCopy = allSameRes && allSameContainer;
  const willUseFastCopy = canFastCopy && !forceNormalize && resPreset === 'match-first';
  const totalDuration = files.reduce((a, f) => a + f.duration, 0);
  const totalSize = files.reduce((a, f) => a + f.file.size, 0);
  const mergeModeLabel =
    files.length < 2
      ? 'Add 1 more clip to merge'
      : willUseFastCopy
        ? 'Fast stream copy'
        : 'Re-encode & normalize';

  const handleMerge = async () => {
    if (files.length < 2) return;

    await runFFmpegSession(
      {
        label: 'Merging videos...',
        showOverlay: true,
        retry: () => handleMerge(),
      },
      async ({ ffmpeg, trackFile, exec }) => {
        const useFastCopy = canFastCopy && !forceNormalize && resPreset === 'match-first';

        if (useFastCopy) {
          let concatList = '';
          for (let i = 0; i < files.length; i++) {
            const name = `input${i}.${getSafeMediaExtension(files[i].file.name)}`;
            trackFile(name);
            await ffmpeg.writeFile(name, await fetchFile(files[i].file));
            concatList += `file '${name}'\n`;
          }
          trackFile('list.txt');
          trackFile('merged_video.mp4');
          await ffmpeg.writeFile('list.txt', concatList);
          await exec(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', '-movflags', '+faststart', '-y', 'merged_video.mp4']);
        } else {
          // Probe each clip for audio and normalize resolution/fps/SAR/audio cleanly
          const clipMetas: MergeClipMeta[] = [];
          for (let i = 0; i < files.length; i++) {
            const name = `input${i}.${getSafeMediaExtension(files[i].file.name)}`;
            trackFile(name);
            await ffmpeg.writeFile(name, await fetchFile(files[i].file));

            let hasAudio = false;
            const onProbeLog = ({ message }: { message: string }) => {
              if (/Stream #\d+:\d+.*:\s*Audio:/i.test(message)) {
                hasAudio = true;
              }
            };
            ffmpeg.on('log', onProbeLog);
            try {
              await ffmpeg.exec(['-hide_banner', '-i', name]);
            } catch {
              // Expected for metadata-only probe
            } finally {
              if (typeof ffmpeg.off === 'function') {
                ffmpeg.off('log', onProbeLog);
              }
            }

            clipMetas.push({
              inputName: name,
              duration: files[i].duration,
              width: files[i].width,
              height: files[i].height,
              hasAudio,
            });
          }

          const preset = MERGE_RESOLUTION_PRESETS.find((p) => p.id === resPreset);
          const targetWidth = preset && preset.w > 0 ? preset.w : files[0].width || 1280;
          const targetHeight = preset && preset.h > 0 ? preset.h : files[0].height || 720;

          const { args, outputFileName } = buildMergeNormalizedArgs({
            clips: clipMetas,
            targetWidth,
            targetHeight,
            targetFps,
            fitMode,
          });
          trackFile(outputFileName);
          await exec(args);
        }

        const data = await ffmpeg.readFile('merged_video.mp4');
        const blob = new Blob([data as unknown as BlobPart], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);

        useVideoStore.getState().setOutput(url, blob.size, 'merged_video.mp4');
      }
    );
  };

  return (
    <ToolPageShell
      title="Merge Videos"
      description="Join multiple videos into one with automatic resolution, FPS & audio normalization"
      dropZone="none"
    >
      {/* Drop zone */}
      <FileDropZone
        accept="video/*"
        multiple
        onFilesSelected={addFiles}
        title="Drop multiple videos here or click to browse"
        dragTitle="Drop your videos here"
        subtitle="They'll be merged in order — drag or use reorder buttons to arrange"
        buttonLabel="Choose Videos"
        className="min-h-[200px]"
      />

      {rejectedError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{rejectedError}</span>
        </div>
      )}

      {/* File list */}
      {files.length > 0 && (
        <div className="space-y-3">
          <div role="list" aria-label="Videos to merge" className="space-y-2">
            {files.map((f, i) => (
              <MergeFileRow
                key={f.id}
                item={f}
                index={i}
                total={files.length}
                onDragStart={() => handleDragStart(i)}
                onDragOver={(e) => handleDragOver(e, i)}
                onDragEnd={() => setDragIdx(null)}
                onMove={moveFile}
                onRemove={() => removeFile(f.id)}
                rowRef={(el) => { rowRefs.current[f.id] = el; }}
                upButtonRef={(el) => { upRefs.current[f.id] = el; }}
                downButtonRef={(el) => { downRefs.current[f.id] = el; }}
              />
            ))}
          </div>

          {/* Compatibility badge */}
          {files.length >= 2 && (
            <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${canFastCopy ? 'bg-green-500/10 text-green-600 dark:text-green-400' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>
              {canFastCopy ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              {canFastCopy
                ? 'All clips share the same resolution and container'
                : 'Mixed resolutions or container formats detected — clips will be automatically normalized for seamless concat'}
            </div>
          )}

          {/* Normalization settings */}
          {files.length >= 2 && (
            <div className="rounded-lg bg-card border border-border p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="merge-res-select" className="text-xs text-muted-foreground block mb-1">
                    Output Resolution
                  </label>
                  <select
                    id="merge-res-select"
                    value={resPreset}
                    onChange={(e) => setResPreset(e.target.value)}
                    className="w-full bg-surface-elevated border border-border rounded-md px-2.5 py-1.5 text-xs"
                  >
                    {MERGE_RESOLUTION_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="merge-fps-select" className="text-xs text-muted-foreground block mb-1">
                    Target FPS
                  </label>
                  <select
                    id="merge-fps-select"
                    value={targetFps}
                    onChange={(e) => setTargetFps(Number(e.target.value))}
                    className="w-full bg-surface-elevated border border-border rounded-md px-2.5 py-1.5 text-xs"
                  >
                    <option value={24}>24 FPS</option>
                    <option value={30}>30 FPS</option>
                    <option value={60}>60 FPS</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="merge-fit-select" className="text-xs text-muted-foreground block mb-1">
                    Aspect Fit
                  </label>
                  <select
                    id="merge-fit-select"
                    value={fitMode}
                    onChange={(e) => setFitMode(e.target.value as 'pad' | 'crop')}
                    className="w-full bg-surface-elevated border border-border rounded-md px-2.5 py-1.5 text-xs"
                  >
                    <option value="pad">Fit with Black Bars (Pad)</option>
                    <option value="crop">Fill &amp; Center Crop</option>
                  </select>
                </div>
              </div>

              {canFastCopy && resPreset === 'match-first' && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forceNormalize}
                    onChange={(e) => setForceNormalize(e.target.checked)}
                    className="rounded accent-primary"
                  />
                  Safe normalize &amp; re-encode (recommended if clips come from different cameras/codecs)
                </label>
              )}
            </div>
          )}

          {/* Timeline preview */}
          <div className="rounded-lg bg-card border border-border p-4">
            <div className="flex gap-1 h-8">
              {files.map((f) => (
                <div
                  key={f.id}
                  className="bg-primary/20 border border-primary/40 rounded-sm flex items-center justify-center text-xs font-mono text-muted-foreground overflow-hidden"
                  style={{ flex: Math.max(0.1, f.duration) }}
                >
                  {formatTime(f.duration)}
                </div>
              ))}
            </div>
            <p
              role="status"
              aria-live="polite"
              data-testid="merge-live-summary"
              className="text-xs text-muted-foreground mt-2 font-mono"
            >
              {files.length} {files.length === 1 ? 'clip' : 'clips'} · {formatTime(totalDuration)} · {formatBytes(totalSize)} · {mergeModeLabel}
              {announcement ? <span className="sr-only"> — {announcement}</span> : null}
            </p>
          </div>

          <Button
            type="button"
            onClick={handleMerge}
            disabled={isProcessing || files.length < 2}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Merge {files.length} Videos
          </Button>
        </div>
      )}

      {files.length === 0 && (
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>
      )}
    </ToolPageShell>
  );
}
