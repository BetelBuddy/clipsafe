import { useState, useRef, useCallback } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand, runFFmpegSession, formatBytes, formatTime, fetchFile } from '@/lib/ffmpeg';
import {
  buildRotateArgs,
  buildSpeedArgs,
  buildWatermarkArgs,
  buildStripMetadataArgs,
  computeAspectRatio,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { RotateCw, Gauge, Camera, FileText, Upload, AlertCircle } from 'lucide-react';

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 3, 4];

const WATERMARK_POSITIONS: { id: string; label: string }[] = [
  { id: 'tl', label: 'Top left' },
  { id: 'tc', label: 'Top center' },
  { id: 'tr', label: 'Top right' },
  { id: 'ml', label: 'Middle left' },
  { id: 'mc', label: 'Center' },
  { id: 'mr', label: 'Middle right' },
  { id: 'bl', label: 'Bottom left' },
  { id: 'bc', label: 'Bottom center' },
  { id: 'br', label: 'Bottom right' },
];

export default function UtilitiesTool() {
  const { file, fileUrl, fileDuration, fileWidth, fileHeight, fileSize, fileName, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      fileSize: s.fileSize,
      fileName: s.fileName,
      isProcessing: s.isProcessing,
    })),
  );
  const [speed, setSpeed] = useState(1);
  const [muteSpeedAudio, setMuteSpeedAudio] = useState(false);
  const [watermarkFile, setWatermarkFile] = useState<File | null>(null);
  const [watermarkPos, setWatermarkPos] = useState('br');
  const [watermarkScale, setWatermarkScale] = useState(20);
  const [watermarkOpacity, setWatermarkOpacity] = useState(85);
  const [screenshotFormat, setScreenshotFormat] = useState<'png' | 'jpeg'>('png');
  const [utilError, setUtilError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const aspectRatio = computeAspectRatio(fileWidth, fileHeight);

  const rotate = async (filter: string, label: string) => {
    if (!file) return;
    setUtilError(null);
    const { args, outputFileName } = buildRotateArgs(filter);
    useVideoStore.getState().setProcessing(true, label);
    await runFFmpegCommand(file, args, outputFileName, { label });
  };

  const changeSpeed = async () => {
    if (!file || speed === 1) return;
    setUtilError(null);
    const { args, outputFileName, safeSpeed } = buildSpeedArgs({
      speed,
      muteAudio: muteSpeedAudio,
    });
    const label = `Changing speed to ${safeSpeed}x...`;
    useVideoStore.getState().setProcessing(true, label);
    await runFFmpegCommand(file, args, outputFileName, { label });
  };

  const captureFrame = useCallback(() => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) {
      setUtilError('Video frame is not ready yet. Wait for the preview to load and try again.');
      return;
    }
    setUtilError(null);
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0);
    const mime = screenshotFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
    const ext = screenshotFormat === 'jpeg' ? 'jpg' : 'png';
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `frame_${Math.floor(v.currentTime)}s.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      },
      mime,
      0.92
    );
  }, [screenshotFormat]);

  const addWatermark = async () => {
    if (!file || !watermarkFile) return;
    setUtilError(null);
    const { args, outputFileName } = buildWatermarkArgs({
      position: watermarkPos,
      scalePct: watermarkScale,
      opacity: watermarkOpacity,
    });

    await runFFmpegSession(
      {
        label: 'Adding watermark...',
        showOverlay: true,
        retry: () => addWatermark(),
      },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile('input');
        trackFile('wm.png');
        trackFile(outputFileName);

        await ffmpeg.writeFile('input', await fetchFile(file));
        await ffmpeg.writeFile('wm.png', await fetchFile(watermarkFile));
        await exec(args);
        const data = await ffmpeg.readFile(outputFileName);
        const blob = new Blob([data as unknown as BlobPart], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        useVideoStore.getState().setOutput(url, blob.size, outputFileName);
      }
    );
  };

  const stripMetadata = async () => {
    if (!file) return;
    setUtilError(null);
    const { args, outputFileName } = buildStripMetadataArgs();
    useVideoStore.getState().setProcessing(true, 'Stripping metadata...');
    await runFFmpegCommand(file, args, outputFileName, { label: 'Stripping metadata...' });
  };

  return (
    <ToolPageShell
      title="Video Utilities"
      description="Rotate, flip, speed change, screenshot, watermark, and strip metadata"
    >
      {utilError && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{utilError}</span>
        </div>
      )}
      {file && fileUrl && (
        <>
          {/* Video preview for screenshot */}
          <div className="rounded-lg bg-card border border-border overflow-hidden">
            <div className="aspect-video bg-black">
              <video ref={videoRef} src={fileUrl} className="w-full h-full" controls />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Rotate & Flip */}
            <div className="rounded-lg bg-card border border-border p-5 space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <RotateCw className="w-4 h-4 text-primary" /> Rotate &amp; Flip
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <Button variant="outline" size="sm" onClick={() => rotate('transpose=1', 'Rotating 90° CW...')} disabled={isProcessing} className="border-border text-sm">90° CW</Button>
                <Button variant="outline" size="sm" onClick={() => rotate('transpose=2', 'Rotating 90° CCW...')} disabled={isProcessing} className="border-border text-sm">90° CCW</Button>
                <Button variant="outline" size="sm" onClick={() => rotate('transpose=1,transpose=1', 'Rotating 180°...')} disabled={isProcessing} className="border-border text-sm">180°</Button>
                <Button variant="outline" size="sm" onClick={() => rotate('hflip', 'Flipping horizontal...')} disabled={isProcessing} className="border-border text-sm">Flip H</Button>
                <Button variant="outline" size="sm" onClick={() => rotate('vflip', 'Flipping vertical...')} disabled={isProcessing} className="border-border text-sm">Flip V</Button>
              </div>
            </div>

            {/* Speed Changer */}
            <div className="rounded-lg bg-card border border-border p-5 space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <Gauge className="w-4 h-4 text-primary" /> Speed Changer
              </h3>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  aria-label="Playback speed"
                  min={0.25}
                  max={4}
                  step={0.25}
                  value={speed}
                  onChange={(e) => setSpeed(parseFloat(e.target.value))}
                  className="flex-1"
                  style={{ accentColor: 'hsl(0 100% 62%)' }}
                />
                <span className="font-mono text-sm w-12 text-right">{speed}x</span>
              </div>
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={SPEED_PRESETS.includes(speed) ? String(speed) : ''}
                onValueChange={(v) => {
                  if (v) setSpeed(Number(v));
                }}
                aria-label="Speed presets"
                className="flex-wrap justify-start gap-1"
              >
                {SPEED_PRESETS.map((s) => (
                  <ToggleGroupItem
                    key={s}
                    value={String(s)}
                    className={`px-2 py-1 rounded text-xs border ${speed === s ? 'border-primary bg-primary/5' : 'border-border'}`}
                  >
                    {s}x
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={muteSpeedAudio}
                  onChange={(e) => setMuteSpeedAudio(e.target.checked)}
                  className="rounded accent-primary"
                />
                Mute audio (silent clips are also handled automatically)
              </label>
              <Button onClick={changeSpeed} disabled={isProcessing || speed === 1} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground" size="sm">
                Apply {speed}x Speed
              </Button>
            </div>

            {/* Screenshot Extractor */}
            <div className="rounded-lg bg-card border border-border p-5 space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <Camera className="w-4 h-4 text-primary" /> Screenshot
              </h3>
              <p className="text-sm text-muted-foreground">Seek the video above to the frame you want, then capture.</p>
              <div className="flex gap-2">
                {(['png', 'jpeg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setScreenshotFormat(fmt)}
                    className={`px-3 py-1 rounded text-xs uppercase border ${screenshotFormat === fmt ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <Button onClick={captureFrame} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground" size="sm">
                Capture Current Frame
              </Button>
            </div>

            {/* Metadata */}
            <div className="rounded-lg bg-card border border-border p-5 space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" /> Metadata
              </h3>
              <div className="text-sm space-y-1 font-mono text-muted-foreground">
                <p className="truncate">File: {fileName}</p>
                <p>Duration: {formatTime(fileDuration)}</p>
                <p>
                  Resolution: {fileWidth}×{fileHeight}
                  {aspectRatio ? ` (${aspectRatio})` : ''}
                </p>
                <p>Size: {formatBytes(fileSize)}</p>
              </div>
              <Button variant="outline" size="sm" onClick={stripMetadata} disabled={isProcessing} className="w-full border-border text-sm">
                Strip All Metadata
              </Button>
            </div>

            {/* Watermark */}
            <div className="rounded-lg bg-card border border-border p-5 space-y-3 md:col-span-2">
              <h3 className="font-semibold flex items-center gap-2">
                <Upload className="w-4 h-4 text-primary" /> Watermark
              </h3>
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="flex-1 w-full space-y-3">
                  <FileDropZone
                    accept="image/*"
                    compact
                    onFilesSelected={(files) => {
                      if (files[0]) setWatermarkFile(files[0]);
                    }}
                    title={watermarkFile ? watermarkFile.name : 'Upload watermark image (PNG)'}
                    dragTitle="Drop your watermark image here"
                    buttonLabel={watermarkFile ? 'Change Watermark Image' : 'Choose Watermark Image'}
                  />
                  <div className="flex flex-wrap gap-6 items-start">
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Position</label>
                      <ToggleGroup
                        type="single"
                        variant="unstyled"
                        size="none"
                        value={watermarkPos}
                        onValueChange={(v) => {
                          if (v) setWatermarkPos(v);
                        }}
                        aria-label="Watermark position"
                        className="grid grid-cols-3 gap-1 w-24 items-stretch justify-start"
                      >
                        {WATERMARK_POSITIONS.map((pos) => (
                          <ToggleGroupItem
                            key={pos.id}
                            value={pos.id}
                            aria-label={pos.label}
                            className={`w-7 h-7 rounded text-xs border ${watermarkPos === pos.id ? 'border-primary bg-primary/10' : 'border-border bg-surface-elevated'}`}
                          />
                        ))}
                      </ToggleGroup>
                    </div>
                    <div className="space-y-2 flex-1 min-w-[180px]">
                      <div>
                        <label className="text-xs text-muted-foreground block">Size: {watermarkScale}% width</label>
                        <input
                          type="range"
                          min={5}
                          max={50}
                          step={5}
                          value={watermarkScale}
                          onChange={(e) => setWatermarkScale(Number(e.target.value))}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground block">Opacity: {watermarkOpacity}%</label>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={5}
                          value={watermarkOpacity}
                          onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                          className="w-full"
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <Button onClick={addWatermark} disabled={isProcessing || !watermarkFile} className="bg-primary hover:bg-primary/90 text-primary-foreground sm:mt-6">
                  Add Watermark
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </ToolPageShell>
  );
}
