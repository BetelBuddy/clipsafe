import { useState, useRef, useEffect } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import { buildDrawtextFilter, parseSRT, type SubtitleCue } from '@/lib/ffmpegHelpers';
import { Button } from '@/components/ui/button';
import { Upload, Download, AlertCircle } from 'lucide-react';

export default function SubtitlesTool() {
  const { file, fileUrl, isProcessing } = useVideoStore();
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([]);
  const [srtText, setSrtText] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [fontSize, setFontSize] = useState('28');
  const [position, setPosition] = useState<'bottom' | 'top'>('bottom');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSrtUpload = (f: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      setSrtText(text);
      const parsed = parseSRT(text);
      setSubtitles(parsed);
      setErrorMsg(parsed.length === 0 ? 'No valid SRT/VTT subtitle cues found in this file.' : null);
    };
    reader.readAsText(f);
  };

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => setCurrentTime(v.currentTime);
    v.addEventListener('timeupdate', onTime);
    return () => v.removeEventListener('timeupdate', onTime);
  }, [fileUrl]);

  const activeSub = subtitles.find((s) => currentTime >= s.start && currentTime <= s.end);

  const handleBurnIn = async () => {
    if (!file || subtitles.length === 0) return;
    setErrorMsg(null);
    try {
      const y = position === 'top' ? '36' : 'h-text_h-48';
      const filters = subtitles.map((sub) =>
        buildDrawtextFilter({
          text: sub.text,
          fontSize: Number(fontSize) || 28,
          fontColor: 'white',
          borderW: 2,
          borderColor: 'black',
          box: true,
          boxColor: 'black@0.65',
          boxBorderW: 8,
          x: '(w-text_w)/2',
          y,
          enable: `between(t,${sub.start.toFixed(3)},${sub.end.toFixed(3)})`,
        })
      );
      await runFFmpegCommand(
        file,
        ['-i', 'input', '-vf', filters.join(','), '-c:v', 'libx264', '-crf', '22', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-y', 'subtitled_video.mp4'],
        'subtitled_video.mp4',
        { label: 'Burning subtitles...' }
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to burn subtitles.');
    }
  };

  const exportSrt = () => {
    if (!srtText) return;
    const blob = new Blob([srtText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'subtitles.srt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 relative">
      <div>
        <h1 className="text-2xl font-bold">Subtitles & Captions</h1>
        <p className="text-sm text-muted-foreground mt-1">Upload .SRT or .VTT subtitles, preview live, and burn them into your video with bundled TTF typography.</p>
      </div>

      <FileDropZone />

      {file && fileUrl && (
        <div className="space-y-4">
          <div className="rounded-lg bg-card border border-border overflow-hidden relative">
            <div className="aspect-video relative">
              <video ref={videoRef} src={fileUrl} className="w-full h-full" controls />
              {activeSub && (
                <div className={`pointer-events-none absolute left-0 right-0 flex justify-center px-4 ${position === 'bottom' ? 'bottom-12' : 'top-4'}`}>
                  <span className="bg-background/80 px-4 py-2 rounded text-foreground text-center" style={{ fontSize: `${fontSize}px` }}>
                    {activeSub.text}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div
            className="rounded-lg border-2 border-dashed border-border hover:border-muted-foreground transition-colors cursor-pointer p-6 flex flex-col items-center gap-2"
            onClick={() => fileRef.current?.click()}
          >
            <input ref={fileRef} type="file" accept=".srt,.vtt" className="hidden" onChange={(e) => { if (e.target.files?.[0]) handleSrtUpload(e.target.files[0]); }} />
            <Upload className="w-6 h-6 text-muted-foreground" />
            <p className="text-sm">{subtitles.length > 0 ? `${subtitles.length} subtitles loaded` : 'Upload .SRT or .VTT subtitle file'}</p>
          </div>

          {errorMsg && (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {subtitles.length > 0 && (
            <>
              <div className="rounded-lg bg-card border border-border p-4 space-y-3">
                <div className="flex gap-4">
                  <div>
                    <label className="text-xs text-muted-foreground">Font Size</label>
                    <select value={fontSize} onChange={(e) => setFontSize(e.target.value)} className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 text-sm">
                      <option value="20">Small (20px)</option>
                      <option value="28">Medium (28px)</option>
                      <option value="36">Large (36px)</option>
                      <option value="48">XL (48px)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">Position</label>
                    <select value={position} onChange={(e) => setPosition(e.target.value as 'bottom' | 'top')} className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 text-sm">
                      <option value="bottom">Bottom</option>
                      <option value="top">Top</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <Button onClick={handleBurnIn} disabled={isProcessing} className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground">
                  Burn Subtitles into Video
                </Button>
                <Button variant="outline" onClick={exportSrt} className="border-border">
                  <Download className="w-4 h-4 mr-2" /> Export .SRT
                </Button>
              </div>
            </>
          )}

          <DownloadOutput />
        </div>
      )}

      <ProcessingOverlay />
    </div>
  );
}
