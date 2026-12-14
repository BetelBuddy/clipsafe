import { useState, useRef, useEffect } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { runFFmpegCommand, formatTime } from '@/lib/ffmpeg';
import { type SubtitleCue } from '@/lib/ffmpegHelpers';
import {
  parseSubtitlesRobust,
  serializeSrtCues,
  serializeVttCues,
  buildSubtitlesBurnInArgs,
  buildSubtitlesSoftMuxArgs,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { Download, AlertCircle, Film } from 'lucide-react';

const SUB_COLORS = [
  { label: 'White', value: 'white', css: '#ffffff' },
  { label: 'Yellow', value: 'yellow', css: '#fde047' },
  { label: 'Cyan', value: 'cyan', css: '#22d3ee' },
  { label: 'Mint', value: '#4ade80', css: '#4ade80' },
];

export default function SubtitlesTool() {
  const { file, fileUrl, isProcessing } = useVideoStore();
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([]);
  const [srtText, setSrtText] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [fontSize, setFontSize] = useState('28');
  const [position, setPosition] = useState<'bottom' | 'center' | 'top'>('bottom');
  const [fontColor, setFontColor] = useState('white');
  const [outlineWidth, setOutlineWidth] = useState(2);
  const [boxEnabled, setBoxEnabled] = useState(true);
  const [boxColor, setBoxColor] = useState('black@0.65');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const loadSubtitleText = (text: string) => {
    setSrtText(text);
    const { cues, warnings: w } = parseSubtitlesRobust(text);
    setSubtitles(cues);
    setWarnings(w);
    setErrorMsg(cues.length === 0 ? 'No valid SRT/VTT subtitle cues found in this file.' : null);
  };

  const handleSrtUpload = (f: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = (e.target?.result as string) || '';
      loadSubtitleText(text);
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
  const activeColorCss = SUB_COLORS.find((c) => c.value === fontColor)?.css ?? '#ffffff';

  const handleBurnIn = async () => {
    if (!file || subtitles.length === 0) return;
    setErrorMsg(null);
    try {
      const { args, outputFileName } = buildSubtitlesBurnInArgs(subtitles, {
        fontSize: Number(fontSize) || 28,
        position,
        fontColor,
        outlineWidth,
        outlineColor: 'black',
        boxEnabled,
        boxColor,
      });
      await runFFmpegCommand(file, args, outputFileName, {
        label: 'Burning subtitles with bundled font...',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to burn subtitles.');
    }
  };

  const handleSoftSubExport = async () => {
    if (!file || subtitles.length === 0) return;
    setErrorMsg(null);
    try {
      const normalizedSrt = serializeSrtCues(subtitles);
      const { args, outputFileName } = buildSubtitlesSoftMuxArgs();
      await runFFmpegCommand(file, args, outputFileName, {
        label: 'Muxing soft subtitle track (.mkv)...',
        extraInputs: [{ name: 'subs.srt', data: normalizedSrt }],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to mux soft subtitles.');
    }
  };

  const exportTextFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 relative">
      <div>
        <h1 className="text-2xl font-bold">Subtitles &amp; Captions</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Upload or paste .SRT / .VTT subtitles, customize style, preview live, and burn-in or export soft-sub MKV.
        </p>
      </div>

      <FileDropZone />

      {file && fileUrl && (
        <div className="space-y-4">
          <div className="rounded-lg bg-card border border-border overflow-hidden relative">
            <div className="aspect-video relative bg-black">
              <video ref={videoRef} src={fileUrl} className="w-full h-full" controls />
              {activeSub && (
                <div
                  className={`pointer-events-none absolute left-0 right-0 flex justify-center px-4 ${
                    position === 'bottom'
                      ? 'bottom-12'
                      : position === 'top'
                        ? 'top-4'
                        : 'top-1/2 -translate-y-1/2'
                  }`}
                >
                  <span
                    className="px-3 py-1.5 rounded text-center font-semibold"
                    style={{
                      fontSize: `${fontSize}px`,
                      color: activeColorCss,
                      backgroundColor: boxEnabled ? 'rgba(0,0,0,0.65)' : 'transparent',
                      textShadow: outlineWidth > 0 ? `0 0 ${outlineWidth * 2}px #000, 0 1px 2px #000` : 'none',
                    }}
                  >
                    {activeSub.text}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Upload SRT/VTT */}
          <FileDropZone
            accept=".srt,.vtt"
            compact
            onFilesSelected={(files) => {
              if (files[0]) handleSrtUpload(files[0]);
            }}
            title={subtitles.length > 0 ? `${subtitles.length} subtitle cues loaded` : 'Upload .SRT or .VTT subtitle file'}
            dragTitle="Drop your subtitle file here"
            buttonLabel={subtitles.length > 0 ? 'Change Subtitle File' : 'Choose Subtitle File'}
          />

          {/* Optional Paste SRT/VTT */}
          <details className="rounded-lg bg-card border border-border p-3 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground">
              Or paste .SRT / .VTT text directly
            </summary>
            <div className="mt-2 space-y-2">
              <textarea
                rows={4}
                value={srtText}
                onChange={(e) => loadSubtitleText(e.target.value)}
                placeholder={'1\n00:00:01,000 --> 00:00:04,000\nHello world!'}
                aria-label="Paste SRT or VTT subtitles"
                className="w-full bg-surface-elevated border border-border rounded p-2 font-mono text-xs"
              />
            </div>
          </details>

          {errorMsg && (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              {warnings.length} cue warning(s): {warnings[0]}
            </div>
          )}

          {subtitles.length > 0 && (
            <>
              <div className="rounded-lg bg-card border border-border p-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="sub-font-size" className="text-xs text-muted-foreground block mb-1">Font Size</label>
                    <select
                      id="sub-font-size"
                      value={fontSize}
                      onChange={(e) => setFontSize(e.target.value)}
                      className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 text-sm"
                    >
                      <option value="20">Small (20px)</option>
                      <option value="28">Medium (28px)</option>
                      <option value="36">Large (36px)</option>
                      <option value="48">XL (48px)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="sub-position" className="text-xs text-muted-foreground block mb-1">Position</label>
                    <select
                      id="sub-position"
                      value={position}
                      onChange={(e) => setPosition(e.target.value as 'bottom' | 'center' | 'top')}
                      className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 text-sm"
                    >
                      <option value="bottom">Bottom</option>
                      <option value="center">Center</option>
                      <option value="top">Top</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="sub-color" className="text-xs text-muted-foreground block mb-1">Text Color</label>
                    <select
                      id="sub-color"
                      value={fontColor}
                      onChange={(e) => setFontColor(e.target.value)}
                      className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 text-sm"
                    >
                      {SUB_COLORS.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="sub-outline" className="text-xs text-muted-foreground block mb-1">Outline</label>
                    <select
                      id="sub-outline"
                      value={outlineWidth}
                      onChange={(e) => setOutlineWidth(Number(e.target.value))}
                      className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 text-sm"
                    >
                      <option value={0}>None (0px)</option>
                      <option value={2}>Medium (2px)</option>
                      <option value={4}>Thick (4px)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={boxEnabled}
                      onChange={(e) => setBoxEnabled(e.target.checked)}
                      className="rounded accent-primary"
                    />
                    <span>Background Box</span>
                  </label>

                  {boxEnabled && (
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Opacity:</span>
                      {[
                        { label: '50%', value: 'black@0.5' },
                        { label: '65%', value: 'black@0.65' },
                        { label: '85%', value: 'black@0.85' },
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setBoxColor(opt.value)}
                          className={`px-2 py-0.5 rounded border ${
                            boxColor === opt.value
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border text-muted-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cue summary list */}
                <div className="max-h-32 overflow-y-auto rounded bg-surface-elevated border border-border/60 p-2 space-y-1 text-xs font-mono">
                  {subtitles.slice(0, 20).map((c) => (
                    <div key={c.id} className="flex gap-2 truncate">
                      <span className="text-muted-foreground shrink-0">
                        {formatTime(c.start)}–{formatTime(c.end)}
                      </span>
                      <span className="truncate">{c.text}</span>
                    </div>
                  ))}
                  {subtitles.length > 20 && (
                    <p className="text-muted-foreground">…and {subtitles.length - 20} more cues</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={handleBurnIn} disabled={isProcessing} className="flex-1 min-w-[200px] bg-primary hover:bg-primary/90 text-primary-foreground">
                  Burn Subtitles into Video
                </Button>
                <Button variant="secondary" onClick={handleSoftSubExport} disabled={isProcessing}>
                  <Film className="w-4 h-4 mr-1.5" /> Soft-Sub (.MKV)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => exportTextFile(serializeSrtCues(subtitles), 'subtitles.srt', 'application/x-subrip')}
                  className="border-border"
                >
                  <Download className="w-4 h-4 mr-1.5" /> .SRT
                </Button>
                <Button
                  variant="outline"
                  onClick={() => exportTextFile(serializeVttCues(subtitles), 'subtitles.vtt', 'text/vtt')}
                  className="border-border"
                >
                  <Download className="w-4 h-4 mr-1.5" /> .VTT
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
