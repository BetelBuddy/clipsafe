import { memo, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useKeyframeStore,
  selectClipKeyframes,
  ANIMATABLE_PROPERTIES,
  type Keyframe,
} from '@/stores/keyframeStore';
import { useEditorStore } from '@/stores/editorStore';
import { IconButton } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Diamond, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Keyframe property editor for the properties panel */
export function KeyframePropertyEditor({ clipId }: { clipId: string }) {
  const clipKeyframes = useKeyframeStore((s) => selectClipKeyframes(s, clipId));
  const selectedKeyframeId = useKeyframeStore((s) =>
    s.selectedKeyframeId && selectClipKeyframes(s, clipId).some((k) => k.id === s.selectedKeyframeId)
      ? s.selectedKeyframeId
      : null,
  );
  const { addKeyframe, removeKeyframe, updateKeyframe, selectKeyframe } = useKeyframeStore(
    useShallow((s) => ({
      addKeyframe: s.addKeyframe,
      removeKeyframe: s.removeKeyframe,
      updateKeyframe: s.updateKeyframe,
      selectKeyframe: s.selectKeyframe,
    })),
  );
  const [selectedProp, setSelectedProp] = useState<string>('opacity');

  const propKeyframes = useMemo(() => 
    clipKeyframes.filter(k => k.property === selectedProp).sort((a, b) => a.time - b.time),
    [clipKeyframes, selectedProp]
  );

  const propDef = ANIMATABLE_PROPERTIES.find(p => p.id === selectedProp);

  const handleAddKeyframe = () => {
    if (!propDef) return;
    const playhead = useEditorStore.getState().playhead;
    // Check if keyframe already exists at this time
    const existing = propKeyframes.find(k => Math.abs(k.time - playhead) < 0.05);
    if (existing) return;

    addKeyframe({
      clipId,
      property: selectedProp,
      time: playhead,
      value: propDef.defaultValue,
      easing: 'ease-in-out',
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold flex items-center gap-1.5">
          <Diamond className="w-3 h-3 text-primary" />
          Keyframes
        </h3>
        <span className="text-3xs text-muted-foreground">{clipKeyframes.length} total</span>
      </div>

      <div className="flex gap-2">
        <Select value={selectedProp} onValueChange={setSelectedProp}>
          <SelectTrigger aria-label="Keyframe property" className="h-7 text-xs flex-1"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ANIMATABLE_PROPERTIES.map(p => (
              <SelectItem key={p.id} value={p.id} className="text-xs">{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <IconButton
          variant="outline"
          className="h-7 w-7"
          onClick={handleAddKeyframe}
          aria-label={`Add ${propDef?.label ?? selectedProp} keyframe at playhead`}
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
        </IconButton>
      </div>

      {/* List of keyframes for selected property */}
      <div className="space-y-1 max-h-40 overflow-y-auto">
        {propKeyframes.length === 0 ? (
          <p className="text-3xs text-muted-foreground text-center py-2">
            No keyframes. Click + to add at playhead.
          </p>
        ) : (
          propKeyframes.map(kf => (
            <KeyframeRow
              key={kf.id}
              kf={kf}
              propDef={propDef!}
              isSelected={kf.id === selectedKeyframeId}
              onSelect={() => selectKeyframe(kf.id)}
              onUpdate={(updates) => updateKeyframe(kf.id, updates)}
              onDelete={() => removeKeyframe(kf.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}

function KeyframeRow({
  kf, propDef, isSelected, onSelect, onUpdate, onDelete,
}: {
  kf: Keyframe;
  propDef: (typeof ANIMATABLE_PROPERTIES)[number];
  isSelected: boolean;
  onSelect: () => void;
  onUpdate: (u: Partial<Keyframe>) => void;
  onDelete: () => void;
}) {
  const labelId = `keyframe-label-${kf.id}`;

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={cn(
        'flex items-center gap-2 px-2 py-1.5 rounded text-3xs transition-colors',
        isSelected ? 'bg-primary/10 border border-primary/30' : 'bg-muted/30 hover:bg-muted/50 border border-transparent',
      )}
    >
      <button
        type="button"
        aria-pressed={isSelected}
        aria-labelledby={labelId}
        onClick={onSelect}
        className="flex items-center gap-1.5 rounded px-0.5 py-0.5 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Diamond className="w-2.5 h-2.5 text-primary flex-shrink-0" aria-hidden="true" />
        <span id={labelId} className="sr-only">
          {`${propDef.label} keyframe at ${kf.time.toFixed(2)}s, value ${kf.value.toFixed(2)}`}
        </span>
        <span aria-hidden="true" className="font-mono text-muted-foreground w-12">
          {kf.time.toFixed(2)}s
        </span>
      </button>
      <div className="flex-1">
        <Slider
          value={[kf.value]}
          onValueChange={([v]) => onUpdate({ value: v })}
          min={propDef.min}
          max={propDef.max}
          step={'step' in propDef ? propDef.step : 1}
          aria-label={`${propDef.label} value at ${kf.time.toFixed(2)}s`}
          className="h-1"
        />
      </div>
      <span className="font-mono w-10 text-right">{kf.value.toFixed(2)}</span>
      <select
        value={kf.easing}
        onChange={(e) => onUpdate({ easing: e.target.value as Keyframe['easing'] })}
        aria-label={`Easing for ${propDef.label} keyframe at ${kf.time.toFixed(2)}s`}
        className="h-5 text-3xs bg-transparent border border-border rounded px-0.5"
      >
        <option value="linear">Lin</option>
        <option value="ease-in">In</option>
        <option value="ease-out">Out</option>
        <option value="ease-in-out">InOut</option>
      </select>
      <IconButton
        variant="ghost"
        className="h-5 w-5"
        aria-label={`Delete ${propDef.label} keyframe at ${kf.time.toFixed(2)}s`}
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
      >
        <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** Diamond markers rendered on timeline clips */
export const ClipKeyframeDiamonds = memo(function ClipKeyframeDiamonds({
  clipId,
  clipStart = 0,
  clipDuration = Infinity,
  zoom,
}: {
  clipId: string;
  clipStart?: number;
  clipDuration?: number;
  zoom: number;
}) {
  const clipKfs = useKeyframeStore((s) => selectClipKeyframes(s, clipId));
  const selectKeyframe = useKeyframeStore((s) => s.selectKeyframe);
  const selectedKeyframeId = useKeyframeStore((s) =>
    s.selectedKeyframeId && selectClipKeyframes(s, clipId).some((k) => k.id === s.selectedKeyframeId)
      ? s.selectedKeyframeId
      : null,
  );

  if (clipKfs.length === 0) return null;

  return (
    <>
      {clipKfs.map(kf => {
        const relTime = kf.time - clipStart;
        if (relTime < 0 || relTime > clipDuration) return null;

        const propLabel = ANIMATABLE_PROPERTIES.find((p) => p.id === kf.property)?.label ?? kf.property;
        const isSelected = kf.id === selectedKeyframeId;
        const label = `${propLabel} keyframe: ${kf.value.toFixed(2)} at ${kf.time.toFixed(2)}s`;

        return (
          <button
            key={kf.id}
            type="button"
            aria-label={label}
            aria-pressed={isSelected}
            className="absolute top-0 bottom-0 flex items-center z-10 cursor-pointer p-0 bg-transparent border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-sm"
            style={{ left: relTime * zoom }}
            onClick={(e) => { e.stopPropagation(); selectKeyframe(kf.id); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
              }
            }}
            title={label}
          >
            <Diamond
              aria-hidden="true"
              className={cn(
                'w-2.5 h-2.5 -translate-x-1/2',
                isSelected ? 'text-primary fill-primary' : 'text-yellow-400 fill-yellow-400/50',
              )}
            />
          </button>
        );
      })}
    </>
  );
});
