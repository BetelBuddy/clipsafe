/**
 * 100% offline, client-side sample video generator for zero-upload onboarding.
 * Uses an offscreen <canvas> + MediaRecorder when supported, falling back to a
 * tiny deterministic synthetic MP4 Blob/File in headless or test environments.
 * Zero external network requests.
 */

export interface SampleVideoOptions {
  /** Target duration in milliseconds (default: 3000ms). */
  durationMs?: number;
  /** Video width in pixels (default: 640). */
  width?: number;
  /** Video height in pixels (default: 360). */
  height?: number;
  /** Frames per second for canvas capture (default: 24). */
  fps?: number;
}

const PREFERRED_MIME_TYPES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
] as const;

/**
 * Minimal deterministic ISO BMFF (MP4) ftyp + free box bytes used only when
 * MediaRecorder or canvas.captureStream is unavailable (e.g. jsdom / headless).
 */
function buildSyntheticMp4Fallback(): File {
  const bytes = new Uint8Array([
    // ftyp box (24 bytes): size=24, type='ftyp', major='isom', minor=512, compat=['isom','iso2']
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
    0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
    // free box (16 bytes) carrying an ASCII marker
    0x00, 0x00, 0x00, 0x10, 0x66, 0x72, 0x65, 0x65,
    0x43, 0x6c, 0x69, 0x70, 0x53, 0x61, 0x66, 0x65,
  ]);
  return new File([bytes], 'clipsafe-sample.mp4', { type: 'video/mp4' });
}

function pickSupportedRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function drawDemoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
): void {
  const progress = Math.min(1, Math.max(0, elapsedMs / Math.max(1, durationMs)));
  const hueA = Math.round(215 + progress * 75);
  const hueB = Math.round(265 + progress * 55);

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, `hsl(${hueA}, 68%, 18%)`);
  grad.addColorStop(1, `hsl(${hueB}, 64%, 28%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle animated geometric accent circles
  const orbitX = width * (0.2 + 0.6 * progress);
  const orbitY = height * (0.5 + 0.16 * Math.sin(progress * Math.PI * 2));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.arc(orbitX, orbitY, height * 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Title & subtitle
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(height * 0.11)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText('ClipSafe Sample Clip', width / 2, height * 0.42);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = `500 ${Math.round(height * 0.055)}px ui-monospace, SFMono-Regular, monospace`;
  const sec = (elapsedMs / 1000).toFixed(1).padStart(4, '0');
  ctx.fillText(`00:${sec} · 100% Local Demo`, width / 2, height * 0.56);

  // Progress bar
  const barW = width * 0.54;
  const barH = Math.max(6, Math.round(height * 0.02));
  const barX = (width - barW) / 2;
  const barY = height * 0.72;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(barX, barY, barW * progress, barH);
}

/**
 * Generates a crisp ~3-second offline sample video File entirely in the browser.
 * Never performs any network request.
 */
export async function generateSampleVideoFile(options: SampleVideoOptions = {}): Promise<File> {
  const durationMs = Math.max(250, Math.min(10_000, options.durationMs ?? 3000));
  const width = options.width ?? 640;
  const height = options.height ?? 360;
  const fps = options.fps ?? 24;

  const mime = pickSupportedRecorderMime();
  if (
    mime === null ||
    typeof document === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return buildSyntheticMp4Fallback();
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return buildSyntheticMp4Fallback();
  }

  try {
    const stream = canvas.captureStream(fps);
    const chunks: BlobPart[] = [];
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);

    return await new Promise<File>((resolve) => {
      let settled = false;
      let rafId = 0;
      let stopTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (rafId) cancelAnimationFrame(rafId);
        if (stopTimer) clearTimeout(stopTimer);
        stream.getTracks().forEach((t) => t.stop());
      };

      const finish = (file: File) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(file);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onerror = () => {
        finish(buildSyntheticMp4Fallback());
      };

      recorder.onstop = () => {
        if (chunks.length === 0) {
          finish(buildSyntheticMp4Fallback());
          return;
        }
        const resolvedMime = recorder.mimeType || mime || 'video/webm';
        const ext = resolvedMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type: resolvedMime });
        if (blob.size === 0) {
          finish(buildSyntheticMp4Fallback());
          return;
        }
        finish(new File([blob], `clipsafe-sample.${ext}`, { type: resolvedMime }));
      };

      const startTime = performance.now();
      const renderLoop = (now: number) => {
        const elapsed = now - startTime;
        drawDemoFrame(ctx, width, height, elapsed, durationMs);
        if (elapsed < durationMs && recorder.state === 'recording') {
          rafId = requestAnimationFrame(renderLoop);
        }
      };

      drawDemoFrame(ctx, width, height, 0, durationMs);
      recorder.start(250);
      rafId = requestAnimationFrame(renderLoop);

      stopTimer = setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, durationMs);
    });
  } catch {
    return buildSyntheticMp4Fallback();
  }
}
