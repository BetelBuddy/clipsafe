import { useState, useMemo, useRef } from 'react';
import { X, Download, Loader2, Check, Youtube, Instagram, Twitter, RotateCw } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegSession, cancelActiveJob, fetchFile, triggerDownload, ensureCaptionFont } from '@/lib/ffmpeg';
import { classifyFFmpegError, isJobCancelledError, type ClassifiedFFmpegError } from '@/lib/ffmpegErrors';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { buildExportArgs } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { cn } from '@/lib/utils';

interface Props { onClose: () => void; }

interface PlatformConfig {
  id: string;
  label: string;
  icon: React.ReactNode;
  width: number;
  height: number;
  aspect: string;
  format: string;
  color: string;
}

const PLATFORMS: PlatformConfig[] = [
  { id: 'youtube', label: 'YouTube', icon: <Youtube className="w-4 h-4" />, width: 1920, height: 1080, aspect: '16:9', format: 'mp4', color: 'bg-red-500/20 text-red-400 border-red-500/30' },
  { id: 'tiktok', label: 'TikTok', icon: <span className="text-[10px] font-bold">TT</span>, width: 1080, height: 1920, aspect: '9:16', format: 'mp4', color: 'bg-pink-500/20 text-pink-400 border-pink-500/30' },
  { id: 'instagram', label: 'Instagram', icon: <Instagram className="w-4 h-4" />, width: 1080, height: 1080, aspect: '1:1', format: 'mp4', color: 'bg-purple-500/20 text-purple-400 border-purple-500/30' },
  { id: 'twitter', label: 'Twitter / X', icon: <Twitter className="w-4 h-4" />, width: 1280, height: 720, aspect: '16:9', format: 'mp4', color: 'bg-blue-500/20 text-blue-400 border-blue-500/30' },
  { id: 'reels', label: 'IG Reels', icon: <Instagram className="w-4 h-4" />, width: 1080, height: 1920, aspect: '9:16', format: 'mp4', color: 'bg-orange-500/20 text-orange-400 border-orange-500/30' },
];

type ExportStatus = 'pending' | 'exporting' | 'done' | 'error' | 'cancelled';

export function BatchExportModal({ onClose }: Props) {
  const { clips, mediaFiles } = useEditorStore(
    useShallow((s) => ({
      clips: s.clips,
      mediaFiles: s.mediaFiles,
    }))
  );
  const { segments: captions } = useCaptionsStore();
  const { processingProgress } = useVideoStore();

  const [selected, setSelected] = useState<Set<string>>(new Set(['youtube']));
  const [burnCaptions, setBurnCaptions] = useState(captions.length > 0);
  const [exporting, setExporting] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, ExportStatus>>({});
  const [platformErrors, setPlatformErrors] = useState<Record<string, ClassifiedFFmpegError>>({});
  const [currentPlatform, setCurrentPlatform] = useState('');
  const cancelledRef = useRef(false);

  const clipList = useMemo(() => Object.values(clips), [clips]);
  const firstClip = clipList[0];
  const media = firstClip ? mediaFiles.find((m) => m.id === firstClip.sourceFileId) : null;

  const handleCancel = () => {
    if (exporting) {
      cancelledRef.current = true;
      cancelActiveJob();
      setExporting(false);
      setCurrentPlatform('');
      setStatuses((prev) => {
        const next: Record<string, ExportStatus> = { ...prev };
        for (const key of Object.keys(next)) {
          if (next[key] === 'exporting' || next[key] === 'pending') {
            next[key] = 'cancelled';
          }
        }
        return next;
      });
      return;
    }
    onClose();
  };

  const handleClose = () => {
    if (exporting) {
      cancelledRef.current = true;
      cancelActiveJob();
      setExporting(false);
    }
    onClose();
  };

  const runBatchForPlatforms = async (platforms: PlatformConfig[]) => {
    if (!media || clipList.length === 0 || platforms.length === 0) return;
    cancelledRef.current = false;
    setExporting(true);

    setStatuses((prev) => {
      const next = { ...prev };
      platforms.forEach((p) => {
        next[p.id] = 'pending';
      });
      return next;
    });
    setPlatformErrors((prev) => {
      const next = { ...prev };
      platforms.forEach((p) => {
        delete next[p.id];
      });
      return next;
    });

    const sessionResult = await runFFmpegSession(
      { label: `Exporting ${platforms.length} format(s)...`, showOverlay: false },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile('input');
        await ffmpeg.writeFile('input', await fetchFile(media.file));

        const stagedVirtualFiles = new Set<string>();
        let fontStaged = false;

        for (const platform of platforms) {
          if (cancelledRef.current) {
            setStatuses((prev) => ({ ...prev, [platform.id]: 'cancelled' }));
            continue;
          }

          setCurrentPlatform(platform.id);
          setStatuses((prev) => ({ ...prev, [platform.id]: 'exporting' }));

          const resolution = `${platform.width}x${platform.height}`;
          const { args, outputFileName, virtualFiles } = buildExportArgs({
            clips: clipList,
            format: platform.format,
            quality: 'high',
            resolution,
            burnCaptions,
            captions,
            captionStyle: DEFAULT_CAPTION_STYLE,
            mediaDuration: media.duration,
          });

          trackFile(outputFileName);

          try {
            if (virtualFiles.length > 0) {
              if (!fontStaged) {
                await ensureCaptionFont(ffmpeg);
                fontStaged = true;
              }
              for (const vf of virtualFiles) {
                if (!stagedVirtualFiles.has(vf.name)) {
                  trackFile(vf.name);
                  await ffmpeg.writeFile(vf.name, vf.content);
                  stagedVirtualFiles.add(vf.name);
                }
              }
            }

            await exec(args);

            const data = await ffmpeg.readFile(outputFileName);
            const blob = new Blob([data as unknown as BlobPart], { type: `video/${platform.format}` });
            const url = URL.createObjectURL(blob);
            triggerDownload(url, `export-${platform.id}.${platform.format}`);
            setStatuses((prev) => ({ ...prev, [platform.id]: 'done' }));
          } catch (err) {
            if (cancelledRef.current || isJobCancelledError(err)) {
              cancelledRef.current = true;
              setStatuses((prev) => ({ ...prev, [platform.id]: 'cancelled' }));
            } else {
              const classified = classifyFFmpegError(err, useVideoStore.getState().processingLog, 'job');
              setStatuses((prev) => ({ ...prev, [platform.id]: 'error' }));
              setPlatformErrors((prev) => ({ ...prev, [platform.id]: classified }));
            }
          } finally {
            try {
              await ffmpeg.deleteFile(outputFileName);
            } catch {
              // ignore if output wasn't created
            }
          }
        }
      }
    );

    if (sessionResult.status === 'error') {
      const classified = sessionResult.error;
      setStatuses((prev) => {
        const next = { ...prev };
        for (const p of platforms) {
          if (next[p.id] === 'pending' || next[p.id] === 'exporting') {
            next[p.id] = 'error';
          }
        }
        return next;
      });
      setPlatformErrors((prev) => {
        const next = { ...prev };
        for (const p of platforms) {
          if (!next[p.id]) next[p.id] = classified;
        }
        return next;
      });
    } else if (sessionResult.status === 'cancelled') {
      cancelledRef.current = true;
      setStatuses((prev) => {
        const next = { ...prev };
        for (const p of platforms) {
          if (next[p.id] === 'pending' || next[p.id] === 'exporting') {
            next[p.id] = 'cancelled';
          }
        }
        return next;
      });
    }

    setExporting(false);
    setCurrentPlatform('');
  };

  const handleBatchExport = () => {
    const platforms = PLATFORMS.filter((p) => selected.has(p.id));
    void runBatchForPlatforms(platforms);
  };

  const failedPlatforms = PLATFORMS.filter((p) => statuses[p.id] === 'error');
  const firstErrorEntry = Object.entries(platformErrors)[0];
  const allDone =
    Object.values(statuses).length > 0 &&
    Object.values(statuses).every((s) => s === 'done' || s === 'error' || s === 'cancelled');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-card border border-border rounded-2xl shadow-elevated w-full max-w-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Multi-Platform Export</h2>
          <IconButton variant="ghost" className="h-7 w-7" onClick={handleClose} aria-label="Close multi-platform export">
            <X className="w-4 h-4" aria-hidden="true" />
          </IconButton>
        </div>

        <p className="text-xs text-muted-foreground">
          Export your video to multiple platforms at once. Each format will be auto-reframed.
        </p>

        {/* Platform selection */}
        <ToggleGroup
          type="multiple"
          variant="unstyled"
          size="none"
          value={Array.from(selected)}
          onValueChange={(vals) => {
            if (!exporting) setSelected(new Set(vals));
          }}
          disabled={exporting}
          aria-label="Export platforms"
          className="grid grid-cols-2 gap-2 items-stretch justify-start"
        >
          {PLATFORMS.map((p) => (
            <ToggleGroupItem
              key={p.id}
              value={p.id}
              className={cn(
                'flex items-center justify-start gap-2 p-3 rounded-lg border transition-all text-left',
                selected.has(p.id) ? p.color + ' border' : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/50',
                exporting && 'pointer-events-none',
              )}
            >
              {p.icon}
              <div className="flex-1">
                <div className="text-xs font-medium">{p.label}</div>
                <div className="text-[10px] opacity-60">{p.width}×{p.height} ({p.aspect})</div>
              </div>
              {statuses[p.id] === 'done' && <Check className="w-4 h-4 text-green-400" />}
              {statuses[p.id] === 'exporting' && <Loader2 className="w-4 h-4 animate-spin" />}
              {statuses[p.id] === 'error' && <X className="w-4 h-4 text-destructive" />}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {/* Burn captions */}
        <div className="flex items-center justify-between py-1">
          <span className="text-xs">Burn Captions</span>
          <Switch checked={burnCaptions} onCheckedChange={setBurnCaptions} disabled={exporting || captions.length === 0} />
        </div>

        {/* Progress */}
        {exporting && currentPlatform && (
          <div className="space-y-1">
            <div className="text-[10px] text-muted-foreground">
              Exporting {PLATFORMS.find((p) => p.id === currentPlatform)?.label}...
            </div>
            <Progress value={processingProgress} className="h-2" />
          </div>
        )}

        {/* Error recovery */}
        {!exporting && firstErrorEntry && (
          <ErrorRecoveryBanner
            error={firstErrorEntry[1]}
            titlePrefix={`${PLATFORMS.find((p) => p.id === firstErrorEntry[0])?.label || 'Export'} failed`}
          />
        )}

        <div className="flex gap-2 justify-end">
          <Button variant="outline" size="sm" onClick={handleCancel}>
            {exporting ? 'Cancel' : allDone ? 'Done' : 'Cancel'}
          </Button>
          {!exporting && failedPlatforms.length > 0 && (
            <Button
              size="sm"
              onClick={() => {
                void runBatchForPlatforms(failedPlatforms);
              }}
              className="gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Retry Failed ({failedPlatforms.length})
            </Button>
          )}
          {(!allDone || failedPlatforms.length === 0) && !(allDone && failedPlatforms.length === 0) && (
            <Button size="sm" onClick={handleBatchExport} disabled={exporting || selected.size === 0 || clipList.length === 0} className="gap-1">
              {exporting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
              Export {selected.size} Format{selected.size > 1 ? 's' : ''}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
