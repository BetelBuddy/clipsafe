import { useState, useCallback, useRef } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import { buildDrawtextFilter } from '@/lib/ffmpegHelpers';
import { sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';
import { parseSubtitlesRobust, serializeSrtCues } from '@/lib/standaloneToolBuilders';
import { FileDropZone } from '@/components/FileDropZone';
import { DownloadOutput } from '@/components/DownloadOutput';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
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
  const { file, fileUrl, isProcessing, outputUrl } = useVideoStore();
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

  const getPositionXY = () => {
    const safeCustomX = sanitizeNumber(customX, 50, 0, 10000);
    const safeCustomY = sanitizeNumber(customY, 50, 0, 10000);
    const alignedX =
      alignment === 'left' ? '24' : alignment === 'right' ? 'w-text_w-24' : '(w-text_w)/2';
    const posMap: Record<string, { x: string; y: string }> = {
      'top-center': { x: alignedX, y: '40' },
      'center': { x: alignedX, y: '(h-text_h)/2' },
      'bottom-center': { x: alignedX, y: 'h-text_h-40' },
      'top-left': { x: '20', y: '40' },
      'bottom-right': { x: 'w-text_w-20', y: 'h-text_h-40' },
      'custom': { x: String(safeCustomX), y: String(safeCustomY) },
    };
    return posMap[position] || posMap['bottom-center'];
  };

  const transformText = (raw: string) => {
    if (textTransform === 'uppercase') return raw.toUpperCase();
    if (textTransform === 'lowercase') return raw.toLowerCase();
    if (textTransform === 'capitalize') return raw.replace(/\b\w/g, (c) => c.toUpperCase());
    return raw;
  };

  const buildFilter = () => {
    const filters: string[] = [];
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
    const basePos = getPositionXY();

    for (const block of blocks) {
      const text = transformText(block.text);
      const safeStart = sanitizeNumber(block.startTime, 0, 0, 86400);
      const safeEnd = sanitizeNumber(block.endTime, safeStart, safeStart, 86400);
      const dur = Math.max(0.2, safeEnd - safeStart);

      if (karaokeEnabled) {
        const words = text.trim().split(/\s+/).filter(Boolean);
        const step = dur / Math.max(1, words.length);
        words.forEach((word, idx) => {
          const st = (safeStart + idx * step).toFixed(2);
          const en = (safeStart + (idx + 1) * step).toFixed(2);
          filters.push(
            buildDrawtextFilter({
              text: word,
              fontSize: safeFontSize,
              fontColor: safeActiveWordColor,
              borderW: safeOutlineWidth,
              borderColor: safeOutlineColor,
              box: bgEnabled,
              boxColor: safeBgColor,
              boxBorderW: safeBgPadding,
              shadowX: shadowEnabled ? safeShadowX : undefined,
              shadowY: shadowEnabled ? safeShadowY : undefined,
              shadowColor: shadowEnabled ? safeShadowColor : undefined,
              x: basePos.x,
              y: basePos.y,
              enable: `between(t,${st},${en})`,
            })
          );
          if (idx < words.length - 1) {
            filters.push(
              buildDrawtextFilter({
                text: word,
                fontSize: safeFontSize,
                fontColor: safeSpokenColor,
                borderW: safeOutlineWidth,
                borderColor: safeOutlineColor,
                x: basePos.x,
                y: `${basePos.y}-${Math.round(safeFontSize * 1.15)}`,
                enable: `between(t,${en},${safeEnd.toFixed(2)})`,
              })
            );
          }
        });
        continue;
      }

      if (entryAnim === 'typewriter' && text.length > 1) {
        const chars = Array.from(text);
        const step = Math.min(0.08, dur / Math.max(1, chars.length));
        chars.forEach((_, idx) => {
          const prefix = chars.slice(0, idx + 1).join('');
          const st = (safeStart + idx * step).toFixed(2);
          const en = idx === chars.length - 1 ? safeEnd.toFixed(2) : (safeStart + (idx + 1) * step).toFixed(2);
          filters.push(
            buildDrawtextFilter({
              text: prefix,
              fontSize: safeFontSize,
              fontColor: safeTextColor,
              borderW: safeOutlineWidth,
              borderColor: safeOutlineColor,
              box: bgEnabled,
              boxColor: safeBgColor,
              boxBorderW: safeBgPadding,
              shadowX: shadowEnabled ? safeShadowX : undefined,
              shadowY: shadowEnabled ? safeShadowY : undefined,
              shadowColor: shadowEnabled ? safeShadowColor : undefined,
              x: basePos.x,
              y: basePos.y,
              enable: `between(t,${st},${en})`,
            })
          );
        });
        continue;
      }

      let x = basePos.x;
      let y = basePos.y;
      let alpha: string | undefined;

      if (entryAnim === 'fade-in' && exitAnim === 'fade-out') {
        const fadeOutStart = Math.max(safeStart, safeEnd - 0.4);
        alpha = `if(lt(t,${safeStart + 0.4}),(t-${safeStart})/0.4,if(gt(t,${fadeOutStart}),(${safeEnd}-t)/0.4,1))`;
      } else if (entryAnim === 'fade-in') {
        alpha = `if(lt(t,${safeStart}),0,if(lt(t,${safeStart + 0.5}),(t-${safeStart})/0.5,1))`;
      } else if (exitAnim === 'fade-out') {
        const fadeOutStart = Math.max(safeStart, safeEnd - 0.5);
        alpha = `if(gt(t,${fadeOutStart}),max(0,(${safeEnd}-t)/0.5),1)`;
      }

      if (entryAnim === 'slide-up') {
        y = `max(${basePos.y},h-(t-${safeStart})*400)`;
      } else if (entryAnim === 'slide-left') {
        x = `max(${basePos.x},w-(t-${safeStart})*600)`;
      } else if (entryAnim === 'pop') {
        y = `if(lt(t,${safeStart + 0.15}),${basePos.y}-12,${basePos.y})`;
      }

      if (exitAnim === 'slide-down') {
        const slideStart = Math.max(safeStart, safeEnd - 0.4);
        y = `if(gt(t,${slideStart}),${basePos.y}+(t-${slideStart})*400,${y})`;
      }

      filters.push(
        buildDrawtextFilter({
          text,
          fontSize: safeFontSize,
          fontColor: safeTextColor,
          borderW: safeOutlineWidth,
          borderColor: safeOutlineColor,
          box: bgEnabled,
          boxColor: safeBgColor,
          boxBorderW: safeBgPadding,
          shadowX: shadowEnabled ? safeShadowX : undefined,
          shadowY: shadowEnabled ? safeShadowY : undefined,
          shadowColor: shadowEnabled ? safeShadowColor : undefined,
          x,
          y,
          alpha,
          enable: `between(t,${safeStart},${safeEnd})`,
        })
      );
    }

    return filters.join(',');
  };

  const handleProcess = async () => {
    if (!file || blocks.length === 0) return;
    const vf = buildFilter();
    const outName = 'captions_pro.mp4';
    await runFFmpegCommand(
      file,
      [
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', vf,
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart',
        '-y', outName,
      ],
      outName,
      { label: 'Rendering Captions Pro...' }
    );
  };

  const activeBlock = blocks.find((b) => currentTime >= b.startTime && currentTime <= b.endTime) ?? blocks[0];
  const previewColorCss = COLOR_PRESETS.find((c) => c.value === textColor)?.css ?? '#ffffff';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Captions Pro</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Comprehensive caption studio — typography, colors, position, animations, karaoke, and SRT/VTT import.
        </p>
      </div>

      {!file && <FileDropZone />}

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
                  <Label>Text Transform</Label>
                  <Select value={textTransform} onValueChange={setTextTransform}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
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
                  <Label>Text Color</Label>
                  <Select value={textColor} onValueChange={setTextColor}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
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
                  <Label>Outline Color</Label>
                  <Select value={outlineColor} onValueChange={setOutlineColor}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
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
                      <Label className="text-xs">Box Color</Label>
                      <Select value={bgColor} onValueChange={setBgColor}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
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
                      <Label className="text-xs">Shadow Color</Label>
                      <Select value={shadowColor} onValueChange={setShadowColor}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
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
                  <Label>Position Preset</Label>
                  <Select value={position} onValueChange={setPosition}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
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
                  <Label>Alignment</Label>
                  <Select value={alignment} onValueChange={setAlignment}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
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
                  <Label>Entry Animation</Label>
                  <Select value={entryAnim} onValueChange={setEntryAnim}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ANIMATIONS.map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Exit Animation</Label>
                  <Select value={exitAnim} onValueChange={setExitAnim}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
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
                      <Label>Active Word Color</Label>
                      <Select value={activeWordColor} onValueChange={setActiveWordColor}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {COLOR_PRESETS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Already-Spoken Color</Label>
                      <Select value={spokenColor} onValueChange={setSpokenColor}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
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

      <ProcessingOverlay />
      {outputUrl && <DownloadOutput />}
    </div>
  );
}
