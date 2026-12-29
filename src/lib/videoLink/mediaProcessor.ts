/**
 * Client-Side Media Fetcher, FFmpeg.wasm Segment Trimmer,
 * BYOK AI Summary/Hooks Generator, and ClipSafe Editor Handoff.
 */

import { runFFmpegSession, fetchFile } from '@/lib/ffmpeg';
import { buildMediaFile } from '@/lib/mediaImport';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useLayoutStore } from '@/stores/layoutStore';
import { useAiStore, AI_MODELS, AI_PROVIDER_META } from '@/stores/aiStore';
import { sanitizeHttpUrl } from './urlParser';
import { classifyBrowserFetchError, ensureCspViolationTracker } from './fetchDiagnostics';
import {
  toEditorCaptionSegments,
  serializeTXT,
  type TranscriptSegment,
} from './transcriptParser';

/**
 * Fetch a CORS-enabled direct media URL into a local browser File with streaming progress.
 */
export async function fetchDirectMediaFile(
  rawUrl: string,
  suggestedName = 'remote-media.mp4',
  onProgress?: (percent: number, loadedBytes: number, totalBytes?: number) => void,
  signal?: AbortSignal,
  options: { allowPrivateHosts?: boolean } = {},
): Promise<File> {
  const valid = sanitizeHttpUrl(rawUrl, {
    allowPrivateHosts: Boolean(options.allowPrivateHosts),
  });
  if (!valid) {
    throw new Error('Invalid media URL.');
  }

  ensureCspViolationTracker();
  let response: Response;
  try {
    response = await fetch(valid.toString(), { signal });
  } catch (err) {
    const classified = classifyBrowserFetchError(err, valid.toString(), 'this media URL');
    throw new Error(classified.message);
  }

  if (!response.ok) {
    throw new Error(`Remote media returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || 'video/mp4';
  const totalHeader = response.headers.get('content-length');
  const totalBytes = totalHeader ? Number(totalHeader) : undefined;

  if (!response.body) {
    const blob = await response.blob();
    onProgress?.(100, blob.size, blob.size);
    return new File([blob], suggestedName, { type: blob.type || contentType });
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const pct = totalBytes && totalBytes > 0 ? Math.min(99, Math.round((loaded / totalBytes) * 100)) : 50;
      onProgress?.(pct, loaded, totalBytes);
    }
  }

  onProgress?.(100, loaded, totalBytes ?? loaded);
  const blob = new Blob(chunks as unknown as BlobPart[], { type: contentType });
  return new File([blob], suggestedName, { type: contentType });
}

/**
 * Trim a media segment in-browser via FFmpeg.wasm and return a downloadable File + object URL.
 */
export async function trimMediaSegmentInBrowser(
  sourceFile: File,
  startSeconds: number,
  endSeconds: number,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<{ file: File; url: string; size: number }> {
  const start = Math.max(0, startSeconds);
  const duration = Math.max(0.2, endSeconds - start);
  const isAudio = sourceFile.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i.test(sourceFile.name);
  const outExt = isAudio ? 'mp3' : 'mp4';
  const stamp = Date.now();
  const inName = `clip_in_${stamp}`;
  const outName = `clip_out_${stamp}.${outExt}`;

  const result = await runFFmpegSession(
    {
      label: `Trimming ${sourceFile.name}...`,
      showOverlay: false,
      signal,
    },
    async ({ ffmpeg, trackFile, exec }) => {
      trackFile(inName);
      trackFile(outName);

      const progressHandler = ({ progress }: { progress: number }) => {
        onProgress?.(Math.min(100, Math.max(0, Math.round(progress * 100))));
      };
      ffmpeg.on('progress', progressHandler);

      try {
        await ffmpeg.writeFile(inName, await fetchFile(sourceFile));

        const args = isAudio
          ? [
              '-ss', start.toFixed(3),
              '-i', inName,
              '-t', duration.toFixed(3),
              '-vn',
              '-c:a', 'libmp3lame',
              '-b:a', '192k',
              outName,
            ]
          : [
              '-ss', start.toFixed(3),
              '-i', inName,
              '-t', duration.toFixed(3),
              '-c:v', 'libx264',
              '-preset', 'ultrafast',
              '-c:a', 'aac',
              outName,
            ];

        await exec(args);
        const data = await ffmpeg.readFile(outName);
        const mime = isAudio ? 'audio/mpeg' : 'video/mp4';
        const blob = new Blob([data as unknown as BlobPart], { type: mime });
        const baseName = sourceFile.name.replace(/\.[^.]+$/, '');
        const fileName = `${baseName}_${Math.floor(start)}s-${Math.ceil(endSeconds)}s.${outExt}`;
        const file = new File([blob], fileName, { type: mime });
        const url = URL.createObjectURL(blob);

        return { file, url, size: blob.size };
      } finally {
        if (typeof ffmpeg.off === 'function') {
          ffmpeg.off('progress', progressHandler);
        }
      }
    },
  );

  if (result.status === 'cancelled') {
    throw new Error('Trimming cancelled');
  }
  if (result.status === 'error') {
    throw new Error(result.error.message || 'FFmpeg clip trimming failed');
  }
  return result.data;
}

/**
 * Send local/fetched/captured media + timed transcript directly into ClipSafe Editor.
 */
export async function sendMediaAndTranscriptToEditor(
  mediaFile: File | null,
  segments: TranscriptSegment[],
  projectTitle?: string,
): Promise<{ importedMedia: boolean; importedCaptions: boolean }> {
  const editorStore = useEditorStore.getState();
  const captionsStore = useCaptionsStore.getState();
  const layoutStore = useLayoutStore.getState();

  if (projectTitle && projectTitle.trim()) {
    editorStore.setProjectName(projectTitle.trim().slice(0, 60));
  }

  let sourceClipId = 'transcript-import';
  let importedMedia = false;

  if (mediaFile) {
    const media = await buildMediaFile(mediaFile);
    editorStore.importAndAddToTimeline(media);
    // Find the clip that was just added for this media file
    const clips = Object.values(useEditorStore.getState().clips);
    const matchedClip = clips.find((c) => c.sourceFileId === media.id);
    if (matchedClip) {
      sourceClipId = matchedClip.id;
    }
    importedMedia = true;
  }

  let importedCaptions = false;
  if (segments.length > 0) {
    const captionSegments = toEditorCaptionSegments(segments);
    captionsStore.setSegments(captionSegments, sourceClipId);
    if (!layoutStore.showCaptions) {
      layoutStore.toggleShowCaptions();
    }
    importedCaptions = true;
  }

  return { importedMedia, importedCaptions };
}

export type ByokInsightsProvider = 'openai' | 'gemini' | 'anthropic';

export interface ResolvedByokInsightsTarget {
  provider: ByokInsightsProvider;
  modelId: string;
  apiKey: string;
}

/**
 * Resolve the single target cloud provider for BYOK insights without silent
 * cross-provider failover to unconsented providers.
 */
export function resolveByokInsightsTarget(): ResolvedByokInsightsTarget | null {
  const aiState = useAiStore.getState();
  const selectedModel = aiState.selectedModel;
  const modelMeta = AI_MODELS.find((m) => m.id === selectedModel);
  const rawProvider = modelMeta?.provider ?? aiState.selectedProvider;

  if (rawProvider === 'openai' || rawProvider === 'gemini' || rawProvider === 'anthropic') {
    return {
      provider: rawProvider,
      modelId: modelMeta?.id || AI_MODELS.find((m) => m.provider === rawProvider)?.id || selectedModel,
      apiKey: aiState.getKey(rawProvider),
    };
  }

  for (const candidate of ['gemini', 'openai', 'anthropic'] as const) {
    const key = aiState.getKey(candidate);
    if (key) {
      return {
        provider: candidate,
        modelId: AI_MODELS.find((m) => m.provider === candidate)?.id || selectedModel,
        apiKey: key,
      };
    }
  }

  return null;
}

/**
 * Generate AI Summary, Viral Hooks, and Chapters using ClipSafe's BYOK AI settings (useAiStore).
 * Calls the user's configured provider directly from the browser after verifying explicit consent.
 */
export async function generateByokAiInsights(
  segments: TranscriptSegment[],
  title?: string,
): Promise<string> {
  const target = resolveByokInsightsTarget();
  if (!target || !target.apiKey) {
    throw new Error(
      'No BYOK AI API key configured. Configure an OpenAI, Gemini, or Anthropic key in ClipSafe AI settings to generate AI summaries & hooks.',
    );
  }

  const aiState = useAiStore.getState();
  const { provider: chosenProvider, modelId, apiKey } = target;
  if (!aiState.chatConsent[chosenProvider]) {
    const apiName = AI_PROVIDER_META[chosenProvider]?.apiName || chosenProvider;
    throw new Error(
      `Cloud AI consent required before sending transcript text to ${apiName}.`,
    );
  }

  const transcriptText = serializeTXT(segments, { includeTimestamps: true, includeSpeakers: true }).slice(0, 18000);
  const prompt = `Analyze this video transcript${title ? ` ("${title}")` : ''} and return concise Markdown with:
1. **TL;DR Summary** (3 bullet points)
2. **Suggested Chapters** (with exact timestamps from the transcript)
3. **3 Short-Form Hooks / Quote Clips** (with timestamps)

Transcript:
${transcriptText}`;

  if (chosenProvider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: modelId,
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!resp.ok) throw new Error(`Anthropic API error (${resp.status})`);
    const json = (await resp.json()) as { content?: Array<{ text?: string }> };
    return json.content?.[0]?.text || 'No summary returned.';
  }

  const endpoint =
    chosenProvider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: 'system', content: 'You are a concise video producer assistant.' },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`${chosenProvider.toUpperCase()} API error (${resp.status})`);
  }

  const json = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content || 'No summary returned.';
}
