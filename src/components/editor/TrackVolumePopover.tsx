import { useEffect, useRef } from 'react';
import { Volume2, VolumeX, RotateCcw, X } from 'lucide-react';
import { useEditorStore } from '@/stores/editorStore';
import { Button, IconButton } from '@/components/ui/button';

export interface TrackVolumePopoverProps {
  trackId: string;
  trackLabel: string;
  volume: number;
  muted: boolean;
  onClose: () => void;
}

function formatVolumeDb(volume: number): string {
  if (volume <= 0.001) return '-∞ dB';
  const db = 20 * Math.log10(volume);
  const sign = db > 0.05 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

export function TrackVolumePopover({
  trackId,
  trackLabel,
  volume,
  muted,
  onClose,
}: TrackVolumePopoverProps) {
  const setTrackVolume = useEditorStore((s) => s.setTrackVolume);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const sliderRef = useRef<HTMLInputElement>(null);

  const safeVolume = Number.isFinite(volume) ? Math.max(0, Math.min(2, volume)) : 1;
  const pct = Math.round(safeVolume * 100);

  useEffect(() => {
    sliderRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label={`${trackLabel} volume mixer`}
        className="absolute left-1 top-full mt-1 z-50 w-52 rounded-md border border-border bg-popover p-2.5 shadow-xl space-y-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-2xs font-semibold truncate">{trackLabel} Gain</span>
          <div className="flex items-center gap-0.5">
            <IconButton
              type="button"
              variant="ghost"
              className="h-6 w-6"
              aria-label={`Reset ${trackLabel} volume to 100%`}
              title="Reset to 100%"
              disabled={pct === 100}
              onClick={() => setTrackVolume(trackId, 1)}
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              type="button"
              variant="ghost"
              className="h-6 w-6"
              aria-label="Close track volume mixer"
              onClick={onClose}
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </IconButton>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => toggleTrackMute(trackId)}
            aria-label={muted ? `Unmute track ${trackLabel}` : `Mute track ${trackLabel}`}
            aria-pressed={muted}
            className="min-h-6 min-w-6 inline-flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-destructive" aria-hidden="true" /> : <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />}
          </button>
          <input
            ref={sliderRef}
            type="range"
            min={0}
            max={200}
            step={5}
            value={pct}
            aria-label={`Track ${trackLabel} volume`}
            onChange={(e) => {
              const nextPct = Number(e.target.value);
              if (Number.isFinite(nextPct)) {
                setTrackVolume(trackId, nextPct / 100);
              }
            }}
            className="flex-1 h-1.5 accent-primary cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between text-3xs font-mono text-muted-foreground">
          <span>{pct}%</span>
          <span>{muted ? 'Muted' : formatVolumeDb(safeVolume)}</span>
        </div>

        <div className="flex items-center gap-1 pt-0.5">
          {[50, 100, 150, 200].map((preset) => (
            <Button
              key={preset}
              type="button"
              variant={pct === preset ? 'secondary' : 'ghost'}
              size="sm"
              className="h-6 flex-1 px-1 text-3xs font-mono"
              onClick={() => setTrackVolume(trackId, preset / 100)}
            >
              {preset}%
            </Button>
          ))}
        </div>
      </div>
    </>
  );
}
