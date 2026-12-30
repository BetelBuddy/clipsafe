/**
 * Industry-Standard Pro NLE Interchange Engine (100% client-side, zero runtime deps).
 *
 * Exports timelines to:
 * - Final Cut Pro X FCPXML 1.10 (`.fcpxml`)
 * - CMX 3600 EDL (`.edl`)
 * - OpenTimelineIO JSON (`.otio`)
 *
 * Also provides a safe, schema-validated OpenTimelineIO `.otio` importer.
 */

export interface NleInterchangeClip {
  id: string;
  trackId: string;
  type?: 'video' | 'audio' | 'image' | 'text' | 'overlay';
  sourceFileId?: string;
  sourceFileName?: string;
  label?: string;
  startOnTimeline: number;
  trimStart?: number;
  trimEnd?: number;
  duration: number;
  sourceDuration?: number;
  disabled?: boolean;
}

export interface NleInterchangeTrack {
  id: string;
  type: 'video' | 'audio' | 'text' | 'overlay' | string;
  label?: string;
  muted?: boolean;
  locked?: boolean;
}

export interface NleInterchangeMediaFile {
  id: string;
  name: string;
  duration?: number;
  width?: number;
  height?: number;
  url?: string;
}

export interface NleInterchangeMarker {
  id?: string;
  time: number;
  label: string;
  note?: string;
}

export interface NleInterchangeProject {
  projectName?: string;
  fps?: number;
  width?: number;
  height?: number;
  duration?: number;
  tracks: readonly NleInterchangeTrack[];
  clips: Record<string, NleInterchangeClip> | readonly NleInterchangeClip[];
  mediaFiles?: readonly NleInterchangeMediaFile[];
  chapters?: readonly NleInterchangeMarker[];
  markers?: readonly NleInterchangeMarker[];
}

export interface ParsedOtioTrack {
  id: string;
  name: string;
  kind: 'video' | 'audio';
}

export interface ParsedOtioClip {
  id: string;
  trackId: string;
  name: string;
  kind: 'video' | 'audio';
  startSec: number;
  durationSec: number;
  sourceStartSec: number;
  sourceName: string;
}

export interface ParsedOtioTimeline {
  name: string;
  fps: number;
  tracks: ParsedOtioTrack[];
  clips: ParsedOtioClip[];
}

const MAX_OTIO_BYTES = 10 * 1024 * 1024; // 10 MiB safety cap
const MAX_OTIO_TRACKS = 256;
const MAX_OTIO_CLIPS = 50_000;

/**
 * CodeQL-clean single-pass XML entity escaper covering all 5 XML special characters.
 */
export function escapeXml(input: string): string {
  return String(input).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&apos;';
      default:
        return ch;
    }
  });
}

function sanitizeEdlText(input: string): string {
  return String(input)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function normalizeFps(fps?: number): number {
  if (typeof fps === 'number' && Number.isFinite(fps) && fps >= 1 && fps <= 240) {
    return fps;
  }
  return 30;
}

function normalizeClips(
  clips: Record<string, NleInterchangeClip> | readonly NleInterchangeClip[],
): NleInterchangeClip[] {
  const list = Array.isArray(clips) ? clips : Object.values(clips);
  return list.filter(
    (c) =>
      c &&
      !c.disabled &&
      Number.isFinite(c.startOnTimeline) &&
      Number.isFinite(c.duration) &&
      c.duration > 0,
  );
}

function resolveProjectDuration(
  project: NleInterchangeProject,
  clips: readonly NleInterchangeClip[],
): number {
  let maxEnd = typeof project.duration === 'number' && Number.isFinite(project.duration)
    ? Math.max(0, project.duration)
    : 0;
  for (const clip of clips) {
    const end = Math.max(0, clip.startOnTimeline) + Math.max(0, clip.duration);
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
}

function resolveAllMarkers(project: NleInterchangeProject): NleInterchangeMarker[] {
  const combined: NleInterchangeMarker[] = [];
  if (Array.isArray(project.chapters)) {
    for (const ch of project.chapters) {
      if (ch && Number.isFinite(ch.time) && typeof ch.label === 'string') {
        combined.push(ch);
      }
    }
  }
  if (Array.isArray(project.markers)) {
    for (const mk of project.markers) {
      if (mk && Number.isFinite(mk.time) && typeof mk.label === 'string') {
        combined.push(mk);
      }
    }
  }
  return combined.sort((a, b) => a.time - b.time);
}

/**
 * Formats seconds into FCPXML rational time (`N/Ds` or `0s`).
 */
export function toFcpxmlRationalTime(seconds: number, fps: number): string {
  const safeFps = normalizeFps(fps);
  const den = Math.max(1, Math.round(safeFps));
  const safeSec = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const frames = Math.round(safeSec * den);
  if (frames === 0) return '0s';
  return `${frames}/${den}s`;
}

/**
 * Formats seconds into non-drop-frame SMPTE timecode `HH:MM:SS:FF`.
 */
export function toSmpteTimecode(seconds: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(normalizeFps(fps)));
  const safeSec = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const totalFrames = Math.round(safeSec * safeFps);
  const frames = totalFrames % safeFps;
  const totalSeconds = Math.floor(totalFrames / safeFps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}:${pad2(frames)}`;
}

/**
 * Exports a ClipSafe project to valid Final Cut Pro X FCPXML 1.10.
 */
export function exportToFcpxml(
  project: NleInterchangeProject,
  options?: { fps?: number },
): string {
  const fps = normalizeFps(options?.fps ?? project.fps);
  const fpsInt = Math.max(1, Math.round(fps));
  const width =
    typeof project.width === 'number' && Number.isFinite(project.width) && project.width > 0
      ? Math.round(project.width)
      : 1920;
  const height =
    typeof project.height === 'number' && Number.isFinite(project.height) && project.height > 0
      ? Math.round(project.height)
      : 1080;
  const projectName = (project.projectName?.trim() || 'ClipSafe Project');
  const clips = normalizeClips(project.clips);
  const totalDuration = resolveProjectDuration(project, clips);
  const markers = resolveAllMarkers(project);

  const mediaById = new Map<string, NleInterchangeMediaFile>();
  if (Array.isArray(project.mediaFiles)) {
    for (const mf of project.mediaFiles) {
      if (mf && typeof mf.id === 'string') {
        mediaById.set(mf.id, mf);
      }
    }
  }

  // Build unique asset resource table
  const assetRefByKey = new Map<string, { refId: string; name: string; duration: number; hasVideo: boolean; hasAudio: boolean }>();
  let nextResourceIndex = 2;

  for (const clip of clips) {
    const key = clip.sourceFileId?.trim() || clip.sourceFileName?.trim() || clip.id;
    if (assetRefByKey.has(key)) continue;
    const media = clip.sourceFileId ? mediaById.get(clip.sourceFileId) : undefined;
    const name = media?.name || clip.sourceFileName || clip.label || `Clip ${clip.id}`;
    const duration =
      (media && typeof media.duration === 'number' && Number.isFinite(media.duration) && media.duration > 0
        ? media.duration
        : undefined) ??
      (typeof clip.sourceDuration === 'number' && Number.isFinite(clip.sourceDuration) && clip.sourceDuration > 0
        ? clip.sourceDuration
        : (clip.trimStart ?? 0) + clip.duration);
    const isAudioOnly = clip.type === 'audio';
    assetRefByKey.set(key, {
      refId: `r${nextResourceIndex}`,
      name,
      duration,
      hasVideo: !isAudioOnly,
      hasAudio: isAudioOnly || clip.type === 'video' || !clip.type,
    });
    nextResourceIndex += 1;
  }

  // Assign lanes: first video track is primary spine (lane 0), extra video/overlay/text tracks are positive lanes (+1, +2...), audio tracks are negative lanes (-1, -2...)
  const trackLaneById = new Map<string, number>();
  let primaryTrackId: string | null = null;
  let nextVideoLane = 1;
  let nextAudioLane = -1;

  for (const track of project.tracks) {
    if (track.type === 'audio') {
      trackLaneById.set(track.id, nextAudioLane);
      nextAudioLane -= 1;
    } else if (primaryTrackId === null && track.type === 'video') {
      primaryTrackId = track.id;
      trackLaneById.set(track.id, 0);
    } else {
      trackLaneById.set(track.id, nextVideoLane);
      nextVideoLane += 1;
    }
  }

  if (primaryTrackId === null && project.tracks.length > 0) {
    primaryTrackId = project.tracks[0].id;
    trackLaneById.set(primaryTrackId, 0);
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE fcpxml>',
    '<fcpxml version="1.10">',
    '  <resources>',
    `    <format id="r1" name="FFVideoFormat${height}p${fpsInt}" frameDuration="1/${fpsInt}s" width="${width}" height="${height}" />`,
  ];

  for (const asset of assetRefByKey.values()) {
    lines.push(
      `    <asset id="${asset.refId}" name="${escapeXml(asset.name)}" start="0s" duration="${toFcpxmlRationalTime(asset.duration, fps)}" hasVideo="${asset.hasVideo ? '1' : '0'}" hasAudio="${asset.hasAudio ? '1' : '0'}" />`,
    );
  }

  lines.push('  </resources>');
  lines.push('  <library>');
  lines.push(`    <event name="${escapeXml(projectName)}">`);
  lines.push(`      <project name="${escapeXml(projectName)}">`);
  lines.push(
    `        <sequence format="r1" duration="${toFcpxmlRationalTime(totalDuration, fps)}" tcStart="0s" tcFormat="NDF">`,
  );
  lines.push('          <spine>');

  const primaryClips = clips
    .filter((c) => (trackLaneById.get(c.trackId) ?? 0) === 0)
    .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));

  const secondaryClips = clips
    .filter((c) => (trackLaneById.get(c.trackId) ?? 0) !== 0)
    .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));

  // Render primary spine clips with explicit gaps when needed
  let spineCursor = 0;
  for (const clip of primaryClips) {
    const clipStart = Math.max(0, clip.startOnTimeline);
    if (clipStart > spineCursor + 1 / (fpsInt * 2)) {
      const gapDur = clipStart - spineCursor;
      lines.push(
        `            <gap name="Gap" offset="${toFcpxmlRationalTime(spineCursor, fps)}" duration="${toFcpxmlRationalTime(gapDur, fps)}" start="0s" />`,
      );
      spineCursor = clipStart;
    }
    const key = clip.sourceFileId?.trim() || clip.sourceFileName?.trim() || clip.id;
    const asset = assetRefByKey.get(key);
    const clipName = clip.label || clip.sourceFileName || `Clip ${clip.id}`;
    const trimStart = Math.max(0, clip.trimStart ?? 0);
    lines.push(
      `            <asset-clip ref="${asset?.refId ?? 'r1'}" offset="${toFcpxmlRationalTime(clipStart, fps)}" name="${escapeXml(clipName)}" duration="${toFcpxmlRationalTime(clip.duration, fps)}" start="${toFcpxmlRationalTime(trimStart, fps)}" />`,
    );
    spineCursor = Math.max(spineCursor, clipStart + clip.duration);
  }

  // Render connected secondary/audio lane clips
  for (const clip of secondaryClips) {
    const lane = trackLaneById.get(clip.trackId) ?? 1;
    const key = clip.sourceFileId?.trim() || clip.sourceFileName?.trim() || clip.id;
    const asset = assetRefByKey.get(key);
    const clipName = clip.label || clip.sourceFileName || `Clip ${clip.id}`;
    const trimStart = Math.max(0, clip.trimStart ?? 0);
    lines.push(
      `            <asset-clip ref="${asset?.refId ?? 'r1'}" lane="${lane}" offset="${toFcpxmlRationalTime(Math.max(0, clip.startOnTimeline), fps)}" name="${escapeXml(clipName)}" duration="${toFcpxmlRationalTime(clip.duration, fps)}" start="${toFcpxmlRationalTime(trimStart, fps)}" />`,
    );
  }

  // Render chapter/timeline markers
  for (const marker of markers) {
    const noteAttr = marker.note ? ` note="${escapeXml(marker.note)}"` : '';
    lines.push(
      `            <marker start="${toFcpxmlRationalTime(Math.max(0, marker.time), fps)}" duration="1/${fpsInt}s" value="${escapeXml(marker.label)}"${noteAttr} />`,
    );
  }

  lines.push('          </spine>');
  lines.push('        </sequence>');
  lines.push('      </project>');
  lines.push('    </event>');
  lines.push('  </library>');
  lines.push('</fcpxml>');

  return lines.join('\n');
}

/**
 * Exports a ClipSafe project to industry-standard CMX 3600 EDL text.
 */
export function exportToCmx3600Edl(
  project: NleInterchangeProject,
  options?: { fps?: number; title?: string },
): string {
  const fps = normalizeFps(options?.fps ?? project.fps);
  const rawTitle = options?.title ?? project.projectName ?? 'CLIPSAFE PROJECT';
  const title = (sanitizeEdlText(rawTitle) || 'CLIPSAFE PROJECT').toUpperCase();
  const clips = normalizeClips(project.clips).sort(
    (a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id),
  );
  const trackTypeById = new Map<string, string>(
    project.tracks.map((t) => [t.id, t.type]),
  );

  const lines: string[] = [
    `TITLE: ${title}`,
    'FCM: NON-DROP FRAME',
    '',
  ];

  clips.forEach((clip, index) => {
    const eventNum = String(index + 1).padStart(3, '0');
    const trackType = trackTypeById.get(clip.trackId) ?? clip.type ?? 'video';
    const channel = trackType === 'audio' ? 'A' : 'V';
    const srcIn = Math.max(0, clip.trimStart ?? 0);
    const srcOut = srcIn + clip.duration;
    const recIn = Math.max(0, clip.startOnTimeline);
    const recOut = recIn + clip.duration;

    lines.push(
      `${eventNum}  AX       ${channel.padEnd(5, ' ')} C        ${toSmpteTimecode(srcIn, fps)} ${toSmpteTimecode(srcOut, fps)} ${toSmpteTimecode(recIn, fps)} ${toSmpteTimecode(recOut, fps)}`,
    );
    const clipName = sanitizeEdlText(clip.sourceFileName || clip.label || clip.id) || `CLIP_${eventNum}`;
    lines.push(`* FROM CLIP NAME: ${clipName}`);
    lines.push('');
  });

  const markers = resolveAllMarkers(project);
  for (const marker of markers) {
    const label = sanitizeEdlText(marker.label);
    if (label) {
      lines.push(`* MARKER ${toSmpteTimecode(marker.time, fps)}: ${label}`);
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

interface OtioRationalTime {
  OTIO_SCHEMA: 'RationalTime.1';
  rate: number;
  value: number;
}

interface OtioTimeRange {
  OTIO_SCHEMA: 'TimeRange.1';
  start_time: OtioRationalTime;
  duration: OtioRationalTime;
}

function makeRationalTime(seconds: number, fps: number): OtioRationalTime {
  const safeSec = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return {
    OTIO_SCHEMA: 'RationalTime.1',
    rate: fps,
    value: Math.round(safeSec * fps),
  };
}

function makeTimeRange(startSec: number, durationSec: number, fps: number): OtioTimeRange {
  return {
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: makeRationalTime(startSec, fps),
    duration: makeRationalTime(durationSec, fps),
  };
}

/**
 * Exports a ClipSafe project to valid OpenTimelineIO (`.otio`) JSON.
 */
export function exportToOtio(
  project: NleInterchangeProject,
  options?: { fps?: number },
): string {
  const fps = normalizeFps(options?.fps ?? project.fps);
  const projectName = project.projectName?.trim() || 'ClipSafe Project';
  const clips = normalizeClips(project.clips);
  const markers = resolveAllMarkers(project);

  const clipsByTrack = new Map<string, NleInterchangeClip[]>();
  for (const clip of clips) {
    const list = clipsByTrack.get(clip.trackId);
    if (list) list.push(clip);
    else clipsByTrack.set(clip.trackId, [clip]);
  }

  const otioTracks = project.tracks.map((track, trackIdx) => {
    const trackClips = (clipsByTrack.get(track.id) ?? []).sort(
      (a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id),
    );
    const kind = track.type === 'audio' ? 'Audio' : 'Video';
    const children: unknown[] = [];

    let cursor = 0;
    for (const clip of trackClips) {
      const start = Math.max(0, clip.startOnTimeline);
      if (start > cursor + 0.0005) {
        children.push({
          OTIO_SCHEMA: 'Gap.1',
          name: '',
          source_range: makeTimeRange(0, start - cursor, fps),
        });
        cursor = start;
      }

      const clipName = clip.label || clip.sourceFileName || clip.id;
      const sourceName = clip.sourceFileName || clipName;
      children.push({
        OTIO_SCHEMA: 'Clip.2',
        name: clipName,
        source_range: makeTimeRange(Math.max(0, clip.trimStart ?? 0), clip.duration, fps),
        media_reference: {
          OTIO_SCHEMA: 'ExternalReference.1',
          name: sourceName,
          target_url: sourceName,
        },
        metadata: {
          clipsafe: {
            clipId: clip.id,
            trackId: track.id,
          },
        },
      });
      cursor = Math.max(cursor, start + clip.duration);
    }

    return {
      OTIO_SCHEMA: 'Track.1',
      name: track.label || `${kind} ${trackIdx + 1}`,
      kind,
      children,
      markers:
        trackIdx === 0
          ? markers.map((mk) => ({
              OTIO_SCHEMA: 'Marker.2',
              name: mk.label,
              marked_range: makeTimeRange(mk.time, 1 / fps, fps),
              color: 'GREEN',
            }))
          : [],
    };
  });

  const timeline = {
    OTIO_SCHEMA: 'Timeline.1',
    name: projectName,
    global_start_time: makeRationalTime(0, fps),
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      name: 'tracks',
      children: otioTracks,
    },
  };

  return JSON.stringify(timeline, null, 2);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseRationalTimeSeconds(raw: unknown, fallbackFps: number): { sec: number; rate: number } | null {
  if (!isPlainRecord(raw)) return null;
  if (raw.OTIO_SCHEMA !== 'RationalTime.1') return null;
  const value = raw.value;
  const rate = raw.rate;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const safeRate =
    typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : fallbackFps;
  return { sec: Math.max(0, value / safeRate), rate: safeRate };
}

/**
 * Safely parses and validates an OpenTimelineIO `.otio` JSON payload into a
 * normalized timeline representation. Rejects malformed JSON, wrong schemas,
 * and oversized payloads cleanly.
 */
export function parseOtioTimeline(jsonText: string): ParsedOtioTimeline {
  if (typeof jsonText !== 'string') {
    throw new Error('OTIO payload is empty.');
  }
  if (jsonText.length > MAX_OTIO_BYTES) {
    throw new Error(`OTIO payload exceeds maximum allowed size (${MAX_OTIO_BYTES} bytes).`);
  }
  if (jsonText.trim().length === 0) {
    throw new Error('OTIO payload is empty.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid OTIO JSON syntax.');
  }

  if (!isPlainRecord(parsed) || parsed.OTIO_SCHEMA !== 'Timeline.1') {
    throw new Error('Unsupported OTIO schema: expected Timeline.1.');
  }

  const stack = parsed.tracks;
  if (!isPlainRecord(stack) || stack.OTIO_SCHEMA !== 'Stack.1' || !Array.isArray(stack.children)) {
    throw new Error('Invalid OTIO timeline: missing Stack.1 tracks container.');
  }

  if (stack.children.length > MAX_OTIO_TRACKS) {
    throw new Error(`OTIO timeline exceeds maximum track limit (${MAX_OTIO_TRACKS}).`);
  }

  const globalStart = parseRationalTimeSeconds(parsed.global_start_time, 30);
  const fps = normalizeFps(globalStart?.rate ?? 30);
  const timelineName =
    typeof parsed.name === 'string' && parsed.name.trim().length > 0
      ? parsed.name.trim()
      : 'Imported OTIO Timeline';

  const tracks: ParsedOtioTrack[] = [];
  const clips: ParsedOtioClip[] = [];

  for (let tIdx = 0; tIdx < stack.children.length; tIdx += 1) {
    const rawTrack = stack.children[tIdx];
    if (!isPlainRecord(rawTrack) || rawTrack.OTIO_SCHEMA !== 'Track.1') {
      continue;
    }

    const kind: 'video' | 'audio' = rawTrack.kind === 'Audio' ? 'audio' : 'video';
    const trackId = `otio-track-${tIdx + 1}`;
    const trackName =
      typeof rawTrack.name === 'string' && rawTrack.name.trim().length > 0
        ? rawTrack.name.trim()
        : `${kind === 'audio' ? 'Audio' : 'Video'} ${tIdx + 1}`;

    tracks.push({ id: trackId, name: trackName, kind });

    const children = Array.isArray(rawTrack.children) ? rawTrack.children : [];
    let cursorSec = 0;

    for (let cIdx = 0; cIdx < children.length; cIdx += 1) {
      const item = children[cIdx];
      if (!isPlainRecord(item)) continue;

      const sourceRange = isPlainRecord(item.source_range) ? item.source_range : null;
      if (!sourceRange || sourceRange.OTIO_SCHEMA !== 'TimeRange.1') continue;

      const startParsed = parseRationalTimeSeconds(sourceRange.start_time, fps);
      const durParsed = parseRationalTimeSeconds(sourceRange.duration, fps);
      if (!startParsed || !durParsed || durParsed.sec <= 0) continue;

      if (item.OTIO_SCHEMA === 'Gap.1') {
        cursorSec += durParsed.sec;
        continue;
      }

      if (item.OTIO_SCHEMA === 'Clip.2' || item.OTIO_SCHEMA === 'Clip.1') {
        if (clips.length >= MAX_OTIO_CLIPS) {
          throw new Error(`OTIO timeline exceeds maximum clip limit (${MAX_OTIO_CLIPS}).`);
        }

        const clipName =
          typeof item.name === 'string' && item.name.trim().length > 0
            ? item.name.trim()
            : `Clip ${clips.length + 1}`;

        let sourceName = clipName;
        if (isPlainRecord(item.media_reference)) {
          const targetUrl = item.media_reference.target_url;
          const refName = item.media_reference.name;
          if (typeof refName === 'string' && refName.trim().length > 0) {
            sourceName = refName.trim();
          } else if (typeof targetUrl === 'string' && targetUrl.trim().length > 0) {
            sourceName = targetUrl.trim();
          }
        }

        clips.push({
          id: `otio-clip-${tIdx + 1}-${cIdx + 1}`,
          trackId,
          name: clipName,
          kind,
          startSec: Number(cursorSec.toFixed(6)),
          durationSec: Number(durParsed.sec.toFixed(6)),
          sourceStartSec: Number(startParsed.sec.toFixed(6)),
          sourceName,
        });

        cursorSec += durParsed.sec;
      }
    }
  }

  return {
    name: timelineName,
    fps,
    tracks,
    clips,
  };
}
