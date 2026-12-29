import { useId, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Scissors } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useEditorStore, isMediaFileOffline } from '@/stores/editorStore';
import {
  analyzeSilenceFromWaveform,
  DEFAULT_SILENCE_OPTIONS,
} from '@/lib/silenceDetection';

export interface SilenceRemovalModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clipId: string;
}

export function SilenceRemovalModal({ open, onOpenChange, clipId }: SilenceRemovalModalProps) {
  const baseId = useId();
  const [thresholdDb, setThresholdDb] = useState<number>(DEFAULT_SILENCE_OPTIONS.thresholdDb);
  const [minSilenceSec, setMinSilenceSec] = useState<number>(DEFAULT_SILENCE_OPTIONS.minSilenceSec);
  const [paddingSec, setPaddingSec] = useState<number>(DEFAULT_SILENCE_OPTIONS.paddingSec);
  const [ripple, setRipple] = useState<boolean>(true);

  const { clip, track, media, applySilenceCuts } = useEditorStore(
    useShallow((s) => {
      const targetClip = s.clips[clipId];
      const targetTrack = targetClip ? s.tracks.find((t) => t.id === targetClip.trackId) : undefined;
      const targetMedia = targetClip ? s.mediaFiles.find((m) => m.id === targetClip.sourceFileId) : undefined;
      return {
        clip: targetClip,
        track: targetTrack,
        media: targetMedia,
        applySilenceCuts: s.applySilenceCuts,
      };
    }),
  );

  const isLocked = Boolean(track?.locked);
  const isOffline = isMediaFileOffline(media);
  const peaks = media?.waveform;

  const analysis = useMemo(() => {
    if (!clip || !media || !peaks || peaks.length === 0) {
      return {
        keepSegments: [],
        removedSeconds: 0,
        cutCount: 0,
        totalDuration: clip?.duration ?? 0,
        percentRemoved: 0,
      };
    }
    return analyzeSilenceFromWaveform(
      peaks,
      media.duration,
      clip.trimStart,
      clip.duration,
      { thresholdDb, minSilenceSec, paddingSec },
    );
  }, [clip, media, peaks, thresholdDb, minSilenceSec, paddingSec]);

  const canApply =
    Boolean(clip) &&
    !isLocked &&
    !isOffline &&
    analysis.cutCount > 0 &&
    analysis.keepSegments.length > 0;

  const statusText = useMemo(() => {
    if (!clip || isOffline || !peaks || peaks.length === 0) {
      return 'Waveform data is unavailable for this clip.';
    }
    if (analysis.keepSegments.length === 0) {
      return 'Entire clip is below the silence threshold — lower the threshold to preserve speech.';
    }
    if (analysis.cutCount === 0 || analysis.removedSeconds <= 0) {
      return 'No pauses detected at the current threshold and duration settings.';
    }
    const pauseWord = analysis.cutCount === 1 ? 'pause' : 'pauses';
    return `Removes ${analysis.cutCount} ${pauseWord} — saves ${analysis.removedSeconds.toFixed(1)}s (${analysis.percentRemoved}% shorter)`;
  }, [analysis, clip, isOffline, peaks]);

  const handleApply = () => {
    if (!canApply || !clip) return;
    const count = applySilenceCuts(clip.id, analysis.keepSegments, ripple);
    if (count > 0) {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Scissors className="w-4 h-4 text-primary" aria-hidden="true" />
            Auto-Cut Silences
          </DialogTitle>
          <DialogDescription className="text-xs">
            Detect and cut dead air from {clip ? `"${clip.label}"` : 'the selected clip'} in a single undoable step.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label id={`${baseId}-threshold`} className="text-xs font-medium">
                Silence Threshold (dB)
              </Label>
              <span className="font-mono text-muted-foreground">{thresholdDb} dB</span>
            </div>
            <Slider
              aria-labelledby={`${baseId}-threshold`}
              aria-valuetext={`${thresholdDb} decibels`}
              value={[thresholdDb]}
              onValueChange={([v]) => setThresholdDb(v)}
              min={-45}
              max={-15}
              step={1}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label id={`${baseId}-min-silence`} className="text-xs font-medium">
                Min Silence Duration (s)
              </Label>
              <span className="font-mono text-muted-foreground">{minSilenceSec.toFixed(2)}s</span>
            </div>
            <Slider
              aria-labelledby={`${baseId}-min-silence`}
              aria-valuetext={`${minSilenceSec.toFixed(2)} seconds`}
              value={[minSilenceSec]}
              onValueChange={([v]) => setMinSilenceSec(Number(v.toFixed(2)))}
              min={0.3}
              max={2.0}
              step={0.05}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label id={`${baseId}-padding`} className="text-xs font-medium">
                Speech Padding (s)
              </Label>
              <span className="font-mono text-muted-foreground">{paddingSec.toFixed(2)}s</span>
            </div>
            <Slider
              aria-labelledby={`${baseId}-padding`}
              aria-valuetext={`${paddingSec.toFixed(2)} seconds`}
              value={[paddingSec]}
              onValueChange={([v]) => setPaddingSec(Number(v.toFixed(2)))}
              min={0.05}
              max={0.4}
              step={0.01}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border bg-surface px-3 py-2">
            <div>
              <Label htmlFor={`${baseId}-ripple`} className="text-xs font-medium cursor-pointer">
                Ripple Close Gaps
              </Label>
              <p className="text-3xs text-muted-foreground">
                Tighten kept speech segments and shift downstream clips on this track.
              </p>
            </div>
            <Switch
              id={`${baseId}-ripple`}
              checked={ripple}
              onCheckedChange={setRipple}
              aria-label="Ripple close gaps when cutting silences"
            />
          </div>

          <div
            role="status"
            aria-live="polite"
            data-testid="silence-preview-summary"
            className="rounded-md border border-border/80 bg-muted/30 px-3 py-2 text-xs text-foreground"
          >
            {statusText}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canApply}
            data-testid="apply-silence-cuts-btn"
            onClick={handleApply}
          >
            Apply Cuts
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
