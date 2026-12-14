import { useState, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown } from 'lucide-react';
import { useCaptionsStore, type CaptionWord } from '@/stores/captionsStore';
import { useEditorStore } from '@/stores/editorStore';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type CaptionStyle } from '@/lib/captionStyles';

// Moved to src/lib/captionStyles.ts to avoid Fast Refresh warnings

interface CaptionOverlayProps {
  captionStyle: CaptionStyle;
  onStyleChange: (style: CaptionStyle) => void;
  onCaptionClick: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const clampPercent = (value: number) => Math.max(5, Math.min(95, Number(value.toFixed(1))));

export function CaptionOverlay({ captionStyle, onStyleChange, onCaptionClick, containerRef }: CaptionOverlayProps) {
  const segments = useCaptionsStore((s) => s.segments);
  const playhead = useEditorStore((s) => s.playhead);
  const announce = useEditorStore((s) => s.announce);
  const [dragging, setDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isSelected, setIsSelected] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, sx: 0, sy: 0 });

  const nudgePosition = useCallback(
    (dx: number, dy: number) => {
      const nextX = clampPercent(captionStyle.x + dx);
      const nextY = clampPercent(captionStyle.y + dy);
      onStyleChange({
        ...captionStyle,
        x: nextX,
        y: nextY,
      });
      announce(`Caption position ${Math.round(nextX)}% horizontal, ${Math.round(nextY)}% vertical`);
    },
    [captionStyle, onStyleChange, announce],
  );

  const { onKeyDown: handleNudgeKeyDown } = useAccessibleNudge({
    onLeft: (fine) => nudgePosition(fine ? -1 : -5, 0),
    onRight: (fine) => nudgePosition(fine ? 1 : 5, 0),
    onUp: (fine) => nudgePosition(0, fine ? -1 : -5),
    onDown: (fine) => nudgePosition(0, fine ? 1 : 5),
    requireAlt: false,
  });

  if (segments.length === 0) return null;

  // Find active words at current playhead
  const allWords = segments.flatMap((s) => s.words);
  const activeWords = allWords.filter(
    (w) => !w.deleted && w.type !== 'silence' && w.start <= playhead && w.end >= playhead - 1.5
  );

  // Get a window of words around current time for karaoke display
  const currentWordIdx = allWords.findIndex(
    (w) => !w.deleted && w.type !== 'silence' && w.start <= playhead && w.end >= playhead
  );
  if (currentWordIdx === -1 && activeWords.length === 0) return null;

  // Build a group of words to show (window around current)
  const visibleWords: CaptionWord[] = [];
  const maxW = captionStyle.maxWords;
  const half = Math.floor(maxW / 2);
  const validWords = allWords.filter((w) => !w.deleted && w.type !== 'silence');
  const curIdx = validWords.findIndex((w) => w.start <= playhead && w.end >= playhead);

  if (curIdx === -1) return null;

  const startIdx = Math.max(0, curIdx - half);
  const endIdx = Math.min(validWords.length, startIdx + maxW);
  for (let i = startIdx; i < endIdx; i++) {
    visibleWords.push(validWords[i]);
  }

  if (visibleWords.length === 0) return null;

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setDragging(true);
    setIsSelected(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      sx: captionStyle.x,
      sy: captionStyle.y,
    };

    const onMove = (me: MouseEvent) => {
      const dx = ((me.clientX - dragStartRef.current.x) / rect.width) * 100;
      const dy = ((me.clientY - dragStartRef.current.y) / rect.height) * 100;
      onStyleChange({
        ...captionStyle,
        x: clampPercent(dragStartRef.current.sx + dx),
        y: clampPercent(dragStartRef.current.sy + dy),
      });
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      setIsSelected(true);
      onCaptionClick();
      return;
    }
    if (e.target === e.currentTarget) {
      handleNudgeKeyDown(e);
    }
  };

  const showControls = isFocused || isSelected;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Caption position overlay"
      data-caption-overlay="true"
      className={cn(
        'absolute z-30 flex flex-col items-center gap-1.5 select-none transition-opacity focus:outline-none',
        dragging ? 'cursor-grabbing' : 'cursor-grab',
      )}
      style={{
        left: `${captionStyle.x}%`,
        top: `${captionStyle.y}%`,
        transform: 'translate(-50%, -50%)',
        maxWidth: '80%',
      }}
      onFocus={() => setIsFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
          setIsSelected(false);
        }
      }}
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
      onClick={(e) => {
        e.stopPropagation();
        setIsSelected(true);
        onCaptionClick();
      }}
    >
      <div
        className={cn(
          'transition-shadow',
          showControls && 'ring-2 ring-amber-400 shadow-lg',
        )}
        style={{
          backgroundColor: captionStyle.bgOpacity > 0
            ? `${captionStyle.bgColor}${Math.round(captionStyle.bgOpacity * 255).toString(16).padStart(2, '0')}`
            : 'transparent',
          padding: `${captionStyle.padding}px ${captionStyle.padding * 1.5}px`,
          borderRadius: `${captionStyle.borderRadius}px`,
        }}
      >
        <div
          style={{
            fontFamily: captionStyle.fontFamily,
            fontSize: `${captionStyle.fontSize}px`,
            fontWeight: captionStyle.fontWeight,
            letterSpacing: `${captionStyle.letterSpacing}px`,
            lineHeight: captionStyle.lineHeight,
            textAlign: 'center',
            WebkitTextStroke: captionStyle.outlineWidth > 0
              ? `${captionStyle.outlineWidth}px ${captionStyle.outlineColor}`
              : undefined,
            textShadow: captionStyle.shadowBlur > 0
              ? `${captionStyle.shadowX}px ${captionStyle.shadowY}px ${captionStyle.shadowBlur}px ${captionStyle.shadowColor}`
              : undefined,
            whiteSpace: 'nowrap',
          }}
        >
          {visibleWords.map((word, i) => {
            const isCurrent = word.start <= playhead && word.end >= playhead;
            const isSpoken = word.end < playhead;
            let wordColor = captionStyle.upcomingWordColor;
            if (isCurrent) wordColor = captionStyle.activeWordColor;
            else if (isSpoken) wordColor = captionStyle.spokenWordColor;

            return (
              <span
                key={word.id}
                style={{
                  color: wordColor,
                  transition: 'color 0.15s ease',
                  paintOrder: 'stroke fill',
                }}
              >
                {captionStyle.uppercase ? word.text.toUpperCase() : word.text}
                {i < visibleWords.length - 1 ? ' ' : ''}
              </span>
            );
          })}
        </div>
      </div>

      {showControls && (
        <div
          role="group"
          aria-label="Caption position controls"
          className="flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-popover/95 border border-border shadow-xl backdrop-blur-sm cursor-default"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label="Nudge caption left"
            title="Nudge left (ArrowLeft)"
            onClick={(e) => nudgePosition(e.shiftKey ? -1 : -5, 0)}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label="Nudge caption up"
            title="Nudge up (ArrowUp)"
            onClick={(e) => nudgePosition(0, e.shiftKey ? -1 : -5)}
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label="Nudge caption down"
            title="Nudge down (ArrowDown)"
            onClick={(e) => nudgePosition(0, e.shiftKey ? 1 : 5)}
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label="Nudge caption right"
            title="Nudge right (ArrowRight)"
            onClick={(e) => nudgePosition(e.shiftKey ? 1 : 5, 0)}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
          <div className="h-3.5 w-px bg-border mx-0.5" />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-6 px-2 text-[11px] font-medium"
            aria-label="Open caption style properties"
            onClick={() => onCaptionClick()}
          >
            Style
          </Button>
        </div>
      )}
    </div>
  );
}
