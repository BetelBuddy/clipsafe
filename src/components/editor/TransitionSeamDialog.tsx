import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { TRANSITION_PRESETS } from '@/lib/transitions';

export interface TransitionSeamDialogProps {
  leftClipId: string;
  rightClipId: string;
  transitionType?: string;
  duration: number;
  maxDuration: number;
  onSetTransition: (
    clipId: string,
    edge: 'in' | 'out',
    type: string | undefined,
    duration?: number,
  ) => void;
}

export function TransitionSeamDialog({
  leftClipId,
  rightClipId,
  transitionType,
  duration,
  maxDuration,
  onSetTransition,
}: TransitionSeamDialogProps) {
  return (
    <div
      role="dialog"
      aria-label="Clip transition settings"
      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 w-60 p-3 space-y-2.5 rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">Clip Transition</span>
        {transitionType && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-3xs text-destructive hover:text-destructive"
            onClick={() => {
              onSetTransition(rightClipId, 'in', undefined);
              onSetTransition(leftClipId, 'out', undefined);
            }}
          >
            Remove
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1">
        {TRANSITION_PRESETS.slice(0, 8).map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSetTransition(rightClipId, 'in', preset.id, duration)}
            className={cn(
              'px-2 py-1 rounded text-3xs text-left border transition-colors truncate',
              transitionType === preset.id
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border hover:bg-accent text-foreground',
            )}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {transitionType && (
        <div className="space-y-1 pt-1 border-t border-border">
          <div className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>Duration</span>
            <span className="font-mono">
              {duration.toFixed(2)}s (max {maxDuration.toFixed(2)}s)
            </span>
          </div>
          <Slider
            aria-label="Transition duration"
            value={[duration]}
            min={Math.min(0.1, maxDuration)}
            max={maxDuration}
            step={0.05}
            onValueChange={([v]) => onSetTransition(rightClipId, 'in', transitionType, v)}
          />
        </div>
      )}
    </div>
  );
}
