import type { AspectRatio } from '@/stores/editorStore';

export type PreviewGuideMode = 'off' | 'thirds' | 'safe-zones';

export interface PreviewGuideOverlayProps {
  mode: PreviewGuideMode;
  aspectRatio: AspectRatio;
}

/**
 * Non-exported visual composition & safe-zone guide overlay aligned to the preview canvas.
 * Purely UI-only (`pointer-events-none`, `aria-hidden="true"`) — never burned into FFmpeg exports.
 */
export function PreviewGuideOverlay({ mode, aspectRatio }: PreviewGuideOverlayProps) {
  if (mode === 'off') return null;

  if (mode === 'thirds') {
    return (
      <div
        data-testid="preview-guide-overlay"
        data-guide-mode="thirds"
        data-aspect-ratio={aspectRatio}
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none z-30"
      >
        <svg
          className="w-full h-full block"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* 3x3 Rule of Thirds lines */}
          <line
            x1="33.333"
            y1="0"
            x2="33.333"
            y2="100"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.35"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="66.667"
            y1="0"
            x2="66.667"
            y2="100"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.35"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            y1="33.333"
            x2="100"
            y2="33.333"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.35"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            y1="66.667"
            x2="100"
            y2="66.667"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="0.35"
            vectorEffect="non-scaling-stroke"
          />
          {/* Subtle center crosshair */}
          <line
            x1="47.5"
            y1="50"
            x2="52.5"
            y2="50"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="0.5"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="50"
            y1="47.5"
            x2="50"
            y2="52.5"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="0.5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    );
  }

  // Social Safe Zones (9:16 TikTok / Reels / Shorts vs broadcast Title/Action safe)
  if (aspectRatio === '9:16') {
    return (
      <div
        data-testid="preview-guide-overlay"
        data-guide-mode="safe-zones"
        data-safe-zone-variant="social-9-16"
        data-aspect-ratio={aspectRatio}
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none z-30 overflow-hidden"
      >
        {/* Top header danger zone (~12%) */}
        <div
          data-testid="safe-zone-top-ui"
          className="absolute top-0 left-0 right-0 bg-rose-500/20 border-b border-dashed border-rose-400/75 flex items-center justify-center"
          style={{ height: '12%' }}
        >
          <span className="px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-mono font-semibold tracking-wider text-rose-200 uppercase">
            Top UI · 12%
          </span>
        </div>

        {/* Right-side action-button column (~16%) */}
        <div
          data-testid="safe-zone-right-actions"
          className="absolute right-0 bg-amber-500/20 border-l border-dashed border-amber-400/75 flex items-center justify-center"
          style={{ top: '12%', bottom: '22%', width: '16%' }}
        >
          <span className="px-1 py-0.5 rounded bg-black/60 text-[8px] font-mono font-semibold tracking-wider text-amber-200 uppercase [writing-mode:vertical-rl]">
            Actions · 16%
          </span>
        </div>

        {/* Bottom caption / navigation bar danger zone (~22%) */}
        <div
          data-testid="safe-zone-bottom-captions"
          className="absolute bottom-0 left-0 right-0 bg-rose-500/20 border-t border-dashed border-rose-400/75 flex items-center justify-center"
          style={{ height: '22%' }}
        >
          <span className="px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-mono font-semibold tracking-wider text-rose-200 uppercase">
            Captions &amp; UI · 22%
          </span>
        </div>

        {/* Inner safe-content frame */}
        <div
          data-testid="safe-zone-inner-frame"
          className="absolute border border-emerald-400/80 rounded-sm"
          style={{ top: '12%', bottom: '22%', left: '4%', right: '16%' }}
        >
          <span className="absolute top-1 left-1.5 px-1 py-0.5 rounded bg-black/60 text-[8px] font-mono font-semibold tracking-wider text-emerald-300 uppercase">
            Safe Content
          </span>
        </div>
      </div>
    );
  }

  // Standard Broadcast Action Safe (90%) & Title Safe (80%) frames for 16:9, 1:1, 4:5, etc.
  return (
    <div
      data-testid="preview-guide-overlay"
      data-guide-mode="safe-zones"
      data-safe-zone-variant="broadcast"
      data-aspect-ratio={aspectRatio}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none select-none z-30 overflow-hidden"
    >
      {/* Action Safe (90% — 5% inset on all sides) */}
      <div
        data-testid="safe-zone-action-frame"
        className="absolute border border-dashed border-amber-300/75"
        style={{ inset: '5%' }}
      >
        <span className="absolute top-0.5 left-1.5 px-1 py-0.5 rounded bg-black/60 text-[8px] font-mono font-semibold tracking-wider text-amber-200 uppercase">
          Action Safe 90%
        </span>
      </div>

      {/* Title Safe (80% — 10% inset on all sides) */}
      <div
        data-testid="safe-zone-title-frame"
        className="absolute border border-dashed border-emerald-400/85"
        style={{ inset: '10%' }}
      >
        <span className="absolute top-0.5 left-1.5 px-1 py-0.5 rounded bg-black/60 text-[8px] font-mono font-semibold tracking-wider text-emerald-300 uppercase">
          Title Safe 80%
        </span>
      </div>
    </div>
  );
}
