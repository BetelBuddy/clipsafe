import { useState, useCallback } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatBytes } from '@/lib/ffmpeg';
import { parseFFmpegMetadataLogs } from '@/lib/ffmpegHelpers';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { FileText, Copy, Check, Download, AlertCircle } from 'lucide-react';

interface VideoMeta {
  name: string;
  size: string;
  sizeBytes: number;
  type: string;
  lastModified: string;
  duration?: string;
  resolution?: string;
  videoCodec?: string;
  pixelFormat?: string;
  fps?: string;
  bitrate?: string;
  estimatedFrames?: number;
  audioCodec?: string;
  sampleRate?: string;
  channels?: string;
  hasAudio?: boolean;
}

export default function MetadataTool() {
  const { file, fileUrl, isProcessing } = useVideoStore();
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

    if (fileUrl && (file.type.startsWith('video/') || file.type.startsWith('audio/'))) {
      const el = document.createElement(file.type.startsWith('audio/') ? 'audio' : 'video');
      el.src = fileUrl;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        el.onloadedmetadata = () => {
          clearTimeout(timer);
          if (Number.isFinite(el.duration)) info.duration = `${el.duration.toFixed(2)}s`;
          if (file.type.startsWith('video/')) {
            const v = el as HTMLVideoElement;
            if (v.videoWidth && v.videoHeight) info.resolution = `${v.videoWidth}×${v.videoHeight}`;
          }
          resolve();
        };
        el.onerror = () => { clearTimeout(timer); resolve(); };
      });
    }

    try {
      const res = await runFFmpegCommand(file, ['-i', 'input', '-f', 'null', '-'], 'probe.json', {
        label: 'Probing media streams...',
        analyzeOnly: true,
      });
      const probe = parseFFmpegMetadataLogs(res.logs || []);
      if (probe.duration) info.duration = probe.duration;
      if (probe.resolution) info.resolution = probe.resolution;
      if (probe.videoCodec) info.videoCodec = probe.videoCodec;
      if (probe.pixelFormat) info.pixelFormat = probe.pixelFormat;
      if (probe.fps) info.fps = `${probe.fps} fps`;
      if (probe.bitrate) info.bitrate = probe.bitrate;
      if (probe.estimatedFrames) info.estimatedFrames = probe.estimatedFrames;
      info.hasAudio = probe.hasAudio;
      if (probe.audioCodec) info.audioCodec = probe.audioCodec;
      if (probe.sampleRate) info.sampleRate = probe.sampleRate;
      if (probe.channels) info.channels = probe.channels;
    } catch (err) {
      setErrorMsg(err instanceof Error ? `FFmpeg deep probe unavailable (${err.message}); showing browser metadata.` : 'Showing browser metadata.');
    }

    setMeta(info);
  }, [file, fileUrl]);

  const handleCopy = () => {
    if (!meta) return;
    navigator.clipboard.writeText(JSON.stringify(meta, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Metadata Viewer & Stream Inspector</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Inspect container, video codec, pixel format, frame rate, bitrate, and audio stream properties locally in your browser.
        </p>
      </div>

      {!file && <FileDropZone />}

      {file && (
        <div className="space-y-4">
          <Button onClick={analyzeMeta} disabled={isProcessing} className="w-full" size="lg">
            <FileText className="w-4 h-4 mr-2" /> Analyze Media Metadata
          </Button>

          {errorMsg && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300 flex items-center gap-2">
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
              <ScrollArea className="max-h-96">
                <div className="space-y-2 text-sm">
                  {Object.entries(meta).map(([key, value]) => (
                    <div key={key} className="flex justify-between py-1.5 border-b border-border/50">
                      <span className="text-muted-foreground capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                      <span className="font-mono text-foreground">{String(value)}</span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}
        </div>
      )}
      <ProcessingOverlay />
    </div>
  );
}
