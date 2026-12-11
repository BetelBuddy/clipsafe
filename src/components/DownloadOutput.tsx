import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { buildMediaFile } from '@/lib/mediaImport';
import { formatBytes, formatTime, getMimeType, triggerDownload } from '@/lib/ffmpeg';
import { Download, RotateCcw, CheckCircle2, Film, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function DownloadOutput() {
  const {
    outputUrl,
    outputSize,
    outputFileName,
    outputDuration,
    outputFramePreviews,
    outputFrameCount,
    fileSize,
    fileDuration,
    resetOutput,
  } = useVideoStore();
  const navigate = useNavigate();
  const [openingEditor, setOpeningEditor] = useState(false);

  if (!outputUrl) return null;

  const mime = getMimeType(outputFileName);
  const isVideo = mime.startsWith('video/');
  const isAudio = mime.startsWith('audio/');
  const isImage = mime.startsWith('image/');
  const isZip = mime === 'application/zip';
  const canOpenInEditor = isVideo || isAudio || isImage;

  const sizeDeltaPct = fileSize > 0 ? Math.round(((outputSize - fileSize) / fileSize) * 100) : 0;

  const handleOpenInEditor = async () => {
    if (!outputUrl || !canOpenInEditor) return;
    setOpeningEditor(true);
    try {
      const resp = await fetch(outputUrl);
      const blob = await resp.blob();
      const file = new File([blob], outputFileName || 'output.mp4', { type: mime });
      const mediaFile = await buildMediaFile(file);
      useEditorStore.getState().importAndAddToTimeline(mediaFile);
      navigate('/editor');
    } finally {
      setOpeningEditor(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-subtle space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span className="font-semibold text-base">
            {isZip && outputFrameCount > 0
              ? `Done — extracted ${outputFrameCount} frames into ZIP`
              : 'Done — your file is ready'}
          </span>
        </div>
        <span className="text-xs font-mono text-muted-foreground">{outputFileName}</span>
      </div>

      {/* Inline Output Preview */}
      {isVideo && (
        <div className="rounded-xl overflow-hidden border border-border bg-background">
          <video src={outputUrl} controls className="w-full max-h-72 object-contain" />
        </div>
      )}
      {isAudio && (
        <div className="rounded-xl border border-border bg-background p-3">
          <audio src={outputUrl} controls className="w-full" />
        </div>
      )}
      {isImage && (
        <div className="rounded-xl overflow-hidden border border-border bg-background flex justify-center p-2">
          <img src={outputUrl} alt={outputFileName} className="max-h-72 object-contain rounded" />
        </div>
      )}
      {isZip && outputFramePreviews.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Preview ({outputFramePreviews.length} of {outputFrameCount} frames)
          </p>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {outputFramePreviews.map((src, idx) => (
              <div key={idx} className="rounded-lg overflow-hidden border border-border bg-background aspect-video">
                <img src={src} alt={`Frame ${idx + 1}`} className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Before / After Comparison */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm bg-surface-elevated rounded-xl p-3 border border-border/60">
        <div>
          <span className="text-xs text-muted-foreground block">Original Size</span>
          <span className="font-mono font-medium">{formatBytes(fileSize)}</span>
        </div>
        <div>
          <span className="text-xs text-muted-foreground block">Output Size</span>
          <span className="font-mono font-medium">{formatBytes(outputSize)}</span>
          {fileSize > 0 && (
            <span className={`ml-1.5 text-xs font-medium ${sizeDeltaPct <= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              ({sizeDeltaPct <= 0 ? `${Math.abs(sizeDeltaPct)}% smaller` : `+${sizeDeltaPct}%`})
            </span>
          )}
        </div>
        {fileDuration > 0 && (
          <div>
            <span className="text-xs text-muted-foreground block">Original Duration</span>
            <span className="font-mono font-medium">{formatTime(fileDuration)}</span>
          </div>
        )}
        {outputDuration !== null && outputDuration > 0 && (
          <div>
            <span className="text-xs text-muted-foreground block">Output Duration</span>
            <span className="font-mono font-medium">{formatTime(outputDuration)}</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => triggerDownload(outputUrl, outputFileName)}
          size="lg"
          className="flex-1 min-w-[160px]"
        >
          <Download className="w-4 h-4" />
          Download {outputFileName}
        </Button>

        {canOpenInEditor && (
          <Button
            variant="secondary"
            size="lg"
            onClick={handleOpenInEditor}
            disabled={openingEditor}
            className="min-w-[160px]"
          >
            {openingEditor ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Film className="w-4 h-4" />
            )}
            Open Result in Editor
          </Button>
        )}

        <Button variant="outline" size="lg" onClick={resetOutput}>
          <RotateCcw className="w-4 h-4" />
          Process Again
        </Button>
      </div>
    </div>
  );
}
