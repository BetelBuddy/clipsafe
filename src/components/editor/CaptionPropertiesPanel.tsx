import { type CaptionStyle, DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Badge } from '@/components/ui/badge';
import {
  buildCaptionOverlayStyles,
  CAPTION_STYLE_PRESETS,
  type CaptionStylePresetId,
} from '@/lib/captionStyleEngine';
import {
  autoFixSubtitleTiming,
  exportSubtitlesToSrt,
  exportSubtitlesToVtt,
  validateSubtitleCues,
  type SubtitleCue,
} from '@/lib/subtitleTimingEngine';
import { toSafeBlobUrl } from '@/lib/videoStoreLoader';
import { useCaptionsStore } from '@/stores/captionsStore';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button, IconButton } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { X, RotateCcw, Type, Palette, Move, Sparkles } from 'lucide-react';
import { useId, useMemo, useState } from 'react';

interface Props {
  style: CaptionStyle;
  onChange: (s: CaptionStyle) => void;
  onClose: () => void;
  cues?: readonly SubtitleCue[];
  onCuesChange?: (cues: readonly SubtitleCue[]) => void;
}

const FONT_OPTIONS = [
  { label: 'Sans Serif', value: 'sans-serif' },
  { label: 'Serif', value: 'serif' },
  { label: 'Monospace', value: 'monospace' },
  { label: 'Impact', value: 'Impact, sans-serif' },
  { label: 'Comic Sans', value: '"Comic Sans MS", cursive' },
  { label: 'Arial Black', value: '"Arial Black", sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
];

const POSITION_PRESETS = [
  { label: 'Top Center', x: 50, y: 10 },
  { label: 'Center', x: 50, y: 50 },
  { label: 'Bottom Center', x: 50, y: 85 },
  { label: 'Top Left', x: 15, y: 10 },
  { label: 'Top Right', x: 85, y: 10 },
  { label: 'Bottom Left', x: 15, y: 90 },
  { label: 'Bottom Right', x: 85, y: 90 },
];

const STYLE_PRESETS = [
  { label: 'YouTube', style: { fontSize: 32, color: '#ffffff', outlineWidth: 3, outlineColor: '#000000', bgOpacity: 0, fontWeight: 700, activeWordColor: '#facc15' } },
  { label: 'TikTok', style: { fontSize: 36, color: '#ffffff', outlineWidth: 4, outlineColor: '#000000', bgOpacity: 0.3, bgColor: '#000000', fontWeight: 800, activeWordColor: '#22d3ee', uppercase: true } },
  { label: 'News', style: { fontSize: 24, color: '#ffffff', outlineWidth: 0, bgOpacity: 0.85, bgColor: '#003366', fontWeight: 600, activeWordColor: '#fbbf24', y: 88 } },
  { label: 'Minimal', style: { fontSize: 22, color: '#ffffff', outlineWidth: 1, outlineColor: '#000000', bgOpacity: 0, fontWeight: 400, activeWordColor: '#ffffff' } },
  { label: 'Neon', style: { fontSize: 34, color: '#00ff88', outlineWidth: 0, bgOpacity: 0, fontWeight: 700, shadowBlur: 20, shadowColor: '#00ff88', activeWordColor: '#ff00ff' } },
  { label: 'Cinematic', style: { fontSize: 28, color: '#f5f5dc', outlineWidth: 0, bgOpacity: 0, fontWeight: 300, letterSpacing: 3, fontFamily: 'Georgia, serif', activeWordColor: '#fbbf24' } },
];

type Section = 'typography' | 'colors' | 'position' | 'effects';

export function CaptionPropertiesPanel({ style, onChange, onClose, cues, onCuesChange }: Props) {
  const baseId = useId();
  const [activeSection, setActiveSection] = useState<Section>('typography');
  const [activeBurnInPresetId, setActiveBurnInPresetId] =
    useState<CaptionStylePresetId>('hormozi-bold-pop');
  const storeSegments = useCaptionsStore((s) => s.segments);
  const [fixedOverride, setFixedOverride] = useState<{
    source: readonly SubtitleCue[];
    fixed: readonly SubtitleCue[];
  } | null>(null);
  const [qcActionMessage, setQcActionMessage] = useState<string | null>(null);
  const update = (partial: Partial<CaptionStyle>) => onChange({ ...style, ...partial });

  const sourceCues = useMemo<readonly SubtitleCue[]>(() => {
    if (cues) return cues;
    return storeSegments.map((seg, idx) => ({
      id: seg.id || `seg-${idx + 1}`,
      startTime: seg.start,
      endTime: seg.end,
      text: seg.words
        .filter((w) => !w.deleted)
        .map((w) => w.text)
        .join(' '),
    }));
  }, [cues, storeSegments]);

  const activeCues =
    fixedOverride && fixedOverride.source === sourceCues ? fixedOverride.fixed : sourceCues;

  const qcReport = useMemo(() => validateSubtitleCues(activeCues), [activeCues]);

  const handleAutoFixTiming = () => {
    const fixed = autoFixSubtitleTiming(activeCues);
    const nextReport = validateSubtitleCues(fixed);
    setFixedOverride({ source: sourceCues, fixed });
    onCuesChange?.(fixed);

    if (!cues && storeSegments.length > 0) {
      const fixedById = new Map(fixed.map((cue) => [cue.id, cue]));
      const updatedSegments = storeSegments.map((seg, idx) => {
        const key = seg.id || `seg-${idx + 1}`;
        const match = fixedById.get(key);
        return match ? { ...seg, start: match.startTime, end: match.endTime } : seg;
      });
      const currentClipId = useCaptionsStore.getState().sourceClipId ?? '';
      useCaptionsStore.getState().setSegments(updatedSegments, currentClipId);
    }

    const cueNoun = fixed.length === 1 ? 'cue' : 'cues';
    setQcActionMessage(`Auto-fixed ${fixed.length} ${cueNoun} · ${nextReport.summary}`);
  };

  const handleExportSubtitles = (format: 'srt' | 'vtt') => {
    const content =
      format === 'srt' ? exportSubtitlesToSrt(activeCues) : exportSubtitlesToVtt(activeCues);
    const mimeType = format === 'srt' ? 'text/plain;charset=utf-8' : 'text/vtt;charset=utf-8';
    const filename = format === 'srt' ? 'subtitles.srt' : 'subtitles.vtt';

    if (typeof window !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([content], { type: mimeType });
      const rawUrl = URL.createObjectURL(blob);
      const safeUrl = toSafeBlobUrl(rawUrl);
      if (safeUrl) {
        const anchor = document.createElement('a');
        anchor.href = safeUrl;
        anchor.download = filename;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      setTimeout(() => URL.revokeObjectURL(rawUrl), 1000);
    }

    const label = format === 'srt' ? 'SRT' : 'VTT';
    const cueNoun = activeCues.length === 1 ? 'cue' : 'cues';
    setQcActionMessage(`Exported ${label} (${activeCues.length} ${cueNoun}, ${content.length} B)`);
  };

  const burnInOverlaySpec = useMemo(
    () =>
      buildCaptionOverlayStyles(activeBurnInPresetId, {
        fontSizePx: style.fontSize,
        activeWordColor: style.activeWordColor,
      }),
    [activeBurnInPresetId, style.fontSize, style.activeWordColor],
  );

  const sections: { id: Section; label: string; icon: React.ReactNode }[] = [
    { id: 'typography', label: 'Type', icon: <Type className="w-3 h-3" /> },
    { id: 'colors', label: 'Colors', icon: <Palette className="w-3 h-3" /> },
    { id: 'position', label: 'Position', icon: <Move className="w-3 h-3" /> },
    { id: 'effects', label: 'Effects', icon: <Sparkles className="w-3 h-3" /> },
  ];

  return (
    <VStack gap={0} className="h-full bg-card">
      {/* Header */}
      <HStack align="center" gap={2} className="h-8 border-b border-border px-3 flex-shrink-0">
        <Type className="w-3.5 h-3.5 text-primary" />
        <Text as="span" weight="medium" className="text-xs">
          Caption Style
        </Text>
        <div className="flex-1" />
        <IconButton variant="ghost" className="h-5 w-5" onClick={() => onChange(DEFAULT_CAPTION_STYLE)} title="Reset" aria-label="Reset caption style">
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
        </IconButton>
        <IconButton variant="ghost" className="h-5 w-5" onClick={onClose} aria-label="Close caption properties">
          <X className="w-3 h-3" aria-hidden="true" />
        </IconButton>
      </HStack>

      {/* Burn-In Karaoke Caption Style Engine */}
      <VStack gap={1.5} className="border-b border-border px-2 py-1.5">
        <Text as="div" weight="medium" color="secondary" className="text-3xs">
          Burn-In Caption Style
        </Text>
        <div
          role="group"
          aria-label="Burn-In Caption Style Presets"
          className="grid grid-cols-2 gap-1"
        >
          {CAPTION_STYLE_PRESETS.map((preset) => {
            const pressed = activeBurnInPresetId === preset.id;
            return (
              <Button
                key={preset.id}
                type="button"
                variant={pressed ? 'default' : 'outline'}
                size="sm"
                data-testid={`caption-burnin-preset-${preset.id}`}
                aria-pressed={pressed}
                title={preset.description}
                className="h-6 text-3xs px-2 justify-start truncate"
                onClick={() => {
                  setActiveBurnInPresetId(preset.id);
                  update(preset.stylePatch);
                }}
              >
                <span
                  aria-hidden="true"
                  className="inline-block w-2 h-2 rounded-full mr-1.5 shrink-0 border border-border"
                  style={{ backgroundColor: preset.activeWordColor }}
                />
                <span className="truncate">{preset.name}</span>
              </Button>
            );
          })}
        </div>
        <Text
          as="div"
          role="status"
          aria-live="polite"
          data-testid="caption-burnin-status"
          color="secondary"
          className="text-3xs font-mono truncate"
        >
          {burnInOverlaySpec.summary}
        </Text>
      </VStack>

      {/* Subtitle QC & Auto-Timing */}
      <VStack
        data-testid="subtitle-qc-panel"
        gap={1.5}
        className="border-b border-border px-2 py-1.5"
      >
        <HStack align="center" justify="between" gap={1}>
          <Text as="span" weight="medium" color="secondary" className="text-3xs">
            Subtitle QC &amp; Auto-Timing
          </Text>
          <Badge
            variant="outline"
            data-testid="subtitle-qc-badge"
            className={
              qcReport.ok
                ? 'rounded px-1.5 py-0.5 text-3xs font-mono bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'rounded px-1.5 py-0.5 text-3xs font-mono bg-amber-500/15 text-amber-400 border-amber-500/30'
            }
          >
            {qcReport.ok
              ? 'Passed'
              : `${qcReport.issues.length} ${qcReport.issues.length === 1 ? 'issue' : 'issues'}`}
          </Badge>
        </HStack>
        <HStack wrap="wrap" gap={1}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="subtitle-qc-autofix"
            className="h-6 text-3xs px-2"
            onClick={handleAutoFixTiming}
          >
            Auto-Fix Timing
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="subtitle-qc-export-srt"
            className="h-6 text-3xs px-2"
            onClick={() => handleExportSubtitles('srt')}
          >
            Export SRT
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="subtitle-qc-export-vtt"
            className="h-6 text-3xs px-2"
            onClick={() => handleExportSubtitles('vtt')}
          >
            Export VTT
          </Button>
        </HStack>
        <Text
          as="div"
          role="status"
          aria-live="polite"
          data-testid="subtitle-qc-status"
          color="secondary"
          className="text-3xs font-mono truncate"
        >
          {qcActionMessage ?? qcReport.summary}
        </Text>
      </VStack>

      {/* Presets */}
      <VStack gap={1} className="border-b border-border px-2 py-1.5">
        <Text as="div" color="secondary" className="text-3xs">
          Presets
        </Text>
        <HStack wrap="wrap" gap={1}>
          {STYLE_PRESETS.map((p) => (
            <Button
              key={p.label}
              variant="outline"
              size="sm"
              className="h-5 text-3xs px-2"
              onClick={() => update(p.style as Partial<CaptionStyle>)}
            >
              {p.label}
            </Button>
          ))}
        </HStack>
      </VStack>

      {/* Section tabs & content */}
      <Tabs
        value={activeSection}
        onValueChange={(v) => setActiveSection(v as Section)}
        className="flex-1 flex flex-col min-h-0"
      >
        <TabsList className="w-full justify-start h-auto rounded-none bg-transparent border-b border-border flex px-1 py-0">
          {sections.map((s) => (
            <TabsTrigger
              key={s.id}
              value={s.id}
              className="flex items-center gap-1 px-2 py-1.5 text-3xs rounded-none border-b-2 border-transparent text-muted-foreground hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none transition-colors"
            >
              {s.icon} {s.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <ScrollArea className="flex-1">
          <div className="p-3">
            <TabsContent value="typography" className="mt-0 space-y-3">
              <div>
                <Label htmlFor={`${baseId}-font-family`} className="text-3xs font-normal text-muted-foreground block mb-1">Font Family</Label>
                <Select value={style.fontFamily} onValueChange={(v) => update({ fontFamily: v })}>
                  <SelectTrigger id={`${baseId}-font-family`} className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FONT_OPTIONS.map((f) => (
                      <SelectItem key={f.value} value={f.value} className="text-xs" style={{ fontFamily: f.value }}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label id={`${baseId}-font-size`} className="text-3xs font-normal text-muted-foreground block mb-1">Font Size: {style.fontSize}px</Label>
                <Slider aria-labelledby={`${baseId}-font-size`} aria-valuetext={`${style.fontSize}px`} value={[style.fontSize]} onValueChange={([v]) => update({ fontSize: v })} min={12} max={120} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-font-weight`} className="text-3xs font-normal text-muted-foreground block mb-1">Font Weight: {style.fontWeight}</Label>
                <Slider aria-labelledby={`${baseId}-font-weight`} aria-valuetext={`${style.fontWeight}`} value={[style.fontWeight]} onValueChange={([v]) => update({ fontWeight: v })} min={100} max={900} step={100} />
              </div>
              <div>
                <Label id={`${baseId}-letter-spacing`} className="text-3xs font-normal text-muted-foreground block mb-1">Letter Spacing: {style.letterSpacing}px</Label>
                <Slider aria-labelledby={`${baseId}-letter-spacing`} aria-valuetext={`${style.letterSpacing}px`} value={[style.letterSpacing]} onValueChange={([v]) => update({ letterSpacing: v })} min={-2} max={10} step={0.5} />
              </div>
              <div>
                <Label id={`${baseId}-line-height`} className="text-3xs font-normal text-muted-foreground block mb-1">Line Height: {style.lineHeight}</Label>
                <Slider aria-labelledby={`${baseId}-line-height`} aria-valuetext={`${style.lineHeight}`} value={[style.lineHeight * 10]} onValueChange={([v]) => update({ lineHeight: v / 10 })} min={8} max={25} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-max-words`} className="text-3xs font-normal text-muted-foreground block mb-1">Max Words Visible: {style.maxWords}</Label>
                <Slider aria-labelledby={`${baseId}-max-words`} aria-valuetext={`${style.maxWords}`} value={[style.maxWords]} onValueChange={([v]) => update({ maxWords: v })} min={3} max={20} step={1} />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor={`${baseId}-uppercase`} className="text-3xs font-normal text-muted-foreground">Uppercase</Label>
                <Switch id={`${baseId}-uppercase`} checked={style.uppercase} onCheckedChange={(v) => update({ uppercase: v })} />
              </div>
            </TabsContent>

            <TabsContent value="colors" className="mt-0 space-y-3">
              <div>
                <Label htmlFor={`${baseId}-active-word-color`} className="text-3xs font-normal text-muted-foreground block mb-1">Active Word Color (spoken now)</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Active word color picker" value={style.activeWordColor} onChange={(e) => update({ activeWordColor: e.target.value })} className="w-8 h-6 rounded border border-control-border cursor-pointer" />
                  <Input id={`${baseId}-active-word-color`} value={style.activeWordColor} onChange={(e) => update({ activeWordColor: e.target.value })} className="h-6 text-3xs font-mono flex-1" />
                </div>
              </div>
              <div>
                <Label htmlFor={`${baseId}-spoken-word-color`} className="text-3xs font-normal text-muted-foreground block mb-1">Spoken Words Color</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Spoken words color picker" value={style.spokenWordColor} onChange={(e) => update({ spokenWordColor: e.target.value })} className="w-8 h-6 rounded border border-control-border cursor-pointer" />
                  <Input id={`${baseId}-spoken-word-color`} value={style.spokenWordColor} onChange={(e) => update({ spokenWordColor: e.target.value })} className="h-6 text-3xs font-mono flex-1" />
                </div>
              </div>
              <div>
                <Label htmlFor={`${baseId}-upcoming-word-color`} className="text-3xs font-normal text-muted-foreground block mb-1">Upcoming Words Color</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Upcoming words color picker" value={style.upcomingWordColor} onChange={(e) => update({ upcomingWordColor: e.target.value })} className="w-8 h-6 rounded border border-control-border cursor-pointer" />
                  <Input id={`${baseId}-upcoming-word-color`} value={style.upcomingWordColor} onChange={(e) => update({ upcomingWordColor: e.target.value })} className="h-6 text-3xs font-mono flex-1" />
                </div>
              </div>
              <div>
                <Label htmlFor={`${baseId}-bg-color`} className="text-3xs font-normal text-muted-foreground block mb-1">Background Color</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Background color picker" value={style.bgColor} onChange={(e) => update({ bgColor: e.target.value })} className="w-8 h-6 rounded border border-control-border cursor-pointer" />
                  <Input id={`${baseId}-bg-color`} value={style.bgColor} onChange={(e) => update({ bgColor: e.target.value })} className="h-6 text-3xs font-mono flex-1" />
                </div>
              </div>
              <div>
                <Label id={`${baseId}-bg-opacity`} className="text-3xs font-normal text-muted-foreground block mb-1">Background Opacity: {Math.round(style.bgOpacity * 100)}%</Label>
                <Slider aria-labelledby={`${baseId}-bg-opacity`} aria-valuetext={`${Math.round(style.bgOpacity * 100)}%`} value={[style.bgOpacity * 100]} onValueChange={([v]) => update({ bgOpacity: v / 100 })} min={0} max={100} step={1} />
              </div>
              <div>
                <Label htmlFor={`${baseId}-outline-color`} className="text-3xs font-normal text-muted-foreground block mb-1">Outline Color</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Outline color picker" value={style.outlineColor} onChange={(e) => update({ outlineColor: e.target.value })} className="w-8 h-6 rounded border border-control-border cursor-pointer" />
                  <Input id={`${baseId}-outline-color`} value={style.outlineColor} onChange={(e) => update({ outlineColor: e.target.value })} className="h-6 text-3xs font-mono flex-1" />
                </div>
              </div>
              <div>
                <Label id={`${baseId}-outline-width`} className="text-3xs font-normal text-muted-foreground block mb-1">Outline Width: {style.outlineWidth}px</Label>
                <Slider aria-labelledby={`${baseId}-outline-width`} aria-valuetext={`${style.outlineWidth}px`} value={[style.outlineWidth]} onValueChange={([v]) => update({ outlineWidth: v })} min={0} max={8} step={0.5} />
              </div>
            </TabsContent>

            <TabsContent value="position" className="mt-0 space-y-3">
              <div>
                <span className="text-3xs text-muted-foreground block mb-1">Position Presets</span>
                <div className="grid grid-cols-3 gap-1">
                  {POSITION_PRESETS.map((p) => (
                    <Button
                      key={p.label}
                      variant="outline"
                      size="sm"
                      className="h-6 text-3xs"
                      onClick={() => update({ x: p.x, y: p.y })}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div>
                <Label id={`${baseId}-x-pos`} className="text-3xs font-normal text-muted-foreground block mb-1">X Position: {style.x.toFixed(0)}%</Label>
                <Slider aria-labelledby={`${baseId}-x-pos`} aria-valuetext={`${style.x.toFixed(0)}%`} value={[style.x]} onValueChange={([v]) => update({ x: v })} min={5} max={95} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-y-pos`} className="text-3xs font-normal text-muted-foreground block mb-1">Y Position: {style.y.toFixed(0)}%</Label>
                <Slider aria-labelledby={`${baseId}-y-pos`} aria-valuetext={`${style.y.toFixed(0)}%`} value={[style.y]} onValueChange={([v]) => update({ y: v })} min={5} max={95} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-padding`} className="text-3xs font-normal text-muted-foreground block mb-1">Padding: {style.padding}px</Label>
                <Slider aria-labelledby={`${baseId}-padding`} aria-valuetext={`${style.padding}px`} value={[style.padding]} onValueChange={([v]) => update({ padding: v })} min={0} max={24} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-border-radius`} className="text-3xs font-normal text-muted-foreground block mb-1">Border Radius: {style.borderRadius}px</Label>
                <Slider aria-labelledby={`${baseId}-border-radius`} aria-valuetext={`${style.borderRadius}px`} value={[style.borderRadius]} onValueChange={([v]) => update({ borderRadius: v })} min={0} max={20} step={1} />
              </div>
            </TabsContent>

            <TabsContent value="effects" className="mt-0 space-y-3">
              <div>
                <Label htmlFor={`${baseId}-shadow-color`} className="text-3xs font-normal text-muted-foreground block mb-1">Shadow Color</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Shadow color picker" value={style.shadowColor} onChange={(e) => update({ shadowColor: e.target.value })} className="w-8 h-6 rounded border border-control-border cursor-pointer" />
                  <Input id={`${baseId}-shadow-color`} value={style.shadowColor} onChange={(e) => update({ shadowColor: e.target.value })} className="h-6 text-3xs font-mono flex-1" />
                </div>
              </div>
              <div>
                <Label id={`${baseId}-shadow-blur`} className="text-3xs font-normal text-muted-foreground block mb-1">Shadow Blur: {style.shadowBlur}px</Label>
                <Slider aria-labelledby={`${baseId}-shadow-blur`} aria-valuetext={`${style.shadowBlur}px`} value={[style.shadowBlur]} onValueChange={([v]) => update({ shadowBlur: v })} min={0} max={30} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-shadow-x`} className="text-3xs font-normal text-muted-foreground block mb-1">Shadow X: {style.shadowX}px</Label>
                <Slider aria-labelledby={`${baseId}-shadow-x`} aria-valuetext={`${style.shadowX}px`} value={[style.shadowX]} onValueChange={([v]) => update({ shadowX: v })} min={-10} max={10} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-shadow-y`} className="text-3xs font-normal text-muted-foreground block mb-1">Shadow Y: {style.shadowY}px</Label>
                <Slider aria-labelledby={`${baseId}-shadow-y`} aria-valuetext={`${style.shadowY}px`} value={[style.shadowY]} onValueChange={([v]) => update({ shadowY: v })} min={-10} max={10} step={1} />
              </div>
              <div>
                <Label htmlFor={`${baseId}-animation`} className="text-3xs font-normal text-muted-foreground block mb-1">Animation</Label>
                <Select value={style.animation} onValueChange={(v: CaptionStyle['animation']) => update({ animation: v })}>
                  <SelectTrigger id={`${baseId}-animation`} className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">None</SelectItem>
                    <SelectItem value="fade" className="text-xs">Fade</SelectItem>
                    <SelectItem value="slide-up" className="text-xs">Slide Up</SelectItem>
                    <SelectItem value="pop" className="text-xs">Pop/Scale</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </TabsContent>
          </div>
        </ScrollArea>
      </Tabs>
    </VStack>
  );
}
