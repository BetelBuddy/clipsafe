import { useState } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { runFFmpegCommand, runFFmpegSession, fetchFile } from '@/lib/ffmpeg';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export default function AudioTool() {
  const { file, fileUrl, isProcessing } = useVideoStore();
  const [audioFormat, setAudioFormat] = useState('mp3');
  const [replaceFile, setReplaceFile] = useState<File | null>(null);

  const handleRemoveAudio = async () => {
    if (!file) return;
    useVideoStore.getState().setProcessing(true, 'Removing audio...');
    await runFFmpegCommand(file, ['-i', 'input', '-c:v', 'copy', '-an', 'output.mp4'], 'output.mp4');
  };

  const handleExtractAudio = async () => {
    if (!file) return;
    const ext = audioFormat;
    const codecArgs: Record<string, string[]> = {
      mp3: ['-vn', '-c:a', 'libmp3lame', '-b:a', '192k'],
      aac: ['-vn', '-c:a', 'aac', '-b:a', '192k'],
      wav: ['-vn'],
      ogg: ['-vn', '-c:a', 'libvorbis'],
    };
    useVideoStore.getState().setProcessing(true, 'Extracting audio...');
    await runFFmpegCommand(file, ['-i', 'input', ...codecArgs[ext], `output.${ext}`], `output.${ext}`);
  };

  const handleReplaceAudio = async () => {
    if (!file || !replaceFile) return;
    await runFFmpegSession(
      {
        label: 'Replacing audio...',
        showOverlay: true,
        retry: () => handleReplaceAudio(),
      },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile('input');
        trackFile('audio_input');
        trackFile('output.mp4');

        await ffmpeg.writeFile('input', await fetchFile(file));
        await ffmpeg.writeFile('audio_input', await fetchFile(replaceFile));
        await exec(['-i', 'input', '-i', 'audio_input', '-c:v', 'copy', '-map', '0:v:0', '-map', '1:a:0', '-shortest', 'output.mp4']);
        const data = await ffmpeg.readFile('output.mp4');
        const blob = new Blob([data as unknown as BlobPart], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        useVideoStore.getState().setOutput(url, blob.size, 'replaced_audio.mp4');
      }
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 relative">
      <div>
        <h1 className="text-2xl font-bold">Audio Tools</h1>
        <p className="text-sm text-muted-foreground mt-1">Remove, extract or replace audio</p>
      </div>

      <FileDropZone />

      {file && fileUrl && (
        <Tabs defaultValue="remove" className="space-y-4">
          <TabsList className="bg-surface-elevated border border-border">
            <TabsTrigger value="remove">Remove Audio</TabsTrigger>
            <TabsTrigger value="extract">Extract Audio</TabsTrigger>
            <TabsTrigger value="replace">Replace Audio</TabsTrigger>
          </TabsList>

          <TabsContent value="remove" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-6 text-center space-y-4">
              <p className="text-muted-foreground">Remove the audio track entirely, keeping only the video.</p>
              <Button onClick={handleRemoveAudio} disabled={isProcessing} className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Remove Audio Track
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="extract" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-4 space-y-4">
              <p className="text-sm text-muted-foreground">Extract audio to a separate file</p>
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={audioFormat}
                onValueChange={(v) => {
                  if (v) setAudioFormat(v);
                }}
                aria-label="Audio format"
                className="grid grid-cols-4 gap-2 items-stretch justify-start"
              >
                {['mp3', 'aac', 'wav', 'ogg'].map((fmt) => (
                  <ToggleGroupItem
                    key={fmt}
                    value={fmt}
                    className={`rounded-lg border p-3 text-center font-bold uppercase transition-all ${
                      audioFormat === fmt ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-muted-foreground'
                    }`}
                  >
                    {fmt}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Button onClick={handleExtractAudio} disabled={isProcessing} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
                Extract as {audioFormat.toUpperCase()}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="replace" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-4 space-y-4">
              <p className="text-sm text-muted-foreground">Replace the video's audio with a new audio file</p>
              <FileDropZone
                accept="audio/*"
                compact
                onFilesSelected={(files) => { if (files[0]) setReplaceFile(files[0]); }}
                title={replaceFile ? replaceFile.name : 'Drop replacement audio (MP3, WAV, AAC)'}
                dragTitle="Drop your audio file here"
                buttonLabel={replaceFile ? 'Change Audio File' : 'Choose Audio File'}
              />
              <Button onClick={handleReplaceAudio} disabled={isProcessing || !replaceFile} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
                Replace Audio
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      )}

      <DownloadOutput />
      <ProcessingOverlay />
    </div>
  );
}
