import { useState, useCallback, useRef, useId } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import { getVideoEncodeArgs } from '@/lib/ffmpegHelpers';
import {
  ASS_PLAY_RES_X,
  ASS_PLAY_RES_Y,
  CAPTIONS_ASS_FILE,
  buildAssFilter,
  buildAssScript,
  colorToAssInline,
  parseColorWithAlpha,
  type AssDialogueEvent,
} from '@/lib/assBuilder';
import { sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { parseSubtitlesRobust, serializeSrtCues } from '@/lib/standaloneToolBuilders';
import { Button, IconButton } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Zap, Plus, Trash2, Upload, Download } from 'lucide-react';

interface CaptionBlock {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
}

const POSITIONS = [
  { label: 'Top Center', value: 'top-center' },
  { label: 'Center', value: 'center' },
  { label: 'Bottom Center', value: 'bottom-center' },
  { label: 'Top Left', value: 'top-left' },
  { label: 'Bottom Right', value: 'bottom-right' },
  { label: 'Custom', value: 'custom' },
];

const ANIMATIONS = [
  { label: 'None', value: 'none' },
  { label: 'Fade In', value: 'fade-in' },
  { label: 'Slide Up', value: 'slide-up' },
  { label: 'Slide Left', value: 'slide-left' },
  { label: 'Pop / Scale', value: 'pop' },
  { label: 'Typewriter', value: 'typewriter' },
];

const COLOR_PRESETS = [
  { label: 'White', value: 'white', css: '#ffffff' },
  { label: 'Yellow', value: 'yellow', css: '#fde047' },
  { label: 'Cyan', value: 'cyan', css: '#22d3ee' },
  { label: 'Red', value: 'red', css: '#ef4444' },
  { label: 'Green', value: '0x00FF00', css: '#00ff00' },
  { label: 'Orange', value: '0xFF8800', css: '#ff8800' },
  { label: 'Magenta', value: 'magenta', css: '#ec4899' },
  { label: 'Blue', value: '0x4488FF', css: '#4488ff' },
];

const STYLE_PRESETS = [
  { id: 'classic', label: 'Classic', fontSize: 44, textColor: 'white', outlineWidth: 2, bgEnabled: false, shadowEnabled: true },
  { id: 'viral', label: 'Viral Yellow', fontSize: 56, textColor: 'yellow', outlineWidth: 4, bgEnabled: false, shadowEnabled: true },
  { id: 'box', label: 'Minimal Box', fontSize: 38, textColor: 'white', outlineWidth: 0, bgEnabled: true, shadowEnabled: false },
  { id: 'neon', label: 'Neon Cyan', fontSize: 48, textColor: 'cyan', outlineWidth: 3, bgEnabled: false, shadowEnabled: true },
];

export default function CaptionsProTool() {
  const baseId = useId();
  const { file, fileUrl, fileName, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileName: s.fileName,
      isProcessing: s.isProcessing,
    })),
  );
  const srtInputRef = useRef<HTMLInputElement>(null);
  const [currentTime, setCurrentTime] = useState(0);

  // Caption blocks
  const [blocks, setBlocks] = useState<CaptionBlock[]>([
    { id: crypto.randomUUID(), text: 'Your Caption Here', startTime: 0, endTime: 5 },
  ]);

  // Typography
  const [fontSize, setFontSize] = useState(48);
  const [textTransform, setTextTransform] = useState('none');

  // Colors
  const [textColor, setTextColor] = useState('white');
  const [bgEnabled, setBgEnabled] = useState(false);
  const [bgColor, setBgColor] = useState('black@0.6');
  const [bgPadding, setBgPadding] = useState(10);
  const [outlineWidth, setOutlineWidth] = useState(2);
  const [outlineColor, setOutlineColor] = useState('black');
  const [shadowEnabled, setShadowEnabled] = useState(false);
  const [shadowX, setShadowX] = useState(3);
  const [shadowY, setShadowY] = useState(3);
  const [shadowColor, setShadowColor] = useState('black@0.6');

  // Position
  const [position, setPosition] = useState('bottom-center');
  const [customX, setCustomX] = useState(50);
  const [customY, setCustomY] = useState(50);
  const [alignment, setAlignment] = useState('center');

  // Animation
  const [entryAnim, setEntryAnim] = useState('none');
  const [exitAnim, setExitAnim] = useState('none');

  // Karaoke
  const [karaokeEnabled, setKaraokeEnabled] = useState(false);
  const [activeWordColor, setActiveWordColor] = useState('yellow');
  const [spokenColor, setSpokenColor] = useState('0x888888');

  const addBlock = () => {
    const last = blocks[blocks.length - 1];
    setBlocks([
      ...blocks,
      {
        id: crypto.randomUUID(),
        text: 'New Caption',
        startTime: last ? last.endTime : 0,
        endTime: last ? last.endTime + 5 : 5,
      },
    ]);
  };

  const removeBlock = (id: string) => {
    setBlocks(blocks.filter((b) => b.id !== id));
  };

  const updateBlock = useCallback((id: string, field: keyof CaptionBlock, value: string | number) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, [field]: value } : b)));
  }, []);

  const handleImportSrt = async (f?: File) => {
    if (!f) return;
    const text = await f.text();
    const { cues } = parseSubtitlesRobust(text);
    if (cues.length > 0) {
      setBlocks(
        cues.map((c) => ({
          id: crypto.randomUUID(),
          text: c.text,
          startTime: c.start,
          endTime: c.end,
        }))
      );
    }
  };

  const handleExportSrt = () => {
    const srt = serializeSrtCues(
      blocks.map((b, idx) => ({ id: idx + 1, start: b.startTime, end: b.endTime, text: b.text }))
    );
    const blob = new Blob([srt], { type: 'application/x-subrip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'captions_pro.srt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const resolveAssAlignment = (): number => {
    if (position === 'top-left') return 7;
    if (position === 'bottom-right') return 3;
    if (position === 'custom') return 7;
    const colOffset = alignment === 'left' ? 0 : alignment === 'right' ? 2 : 1;
    if (position === 'top-center') return 7 + colOffset;
    if (position === 'center') return 4 + colOffset;
    return 1 + colOffset;
  };

  const resolveAssAnchorXY = (): { x: number; y: number } => {
    const safeCustomX = sanitizeNumber(customX, 50, 0, ASS_PLAY_RES_X);
    const safeCustomY = sanitizeNumber(customY, 50, 0, ASS_PLAY_RES_Y);
    if (position === 'custom') {
      return { x: Math.round(safeCustomX), y: Math.round(safeCustomY) };
    }
    const x =
      position === 'top-left'
        ? 40
        : position === 'bottom-right'
          ? ASS_PLAY_RES_X - 40
          : alignment === 'left'
            ? 40
            : alignment === 'right'
              ? ASS_PLAY_RES_X - 40
              : Math.round(ASS_PLAY_RES_X / 2);
    const y =
      position.startsWith('top')
        ? 60
        : position === 'center'
          ? Math.round(ASS_PLAY_RES_Y / 2)
          : ASS_PLAY_RES_Y - 60;
    return { x, y };
  };

  const transformText = (raw: string) => {
    if (textTransform === 'uppercase') return raw.toUpperCase();
    if (textTransform === 'lowercase') return raw.toLowerCase();
    if (textTransform === 'capitalize') return raw.replace(/\b\w/g, (c) => c.toUpperCase());
    return raw;
  };

  const buildAssCaptions = (): string => {
    const safeFontSize = sanitizeNumber(fontSize, 48, 8, 200);
    const safeTextColor = sanitizeColor(textColor, 'white');
    const safeActiveWordColor = sanitizeColor(activeWordColor, 'yellow');
    const safeSpokenColor = sanitizeColor(spokenColor, '0x888888');
    const safeOutlineWidth = sanitizeNumber(outlineWidth, 2, 0, 20);
    const safeOutlineColor = sanitizeColor(outlineColor, 'black');
    const safeBgColor = sanitizeColor(bgColor, 'black@0.6');
    const safeBgPadding = sanitizeNumber(bgPadding, 10, 0, 100);
    const safeShadowColor = sanitizeColor(shadowColor, 'black@0.6');
    const safeShadowX = sanitizeNumber(shadowX, 3, -50, 50);
    const safeShadowY = sanitizeNumber(shadowY, 3, -50, 50);

    const parsedBg = parseColorWithAlpha(safeBgColor, '#000000', 0.6);
    const assAlignment = resolveAssAlignment();
    const anchor = resolveAssAnchorXY();
    const primaryInline = colorToAssInline(safeTextColor);
    const activeInline = colorToAssInline(safeActiveWordColor);
    const spokenInline = colorToAssInline(safeSpokenColor);
    const posTag = position === 'custom' ? `\\pos(${anchor.x},${anchor.y})` : '';

    const events: AssDialogueEvent[] = [];

    for (const block of blocks) {
      const text = transformText(block.text);
      const safeStart = sanitizeNumber(block.startTime, 0, 0, 86400);
      const safeEnd = sanitizeNumber(block.endTime, safeStart, safeStart, 86400);
      const dur = Math.max(0.2, safeEnd - safeStart);

      if (karaokeEnabled) {
        const words = text.trim().split(/\s+/).filter(Boolean);
        const step = dur / Math.max(1, words.length);
        words.forEach((_, idx) => {
          const st = safeStart + idx * step;
          const en = safeStart + (idx + 1) * step;
          events.push({
            start: st,
            end: en,
            overrideTags: posTag || undefined,
            segments: words.map((w, wIdx) => ({
              text: wIdx < words.length - 1 ? `${w} ` : w,
              tags:
                wIdx === idx
                  ? `\\c${activeInline}`
                  : wIdx < idx
                    ? `\\c${spokenInline}`
                    : `\\c${primaryInline}`,
            })),
          });
        });
        continue;
      }

      if (entryAnim === 'typewriter' && text.length > 1) {
        const chars = Array.from(text);
        const step = Math.min(0.08, dur / Math.max(1, chars.length));
        chars.forEach((_, idx) => {
          const prefix = chars.slice(0, idx + 1).join('');
          const st = safeStart + idx * step;
          const en = idx === chars.length - 1 ? safeEnd : safeStart + (idx + 1) * step;
          events.push({
            start: st,
            end: en,
            text: prefix,
            overrideTags: posTag || undefined,
          });
        });
        continue;
      }

      const tags: string[] = [];
      if (entryAnim === 'fade-in' || exitAnim === 'fade-out') {
        const fadeInMs = entryAnim === 'fade-in' ? 400 : 0;
        const fadeOutMs = exitAnim === 'fade-out' ? 400 : 0;
        tags.push(`\\fad(${fadeInMs},${fadeOutMs})`);
      }

      if (entryAnim === 'slide-up') {
        tags.push(`\\move(${anchor.x},${ASS_PLAY_RES_Y + 40},${anchor.x},${anchor.y},0,350)`);
      } else if (entryAnim === 'slide-left') {
        tags.push(`\\move(${ASS_PLAY_RES_X + 80},${anchor.y},${anchor.x},${anchor.y},0,350)`);
      } else if (exitAnim === 'slide-down') {
        const exitStartMs = Math.max(0, Math.round((dur - 0.4) * 1000));
        const durMs = Math.round(dur * 1000);
        tags.push(`\\move(${anchor.x},${anchor.y},${anchor.x},${ASS_PLAY_RES_Y + 40},${exitStartMs},${durMs})`);
      } else if (posTag) {
        tags.push(posTag);
      }

      if (entryAnim === 'pop') {
        tags.push('\\fscx85\\fscy85\\t(0,150,\\fscx100\\fscy100)');
      }

      events.push({
        start: safeStart,
        end: safeEnd,
        text,
        overrideTags: tags.length > 0 ? tags.join('') : undefined,
      });
    }

    return buildAssScript(
      {
        fontSize: safeFontSize,
        primaryColor: safeTextColor,
        outlineWidth: safeOutlineWidth,
        outlineColor: safeOutlineColor,
        bgEnabled,
        bgColor: parsedBg.color,
        bgOpacity: bgEnabled ? parsedBg.opacity : 0,
        bgPadding: safeBgPadding,
        shadowColor: safeShadowColor,
        shadowDistance: shadowEnabled ? Math.round(Math.hypot(safeShadowX, safeShadowY)) : 0,
        bold: true,
        alignment: assAlignment,
        marginL: 24,
        marginR: 24,
        marginV: 40,
      },
      events,
    );
  };

  const handleProcess = async () => {
    if (!file || blocks.length === 0) return;
    const assContent = buildAssCaptions();
    const ext = (fileName || file.name || 'video.mp4').split('.').pop()?.toLowerCase() || 'mp4';
    const enc = getVideoEncodeArgs(ext, 22, 'fast', true);
    const outName = `captions_pro.${enc.ext}`;
    await runFFmpegCommand(
      file,
      [
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', buildAssFilter(),
        ...enc.args,
        '-y', outName,
      ],
      outName,
      {
        label: 'Rendering Captions Pro...',
        extraInputs: [{ name: CAPTIONS_ASS_FILE, data: assContent }],
      }
    );
  };

  const activeBlock = blocks.find((b) => currentTime >= b.startTime && currentTime <= b.endTime) ?? blocks[0];
  const previewColorCss = COLOR_PRESETS.find((c) => c.value === textColor)?.css ?? '#ffffff';

  return (
    <ToolPageShell
      title="Captions Pro"
      description="Comprehensive caption studio — typography, colors, position, animations, karaoke, and SRT/VTT import."
      maxWidth="6xl"
      dropZone="when-empty"
      showLoadedFileBar
    >
      {file && fileUrl && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Live Preview */}
          <div className="xl:col-span-1 rounded-lg overflow-hidden bg-card border border-border self-start">
            <div className="relative aspect-video bg-black">
              <video
                src={fileUrl}
                controls
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="w-full h-full object-contain"
              />
              {activeBlock && (
                <div
                  className={`pointer-events-none absolute left-0 right-0 px-3 flex ${
                    alignment === 'left' ? 'justify-start' : alignment === 'right' ? 'justify-end' : 'justify-center'
                  } ${
                    position.startsWith('top')
                      ? 'top-3'
                      : position === 'center'
                        ? 'top-1/2 -translate-y-1/2'
                        : 'bottom-10'
                  }`}
                >
                  <span
                    className="font-bold rounded px-2 py-0.5 leading-tight max-w-full truncate"
                    style={{
                      fontSize: `${Math.max(12, Math.round(fontSize * 0.4))}px`,
                      color: previewColorCss,
                      backgroundColor: bgEnabled ? 'rgba(0,0,0,0.65)' : 'transparent',
                      textShadow: outlineWidth > 0 ? '0 1px 3px #000, 0 0 2px #000' : 'none',
                    }}
                  >
                    {transformText(activeBlock.text)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="xl:col-span-2 bg-card border border-border rounded-lg p-5">
            <Tabs defaultValue="text" className="w-full">
              <TabsList className="grid w-full grid-cols-5 mb-4">
                <TabsTrigger value="text">Text</TabsTrigger>
                <TabsTrigger value="style">Style</TabsTrigger>
                <TabsTrigger value="position">Position</TabsTrigger>
                <TabsTrigger value="animation">Animation</TabsTrigger>
                <TabsTrigger value="karaoke">Karaoke</TabsTrigger>
              </TabsList>

              {/* === TEXT TAB === */}
              <TabsContent value="text" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-sm font-semibold">Caption Blocks ({blocks.length})</Label>
                  <div className="flex flex-wrap gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => srtInputRef.current?.click()}>
                      <Upload className="w-3 h-3 mr-1" /> Import SRT/VTT
                    </Button>
                    <input
                      ref={srtInputRef}
                      type="file"
                      accept=".srt,.vtt"
                      className="hidden"
                      onChange={(e) => {
                        handleImportSrt(e.target.files?.[0]);
                        e.currentTarget.value = '';
                      }}
                    />
                    <Button variant="outline" size="sm" onClick={handleExportSrt}>
                      <Download className="w-3 h-3 mr-1" /> Export SRT
                    </Button>
                    <Button variant="outline" size="sm" onClick={addBlock}>
                      <Plus className="w-3 h-3 mr-1" /> Add Block
                    </Button>
                  </div>
                </div>
                {blocks.map((block) => (
                  <div key={block.id} className="border border-border rounded-md p-3 space-y-2">
                    <div className="flex gap-2">
                      <Textarea
                        value={block.text}
                        onChange={(e) => updateBlock(block.id, 'text', e.target.value)}
                        className="flex-1 min-h-[60px]"
                        placeholder="Caption text..."
                      />
                      {blocks.length > 1 && (
                        <IconButton variant="ghost" aria-label="Remove caption block" onClick={() => removeBlock(block.id)}>
                          <Trash2 className="w-4 h-4 text-destructive" aria-hidden="true" />
                        </IconButton>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-xs">Start (s)</Label>
                        <Input type="number" value={block.startTime} onChange={(e) => updateBlock(block.id, 'startTime', parseFloat(e.target.value) || 0)} step={0.1} min={0} />
                      </div>
                      <div>
                        <Label className="text-xs">End (s)</Label>
                        <Input type="number" value={block.endTime} onChange={(e) => updateBlock(block.id, 'endTime', parseFloat(e.target.value) || 0)} step={0.1} min={0} />
                      </div>
                    </div>
                  </div>
                ))}

                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-text-transform`}>Text Transform</Label>
                  <Select value={textTransform} onValueChange={setTextTransform}>
                    <SelectTrigger id={`${baseId}-text-transform`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="uppercase">UPPERCASE</SelectItem>
                      <SelectItem value="lowercase">lowercase</SelectItem>
                      <SelectItem value="capitalize">Capitalize</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              {/* === STYLE TAB === */}
              <TabsContent value="style" className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {STYLE_PRESETS.map((p) => (
                    <Button
                      key={p.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setFontSize(p.fontSize);
                        setTextColor(p.textColor);
                        setOutlineWidth(p.outlineWidth);
                        setBgEnabled(p.bgEnabled);
                        setShadowEnabled(p.shadowEnabled);
                      }}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label>Font Size: {fontSize}px</Label>
                  <Slider value={[fontSize]} onValueChange={([v]) => setFontSize(v)} min={8} max={200} step={2} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-text-color`}>Text Color</Label>
                  <Select value={textColor} onValueChange={setTextColor}>
                    <SelectTrigger id={`${baseId}-text-color`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {COLOR_PRESETS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Outline Width: {outlineWidth}</Label>
                  <Slider value={[outlineWidth]} onValueChange={([v]) => setOutlineWidth(v)} min={0} max={12} step={1} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-outline-color`}>Outline Color</Label>
                  <Select value={outlineColor} onValueChange={setOutlineColor}>
                    <SelectTrigger id={`${baseId}-outline-color`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="black">Black</SelectItem>
                      <SelectItem value="white">White</SelectItem>
                      <SelectItem value="0x001133">Dark Blue</SelectItem>
                      <SelectItem value="0x330000">Dark Red</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-3">
                  <Switch checked={bgEnabled} onCheckedChange={setBgEnabled} />
                  <Label>Background Box</Label>
                </div>
                {bgEnabled && (
                  <div className="grid grid-cols-2 gap-3 pl-4">
                    <div className="space-y-1">
                      <Label htmlFor={`${baseId}-box-color`} className="text-xs">Box Color</Label>
                      <Select value={bgColor} onValueChange={setBgColor}>
                        <SelectTrigger id={`${baseId}-box-color`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="black@0.6">Black 60%</SelectItem>
                          <SelectItem value="black@0.8">Black 80%</SelectItem>
                          <SelectItem value="0x003366@0.6">Blue 60%</SelectItem>
                          <SelectItem value="white@0.5">White 50%</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Box Padding: {bgPadding}</Label>
                      <Slider value={[bgPadding]} onValueChange={([v]) => setBgPadding(v)} min={2} max={30} step={2} />
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <Switch checked={shadowEnabled} onCheckedChange={setShadowEnabled} />
                  <Label>Drop Shadow</Label>
                </div>
                {shadowEnabled && (
                  <div className="grid grid-cols-3 gap-3 pl-4">
                    <div className="space-y-1">
                      <Label className="text-xs">X: {shadowX}</Label>
                      <Slider value={[shadowX]} onValueChange={([v]) => setShadowX(v)} min={0} max={10} step={1} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Y: {shadowY}</Label>
                      <Slider value={[shadowY]} onValueChange={([v]) => setShadowY(v)} min={0} max={10} step={1} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`${baseId}-shadow-color`} className="text-xs">Shadow Color</Label>
                      <Select value={shadowColor} onValueChange={setShadowColor}>
                        <SelectTrigger id={`${baseId}-shadow-color`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="black@0.6">Black 60%</SelectItem>
                          <SelectItem value="black">Black 100%</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* === POSITION TAB === */}
              <TabsContent value="position" className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-position-preset`}>Position Preset</Label>
                  <Select value={position} onValueChange={setPosition}>
                    <SelectTrigger id={`${baseId}-position-preset`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {POSITIONS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                {position === 'custom' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">X Position</Label>
                      <Input type="number" value={customX} onChange={(e) => setCustomX(parseInt(e.target.value, 10) || 0)} min={0} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Y Position</Label>
                      <Input type="number" value={customY} onChange={(e) => setCustomY(parseInt(e.target.value, 10) || 0)} min={0} />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-alignment`}>Alignment</Label>
                  <Select value={alignment} onValueChange={setAlignment}>
                    <SelectTrigger id={`${baseId}-alignment`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="left">Left</SelectItem>
                      <SelectItem value="center">Center</SelectItem>
                      <SelectItem value="right">Right</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              {/* === ANIMATION TAB === */}
              <TabsContent value="animation" className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-entry-anim`}>Entry Animation</Label>
                  <Select value={entryAnim} onValueChange={setEntryAnim}>
                    <SelectTrigger id={`${baseId}-entry-anim`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ANIMATIONS.map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-exit-anim`}>Exit Animation</Label>
                  <Select value={exitAnim} onValueChange={setExitAnim}>
                    <SelectTrigger id={`${baseId}-exit-anim`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="fade-out">Fade Out</SelectItem>
                      <SelectItem value="slide-down">Slide Down</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              {/* === KARAOKE TAB === */}
              <TabsContent value="karaoke" className="space-y-4">
                <div className="flex items-center gap-3">
                  <Switch checked={karaokeEnabled} onCheckedChange={setKaraokeEnabled} />
                  <Label>Karaoke Mode (word-by-word highlight)</Label>
                </div>

                {karaokeEnabled && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor={`${baseId}-active-word-color`}>Active Word Color</Label>
                      <Select value={activeWordColor} onValueChange={setActiveWordColor}>
                        <SelectTrigger id={`${baseId}-active-word-color`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {COLOR_PRESETS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`${baseId}-spoken-color`}>Already-Spoken Color</Label>
                      <Select value={spokenColor} onValueChange={setSpokenColor}>
                        <SelectTrigger id={`${baseId}-spoken-color`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0x888888">Gray</SelectItem>
                          <SelectItem value="white@0.5">White 50%</SelectItem>
                          <SelectItem value="white">White</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      Karaoke mode highlights each word as it's spoken and retains already-spoken words in your chosen accent color.
                    </p>
                  </>
                )}
              </TabsContent>
            </Tabs>

            <Button onClick={handleProcess} disabled={isProcessing} className="w-full mt-6" size="lg">
              <Zap className="w-4 h-4 mr-2" />
              Apply Captions Pro
            </Button>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
