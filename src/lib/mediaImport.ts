import { useEditorStore, type MediaFile } from '@/stores/editorStore';
import { classifyWord, type CaptionSegment, type CaptionWord } from '@/stores/captionsStore';
import {
  formatVTTTime,
  groupActiveCaptionWords,
  parseSubtitleBlocks,
} from '@/lib/subtitleUtils';

type MetadataLoadStatus = 'loaded' | 'error' | 'timeout';

function waitForMediaMetadata(target: EventTarget, timeoutMs = 3000): Promise<MetadataLoadStatus> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (status: MetadataLoadStatus) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      target.removeEventListener('loadedmetadata', onLoaded as EventListener);
      target.removeEventListener('error', onError as EventListener);
      resolve(status);
    };
    const onLoaded = () => finish('loaded');
    const onError = () => finish('error');
    const timer = window.setTimeout(() => finish('timeout'), timeoutMs);
    target.addEventListener('loadedmetadata', onLoaded as EventListener, { once: true });
    target.addEventListener('error', onError as EventListener, { once: true });
  });
}

async function createVideoThumbnail(video: HTMLVideoElement, duration: number): Promise<string | undefined> {
  const targetTime = Number.isFinite(duration) && duration > 0 ? Math.min(1, Math.max(0, duration / 3)) : 0;

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (val?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onseeked = null;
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
        finish(canvas.toDataURL('image/jpeg', 0.65));
      } catch {
        finish(undefined);
      }
    };

    try {
      video.currentTime = targetTime;
    } catch {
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

/** Parse SRT or WebVTT subtitle text into CaptionSegments for the editor */
export function parseSubtitleText(content: string): CaptionSegment[] {
  const blocks = parseSubtitleBlocks(content);
  if (blocks.length === 0) return [];

  const words: CaptionWord[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];
    const tokens = block.text.split(/\s+/).filter(Boolean);
    const durPerWord = (block.end - block.start) / Math.max(1, tokens.length);

    tokens.forEach((token, wIdx) => {
      const wStart = block.start + wIdx * durPerWord;
      const wEnd = block.start + (wIdx + 1) * durPerWord;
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
  const groups = groupActiveCaptionWords(segments, { maxGapSeconds: 0.5, maxWordsPerGroup: 12 });
  if (groups.length === 0) return '';

  const cues: string[] = ['WEBVTT\n'];
  for (const group of groups) {
    cues.push(
      `${formatVTTTime(group[0].start)} --> ${formatVTTTime(group[group.length - 1].end)}\n${group.map((w) => w.text).join(' ')}\n`,
    );
  }

  return cues.join('\n');
}

export interface PersistedMediaMetadata {
  id: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  type: MediaFile['type'];
  addedAt: number;
  thumbnailUrl?: string;
  mimeType?: string;
  lastModified?: number;
}

export function rehydrateMediaFile(file: File, metadata: PersistedMediaMetadata): MediaFile {
  const url = URL.createObjectURL(file);
  return {
    id: metadata.id,
    file,
    url,
    name: metadata.name || file.name,
    duration: Number.isFinite(metadata.duration) ? metadata.duration : 0,
    width: Number.isFinite(metadata.width) ? metadata.width : 0,
    height: Number.isFinite(metadata.height) ? metadata.height : 0,
    size: Number.isFinite(metadata.size) ? metadata.size : file.size,
    type: metadata.type,
    addedAt: Number.isFinite(metadata.addedAt) ? metadata.addedAt : Date.now(),
    thumbnailUrl: metadata.thumbnailUrl,
  };
}

export async function buildMediaFile(file: File): Promise<MediaFile> {
  const url = URL.createObjectURL(file);
  const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|aac|flac|m4a)$/i.test(file.name);
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
  const type: MediaFile['type'] = isAudio ? 'audio' : isImage ? 'image' : 'video';

  let duration = type === 'image' ? 5 : 0;
  let width = 0;
  let height = 0;
  let thumbnailUrl: string | undefined;

  if (type === 'video' || type === 'audio') {
    const el = document.createElement(type === 'audio' ? 'audio' : 'video');
    try {
      el.preload = 'metadata';
      if (type === 'video') {
        el.muted = true;
        el.crossOrigin = 'anonymous';
      }
      el.src = url;

      const status = await waitForMediaMetadata(el, 3000);
      if (status === 'loaded') {
        duration = Number.isFinite(el.duration) ? el.duration : 0;
        if (type === 'video') {
          const videoEl = el as HTMLVideoElement;
          width = videoEl.videoWidth || 0;
          height = videoEl.videoHeight || 0;
          thumbnailUrl = await createVideoThumbnail(videoEl, duration);
        }
      }
    } finally {
      el.src = '';
      el.removeAttribute('src');
      if (typeof el.load === 'function') {
        try {
          el.load();
        } catch {
          // Ignore environments where HTMLMediaElement.load is not implemented
        }
      }
    }
  }

  if (type === 'image') {
    thumbnailUrl = url;
  }

  const id = crypto.randomUUID();
  const mediaFile: MediaFile = {
    id,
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
  };

  // Trigger waveform peak extraction asynchronously so media import & timeline
  // insertion never block on AudioContext.decodeAudioData for large videos.
  if (type === 'audio' || type === 'video') {
    void extractWaveformPeaks(file)
      .then((peaks) => {
        if (!peaks || peaks.length === 0) return;
        const store = useEditorStore.getState();
        if (store.mediaFiles.some((item) => item.id === id)) {
          store.setMediaWaveform(id, peaks);
        }
      })
      .catch(() => {
        // Silently ignore background audio decode errors
      });
  }

  return mediaFile;
}

export async function buildMediaFiles(files: FileList | File[], concurrency = 4): Promise<MediaFile[]> {
  const list = Array.from(files);
  if (list.length === 0) return [];

  const limit = Math.max(1, Math.floor(concurrency));
  const results = new Array<MediaFile>(list.length);
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < list.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await buildMediaFile(list[currentIndex]);
    }
  };

  const workerCount = Math.min(limit, list.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
