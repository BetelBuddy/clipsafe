import { create } from 'zustand';
import { formatSRTTime, groupActiveCaptionWords } from '@/lib/subtitleUtils';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';

export interface CaptionWord {
  id: string;
  text: string;
  start: number;
  end: number;
  speaker?: string;
  confidence: number;
  type: 'word' | 'filler' | 'silence' | 'punctuation';
  deleted: boolean;
}

export interface CaptionSegment {
  id: string;
  speaker: string;
  words: CaptionWord[];
  start: number;
  end: number;
}

const FILLER_WORDS = new Set([
  'um', 'uh', 'uhh', 'umm', 'hmm', 'hm', 'er', 'ah', 'like',
  'you know', 'basically', 'actually', 'literally', 'right',
  'so', 'well', 'i mean', 'kind of', 'sort of',
]);

interface CaptionsState {
  segments: CaptionSegment[];
  captionStyle: CaptionStyle;
  loading: boolean;
  error: string | null;
  sourceClipId: string | null;

  setSegments: (s: CaptionSegment[], clipId: string) => void;
  setCaptionStyle: (style: CaptionStyle | Partial<CaptionStyle>) => void;
  resetCaptionStyle: () => void;
  setLoading: (v: boolean) => void;
  setError: (e: string | null) => void;
  deleteWords: (wordIds: string[]) => void;
  restoreWords: (wordIds: string[]) => void;
  removeAllFillers: () => void;
  removeAllSilences: () => void;
  restoreAll: () => void;
  autoClean: () => void;
  clear: () => void;
}

export const useCaptionsStore = create<CaptionsState>((set) => ({
  segments: [],
  captionStyle: { ...DEFAULT_CAPTION_STYLE },
  loading: false,
  error: null,
  sourceClipId: null,

  setSegments: (segments, clipId) => set({ segments, sourceClipId: clipId, error: null }),
  setCaptionStyle: (style) =>
    set((s) => ({
      captionStyle: { ...s.captionStyle, ...style },
    })),
  resetCaptionStyle: () => set({ captionStyle: { ...DEFAULT_CAPTION_STYLE } }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),

  deleteWords: (wordIds) => set((s) => ({
    segments: s.segments.map((seg) => ({
      ...seg,
      words: seg.words.map((w) => wordIds.includes(w.id) ? { ...w, deleted: true } : w),
    })),
  })),

  restoreWords: (wordIds) => set((s) => ({
    segments: s.segments.map((seg) => ({
      ...seg,
      words: seg.words.map((w) => wordIds.includes(w.id) ? { ...w, deleted: false } : w),
    })),
  })),

  removeAllFillers: () => set((s) => ({
    segments: s.segments.map((seg) => ({
      ...seg,
      words: seg.words.map((w) => w.type === 'filler' ? { ...w, deleted: true } : w),
    })),
  })),

  removeAllSilences: () => set((s) => ({
    segments: s.segments.map((seg) => ({
      ...seg,
      words: seg.words.map((w) => w.type === 'silence' ? { ...w, deleted: true } : w),
    })),
  })),

  restoreAll: () => set((s) => ({
    segments: s.segments.map((seg) => ({
      ...seg,
      words: seg.words.map((w) => ({ ...w, deleted: false })),
    })),
  })),

  autoClean: () => set((s) => ({
    segments: s.segments.map((seg) => ({
      ...seg,
      words: seg.words.map((w) =>
        w.type === 'filler' || w.type === 'silence' ? { ...w, deleted: true } : w
      ),
    })),
  })),

  clear: () => set({ segments: [], sourceClipId: null, error: null, loading: false }),
}));

export function classifyWord(text: string): CaptionWord['type'] {
  const lower = text.toLowerCase().trim();
  if (!lower || lower === '...') return 'silence';
  if (FILLER_WORDS.has(lower)) return 'filler';
  if (/^[.,!?;:'"()\-–—…]+$/.test(lower)) return 'punctuation';
  return 'word';
}

export function generateSRT(segments: CaptionSegment[]): string {
  const groups = groupActiveCaptionWords(segments, { maxGapSeconds: 0.5, maxWordsPerGroup: 12 });
  if (groups.length === 0) return '';

  return groups
    .map((group, idx) => {
      const start = formatSRTTime(group[0].start);
      const end = formatSRTTime(group[group.length - 1].end);
      const text = group.map((w) => w.text).join(' ');
      return `${idx + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join('\n');
}
