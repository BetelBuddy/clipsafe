import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand, runFFmpegSession, fetchFile } from '@/lib/ffmpeg';
import {
  AUDIO_EXTRACT_FORMATS,
  buildAudioEnhanceArgs,
  buildAudioExtractArgs,
  buildAudioRemoveArgs,
  buildAudioReplaceArgs,
  type AudioExtractFormat,
} from '@/lib/standaloneToolBuilders';
import {
  AUDIO_EXTRACT_PRESETS,
  formatAudioExtractStatus,
} from '@/lib/audioExtractPresets';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { AlertCircle } from 'lucide-react';

const ENHANCE_PRESETS = [
  { id: 'quieter-50', label: '50% Quieter (-6 dB)', volumeDb: -6, loudnorm: false, fadeIn: 0, fadeOut: 0 },
  { id: 'boost-150', label: '150% Boost (+3.5 dB)', volumeDb: 3.5, loudnorm: false, fadeIn: 0, fadeOut: 0 },
  { id: 'loud-200', label: '200% Loud (+6 dB)', volumeDb: 6, loudnorm: false, fadeIn: 0, fadeOut: 0 },
  { id: 'max-300', label: '300% Max Boost (+9.5 dB)', volumeDb: 9.5, loudnorm: false, fadeIn: 0, fadeOut: 0 },
  { id: 'podcast', label: 'Broadcast Loudnorm (-16 LUFS)', volumeDb: 0, loudnorm: true, fadeIn: 0, fadeOut: 0 },
  { id: 'smooth-fade', label: 'Smooth Fade In/Out (1.5s)', volumeDb: 0, loudnorm: false, fadeIn: 1.5, fadeOut: 1.5 },
];

export default function AudioTool() {
  const { file, fileUrl, fileDuration, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      isProcessing: s.isProcessing,
    })),
  );
  const [audioFormat, setAudioFormat] = useState<AudioExtractFormat>('mp3');
  const [extractBitrate, setExtractBitrate] = useState('192k');
  const [replaceFile, setReplaceFile] = useState<File | null>(null);

  // Enhance & Mix state
  const [volumeDb, setVolumeDb] = useState(0);
  const [loudnorm, setLoudnorm] = useState(false);
  const [fadeInSec, setFadeInSec] = useState(0);
  const [fadeOutSec, setFadeOutSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleEnhanceAudio = async () => {
    if (!file) return;
    setErrorMsg(null);
    const { args, outputFileName } = buildAudioEnhanceArgs({
      volumeDb,
      loudnorm,
      fadeInSec,
      fadeOutSec,
      durationSec: fileDuration > 0 ? fileDuration : undefined,
    });
    try {
      useVideoStore.getState().setProcessing(true, 'Enhancing audio...');
      await runFFmpegCommand(file, args, outputFileName, {
        label: loudnorm ? 'Normalizing loudness (EBU R128)...' : 'Processing audio...',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process audio.');
    }
  };

  const handleRemoveAudio = async () => {
    if (!file) return;
    setErrorMsg(null);
    const { args, outputFileName } = buildAudioRemoveArgs();
    useVideoStore.getState().setProcessing(true, 'Removing audio...');
    await runFFmpegCommand(file, args, outputFileName, {
      label: 'Removing audio track...',
    });
  };

  const handleExtractAudio = async () => {
    if (!file) return;
    setErrorMsg(null);
    const { args, outputFileName } = buildAudioExtractArgs(audioFormat, extractBitrate);
    try {
      useVideoStore.getState().setProcessing(true, 'Extracting audio...');
      await runFFmpegCommand(file, args, outputFileName, {
        label: `Extracting ${audioFormat.toUpperCase()} audio...`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not extract audio (does this clip contain an audio track?).');
    }
  };

  const handleReplaceAudio = async () => {
    if (!file || !replaceFile) return;
    setErrorMsg(null);
    const { args, outputFileName } = buildAudioReplaceArgs();
    await runFFmpegSession(
      {
        label: 'Replacing audio...',
        showOverlay: true,
        retry: () => handleReplaceAudio(),
      },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile('input');
        trackFile('audio_input');
        trackFile(outputFileName);

        await ffmpeg.writeFile('input', await fetchFile(file));
        await ffmpeg.writeFile('audio_input', await fetchFile(replaceFile));
        await exec(args);
        const data = await ffmpeg.readFile(outputFileName);
        const blob = new Blob([data as unknown as BlobPart], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        useVideoStore.getState().setOutput(url, blob.size, outputFileName);
      }
    );
  };

  return (
    <ToolPageShell
      title="Audio Tools"
      description="Normalize loudness, adjust volume & fades, extract, mute, or replace audio"
    >
      {errorMsg && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {file && fileUrl && (
        <Tabs defaultValue="enhance" className="space-y-4">
          <TabsList className="bg-surface-elevated border border-border flex-wrap h-auto">
            <TabsTrigger value="enhance">Enhance &amp; Mix</TabsTrigger>
            <TabsTrigger value="extract">Extract Audio</TabsTrigger>
            <TabsTrigger value="remove">Remove Audio</TabsTrigger>
            <TabsTrigger value="replace">Replace Audio</TabsTrigger>
          </TabsList>

          <TabsContent value="enhance" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Quick Presets</p>
                <div
                  role="group"
                  aria-label="Volume boost and enhance presets"
                  className="flex flex-wrap gap-2"
                >
                  {ENHANCE_PRESETS.map((p) => {
                    const isActive =
                      Math.abs(volumeDb - p.volumeDb) < 0.05 &&
                      loudnorm === p.loudnorm &&
                      Math.abs(fadeInSec - p.fadeIn) < 0.05 &&
                      Math.abs(fadeOutSec - p.fadeOut) < 0.05;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={isActive}
                        data-testid={`audio-enhance-preset-${p.id}`}
                        onClick={() => {
                          setVolumeDb(p.volumeDb);
                          setLoudnorm(p.loudnorm);
                          setFadeInSec(p.fadeIn);
                          setFadeOutSec(p.fadeOut);
                        }}
                        className={`min-h-[24px] min-w-[24px] px-3 py-1.5 rounded-md text-xs border transition-colors ${
                          isActive
                            ? 'border-primary bg-primary/10 text-primary font-medium'
                            : 'border-border bg-surface-elevated text-foreground hover:border-primary/60'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <Label>Volume / Gain</Label>
                  <span className="font-mono text-xs text-muted-foreground">
                    {volumeDb > 0 ? `+${volumeDb.toFixed(1)}` : volumeDb.toFixed(1)} dB
                  </span>
                </div>
                <Slider
                  min={-24}
                  max={18}
                  step={0.5}
                  value={[volumeDb]}
                  onValueChange={([v]) => setVolumeDb(v)}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-surface-elevated p-3">
                <div>
                  <Label htmlFor="loudnorm-switch" className="text-sm font-medium cursor-pointer">
                    EBU R128 Loudness Normalization
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Targets -16 LUFS broadcast/web standard (loudnorm)
                  </p>
                </div>
                <Switch id="loudnorm-switch" checked={loudnorm} onCheckedChange={setLoudnorm} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <Label>Fade In</Label>
                    <span className="font-mono text-xs text-muted-foreground">{fadeInSec.toFixed(1)}s</span>
                  </div>
                  <Slider
                    min={0}
                    max={10}
                    step={0.5}
                    value={[fadeInSec]}
                    onValueChange={([v]) => setFadeInSec(v)}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <Label>Fade Out</Label>
                    <span className="font-mono text-xs text-muted-foreground">{fadeOutSec.toFixed(1)}s</span>
                  </div>
                  <Slider
                    min={0}
                    max={10}
                    step={0.5}
                    value={[fadeOutSec]}
                    onValueChange={([v]) => setFadeOutSec(v)}
                  />
                </div>
              </div>

              <p
                role="status"
                aria-live="polite"
                data-testid="audio-enhance-live-status"
                className="text-xs font-mono text-muted-foreground rounded-md border border-border bg-surface-elevated px-3 py-2"
              >
                {`Volume: ${volumeDb > 0 ? `+${volumeDb.toFixed(1)}` : volumeDb.toFixed(1)} dB (${Math.round(Math.pow(10, volumeDb / 20) * 100)}%) · ${loudnorm ? 'Loudnorm (-16 LUFS) ON' : 'Direct Gain'} · Fades: ${fadeInSec.toFixed(1)}s in / ${fadeOutSec.toFixed(1)}s out`}
              </p>

              <Button
                onClick={handleEnhanceAudio}
                disabled={isProcessing}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                Apply Audio Adjustments
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="extract" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-4 space-y-4">
              <p className="text-sm text-muted-foreground">Extract audio to a separate file</p>

              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Quick Presets</p>
                <div
                  role="group"
                  aria-label="Extract audio presets"
                  className="flex flex-wrap gap-2"
                >
                  {AUDIO_EXTRACT_PRESETS.map((preset) => {
                    const isLossless = preset.format === 'wav' || preset.format === 'flac';
                    const isActive =
                      audioFormat === preset.format &&
                      (isLossless || extractBitrate === preset.bitrate);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isActive}
                        data-testid={`audio-extract-preset-${preset.id}`}
                        title={preset.description}
                        onClick={() => {
                          setAudioFormat(preset.format);
                          if (!isLossless) {
                            setExtractBitrate(preset.bitrate);
                          }
                        }}
                        className={`min-h-[24px] min-w-[24px] px-3 py-1.5 rounded-md text-xs border transition-colors ${
                          isActive
                            ? 'border-primary bg-primary/10 text-primary font-medium'
                            : 'border-border bg-surface-elevated text-foreground hover:border-primary/60'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={audioFormat}
                onValueChange={(v) => {
                  if (v) setAudioFormat(v as AudioExtractFormat);
                }}
                aria-label="Audio format"
                className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-stretch justify-start"
              >
                {AUDIO_EXTRACT_FORMATS.map((fmt) => (
                  <ToggleGroupItem
                    key={fmt.id}
                    value={fmt.id}
                    className={`flex flex-col items-center justify-center rounded-lg border p-3 text-center transition-all ${
                      audioFormat === fmt.id
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-card hover:border-muted-foreground'
                    }`}
                  >
                    <span className="block font-bold uppercase text-sm">{fmt.label}</span>
                    <span className="block text-[11px] text-muted-foreground mt-0.5">{fmt.desc}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              {audioFormat !== 'wav' && audioFormat !== 'flac' && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Bitrate:</span>
                  {['96k', '128k', '192k', '256k', '320k'].map((br) => (
                    <button
                      key={br}
                      type="button"
                      aria-pressed={extractBitrate === br}
                      onClick={() => setExtractBitrate(br)}
                      className={`min-h-[24px] min-w-[24px] px-2.5 py-1 rounded border font-mono ${
                        extractBitrate === br
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-muted-foreground'
                      }`}
                    >
                      {br}
                    </button>
                  ))}
                </div>
              )}

              <p
                role="status"
                aria-live="polite"
                data-testid="audio-extract-live-status"
                className="text-xs font-mono text-muted-foreground rounded-md border border-border bg-surface-elevated px-3 py-2"
              >
                {formatAudioExtractStatus(audioFormat, extractBitrate, fileDuration)}
              </p>

              <Button
                onClick={handleExtractAudio}
                disabled={isProcessing}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                Extract as {audioFormat.toUpperCase()}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="remove" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-6 text-center space-y-4">
              <p className="text-muted-foreground">
                Remove the audio track entirely using instant lossless video stream copy.
              </p>
              <Button
                onClick={handleRemoveAudio}
                disabled={isProcessing}
                className="bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                Remove Audio Track
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="replace" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-4 space-y-4">
              <p className="text-sm text-muted-foreground">
                Replace the video's audio with a new audio file (auto-encoded to AAC for MP4 compatibility)
              </p>
              <FileDropZone
                accept="audio/*"
                compact
                onFilesSelected={(files) => {
                  if (files[0]) setReplaceFile(files[0]);
                }}
                title={replaceFile ? replaceFile.name : 'Drop replacement audio (MP3, WAV, AAC)'}
                dragTitle="Drop your audio file here"
                buttonLabel={replaceFile ? 'Change Audio File' : 'Choose Audio File'}
              />
              <Button
                onClick={handleReplaceAudio}
                disabled={isProcessing || !replaceFile}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                Replace Audio
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </ToolPageShell>
  );
}
