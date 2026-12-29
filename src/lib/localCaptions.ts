/**
 * Editor Local Whisper Caption Mapping & Safe Timeline Cut Helpers
 */

import {
  classifyWord,
  type CaptionSegment,
  type CaptionWord,
} from '@/stores/captionsStore';
import { useEditorStore } from '@/stores/editorStore';
import type { TranscriptSegment } from '@/lib/videoLink/transcriptParser';

export interface WhisperWordTiming {
  text: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface LocalCaptionSourceSegment extends TranscriptSegment {
  words?: WhisperWordTiming[];
  speaker?: string;
}

/**
 * Convert local Whisper TranscriptSegment[] (with optional word-level timings)
 * into editor CaptionSegment[] suitable for useCaptionsStore.
 */
export function mapWhisperSegmentsToCaptions(
  segments: LocalCaptionSourceSegment[],
): CaptionSegment[] {
  const result: CaptionSegment[] = [];

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    const segStart = Number.isFinite(seg.start) ? Math.max(0, seg.start) : 0;
    const segEnd = Number.isFinite(seg.end) && seg.end > segStart ? seg.end : segStart + 1;
    const speaker = seg.speaker?.trim() || 'Speaker 1';

    let words: CaptionWord[] = [];

    if (Array.isArray(seg.words) && seg.words.length > 0) {
      words = seg.words
        .map((w, wIdx) => {
          const text = w.text.trim();
          if (!text) return null;
          const start = Number.isFinite(w.start) ? Math.max(0, w.start) : segStart;
          const end = Number.isFinite(w.end) && w.end > start ? w.end : start + 0.1;
          return {
            id: `lw-${sIdx}-${wIdx}-${start.toFixed(3)}`,
            text,
            start: Number(start.toFixed(3)),
            end: Number(end.toFixed(3)),
            speaker,
            confidence: typeof w.confidence === 'number' && Number.isFinite(w.confidence) ? w.confidence : 0.92,
            type: classifyWord(text),
            deleted: false,
          } satisfies CaptionWord;
        })
        .filter((w): w is NonNullable<typeof w> => w !== null);
    } else {
      const tokens = seg.text
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (tokens.length === 0) continue;

      const duration = Math.max(0.1, segEnd - segStart);
      const step = duration / tokens.length;

      words = tokens.map((token, wIdx) => {
        const start = segStart + wIdx * step;
        const end = wIdx === tokens.length - 1 ? segEnd : segStart + (wIdx + 1) * step;
        return {
          id: `lw-${sIdx}-${wIdx}-${start.toFixed(3)}`,
          text: token,
          start: Number(start.toFixed(3)),
          end: Number(Math.max(start + 0.02, end).toFixed(3)),
          speaker,
          confidence: 0.92,
          type: classifyWord(token),
          deleted: false,
        };
      });
    }

    if (words.length === 0) continue;

    result.push({
      id: seg.id || `lw-seg-${sIdx}`,
      speaker,
      start: words[0].start,
      end: words[words.length - 1].end,
      words,
    });
  }

  return result;
}

export interface CaptionCutResult {
  cutsApplied: number;
  error?: string;
}

/**
 * Safely apply deleted caption word regions as timeline cuts.
 * Always reads fresh `useEditorStore.getState()` between every split/remove
 * and processes regions in descending timeline order so offsets never drift
 * and no stray splits remain.
 */
export function applyCaptionCutsToTimeline(
  sourceClipId: string,
  segments: CaptionSegment[],
): CaptionCutResult {
  const initialState = useEditorStore.getState();
  const initialClip = initialState.clips[sourceClipId];
  if (!initialClip) {
    return { cutsApplied: 0, error: 'Source clip no longer exists' };
  }

  const track = initialState.tracks.find((t) => t.id === initialClip.trackId);
  if (track?.locked) {
    return { cutsApplied: 0, error: `Track ${track.label} is locked. Unlock it to apply cuts.` };
  }

  // Build contiguous deleted regions using loop index (avoids O(N^2) indexOf)
  const allWords = segments.flatMap((s) => s.words);
  const deletedRegions: { start: number; end: number }[] = [];
  let regionStart: number | null = null;
  let regionEnd = 0;

  for (let i = 0; i < allWords.length; i++) {
    const w = allWords[i];
    if (w.deleted) {
      if (regionStart === null) {
        regionStart = w.start;
      }
      regionEnd = Math.max(regionEnd, w.end);
    } else if (regionStart !== null) {
      if (regionEnd > regionStart) {
        deletedRegions.push({ start: regionStart, end: regionEnd });
      }
      regionStart = null;
      regionEnd = 0;
    }
  }
  if (regionStart !== null && regionEnd > regionStart) {
    deletedRegions.push({ start: regionStart, end: regionEnd });
  }

  if (deletedRegions.length === 0) {
    return { cutsApplied: 0 };
  }

  const trackId = initialClip.trackId;
  const sortedRegions = [...deletedRegions].sort((a, b) => b.start - a.start);
  const EPS = 0.05;

  useEditorStore.getState().beginHistoryTransaction('Apply caption cuts');
  let cutsApplied = 0;

  try {
    for (const region of sortedRegions) {
      // Always read fresh store state before locating the clip covering this region
      const fresh = useEditorStore.getState();
      const candidate =
        fresh.clips[sourceClipId] ??
        Object.values(fresh.clips).find((c) => c.trackId === trackId && c.sourceFileId === initialClip.sourceFileId);
      if (!candidate) continue;

      const clipStart = candidate.startOnTimeline;
      const clipEnd = clipStart + candidate.duration;
      const relStart = region.start - candidate.trimStart + clipStart;
      const relEnd = region.end - candidate.trimStart + clipStart;

      // Region completely outside this clip
      if (relEnd <= clipStart + EPS || relStart >= clipEnd - EPS) {
        continue;
      }

      const startsInside = relStart > clipStart + EPS;
      const endsInside = relEnd < clipEnd - EPS;

      if (startsInside && endsInside) {
        // Interior cut: split at relStart, re-read fresh store for the new right clip, split at relEnd, remove middle
        fresh.selectClip(candidate.id);
        fresh.setPlayhead(relStart);
        fresh.splitClipAtPlayhead();

        const afterFirstSplit = useEditorStore.getState();
        const rightClip = Object.values(afterFirstSplit.clips).find(
          (c) =>
            c.id !== candidate.id &&
            c.trackId === trackId &&
            Math.abs(c.startOnTimeline - relStart) < 0.02,
        );

        if (rightClip) {
          if (relEnd < rightClip.startOnTimeline + rightClip.duration - EPS && relEnd > rightClip.startOnTimeline + EPS) {
            afterFirstSplit.selectClip(rightClip.id);
            afterFirstSplit.setPlayhead(relEnd);
            afterFirstSplit.splitClipAtPlayhead();
          }
          useEditorStore.getState().removeClip(rightClip.id);
          cutsApplied++;
        }
      } else if (startsInside && !endsInside) {
        // Trailing cut: split at relStart and remove the right half
        fresh.selectClip(candidate.id);
        fresh.setPlayhead(relStart);
        fresh.splitClipAtPlayhead();

        const afterSplit = useEditorStore.getState();
        const rightClip = Object.values(afterSplit.clips).find(
          (c) =>
            c.id !== candidate.id &&
            c.trackId === trackId &&
            Math.abs(c.startOnTimeline - relStart) < 0.02,
        );
        if (rightClip) {
          afterSplit.removeClip(rightClip.id);
          cutsApplied++;
        }
      } else if (!startsInside && endsInside) {
        // Leading cut: split at relEnd and remove the left (candidate) half
        fresh.selectClip(candidate.id);
        fresh.setPlayhead(relEnd);
        fresh.splitClipAtPlayhead();

        useEditorStore.getState().removeClip(candidate.id);
        cutsApplied++;
      } else {
        // Entire clip covered by deleted region
        fresh.removeClip(candidate.id);
        cutsApplied++;
      }
    }
  } finally {
    useEditorStore.getState().commitHistoryTransaction();
  }

  return { cutsApplied };
}
