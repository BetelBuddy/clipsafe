import { useState } from 'react';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatTime, formatBytes } from '@/lib/ffmpeg';
import { buildLoopArgs, type LoopMode } from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { AlertTriangle } from 'lucide-react';

const presets = [2, 3, 5, 10];

export default function LoopTool() {
  const { file, fileDuration, fileSize, outputUrl, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileDuration: s.fileDuration,
      fileSize: s.fileSize,
      outputUrl: s.outputUrl,
      isProcessing: s.isProcessing,
    })),
  );
  const [loops, setLoops] = useState(3);
  const [mode, setMode] = useState<LoopMode>('copy');

  const safeLoops = Math.max(2, Math.min(50, Math.round(loops || 2)));
  const multiplier = mode === 'boomerang' ? safeLoops * 2 : safeLoops;
  const estDuration = fileDuration * multiplier;
  const estSize = fileSize * multiplier;
  const isHighLoopWarning = safeLoops > 15 || estDuration > 300;

  const handleLoop = async () => {
    if (!file) return;
    const { args, outputFileName } = buildLoopArgs({ loops: safeLoops, mode });
    await runFFmpegCommand(file, args, outputFileName, {
      label: mode === 'boomerang' ? `Creating ${safeLoops}× boomerang loop...` : `Looping video ${safeLoops}×...`,
    });
  };

  return (
    <ToolPageShell
      title="Loop Video"
      description="Repeat your video seamlessly or create a ping-pong boomerang loop"
      maxWidth="3xl"
      subtitleSize="base"
    >
      {file && !outputUrl && (
        <div className="space-y-5 rounded-lg bg-card border border-border p-6">
          <div>
            <label className="text-sm font-medium mb-3 block">Number of loops: {safeLoops}×</label>
            <div className="flex flex-wrap items-center gap-2">
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={presets.includes(safeLoops) ? String(safeLoops) : ''}
                onValueChange={(v) => {
                  if (v) setLoops(Number(v));
                }}
                aria-label="Number of loops"
                className="justify-start gap-2"
              >
                {presets.map((n) => (
                  <ToggleGroupItem
                    key={n}
                    value={String(n)}
                    className={cn(
                      'px-4 py-2 rounded-md text-sm border transition-colors',
                      safeLoops === n
                        ? 'border-primary bg-primary/10 text-primary font-medium'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {n}×
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <input
                type="number"
                aria-label="Custom loop count"
                min={2}
                max={50}
                value={loops}
                onChange={(e) => setLoops(Math.max(2, Math.min(50, Number(e.target.value) || 2)))}
                className="w-20 bg-muted border border-border rounded px-2 py-1 text-sm font-mono-tech"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium block">Loop Mode</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'copy', label: 'Fast Copy', desc: 'Instant, lossless stream loop' },
                  { id: 'reencode', label: 'Seamless Re-encode', desc: 'Clean PTS timestamps & audio sync' },
                  { id: 'boomerang', label: 'Boomerang', desc: 'Forward + reverse ping-pong (muted)' },
                ] as { id: LoopMode; label: string; desc: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={cn(
                    'text-left rounded-md border p-3 transition-colors',
                    mode === m.id
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="text-[11px] opacity-80">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-surface-elevated border border-border p-3 flex flex-wrap justify-between gap-2 text-xs font-mono">
            <span className="text-muted-foreground">
              Output duration: <strong className="text-foreground">~{formatTime(estDuration)}</strong>
            </span>
            {fileSize > 0 && (
              <span className="text-muted-foreground">
                Est. size: <strong className="text-foreground">~{formatBytes(estSize)}</strong>
              </span>
            )}
          </div>

          {isHighLoopWarning && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                High loop count ({safeLoops}×, ~{formatTime(estDuration)}). Very large outputs may take longer in browser memory.
              </span>
            </div>
          )}

          <Button onClick={handleLoop} disabled={isProcessing} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
            Loop Video ({safeLoops}×)
          </Button>
        </div>
      )}
    </ToolPageShell>
  );
}
