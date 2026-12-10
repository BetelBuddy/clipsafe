import { useCallback, type KeyboardEvent } from 'react';

export interface AccessibleNudgeOptions {
  /** Called on ArrowLeft; `fine` is true when Shift is held. */
  onLeft?: (fine: boolean) => void;
  /** Called on ArrowRight; `fine` is true when Shift is held. */
  onRight?: (fine: boolean) => void;
  /** Called on ArrowUp; `fine` is true when Shift is held. */
  onUp?: (fine: boolean) => void;
  /** Called on ArrowDown; `fine` is true when Shift is held. */
  onDown?: (fine: boolean) => void;
  /** When true, requires the Alt modifier key to trigger nudge callbacks. */
  requireAlt?: boolean;
  /** Disables keyboard handling when true. */
  disabled?: boolean;
}

/**
 * Shared keyboard nudge hook for directional positioning and reordering.
 * Supports Arrow keys with optional Alt modifier and Shift fine-grained stepping.
 */
export function useAccessibleNudge({
  onLeft,
  onRight,
  onUp,
  onDown,
  requireAlt = false,
  disabled = false,
}: AccessibleNudgeOptions) {
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (disabled) return;
      if (e.ctrlKey || e.metaKey) return;
      if (requireAlt && !e.altKey) return;
      if (!requireAlt && e.altKey) return;

      const fine = e.shiftKey;

      switch (e.key) {
        case 'ArrowLeft':
          if (onLeft) {
            e.preventDefault();
            e.stopPropagation();
            onLeft(fine);
          }
          break;
        case 'ArrowRight':
          if (onRight) {
            e.preventDefault();
            e.stopPropagation();
            onRight(fine);
          }
          break;
        case 'ArrowUp':
          if (onUp) {
            e.preventDefault();
            e.stopPropagation();
            onUp(fine);
          }
          break;
        case 'ArrowDown':
          if (onDown) {
            e.preventDefault();
            e.stopPropagation();
            onDown(fine);
          }
          break;
      }
    },
    [onLeft, onRight, onUp, onDown, requireAlt, disabled],
  );

  return { onKeyDown };
}
