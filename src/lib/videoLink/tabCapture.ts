/**
 * Strategy C: 100% Browser-Side Tab Audio Capture (getDisplayMedia)
 * Captures audio (and optionally video) from any playing browser tab or embedded video
 * completely in browser memory, with live audio level metering and optional live Web Speech API preview.
 */

import type { TranscriptSegment } from './transcriptParser';
import { sanitizeText } from './urlParser';

export interface TabCaptureSession {
  stop: () => Promise<File>;
  cancel: () => void;
  stream: MediaStream;
}

export interface TabCaptureCallbacks {
  onLevel?: (level0To1: number) => void;
  onElapsed?: (seconds: number) => void;
  onLiveSegment?: (segment: TranscriptSegment) => void;
  onEnded?: () => void;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

export function isTabCaptureSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function isWebSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

function pickSupportedMimeType(audioOnly: boolean): string {
  const candidates = audioOnly
    ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
    : ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'audio/webm;codecs=opus'];

  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

/**
 * Start capturing a browser tab's audio stream via navigator.mediaDevices.getDisplayMedia.
 */
export async function startTabAudioCapture(
  options: {
    audioOnly?: boolean;
    enableLiveSpeechPreview?: boolean;
    language?: string;
  } = {},
  callbacks: TabCaptureCallbacks = {},
): Promise<TabCaptureSession> {
  if (!isTabCaptureSupported()) {
    throw new Error(
      'Browser Tab Audio Capture (getDisplayMedia + MediaRecorder) is not supported in this browser. Try Chrome, Edge, or Brave on desktop.',
    );
  }

  const { audioOnly = true, enableLiveSpeechPreview = false, language = 'en-US' } = options;

  // getDisplayMedia requires video: true in most browsers to allow picking a browser tab with audio
  const displayStream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true,
  });

  const audioTracks = displayStream.getAudioTracks();
  if (audioTracks.length === 0) {
    displayStream.getTracks().forEach((t) => t.stop());
    throw new Error(
      'No audio track was shared. Please make sure you select a Browser Tab and check the "Share tab audio" toggle in the browser prompt.',
    );
  }

  const recordStream = audioOnly ? new MediaStream(audioTracks) : displayStream;
  const mimeType = pickSupportedMimeType(audioOnly);
  const recorder = mimeType ? new MediaRecorder(recordStream, { mimeType }) : new MediaRecorder(recordStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  // Setup live audio level meter
  let audioCtx: AudioContext | null = null;
  let meterRaf: number | null = null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    const source = audioCtx.createMediaStreamSource(new MediaStream(audioTracks));
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      analyser.getByteTimeDomainData(dataArray);
      let sumSquares = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const norm = (dataArray[i] - 128) / 128;
        sumSquares += norm * norm;
      }
      const rms = Math.sqrt(sumSquares / dataArray.length);
      callbacks.onLevel?.(Math.min(1, rms * 3.5));
      meterRaf = requestAnimationFrame(tick);
    };
    meterRaf = requestAnimationFrame(tick);
  } catch {
    // Metering is optional
  }

  // Optional live Web Speech API preview (microphone/ambient preview when available)
  let speechRec: BrowserSpeechRecognition | null = null;
  const startedAt = Date.now();
  let lastSpeechIdx = 0;

  if (enableLiveSpeechPreview && isWebSpeechSupported()) {
    try {
      const w = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      };
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (Ctor) {
        speechRec = new Ctor();
        speechRec.continuous = true;
        speechRec.interimResults = false;
        speechRec.lang = language;
        speechRec.onresult = (ev) => {
          for (let i = lastSpeechIdx; i < ev.results.length; i++) {
            const res = ev.results[i];
            if (res.isFinal) {
              const text = sanitizeText(res[0]?.transcript || '', 500);
              if (text) {
                const elapsedSec = Math.max(0, (Date.now() - startedAt) / 1000);
                callbacks.onLiveSegment?.({
                  id: `live-${i}-${Math.random().toString(36).slice(2, 6)}`,
                  start: Math.max(0, Number((elapsedSec - 2.5).toFixed(2))),
                  end: Number(elapsedSec.toFixed(2)),
                  text,
                });
              }
              lastSpeechIdx = i + 1;
            }
          }
        };
        speechRec.start();
      }
    } catch {
      // Live Web Speech preview is strictly optional
    }
  }

  const timerInterval = window.setInterval(() => {
    callbacks.onElapsed?.(Math.floor((Date.now() - startedAt) / 1000));
  }, 500);

  let cleaned = false;
  const cleanupResources = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(timerInterval);
    if (meterRaf !== null) cancelAnimationFrame(meterRaf);
    try {
      speechRec?.stop();
    } catch {
      /* ignore */
    }
    try {
      audioCtx?.close();
    } catch {
      /* ignore */
    }
    displayStream.getTracks().forEach((t) => t.stop());
  };

  displayStream.getTracks().forEach((track) => {
    track.onended = () => {
      callbacks.onEnded?.();
    };
  });

  recorder.start(1000);

  const stop = (): Promise<File> =>
    new Promise((resolve, reject) => {
      if (recorder.state === 'inactive') {
        cleanupResources();
        const blob = new Blob(chunks, { type: mimeType || (audioOnly ? 'audio/webm' : 'video/webm') });
        const ext = audioOnly ? 'webm' : 'webm';
        resolve(new File([blob], `tab-capture-${Date.now()}.${ext}`, { type: blob.type }));
        return;
      }

      recorder.onstop = () => {
        cleanupResources();
        const type = mimeType || (audioOnly ? 'audio/webm' : 'video/webm');
        const blob = new Blob(chunks, { type });
        if (blob.size === 0) {
          reject(new Error('Captured recording was empty. Make sure audio was playing in the shared tab.'));
          return;
        }
        resolve(new File([blob], `tab-capture-${Date.now()}.webm`, { type }));
      };

      recorder.onerror = () => {
        cleanupResources();
        reject(new Error('Recording failed during tab audio capture.'));
      };

      recorder.stop();
    });

  const cancel = () => {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* ignore */
      }
    }
    cleanupResources();
  };

  return {
    stop,
    cancel,
    stream: displayStream,
  };
}
