import { useState, useCallback, useRef, useEffect } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { loadFFmpeg, fetchFile, formatBytes, formatTime } from '@/lib/ffmpeg';
import { Button } from '@/components/ui/button';
import { ReorderButtons } from '@/components/ui/ReorderButtons';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import { Upload, X, GripVertical, AlertTriangle, CheckCircle } from 'lucide-react';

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
          {formatTime(item.duration)} · {item.width}×{item.height} · {formatBytes(item.file.size)}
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
  const { isProcessing } = useVideoStore();
  const [files, setFiles] = useState<MergeFile[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [pendingFocus, setPendingFocus] = useState<FocusTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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
    Array.from(fileList).forEach((f) => {
      if (!f.type.startsWith('video/')) return;
      const url = URL.createObjectURL(f);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        setFiles((prev) => [
          ...prev,
          { id: crypto.randomUUID(), file: f, url, duration: video.duration, width: video.videoWidth, height: video.videoHeight },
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

  const allSameRes = files.length > 1 && files.every((f) => f.width === files[0].width && f.height === files[0].height);
  const totalDuration = files.reduce((a, f) => a + f.duration, 0);

  const handleMerge = async () => {
    if (files.length < 2) return;
    const store = useVideoStore.getState();
    store.setProcessing(true, 'Merging videos...');

    const ffmpeg = await loadFFmpeg();

    // Write all files and build concat list
    let concatList = '';
    for (let i = 0; i < files.length; i++) {
      const name = `input${i}.mp4`;
      await ffmpeg.writeFile(name, await fetchFile(files[i].file));
      concatList += `file '${name}'\n`;
    }
    await ffmpeg.writeFile('list.txt', concatList);

    const args = allSameRes
      ? ['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'output.mp4']
      : ['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c:v', 'libx264', '-c:a', 'aac', '-vf', `scale=${files[0].width}:${files[0].height}`, 'output.mp4'];

    await ffmpeg.exec(args);
    const data = await ffmpeg.readFile('output.mp4');
    const blob = new Blob([data as unknown as BlobPart], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);

    // Cleanup
    for (let i = 0; i < files.length; i++) {
      try { await ffmpeg.deleteFile(`input${i}.mp4`); } catch (e) { /* Intentionally empty */ }
    }
    try { await ffmpeg.deleteFile('list.txt'); } catch (e) { /* Intentionally empty */ }
    try { await ffmpeg.deleteFile('output.mp4'); } catch (e) { /* Intentionally empty */ }

    store.setOutput(url, blob.size, 'merged_video.mp4');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 relative">
      <div>
        <h1 className="text-2xl font-bold">Merge Videos</h1>
        <p className="text-sm text-muted-foreground mt-1">Join multiple videos into one</p>
      </div>

      {/* Drop zone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Browse or drop multiple videos to merge"
        className="rounded-lg border-2 border-dashed border-border hover:border-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors cursor-pointer min-h-[200px] flex flex-col items-center justify-center gap-4 p-8"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
      >
        <input ref={inputRef} type="file" accept="video/*" multiple className="hidden" onChange={(e) => { if (e.target.files) addFiles(e.target.files); }} />
        <Upload className="w-10 h-10 text-muted-foreground" aria-hidden="true" />
        <p className="font-medium">Drop multiple videos here or click to browse</p>
        <p className="text-sm text-muted-foreground">They'll be merged in order — drag or use reorder buttons to arrange</p>
      </div>

      {/* File list */}
      {files.length > 0 && (
        <div className="space-y-2">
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
            <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${allSameRes ? 'bg-green-500/10 text-green-400' : 'bg-secondary/10 text-secondary'}`}>
              {allSameRes ? <CheckCircle className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              {allSameRes ? '✓ All files are compatible' : '⚠️ Different resolutions — will re-encode to match'}
            </div>
          )}

          {/* Timeline preview */}
          <div className="rounded-lg bg-card border border-border p-4">
            <div className="flex gap-1 h-8">
              {files.map((f) => (
                <div
                  key={f.id}
                  className="bg-primary/20 border border-primary/40 rounded-sm flex items-center justify-center text-xs font-mono text-muted-foreground overflow-hidden"
                  style={{ flex: f.duration }}
                >
                  {formatTime(f.duration)}
                </div>
              ))}
            </div>
            <p className="text-sm text-muted-foreground mt-2">Total: {formatTime(totalDuration)}</p>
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

      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <DownloadOutput />
      <ProcessingOverlay />
    </div>
  );
}
