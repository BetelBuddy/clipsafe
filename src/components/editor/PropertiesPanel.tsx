import { useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore, DEFAULT_CLIP_TRANSFORM } from '@/stores/editorStore';
import { KeyframePropertyEditor } from './KeyframeTimeline';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { IconButton } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Trash2, Plus, RotateCcw, FlipHorizontal2, FlipVertical2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const CLIP_COLORS = [
  { value: 'hsl(217 91% 60%)', name: 'Blue' },
  { value: 'hsl(262 83% 58%)', name: 'Purple' },
  { value: 'hsl(142 71% 45%)', name: 'Green' },
  { value: 'hsl(38 92% 50%)', name: 'Amber' },
  { value: 'hsl(340 82% 52%)', name: 'Rose' },
  { value: 'hsl(188 86% 43%)', name: 'Cyan' },
];

const AVAILABLE_FILTERS: Array<{
  type: string;
  label: string;
  defaults: Record<string, string | number | boolean>;
}> = [
  { type: 'blur', label: 'Blur', defaults: { intensity: 5 } },
  { type: 'sharpen', label: 'Sharpen', defaults: { intensity: 3 } },
  { type: 'color-adjust', label: 'Color Grade', defaults: { brightness: 0, contrast: 1.15, saturation: 1.1 } },
  { type: 'vignette', label: 'Vignette', defaults: { intensity: 0.5 } },
  { type: 'vintage', label: 'Vintage', defaults: {} },
  { type: 'sepia', label: 'Sepia', defaults: {} },
  { type: 'grayscale', label: 'Black & White', defaults: {} },
  { type: 'hue-shift', label: 'Hue Shift', defaults: { value: 30 } },
  { type: 'fade-in', label: 'Fade In', defaults: { duration: 1 } },
  { type: 'fade-out', label: 'Fade Out', defaults: { duration: 1 } },
  { type: 'denoise', label: 'Denoise', defaults: { strength: 5 } },
  { type: 'pixelate', label: 'Pixelate', defaults: { size: 10 } },
];

export function PropertiesPanel() {
  const baseId = useId();
  const {
    selection, clips, updateClip, updateClipTransform,
    addFilterToClip, removeFilterFromClip, setClipOpacity, setClipVolume, setClipSpeed,
  } = useEditorStore(
    useShallow((s) => ({
      selection: s.selection,
      clips: s.clips,
      updateClip: s.updateClip,
      updateClipTransform: s.updateClipTransform,
      addFilterToClip: s.addFilterToClip,
      removeFilterFromClip: s.removeFilterFromClip,
      setClipOpacity: s.setClipOpacity,
      setClipVolume: s.setClipVolume,
      setClipSpeed: s.setClipSpeed,
    }))
  );
  const [showFilterPicker, setShowFilterPicker] = useState(false);

  const selectedClip = selection.length === 1 ? clips[selection[0]] : null;

  if (!selectedClip) {
    return (
      <div className="h-full flex flex-col bg-card">
        <div className="px-3 py-2 border-b border-border">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Inspector</span>
        </div>
        <div className="flex-1 flex items-center justify-center text-muted-foreground text-xs px-4 text-center">
          {selection.length === 0 ? 'Select a clip on the timeline to inspect transform, audio, filters, and keyframes.' : `${selection.length} clips selected`}
        </div>
      </div>
    );
  }

  const clipId = selectedClip.id;
  const transform = selectedClip.transform || DEFAULT_CLIP_TRANSFORM;

  return (
    <div className="h-full flex flex-col bg-card">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Inspector</span>
        <span className="text-[10px] font-mono text-muted-foreground uppercase">{selectedClip.type || 'clip'}</span>
      </div>

      <div className="flex-1 p-3 overflow-y-auto space-y-4 text-xs">
        {/* Clip Label */}
        <div>
          <Label htmlFor={`${baseId}-label`} className="text-xs font-normal text-muted-foreground block mb-1">Label</Label>
          <Input
            id={`${baseId}-label`}
            value={selectedClip.label}
            onChange={(e) => updateClip(clipId, { label: e.target.value }, false)}
            className="h-7 text-xs"
          />
        </div>

        {/* Text Clip Editor */}
        {selectedClip.type === 'text' && selectedClip.textContent && (
          <div className="space-y-2 p-2.5 rounded-md border border-border bg-muted/20">
            <Label htmlFor={`${baseId}-text`} className="text-[10px] font-semibold uppercase text-muted-foreground block">Text Content</Label>
            <Input
              id={`${baseId}-text`}
              value={selectedClip.textContent.text}
              onChange={(e) =>
                updateClip(
                  clipId,
                  {
                    label: e.target.value.slice(0, 24) || 'Text',
                    textContent: { ...selectedClip.textContent!, text: e.target.value },
                  },
                  false,
                )
              }
              className="h-7 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor={`${baseId}-fontsize`} className="text-[10px] font-normal text-muted-foreground block mb-1">Font Size</Label>
                <Input
                  id={`${baseId}-fontsize`}
                  type="number"
                  value={selectedClip.textContent.fontSize}
                  onChange={(e) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, fontSize: parseInt(e.target.value, 10) || 36 } },
                      false,
                    )
                  }
                  className="h-7 text-xs font-mono"
                />
              </div>
              <div>
                <Label htmlFor={`${baseId}-textcolor`} className="text-[10px] font-normal text-muted-foreground block mb-1">Color</Label>
                <Input
                  id={`${baseId}-textcolor`}
                  type="color"
                  value={selectedClip.textContent.color}
                  onChange={(e) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, color: e.target.value } },
                      false,
                    )
                  }
                  className="h-7 p-0.5"
                />
              </div>
            </div>
          </div>
        )}

        {/* Transform Section */}
        {selectedClip.type !== 'audio' && (
          <div className="space-y-2.5 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">Transform</span>
              <div className="flex items-center gap-1">
                <IconButton
                  variant={transform.flipH ? 'secondary' : 'ghost'}
                  className="h-5 w-5"
                  onClick={() => updateClipTransform(clipId, { flipH: !transform.flipH })}
                  title="Flip Horizontal"
                  aria-label="Flip horizontal"
                  aria-pressed={transform.flipH}
                >
                  <FlipHorizontal2 className="w-3 h-3" aria-hidden="true" />
                </IconButton>
                <IconButton
                  variant={transform.flipV ? 'secondary' : 'ghost'}
                  className="h-5 w-5"
                  onClick={() => updateClipTransform(clipId, { flipV: !transform.flipV })}
                  title="Flip Vertical"
                  aria-label="Flip vertical"
                  aria-pressed={transform.flipV}
                >
                  <FlipVertical2 className="w-3 h-3" aria-hidden="true" />
                </IconButton>
                <IconButton
                  variant="ghost"
                  className="h-5 w-5"
                  onClick={() => updateClipTransform(clipId, { ...DEFAULT_CLIP_TRANSFORM })}
                  title="Reset Transform"
                  aria-label="Reset transform"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                </IconButton>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label id={`${baseId}-posx`} className="text-[10px] font-normal text-muted-foreground block mb-1">Pos X (%): {transform.x}</Label>
                <Slider aria-labelledby={`${baseId}-posx`} aria-valuetext={`${transform.x}%`} value={[transform.x]} onValueChange={([v]) => updateClipTransform(clipId, { x: v })} min={-100} max={100} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-posy`} className="text-[10px] font-normal text-muted-foreground block mb-1">Pos Y (%): {transform.y}</Label>
                <Slider aria-labelledby={`${baseId}-posy`} aria-valuetext={`${transform.y}%`} value={[transform.y]} onValueChange={([v]) => updateClipTransform(clipId, { y: v })} min={-100} max={100} step={1} />
              </div>
            </div>

            <div>
              <Label id={`${baseId}-scale`} className="text-[10px] font-normal text-muted-foreground block mb-1">Scale: {Math.round(transform.scale * 100)}%</Label>
              <Slider aria-labelledby={`${baseId}-scale`} aria-valuetext={`${Math.round(transform.scale * 100)}%`} value={[transform.scale * 100]} onValueChange={([v]) => updateClipTransform(clipId, { scale: v / 100 })} min={10} max={300} step={1} />
            </div>

            <div>
              <Label id={`${baseId}-rotation`} className="text-[10px] font-normal text-muted-foreground block mb-1">Rotation: {transform.rotation}°</Label>
              <Slider aria-labelledby={`${baseId}-rotation`} aria-valuetext={`${transform.rotation} degrees`} value={[transform.rotation]} onValueChange={([v]) => updateClipTransform(clipId, { rotation: v })} min={-180} max={180} step={1} />
            </div>

            <div>
              <Label id={`${baseId}-opacity`} className="text-[10px] font-normal text-muted-foreground block mb-1">Opacity: {Math.round((selectedClip.opacity ?? 1) * 100)}%</Label>
              <Slider aria-labelledby={`${baseId}-opacity`} aria-valuetext={`${Math.round((selectedClip.opacity ?? 1) * 100)}%`} value={[(selectedClip.opacity ?? 1) * 100]} onValueChange={([v]) => setClipOpacity(clipId, v / 100)} min={0} max={100} step={1} />
            </div>
          </div>
        )}

        {/* Timing & Speed */}
        <div className="space-y-2.5 pt-2 border-t border-border/60">
          <span className="text-[10px] font-semibold uppercase text-muted-foreground block">Timing & Speed</span>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={`${baseId}-start`} className="text-[10px] font-normal text-muted-foreground block mb-1">Start (s)</Label>
              <Input
                id={`${baseId}-start`}
                type="number"
                step="0.1"
                value={selectedClip.startOnTimeline.toFixed(2)}
                onChange={(e) => updateClip(clipId, { startOnTimeline: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="h-7 text-xs font-mono"
              />
            </div>
            <div>
              <Label htmlFor={`${baseId}-duration`} className="text-[10px] font-normal text-muted-foreground block mb-1">Duration (s)</Label>
              <Input
                id={`${baseId}-duration`}
                type="number"
                step="0.1"
                value={selectedClip.duration.toFixed(2)}
                onChange={(e) => updateClip(clipId, { duration: Math.max(0.1, parseFloat(e.target.value) || 0.1) })}
                className="h-7 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <Label id={`${baseId}-speed`} className="text-[10px] font-normal text-muted-foreground block mb-1">Speed: {(selectedClip.speed ?? 1).toFixed(2)}×</Label>
            <Slider aria-labelledby={`${baseId}-speed`} aria-valuetext={`${(selectedClip.speed ?? 1).toFixed(2)}x`} value={[(selectedClip.speed ?? 1) * 100]} onValueChange={([v]) => setClipSpeed(clipId, v / 100)} min={25} max={400} step={5} />
          </div>
        </div>

        {/* Audio & Fades */}
        {selectedClip.type !== 'text' && selectedClip.type !== 'image' && (
          <div className="space-y-2.5 pt-2 border-t border-border/60">
            <span className="text-[10px] font-semibold uppercase text-muted-foreground block">Audio & Fades</span>
            <div>
              <Label id={`${baseId}-volume`} className="text-[10px] font-normal text-muted-foreground block mb-1">Volume: {Math.round((selectedClip.volume ?? 1) * 100)}%</Label>
              <Slider aria-labelledby={`${baseId}-volume`} aria-valuetext={`${Math.round((selectedClip.volume ?? 1) * 100)}%`} value={[(selectedClip.volume ?? 1) * 100]} onValueChange={([v]) => setClipVolume(clipId, v / 100)} min={0} max={200} step={1} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label id={`${baseId}-fadein`} className="text-[10px] font-normal text-muted-foreground block mb-1">Fade In: {(selectedClip.fadeIn ?? 0).toFixed(1)}s</Label>
                <Slider aria-labelledby={`${baseId}-fadein`} aria-valuetext={`${(selectedClip.fadeIn ?? 0).toFixed(1)} seconds`} value={[selectedClip.fadeIn ?? 0]} onValueChange={([v]) => updateClip(clipId, { fadeIn: v }, false)} min={0} max={5} step={0.1} />
              </div>
              <div>
                <Label id={`${baseId}-fadeout`} className="text-[10px] font-normal text-muted-foreground block mb-1">Fade Out: {(selectedClip.fadeOut ?? 0).toFixed(1)}s</Label>
                <Slider aria-labelledby={`${baseId}-fadeout`} aria-valuetext={`${(selectedClip.fadeOut ?? 0).toFixed(1)} seconds`} value={[selectedClip.fadeOut ?? 0]} onValueChange={([v]) => updateClip(clipId, { fadeOut: v }, false)} min={0} max={5} step={0.1} />
              </div>
            </div>
          </div>
        )}

        {/* Filter stack */}
        <Collapsible
          open={showFilterPicker}
          onOpenChange={setShowFilterPicker}
          className="space-y-2 pt-2 border-t border-border/60"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase text-muted-foreground">
              Effects ({selectedClip.filters.length})
            </span>
            <CollapsibleTrigger asChild>
              <IconButton
                variant="ghost"
                className="h-5 w-5"
                aria-label="Add filter"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
              </IconButton>
            </CollapsibleTrigger>
          </div>

          <CollapsibleContent className="border border-border rounded-md p-1 bg-muted/20 max-h-32 overflow-y-auto grid grid-cols-2 gap-1">
            {AVAILABLE_FILTERS.map((f) => (
              <button
                key={f.type}
                type="button"
                className="text-left px-2 py-1 text-[10px] hover:bg-accent rounded transition-colors truncate"
                onClick={() => {
                  addFilterToClip(clipId, { id: crypto.randomUUID(), type: f.type, label: f.label, params: { ...f.defaults } });
                  setShowFilterPicker(false);
                }}
              >
                {f.label}
              </button>
            ))}
          </CollapsibleContent>

          {selectedClip.filters.length === 0 ? (
            <div className="text-muted-foreground text-[10px] text-center py-1">No effects applied</div>
          ) : (
            <div className="space-y-1">
              {selectedClip.filters.map((f) => (
                <div key={f.id} className="flex items-center gap-1.5 bg-muted/40 rounded px-2 py-1">
                  <span className="flex-1 text-[10px] font-medium truncate">{f.label || f.type}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${f.label || f.type} filter`}
                    onClick={() => removeFilterFromClip(clipId, f.id)}
                    className="text-destructive hover:opacity-80"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Collapsible>

        {/* Keyframes */}
        <div className="pt-2 border-t border-border/60">
          <KeyframePropertyEditor clipId={clipId} />
        </div>

        {/* Clip color */}
        <div className="pt-2 border-t border-border/60">
          <span id={`${baseId}-color`} className="text-[10px] font-semibold uppercase text-muted-foreground block mb-1.5">Clip Color</span>
          <ToggleGroup
            type="single"
            variant="unstyled"
            size="none"
            value={selectedClip.color}
            onValueChange={(v) => {
              if (v) updateClip(clipId, { color: v }, false);
            }}
            aria-labelledby={`${baseId}-color`}
            className="justify-start gap-1.5"
          >
            {CLIP_COLORS.map((c) => (
              <ToggleGroupItem
                key={c.value}
                value={c.value}
                aria-label={`Set clip color to ${c.name}`}
                className={cn('w-4 h-4 rounded-full border-2 transition-transform', selectedClip.color === c.value ? 'border-foreground scale-125' : 'border-transparent')}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </ToggleGroup>
        </div>
      </div>
    </div>
  );
}
