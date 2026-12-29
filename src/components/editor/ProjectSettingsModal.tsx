import { useId } from 'react';
import { Settings } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useEditorStore, type AspectRatio } from '@/stores/editorStore';
import { formatTime } from '@/lib/ffmpeg';
import { cn } from '@/lib/utils';

export interface ProjectSettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const FPS_OPTIONS: readonly number[] = [24, 25, 30, 60];

const ASPECT_RATIO_OPTIONS: readonly {
  ratio: AspectRatio;
  label: string;
  dimensions: string;
}[] = [
  { ratio: '16:9', label: '16:9 Landscape', dimensions: '1920×1080' },
  { ratio: '9:16', label: '9:16 Vertical', dimensions: '1080×1920' },
  { ratio: '1:1', label: '1:1 Square', dimensions: '1080×1080' },
  { ratio: '4:5', label: '4:5 Portrait', dimensions: '1080×1350' },
];

export function ProjectSettingsModal({ open, onOpenChange }: ProjectSettingsModalProps) {
  const baseId = useId();
  const {
    projectName,
    setProjectName,
    fps,
    setFps,
    aspectRatio,
    setAspectRatio,
    mediaFiles,
    tracks,
    clips,
    chapters,
    duration,
  } = useEditorStore(
    useShallow((s) => ({
      projectName: s.projectName,
      setProjectName: s.setProjectName,
      fps: s.fps,
      setFps: s.setFps,
      aspectRatio: s.aspectRatio,
      setAspectRatio: s.setAspectRatio,
      mediaFiles: s.mediaFiles,
      tracks: s.tracks,
      clips: s.clips,
      chapters: s.chapters,
      duration: s.duration,
    })),
  );

  const clipCount = Object.keys(clips).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Settings className="w-4 h-4 text-primary" aria-hidden="true" />
            Project Settings
          </DialogTitle>
          <DialogDescription className="text-xs">
            Configure project name, timeline frame rate, and canvas aspect ratio. Changes save locally to your browser workspace.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Project Name */}
          <div className="space-y-1.5">
            <Label htmlFor={`${baseId}-project-name`} className="text-xs font-medium">
              Project Name
            </Label>
            <Input
              id={`${baseId}-project-name`}
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Untitled Project"
              className="h-8 text-xs"
            />
          </div>

          {/* Frame Rate (FPS) */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium block">Frame Rate (FPS)</span>
            <div
              role="group"
              aria-label="Project frame rate"
              className="grid grid-cols-4 gap-1.5"
            >
              {FPS_OPTIONS.map((rate) => {
                const active = fps === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFps(rate)}
                    className={cn(
                      'min-h-8 min-w-8 px-2 py-1.5 rounded-md border text-xs font-mono transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary/10 text-foreground font-semibold'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:border-muted-foreground',
                    )}
                  >
                    {rate} fps
                  </button>
                );
              })}
            </div>
          </div>

          {/* Canvas Aspect Ratio */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium block">Canvas Aspect Ratio</span>
            <div
              role="group"
              aria-label="Canvas aspect ratio"
              className="grid grid-cols-2 gap-1.5"
            >
              {ASPECT_RATIO_OPTIONS.map((opt) => {
                const active = aspectRatio === opt.ratio;
                return (
                  <button
                    key={opt.ratio}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAspectRatio(opt.ratio)}
                    className={cn(
                      'min-h-10 min-w-10 px-2.5 py-1.5 rounded-md border text-left transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:border-muted-foreground',
                    )}
                  >
                    <div className="text-xs font-medium">{opt.label}</div>
                    <div className="text-3xs font-mono opacity-80">{opt.dimensions}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Read-Only Project Summary */}
          <div
            data-testid="project-settings-summary"
            className="rounded-lg border border-border bg-muted/20 p-3 space-y-2"
          >
            <div className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Project Summary
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Media Files</dt>
                <dd className="font-mono font-medium" data-testid="summary-media-count">
                  {mediaFiles.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Tracks</dt>
                <dd className="font-mono font-medium" data-testid="summary-tracks-count">
                  {tracks.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Clips</dt>
                <dd className="font-mono font-medium" data-testid="summary-clips-count">
                  {clipCount}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Chapters</dt>
                <dd className="font-mono font-medium" data-testid="summary-chapters-count">
                  {chapters.length}
                </dd>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-border/60">
                <dt className="text-muted-foreground">Total Duration</dt>
                <dd className="font-mono font-medium" data-testid="summary-total-duration">
                  {formatTime(duration)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
