import type { MediaFile } from '@/stores/editorStore';
import { classifyWord, type CaptionSegment, type CaptionWord } from '@/stores/captionsStore';

function waitForEvent(target: EventTarget, event: string, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      target.removeEventListener(event, onEvent as EventListener);
      resolve();
    };
    const onEvent = () => cleanup();
    const timer = window.setTimeout(cleanup, timeoutMs);
    target.addEventListener(event, onEvent as EventListener, { once: true });
  });
}

async function createVideoThumbnail(url: string, duration: number): Promise<string | undefined> {
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.src = url;
  video.muted = true;
  video.crossOrigin = 'anonymous';

  await waitForEvent(video, 'loadedmetadata', 2000);

  const targetTime = Number.isFinite(duration) && duration > 0 ? Math.min(1, Math.max(0, duration / 3)) : 0;

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (val?: string) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(undefined), 1800);

    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const ctx = canvas.getContext('2d');
        if (!ctx) return finish(undefined);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        clearTimeout(timer);
        finish(canvas.toDataURL('image/jpeg', 0.65));
      } catch {
        clearTimeout(timer);
        finish(undefined);
      }
    };

    try {
      video.currentTime = targetTime;
    } catch {
      clearTimeout(timer);
      finish(undefined);
    }
  });
}

async function extractWaveformPeaks(file: File, barCount = 48): Promise<number[] | undefined> {
  if (typeof AudioContext === 'undefined' && typeof (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext === 'undefined') {
    return undefined;
  }
  // Skip huge files (> 120MB) to keep browser memory responsive
  if (file.size > 120 * 1024 * 1024) return undefined;

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const buffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const channel = decoded.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channel.length / barCount));
    const peaks: number[] = [];
    for (let i = 0; i < barCount; i++) {
      let sum = 0;
      const start = i * blockSize;
      const end = Math.min(channel.length, start + blockSize);
      for (let j = start; j < end; j++) {
        sum += Math.abs(channel[j]);
      }
      peaks.push(sum / Math.max(1, end - start));
    }
    await ctx.close();
    const max = Math.max(...peaks, 0.001);
    return peaks.map((p) => Number((p / max).toFixed(2)));
  } catch {
    return undefined;
  }
}

export function isSubtitleFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return lower.endsWith('.srt') || lower.endsWith('.vtt');
}

function parseTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => parseFloat(p));
  if (parts.length === 3) {
    return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
  }
  if (parts.length === 2) {
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }
  return parts[0] || 0;
}

/** Parse SRT or WebVTT subtitle text into CaptionSegments for the editor */
export function parseSubtitleText(content: string): CaptionSegment[] {
  const normalized = content
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .trim();

  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const words: CaptionWord[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const lines = blocks[bIdx].split('\n').map((l) => l.trim()).filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const [rawStart, rawEnd] = lines[timeLineIdx].split('-->').map((s) => s.trim().split(/\s+/)[0]);
    const start = parseTimestamp(rawStart);
    const end = Math.max(start + 0.1, parseTimestamp(rawEnd));
    const text = lines.slice(timeLineIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!text) continue;

    const tokens = text.split(/\s+/).filter(Boolean);
    const durPerWord = (end - start) / Math.max(1, tokens.length);

    tokens.forEach((token, wIdx) => {
      const wStart = start + wIdx * durPerWord;
      const wEnd = start + (wIdx + 1) * durPerWord;
      words.push({
        id: `sub-${bIdx}-${wIdx}-${crypto.randomUUID().slice(0, 6)}`,
        text: token,
        start: Number(wStart.toFixed(3)),
        end: Number(wEnd.toFixed(3)),
        speaker: 'Caption',
        confidence: 1,
        type: classifyWord(token),
        deleted: false,
      });
    });
  }

  if (words.length === 0) return [];
  return [
    {
      id: `seg-sub-${crypto.randomUUID().slice(0, 8)}`,
      speaker: 'Captions',
      words,
      start: words[0].start,
      end: words[words.length - 1].end,
    },
  ];
}

export function generateVTT(segments: CaptionSegment[]): string {
  const activeWords = segments.flatMap((s) => s.words.filter((w) => !w.deleted && w.type !== 'silence'));
  if (activeWords.length === 0) return '';

  const formatVTT = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.round((seconds % 1) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  };

  const cues: string[] = ['WEBVTT\n'];
  let group: CaptionWord[] = [];

  const flush = () => {
    if (group.length === 0) return;
    cues.push(`${formatVTT(group[0].start)} --> ${formatVTT(group[group.length - 1].end)}\n${group.map((w) => w.text).join(' ')}\n`);
    group = [];
  };

  for (const w of activeWords) {
    if (group.length > 0 && (w.start - group[group.length - 1].end > 0.5 || group.length >= 12)) {
      flush();
    }
    group.push(w);
  }
  flush();

  return cues.join('\n');
}

export async function buildMediaFile(file: File): Promise<MediaFile> {
  const url = URL.createObjectURL(file);
  const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|aac|flac|m4a)$/i.test(file.name);
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
  const type: MediaFile['type'] = isAudio ? 'audio' : isImage ? 'image' : 'video';

  let duration = type === 'image' ? 5 : 0;
  let width = 0;
  let height = 0;

  if (type === 'video' || type === 'audio') {
    const el = document.createElement(type === 'audio' ? 'audio' : 'video');
    el.preload = 'metadata';
    el.src = url;

    await Promise.race([
      waitForEvent(el, 'loadedmetadata', 3000),
      waitForEvent(el, 'error', 3000),
    ]);

    duration = Number.isFinite(el.duration) ? el.duration : 0;
    if (type === 'video') {
      width = (el as HTMLVideoElement).videoWidth || 0;
      height = (el as HTMLVideoElement).videoHeight || 0;
    }
  }

  const thumbnailUrl = type === 'video'
    ? await createVideoThumbnail(url, duration)
    : type === 'image'
      ? url
      : undefined;

  const waveform = type === 'audio' || type === 'video'
    ? await extractWaveformPeaks(file)
    : undefined;

  return {
    id: crypto.randomUUID(),
    file,
    url,
    name: file.name,
    duration,
    width,
    height,
    size: file.size,
    type,
    addedAt: Date.now(),
    thumbnailUrl,
    waveform,
  };
}
