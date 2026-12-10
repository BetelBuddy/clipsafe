import type { MediaFile } from '@/stores/editorStore';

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
        finish(canvas.toDataURL('image/jpeg', 0.6));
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

export async function buildMediaFile(file: File): Promise<MediaFile> {
  const url = URL.createObjectURL(file);
  const isAudio = file.type.startsWith('audio/');
  const isImage = file.type.startsWith('image/');
  const type: MediaFile['type'] = isAudio ? 'audio' : isImage ? 'image' : 'video';

  let duration = 0;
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
  };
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
