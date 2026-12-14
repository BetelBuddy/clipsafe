import * as React from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ReorderButtonsProps {
  /** 0-based index of the item in the list. */
  index: number;
  /** Total number of items in the list. */
  total: number;
  /** Accessible name of the item being reordered (e.g., filename). */
  itemLabel: string;
  /** Callback to move the item one position earlier in the list. */
  onMoveUp: () => void;
  /** Callback to move the item one position later in the list. */
  onMoveDown: () => void;
  /** Optional ref for the Move Up button to support focus preservation. */
  upButtonRef?: React.Ref<HTMLButtonElement>;
  /** Optional ref for the Move Down button to support focus preservation. */
  downButtonRef?: React.Ref<HTMLButtonElement>;
  className?: string;
}

/**
 * Reusable accessible Move Up / Move Down controls built on Button.
 * Automatically disables buttons at list boundaries and exposes item name and position.
 */
export function ReorderButtons({
  index,
  total,
  itemLabel,
  onMoveUp,
  onMoveDown,
  upButtonRef,
  downButtonRef,
  className,
}: ReorderButtonsProps) {
  const isFirst = index <= 0;
  const isLast = index >= total - 1;
  const position = index + 1;

  return (
    <div className={cn('inline-flex items-center gap-0.5', className)} role="group" aria-label={`Reorder ${itemLabel}`}>
      <Button
        ref={upButtonRef}
        type="button"
        variant="ghost"
        size="icon"
        className="h-7 w-7 text-muted-foreground hover:text-foreground"
        disabled={isFirst}
        aria-label={`Move ${itemLabel} up (position ${position} of ${total})`}
        title="Move up (Alt+Up)"
        onClick={(e) => {
          e.stopPropagation();
          onMoveUp();
        }}
      >
        <ChevronUp className="w-4 h-4" />
      </Button>
      <Button
        ref={downButtonRef}
        type="button"
        variant="ghost"
        size="icon"
        className="h-7 w-7 text-muted-foreground hover:text-foreground"
        disabled={isLast}
        aria-label={`Move ${itemLabel} down (position ${position} of ${total})`}
        title="Move down (Alt+Down)"
        onClick={(e) => {
          e.stopPropagation();
          onMoveDown();
        }}
      >
        <ChevronDown className="w-4 h-4" />
      </Button>
    </div>
  );
}
