import { useState } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand, formatBytes } from '@/lib/ffmpeg';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const presets = [
  { id: 'max', label: '🏆 Maximum Quality', desc: '~40% smaller, barely noticeable loss', crf: '22', scale: '', abr: '192k' },
  { id: 'balanced', label: '⚖️ Balanced', desc: '~60% smaller, good quality', crf: '28', scale: '', abr: '128k' },
  { id: 'social', label: '📱 Social Media', desc: '~75% smaller, perfect for sharing', crf: '32', scale: 'scale=-2:720,', abr: '96k' },
  { id: 'tiny', label: '💾 Max Compression', desc: '~85% smaller, some quality loss', crf: '38', scale: 'scale=-2:480,', abr: '64k' },
];

export interface CompressToolProps {
  defaultPreset?: string;
  embedded?: boolean;
}

export default function CompressTool({ defaultPreset = 'balanced', embedded = false }: CompressToolProps = {}) {
  const { file, fileUrl, fileSize, isProcessing } = useVideoStore();
  const [preset, setPreset] = useState(defaultPreset);

  const handleCompress = async () => {
    if (!file) return;
    const p = presets.find((x) => x.id === preset)!;
    const vf = p.scale ? ['-vf', p.scale.replace(/,$/, '')] : [];
    const args = ['-i', 'input', '-c:v', 'libx264', '-crf', p.crf, '-preset', 'medium', ...vf, '-c:a', 'aac', '-b:a', p.abr, 'output.mp4'];
    useVideoStore.getState().setProcessing(true, 'Compressing video...');
    await runFFmpegCommand(file, args, 'output.mp4');
  };

  return (
    <ToolPageShell
      title="Compress Video"
      description="Shrink file size without losing quality"
      hideHeader={embedded}
    >
      {file && fileUrl && (
        <>
          <div className="rounded-lg bg-card border border-border p-4">
            <p className="text-sm text-muted-foreground">Original size: <span className="font-mono text-foreground">{formatBytes(fileSize)}</span></p>
          </div>

          <ToggleGroup
            type="single"
            variant="unstyled"
            size="none"
            value={preset}
            onValueChange={(v) => {
              if (v) setPreset(v);
            }}
            aria-label="Compression preset"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch justify-start"
          >
            {presets.map((p) => (
              <ToggleGroupItem
                key={p.id}
                value={p.id}
                className={`flex flex-col items-start justify-start text-left rounded-lg border p-4 transition-all ${
                  preset === p.id
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                    : 'border-border bg-card hover:border-muted-foreground'
                }`}
              >
                <p className="font-medium">{p.label}</p>
                <p className="text-sm text-muted-foreground mt-1">{p.desc}</p>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Button
            onClick={handleCompress}
            disabled={isProcessing}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Compress Video
          </Button>
        </>
      )}
    </ToolPageShell>
  );
}
