import { useState, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import {
  CONVERT_FORMATS,
  CONVERT_QUALITY_PRESETS,
  buildConvertArgs,
  type ConvertQualityId,
  type WebmCodecId,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export interface ConvertToolProps {
  defaultFormat?: string;
  embedded?: boolean;
}

export default function ConvertTool({ defaultFormat = 'mp4', embedded = false }: ConvertToolProps = {}) {
  const { file, fileUrl, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      isProcessing: s.isProcessing,
    })),
  );
  const [format, setFormat] = useState(defaultFormat);
  const [quality, setQuality] = useState<ConvertQualityId>('balanced');
  const [webmCodec, setWebmCodec] = useState<WebmCodecId>('vp9');

  const activeSpec = useMemo(
    () => CONVERT_FORMATS.find((f) => f.id === format) ?? CONVERT_FORMATS[0],
    [format]
  );

  const videoFormats = useMemo(() => CONVERT_FORMATS.filter((f) => f.kind !== 'audio'), []);
  const audioFormats = useMemo(() => CONVERT_FORMATS.filter((f) => f.kind === 'audio'), []);

  const handleConvert = async () => {
    if (!file) return;
    const { args, outputFileName, spec } = buildConvertArgs({
      formatId: format,
      quality,
      webmCodec,
    });
    await runFFmpegCommand(file, args, outputFileName, {
      label: `Converting to ${spec.label}...`,
    });
  };

  return (
    <ToolPageShell
      title="Convert Video"
      description="Convert between MP4, WebM, MOV, MKV, GIF, and audio formats with web-ready codecs"
      hideHeader={embedded}
    >
      {file && fileUrl && (
        <>
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Video &amp; Animation Formats
              </p>
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={videoFormats.some((f) => f.id === format) ? format : ''}
                onValueChange={(v) => {
                  if (v) setFormat(v);
                }}
                aria-label="Video and animation formats"
                className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 items-stretch justify-start"
              >
                {videoFormats.map((f) => (
                  <ToggleGroupItem
                    key={f.id}
                    value={f.id}
                    className={`flex flex-col items-start justify-start text-left rounded-lg border p-3.5 transition-all ${
                      format === f.id
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                        : 'border-border bg-card hover:border-muted-foreground'
                    }`}
                  >
                    <p className="font-bold text-base">{f.label}</p>
                    <p className="text-xs text-muted-foreground mt-1">{f.desc}</p>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Audio-Only Formats
              </p>
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={audioFormats.some((f) => f.id === format) ? format : ''}
                onValueChange={(v) => {
                  if (v) setFormat(v);
                }}
                aria-label="Audio-only formats"
                className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch justify-start"
              >
                {audioFormats.map((f) => (
                  <ToggleGroupItem
                    key={f.id}
                    value={f.id}
                    className={`flex flex-col items-start justify-start text-left rounded-lg border p-3.5 transition-all ${
                      format === f.id
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                        : 'border-border bg-card hover:border-muted-foreground'
                    }`}
                  >
                    <p className="font-bold text-base">{f.label}</p>
                    <p className="text-xs text-muted-foreground mt-1">{f.desc}</p>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            {/* Quality & Codec Controls */}
            <div className="rounded-lg bg-card border border-border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Quality Preset</p>
                  <div className="flex gap-2">
                    {(Object.keys(CONVERT_QUALITY_PRESETS) as ConvertQualityId[]).map((qId) => (
                      <button
                        key={qId}
                        type="button"
                        onClick={() => setQuality(qId)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                          quality === qId
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-surface-elevated text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {CONVERT_QUALITY_PRESETS[qId].label}
                      </button>
                    ))}
                  </div>
                </div>

                {format === 'webm' && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">WebM Video Codec</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setWebmCodec('vp9')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                          webmCodec === 'vp9'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-surface-elevated text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        VP9 + Opus (Best Quality)
                      </button>
                      <button
                        type="button"
                        onClick={() => setWebmCodec('vp8')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                          webmCodec === 'vp8'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-surface-elevated text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        VP8 + Opus (Faster)
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="text-xs text-muted-foreground font-mono pt-2 border-t border-border/60 flex flex-wrap gap-x-4 gap-y-1">
                <span>Container: .{activeSpec.ext}</span>
                <span>
                  Video: {format === 'webm' ? (webmCodec === 'vp9' ? 'VP9' : 'VP8') : activeSpec.videoCodecLabel}
                </span>
                <span>Audio: {activeSpec.audioCodecLabel}</span>
                {(format === 'mp4' || format === 'mov') && <span>Web playback: yuv420p + faststart</span>}
              </div>
            </div>

            {format === 'gif' && (
              <div className="rounded-xl bg-surface border border-border p-3 text-sm text-muted-foreground">
                Uses 2-pass palette generation for crisp colors. For advanced FPS/dithering controls, use the GIF Maker tool.
              </div>
            )}
          </div>

          <Button
            onClick={handleConvert}
            disabled={isProcessing}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Convert to {activeSpec.label}
          </Button>
        </>
      )}
    </ToolPageShell>
  );
}
