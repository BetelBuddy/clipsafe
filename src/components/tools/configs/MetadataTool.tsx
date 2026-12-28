import { useState, useCallback, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatBytes } from '@/lib/ffmpeg';
import { computeAspectRatio, parseDetailedMediaProbe } from '@/lib/standaloneToolBuilders';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { FileText, Copy, Check, Download, AlertCircle } from 'lucide-react';

interface VideoMeta {
  name: string;
  size: string;
  sizeBytes: number;
  type: string;
  containerFormat?: string;
  lastModified: string;
  duration?: string;
  resolution?: string;
  aspectRatio?: string;
  videoCodec?: string;
  pixelFormat?: string;
  fps?: string;
  bitrate?: string;
  videoBitrate?: string;
  estimatedFrames?: number;
  streamCount?: number;
  hasAudio?: boolean;
  audioCodec?: string;
  sampleRate?: string;
  channels?: string;
  audioBitrate?: string;
}

export default function MetadataTool() {
  const { file, fileUrl, fileDuration, fileWidth, fileHeight, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      isProcessing: s.isProcessing,
    })),
  );
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [rawLogs, setRawLogs] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMeta(null);
    setRawLogs([]);
    setErrorMsg(null);
  }, [file]);

  const analyzeMeta = useCallback(async () => {
    if (!file) return;
    setErrorMsg(null);
    const info: VideoMeta = {
      name: file.name,
      size: formatBytes(file.size),
      sizeBytes: file.size,
      type: file.type || 'unknown',
      lastModified: new Date(file.lastModified).toLocaleString(),
    };

    if (fileDuration > 0) {
      info.duration = `${fileDuration.toFixed(2)}s`;
    }
    if (fileWidth > 0 && fileHeight > 0) {
      info.resolution = `${fileWidth}×${fileHeight}`;
      info.aspectRatio = computeAspectRatio(fileWidth, fileHeight);
    }

    const needsDomProbe =
      fileUrl &&
      (file.type.startsWith('video/') || file.type.startsWith('audio/')) &&
      (!info.duration || (file.type.startsWith('video/') && !info.resolution));

    if (needsDomProbe) {
      const el = document.createElement(file.type.startsWith('audio/') ? 'audio' : 'video');
      el.src = fileUrl;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        el.onloadedmetadata = () => {
          clearTimeout(timer);
          if (Number.isFinite(el.duration)) info.duration = `${el.duration.toFixed(2)}s`;
          if (file.type.startsWith('video/')) {
            const v = el as HTMLVideoElement;
            if (v.videoWidth && v.videoHeight) {
              info.resolution = `${v.videoWidth}×${v.videoHeight}`;
              info.aspectRatio = computeAspectRatio(v.videoWidth, v.videoHeight);
            }
          }
          resolve();
        };
        el.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }

    try {
      const res = await runFFmpegCommand(file, ['-i', 'input', '-f', 'null', '-'], 'probe.json', {
        label: 'Probing media streams...',
        analyzeOnly: true,
      });
      const logs = res.logs || [];
      setRawLogs(logs);
      const probe = parseDetailedMediaProbe(logs);
      if (probe.containerFormat) info.containerFormat = probe.containerFormat;
      if (probe.duration) info.duration = probe.duration;
      if (probe.resolution) info.resolution = probe.resolution;
      if (probe.aspectRatio) info.aspectRatio = probe.aspectRatio;
      if (probe.videoCodec) info.videoCodec = probe.videoCodec;
      if (probe.pixelFormat) info.pixelFormat = probe.pixelFormat;
      if (probe.fps) info.fps = `${probe.fps} fps`;
      if (probe.bitrate) info.bitrate = probe.bitrate;
      if (probe.videoBitrate) info.videoBitrate = probe.videoBitrate;
      if (probe.estimatedFrames) info.estimatedFrames = probe.estimatedFrames;
      if (probe.streamCount) info.streamCount = probe.streamCount;
      info.hasAudio = probe.hasAudio;
      if (probe.audioCodec) info.audioCodec = probe.audioCodec;
      if (probe.sampleRate) info.sampleRate = probe.sampleRate;
      if (probe.channels) info.channels = probe.channels;
      if (probe.audioBitrate) info.audioBitrate = probe.audioBitrate;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `FFmpeg deep probe unavailable (${err.message}); showing browser metadata.`
          : 'Showing browser metadata.'
      );
    }

    setMeta(info);
  }, [file, fileUrl, fileDuration, fileWidth, fileHeight]);

  const handleCopy = async () => {
    if (!meta) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(meta, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Clipboard access was denied by the browser.');
    }
  };

  const handleDownloadJson = () => {
    if (!meta) return;
    const blob = new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meta.name.replace(/\.[^.]+$/, '')}_metadata.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <ToolPageShell
      title="Metadata Viewer & Stream Inspector"
      description="Inspect container, video codec, aspect ratio, pixel format, frame rate, bitrate, and audio stream properties locally in your browser."
      dropZone="when-empty"
      showLoadedFileBar
      showDownloadOutput={false}
    >
      {file && (
        <div className="space-y-4">
          <Button onClick={analyzeMeta} disabled={isProcessing} className="w-full" size="lg">
            <FileText className="w-4 h-4 mr-2" /> Analyze Media Metadata
          </Button>

          {errorMsg && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {meta && (
            <div className="bg-card border border-border rounded-lg p-5 space-y-4">
              <div className="flex justify-between items-center flex-wrap gap-2">
                <h3 className="font-semibold text-sm">Technical Media Report</h3>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopy}>
                    {copied ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                    {copied ? 'Copied' : 'Copy JSON'}
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleDownloadJson}>
                    <Download className="w-3.5 h-3.5 mr-1" />
                    Export JSON
                  </Button>
                </div>
              </div>

              {/* Quick Summary Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-md bg-surface-elevated border border-border p-2.5">
                  <span className="text-muted-foreground block">Video Codec</span>
                  <span className="font-mono font-semibold">{meta.videoCodec || '—'}</span>
                </div>
                <div className="rounded-md bg-surface-elevated border border-border p-2.5">
                  <span className="text-muted-foreground block">Resolution / Aspect</span>
                  <span className="font-mono font-semibold">
                    {meta.resolution || '—'}{meta.aspectRatio ? ` (${meta.aspectRatio})` : ''}
                  </span>
                </div>
                <div className="rounded-md bg-surface-elevated border border-border p-2.5">
                  <span className="text-muted-foreground block">Bitrate / FPS</span>
                  <span className="font-mono font-semibold">
                    {meta.bitrate || '—'}{meta.fps ? ` · ${meta.fps}` : ''}
                  </span>
                </div>
                <div className="rounded-md bg-surface-elevated border border-border p-2.5">
                  <span className="text-muted-foreground block">Audio Stream</span>
                  <span className="font-mono font-semibold">
                    {meta.hasAudio ? `${meta.audioCodec || 'Yes'} (${meta.channels || '—'})` : 'None / Silent'}
                  </span>
                </div>
              </div>

              <ScrollArea className="max-h-96">
                <div className="space-y-2 text-sm">
                  {Object.entries(meta)
                    .filter(([, value]) => value !== undefined)
                    .map(([key, value]) => (
                      <div key={key} className="flex justify-between py-1.5 border-b border-border/50 gap-4">
                        <span className="text-muted-foreground capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                        <span className="font-mono text-foreground text-right">{String(value)}</span>
                      </div>
                    ))}
                </div>
              </ScrollArea>

              {rawLogs.length > 0 && (
                <details className="rounded-md bg-surface-elevated border border-border p-3 text-xs">
                  <summary className="cursor-pointer font-medium text-muted-foreground">
                    Raw FFmpeg Probe Logs ({rawLogs.length} lines)
                  </summary>
                  <pre className="mt-2 max-h-48 overflow-auto font-mono text-[11px] text-muted-foreground whitespace-pre-wrap">
                    {rawLogs.join('\n')}
                  </pre>
                </details>
              )}
            </div>
          )}
        </div>
      )}
    </ToolPageShell>
  );
}
