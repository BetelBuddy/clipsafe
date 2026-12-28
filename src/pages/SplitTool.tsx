import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { buildMediaFile } from '@/lib/mediaImport';
import { runFFmpegBatch, formatTime, formatBytes, triggerDownload } from '@/lib/ffmpeg';
import { createZipBlob } from '@/lib/ffmpegHelpers';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { Download, Film, Archive, AlertCircle } from 'lucide-react';

export default function SplitTool() {
  const { file, fileDuration, isProcessing } = useVideoStore();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'equal' | 'duration'>('equal');
  const [parts, setParts] = useState(2);
  const [segmentDuration, setSegmentDuration] = useState(30);
  const [segments, setSegments] = useState<{ url: string; name: string; size: number }[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSplit = async () => {
    if (!file) return;
    if (!fileDuration || fileDuration <= 0) {
      setErrorMsg('Could not read video duration. Please reload the video file.');
      return;
    }
    if (mode === 'duration' && segmentDuration <= 0) {
      setErrorMsg('Segment duration must be greater than 0 seconds.');
      return;
    }
    setErrorMsg(null);
    const segDur = mode === 'equal' ? fileDuration / parts : segmentDuration;
    const numSegs = mode === 'equal' ? parts : Math.ceil(fileDuration / segmentDuration);
    const commands: { args: string[]; outputFileName: string }[] = [];

    for (let i = 0; i < numSegs; i++) {
      const start = i * segDur;
      const dur = Math.min(segDur, fileDuration - start);
      if (dur <= 0.05) break;

      const outName = `segment_${i + 1}.mp4`;
      commands.push({
        args: ['-ss', String(start), '-i', 'input', '-t', String(dur), '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-y', outName],
        outputFileName: outName,
      });
    }

    try {
      const results = await runFFmpegBatch(file, commands, `Splitting into ${commands.length} segments...`);
      setSegments(results);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to split video.');
    }
  };

  const handleDownloadAllZip = async () => {
    const entries: { name: string; data: Uint8Array }[] = [];
    for (const seg of segments) {
      const resp = await fetch(seg.url);
      const buf = new Uint8Array(await resp.arrayBuffer());
      entries.push({ name: seg.name, data: buf });
    }
    const zipBlob = createZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);
    triggerDownload(url, 'split_segments.zip');
  };

  const handleOpenInEditor = async (seg: { url: string; name: string }) => {
    const resp = await fetch(seg.url);
    const blob = await resp.blob();
    const f = new File([blob], seg.name, { type: 'video/mp4' });
    const media = await buildMediaFile(f);
    useEditorStore.getState().importAndAddToTimeline(media);
    navigate('/editor');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 relative">
      <ProcessingOverlay />
      <div>
        <h1 className="text-2xl font-bold">Video Splitter</h1>
        <p className="text-muted-foreground mt-1">Split a video into equal parts or fixed-duration segments and export individually or as a ZIP.</p>
      </div>

      <FileDropZone />

      {errorMsg && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {file && segments.length === 0 && (
        <div className="space-y-4 rounded-lg bg-card border border-border p-6">
          <Tabs value={mode} onValueChange={(v) => setMode(v as 'equal' | 'duration')} className="space-y-4">
            <TabsList className="bg-surface-elevated border border-border">
              <TabsTrigger value="equal">Equal Parts</TabsTrigger>
              <TabsTrigger value="duration">By Duration</TabsTrigger>
            </TabsList>

            <TabsContent value="equal" className="mt-0">
              <label className="text-sm font-medium mb-2 block">Number of parts: {parts}</label>
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={String(parts)}
                onValueChange={(v) => {
                  if (v) setParts(Number(v));
                }}
                aria-label="Number of parts"
                className="justify-start gap-2"
              >
                {[2, 3, 4, 5, 10].map((n) => (
                  <ToggleGroupItem
                    key={n}
                    value={String(n)}
                    className={cn(
                      'px-3 py-1.5 rounded-md text-sm border',
                      parts === n ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                    )}
                  >
                    {n}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-sm text-muted-foreground mt-2">
                Each segment: ~{formatTime(fileDuration / parts)}
              </p>
            </TabsContent>

            <TabsContent value="duration" className="mt-0">
              <label className="text-sm font-medium mb-2 block">Segment duration (seconds)</label>
              <input type="number" min={1} max={Math.max(1, fileDuration)} value={segmentDuration}
                onChange={e => setSegmentDuration(Number(e.target.value))}
                className="w-28 bg-muted border border-border rounded px-2 py-1 text-sm font-mono-tech" />
              <p className="text-sm text-muted-foreground mt-2">
                Will create ~{Math.ceil(fileDuration / Math.max(1, segmentDuration))} segments
              </p>
            </TabsContent>
          </Tabs>

          <Button onClick={handleSplit} disabled={isProcessing} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
            Split Video
          </Button>
        </div>
      )}

      {segments.length > 0 && (
        <div className="rounded-lg bg-card border border-border p-6 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="font-medium text-green-400">✓ Split into {segments.length} segments</p>
            <Button size="sm" onClick={handleDownloadAllZip}>
              <Archive className="w-3.5 h-3.5 mr-1.5" /> Download All (ZIP)
            </Button>
          </div>
          {segments.map((seg, i) => (
            <div key={i} className="flex items-center justify-between py-2 border-b border-border last:border-0 gap-2">
              <span className="text-sm font-mono-tech">Segment {i + 1} ({formatBytes(seg.size)})</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => handleOpenInEditor(seg)}>
                  <Film className="w-3 h-3 mr-1" /> Editor
                </Button>
                <Button size="sm" variant="outline" onClick={() => triggerDownload(seg.url, seg.name)}>
                  <Download className="w-3 h-3 mr-1" /> Download
                </Button>
              </div>
            </div>
          ))}
          <Button variant="outline" onClick={() => setSegments([])} className="w-full mt-2">
            Split Another
          </Button>
        </div>
      )}
    </div>
  );
}
