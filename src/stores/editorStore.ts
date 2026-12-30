import { create } from 'zustand';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { clampClipSpeed } from '@/lib/clipSpeed';
import { calculateRescaledClipDuration } from '@/lib/speedUtils';
import {
  computeRetimedDuration,
  normalizeSpeedRampPoints,
  type SpeedRampPoint,
} from '@/lib/speedRampEngine';
import {
  convertMotionTrackToKeyframes,
  type MotionTrackKeyframes,
  type MotionTrackPoint,
} from '@/lib/motionTracker';
import type { ChromaKeyConfig } from '@/lib/chromaKeyEngine';
import type { ShapeMaskConfig } from '@/lib/shapeMaskEngine';
import type { MotionPathKeyframeSet } from '@/lib/motionPathPresets';
import type { StabilizationKeyframeSet } from '@/lib/videoStabilizerEngine';
import {
  SAFE_AREA_GUIDE_PRESETS,
  SAFE_AREA_GUIDE_PRESET_MAP,
  type SafeAreaGuideId,
} from '@/lib/safeAreaGuides';
import {
  generateReframePanKeyframes,
  SMART_REFRAME_PRESET_MAP,
  type ReframeAspectRatio,
  type ReframeSubjectSample,
  type SmartReframeKeyframes,
} from '@/lib/smartReframeEngine';
import {
  clampTransitionDuration,
  computeTrackTransitionUpdates,
  DEFAULT_TRANSITION_DURATION,
  getTransitionLabel,
  normalizeTransitionType,
  type TransitionType,
} from '@/lib/transitions';
import type { HydratedDraft } from '@/lib/draftStorage';
import { deleteProjectMediaBlob } from '@/lib/projectPersistence';
import {
  DEFAULT_CHAPTER_COLORS,
  formatChapterTimestamp,
  sortChapters,
  type TimelineChapter,
} from '@/lib/chapters';
import { toSafeBlobUrl } from '@/lib/videoStoreLoader';
import {
  buildTextConfigFromPreset,
  getTextPresetById,
  type TextPresetId,
} from '@/lib/textPresets';
import {
  buildFiltersFromColorPreset,
  getColorPresetById,
  isColorLookFilter,
} from '@/lib/colorPresets';
import { formatTimecode } from '@/lib/formatBytes';
import {
  AUDIO_DSP_PRESET_MAP,
  DEFAULT_TRACK_AUDIO_DSP,
  getAudioDspPresetConfig,
  normalizeTrackAudioDspConfig,
  type AudioDspPresetId,
  type TrackAudioDspConfig,
} from '@/lib/audioDspEngine';

export type { TimelineChapter, TrackAudioDspConfig, AudioDspPresetId };

export const MAX_HISTORY_ENTRIES = 50;
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'quota-exceeded' | 'error';

export type TrackType = 'video' | 'audio' | 'text' | 'overlay';
export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';
export type ClipColorLabel = 'default' | 'blue' | 'emerald' | 'amber' | 'rose' | 'violet';
export type EditorToolMode = 'select' | 'blade' | 'ripple' | 'roll' | 'slip' | 'slide' | 'range';
export type ProxyStatus = 'idle' | 'generating' | 'ready' | 'unavailable' | 'error';
export type ProxyResolution = '540p' | '720p';

export const EDITOR_TOOL_MODES: readonly EditorToolMode[] = [
  'select',
  'blade',
  'ripple',
  'roll',
  'slip',
  'slide',
  'range',
] as const;

const VALID_EDITOR_TOOL_MODE_SET = new Set<string>(EDITOR_TOOL_MODES);

export const CLIP_COLOR_LABELS: readonly ClipColorLabel[] = [
  'default',
  'blue',
  'emerald',
  'amber',
  'rose',
  'violet',
] as const;

const VALID_CLIP_COLOR_LABEL_SET = new Set<string>(CLIP_COLOR_LABELS);

export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '16:9': { width: 1920, height: 1080, label: '16:9 Landscape' },
  '9:16': { width: 1080, height: 1920, label: '9:16 Vertical' },
  '1:1': { width: 1080, height: 1080, label: '1:1 Square' },
  '4:5': { width: 1080, height: 1350, label: '4:5 Portrait' },
};

export interface FilterConfig {
  id: string;
  type: string;
  label?: string;
  params: Record<string, number | string | boolean>;
}

export interface ClipTransform {
  x: number; // % offset from center (-100 to 100)
  y: number; // % offset from center (-100 to 100)
  scale: number; // 0.1 to 5
  rotation: number; // degrees (-360 to 360)
  flipH: boolean;
  flipV: boolean;
}

export interface CopiedClipAttributes {
  filters: FilterConfig[];
  transform?: ClipTransform;
  opacity: number;
  volume: number;
  muted?: boolean;
  fadeIn?: number;
  fadeOut?: number;
  colorLabel?: ClipColorLabel;
}

export const DEFAULT_CLIP_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  flipH: false,
  flipV: false,
};

export function hasModifiedClipOpacity(clip: Clip): boolean {
  return Math.abs((clip.opacity ?? 1) - 1) > 0.005;
}

export function hasModifiedClipRotation(clip: Clip): boolean {
  return Math.abs(clip.transform?.rotation ?? 0) > 0.005;
}

export function hasModifiedClipScale(clip: Clip): boolean {
  return Math.abs((clip.transform?.scale ?? 1) - 1) > 0.005;
}

export function hasModifiedClipPosition(clip: Clip): boolean {
  return Math.abs(clip.transform?.x ?? 0) > 0.005 || Math.abs(clip.transform?.y ?? 0) > 0.005;
}

export function hasModifiedClipFlip(clip: Clip): boolean {
  return Boolean(clip.transform?.flipH) || Boolean(clip.transform?.flipV);
}

export function hasModifiedClipVolume(clip: Clip): boolean {
  return Math.abs((clip.volume ?? 1) - 1) > 0.005;
}

export function isClipOverlappingRange(
  clip: Clip,
  inPoint: number | null,
  outPoint: number | null,
  duration: number,
): boolean {
  if (inPoint === null && outPoint === null) return false;
  const rangeStart = inPoint !== null ? inPoint : 0;
  const rangeEnd = outPoint !== null ? outPoint : duration;
  if (!Number.isFinite(rangeStart) || !Number.isFinite(rangeEnd) || rangeEnd <= rangeStart + 0.005) {
    return false;
  }
  const clipStart = clip.startOnTimeline;
  const clipEnd = clip.startOnTimeline + Math.max(0, clip.duration);
  return clipEnd > rangeStart + 0.005 && clipStart < rangeEnd - 0.005;
}

export function isClipAtPlayhead(
  clip: Clip,
  playhead: number,
  epsilon = 0.005,
): boolean {
  if (!Number.isFinite(playhead) || !Number.isFinite(epsilon)) return false;
  const clipStart = clip.startOnTimeline;
  const clipEnd = clip.startOnTimeline + Math.max(0, clip.duration);
  return clipStart <= playhead + epsilon && clipEnd >= playhead - epsilon;
}

export function isClipWithoutAudio(clip: Clip): boolean {
  return (
    clip.type === 'text' ||
    clip.type === 'image' ||
    clip.muted === true ||
    (clip.volume ?? 1) <= 0.005
  );
}

export function isShortClip(clip: Clip, maxSeconds = 1): boolean {
  if (!Number.isFinite(clip.duration) || !Number.isFinite(maxSeconds) || maxSeconds < 0) {
    return false;
  }
  return clip.duration <= maxSeconds + 0.005;
}

export function isLongClip(clip: Clip, minSeconds = 10): boolean {
  if (!Number.isFinite(clip.duration) || !Number.isFinite(minSeconds) || minSeconds < 0) {
    return false;
  }
  return clip.duration >= minSeconds - 0.005;
}

export function isClipOverlappingAnother(
  clip: Clip,
  clips: Clip[],
  epsilon = 0.005,
): boolean {
  if (
    !Number.isFinite(clip.startOnTimeline) ||
    !Number.isFinite(clip.duration) ||
    clip.duration <= 0 ||
    !Number.isFinite(epsilon) ||
    epsilon < 0
  ) {
    return false;
  }
  const aStart = clip.startOnTimeline;
  const aEnd = aStart + clip.duration;
  for (const other of clips) {
    if (other.id === clip.id || other.trackId !== clip.trackId) continue;
    if (!Number.isFinite(other.startOnTimeline) || !Number.isFinite(other.duration) || other.duration <= 0) {
      continue;
    }
    const bStart = other.startOnTimeline;
    const bEnd = bStart + other.duration;
    if (Math.min(aEnd, bEnd) - Math.max(aStart, bStart) > epsilon) {
      return true;
    }
  }
  return false;
}

export function hasModifiedClipTransform(clip: Clip): boolean {
  if ((clip.opacity ?? 1) !== 1) return true;
  const t = clip.transform;
  if (!t) return false;
  return (
    (t.x ?? 0) !== 0 ||
    (t.y ?? 0) !== 0 ||
    (t.scale ?? 1) !== 1 ||
    (t.rotation ?? 0) !== 0 ||
    Boolean(t.flipH) ||
    Boolean(t.flipV)
  );
}

export function hasActiveClipTransition(clip: Clip): boolean {
  const trIn = clip.transitionIn?.trim();
  const trOut = clip.transitionOut?.trim();
  return Boolean((trIn && trIn !== 'none') || (trOut && trOut !== 'none'));
}

export function hasAnyUnlockedTimelineGap(tracks: Track[], clips: Record<string, Clip>): boolean {
  const unlockedTrackIds = new Set(tracks.filter((t) => !t.locked).map((t) => t.id));
  if (unlockedTrackIds.size === 0) return false;
  const clipsByTrack = new Map<string, Clip[]>();
  for (const clip of Object.values(clips)) {
    if (!unlockedTrackIds.has(clip.trackId)) continue;
    const list = clipsByTrack.get(clip.trackId);
    if (list) list.push(clip);
    else clipsByTrack.set(clip.trackId, [clip]);
  }
  for (const trackClips of clipsByTrack.values()) {
    trackClips.sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));
    let cursor = 0;
    for (const c of trackClips) {
      const targetStart = Number(cursor.toFixed(3));
      if (Math.abs(c.startOnTimeline - targetStart) > 0.005) {
        return true;
      }
      cursor += c.duration;
    }
  }
  return false;
}

function resolveClipRawSourceDuration(clip: Clip, mediaFiles: MediaFile[]): number | undefined {
  const isMediaClip = clip.type === 'video' || clip.type === 'audio';
  if (!isMediaClip) return undefined;
  const media = mediaFiles.find((m) => m.id === clip.sourceFileId);
  if (media?.type === 'image') return undefined;
  if (media && Number.isFinite(media.duration) && media.duration > 0) {
    return media.duration;
  }
  if (clip.sourceDuration && Number.isFinite(clip.sourceDuration) && clip.sourceDuration > 0) {
    return clip.sourceDuration;
  }
  return undefined;
}

export function isClipTrimmed(clip: Clip, mediaFiles: MediaFile[]): boolean {
  const rawSourceDuration = resolveClipRawSourceDuration(clip, mediaFiles);
  if (rawSourceDuration === undefined) return false;
  const speed = clampClipSpeed(clip.speed);
  const fullDuration = Number((rawSourceDuration / speed).toFixed(3));
  const currentTrimStart = Number.isFinite(clip.trimStart) ? clip.trimStart : 0;
  return Math.abs(currentTrimStart) > 0.005 || Math.abs(clip.duration - fullDuration) > 0.005;
}

export function isClipUntrimmed(clip: Clip, mediaFiles: MediaFile[]): boolean {
  const rawSourceDuration = resolveClipRawSourceDuration(clip, mediaFiles);
  if (rawSourceDuration === undefined) return false;
  return !isClipTrimmed(clip, mediaFiles);
}

export interface TextClipConfig {
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  backgroundColor: string;
  align: 'left' | 'center' | 'right';
  bold: boolean;
  preset?: 'title' | 'subtitle' | 'lower-third' | 'callout';
}

export interface Clip {
  id: string;
  trackId: string;
  type?: 'video' | 'audio' | 'image' | 'text' | 'overlay';
  sourceFileId: string;
  sourceFileName: string;
  startOnTimeline: number;
  trimStart: number;
  trimEnd: number;
  duration: number;
  sourceDuration?: number;
  filters: FilterConfig[];
  color: string;
  colorLabel?: ClipColorLabel;
  disabled?: boolean;
  label: string;
  opacity: number;
  volume: number;
  muted?: boolean;
  speed: number;
  speedRamp?: {
    presetId?: string;
    points: SpeedRampPoint[];
  };
  motionTrackKeyframes?: MotionTrackKeyframes;
  motionPathKeyframes?: MotionPathKeyframeSet;
  stabilizationKeyframes?: StabilizationKeyframeSet;
  chromaKey?: ChromaKeyConfig;
  shapeMask?: ShapeMaskConfig;
  smartReframeKeyframes?: SmartReframeKeyframes;
  fadeIn?: number;
  fadeOut?: number;
  transform?: ClipTransform;
  textContent?: TextClipConfig;
  transitionIn?: string;
  transitionOut?: string;
  transitionDuration?: number;
  isCompound?: boolean;
  compoundClipId?: string;
}

export interface CompoundClipDefinition {
  id: string;
  name: string;
  duration: number;
  childClips: Clip[];
  createdAt: number;
}

export interface Track {
  id: string;
  type: TrackType;
  label: string;
  muted: boolean;
  solo?: boolean;
  locked: boolean;
  visible?: boolean;
  height: number;
  volume?: number;
}

export interface MediaFile {
  id: string;
  file?: File;
  url: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  type: 'video' | 'audio' | 'image';
  addedAt: number;
  thumbnailUrl?: string;
  waveform?: number[];
  isOffline?: boolean;
  proxyUrl?: string;
  proxyStatus?: ProxyStatus;
  proxyResolution?: ProxyResolution;
  proxyProgress?: number;
}

export function isMediaFileOffline(
  media: Pick<MediaFile, 'isOffline' | 'url' | 'file'> | null | undefined,
): boolean {
  if (!media) return true;
  return Boolean(media.isOffline || !media.url || !media.file);
}

export function getUnusedMediaIds(
  mediaFiles: MediaFile[],
  clips: Record<string, Clip>,
): string[] {
  const usedMediaIds = new Set<string>();
  for (const clip of Object.values(clips)) {
    if (clip.sourceFileId) {
      usedMediaIds.add(clip.sourceFileId);
    }
  }
  return mediaFiles.filter((m) => !usedMediaIds.has(m.id)).map((m) => m.id);
}

export interface BeatMarker {
  time: number;
  strength: number;
  label?: string;
  color?: string;
}

export interface HistorySnapshot {
  tracks: Track[];
  clips: Record<string, Clip>;
  compoundClips?: Record<string, CompoundClipDefinition>;
  trackAudioDsp?: Record<string, TrackAudioDspConfig>;
  mediaFiles?: MediaFile[];
  chapters?: TimelineChapter[];
  beatMarkers?: BeatMarker[];
  bpm?: number;
  inPoint?: number | null;
  outPoint?: number | null;
  duration?: number;
  selection?: string[];
  description: string;
}

export type HistoryEntry = HistorySnapshot;
export type HistoryOption = boolean | { recordHistory?: boolean };

export interface SerializableProjectState {
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  tracks: Track[];
  clips: Record<string, Clip>;
  compoundClips?: Record<string, CompoundClipDefinition>;
  trackAudioDsp?: Record<string, TrackAudioDspConfig>;
  chapters?: TimelineChapter[];
  inPoint?: number | null;
  outPoint?: number | null;
  duration: number;
  playhead?: number;
  zoom?: number;
  beatMarkers?: BeatMarker[];
  bpm?: number;
  rippleMode?: boolean;
  updatedAt: number;
}

interface EditorState {
  projectId: string;
  activeProjectId: string;
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  mediaFiles: MediaFile[];
  tracks: Track[];
  clips: Record<string, Clip>;
  compoundClips: Record<string, CompoundClipDefinition>;
  trackAudioDsp: Record<string, TrackAudioDspConfig>;
  playhead: number;
  zoom: number;
  duration: number;
  selection: string[];
  isPlaying: boolean;
  snapEnabled: boolean;
  playbackRate: number;
  loopPlayback: boolean;
  // History stacks (past & future for lossless undo/redo)
  history: HistorySnapshot[];
  past: HistoryEntry[];
  future: HistorySnapshot[];
  historyIndex: number;
  activeHistoryTransaction: HistoryEntry | null;
  saveStatus: SaveStatus;
  hasUnsavedChanges: boolean;
  // Beat sync & ripple
  beatMarkers: BeatMarker[];
  bpm: number;
  rippleMode: boolean;
  // Pro NLE tool mode, hover skimmer & 4K proxy playback toggle
  activeTool: EditorToolMode;
  skimmerTime: number | null;
  skimmerEnabled: boolean;
  proxyMode: boolean;
  activeMulticamAngle: number;
  gangSyncEnabled: boolean;
  // Non-history broadcast/social safe-area monitor overlay guide preference
  activeSafeAreaGuide: SafeAreaGuideId | null;
  // Named timeline chapter markers
  chapters: TimelineChapter[];
  // In/Out export range markers (seconds, null when unset)
  inPoint: number | null;
  outPoint: number | null;
  // In-memory copied clip attributes clipboard
  copiedClipAttributes: CopiedClipAttributes | null;
  // Accessibility live region
  liveAnnouncement: string;
  lastSavedAt: number | null;

  setActiveProjectId: (id: string) => void;
  setProjectName: (n: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setFps: (fps: number) => void;
  addMediaFile: (file: MediaFile) => void;
  setMediaWaveform: (mediaId: string, waveform: number[]) => void;
  setMediaProxyState: (
    mediaId: string,
    patch: Partial<Pick<MediaFile, 'proxyUrl' | 'proxyStatus' | 'proxyResolution' | 'proxyProgress'>>,
  ) => void;
  removeMediaFile: (id: string) => void;
  removeUnusedMedia: () => number;
  relinkMediaFile: (mediaId: string, file: File) => Promise<boolean>;
  relinkMediaFiles: (files: File[]) => Promise<{ relinkedIds: string[]; unmatchedFiles: File[] }>;
  importAndAddToTimeline: (file: MediaFile) => string;
  importMediaBatchToTimeline: (mediaList: MediaFile[]) => void;
  addMediaToTimeline: (mediaId: string) => void;
  addTrack: (type: TrackType, label?: string) => string;
  removeTrack: (id: string) => void;
  reorderTracks: (fromIndex: number, toIndex: number) => void;
  renameTrack: (trackId: string, name: string) => void;
  setTrackVolume: (trackId: string, volume: number) => void;
  toggleTrackMute: (id: string) => void;
  toggleTrackSolo: (id: string) => void;
  clearAllTrackSolos: () => number;
  unmuteAllTracks: () => number;
  resetAllTrackVolumes: () => number;
  unlockAllTracks: () => number;
  showAllTracks: () => number;
  removeEmptyTracks: () => number;
  toggleTrackLock: (id: string) => void;
  toggleTrackVisibility: (id: string) => void;
  addClip: (clip: Clip) => void;
  addTextClip: (text?: string, startTime?: number) => string;
  addTextPresetClip: (presetId: TextPresetId, startTime?: number) => string | null;
  applyTextPresetToClip: (clipId: string, presetId: TextPresetId) => boolean;
  updateClip: (id: string, updates: Partial<Clip>, recordHistory?: HistoryOption) => void;
  updateClipTransform: (id: string, transform: Partial<ClipTransform>) => void;
  removeClip: (id: string) => void;
  rippleDeleteClip: (id: string) => void;
  rippleDeleteSelected: () => void;
  closeGapBeforeClip: (clipId: string) => boolean;
  closeAllGapsOnTrack: (trackId: string) => boolean;
  moveClip: (id: string, newStart: number, newTrackId?: string, recordHistory?: HistoryOption) => void;
  moveClipToPlayhead: (clipId: string) => boolean;
  trimClipLeft: (id: string, newStart: number, recordHistory?: HistoryOption) => void;
  trimClipRight: (id: string, newDuration: number, recordHistory?: HistoryOption) => void;
  trimClipStartToPlayhead: (clipId?: string, ripple?: boolean) => boolean;
  trimClipEndToPlayhead: (clipId?: string, ripple?: boolean) => boolean;
  nudgeClip: (id: string, deltaSeconds: number) => void;
  nudgeSelectedClips: (deltaSeconds: number) => number;
  trimClipEdge: (id: string, edge: 'left' | 'right', deltaSeconds: number) => void;
  moveClipToAdjacentTrack: (id: string, direction: 'up' | 'down') => void;
  selectAdjacentClip: (direction: 'prev' | 'next') => void;
  announce: (message: string) => void;
  splitClipAtPlayhead: () => void;
  splitAllAtPlayhead: () => number;
  selectClipsFromPlayhead: (trackId?: string) => number;
  selectClipsOnTrack: (trackId: string) => number;
  invertClipSelection: () => number;
  resetClipTrim: (clipId: string) => boolean;
  resetAllClipSpeeds: () => number;
  selectDisabledClips: () => number;
  clearAllClipFilters: () => number;
  unmuteAllClips: () => number;
  clearAllClipColorLabels: () => number;
  selectClipsByColorLabel: (colorLabel: ClipColorLabel) => number;
  clearAllTransitions: () => number;
  resetAllClipTransforms: () => number;
  selectClipsWithFilters: () => number;
  clearAllAudioFades: () => number;
  resetAllClipVolumes: () => number;
  selectMutedClips: () => number;
  selectClipsWithTransitions: () => number;
  selectClipsWithModifiedSpeed: () => number;
  closeAllGapsAllTracks: () => number;
  selectTextClips: () => number;
  selectAudioClips: () => number;
  selectVideoClips: () => number;
  selectImageClips: () => number;
  resetAllClipTrims: () => number;
  resetAllClipOpacities: () => number;
  selectClipsWithAudioFades: () => number;
  selectTrimmedClips: () => number;
  resetAllClipRotations: () => number;
  selectClipsWithModifiedOpacity: () => number;
  selectClipsWithModifiedScale: () => number;
  resetAllClipScales: () => number;
  selectClipsWithModifiedPosition: () => number;
  selectClipsWithModifiedRotation: () => number;
  resetAllClipPositions: () => number;
  selectFlippedClips: () => number;
  resetAllClipFlips: () => number;
  selectClipsWithColorLabels: () => number;
  selectClipsWithModifiedVolume: () => number;
  selectClipsInRange: () => number;
  selectClipsWithKeyframes: () => number;
  selectClipsAtPlayhead: () => number;
  selectClipsBeforePlayhead: (trackId?: string) => number;
  selectClipsWithOfflineMedia: () => number;
  selectClipsOnHiddenTracks: () => number;
  selectClipsOnMutedTracks: () => number;
  selectClipsOnSoloTracks: () => number;
  removeDisabledClips: () => number;
  selectClipsUsingSameMedia: (clipId?: string) => number;
  selectClipsWithoutAudio: () => number;
  removeMutedClips: () => number;
  selectShortClips: (maxSeconds?: number) => number;
  selectClipsWithoutColorLabel: () => number;
  removeTextClips: () => number;
  selectLongClips: (minSeconds?: number) => number;
  selectUntrimmedClips: () => number;
  removeImageClips: () => number;
  selectOverlappingClips: () => number;
  selectClipsWithDefaultTransform: () => number;
  removeAudioClips: () => number;
  selectClipsWithoutFilters: () => number;
  selectClipsWithoutTransitions: () => number;
  removeVideoClips: () => number;
  selectClipsWithoutKeyframes: () => number;
  selectClipsAtDefaultSpeed: () => number;
  removeOfflineMediaClips: () => number;
  selectClipsWithoutAudioFades: () => number;
  selectClipsAtDefaultVolume: () => number;
  removeClipsOnHiddenTracks: () => number;
  selectClipsOutsideRange: () => number;
  selectEnabledClips: () => number;
  removeClipsOnMutedTracks: () => number;
  selectUnmutedClips: () => number;
  selectClipsOnVisibleTracks: () => number;
  removeClipsOutsideRange: () => number;
  selectClipsOnUnmutedTracks: () => number;
  selectClipsWithOnlineMedia: () => number;
  removeShortClips: (maxSeconds?: number) => number;
  selectClipsWithAudio: () => number;
  selectClipsOnNonSoloTracks: () => number;
  removeLongClips: (minSeconds?: number) => number;
  applySilenceCuts: (
    clipId: string,
    keepSegments: Array<{ start: number; end: number }>,
    ripple?: boolean,
  ) => number;
  setClipColorLabel: (clipId: string, colorLabel: ClipColorLabel) => void;
  setSelectedClipsColorLabel: (colorLabel: ClipColorLabel) => number;
  setSelectedClipsMuted: (muted: boolean) => number;
  toggleSelectedClipsDisabled: () => void;
  enableAllDisabledClips: () => number;
  copyClipAttributes: (clipId?: string) => boolean;
  pasteClipAttributes: (targetClipIds?: string[]) => number;
  insertFreezeFrame: (file: File, blobUrl: string, durationSec?: number) => string | null;
  detachAudioFromClip: (clipId: string) => string | null;
  duplicateClip: (clipId: string) => string | null;
  duplicateSelected: () => void;
  deleteSelected: () => void;
  selectAll: () => void;
  selectAllUnlockedClips: () => void;
  toggleClipSelection: (clipId: string) => void;
  addFilterToClip: (clipId: string, filter: FilterConfig) => void;
  applyColorPresetToClip: (clipId: string, presetId: string | null) => boolean;
  updateFilterOnClip: (clipId: string, filterId: string, params: Record<string, number | string | boolean>) => void;
  removeFilterFromClip: (clipId: string, filterId: string) => void;
  clearClipFilters: (clipId: string) => boolean;
  reorderFilters: (clipId: string, fromIdx: number, toIdx: number) => void;
  setClipOpacity: (clipId: string, opacity: number) => void;
  setClipVolume: (clipId: string, volume: number) => void;
  setClipSpeed: (clipId: string, speed: number) => void;
  setClipTransition: (
    clipId: string,
    edge: 'in' | 'out',
    transitionType: string | undefined,
    duration?: number,
  ) => void;
  applyTransitionToTrack: (
    trackId: string,
    transitionType: TransitionType | 'none',
    duration?: number,
  ) => number;
  setPlayhead: (time: number) => void;
  stepFrame: (frames: number) => void;
  setPlaying: (v: boolean) => void;
  setZoom: (z: number) => void;
  zoomToFit: (viewportWidth?: number) => void;
  setDuration: (d: number) => void;
  setPlaybackRate: (r: number) => void;
  shuttleBackward: () => void;
  shuttlePause: () => void;
  shuttleForward: () => void;
  toggleLoopPlayback: () => void;
  selectClip: (id: string, multi?: boolean) => void;
  clearSelection: () => void;
  pushHistory: (desc: string) => void;
  beginHistoryTransaction: (desc: string) => void;
  commitHistoryTransaction: () => void;
  undo: () => void;
  redo: () => void;
  jumpToHistory: (direction: 'past' | 'future', index: number) => void;
  setSaveStatus: (status: SaveStatus) => void;
  setHasUnsavedChanges: (dirty: boolean) => void;
  hydrateDraft: (draft: HydratedDraft) => void;
  toggleSnap: () => void;
  triggerImport: () => void;
  // Beat sync
  setBeatMarkers: (markers: BeatMarker[], bpm: number) => void;
  addBeatMarkers: (
    beats: Array<{ timeSeconds: number; label?: string; strength?: number }>,
    color?: string,
  ) => number;
  clearBeatMarkers: () => number;
  snapToNearestBeat: () => void;
  // Scene-cut / beat multi-split & text-based transcript editing
  splitClipAtTimestamps: (clipId: string, cutTimestamps: number[]) => number;
  applyTranscriptDeletions: (
    deleteRanges: Array<{ startSeconds: number; endSeconds: number }>,
  ) => number;
  // Speed ramp retiming & motion tracking keyframe pinning
  applyClipSpeedRamp: (
    clipId: string,
    points: SpeedRampPoint[],
    presetId?: string,
  ) => boolean;
  applyMotionTrackKeyframes: (
    clipId: string,
    trackPoints: MotionTrackPoint[],
    frameWidth: number,
    frameHeight: number,
  ) => number;
  // Chroma key green-screen & geometric shape mask mattes
  setClipChromaKey: (clipId: string, config: ChromaKeyConfig | undefined) => boolean;
  setClipShapeMask: (clipId: string, config: ShapeMaskConfig | undefined) => boolean;
  // Broadcast safe-area monitor overlay guides (non-history UI preference)
  setActiveSafeAreaGuide: (guide: SafeAreaGuideId | null) => void;
  cycleSafeAreaGuide: () => SafeAreaGuideId | null;
  // Aspect-ratio Smart Reframe keyframe generator
  applySmartReframeToClip: (
    clipId: string,
    targetAspect: ReframeAspectRatio,
    samples?: ReframeSubjectSample[],
  ) => number;
  toggleRippleMode: () => void;
  // Pro NLE tools, skimmer & proxy mode
  setActiveTool: (tool: EditorToolMode) => void;
  setSkimmerTime: (time: number | null) => void;
  toggleSkimmer: () => void;
  toggleProxyMode: () => void;
  setProxyMode: (enabled: boolean) => void;
  slipClip: (clipId: string, deltaSec: number) => boolean;
  slideClip: (clipId: string, deltaSec: number) => boolean;
  rollEdit: (leftClipId: string, rightClipId: string, deltaSec: number) => boolean;
  createCompoundClip: (clipIds?: string[], name?: string) => string | null;
  breakApartCompoundClip: (compoundClipId: string) => number;
  // Multi-cam sync & angle switching
  syncMulticamClips: (clipIds: string[], offsetsByClipId: Record<string, number>) => number;
  setActiveMulticamAngle: (angleIndex: number) => void;
  // Pro 3-point editing & Source/Program gang sync
  clearInOutPoints: () => void;
  liftRange: (start: number, end: number) => number;
  extractRange: (start: number, end: number) => number;
  insertGapOrRippleShift: (atTime: number, duration: number) => number;
  toggleGangSync: () => void;
  // Track-level Broadcast Audio DSP & Auto-Ducking
  setTrackAudioDsp: (trackId: string, patch: Partial<TrackAudioDspConfig>) => boolean;
  applyTrackAudioPreset: (trackId: string, presetId: AudioDspPresetId) => boolean;
  autoDuckMusicUnderDialogue: (
    dialogueTrackId: string,
    musicTrackId: string,
    duckDepthDb?: number,
  ) => boolean;
  // Chapters
  addChapter: (time: number, label?: string, color?: string) => string;
  updateChapter: (id: string, patch: Partial<Pick<TimelineChapter, 'time' | 'label' | 'color'>>) => void;
  removeChapter: (id: string) => void;
  clearChapters: () => void;
  // In/Out export range
  setInPoint: (time: number | null) => void;
  setOutPoint: (time: number | null) => void;
  setInOutToClip: (clipId: string) => boolean;
  clearInOutRange: () => void;
  // Persistence
  setLastSavedAt: (ts: number | null) => void;
  hydrateProject: (data: SerializableProjectState, mediaFiles: MediaFile[], projectId?: string) => void;
  resetProject: (nextProjectId?: string) => void;
}

const TRACK_COLORS = [
  'hsl(217 91% 60%)',
  'hsl(262 83% 58%)',
  'hsl(142 71% 45%)',
  'hsl(38 92% 50%)',
  'hsl(340 82% 52%)',
  'hsl(188 86% 43%)',
];
let colorIdx = 0;

const genId = () => crypto.randomUUID();

function cloneTracks(tracks: Track[]): Track[] {
  return tracks.map((t) => ({ ...t }));
}

function cloneChapters(chapters: TimelineChapter[]): TimelineChapter[] {
  return chapters.map((c) => ({ ...c }));
}

function cloneBeatMarkers(markers: BeatMarker[]): BeatMarker[] {
  return markers.map((m) => ({ ...m }));
}

function cloneMediaFiles(mediaFiles: MediaFile[]): MediaFile[] {
  return mediaFiles.map((m) => ({
    ...m,
    waveform: m.waveform ? [...m.waveform] : undefined,
  }));
}

function cloneSingleClip(c: Clip): Clip {
  return {
    ...c,
    filters: c.filters.map((f) => ({ ...f, params: { ...f.params } })),
    transform: c.transform ? { ...c.transform } : undefined,
    textContent: c.textContent ? { ...c.textContent } : undefined,
    speedRamp: c.speedRamp
      ? {
          presetId: c.speedRamp.presetId,
          points: c.speedRamp.points.map((pt) => ({ ...pt })),
        }
      : undefined,
    motionTrackKeyframes: c.motionTrackKeyframes
      ? {
          positionX: c.motionTrackKeyframes.positionX.map((kf) => ({ ...kf })),
          positionY: c.motionTrackKeyframes.positionY.map((kf) => ({ ...kf })),
        }
      : undefined,
    chromaKey: c.chromaKey ? { ...c.chromaKey } : undefined,
    shapeMask: c.shapeMask ? { ...c.shapeMask } : undefined,
    smartReframeKeyframes: c.smartReframeKeyframes
      ? {
          targetAspect: c.smartReframeKeyframes.targetAspect,
          positionX: c.smartReframeKeyframes.positionX.map((kf) => ({ ...kf })),
          positionY: c.smartReframeKeyframes.positionY.map((kf) => ({ ...kf })),
          scale: c.smartReframeKeyframes.scale.map((kf) => ({ ...kf })),
        }
      : undefined,
  };
}

function cloneClips(clips: Record<string, Clip>): Record<string, Clip> {
  const out: Record<string, Clip> = {};
  for (const [k, c] of Object.entries(clips)) {
    out[k] = cloneSingleClip(c);
  }
  return out;
}

function cloneCompoundClips(
  compoundClips: Record<string, CompoundClipDefinition>,
): Record<string, CompoundClipDefinition> {
  const out: Record<string, CompoundClipDefinition> = {};
  for (const [k, def] of Object.entries(compoundClips)) {
    out[k] = {
      ...def,
      childClips: def.childClips.map((child) => cloneSingleClip(child)),
    };
  }
  return out;
}

function cloneTrackAudioDsp(
  dspMap: Record<string, TrackAudioDspConfig>,
): Record<string, TrackAudioDspConfig> {
  const map = new Map<string, TrackAudioDspConfig>();
  for (const [trackId, cfg] of Object.entries(dspMap)) {
    map.set(trackId, { ...cfg });
  }
  return Object.fromEntries(map);
}

function getTrackAudioDspConfig(
  dspMap: Record<string, TrackAudioDspConfig>,
  trackId: string,
): TrackAudioDspConfig {
  const map = new Map<string, TrackAudioDspConfig>(Object.entries(dspMap));
  const existing = map.get(trackId);
  return existing ? { ...existing } : { ...DEFAULT_TRACK_AUDIO_DSP };
}

function withTrackAudioDspEntry(
  dspMap: Record<string, TrackAudioDspConfig>,
  trackId: string,
  config: TrackAudioDspConfig,
): Record<string, TrackAudioDspConfig> {
  const map = new Map<string, TrackAudioDspConfig>(Object.entries(dspMap));
  map.set(trackId, config);
  return Object.fromEntries(map);
}

function shouldRecordHistory(option: HistoryOption | undefined, defaultValue = true): boolean {
  if (option === undefined) return defaultValue;
  return typeof option === 'boolean' ? option : (option.recordHistory ?? defaultValue);
}

function buildHistoryState(
  s: Pick<EditorState, 'tracks' | 'clips' | 'compoundClips' | 'trackAudioDsp' | 'mediaFiles' | 'chapters' | 'beatMarkers' | 'bpm' | 'inPoint' | 'outPoint' | 'duration' | 'selection' | 'past' | 'activeHistoryTransaction'>,
  desc: string,
): Pick<EditorState, 'history' | 'past' | 'future' | 'historyIndex'> | null {
  if (s.activeHistoryTransaction) return null;
  const snapshot: HistorySnapshot = {
    tracks: cloneTracks(s.tracks),
    clips: cloneClips(s.clips),
    compoundClips: cloneCompoundClips(s.compoundClips),
    trackAudioDsp: cloneTrackAudioDsp(s.trackAudioDsp),
    mediaFiles: cloneMediaFiles(s.mediaFiles),
    chapters: cloneChapters(s.chapters),
    beatMarkers: cloneBeatMarkers(s.beatMarkers),
    bpm: s.bpm,
    inPoint: s.inPoint,
    outPoint: s.outPoint,
    duration: s.duration,
    selection: [...s.selection],
    description: desc,
  };
  const nextHistory = [...s.past, snapshot];
  if (nextHistory.length > MAX_HISTORY_ENTRIES) {
    nextHistory.splice(0, nextHistory.length - MAX_HISTORY_ENTRIES);
  }
  return {
    history: nextHistory,
    past: nextHistory,
    future: [],
    historyIndex: nextHistory.length - 1,
  };
}

function defaultTracks(): Track[] {
  return [
    { id: 'v1', type: 'video', label: 'V1', muted: false, solo: false, locked: false, visible: true, height: 68 },
    { id: 't1', type: 'text', label: 'T1', muted: false, solo: false, locked: false, visible: true, height: 44 },
    { id: 'a1', type: 'audio', label: 'A1', muted: false, solo: false, locked: false, visible: true, height: 52 },
  ];
}

function defaultTrackHeight(type: TrackType): number {
  switch (type) {
    case 'video': return 68;
    case 'audio': return 52;
    case 'overlay': return 52;
    case 'text': return 44;
  }
}

function defaultTrackPrefix(type: TrackType): string {
  switch (type) {
    case 'video': return 'V';
    case 'audio': return 'A';
    case 'text': return 'T';
    case 'overlay': return 'FX';
  }
}

function findAdjacentClip(
  clips: Record<string, Clip>,
  clip: Clip,
  edge: 'in' | 'out',
): Clip | undefined {
  const tolerance = 0.15;
  const clipEnd = clip.startOnTimeline + clip.duration;
  let best: Clip | undefined;
  let bestGap = Infinity;

  for (const candidate of Object.values(clips)) {
    if (candidate.id === clip.id || candidate.trackId !== clip.trackId) continue;
    if (edge === 'in') {
      const candidateEnd = candidate.startOnTimeline + candidate.duration;
      const gap = Math.abs(clip.startOnTimeline - candidateEnd);
      if (gap <= tolerance && gap < bestGap) {
        bestGap = gap;
        best = candidate;
      }
    } else {
      const gap = Math.abs(candidate.startOnTimeline - clipEnd);
      if (gap <= tolerance && gap < bestGap) {
        bestGap = gap;
        best = candidate;
      }
    }
  }
  return best;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectId: 'default-project',
  activeProjectId: 'default-project',
  projectName: 'Untitled Project',
  aspectRatio: '16:9',
  fps: 30,
  mediaFiles: [],
  tracks: defaultTracks(),
  clips: {},
  compoundClips: {},
  trackAudioDsp: {},
  playhead: 0,
  zoom: 80,
  duration: 60,
  selection: [],
  isPlaying: false,
  snapEnabled: true,
  playbackRate: 1,
  loopPlayback: false,
  history: [],
  past: [],
  future: [],
  historyIndex: -1,
  activeHistoryTransaction: null,
  saveStatus: 'idle',
  hasUnsavedChanges: false,
  beatMarkers: [],
  bpm: 0,
  rippleMode: false,
  activeTool: 'select',
  skimmerTime: null,
  skimmerEnabled: true,
  proxyMode: false,
  activeMulticamAngle: 0,
  gangSyncEnabled: false,
  activeSafeAreaGuide: null,
  chapters: [],
  inPoint: null,
  outPoint: null,
  copiedClipAttributes: null,
  liveAnnouncement: '',
  lastSavedAt: null,

  announce: (message) => set({ liveAnnouncement: message }),

  setActiveProjectId: (id) => set({ projectId: id, activeProjectId: id }),
  setProjectName: (n) => set({ projectName: n }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setFps: (fps) => set({ fps: Math.max(12, Math.min(120, fps)) }),
  addMediaFile: (file) => set((s) => ({ mediaFiles: [...s.mediaFiles, file] })),
  setMediaWaveform: (mediaId, waveform) =>
    set((s) => {
      const idx = s.mediaFiles.findIndex((f) => f.id === mediaId);
      if (idx === -1) return s;
      const next = [...s.mediaFiles];
      next[idx] = { ...next[idx], waveform };
      return { mediaFiles: next };
    }),
  setMediaProxyState: (mediaId, patch) =>
    set((s) => {
      const idx = s.mediaFiles.findIndex((f) => f.id === mediaId);
      if (idx === -1) return s;
      const existing = s.mediaFiles[idx];
      if (
        patch.proxyUrl &&
        existing.proxyUrl &&
        existing.proxyUrl !== patch.proxyUrl &&
        existing.proxyUrl.startsWith('blob:') &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(existing.proxyUrl);
      }
      const next = [...s.mediaFiles];
      next[idx] = { ...existing, ...patch };
      return { mediaFiles: next };
    }),
  removeMediaFile: (id) => {
    const existing = get().mediaFiles.find((f) => f.id === id);
    if (existing?.url.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(existing.url);
    }
    if (existing?.proxyUrl?.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(existing.proxyUrl);
    }
    void deleteProjectMediaBlob(id);
    set((s) => ({ mediaFiles: s.mediaFiles.filter((f) => f.id !== id) }));
  },

  removeUnusedMedia: () => {
    const state = get();
    const unusedIds = getUnusedMediaIds(state.mediaFiles, state.clips);
    if (unusedIds.length === 0) {
      set({ liveAnnouncement: 'No unused media to remove' });
      return 0;
    }
    const unusedSet = new Set(unusedIds);
    const historyPatch = buildHistoryState(state, 'Remove unused media');
    const nextMediaFiles = state.mediaFiles.filter((m) => !unusedSet.has(m.id));
    set({
      ...(historyPatch ?? {}),
      mediaFiles: nextMediaFiles,
      hasUnsavedChanges: true,
      liveAnnouncement: `Removed ${unusedIds.length} unused media ${unusedIds.length === 1 ? 'item' : 'items'}`,
    });
    return unusedIds.length;
  },

  relinkMediaFile: async (mediaId, file) => {
    const existing = get().mediaFiles.find((f) => f.id === mediaId);
    if (!existing) return false;

    const { buildMediaFile } = await import('@/lib/mediaImport');
    const hydrated = await buildMediaFile(file, mediaId);

    const current = get().mediaFiles.find((f) => f.id === mediaId);
    if (!current) {
      if (hydrated.url.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(hydrated.url);
      }
      return false;
    }

    if (current.url.startsWith('blob:') && current.url !== hydrated.url && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(current.url);
    }

    const relinked: MediaFile = {
      ...hydrated,
      id: mediaId,
      isOffline: false,
      duration: hydrated.duration > 0 ? hydrated.duration : current.duration,
      width: hydrated.width > 0 ? hydrated.width : current.width,
      height: hydrated.height > 0 ? hydrated.height : current.height,
    };

    set((s) => ({
      mediaFiles: s.mediaFiles.map((item) => (item.id === mediaId ? relinked : item)),
      hasUnsavedChanges: true,
      liveAnnouncement: `Relinked ${relinked.name}`,
    }));
    return true;
  },

  relinkMediaFiles: async (files) => {
    const offlineItems = get().mediaFiles.filter((m) => isMediaFileOffline(m));
    const matchedIds = new Set<string>();
    const relinkedIds: string[] = [];
    const unmatchedFiles: File[] = [];

    for (const file of files) {
      const exactMatch = offlineItems.find(
        (m) => !matchedIds.has(m.id) && m.name === file.name,
      );
      const caseMatch =
        exactMatch ??
        offlineItems.find(
          (m) => !matchedIds.has(m.id) && m.name.toLowerCase() === file.name.toLowerCase(),
        );
      if (caseMatch) {
        matchedIds.add(caseMatch.id);
        const ok = await get().relinkMediaFile(caseMatch.id, file);
        if (ok) {
          relinkedIds.push(caseMatch.id);
        } else {
          unmatchedFiles.push(file);
        }
      } else {
        unmatchedFiles.push(file);
      }
    }

    if (relinkedIds.length > 0) {
      get().announce(
        `Relinked ${relinkedIds.length} missing media ${relinkedIds.length === 1 ? 'file' : 'files'}`,
      );
    }

    return { relinkedIds, unmatchedFiles };
  },

  importAndAddToTimeline: (media) => {
    const beforeClipIds = new Set(Object.keys(get().clips));
    get().importMediaBatchToTimeline([media]);
    const afterClips = Object.keys(get().clips);
    return afterClips.find((id) => !beforeClipIds.has(id)) || afterClips[afterClips.length - 1] || '';
  },

  // Insert an existing MediaBin item onto the timeline without dragging
  addMediaToTimeline: (mediaId) => {
    const media = get().mediaFiles.find((f) => f.id === mediaId);
    if (!media) return;

    const trackType: TrackType = media.type === 'audio' ? 'audio' : 'video';
    let track = get().tracks.find((t) => t.type === trackType && !t.locked);
    if (!track) {
      const newTrackId = get().addTrack(trackType);
      track = get().tracks.find((t) => t.id === newTrackId)!;
    }

    const existingClips = Object.values(get().clips).filter((c) => c.trackId === track!.id);
    const endTime = existingClips.reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0);
    const clipDuration = media.duration > 0 ? media.duration : 5;
    const clipId = genId();

    get().addClip({
      id: clipId,
      trackId: track.id,
      type: media.type,
      sourceFileId: media.id,
      sourceFileName: media.name,
      startOnTimeline: endTime,
      trimStart: 0,
      trimEnd: clipDuration,
      duration: clipDuration,
      sourceDuration: media.duration || clipDuration,
      filters: [],
      color: getNextClipColor(),
      label: media.name.replace(/\.[^/.]+$/, ''),
      opacity: 1,
      volume: 1,
      speed: 1,
      fadeIn: 0,
      fadeOut: 0,
      transform: { ...DEFAULT_CLIP_TRANSFORM },
    });
    set({ selection: [clipId] });
    get().announce(`Added ${media.name} to track ${track.label}`);
  },

  // Atomically import a batch of media files and append clips to their tracks
  importMediaBatchToTimeline: (mediaList) => {
    if (mediaList.length === 0) return;

    set((s) => {
      const snapshot: HistorySnapshot = {
        tracks: cloneTracks(s.tracks),
        clips: cloneClips(s.clips),
        chapters: cloneChapters(s.chapters),
        description: mediaList.length === 1 ? 'Add clip' : `Import ${mediaList.length} clips`,
      };
      const newHistory = [...s.history, snapshot];
      if (newHistory.length > 60) newHistory.shift();

      const nextTracks = cloneTracks(s.tracks);
      const ensureTrack = (trackType: 'video' | 'audio'): Track => {
        const existing = nextTracks.find((t) => t.type === trackType && !t.locked);
        if (existing) return existing;
        const prefix = defaultTrackPrefix(trackType);
        const count = nextTracks.filter((t) => t.type === trackType).length + 1;
        const newTrack: Track = {
          id: genId(),
          type: trackType,
          label: `${prefix}${count}`,
          muted: false,
          solo: false,
          locked: false,
          visible: true,
          height: defaultTrackHeight(trackType),
        };
        nextTracks.push(newTrack);
        return newTrack;
      };

      const trackEndTimes = new Map<string, number>();
      for (const clip of Object.values(s.clips)) {
        const end = clip.startOnTimeline + clip.duration;
        const prev = trackEndTimes.get(clip.trackId) ?? 0;
        if (end > prev) trackEndTimes.set(clip.trackId, end);
      }

      const nextClips: Record<string, Clip> = { ...s.clips };
      let nextDuration = s.duration;
      let lastClipId = '';

      for (const media of mediaList) {
        const trackType = media.type === 'audio' ? 'audio' : 'video';
        const track = ensureTrack(trackType);
        const startOnTimeline = trackEndTimes.get(track.id) ?? 0;
        const clipDuration = media.duration > 0 ? media.duration : 5;
        const clipId = genId();
        lastClipId = clipId;

        nextClips[clipId] = {
          id: clipId,
          trackId: track.id,
          type: media.type,
          sourceFileId: media.id,
          sourceFileName: media.name,
          startOnTimeline,
          trimStart: 0,
          trimEnd: clipDuration,
          duration: clipDuration,
          sourceDuration: media.duration || clipDuration,
          filters: [],
          color: getNextClipColor(),
          label: media.name.replace(/\.[^/.]+$/, ''),
          opacity: 1,
          volume: 1,
          speed: 1,
          fadeIn: 0,
          fadeOut: 0,
          transform: { ...DEFAULT_CLIP_TRANSFORM },
        };

        const endTime = startOnTimeline + clipDuration;
        trackEndTimes.set(track.id, endTime);
        nextDuration = Math.max(nextDuration, endTime + 10);
      }

      return {
        mediaFiles: [...s.mediaFiles, ...mediaList],
        tracks: nextTracks,
        clips: nextClips,
        duration: nextDuration,
        history: newHistory,
        past: newHistory,
        future: [],
        historyIndex: newHistory.length - 1,
        selection: lastClipId ? [lastClipId] : s.selection,
        liveAnnouncement: `Imported ${mediaList.length} media item${mediaList.length === 1 ? '' : 's'} to timeline`,
      };
    });
  },

  addTrack: (type, label) => {
    const id = genId();
    const prefix = defaultTrackPrefix(type);
    const count = get().tracks.filter((t) => t.type === type).length + 1;
    const defaultLabel = label || `${prefix}${count}`;
    get().pushHistory(`Add ${type} track`);
    set((s) => ({
      tracks: [
        ...s.tracks,
        {
          id,
          type,
          label: defaultLabel,
          muted: false,
          solo: false,
          locked: false,
          visible: true,
          height: defaultTrackHeight(type),
        },
      ],
    }));
    return id;
  },

  removeTrack: (id) => {
    const track = get().tracks.find((t) => t.id === id);
    if (!track || track.locked) return;
    get().pushHistory(`Remove track ${track.label}`);
    set((s) => {
      const remainingClips = Object.fromEntries(Object.entries(s.clips).filter(([, c]) => c.trackId !== id));
      return {
        tracks: s.tracks.filter((t) => t.id !== id),
        clips: remainingClips,
        selection: s.selection.filter((selId) => Boolean(remainingClips[selId])),
      };
    });
  },

  reorderTracks: (fromIndex, toIndex) => {
    const tracks = get().tracks;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= tracks.length ||
      toIndex >= tracks.length
    ) {
      return;
    }
    const moved = tracks[fromIndex];
    get().pushHistory(`Reorder track ${moved.label}`);
    set((s) => {
      const next = [...s.tracks];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return {
        tracks: next,
        liveAnnouncement: `Moved track ${moved.label} to position ${toIndex + 1} of ${next.length}`,
      };
    });
  },

  renameTrack: (trackId, name) => {
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed) return;
    const track = get().tracks.find((t) => t.id === trackId);
    if (!track || track.label === trimmed) return;
    get().pushHistory(`Rename track ${track.label} to ${trimmed}`);
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === trackId ? { ...t, label: trimmed } : t)),
      liveAnnouncement: `Renamed track to ${trimmed}`,
    }));
  },

  setTrackVolume: (trackId, volume) => {
    if (typeof volume !== 'number' || !Number.isFinite(volume)) return;
    const clamped = Math.round(Math.max(0, Math.min(2, volume)) * 100) / 100;
    const track = get().tracks.find((t) => t.id === trackId);
    if (!track) return;
    const currentVolume = typeof track.volume === 'number' && Number.isFinite(track.volume)
      ? Math.round(Math.max(0, Math.min(2, track.volume)) * 100) / 100
      : 1;
    if (Math.abs(currentVolume - clamped) < 0.001) return;
    get().pushHistory(`Set ${track.label} volume to ${Math.round(clamped * 100)}%`);
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === trackId ? { ...t, volume: clamped } : t)),
      liveAnnouncement: `Track ${track.label} volume set to ${Math.round(clamped * 100)}%`,
    }));
  },

  toggleTrackMute: (id) => set((s) => ({
    tracks: s.tracks.map((t) => (t.id === id ? { ...t, muted: !t.muted } : t)),
  })),

  toggleTrackSolo: (id) => set((s) => ({
    tracks: s.tracks.map((t) => (t.id === id ? { ...t, solo: !t.solo } : t)),
  })),

  clearAllTrackSolos: () => {
    const s = get();
    const soloedCount = s.tracks.filter((t) => t.solo).length;
    if (soloedCount === 0) return 0;
    s.pushHistory('Clear all track solos');
    set((st) => ({
      tracks: st.tracks.map((t) => (t.solo ? { ...t, solo: false } : t)),
      liveAnnouncement: `Cleared solo on ${soloedCount} ${soloedCount === 1 ? 'track' : 'tracks'}`,
    }));
    return soloedCount;
  },

  unmuteAllTracks: () => {
    const s = get();
    const mutedCount = s.tracks.filter((t) => t.muted).length;
    if (mutedCount === 0) return 0;
    s.pushHistory('Unmute all tracks');
    set((st) => ({
      tracks: st.tracks.map((t) => (t.muted ? { ...t, muted: false } : t)),
      liveAnnouncement: `Unmuted ${mutedCount} ${mutedCount === 1 ? 'track' : 'tracks'}`,
    }));
    return mutedCount;
  },

  resetAllTrackVolumes: () => {
    const s = get();
    const isModifiedVolume = (vol: number | undefined): boolean =>
      vol !== undefined && Number.isFinite(vol) && Math.abs(vol - 1) >= 0.001;
    const modifiedCount = s.tracks.filter((t) => isModifiedVolume(t.volume)).length;
    if (modifiedCount === 0) return 0;
    s.pushHistory('Reset all track volumes');
    set((st) => ({
      tracks: st.tracks.map((t) => (isModifiedVolume(t.volume) ? { ...t, volume: 1 } : t)),
      liveAnnouncement: `Reset volume to 100% on ${modifiedCount} ${modifiedCount === 1 ? 'track' : 'tracks'}`,
    }));
    return modifiedCount;
  },

  unlockAllTracks: () => {
    const s = get();
    const lockedCount = s.tracks.filter((t) => Boolean(t.locked)).length;
    if (lockedCount === 0) return 0;
    s.pushHistory('Unlock all tracks');
    set((st) => ({
      tracks: st.tracks.map((t) => (t.locked ? { ...t, locked: false } : t)),
      liveAnnouncement: `Unlocked ${lockedCount} ${lockedCount === 1 ? 'track' : 'tracks'}`,
    }));
    return lockedCount;
  },

  showAllTracks: () => {
    const s = get();
    const hiddenCount = s.tracks.filter((t) => t.visible === false).length;
    if (hiddenCount === 0) return 0;
    s.pushHistory('Show all tracks');
    set((st) => ({
      tracks: st.tracks.map((t) => (t.visible === false ? { ...t, visible: true } : t)),
      liveAnnouncement: `Shown ${hiddenCount} hidden ${hiddenCount === 1 ? 'track' : 'tracks'}`,
    }));
    return hiddenCount;
  },

  removeEmptyTracks: () => {
    const s = get();
    if (s.tracks.length <= 1) return 0;
    const nonEmptyTrackIds = new Set(Object.values(s.clips).map((c) => c.trackId));
    const removableIds = new Set<string>();
    let remainingCount = s.tracks.length;
    for (let i = s.tracks.length - 1; i >= 0; i -= 1) {
      if (remainingCount <= 1) break;
      const track = s.tracks[i];
      if (!track.locked && !nonEmptyTrackIds.has(track.id)) {
        removableIds.add(track.id);
        remainingCount -= 1;
      }
    }
    if (removableIds.size === 0) return 0;
    const removedCount = removableIds.size;
    s.pushHistory(`Remove ${removedCount} empty ${removedCount === 1 ? 'track' : 'tracks'}`);
    set((st) => ({
      tracks: st.tracks.filter((t) => !removableIds.has(t.id)),
      liveAnnouncement: `Removed ${removedCount} empty ${removedCount === 1 ? 'track' : 'tracks'}`,
    }));
    return removedCount;
  },

  toggleTrackLock: (id) => set((s) => ({
    tracks: s.tracks.map((t) => (t.id === id ? { ...t, locked: !t.locked } : t)),
  })),

  toggleTrackVisibility: (id) => set((s) => ({
    tracks: s.tracks.map((t) => (t.id === id ? { ...t, visible: t.visible === false ? true : false } : t)),
  })),

  addClip: (clip) => {
    const track = get().tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    get().pushHistory('Add clip');
    set((s) => {
      const normalized: Clip = {
        ...clip,
        speed: clampClipSpeed(clip.speed),
        transform: clip.transform ? { ...DEFAULT_CLIP_TRANSFORM, ...clip.transform } : { ...DEFAULT_CLIP_TRANSFORM },
        fadeIn: clip.fadeIn ?? 0,
        fadeOut: clip.fadeOut ?? 0,
      };
      const newDuration = Math.max(s.duration, normalized.startOnTimeline + normalized.duration + 10);
      return { clips: { ...s.clips, [normalized.id]: normalized }, duration: newDuration };
    });
  },

  addTextClip: (text = 'New Title', startTime) => {
    let textTrack = get().tracks.find((t) => t.type === 'text' && !t.locked);
    if (!textTrack) {
      const newId = get().addTrack('text');
      textTrack = get().tracks.find((t) => t.id === newId)!;
    }
    const clipId = genId();
    const start = startTime ?? get().playhead;
    get().addClip({
      id: clipId,
      trackId: textTrack.id,
      type: 'text',
      sourceFileId: '',
      sourceFileName: 'Text',
      startOnTimeline: Math.max(0, start),
      trimStart: 0,
      trimEnd: 4,
      duration: 4,
      sourceDuration: 60,
      filters: [],
      color: 'hsl(280 75% 58%)',
      label: text.slice(0, 24) || 'Text',
      opacity: 1,
      volume: 1,
      speed: 1,
      transform: { ...DEFAULT_CLIP_TRANSFORM },
      textContent: {
        text,
        fontSize: 48,
        fontFamily: 'Inter, system-ui, sans-serif',
        color: '#ffffff',
        backgroundColor: 'rgba(0,0,0,0.45)',
        align: 'center',
        bold: true,
        preset: 'title',
      },
    });
    set({ selection: [clipId] });
    return clipId;
  },

  addTextPresetClip: (presetId, startTime) => {
    const preset = getTextPresetById(presetId);
    if (!preset) return null;
    get().pushHistory(`Add ${preset.label}`);
    const state = get();
    let textTrack = state.tracks.find((t) => t.type === 'text' && !t.locked);
    let nextTracks = state.tracks;
    if (!textTrack) {
      const textCount = state.tracks.filter((t) => t.type === 'text').length + 1;
      textTrack = {
        id: genId(),
        type: 'text',
        label: `T${textCount}`,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        height: defaultTrackHeight('text'),
      };
      nextTracks = [...state.tracks, textTrack];
    }
    const clipId = genId();
    const start = Math.max(0, startTime ?? state.playhead);
    const clipDuration = preset.defaultDuration;
    const textContent = buildTextConfigFromPreset(preset);
    const newClip: Clip = {
      id: clipId,
      trackId: textTrack.id,
      type: 'text',
      sourceFileId: '',
      sourceFileName: 'Text',
      startOnTimeline: start,
      trimStart: 0,
      trimEnd: clipDuration,
      duration: clipDuration,
      sourceDuration: 60,
      filters: [],
      color: 'hsl(280 75% 58%)',
      label: preset.label,
      opacity: 1,
      volume: 1,
      speed: 1,
      fadeIn: 0,
      fadeOut: 0,
      transform: { ...DEFAULT_CLIP_TRANSFORM, ...preset.transform },
      textContent,
    };
    set((s) => {
      const newDuration = Math.max(s.duration, newClip.startOnTimeline + newClip.duration + 10);
      return {
        tracks: nextTracks,
        clips: { ...s.clips, [clipId]: newClip },
        duration: newDuration,
        selection: [clipId],
      };
    });
    return clipId;
  },

  applyTextPresetToClip: (clipId, presetId) => {
    const preset = getTextPresetById(presetId);
    if (!preset) return false;
    const state = get();
    const existing = state.clips[clipId];
    if (!existing || existing.type !== 'text' || !existing.textContent) return false;
    const track = state.tracks.find((t) => t.id === existing.trackId);
    if (track?.locked) return false;
    get().pushHistory(`Apply ${preset.label} preset`);
    set((s) => {
      const current = s.clips[clipId];
      if (!current || !current.textContent) return s;
      return {
        clips: {
          ...s.clips,
          [clipId]: {
            ...current,
            textContent: buildTextConfigFromPreset(preset, current.textContent.text),
            transform: {
              ...DEFAULT_CLIP_TRANSFORM,
              ...current.transform,
              ...preset.transform,
            },
          },
        },
      };
    });
    return true;
  },

  updateClip: (id, updates, recordHistory = true) => {
    const sanitizedUpdates: Partial<Clip> = 'speed' in updates
      ? { ...updates, speed: clampClipSpeed(updates.speed) }
      : { ...updates };
    const record = shouldRecordHistory(recordHistory, true);
    set((s) => {
      const existing = s.clips[id];
      if (!existing) return s;
      const track = s.tracks.find((t) => t.id === existing.trackId);
      if (track?.locked) return s;
      const historyPatch = record ? buildHistoryState(s, 'Edit clip') : null;
      const updated = { ...existing, ...sanitizedUpdates };

      if ('transitionIn' in sanitizedUpdates) {
        updated.transitionIn = normalizeTransitionType(sanitizedUpdates.transitionIn);
      }
      if ('transitionOut' in sanitizedUpdates) {
        updated.transitionOut = normalizeTransitionType(sanitizedUpdates.transitionOut);
      }
      if (
        updated.transitionDuration !== undefined &&
        (updated.transitionIn || updated.transitionOut)
      ) {
        const adjIn = updated.transitionIn ? findAdjacentClip(s.clips, updated, 'in') : undefined;
        const adjOut = updated.transitionOut ? findAdjacentClip(s.clips, updated, 'out') : undefined;
        const adjDur = Math.min(
          adjIn?.duration ?? updated.duration,
          adjOut?.duration ?? updated.duration,
        );
        updated.transitionDuration = clampTransitionDuration(
          updated.duration,
          adjDur,
          updated.transitionDuration,
        );
      } else if (!updated.transitionIn && !updated.transitionOut && 'transitionDuration' in sanitizedUpdates) {
        updated.transitionDuration = undefined;
      }

      const newDuration = Math.max(s.duration, updated.startOnTimeline + updated.duration + 5);
      return {
        ...historyPatch,
        clips: { ...s.clips, [id]: updated },
        duration: newDuration,
      };
    });
  },

  setClipTransition: (clipId, edge, transitionType, duration) => {
    set((s) => {
      const existing = s.clips[clipId];
      if (!existing) return s;
      const track = s.tracks.find((t) => t.id === existing.trackId);
      if (track?.locked) return s;

      const normalized = normalizeTransitionType(transitionType);
      const historyPatch = buildHistoryState(
        s,
        normalized ? `Set ${edge} transition` : `Remove ${edge} transition`,
      );

      const nextTransitionIn = edge === 'in' ? normalized : existing.transitionIn;
      const nextTransitionOut = edge === 'out' ? normalized : existing.transitionOut;

      let nextDuration: number | undefined;
      if (nextTransitionIn || nextTransitionOut) {
        const adj = findAdjacentClip(s.clips, existing, edge);
        const requested = duration ?? existing.transitionDuration ?? DEFAULT_TRANSITION_DURATION;
        nextDuration = clampTransitionDuration(existing.duration, adj?.duration, requested);
      }

      const updated: Clip = {
        ...existing,
        transitionIn: nextTransitionIn,
        transitionOut: nextTransitionOut,
        transitionDuration: nextDuration,
      };

      return {
        ...historyPatch,
        clips: { ...s.clips, [clipId]: updated },
      };
    });
  },

  applyTransitionToTrack: (trackId, transitionType, duration) => {
    let updatedCount = 0;
    set((s) => {
      const track = s.tracks.find((t) => t.id === trackId);
      if (!track || track.locked) return s;

      const updates = computeTrackTransitionUpdates(
        Object.values(s.clips),
        trackId,
        transitionType,
        duration,
      );
      if (updates.length === 0) return s;

      updatedCount = updates.length;
      const normalized = normalizeTransitionType(transitionType);
      const label = normalized ? getTransitionLabel(normalized) : 'None';
      const historyPatch = buildHistoryState(
        s,
        normalized
          ? `Apply ${label} transition to ${track.label}`
          : `Clear transitions on ${track.label}`,
      );

      const clipsMap = new Map<string, Clip>(Object.entries(s.clips));
      for (const patch of updates) {
        const existing = clipsMap.get(patch.clipId);
        if (!existing) continue;
        clipsMap.set(patch.clipId, {
          ...existing,
          transitionIn: patch.transitionIn,
          transitionOut: patch.transitionOut,
          transitionDuration: patch.transitionDuration,
        });
      }

      const announcement = normalized
        ? `Applied ${label} transition to ${updates.length} clip${updates.length === 1 ? '' : 's'} on ${track.label}`
        : `Cleared transitions on ${updates.length} clip${updates.length === 1 ? '' : 's'} on ${track.label}`;

      return {
        ...historyPatch,
        clips: Object.fromEntries(clipsMap),
        liveAnnouncement: announcement,
      };
    });
    return updatedCount;
  },

  updateClipTransform: (id, transform) => {
    const existing = get().clips[id];
    if (!existing) return;
    const track = get().tracks.find((t) => t.id === existing.trackId);
    if (track?.locked) return;
    set((s) => ({
      clips: {
        ...s.clips,
        [id]: {
          ...s.clips[id],
          transform: { ...DEFAULT_CLIP_TRANSFORM, ...s.clips[id].transform, ...transform },
        },
      },
    }));
  },

  removeClip: (id) => {
    const clip = get().clips[id];
    if (!clip) return;
    const track = get().tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    get().pushHistory('Delete clip');
    set((s) => {
      const rest = { ...s.clips };
      delete rest[id];
      return { clips: rest, selection: s.selection.filter((x) => x !== id) };
    });
  },

  rippleDeleteClip: (id) => {
    const clip = get().clips[id];
    if (!clip) return;
    const track = get().tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    get().pushHistory('Ripple delete clip');
    const removedEnd = clip.startOnTimeline + clip.duration;
    const gap = clip.duration;
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(s.clips)) {
        if (cid === id) continue;
        if (c.trackId === clip.trackId && c.startOnTimeline >= removedEnd - 0.001) {
          nextClips[cid] = { ...c, startOnTimeline: Math.max(0, c.startOnTimeline - gap) };
        } else {
          nextClips[cid] = c;
        }
      }
      return { clips: nextClips, selection: s.selection.filter((x) => x !== id) };
    });
  },

  closeGapBeforeClip: (clipId) => {
    const state = get();
    const clip = state.clips[clipId];
    if (!clip) return false;
    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return false;

    const sameTrackClips = Object.values(state.clips)
      .filter((c) => c.trackId === clip.trackId)
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));

    const idx = sameTrackClips.findIndex((c) => c.id === clipId);
    if (idx === -1) return false;

    const prevEnd =
      idx === 0
        ? 0
        : sameTrackClips
            .slice(0, idx)
            .reduce((maxEnd, c) => Math.max(maxEnd, c.startOnTimeline + c.duration), 0);

    const gap = clip.startOnTimeline - prevEnd;
    if (gap < 0.001) return false;

    const downstreamIds = new Set(sameTrackClips.slice(idx).map((c) => c.id));
    state.pushHistory('Close gap');
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [cid, c] of Object.entries(s.clips)) {
        const nextClip = downstreamIds.has(cid)
          ? { ...c, startOnTimeline: Math.max(0, Number((c.startOnTimeline - gap).toFixed(3))) }
          : c;
        nextClips[cid] = nextClip;
        maxEnd = Math.max(maxEnd, nextClip.startOnTimeline + nextClip.duration);
      }
      return {
        clips: nextClips,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
      };
    });
    return true;
  },

  closeAllGapsOnTrack: (trackId) => {
    const state = get();
    const track = state.tracks.find((t) => t.id === trackId);
    if (!track || track.locked) return false;

    const trackClips = Object.values(state.clips)
      .filter((c) => c.trackId === trackId)
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));

    if (trackClips.length === 0) return false;

    const nextStarts = new Map<string, number>();
    let cursor = 0;
    let changed = false;
    for (const c of trackClips) {
      const targetStart = Number(cursor.toFixed(3));
      if (Math.abs(c.startOnTimeline - targetStart) >= 0.001) {
        changed = true;
      }
      nextStarts.set(c.id, targetStart);
      cursor += c.duration;
    }

    if (!changed) return false;

    state.pushHistory(`Close all gaps on ${track.label}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [cid, c] of Object.entries(s.clips)) {
        const packedStart = nextStarts.get(cid);
        const nextClip = packedStart !== undefined ? { ...c, startOnTimeline: packedStart } : c;
        nextClips[cid] = nextClip;
        maxEnd = Math.max(maxEnd, nextClip.startOnTimeline + nextClip.duration);
      }
      return {
        clips: nextClips,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
      };
    });
    return true;
  },

  rippleDeleteSelected: () => {
    const s = get();
    if (s.selection.length === 0) return;
    if (s.selection.length === 1) {
      s.rippleDeleteClip(s.selection[0]);
      return;
    }

    const unlockedSelected = s.selection
      .map((id) => s.clips[id])
      .filter((clip): clip is Clip => {
        if (!clip) return false;
        const track = s.tracks.find((t) => t.id === clip.trackId);
        return !track?.locked;
      });
    if (unlockedSelected.length === 0) return;

    s.pushHistory('Ripple delete clips');
    const removedIds = new Set(unlockedSelected.map((c) => c.id));
    set((st) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(st.clips)) {
        if (removedIds.has(cid)) continue;
        let shift = 0;
        for (const removed of unlockedSelected) {
          if (
            removed.trackId === c.trackId &&
            c.startOnTimeline >= removed.startOnTimeline + removed.duration - 0.001
          ) {
            shift += removed.duration;
          }
        }
        nextClips[cid] =
          shift > 0 ? { ...c, startOnTimeline: Math.max(0, c.startOnTimeline - shift) } : c;
      }
      return {
        clips: nextClips,
        selection: st.selection.filter((id) => Boolean(nextClips[id])),
      };
    });
  },

  moveClip: (id, newStart, newTrackId, recordHistory = true) => {
    const clampedStart = Math.max(0, newStart);
    const record = shouldRecordHistory(recordHistory, true);
    set((s) => {
      const clip = s.clips[id];
      if (!clip) return s;
      const sourceTrack = s.tracks.find((t) => t.id === clip.trackId);
      if (sourceTrack?.locked) return s;
      if (newTrackId) {
        const targetTrack = s.tracks.find((t) => t.id === newTrackId);
        if (targetTrack?.locked) return s;
      }
      const targetTrackId = newTrackId ?? clip.trackId;
      if (clip.startOnTimeline === clampedStart && clip.trackId === targetTrackId) {
        return s;
      }
      const historyPatch = record ? buildHistoryState(s, 'Move clip') : null;
      const updated = {
        ...clip,
        startOnTimeline: clampedStart,
        trackId: targetTrackId,
      };
      const newDuration = Math.max(s.duration, updated.startOnTimeline + updated.duration + 10);
      return {
        ...historyPatch,
        clips: { ...s.clips, [id]: updated },
        duration: newDuration,
      };
    });
  },

  trimClipLeft: (id, newStart, recordHistory = false) => {
    const record = shouldRecordHistory(recordHistory, false);
    set((s) => {
      const clip = s.clips[id];
      if (!clip) return s;
      const track = s.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return s;
      const clipEnd = clip.startOnTimeline + clip.duration;
      const minStart = Math.max(0, clip.startOnTimeline - clip.trimStart);
      const maxStart = clipEnd - 0.1;
      const clampedStart = Math.max(minStart, Math.min(maxStart, newStart));
      const delta = clampedStart - clip.startOnTimeline;
      const nextTrimStart = Math.max(0, clip.trimStart + delta);
      const nextDuration = Math.max(0.1, clip.duration - delta);
      if (
        clip.startOnTimeline === clampedStart &&
        clip.trimStart === nextTrimStart &&
        clip.duration === nextDuration
      ) {
        return s;
      }
      const historyPatch = record ? buildHistoryState(s, 'Trim clip') : null;
      return {
        ...historyPatch,
        clips: {
          ...s.clips,
          [id]: {
            ...clip,
            startOnTimeline: clampedStart,
            trimStart: nextTrimStart,
            duration: nextDuration,
          },
        },
      };
    });
  },

  trimClipRight: (id, newDuration, recordHistory = false) => {
    const record = shouldRecordHistory(recordHistory, false);
    set((s) => {
      const clip = s.clips[id];
      if (!clip) return s;
      const track = s.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return s;
      const maxDur = clip.sourceDuration && clip.type !== 'image' && clip.type !== 'text'
        ? Math.max(0.1, clip.sourceDuration - clip.trimStart)
        : 3600;
      const clampedDur = Math.max(0.1, Math.min(maxDur, newDuration));
      const nextTrimEnd = clip.trimStart + clampedDur;
      if (clip.duration === clampedDur && clip.trimEnd === nextTrimEnd) {
        return s;
      }
      const historyPatch = record ? buildHistoryState(s, 'Trim clip') : null;
      return {
        ...historyPatch,
        clips: {
          ...s.clips,
          [id]: {
            ...clip,
            duration: clampedDur,
            trimEnd: nextTrimEnd,
          },
        },
      };
    });
  },

  nudgeClip: (id, deltaSeconds) => {
    const s = get();
    const clip = s.clips[id];
    if (!clip) return;
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return;
    }

    const newStart = Math.max(0, Number((clip.startOnTimeline + deltaSeconds).toFixed(3)));
    s.moveClip(id, newStart);
    set((st) => ({
      duration: Math.max(st.duration, newStart + clip.duration + 10),
      liveAnnouncement: `Moved ${clip.label} to ${newStart.toFixed(2)}s`,
    }));
  },

  moveClipToPlayhead: (clipId) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId)) return false;
    const clip = s.clips[clipId];
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return false;
    }
    const roundTime = (value: number) => Math.round(value * 1000) / 1000;
    const rawPlayhead = Number.isFinite(s.playhead) ? s.playhead : 0;
    const nextStart = Math.max(0, roundTime(rawPlayhead));
    if (Math.abs(nextStart - clip.startOnTimeline) <= 1e-6) return false;

    s.pushHistory('Move clip to playhead');
    set((st) => {
      if (!Object.hasOwn(st.clips, clipId)) return st;
      const clipMap = new Map<string, Clip>(Object.entries(st.clips));
      const current = clipMap.get(clipId);
      if (!current) return st;
      clipMap.set(clipId, { ...current, startOnTimeline: nextStart });
      let maxClipEnd = 0;
      for (const c of clipMap.values()) {
        maxClipEnd = Math.max(maxClipEnd, c.startOnTimeline + c.duration);
      }
      const projectFps = Number.isFinite(st.fps) && st.fps > 0 ? st.fps : 30;
      return {
        clips: Object.fromEntries(clipMap),
        duration: Math.max(30, maxClipEnd + 10),
        liveAnnouncement: `Moved ${current.label} to ${formatTimecode(nextStart, projectFps)}`,
      };
    });
    return true;
  },

  nudgeSelectedClips: (deltaSeconds) => {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds === 0) return 0;
    const s = get();
    if (s.selection.length === 0) return 0;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const roundTime = (value: number) => Math.round(value * 1000) / 1000;
    const updates = new Map<string, number>();

    for (const clipId of new Set(s.selection)) {
      const clip = s.clips[clipId];
      if (!clip || lockedTrackIds.has(clip.trackId)) continue;
      const nextStart = Math.max(0, roundTime(clip.startOnTimeline + deltaSeconds));
      if (Math.abs(nextStart - clip.startOnTimeline) > 1e-6) {
        updates.set(clipId, nextStart);
      }
    }

    if (updates.size === 0) return 0;

    s.pushHistory('Nudge selected clips');
    set((st) => {
      const clipMap = new Map<string, Clip>(Object.entries(st.clips));
      let maxClipEnd = 0;
      for (const [clipId, clip] of clipMap.entries()) {
        const nextStart = updates.get(clipId);
        if (nextStart !== undefined) {
          const updated: Clip = { ...clip, startOnTimeline: nextStart };
          clipMap.set(clipId, updated);
          maxClipEnd = Math.max(maxClipEnd, updated.startOnTimeline + updated.duration);
        } else {
          maxClipEnd = Math.max(maxClipEnd, clip.startOnTimeline + clip.duration);
        }
      }
      const movedCount = updates.size;
      const direction = deltaSeconds >= 0 ? 'forward' : 'backward';
      return {
        clips: Object.fromEntries(clipMap),
        duration: Math.max(30, maxClipEnd + 10),
        liveAnnouncement: `Nudged ${movedCount} ${movedCount === 1 ? 'clip' : 'clips'} ${direction} by ${Math.abs(deltaSeconds).toFixed(2)}s`,
      };
    });

    return updates.size;
  },

  trimClipEdge: (id, edge, deltaSeconds) => {
    const s = get();
    const clip = s.clips[id];
    if (!clip) return;
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return;
    }

    const minDuration = 0.1;
    if (edge === 'left') {
      // Clamp delta so startOnTimeline >= 0, trimStart >= 0, and duration >= minDuration
      const minDelta = -Math.min(clip.startOnTimeline, clip.trimStart);
      const maxDelta = clip.duration - minDuration;
      const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSeconds));
      const newStart = Number((clip.startOnTimeline + clampedDelta).toFixed(3));
      const newTrimStart = Number((clip.trimStart + clampedDelta).toFixed(3));
      const newDuration = Number((clip.duration - clampedDelta).toFixed(3));

      s.updateClip(id, {
        startOnTimeline: newStart,
        trimStart: newTrimStart,
        duration: newDuration,
      });
      set({
        liveAnnouncement: `Trimmed ${clip.label} start to ${newStart.toFixed(2)}s, duration ${newDuration.toFixed(2)}s`,
      });
    } else {
      const newDuration = Math.max(minDuration, Number((clip.duration + deltaSeconds).toFixed(3)));
      const newTrimEnd = Number((clip.trimStart + newDuration).toFixed(3));
      const newEnd = Number((clip.startOnTimeline + newDuration).toFixed(3));

      s.updateClip(id, {
        duration: newDuration,
        trimEnd: newTrimEnd,
      });
      set((st) => ({
        duration: Math.max(st.duration, newEnd + 10),
        liveAnnouncement: `Trimmed ${clip.label} end to ${newEnd.toFixed(2)}s, duration ${newDuration.toFixed(2)}s`,
      }));
    }
  },

  moveClipToAdjacentTrack: (id, direction) => {
    const s = get();
    const clip = s.clips[id];
    if (!clip) return;
    const currentIndex = s.tracks.findIndex((t) => t.id === clip.trackId);
    if (currentIndex === -1) return;

    const currentTrack = s.tracks[currentIndex];
    if (currentTrack.locked) {
      set({ liveAnnouncement: `Track ${currentTrack.label} is locked` });
      return;
    }

    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= s.tracks.length) {
      set({ liveAnnouncement: `${clip.label} is already on the ${direction === 'up' ? 'top' : 'bottom'} track` });
      return;
    }

    const targetTrack = s.tracks[targetIndex];
    if (targetTrack.locked) {
      set({ liveAnnouncement: `Track ${targetTrack.label} is locked` });
      return;
    }

    s.moveClip(id, clip.startOnTimeline, targetTrack.id);
    set({ liveAnnouncement: `Moved ${clip.label} to track ${targetTrack.label}` });
  },

  selectAdjacentClip: (direction) => {
    const s = get();
    const trackOrder = new Map(s.tracks.map((t, i) => [t.id, i]));
    const sorted = Object.values(s.clips).sort((a, b) => {
      if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
      const ta = trackOrder.get(a.trackId) ?? 0;
      const tb = trackOrder.get(b.trackId) ?? 0;
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });
    if (sorted.length === 0) return;

    const currentId = s.selection[0];
    const currentIdx = currentId ? sorted.findIndex((c) => c.id === currentId) : -1;
    let nextIdx: number;
    if (currentIdx === -1) {
      nextIdx = direction === 'next' ? 0 : sorted.length - 1;
    } else {
      nextIdx = Math.max(0, Math.min(sorted.length - 1, currentIdx + (direction === 'next' ? 1 : -1)));
    }

    const target = sorted[nextIdx];
    set({
      selection: [target.id],
      liveAnnouncement: `Selected ${target.label} at ${target.startOnTimeline.toFixed(2)}s`,
    });
  },

  splitClipAtPlayhead: () => {
    const s = get();
    const splitPoint = s.playhead;
    // Split selected clip if one is selected and intersects playhead, otherwise split any unlocked clip under playhead
    let targetClip: Clip | undefined;
    if (s.selection.length === 1) {
      targetClip = s.clips[s.selection[0]];
    } else {
      targetClip = Object.values(s.clips).find((c) => {
        const t = s.tracks.find((tr) => tr.id === c.trackId);
        return !t?.locked && splitPoint > c.startOnTimeline + 0.05 && splitPoint < c.startOnTimeline + c.duration - 0.05;
      });
    }
    if (!targetClip) return;
    const track = s.tracks.find((t) => t.id === targetClip!.trackId);
    if (track?.locked) return;
    if (splitPoint <= targetClip.startOnTimeline + 0.05 || splitPoint >= targetClip.startOnTimeline + targetClip.duration - 0.05) return;

    s.pushHistory('Split clip');
    const relSplit = splitPoint - targetClip.startOnTimeline;
    const leftClip: Clip = {
      ...targetClip,
      duration: relSplit,
      trimEnd: targetClip.trimStart + relSplit,
    };
    const rightClip: Clip = {
      ...targetClip,
      id: genId(),
      startOnTimeline: splitPoint,
      trimStart: targetClip.trimStart + relSplit,
      duration: targetClip.duration - relSplit,
      filters: targetClip.filters.map((f) => ({ ...f, id: genId(), params: { ...f.params } })),
    };
    set((st) => ({
      clips: { ...st.clips, [targetClip!.id]: leftClip, [rightClip.id]: rightClip },
      selection: [rightClip.id],
    }));
  },

  splitAllAtPlayhead: () => {
    const s = get();
    const splitPoint = s.playhead;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));

    const matchingClips = Object.values(s.clips)
      .filter((c) => {
        if (lockedTrackIds.has(c.trackId)) return false;
        return splitPoint > c.startOnTimeline + 0.1 && splitPoint < c.startOnTimeline + c.duration - 0.1;
      })
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.startOnTimeline - b.startOnTimeline;
      });

    if (matchingClips.length === 0) return 0;

    s.pushHistory('Split all clips at playhead');

    const newRightIds: string[] = [];
    set((st) => {
      const clipMap = new Map<string, Clip>(Object.entries(st.clips));
      for (const clip of matchingClips) {
        const current = clipMap.get(clip.id);
        if (!current) continue;
        const relSplit = splitPoint - current.startOnTimeline;
        const speed = Number.isFinite(current.speed) && current.speed > 0 ? current.speed : 1;
        const sourceOffset = relSplit * speed;
        const leftClip: Clip = {
          ...current,
          duration: relSplit,
          trimEnd: current.trimStart + sourceOffset,
        };
        const rightId = genId();
        const rightClip: Clip = {
          ...current,
          id: rightId,
          startOnTimeline: splitPoint,
          trimStart: current.trimStart + sourceOffset,
          duration: current.duration - relSplit,
          filters: current.filters.map((f) => ({ ...f, id: genId(), params: { ...f.params } })),
          transform: current.transform ? { ...current.transform } : undefined,
          textContent: current.textContent ? { ...current.textContent } : undefined,
        };
        clipMap.set(current.id, leftClip);
        clipMap.set(rightId, rightClip);
        newRightIds.push(rightId);
      }
      const safeTime = Math.max(0, Number.isFinite(splitPoint) ? splitPoint : 0);
      const mins = Math.floor(safeTime / 60);
      const secs = safeTime - mins * 60;
      const formattedTime = `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
      return {
        clips: Object.fromEntries(clipMap),
        selection: newRightIds,
        liveAnnouncement: `Split ${newRightIds.length} ${newRightIds.length === 1 ? 'clip' : 'clips'} at ${formattedTime}`,
      };
    });

    return newRightIds.length;
  },

  selectClipsFromPlayhead: (trackId) => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    if (trackId) {
      const targetTrack = s.tracks.find((t) => t.id === trackId);
      if (targetTrack?.locked) {
        set({ liveAnnouncement: `Track ${targetTrack.label} is locked` });
        return 0;
      }
    }
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const playhead = s.playhead;
    const matching = Object.values(s.clips)
      .filter((c) => {
        if (lockedTrackIds.has(c.trackId)) return false;
        if (trackId && c.trackId !== trackId) return false;
        return c.startOnTimeline + c.duration >= playhead;
      })
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        return ta - tb;
      });

    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement:
        ids.length > 0
          ? `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} from playhead forward`
          : 'No unlocked clips at or after playhead',
    });
    return ids.length;
  },

  selectClipsOnTrack: (trackId) => {
    const s = get();
    const track = s.tracks.find((t) => t.id === trackId);
    if (!track) return 0;
    if (track.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return 0;
    }
    const matching = Object.values(s.clips)
      .filter((c) => c.trackId === trackId)
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));
    if (matching.length === 0) return 0;
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on ${track.label}`,
    });
    return ids.length;
  },

  invertClipSelection: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const selectedSet = new Set(s.selection);
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const inverted = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !selectedSet.has(c.id))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    const invertedIds = inverted.map((c) => c.id);
    set({
      selection: invertedIds,
      liveAnnouncement:
        invertedIds.length > 0
          ? `Inverted selection: ${invertedIds.length} ${invertedIds.length === 1 ? 'clip' : 'clips'} selected`
          : 'Selection cleared',
    });
    return invertedIds.length;
  },

  resetClipTrim: (clipId) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId)) return false;
    const clip = s.clips[clipId];
    if (!clip) return false;
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return false;
    }
    const isMediaClip = clip.type === 'video' || clip.type === 'audio';
    if (!isMediaClip) return false;

    const media = s.mediaFiles.find((m) => m.id === clip.sourceFileId);
    if (media?.type === 'image') return false;
    const rawSourceDuration =
      media && Number.isFinite(media.duration) && media.duration > 0
        ? media.duration
        : clip.sourceDuration && Number.isFinite(clip.sourceDuration) && clip.sourceDuration > 0
          ? clip.sourceDuration
          : undefined;
    if (rawSourceDuration === undefined) return false;

    const speed = clampClipSpeed(clip.speed);
    const fullDuration = Number((rawSourceDuration / speed).toFixed(3));
    const currentTrimStart = Number.isFinite(clip.trimStart) ? clip.trimStart : 0;
    if (Math.abs(currentTrimStart) <= 0.005 && Math.abs(clip.duration - fullDuration) <= 0.005) {
      return false;
    }

    const nextTrimEnd = Number(rawSourceDuration.toFixed(3));
    const clipName = clip.label || clip.sourceFileName || 'clip';
    s.pushHistory('Reset clip trim');
    set((st) => {
      const current = Object.hasOwn(st.clips, clipId) ? st.clips[clipId] : undefined;
      if (!current) return st;
      const updatedClip: Clip = {
        ...current,
        trimStart: 0,
        trimEnd: nextTrimEnd,
        duration: fullDuration,
      };
      const nextEnd = updatedClip.startOnTimeline + fullDuration;
      return {
        clips: {
          ...st.clips,
          [clipId]: updatedClip,
        },
        duration: Math.max(st.duration, nextEnd + 10),
        liveAnnouncement: `Reset trim for ${clipName} to full duration (${fullDuration.toFixed(2)}s)`,
      };
    });
    return true;
  },

  trimClipStartToPlayhead: (clipId, ripple = false) => {
    const state = get();
    const currentTime = state.playhead;
    let targetClip: Clip | undefined;
    if (clipId) {
      targetClip = Object.hasOwn(state.clips, clipId) ? state.clips[clipId] : undefined;
    } else if (state.selection.length === 1) {
      const selId = state.selection[0];
      targetClip = Object.hasOwn(state.clips, selId) ? state.clips[selId] : undefined;
    } else {
      targetClip = Object.values(state.clips).find((c) => {
        const t = state.tracks.find((tr) => tr.id === c.trackId);
        return (
          !t?.locked &&
          currentTime > c.startOnTimeline + 0.0005 &&
          currentTime < c.startOnTimeline + c.duration - 0.1
        );
      });
    }
    if (!targetClip) return false;

    const track = state.tracks.find((t) => t.id === targetClip!.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return false;
    }

    const oldStart = targetClip.startOnTimeline;
    const oldEnd = oldStart + targetClip.duration;
    if (!(currentTime > oldStart + 0.0005 && currentTime < oldEnd - 0.1)) {
      return false;
    }

    const delta = Number((currentTime - oldStart).toFixed(3));
    const newDuration = Number((targetClip.duration - delta).toFixed(3));
    if (delta <= 0 || newDuration < 0.1) return false;

    const targetId = targetClip.id;
    let didTrim = false;

    set((s) => {
      const current = Object.hasOwn(s.clips, targetId) ? s.clips[targetId] : undefined;
      if (!current) return s;
      const currentTrack = s.tracks.find((t) => t.id === current.trackId);
      if (currentTrack?.locked) return s;

      const speed = clampClipSpeed(current.speed);
      const isMediaClip = current.type === 'video' || current.type === 'audio';
      const maxSource =
        isMediaClip && current.sourceDuration && Number.isFinite(current.sourceDuration) && current.sourceDuration > 0
          ? current.sourceDuration
          : Infinity;

      const nextTrimStart = isMediaClip
        ? Math.min(maxSource, Number((current.trimStart + delta * speed).toFixed(3)))
        : current.trimStart;
      const nextTrimEnd = isMediaClip
        ? Math.min(maxSource, Number((nextTrimStart + newDuration * speed).toFixed(3)))
        : current.trimEnd;

      const updatedClip: Clip = {
        ...current,
        startOnTimeline: ripple ? current.startOnTimeline : Number(currentTime.toFixed(3)),
        trimStart: nextTrimStart,
        trimEnd: nextTrimEnd,
        duration: newDuration,
      };

      const historyPatch = buildHistoryState(
        s,
        ripple ? 'Ripple trim clip start to playhead' : 'Trim clip start to playhead',
      );

      const currentOldEnd = current.startOnTimeline + current.duration;
      const nextClips: Record<string, Clip> = {};
      let maxEnd = 10;

      for (const [cid, existing] of Object.entries(s.clips)) {
        let nextClip: Clip;
        if (cid === targetId) {
          nextClip = updatedClip;
        } else if (
          ripple &&
          existing.trackId === current.trackId &&
          existing.startOnTimeline >= currentOldEnd - 0.001
        ) {
          nextClip = {
            ...existing,
            startOnTimeline: Math.max(0, Number((existing.startOnTimeline - delta).toFixed(3))),
          };
        } else {
          nextClip = existing;
        }
        nextClips[cid] = nextClip;
        maxEnd = Math.max(maxEnd, nextClip.startOnTimeline + nextClip.duration);
      }

      didTrim = true;
      return {
        ...historyPatch,
        clips: nextClips,
        duration: ripple ? Math.max(10, Number(maxEnd.toFixed(3))) : Math.max(s.duration, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `${ripple ? 'Ripple trimmed' : 'Trimmed'} start of ${current.label} to playhead`,
      };
    });

    return didTrim;
  },

  trimClipEndToPlayhead: (clipId, ripple = false) => {
    const state = get();
    const currentTime = state.playhead;
    let targetClip: Clip | undefined;
    if (clipId) {
      targetClip = Object.hasOwn(state.clips, clipId) ? state.clips[clipId] : undefined;
    } else if (state.selection.length === 1) {
      const selId = state.selection[0];
      targetClip = Object.hasOwn(state.clips, selId) ? state.clips[selId] : undefined;
    } else {
      targetClip = Object.values(state.clips).find((c) => {
        const t = state.tracks.find((tr) => tr.id === c.trackId);
        return (
          !t?.locked &&
          currentTime > c.startOnTimeline + 0.1 &&
          currentTime < c.startOnTimeline + c.duration - 0.0005
        );
      });
    }
    if (!targetClip) return false;

    const track = state.tracks.find((t) => t.id === targetClip!.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return false;
    }

    const oldStart = targetClip.startOnTimeline;
    const oldEnd = oldStart + targetClip.duration;
    if (!(currentTime > oldStart + 0.1 && currentTime < oldEnd - 0.0005)) {
      return false;
    }

    const newDuration = Number((currentTime - oldStart).toFixed(3));
    const removed = Number((oldEnd - currentTime).toFixed(3));
    if (newDuration < 0.1 || removed <= 0) return false;

    const targetId = targetClip.id;
    let didTrim = false;

    set((s) => {
      const current = Object.hasOwn(s.clips, targetId) ? s.clips[targetId] : undefined;
      if (!current) return s;
      const currentTrack = s.tracks.find((t) => t.id === current.trackId);
      if (currentTrack?.locked) return s;

      const speed = clampClipSpeed(current.speed);
      const isMediaClip = current.type === 'video' || current.type === 'audio';
      const maxSource =
        isMediaClip && current.sourceDuration && Number.isFinite(current.sourceDuration) && current.sourceDuration > 0
          ? current.sourceDuration
          : Infinity;
      const nextTrimEnd = isMediaClip
        ? Math.min(maxSource, Number((current.trimStart + newDuration * speed).toFixed(3)))
        : current.trimEnd;

      const updatedClip: Clip = {
        ...current,
        duration: newDuration,
        trimEnd: nextTrimEnd,
      };

      const historyPatch = buildHistoryState(
        s,
        ripple ? 'Ripple trim clip end to playhead' : 'Trim clip end to playhead',
      );

      const currentOldEnd = current.startOnTimeline + current.duration;
      const nextClips: Record<string, Clip> = {};
      let maxEnd = 10;

      for (const [cid, existing] of Object.entries(s.clips)) {
        let nextClip: Clip;
        if (cid === targetId) {
          nextClip = updatedClip;
        } else if (
          ripple &&
          existing.trackId === current.trackId &&
          existing.startOnTimeline >= currentOldEnd - 0.001
        ) {
          nextClip = {
            ...existing,
            startOnTimeline: Math.max(0, Number((existing.startOnTimeline - removed).toFixed(3))),
          };
        } else {
          nextClip = existing;
        }
        nextClips[cid] = nextClip;
        maxEnd = Math.max(maxEnd, nextClip.startOnTimeline + nextClip.duration);
      }

      didTrim = true;
      return {
        ...historyPatch,
        clips: nextClips,
        duration: ripple ? Math.max(10, Number(maxEnd.toFixed(3))) : Math.max(s.duration, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `${ripple ? 'Ripple trimmed' : 'Trimmed'} end of ${current.label} to playhead`,
      };
    });

    return didTrim;
  },

  applySilenceCuts: (clipId, keepSegments, ripple = true) => {
    const state = get();
    const clip = state.clips[clipId];
    if (!clip) return 0;
    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return 0;
    }
    if (!Array.isArray(keepSegments) || keepSegments.length === 0) return 0;

    const validSegments = keepSegments
      .map((seg) => ({
        start: Math.max(0, Math.min(clip.duration, Number.isFinite(seg.start) ? seg.start : 0)),
        end: Math.max(0, Math.min(clip.duration, Number.isFinite(seg.end) ? seg.end : 0)),
      }))
      .filter((seg) => seg.end - seg.start >= 0.05)
      .sort((a, b) => a.start - b.start);

    if (validSegments.length === 0) return 0;

    const shouldRipple = ripple !== false;
    const speed = clampClipSpeed(clip.speed);
    const oldEnd = clip.startOnTimeline + clip.duration;
    let createdCount = 0;

    set((s) => {
      const current = s.clips[clipId];
      if (!current) return s;
      const currentTrack = s.tracks.find((t) => t.id === current.trackId);
      if (currentTrack?.locked) return s;

      const historyPatch = buildHistoryState(s, 'Remove silences');
      const nextClips: Record<string, Clip> = {};

      let cursor = current.startOnTimeline;
      const newIds: string[] = [];

      validSegments.forEach((seg, idx) => {
        const segDuration = Number((seg.end - seg.start).toFixed(3));
        const segTrimStart = Number((current.trimStart + seg.start * speed).toFixed(3));
        const segTrimEnd = Number((segTrimStart + segDuration * speed).toFixed(3));
        const segStartOnTimeline = shouldRipple
          ? Number(cursor.toFixed(3))
          : Number((current.startOnTimeline + seg.start).toFixed(3));
        if (shouldRipple) {
          cursor = Number((cursor + segDuration).toFixed(3));
        }

        const segId = idx === 0 ? current.id : genId();
        newIds.push(segId);
        nextClips[segId] = {
          ...current,
          id: segId,
          startOnTimeline: segStartOnTimeline,
          trimStart: segTrimStart,
          trimEnd: segTrimEnd,
          duration: segDuration,
          filters: current.filters.map((f) => ({
            ...f,
            id: genId(),
            params: { ...f.params },
          })),
          transform: current.transform ? { ...current.transform } : undefined,
          textContent: current.textContent ? { ...current.textContent } : undefined,
          transitionIn: idx === 0 ? current.transitionIn : undefined,
          transitionOut: idx === validSegments.length - 1 ? current.transitionOut : undefined,
        };
      });

      const netDelta = shouldRipple
        ? Number((current.duration - (cursor - current.startOnTimeline)).toFixed(3))
        : 0;

      for (const [cid, existing] of Object.entries(s.clips)) {
        if (cid === clipId) continue;
        if (
          shouldRipple &&
          netDelta !== 0 &&
          existing.trackId === current.trackId &&
          existing.startOnTimeline >= oldEnd - 0.001
        ) {
          nextClips[cid] = {
            ...existing,
            startOnTimeline: Math.max(0, Number((existing.startOnTimeline - netDelta).toFixed(3))),
          };
        } else {
          nextClips[cid] = existing;
        }
      }

      let maxEnd = 10;
      for (const c of Object.values(nextClips)) {
        const end = c.startOnTimeline + c.duration;
        if (end > maxEnd) maxEnd = end;
      }

      createdCount = newIds.length;
      return {
        ...historyPatch,
        clips: nextClips,
        selection: [newIds[0]],
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Removed silences from ${current.label}: ${newIds.length} ${newIds.length === 1 ? 'segment' : 'segments'} kept`,
      };
    });

    return createdCount;
  },

  setClipColorLabel: (clipId, colorLabel) => {
    if (!VALID_CLIP_COLOR_LABEL_SET.has(colorLabel)) return;
    const state = get();
    const clip = state.clips[clipId];
    if (!clip) return;
    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return;
    }
    const currentLabel = clip.colorLabel ?? 'default';
    if (currentLabel === colorLabel) return;

    set((s) => {
      const current = s.clips[clipId];
      if (!current) return s;
      const currentTrack = s.tracks.find((t) => t.id === current.trackId);
      if (currentTrack?.locked) return s;

      const historyPatch = buildHistoryState(s, 'Change clip color label');
      return {
        ...historyPatch,
        clips: {
          ...s.clips,
          [clipId]: {
            ...current,
            colorLabel,
          },
        },
        liveAnnouncement: `Set ${current.label} color label to ${colorLabel}`,
      };
    });
  },

  setSelectedClipsColorLabel: (colorLabel) => {
    if (!VALID_CLIP_COLOR_LABEL_SET.has(colorLabel)) return 0;
    const state = get();
    if (state.selection.length === 0) return 0;

    let updatedCount = 0;
    set((s) => {
      const targetIds = s.selection.filter((id) => {
        if (!Object.hasOwn(s.clips, id)) return false;
        const c = s.clips[id];
        if (!c) return false;
        const track = s.tracks.find((t) => t.id === c.trackId);
        if (track?.locked) return false;
        return (c.colorLabel ?? 'default') !== colorLabel;
      });
      if (targetIds.length === 0) return s;

      const historyPatch = buildHistoryState(s, `Set clip color label to ${colorLabel}`);
      const nextClips: Record<string, Clip> = { ...s.clips };
      for (const id of targetIds) {
        const existing = nextClips[id];
        if (!existing) continue;
        nextClips[id] = {
          ...existing,
          colorLabel,
        };
      }
      updatedCount = targetIds.length;
      return {
        ...historyPatch,
        clips: nextClips,
        liveAnnouncement: `Set color label to ${colorLabel} on ${updatedCount} ${updatedCount === 1 ? 'clip' : 'clips'}`,
      };
    });

    return updatedCount;
  },

  setSelectedClipsMuted: (muted) => {
    const state = get();
    if (state.selection.length === 0) return 0;

    let updatedCount = 0;
    set((s) => {
      const targetIds = s.selection.filter((id) => {
        if (!Object.hasOwn(s.clips, id)) return false;
        const c = s.clips[id];
        if (!c) return false;
        const track = s.tracks.find((t) => t.id === c.trackId);
        if (track?.locked) return false;
        return Boolean(c.muted) !== muted;
      });
      if (targetIds.length === 0) return s;

      const historyPatch = buildHistoryState(
        s,
        muted ? 'Mute selected clips' : 'Unmute selected clips',
      );
      const nextClips: Record<string, Clip> = { ...s.clips };
      for (const id of targetIds) {
        const existing = nextClips[id];
        if (!existing) continue;
        nextClips[id] = {
          ...existing,
          muted,
        };
      }
      updatedCount = targetIds.length;
      return {
        ...historyPatch,
        clips: nextClips,
        liveAnnouncement: `${muted ? 'Muted' : 'Unmuted'} ${updatedCount} ${updatedCount === 1 ? 'clip' : 'clips'}`,
      };
    });

    return updatedCount;
  },

  toggleSelectedClipsDisabled: () => {
    const state = get();
    if (state.selection.length === 0) return;

    const unlockedIds = state.selection.filter((id) => {
      const c = state.clips[id];
      if (!c) return false;
      const track = state.tracks.find((t) => t.id === c.trackId);
      return !track?.locked;
    });

    if (unlockedIds.length === 0) {
      set({ liveAnnouncement: 'Selected clip track is locked' });
      return;
    }

    const shouldDisable = unlockedIds.some((id) => !state.clips[id]?.disabled);

    set((s) => {
      const activeUnlockedIds = s.selection.filter((id) => {
        const c = s.clips[id];
        if (!c) return false;
        const track = s.tracks.find((t) => t.id === c.trackId);
        return !track?.locked;
      });
      if (activeUnlockedIds.length === 0) return s;

      const historyPatch = buildHistoryState(
        s,
        shouldDisable ? 'Disable clip(s)' : 'Enable clip(s)',
      );
      const nextClips = { ...s.clips };
      for (const id of activeUnlockedIds) {
        const existing = nextClips[id];
        if (!existing) continue;
        nextClips[id] = {
          ...existing,
          disabled: shouldDisable,
        };
      }
      return {
        ...historyPatch,
        clips: nextClips,
        liveAnnouncement: `${shouldDisable ? 'Disabled' : 'Enabled'} ${activeUnlockedIds.length} ${activeUnlockedIds.length === 1 ? 'clip' : 'clips'}`,
      };
    });
  },

  enableAllDisabledClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const disabledIdSet = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.disabled && !lockedTrackIds.has(clip.trackId)) {
        disabledIdSet.add(id);
      }
    }
    if (disabledIdSet.size === 0) return 0;
    const count = disabledIdSet.size;
    s.pushHistory(`Enable ${count} bypassed ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          disabledIdSet.has(id) ? [id, { ...clip, disabled: false }] : [id, clip],
        ),
      ),
      liveAnnouncement: `Enabled ${count} bypassed ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  resetAllClipSpeeds: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && Math.abs((clip.speed ?? 1) - 1) > 0.001) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Reset speed on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const nextClips: Record<string, Clip> = Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) => {
          if (!targetIds.has(id)) return [id, clip];
          const currentSpeed = clampClipSpeed(clip.speed);
          const nextDuration = calculateRescaledClipDuration(clip.duration, currentSpeed, 1);
          return [id, { ...clip, speed: 1, duration: nextDuration }];
        }),
      );
      const maxEnd = Object.values(nextClips).reduce(
        (max, c) => Math.max(max, c.startOnTimeline + c.duration),
        0,
      );
      return {
        clips: nextClips,
        duration: Math.max(st.duration, Number((maxEnd + 10).toFixed(3))),
        liveAnnouncement: `Reset speed to 1x on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectDisabledClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const disabledClips = Object.values(s.clips)
      .filter((c) => c.disabled === true && !lockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (disabledClips.length === 0) return 0;
    const ids = disabledClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} bypassed ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  clearAllClipFilters: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && Array.isArray(clip.filters) && clip.filters.length > 0) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Clear filters on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id) ? [id, { ...clip, filters: [] }] : [id, clip],
        ),
      ),
      liveAnnouncement: `Cleared filters on ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  unmuteAllClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && clip.muted === true) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Unmute ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id) ? [id, { ...clip, muted: false }] : [id, clip],
        ),
      ),
      liveAnnouncement: `Unmuted ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  clearAllClipColorLabels: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && clip.colorLabel && clip.colorLabel !== 'default') {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Clear color labels from ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id) ? [id, { ...clip, colorLabel: undefined }] : [id, clip],
        ),
      ),
      liveAnnouncement: `Cleared color labels from ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  selectClipsByColorLabel: (colorLabel) => {
    if (!VALID_CLIP_COLOR_LABEL_SET.has(colorLabel)) return 0;
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matchingClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && (c.colorLabel ?? 'default') === colorLabel)
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matchingClips.length === 0) return 0;
    const ids = matchingClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with ${colorLabel} color label`,
    });
    return ids.length;
  },

  clearAllTransitions: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && (clip.transitionIn || clip.transitionOut)) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Clear transitions from ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id)
            ? [
                id,
                {
                  ...clip,
                  transitionIn: undefined,
                  transitionOut: undefined,
                  transitionDuration: undefined,
                },
              ]
            : [id, clip],
        ),
      ),
      liveAnnouncement: `Cleared transitions from ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  resetAllClipTransforms: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && hasModifiedClipTransform(clip)) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Reset transforms on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id)
            ? [
                id,
                {
                  ...clip,
                  transform: { ...DEFAULT_CLIP_TRANSFORM },
                  opacity: 1,
                },
              ]
            : [id, clip],
        ),
      ),
      liveAnnouncement: `Reset transforms on ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  selectClipsWithFilters: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const filteredClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && Array.isArray(c.filters) && c.filters.length > 0)
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (filteredClips.length === 0) return 0;
    const ids = filteredClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with filters`,
    });
    return ids.length;
  },

  clearAllAudioFades: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && ((clip.fadeIn ?? 0) > 0 || (clip.fadeOut ?? 0) > 0)) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Clear audio fades on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id)
            ? [
                id,
                {
                  ...clip,
                  fadeIn: 0,
                  fadeOut: 0,
                },
              ]
            : [id, clip],
        ),
      ),
      liveAnnouncement: `Cleared audio fades on ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  resetAllClipVolumes: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && hasModifiedClipVolume(clip)) {
        targetIds.add(id);
      }
    }
    if (targetIds.size === 0) return 0;
    const count = targetIds.size;
    s.pushHistory(`Reset volume on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => ({
      clips: Object.fromEntries(
        Object.entries(st.clips).map(([id, clip]) =>
          targetIds.has(id)
            ? [
                id,
                {
                  ...clip,
                  volume: 1,
                },
              ]
            : [id, clip],
        ),
      ),
      liveAnnouncement: `Reset volume on ${count} ${count === 1 ? 'clip' : 'clips'}`,
    }));
    return count;
  },

  selectMutedClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const mutedClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && (c.muted === true || c.volume === 0))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (mutedClips.length === 0) return 0;
    const ids = mutedClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} muted ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsWithTransitions: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const transitionClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasActiveClipTransition(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (transitionClips.length === 0) {
      set({ liveAnnouncement: 'No clips with transitions on unlocked tracks' });
      return 0;
    }
    const ids = transitionClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with transitions`,
    });
    return ids.length;
  },

  selectClipsWithModifiedSpeed: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const speedClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && Math.abs((c.speed ?? 1) - 1) > 0.005)
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (speedClips.length === 0) {
      set({ liveAnnouncement: 'No speed-adjusted clips on unlocked tracks' });
      return 0;
    }
    const ids = speedClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} speed-adjusted ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  closeAllGapsAllTracks: () => {
    const state = get();
    const unlockedTracks = state.tracks.filter((t) => !t.locked);
    if (unlockedTracks.length === 0) return 0;

    const nextStarts = new Map<string, number>();
    let shiftedCount = 0;
    let compactedTracks = 0;

    for (const track of unlockedTracks) {
      const trackClips = Object.values(state.clips)
        .filter((c) => c.trackId === track.id)
        .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));
      if (trackClips.length === 0) continue;

      let cursor = 0;
      let trackChanged = false;
      for (const c of trackClips) {
        const targetStart = Number(cursor.toFixed(3));
        if (Math.abs(c.startOnTimeline - targetStart) > 0.005) {
          trackChanged = true;
          shiftedCount += 1;
        }
        nextStarts.set(c.id, targetStart);
        cursor += c.duration;
      }
      if (trackChanged) compactedTracks += 1;
    }

    if (shiftedCount === 0) return 0;

    state.pushHistory(
      `Close all gaps across ${compactedTracks} unlocked ${compactedTracks === 1 ? 'track' : 'tracks'}`,
    );
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [cid, c] of Object.entries(s.clips)) {
        const packedStart = nextStarts.get(cid);
        const nextClip = packedStart !== undefined ? { ...c, startOnTimeline: packedStart } : c;
        nextClips[cid] = nextClip;
        maxEnd = Math.max(maxEnd, nextClip.startOnTimeline + nextClip.duration);
      }
      return {
        clips: nextClips,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Closed gaps across ${compactedTracks} unlocked ${compactedTracks === 1 ? 'track' : 'tracks'}`,
      };
    });
    return shiftedCount;
  },

  selectTextClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const textClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && c.type === 'text')
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (textClips.length === 0) {
      set({ liveAnnouncement: 'No text clips on unlocked tracks' });
      return 0;
    }
    const ids = textClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} text ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectAudioClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const audioClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && c.type === 'audio')
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (audioClips.length === 0) {
      set({ liveAnnouncement: 'No audio clips on unlocked tracks' });
      return 0;
    }
    const ids = audioClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} audio ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectVideoClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const videoClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && c.type === 'video')
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (videoClips.length === 0) {
      set({ liveAnnouncement: 'No video clips on unlocked tracks' });
      return 0;
    }
    const ids = videoClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} video ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectImageClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const imageClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && c.type === 'image')
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (imageClips.length === 0) {
      set({ liveAnnouncement: 'No image clips on unlocked tracks' });
      return 0;
    }
    const ids = imageClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} image ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  resetAllClipTrims: () => {
    const state = get();
    const lockedTrackIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const resetPlans = new Map<string, { trimEnd: number; duration: number }>();

    for (const [cid, clip] of Object.entries(state.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (!isClipTrimmed(clip, state.mediaFiles)) continue;
      const rawSourceDuration = resolveClipRawSourceDuration(clip, state.mediaFiles);
      if (rawSourceDuration === undefined) continue;
      const speed = clampClipSpeed(clip.speed);
      const fullDuration = Number((rawSourceDuration / speed).toFixed(3));
      const nextTrimEnd = Number(rawSourceDuration.toFixed(3));
      resetPlans.set(cid, { trimEnd: nextTrimEnd, duration: fullDuration });
    }

    if (resetPlans.size === 0) return 0;

    const count = resetPlans.size;
    state.pushHistory(`Reset trim on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [cid, c] of Object.entries(s.clips)) {
        const plan = resetPlans.get(cid);
        const nextClip = plan
          ? { ...c, trimStart: 0, trimEnd: plan.trimEnd, duration: plan.duration }
          : c;
        nextClips[cid] = nextClip;
        maxEnd = Math.max(maxEnd, nextClip.startOnTimeline + nextClip.duration);
      }
      return {
        clips: nextClips,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Reset trim on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  resetAllClipOpacities: () => {
    const state = get();
    const lockedTrackIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [cid, clip] of Object.entries(state.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (hasModifiedClipOpacity(clip)) targetIds.add(cid);
    }
    if (targetIds.size === 0) return 0;

    const count = targetIds.size;
    state.pushHistory(`Reset opacity on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(s.clips)) {
        nextClips[cid] = targetIds.has(cid) ? { ...c, opacity: 1 } : c;
      }
      return {
        clips: nextClips,
        liveAnnouncement: `Reset opacity on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithAudioFades: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const fadeClips = Object.values(s.clips)
      .filter(
        (c) =>
          !lockedTrackIds.has(c.trackId) &&
          ((c.fadeIn ?? 0) > 0.005 || (c.fadeOut ?? 0) > 0.005),
      )
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (fadeClips.length === 0) {
      set({ liveAnnouncement: 'No clips with audio fades on unlocked tracks' });
      return 0;
    }
    const ids = fadeClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with audio fades`,
    });
    return ids.length;
  },

  selectTrimmedClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const trimmedClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && isClipTrimmed(c, s.mediaFiles))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (trimmedClips.length === 0) {
      set({ liveAnnouncement: 'No trimmed clips on unlocked tracks' });
      return 0;
    }
    const ids = trimmedClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} trimmed ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  resetAllClipRotations: () => {
    const state = get();
    const lockedTrackIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [cid, clip] of Object.entries(state.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (hasModifiedClipRotation(clip)) targetIds.add(cid);
    }
    if (targetIds.size === 0) return 0;

    const count = targetIds.size;
    state.pushHistory(`Reset rotation on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(s.clips)) {
        nextClips[cid] = targetIds.has(cid)
          ? {
              ...c,
              transform: {
                ...DEFAULT_CLIP_TRANSFORM,
                ...c.transform,
                rotation: 0,
              },
            }
          : c;
      }
      return {
        clips: nextClips,
        liveAnnouncement: `Reset rotation on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithModifiedOpacity: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const opacityClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasModifiedClipOpacity(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (opacityClips.length === 0) {
      set({ liveAnnouncement: 'No clips with modified opacity on unlocked tracks' });
      return 0;
    }
    const ids = opacityClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with modified opacity`,
    });
    return ids.length;
  },

  selectClipsWithModifiedScale: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const scaleClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasModifiedClipScale(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (scaleClips.length === 0) {
      set({ liveAnnouncement: 'No clips with modified scale on unlocked tracks' });
      return 0;
    }
    const ids = scaleClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with modified scale`,
    });
    return ids.length;
  },

  resetAllClipScales: () => {
    const state = get();
    const lockedTrackIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [cid, clip] of Object.entries(state.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (hasModifiedClipScale(clip)) targetIds.add(cid);
    }
    if (targetIds.size === 0) return 0;

    const count = targetIds.size;
    state.pushHistory(`Reset scale on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(s.clips)) {
        nextClips[cid] = targetIds.has(cid)
          ? {
              ...c,
              transform: {
                ...DEFAULT_CLIP_TRANSFORM,
                ...c.transform,
                scale: 1,
              },
            }
          : c;
      }
      return {
        clips: nextClips,
        liveAnnouncement: `Reset scale on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithModifiedPosition: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const positionClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasModifiedClipPosition(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (positionClips.length === 0) {
      set({ liveAnnouncement: 'No clips with modified position on unlocked tracks' });
      return 0;
    }
    const ids = positionClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with modified position`,
    });
    return ids.length;
  },

  selectClipsWithModifiedRotation: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const rotatedClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasModifiedClipRotation(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (rotatedClips.length === 0) {
      set({ liveAnnouncement: 'No clips with modified rotation on unlocked tracks' });
      return 0;
    }
    const ids = rotatedClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with modified rotation`,
    });
    return ids.length;
  },

  resetAllClipPositions: () => {
    const state = get();
    const lockedTrackIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [cid, clip] of Object.entries(state.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (hasModifiedClipPosition(clip)) targetIds.add(cid);
    }
    if (targetIds.size === 0) return 0;

    const count = targetIds.size;
    state.pushHistory(`Reset position on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(s.clips)) {
        nextClips[cid] = targetIds.has(cid)
          ? {
              ...c,
              transform: {
                ...DEFAULT_CLIP_TRANSFORM,
                ...c.transform,
                x: 0,
                y: 0,
              },
            }
          : c;
      }
      return {
        clips: nextClips,
        liveAnnouncement: `Reset position on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectFlippedClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const flippedClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasModifiedClipFlip(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (flippedClips.length === 0) {
      set({ liveAnnouncement: 'No flipped clips on unlocked tracks' });
      return 0;
    }
    const ids = flippedClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} flipped ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  resetAllClipFlips: () => {
    const state = get();
    const lockedTrackIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const targetIds = new Set<string>();
    for (const [cid, clip] of Object.entries(state.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (hasModifiedClipFlip(clip)) targetIds.add(cid);
    }
    if (targetIds.size === 0) return 0;

    const count = targetIds.size;
    state.pushHistory(`Reset flip on ${count} ${count === 1 ? 'clip' : 'clips'}`);
    set((s) => {
      const nextClips: Record<string, Clip> = {};
      for (const [cid, c] of Object.entries(s.clips)) {
        nextClips[cid] = targetIds.has(cid)
          ? {
              ...c,
              transform: {
                ...DEFAULT_CLIP_TRANSFORM,
                ...c.transform,
                flipH: false,
                flipV: false,
              },
            }
          : c;
      }
      return {
        clips: nextClips,
        liveAnnouncement: `Reset flip on ${count} ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithColorLabels: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const labeledClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && Boolean(c.colorLabel && c.colorLabel !== 'default'))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (labeledClips.length === 0) {
      set({ liveAnnouncement: 'No color-labeled clips on unlocked tracks' });
      return 0;
    }
    const ids = labeledClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} color-labeled ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsWithModifiedVolume: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const modifiedVolumeClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && hasModifiedClipVolume(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (modifiedVolumeClips.length === 0) {
      set({ liveAnnouncement: 'No clips with modified volume on unlocked tracks' });
      return 0;
    }
    const ids = modifiedVolumeClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with modified volume`,
    });
    return ids.length;
  },

  selectClipsInRange: () => {
    const s = get();
    if (s.inPoint === null && s.outPoint === null) {
      set({ liveAnnouncement: 'No In/Out range set' });
      return 0;
    }
    const effectiveDuration = Object.values(s.clips).reduce(
      (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
      s.duration,
    );
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const overlappingClips = Object.values(s.clips)
      .filter(
        (c) =>
          !lockedTrackIds.has(c.trackId) &&
          isClipOverlappingRange(c, s.inPoint, s.outPoint, effectiveDuration),
      )
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (overlappingClips.length === 0) {
      set({ liveAnnouncement: 'No clips overlapping In/Out range on unlocked tracks' });
      return 0;
    }
    const ids = overlappingClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} in In/Out range`,
    });
    return ids.length;
  },

  selectClipsWithKeyframes: () => {
    const s = get();
    const kfState = useKeyframeStore.getState();
    const keyframedClipIds = new Set(kfState.keyframes.map((k) => k.clipId));
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const keyframedClips = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && keyframedClipIds.has(c.id))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (keyframedClips.length === 0) {
      set({ liveAnnouncement: 'No keyframed clips on unlocked tracks' });
      return 0;
    }
    const ids = keyframedClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} keyframed ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsAtPlayhead: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && isClipAtPlayhead(c, s.playhead))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips at playhead' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} at playhead`,
    });
    return ids.length;
  },

  selectClipsBeforePlayhead: (trackId) => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    if (trackId) {
      const targetTrack = s.tracks.find((t) => t.id === trackId);
      if (targetTrack?.locked) {
        set({ liveAnnouncement: `Track ${targetTrack.label} is locked` });
        return 0;
      }
    }
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const playhead = s.playhead;
    const matching = Object.values(s.clips)
      .filter((c) => {
        if (lockedTrackIds.has(c.trackId)) return false;
        if (trackId && c.trackId !== trackId) return false;
        return c.startOnTimeline + Math.max(0, c.duration) < playhead;
      })
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips before playhead' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} before playhead`,
    });
    return ids.length;
  },

  selectClipsWithOfflineMedia: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const mediaById = new Map(s.mediaFiles.map((m) => [m.id, m]));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => {
        if (lockedTrackIds.has(c.trackId)) return false;
        if (!c.sourceFileId || c.type === 'text') return false;
        return isMediaFileOffline(mediaById.get(c.sourceFileId));
      })
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips with offline media' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} offline media ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsOnHiddenTracks: () => {
    const s = get();
    const hiddenUnlockedTrackIds = new Set(
      s.tracks.filter((t) => t.visible === false && !t.locked).map((t) => t.id),
    );
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => hiddenUnlockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips on hidden tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on hidden tracks`,
    });
    return ids.length;
  },

  selectClipsOnMutedTracks: () => {
    const s = get();
    const mutedUnlockedTrackIds = new Set(
      s.tracks.filter((t) => t.muted === true && !t.locked).map((t) => t.id),
    );
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => mutedUnlockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips on muted tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on muted tracks`,
    });
    return ids.length;
  },

  selectClipsOnSoloTracks: () => {
    const s = get();
    const soloUnlockedTrackIds = new Set(
      s.tracks.filter((t) => t.solo === true && !t.locked).map((t) => t.id),
    );
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => soloUnlockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips on solo tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on solo tracks`,
    });
    return ids.length;
  },

  removeDisabledClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.disabled === true && !lockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No bypassed clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} bypassed ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} bypassed ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsUsingSameMedia: (clipId) => {
    const s = get();
    const targetId = clipId ?? s.selection[0];
    const targetClip = targetId && Object.hasOwn(s.clips, targetId) ? s.clips[targetId] : undefined;
    const targetMediaId = targetClip?.sourceFileId?.trim();
    if (!targetMediaId) {
      set({ liveAnnouncement: 'No unlocked clips using the same media' });
      return 0;
    }
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && c.sourceFileId?.trim() === targetMediaId)
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips using the same media' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} using the same media`,
    });
    return ids.length;
  },

  selectClipsWithoutAudio: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && isClipWithoutAudio(c))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked silent or muted clips' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} silent or muted ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeMutedClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.muted === true && !lockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No muted clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} muted ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} muted ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectShortClips: (maxSeconds = 1) => {
    const s = get();
    const threshold = Number.isFinite(maxSeconds) && maxSeconds >= 0 ? maxSeconds : 1;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && isShortClip(c, threshold))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: `No unlocked short clips (≤${threshold}s)` });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} short ${ids.length === 1 ? 'clip' : 'clips'} (≤${threshold}s)`,
    });
    return ids.length;
  },

  selectClipsWithoutColorLabel: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && (!c.colorLabel || c.colorLabel === 'default'))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked unlabeled clips' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} unlabeled ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeTextClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.type === 'text' && !lockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No text clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} text ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} text ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectLongClips: (minSeconds = 10) => {
    const s = get();
    const threshold = Number.isFinite(minSeconds) && minSeconds >= 0 ? minSeconds : 10;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && isLongClip(c, threshold))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: `No unlocked long clips (≥${threshold}s)` });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} long ${ids.length === 1 ? 'clip' : 'clips'} (≥${threshold}s)`,
    });
    return ids.length;
  },

  selectUntrimmedClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && isClipUntrimmed(c, s.mediaFiles))
      .sort((a, b) => {
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked untrimmed media clips' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} untrimmed ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeImageClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.type === 'image' && !lockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No image clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} image ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} image ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectOverlappingClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const unlockedClips = Object.values(s.clips).filter((c) => !lockedTrackIds.has(c.trackId));
    const matching = unlockedClips
      .filter((c) => isClipOverlappingAnother(c, unlockedClips))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked overlapping clips' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} overlapping ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsWithDefaultTransform: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter(
        (c) =>
          !lockedTrackIds.has(c.trackId) &&
          !hasModifiedClipPosition(c) &&
          !hasModifiedClipScale(c) &&
          !hasModifiedClipRotation(c) &&
          !hasModifiedClipFlip(c) &&
          !hasModifiedClipOpacity(c),
      )
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips with default transform' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} default-transform ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeAudioClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.type === 'audio' && !lockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No audio clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} audio ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} audio ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithoutFilters: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && (!c.filters || c.filters.length === 0))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips without filters' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} unfiltered ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsWithoutTransitions: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !hasActiveClipTransition(c))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips without transitions' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} without transitions`,
    });
    return ids.length;
  },

  removeVideoClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (clip.type === 'video' && !lockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No video clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} video ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} video ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithoutKeyframes: () => {
    const s = get();
    const kfState = useKeyframeStore.getState();
    const keyframedClipIds = new Set(kfState.keyframes.map((k) => k.clipId));
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !keyframedClipIds.has(c.id))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unkeyframed clips on unlocked tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} unkeyframed ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsAtDefaultSpeed: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && Math.abs((c.speed ?? 1) - 1) <= 0.005)
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No normal-speed clips on unlocked tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} normal-speed ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeOfflineMediaClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const mediaById = new Map(s.mediaFiles.map((m) => [m.id, m]));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (lockedTrackIds.has(clip.trackId)) continue;
      if (!clip.sourceFileId || clip.type === 'text') continue;
      if (isMediaFileOffline(mediaById.get(clip.sourceFileId))) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No offline media clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} offline media ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} offline media ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsWithoutAudioFades: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter(
        (c) =>
          !lockedTrackIds.has(c.trackId) &&
          (c.fadeIn ?? 0) <= 0.005 &&
          (c.fadeOut ?? 0) <= 0.005,
      )
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No clips without audio fades on unlocked tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} without audio fades`,
    });
    return ids.length;
  },

  selectClipsAtDefaultVolume: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !hasModifiedClipVolume(c))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No default-volume clips on unlocked tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} default-volume ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeClipsOnHiddenTracks: () => {
    const s = get();
    const hiddenUnlockedTrackIds = new Set(
      s.tracks.filter((t) => t.visible === false && !t.locked).map((t) => t.id),
    );
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (hiddenUnlockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No unlocked hidden-track clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} hidden-track ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} hidden-track ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectClipsOutsideRange: () => {
    const s = get();
    if (s.inPoint === null && s.outPoint === null) {
      set({ liveAnnouncement: 'No In/Out range set' });
      return 0;
    }
    const effectiveDuration = Object.values(s.clips).reduce(
      (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
      s.duration,
    );
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const outsideClips = Object.values(s.clips)
      .filter(
        (c) =>
          !lockedTrackIds.has(c.trackId) &&
          !isClipOverlappingRange(c, s.inPoint, s.outPoint, effectiveDuration),
      )
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (outsideClips.length === 0) {
      set({ liveAnnouncement: 'No clips outside In/Out range on unlocked tracks' });
      return 0;
    }
    const ids = outsideClips.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} outside In/Out range`,
    });
    return ids.length;
  },

  selectEnabledClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !c.disabled)
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No active (non-bypassed) clips on unlocked tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} active (non-bypassed) ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeClipsOnMutedTracks: () => {
    const s = get();
    const mutedUnlockedTrackIds = new Set(
      s.tracks.filter((t) => t.muted === true && !t.locked).map((t) => t.id),
    );
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (mutedUnlockedTrackIds.has(clip.trackId)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No unlocked muted-track clips to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} muted-track ${count === 1 ? 'clip' : 'clips'}`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} muted-track ${count === 1 ? 'clip' : 'clips'}`,
      };
    });
    return count;
  },

  selectUnmutedClips: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !c.muted)
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unmuted clips on unlocked tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} unmuted ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  selectClipsOnVisibleTracks: () => {
    const s = get();
    const visibleUnlockedTrackIds = new Set(
      s.tracks.filter((t) => !t.locked && t.visible !== false).map((t) => t.id),
    );
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => visibleUnlockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips on visible tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on visible tracks`,
    });
    return ids.length;
  },

  removeClipsOutsideRange: () => {
    const s = get();
    if (s.inPoint === null && s.outPoint === null) {
      set({ liveAnnouncement: 'No In/Out range set' });
      return 0;
    }
    const effectiveDuration = Object.values(s.clips).reduce(
      (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
      s.duration,
    );
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (
        !lockedTrackIds.has(clip.trackId) &&
        !isClipOverlappingRange(clip, s.inPoint, s.outPoint, effectiveDuration)
      ) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: 'No unlocked clips outside In/Out range to delete' });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} ${count === 1 ? 'clip' : 'clips'} outside In/Out range`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} ${count === 1 ? 'clip' : 'clips'} outside In/Out range`,
      };
    });
    return count;
  },

  selectClipsOnUnmutedTracks: () => {
    const s = get();
    const unmutedUnlockedTrackIds = new Set(
      s.tracks.filter((t) => !t.locked && !t.muted).map((t) => t.id),
    );
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => unmutedUnlockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips on unmuted tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on unmuted tracks`,
    });
    return ids.length;
  },

  selectClipsWithOnlineMedia: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const mediaById = new Map(s.mediaFiles.map((m) => [m.id, m]));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => {
        if (lockedTrackIds.has(c.trackId)) return false;
        if (!c.sourceFileId || c.type === 'text') return false;
        return !isMediaFileOffline(mediaById.get(c.sourceFileId));
      })
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips with online media' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} online media ${ids.length === 1 ? 'clip' : 'clips'}`,
    });
    return ids.length;
  },

  removeShortClips: (maxSeconds = 1) => {
    const s = get();
    const threshold = Number.isFinite(maxSeconds) && maxSeconds >= 0 ? maxSeconds : 1;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && isShortClip(clip, threshold)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: `No unlocked short clips (≤${threshold}s) to delete` });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} short ${count === 1 ? 'clip' : 'clips'} (≤${threshold}s)`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} short ${count === 1 ? 'clip' : 'clips'} (≤${threshold}s)`,
      };
    });
    return count;
  },

  selectClipsWithAudio: () => {
    const s = get();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId) && !isClipWithoutAudio(c))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips with audio' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} with audio`,
    });
    return ids.length;
  },

  selectClipsOnNonSoloTracks: () => {
    const s = get();
    const nonSoloUnlockedTrackIds = new Set(
      s.tracks.filter((t) => !t.locked && !t.solo).map((t) => t.id),
    );
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));
    const matching = Object.values(s.clips)
      .filter((c) => nonSoloUnlockedTrackIds.has(c.trackId))
      .sort((a, b) => {
        const ta = trackOrder.get(a.trackId) ?? 0;
        const tb = trackOrder.get(b.trackId) ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.startOnTimeline !== b.startOnTimeline) return a.startOnTimeline - b.startOnTimeline;
        return a.id.localeCompare(b.id);
      });
    if (matching.length === 0) {
      set({ liveAnnouncement: 'No unlocked clips on non-solo tracks' });
      return 0;
    }
    const ids = matching.map((c) => c.id);
    set({
      selection: ids,
      liveAnnouncement: `Selected ${ids.length} ${ids.length === 1 ? 'clip' : 'clips'} on non-solo tracks`,
    });
    return ids.length;
  },

  removeLongClips: (minSeconds = 10) => {
    const s = get();
    const threshold = Number.isFinite(minSeconds) && minSeconds >= 0 ? minSeconds : 10;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const removedIds = new Set<string>();
    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && isLongClip(clip, threshold)) {
        removedIds.add(id);
      }
    }
    if (removedIds.size === 0) {
      set({ liveAnnouncement: `No unlocked long clips (≥${threshold}s) to delete` });
      return 0;
    }
    const count = removedIds.size;
    s.pushHistory(`Delete ${count} long ${count === 1 ? 'clip' : 'clips'} (≥${threshold}s)`);
    set((st) => {
      const remaining: Record<string, Clip> = {};
      let maxEnd = 0;
      for (const [id, clip] of Object.entries(st.clips)) {
        if (removedIds.has(id)) continue;
        remaining[id] = clip;
        maxEnd = Math.max(maxEnd, clip.startOnTimeline + Math.max(0, clip.duration));
      }
      const nextSelection = st.selection.filter((id) => !removedIds.has(id) && Object.hasOwn(remaining, id));
      return {
        clips: remaining,
        selection: nextSelection,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
        liveAnnouncement: `Deleted ${count} long ${count === 1 ? 'clip' : 'clips'} (≥${threshold}s)`,
      };
    });
    return count;
  },

  copyClipAttributes: (clipId) => {
    const state = get();
    const targetId = clipId ?? state.selection[0];
    if (!targetId || !Object.hasOwn(state.clips, targetId)) return false;
    const clip = state.clips[targetId];
    if (!clip) return false;

    const snapshot: CopiedClipAttributes = {
      filters: clip.filters.map((f) => ({ ...f, params: { ...f.params } })),
      transform: clip.transform ? { ...clip.transform } : undefined,
      opacity: clip.opacity,
      volume: clip.volume,
      muted: clip.muted,
      fadeIn: clip.fadeIn,
      fadeOut: clip.fadeOut,
      colorLabel: clip.colorLabel,
    };

    set({
      copiedClipAttributes: snapshot,
      liveAnnouncement: `Copied attributes from ${clip.label}`,
    });
    return true;
  },

  pasteClipAttributes: (targetClipIds) => {
    const state = get();
    const attrs = state.copiedClipAttributes;
    if (!attrs) return 0;

    const candidateIds = Array.from(new Set(targetClipIds ?? state.selection));
    if (candidateIds.length === 0) return 0;

    const trackMap = new Map(state.tracks.map((t) => [t.id, t]));
    const unlockedIds: string[] = [];
    let skippedLocked = 0;

    for (const id of candidateIds) {
      if (!Object.hasOwn(state.clips, id)) continue;
      const clip = state.clips[id];
      if (!clip) continue;
      const track = trackMap.get(clip.trackId);
      if (track?.locked) {
        skippedLocked++;
        continue;
      }
      unlockedIds.push(id);
    }

    if (unlockedIds.length === 0) {
      if (skippedLocked > 0) {
        set({ liveAnnouncement: 'Target clip track is locked' });
      }
      return 0;
    }

    let updatedCount = 0;
    set((s) => {
      const currentTrackMap = new Map(s.tracks.map((t) => [t.id, t]));
      const activeUnlockedIds = unlockedIds.filter((id) => {
        if (!Object.hasOwn(s.clips, id)) return false;
        const c = s.clips[id];
        return Boolean(c && !currentTrackMap.get(c.trackId)?.locked);
      });
      if (activeUnlockedIds.length === 0) return s;

      const historyPatch = buildHistoryState(s, 'Paste clip attributes');
      const nextClips = { ...s.clips };

      for (const id of activeUnlockedIds) {
        const existing = nextClips[id];
        if (!existing) continue;
        nextClips[id] = {
          ...existing,
          filters: attrs.filters.map((f) => ({
            ...f,
            id: genId(),
            params: { ...f.params },
          })),
          transform: attrs.transform ? { ...attrs.transform } : undefined,
          opacity: attrs.opacity,
          volume: attrs.volume,
          muted: attrs.muted,
          fadeIn: attrs.fadeIn,
          fadeOut: attrs.fadeOut,
          colorLabel: attrs.colorLabel,
        };
        updatedCount++;
      }

      return {
        ...historyPatch,
        clips: nextClips,
        liveAnnouncement: `Pasted attributes to ${updatedCount} ${updatedCount === 1 ? 'clip' : 'clips'}`,
      };
    });

    return updatedCount;
  },

  insertFreezeFrame: (file, blobUrl, durationSec = 3) => {
    const safeUrl = toSafeBlobUrl(blobUrl);
    if (!safeUrl || !file) return null;

    const safeDuration = Number.isFinite(durationSec)
      ? Math.max(0.1, Math.min(60, Number(durationSec.toFixed(3))))
      : 3;

    const state = get();
    const playhead = Math.max(0, Number(state.playhead.toFixed(3)));
    const trackById = new Map(state.tracks.map((t) => [t.id, t]));

    // Identify active video/image clip under playhead (prefer selected clip if it intersects)
    const isVisualClip = (c: Clip) => c.type !== 'audio' && c.type !== 'text';
    const intersectsPlayhead = (c: Clip) =>
      playhead >= c.startOnTimeline && playhead <= c.startOnTimeline + c.duration;

    let activeClip: Clip | undefined;
    if (state.selection.length === 1) {
      const sel = state.clips[state.selection[0]];
      if (sel && isVisualClip(sel) && intersectsPlayhead(sel)) {
        activeClip = sel;
      }
    }
    if (!activeClip) {
      for (const track of state.tracks) {
        if (track.type !== 'video') continue;
        const found = Object.values(state.clips).find(
          (c) => c.trackId === track.id && isVisualClip(c) && intersectsPlayhead(c),
        );
        if (found) {
          activeClip = found;
          break;
        }
      }
    }

    if (activeClip) {
      const activeTrack = trackById.get(activeClip.trackId);
      if (activeTrack?.locked) {
        set({ liveAnnouncement: `Track ${activeTrack.label} is locked` });
        return null;
      }
    } else {
      // Check if all existing video tracks are locked
      const videoTracks = state.tracks.filter((t) => t.type === 'video');
      if (videoTracks.length > 0 && videoTracks.every((t) => t.locked)) {
        set({ liveAnnouncement: 'All video tracks are locked' });
        return null;
      }
    }

    const mediaId = genId();
    const freezeClipId = genId();

    set((s) => {
      const historyPatch = buildHistoryState(s, 'Insert freeze frame');
      const nextTracks = cloneTracks(s.tracks);
      const nextTrackMap = new Map(nextTracks.map((t) => [t.id, t]));

      let targetTrack = activeClip
        ? nextTrackMap.get(activeClip.trackId)
        : nextTracks.find((t) => t.type === 'video' && !t.locked);

      if (!targetTrack) {
        const count = nextTracks.filter((t) => t.type === 'video').length + 1;
        targetTrack = {
          id: genId(),
          type: 'video',
          label: `${defaultTrackPrefix('video')}${count}`,
          muted: false,
          solo: false,
          locked: false,
          visible: true,
          height: defaultTrackHeight('video'),
        };
        nextTracks.push(targetTrack);
        nextTrackMap.set(targetTrack.id, targetTrack);
      }

      const sourceMedia = activeClip
        ? s.mediaFiles.find((m) => m.id === activeClip.sourceFileId)
        : undefined;
      const dims = ASPECT_RATIO_DIMENSIONS[s.aspectRatio];
      const freezeMedia: MediaFile = {
        id: mediaId,
        file,
        url: safeUrl,
        name: file.name || `freeze-frame-${playhead.toFixed(2)}s.png`,
        duration: safeDuration,
        width: sourceMedia?.width || dims.width,
        height: sourceMedia?.height || dims.height,
        size: file.size || 0,
        type: 'image',
        addedAt: Date.now(),
        thumbnailUrl: safeUrl,
      };

      const nextClips = cloneClips(s.clips);
      const strictlyInsideActive =
        activeClip !== undefined &&
        playhead > activeClip.startOnTimeline + 0.05 &&
        playhead < activeClip.startOnTimeline + activeClip.duration - 0.05;

      // Shift all downstream clips on unlocked tracks by +safeDuration
      for (const [id, c] of Object.entries(nextClips)) {
        if (activeClip && id === activeClip.id && strictlyInsideActive) continue;
        const tr = nextTrackMap.get(c.trackId);
        if (tr?.locked) continue;
        if (c.startOnTimeline >= playhead - 0.001) {
          c.startOnTimeline = Number((c.startOnTimeline + safeDuration).toFixed(3));
        }
      }

      if (activeClip && strictlyInsideActive) {
        const currentActive = nextClips[activeClip.id];
        if (currentActive) {
          const relSplit = Number((playhead - currentActive.startOnTimeline).toFixed(3));
          const speed = clampClipSpeed(currentActive.speed);
          const sourceSplitOffset = Number((relSplit * speed).toFixed(3));
          const leftClip: Clip = {
            ...currentActive,
            duration: relSplit,
            trimEnd: Number((currentActive.trimStart + sourceSplitOffset).toFixed(3)),
          };
          const rightClipId = genId();
          const rightClip: Clip = {
            ...currentActive,
            id: rightClipId,
            startOnTimeline: Number((playhead + safeDuration).toFixed(3)),
            trimStart: Number((currentActive.trimStart + sourceSplitOffset).toFixed(3)),
            duration: Number((currentActive.duration - relSplit).toFixed(3)),
            filters: currentActive.filters.map((f) => ({
              ...f,
              id: genId(),
              params: { ...f.params },
            })),
            transform: currentActive.transform ? { ...currentActive.transform } : undefined,
            textContent: currentActive.textContent ? { ...currentActive.textContent } : undefined,
          };
          nextClips[currentActive.id] = leftClip;
          nextClips[rightClipId] = rightClip;
        }
      }

      const freezeClip: Clip = {
        id: freezeClipId,
        trackId: targetTrack.id,
        type: 'image',
        sourceFileId: mediaId,
        sourceFileName: freezeMedia.name,
        startOnTimeline: playhead,
        trimStart: 0,
        trimEnd: safeDuration,
        duration: safeDuration,
        sourceDuration: safeDuration,
        filters: [],
        color: getNextClipColor(),
        label: 'Freeze Frame',
        opacity: 1,
        volume: 0,
        muted: true,
        speed: 1,
      };
      nextClips[freezeClipId] = freezeClip;

      const maxEnd = Object.values(nextClips).reduce(
        (max, c) => Math.max(max, c.startOnTimeline + c.duration),
        0,
      );

      return {
        ...(historyPatch ?? {}),
        tracks: nextTracks,
        mediaFiles: [...s.mediaFiles, freezeMedia],
        clips: nextClips,
        selection: [freezeClipId],
        duration: Math.max(s.duration, maxEnd + 10),
        liveAnnouncement: `Inserted ${safeDuration}s freeze frame at ${playhead.toFixed(2)}s`,
      };
    });

    return freezeClipId;
  },

  detachAudioFromClip: (clipId) => {
    const state = get();
    const clip = state.clips[clipId];
    if (!clip || clip.type !== 'video') return null;
    const sourceTrack = state.tracks.find((t) => t.id === clip.trackId);
    if (sourceTrack?.locked) return null;
    const media = state.mediaFiles.find((m) => m.id === clip.sourceFileId);
    if (isMediaFileOffline(media)) return null;

    const audioClipId = genId();
    const detachedVolume =
      Number.isFinite(clip.volume) && clip.volume > 0
        ? Math.min(2, clip.volume)
        : 1;

    set((s) => {
      const current = s.clips[clipId];
      if (!current || current.type !== 'video') return s;
      const historyPatch = buildHistoryState(s, 'Detach audio');
      const nextTracks = cloneTracks(s.tracks);
      let audioTrack = nextTracks.find((t) => t.type === 'audio' && !t.locked);
      if (!audioTrack) {
        const count = nextTracks.filter((t) => t.type === 'audio').length + 1;
        audioTrack = {
          id: genId(),
          type: 'audio',
          label: `${defaultTrackPrefix('audio')}${count}`,
          muted: false,
          solo: false,
          locked: false,
          visible: true,
          height: defaultTrackHeight('audio'),
        };
        nextTracks.push(audioTrack);
      }

      const mutedVideoClip: Clip = {
        ...current,
        muted: true,
        volume: 0,
      };

      const detachedAudioClip: Clip = {
        id: audioClipId,
        trackId: audioTrack.id,
        type: 'audio',
        sourceFileId: current.sourceFileId,
        sourceFileName: current.sourceFileName,
        startOnTimeline: current.startOnTimeline,
        trimStart: current.trimStart,
        trimEnd: current.trimEnd,
        duration: current.duration,
        sourceDuration: current.sourceDuration,
        filters: [],
        color: 'hsl(142 71% 45%)',
        label: `${current.label} (Audio)`,
        opacity: 1,
        volume: detachedVolume,
        muted: false,
        speed: current.speed,
        fadeIn: current.fadeIn ?? 0,
        fadeOut: current.fadeOut ?? 0,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
      };

      const nextDuration = Math.max(
        s.duration,
        detachedAudioClip.startOnTimeline + detachedAudioClip.duration + 10,
      );

      return {
        ...historyPatch,
        tracks: nextTracks,
        clips: {
          ...s.clips,
          [clipId]: mutedVideoClip,
          [audioClipId]: detachedAudioClip,
        },
        selection: [audioClipId],
        duration: nextDuration,
        liveAnnouncement: `Detached audio from ${current.label} onto track ${audioTrack.label}`,
      };
    });

    return audioClipId;
  },

  duplicateClip: (clipId) => {
    const state = get();
    const clip = state.clips[clipId];
    if (!clip) return null;
    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return null;

    const newId = genId();
    set((s) => {
      const current = s.clips[clipId];
      if (!current) return s;
      const currentTrack = s.tracks.find((t) => t.id === current.trackId);
      if (currentTrack?.locked) return s;

      const historyPatch = buildHistoryState(s, 'Duplicate clip');
      const cloned: Clip = {
        ...current,
        id: newId,
        startOnTimeline: current.startOnTimeline + current.duration,
        filters: current.filters.map((f) => ({
          ...f,
          id: genId(),
          params: { ...f.params },
        })),
        transform: current.transform ? { ...current.transform } : undefined,
        textContent: current.textContent ? { ...current.textContent } : undefined,
      };
      const nextDuration = Math.max(
        s.duration,
        cloned.startOnTimeline + cloned.duration + 10,
      );

      return {
        ...historyPatch,
        clips: { ...s.clips, [newId]: cloned },
        selection: [newId],
        duration: nextDuration,
        liveAnnouncement: `Duplicated ${current.label}`,
      };
    });

    return newId;
  },

  duplicateSelected: () => {
    const s = get();
    if (s.selection.length === 0) return;
    if (s.selection.length === 1) {
      s.duplicateClip(s.selection[0]);
      return;
    }
    const unlockedClips = s.selection
      .map((id) => s.clips[id])
      .filter((clip): clip is Clip => {
        if (!clip) return false;
        const track = s.tracks.find((t) => t.id === clip.trackId);
        return !track?.locked;
      });
    if (unlockedClips.length === 0) return;

    s.pushHistory('Duplicate clips');
    const newClips: Record<string, Clip> = {};
    const newSelection: string[] = [];
    let maxEnd = s.duration;
    for (const clip of unlockedClips) {
      const newId = genId();
      const startOnTimeline = clip.startOnTimeline + clip.duration;
      newClips[newId] = {
        ...clip,
        id: newId,
        startOnTimeline,
        filters: clip.filters.map((f) => ({ ...f, id: genId(), params: { ...f.params } })),
        transform: clip.transform ? { ...clip.transform } : undefined,
        textContent: clip.textContent ? { ...clip.textContent } : undefined,
      };
      maxEnd = Math.max(maxEnd, startOnTimeline + clip.duration + 10);
      newSelection.push(newId);
    }
    set((st) => ({
      clips: { ...st.clips, ...newClips },
      selection: newSelection,
      duration: maxEnd,
    }));
  },

  deleteSelected: () => {
    const s = get();
    if (s.selection.length === 0) return;
    if (s.rippleMode && s.selection.length === 1) {
      s.rippleDeleteClip(s.selection[0]);
      return;
    }
    const unlockedIds = s.selection.filter((id) => {
      const clip = s.clips[id];
      if (!clip) return false;
      const track = s.tracks.find((t) => t.id === clip.trackId);
      return !track?.locked;
    });
    if (unlockedIds.length === 0) return;

    s.pushHistory('Delete clips');
    set((st) => {
      const remaining = { ...st.clips };
      for (const id of unlockedIds) {
        delete remaining[id];
      }
      const nextSelection = st.selection.filter((id) => Boolean(remaining[id]));
      return { clips: remaining, selection: nextSelection };
    });
  },

  selectAll: () => set((s) => ({ selection: Object.keys(s.clips) })),

  selectAllUnlockedClips: () => set((s) => {
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const unlockedIds = Object.values(s.clips)
      .filter((c) => !lockedTrackIds.has(c.trackId))
      .map((c) => c.id);
    return { selection: unlockedIds };
  }),

  toggleClipSelection: (clipId) => set((s) => {
    if (!s.clips[clipId]) return s;
    const exists = s.selection.includes(clipId);
    return {
      selection: exists ? s.selection.filter((id) => id !== clipId) : [...s.selection, clipId],
    };
  }),

  addFilterToClip: (clipId, filter) => {
    const s = get();
    const clip = s.clips[clipId];
    if (!clip) return;
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    s.pushHistory(`Add ${filter.type} filter`);
    set((st) => ({
      clips: { ...st.clips, [clipId]: { ...st.clips[clipId], filters: [...st.clips[clipId].filters, filter] } },
    }));
  },

  applyColorPresetToClip: (clipId, presetId) => {
    const state = get();
    const clip = state.clips[clipId];
    if (!clip || clip.type === 'audio' || clip.type === 'text') return false;
    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return false;

    const preservedFilters = clip.filters.filter((f) => !isColorLookFilter(f));

    if (presetId === null || presetId === 'reset') {
      if (preservedFilters.length === clip.filters.length) return false;
      state.pushHistory('Reset color grade');
      set((st) => {
        const current = st.clips[clipId];
        if (!current) return st;
        return {
          clips: {
            ...st.clips,
            [clipId]: {
              ...current,
              filters: current.filters.filter((f) => !isColorLookFilter(f)),
            },
          },
        };
      });
      return true;
    }

    const preset = getColorPresetById(presetId);
    if (!preset) return false;
    const nextColorFilters = buildFiltersFromColorPreset(preset);
    state.pushHistory(`Apply ${preset.label} look`);
    set((st) => {
      const current = st.clips[clipId];
      if (!current) return st;
      return {
        clips: {
          ...st.clips,
          [clipId]: {
            ...current,
            filters: [
              ...current.filters.filter((f) => !isColorLookFilter(f)),
              ...nextColorFilters,
            ],
          },
        },
      };
    });
    return true;
  },

  updateFilterOnClip: (clipId, filterId, params) => {
    set((s) => {
      const clip = s.clips[clipId];
      if (!clip) return s;
      const track = s.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return s;
      return {
        clips: {
          ...s.clips,
          [clipId]: {
            ...clip,
            filters: clip.filters.map((f) => (f.id === filterId ? { ...f, params: { ...f.params, ...params } } : f)),
          },
        },
      };
    });
  },

  removeFilterFromClip: (clipId, filterId) => {
    const s = get();
    const clip = s.clips[clipId];
    if (!clip) return;
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    s.pushHistory('Remove filter');
    set((st) => {
      const current = st.clips[clipId];
      if (!current) return st;
      return { clips: { ...st.clips, [clipId]: { ...current, filters: current.filters.filter((f) => f.id !== filterId) } } };
    });
  },

  clearClipFilters: (clipId) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId)) return false;
    const clip = s.clips[clipId];
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      set({ liveAnnouncement: `Track ${track.label} is locked` });
      return false;
    }
    const removedCount = clip.filters.length;
    if (removedCount === 0) return false;
    s.pushHistory('Clear clip filters');
    set((st) => {
      if (!Object.hasOwn(st.clips, clipId)) return st;
      const clipMap = new Map<string, Clip>(Object.entries(st.clips));
      const current = clipMap.get(clipId);
      if (!current) return st;
      clipMap.set(clipId, { ...current, filters: [] });
      return {
        clips: Object.fromEntries(clipMap),
        liveAnnouncement: `Cleared ${removedCount} ${removedCount === 1 ? 'filter' : 'filters'} from ${current.label}`,
      };
    });
    return true;
  },

  reorderFilters: (clipId, fromIdx, toIdx) => {
    const s = get();
    const clip = s.clips[clipId];
    if (!clip) return;
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    s.pushHistory('Reorder filters');
    set((st) => {
      const current = st.clips[clipId];
      if (!current) return st;
      const filters = [...current.filters];
      const [moved] = filters.splice(fromIdx, 1);
      filters.splice(toIdx, 0, moved);
      return { clips: { ...st.clips, [clipId]: { ...current, filters } } };
    });
  },

  setClipOpacity: (clipId, opacity) => {
    set((s) => {
      const clip = s.clips[clipId];
      if (!clip) return s;
      const track = s.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return s;
      return { clips: { ...s.clips, [clipId]: { ...clip, opacity: Math.max(0, Math.min(1, opacity)) } } };
    });
  },

  setClipVolume: (clipId, volume) => {
    set((s) => {
      const clip = s.clips[clipId];
      if (!clip) return s;
      const track = s.tracks.find((t) => t.id === clip.trackId);
      if (track?.locked) return s;
      return { clips: { ...s.clips, [clipId]: { ...clip, volume: Math.max(0, Math.min(2, volume)) } } };
    });
  },

  setClipSpeed: (clipId, speed) => {
    const safeSpeed = clampClipSpeed(speed);
    const state = get();
    const clip = state.clips[clipId];
    if (!clip) return;
    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;

    const currentSpeed = clampClipSpeed(clip.speed);
    if (Math.abs(safeSpeed - currentSpeed) < 1e-6) return;

    const nextDuration = calculateRescaledClipDuration(clip.duration, currentSpeed, safeSpeed);
    state.pushHistory(`Set speed to ${safeSpeed}x`);
    set((s) => {
      const current = s.clips[clipId];
      if (!current) return s;
      const nextClips: Record<string, Clip> = {
        ...s.clips,
        [clipId]: { ...current, speed: safeSpeed, duration: nextDuration },
      };
      const maxEnd = Object.values(nextClips).reduce(
        (max, c) => Math.max(max, c.startOnTimeline + c.duration),
        0,
      );
      return {
        clips: nextClips,
        duration: Math.max(10, Number(maxEnd.toFixed(3))),
      };
    });
  },

  setPlayhead: (time) => set({ playhead: Math.max(0, time) }),
  stepFrame: (frames) => {
    const s = get();
    const step = frames / (s.fps || 30);
    const maxTime = Math.max(0, s.duration || 0);
    set({
      playhead: Math.max(0, Math.min(maxTime, s.playhead + step)),
      isPlaying: false,
    });
  },
  setPlaying: (v) => set({ isPlaying: v }),
  setZoom: (z) => set({ zoom: Math.max(10, Math.min(500, z)) }),
  zoomToFit: (viewportWidth) => {
    const s = get();
    const TRACK_HEADER_PX = 148;
    const PADDING_PX = 32;
    let availableWidth = viewportWidth;
    if (availableWidth === undefined && typeof document !== 'undefined') {
      const el = document.querySelector<HTMLElement>('[data-timeline-viewport="true"]');
      if (el && el.clientWidth > TRACK_HEADER_PX + PADDING_PX) {
        availableWidth = el.clientWidth - TRACK_HEADER_PX - PADDING_PX;
        el.scrollLeft = 0;
      }
    }
    const width = availableWidth && Number.isFinite(availableWidth) && availableWidth > 0 ? availableWidth : 800;
    const targetDuration = Math.max(1, Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 60);
    const nextZoom = Math.max(10, Math.min(500, Number((width / targetDuration).toFixed(2))));
    set({
      zoom: nextZoom,
      liveAnnouncement: `Zoomed timeline to fit (${Math.round(nextZoom)} px/s)`,
    });
  },
  setDuration: (d) => set({ duration: Math.max(10, d) }),
  setPlaybackRate: (r) => set({ playbackRate: r }),
  shuttleBackward: () => set((s) => {
    const nextRate = !s.isPlaying || s.playbackRate >= 0
      ? -1
      : s.playbackRate === -1
        ? -2
        : -4;
    return { playbackRate: nextRate, isPlaying: true };
  }),
  shuttlePause: () => set({ isPlaying: false, playbackRate: 1 }),
  shuttleForward: () => set((s) => {
    const nextRate = !s.isPlaying || s.playbackRate <= 0
      ? 1
      : s.playbackRate === 1
        ? 2
        : 4;
    return { playbackRate: nextRate, isPlaying: true };
  }),
  toggleLoopPlayback: () => set((s) => ({ loopPlayback: !s.loopPlayback })),

  selectClip: (id, multi) => set((s) => ({
    selection: multi ? (s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id]) : [id],
  })),
  clearSelection: () => set({ selection: [] }),

  pushHistory: (desc) => set((s) => buildHistoryState(s, desc) ?? s),

  beginHistoryTransaction: (desc) => set((s) => {
    if (s.activeHistoryTransaction) return s;
    return {
      activeHistoryTransaction: {
        tracks: cloneTracks(s.tracks),
        clips: cloneClips(s.clips),
        compoundClips: cloneCompoundClips(s.compoundClips),
        trackAudioDsp: cloneTrackAudioDsp(s.trackAudioDsp),
        mediaFiles: cloneMediaFiles(s.mediaFiles),
        chapters: cloneChapters(s.chapters),
        beatMarkers: cloneBeatMarkers(s.beatMarkers),
        bpm: s.bpm,
        inPoint: s.inPoint,
        outPoint: s.outPoint,
        duration: s.duration,
        selection: [...s.selection],
        description: desc,
      },
    };
  }),

  commitHistoryTransaction: () => set((s) => {
    const tx = s.activeHistoryTransaction;
    if (!tx) return s;
    if (
      JSON.stringify(tx.tracks) === JSON.stringify(s.tracks) &&
      JSON.stringify(tx.clips) === JSON.stringify(s.clips) &&
      JSON.stringify(tx.trackAudioDsp ?? {}) === JSON.stringify(s.trackAudioDsp) &&
      JSON.stringify(tx.chapters ?? []) === JSON.stringify(s.chapters) &&
      (tx.inPoint ?? null) === s.inPoint &&
      (tx.outPoint ?? null) === s.outPoint
    ) {
      return { activeHistoryTransaction: null };
    }
    const nextPast = [...s.past, tx];
    if (nextPast.length > MAX_HISTORY_ENTRIES) {
      nextPast.splice(0, nextPast.length - MAX_HISTORY_ENTRIES);
    }
    return {
      history: nextPast,
      past: nextPast,
      future: [],
      historyIndex: nextPast.length - 1,
      activeHistoryTransaction: null,
    };
  }),

  undo: () => set((s) => {
    const stack = s.past.length > 0 ? s.past : s.history;
    if (stack.length === 0) return s;
    const previous = stack[stack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      tracks: cloneTracks(s.tracks),
      clips: cloneClips(s.clips),
      compoundClips: cloneCompoundClips(s.compoundClips),
      trackAudioDsp: cloneTrackAudioDsp(s.trackAudioDsp),
      mediaFiles: cloneMediaFiles(s.mediaFiles),
      chapters: cloneChapters(s.chapters),
      beatMarkers: cloneBeatMarkers(s.beatMarkers),
      bpm: s.bpm,
      inPoint: s.inPoint,
      outPoint: s.outPoint,
      duration: s.duration,
      selection: [...s.selection],
      description: previous.description,
    };
    const nextPast = stack.slice(0, -1);
    const nextFuture = [...s.future, currentSnapshot];
    if (nextFuture.length > MAX_HISTORY_ENTRIES) {
      nextFuture.splice(0, nextFuture.length - MAX_HISTORY_ENTRIES);
    }
    const restoredTracks = cloneTracks(previous.tracks);
    const restoredClips = cloneClips(previous.clips);
    const restoredCompoundClips = previous.compoundClips
      ? cloneCompoundClips(previous.compoundClips)
      : s.compoundClips;
    const restoredTrackAudioDsp = previous.trackAudioDsp
      ? cloneTrackAudioDsp(previous.trackAudioDsp)
      : s.trackAudioDsp;
    const restoredMediaFiles = previous.mediaFiles ? cloneMediaFiles(previous.mediaFiles) : s.mediaFiles;
    const restoredChapters = previous.chapters ? cloneChapters(previous.chapters) : s.chapters;
    const restoredBeatMarkers = previous.beatMarkers ? cloneBeatMarkers(previous.beatMarkers) : s.beatMarkers;
    const restoredBpm = previous.bpm !== undefined ? previous.bpm : s.bpm;
    const restoredInPoint = previous.inPoint !== undefined ? previous.inPoint : s.inPoint;
    const restoredOutPoint = previous.outPoint !== undefined ? previous.outPoint : s.outPoint;
    const restoredDuration = previous.duration !== undefined ? previous.duration : s.duration;
    const restoredSelection = previous.selection
      ? previous.selection.filter((id) => Boolean(restoredClips[id]))
      : s.selection.filter((id) => Boolean(restoredClips[id]));
    return {
      tracks: restoredTracks,
      clips: restoredClips,
      compoundClips: restoredCompoundClips,
      trackAudioDsp: restoredTrackAudioDsp,
      mediaFiles: restoredMediaFiles,
      chapters: restoredChapters,
      beatMarkers: restoredBeatMarkers,
      bpm: restoredBpm,
      inPoint: restoredInPoint,
      outPoint: restoredOutPoint,
      duration: restoredDuration,
      history: nextPast,
      past: nextPast,
      future: nextFuture,
      historyIndex: nextPast.length - 1,
      activeHistoryTransaction: null,
      selection: restoredSelection,
    };
  }),

  redo: () => set((s) => {
    if (s.future.length === 0) return s;
    const next = s.future[s.future.length - 1];
    const restFuture = s.future.slice(0, -1);
    const currentSnapshot: HistorySnapshot = {
      tracks: cloneTracks(s.tracks),
      clips: cloneClips(s.clips),
      compoundClips: cloneCompoundClips(s.compoundClips),
      trackAudioDsp: cloneTrackAudioDsp(s.trackAudioDsp),
      mediaFiles: cloneMediaFiles(s.mediaFiles),
      chapters: cloneChapters(s.chapters),
      beatMarkers: cloneBeatMarkers(s.beatMarkers),
      bpm: s.bpm,
      inPoint: s.inPoint,
      outPoint: s.outPoint,
      duration: s.duration,
      selection: [...s.selection],
      description: next.description,
    };
    const basePast = s.past.length > 0 ? s.past : s.history;
    const nextPast = [...basePast, currentSnapshot];
    if (nextPast.length > MAX_HISTORY_ENTRIES) {
      nextPast.splice(0, nextPast.length - MAX_HISTORY_ENTRIES);
    }
    const restoredTracks = cloneTracks(next.tracks);
    const restoredClips = cloneClips(next.clips);
    const restoredCompoundClips = next.compoundClips
      ? cloneCompoundClips(next.compoundClips)
      : s.compoundClips;
    const restoredTrackAudioDsp = next.trackAudioDsp
      ? cloneTrackAudioDsp(next.trackAudioDsp)
      : s.trackAudioDsp;
    const restoredMediaFiles = next.mediaFiles ? cloneMediaFiles(next.mediaFiles) : s.mediaFiles;
    const restoredChapters = next.chapters ? cloneChapters(next.chapters) : s.chapters;
    const restoredBeatMarkers = next.beatMarkers ? cloneBeatMarkers(next.beatMarkers) : s.beatMarkers;
    const restoredBpm = next.bpm !== undefined ? next.bpm : s.bpm;
    const restoredInPoint = next.inPoint !== undefined ? next.inPoint : s.inPoint;
    const restoredOutPoint = next.outPoint !== undefined ? next.outPoint : s.outPoint;
    const restoredDuration = next.duration !== undefined ? next.duration : s.duration;
    const restoredSelection = next.selection
      ? next.selection.filter((id) => Boolean(restoredClips[id]))
      : s.selection.filter((id) => Boolean(restoredClips[id]));
    return {
      tracks: restoredTracks,
      clips: restoredClips,
      compoundClips: restoredCompoundClips,
      trackAudioDsp: restoredTrackAudioDsp,
      mediaFiles: restoredMediaFiles,
      chapters: restoredChapters,
      beatMarkers: restoredBeatMarkers,
      bpm: restoredBpm,
      inPoint: restoredInPoint,
      outPoint: restoredOutPoint,
      duration: restoredDuration,
      history: nextPast,
      past: nextPast,
      future: restFuture,
      historyIndex: nextPast.length - 1,
      activeHistoryTransaction: null,
      selection: restoredSelection,
    };
  }),

  jumpToHistory: (direction, index) => set((s) => {
    if (!Number.isInteger(index) || index < 0) return s;

    const makeSnapshot = (
      source: Pick<EditorState, 'tracks' | 'clips' | 'compoundClips' | 'mediaFiles' | 'chapters' | 'beatMarkers' | 'bpm' | 'inPoint' | 'outPoint' | 'duration' | 'selection'>,
      description: string,
    ): HistorySnapshot => ({
      tracks: cloneTracks(source.tracks),
      clips: cloneClips(source.clips),
      compoundClips: cloneCompoundClips(source.compoundClips),
      mediaFiles: cloneMediaFiles(source.mediaFiles),
      chapters: cloneChapters(source.chapters),
      beatMarkers: cloneBeatMarkers(source.beatMarkers),
      bpm: source.bpm,
      inPoint: source.inPoint,
      outPoint: source.outPoint,
      duration: source.duration,
      selection: [...source.selection],
      description,
    });

    if (direction === 'past') {
      const stack = s.past.length > 0 ? s.past : s.history;
      if (index >= stack.length) return s;

      const target = stack[index];
      const nextPast = stack.slice(0, index);
      const nextFuture = [...s.future];

      // Push intermediate states in reverse order so redo() replays every step losslessly
      for (let i = stack.length - 1; i >= index; i--) {
        const afterState = i === stack.length - 1 ? s : stack[i + 1];
        nextFuture.push({
          tracks: cloneTracks(afterState.tracks),
          clips: cloneClips(afterState.clips),
          compoundClips: afterState.compoundClips ? cloneCompoundClips(afterState.compoundClips) : cloneCompoundClips(s.compoundClips),
          mediaFiles: afterState.mediaFiles ? cloneMediaFiles(afterState.mediaFiles) : cloneMediaFiles(s.mediaFiles),
          chapters: afterState.chapters ? cloneChapters(afterState.chapters) : cloneChapters(s.chapters),
          beatMarkers: afterState.beatMarkers ? cloneBeatMarkers(afterState.beatMarkers) : cloneBeatMarkers(s.beatMarkers),
          bpm: afterState.bpm !== undefined ? afterState.bpm : s.bpm,
          inPoint: afterState.inPoint !== undefined ? afterState.inPoint : s.inPoint,
          outPoint: afterState.outPoint !== undefined ? afterState.outPoint : s.outPoint,
          duration: afterState.duration !== undefined ? afterState.duration : s.duration,
          selection: afterState.selection ? [...afterState.selection] : [...s.selection],
          description: stack[i].description,
        });
      }
      if (nextFuture.length > MAX_HISTORY_ENTRIES) {
        nextFuture.splice(0, nextFuture.length - MAX_HISTORY_ENTRIES);
      }

      const restoredTracks = cloneTracks(target.tracks);
      const restoredClips = cloneClips(target.clips);
      const restoredCompoundClips = target.compoundClips ? cloneCompoundClips(target.compoundClips) : s.compoundClips;
      const restoredMediaFiles = target.mediaFiles ? cloneMediaFiles(target.mediaFiles) : s.mediaFiles;
      const restoredChapters = target.chapters ? cloneChapters(target.chapters) : s.chapters;
      const restoredBeatMarkers = target.beatMarkers ? cloneBeatMarkers(target.beatMarkers) : s.beatMarkers;
      const restoredBpm = target.bpm !== undefined ? target.bpm : s.bpm;
      const restoredInPoint = target.inPoint !== undefined ? target.inPoint : s.inPoint;
      const restoredOutPoint = target.outPoint !== undefined ? target.outPoint : s.outPoint;
      const restoredDuration = target.duration !== undefined ? target.duration : s.duration;
      const restoredSelection = target.selection
        ? target.selection.filter((id) => Boolean(restoredClips[id]))
        : s.selection.filter((id) => Boolean(restoredClips[id]));

      return {
        tracks: restoredTracks,
        clips: restoredClips,
        compoundClips: restoredCompoundClips,
        mediaFiles: restoredMediaFiles,
        chapters: restoredChapters,
        beatMarkers: restoredBeatMarkers,
        bpm: restoredBpm,
        inPoint: restoredInPoint,
        outPoint: restoredOutPoint,
        duration: restoredDuration,
        history: nextPast,
        past: nextPast,
        future: nextFuture,
        historyIndex: nextPast.length - 1,
        activeHistoryTransaction: null,
        selection: restoredSelection,
        liveAnnouncement: `Jumped back to ${target.description}`,
      };
    }

    // direction === 'future'
    if (index >= s.future.length) return s;

    const target = s.future[index];
    const basePast = s.past.length > 0 ? s.past : s.history;
    const nextPast = [...basePast];

    // Replay redo steps from top of future stack down to index
    for (let i = s.future.length - 1; i >= index; i--) {
      const beforeState = i === s.future.length - 1 ? s : s.future[i + 1];
      nextPast.push(
        i === s.future.length - 1
          ? makeSnapshot(s, s.future[i].description)
          : {
              tracks: cloneTracks(beforeState.tracks),
              clips: cloneClips(beforeState.clips),
              compoundClips: beforeState.compoundClips ? cloneCompoundClips(beforeState.compoundClips) : cloneCompoundClips(s.compoundClips),
              mediaFiles: beforeState.mediaFiles ? cloneMediaFiles(beforeState.mediaFiles) : cloneMediaFiles(s.mediaFiles),
              chapters: beforeState.chapters ? cloneChapters(beforeState.chapters) : cloneChapters(s.chapters),
              beatMarkers: beforeState.beatMarkers ? cloneBeatMarkers(beforeState.beatMarkers) : cloneBeatMarkers(s.beatMarkers),
              bpm: beforeState.bpm !== undefined ? beforeState.bpm : s.bpm,
              inPoint: beforeState.inPoint !== undefined ? beforeState.inPoint : s.inPoint,
              outPoint: beforeState.outPoint !== undefined ? beforeState.outPoint : s.outPoint,
              duration: beforeState.duration !== undefined ? beforeState.duration : s.duration,
              selection: beforeState.selection ? [...beforeState.selection] : [...s.selection],
              description: s.future[i].description,
            },
      );
    }
    if (nextPast.length > MAX_HISTORY_ENTRIES) {
      nextPast.splice(0, nextPast.length - MAX_HISTORY_ENTRIES);
    }

    const nextFuture = s.future.slice(0, index);
    const restoredTracks = cloneTracks(target.tracks);
    const restoredClips = cloneClips(target.clips);
    const restoredCompoundClips = target.compoundClips ? cloneCompoundClips(target.compoundClips) : s.compoundClips;
    const restoredMediaFiles = target.mediaFiles ? cloneMediaFiles(target.mediaFiles) : s.mediaFiles;
    const restoredChapters = target.chapters ? cloneChapters(target.chapters) : s.chapters;
    const restoredBeatMarkers = target.beatMarkers ? cloneBeatMarkers(target.beatMarkers) : s.beatMarkers;
    const restoredBpm = target.bpm !== undefined ? target.bpm : s.bpm;
    const restoredInPoint = target.inPoint !== undefined ? target.inPoint : s.inPoint;
    const restoredOutPoint = target.outPoint !== undefined ? target.outPoint : s.outPoint;
    const restoredDuration = target.duration !== undefined ? target.duration : s.duration;
    const restoredSelection = target.selection
      ? target.selection.filter((id) => Boolean(restoredClips[id]))
      : s.selection.filter((id) => Boolean(restoredClips[id]));

    return {
      tracks: restoredTracks,
      clips: restoredClips,
      compoundClips: restoredCompoundClips,
      mediaFiles: restoredMediaFiles,
      chapters: restoredChapters,
      beatMarkers: restoredBeatMarkers,
      bpm: restoredBpm,
      inPoint: restoredInPoint,
      outPoint: restoredOutPoint,
      duration: restoredDuration,
      history: nextPast,
      past: nextPast,
      future: nextFuture,
      historyIndex: nextPast.length - 1,
      activeHistoryTransaction: null,
      selection: restoredSelection,
      liveAnnouncement: `Jumped forward to ${target.description}`,
    };
  }),

  setSaveStatus: (status) => set({ saveStatus: status }),
  setHasUnsavedChanges: (dirty) => set({ hasUnsavedChanges: dirty }),
  hydrateDraft: (draft) => {
    if (typeof URL.revokeObjectURL === 'function') {
      for (const file of get().mediaFiles) {
        if (file.url.startsWith('blob:')) {
          URL.revokeObjectURL(file.url);
        }
      }
    }
    set({
      projectName: draft.projectName,
      mediaFiles: draft.mediaFiles,
      tracks: draft.tracks,
      clips: draft.clips,
      playhead: draft.playhead,
      zoom: draft.zoom,
      duration: draft.duration,
      beatMarkers: draft.beatMarkers,
      bpm: draft.bpm,
      rippleMode: draft.rippleMode,
      chapters: [],
      inPoint: null,
      outPoint: null,
      selection: [],
      isPlaying: false,
      history: [],
      past: [],
      future: [],
      historyIndex: -1,
      activeHistoryTransaction: null,
      saveStatus: 'saved',
      hasUnsavedChanges: false,
    });
  },

  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),

  triggerImport: () => {
    const input = document.getElementById('editor-file-import') as HTMLInputElement | null;
    input?.click();
  },

  setBeatMarkers: (markers, bpm) => set({ beatMarkers: markers, bpm }),
  addBeatMarkers: (beats, color) => {
    const s = get();
    if (!Array.isArray(beats) || beats.length === 0) return 0;
    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const dedupThreshold = 0.05;
    const existing = cloneBeatMarkers(s.beatMarkers);
    const additions: BeatMarker[] = [];

    const hasNearby = (timeSec: number) => {
      for (const m of existing) {
        if (Math.abs(m.time - timeSec) <= dedupThreshold) return true;
      }
      for (const m of additions) {
        if (Math.abs(m.time - timeSec) <= dedupThreshold) return true;
      }
      return false;
    };

    const resolvedColor =
      typeof color === 'string' && color.trim().length > 0 ? color.trim() : undefined;

    for (const beat of beats) {
      if (!beat || !Number.isFinite(beat.timeSeconds) || beat.timeSeconds < 0) continue;
      const t = round3(beat.timeSeconds);
      if (hasNearby(t)) continue;
      const strength =
        typeof beat.strength === 'number' && Number.isFinite(beat.strength)
          ? Math.max(0.1, Math.min(1, beat.strength))
          : 1;
      const trimmedLabel =
        typeof beat.label === 'string' && beat.label.trim().length > 0
          ? beat.label.trim()
          : undefined;
      additions.push({
        time: t,
        strength,
        ...(trimmedLabel ? { label: trimmedLabel } : {}),
        ...(resolvedColor ? { color: resolvedColor } : {}),
      });
    }

    if (additions.length === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Add beat markers');
    const merged = [...existing, ...additions].sort((a, b) => a.time - b.time);

    set({
      ...(historyPatch ?? {}),
      beatMarkers: merged,
      hasUnsavedChanges: true,
      liveAnnouncement: `Added ${additions.length} beat ${additions.length === 1 ? 'marker' : 'markers'}`,
    });
    return additions.length;
  },
  clearBeatMarkers: () => {
    const s = get();
    const count = s.beatMarkers.length;
    if (count === 0) return 0;
    const historyPatch = buildHistoryState(s, 'Clear beat markers');
    set({
      ...(historyPatch ?? {}),
      beatMarkers: [],
      bpm: 0,
      liveAnnouncement: `Cleared ${count} beat ${count === 1 ? 'marker' : 'markers'}`,
    });
    return count;
  },
  snapToNearestBeat: () => {
    const s = get();
    if (s.beatMarkers.length === 0) return;
    const nearest = s.beatMarkers.reduce((prev, curr) =>
      Math.abs(curr.time - s.playhead) < Math.abs(prev.time - s.playhead) ? curr : prev
    );
    set({ playhead: nearest.time });
  },
  toggleRippleMode: () => set((s) => ({ rippleMode: !s.rippleMode })),

  addChapter: (time, label, color) => {
    const id = genId();
    const safeTime = Number.isFinite(time) ? Math.max(0, Number(time.toFixed(3))) : 0;
    const existing = get().chapters;
    const resolvedLabel =
      typeof label === 'string' && label.trim().length > 0
        ? label.trim()
        : `Chapter ${existing.length + 1}`;
    const resolvedColor =
      typeof color === 'string' && color.trim().length > 0
        ? color.trim()
        : DEFAULT_CHAPTER_COLORS[existing.length % DEFAULT_CHAPTER_COLORS.length];

    get().pushHistory(`Add chapter ${resolvedLabel}`);
    set((s) => ({
      chapters: sortChapters([
        ...s.chapters,
        { id, time: safeTime, label: resolvedLabel, color: resolvedColor },
      ]),
      liveAnnouncement: `Added chapter ${resolvedLabel} at ${formatChapterTimestamp(safeTime)}`,
    }));
    return id;
  },

  updateChapter: (id, patch) => {
    const existing = get().chapters.find((c) => c.id === id);
    if (!existing) return;
    get().pushHistory(`Update chapter ${existing.label}`);
    set((s) => ({
      chapters: sortChapters(
        s.chapters.map((chapter) => {
          if (chapter.id !== id) return chapter;
          const nextTime =
            patch.time !== undefined && Number.isFinite(patch.time)
              ? Math.max(0, Number(patch.time.toFixed(3)))
              : chapter.time;
          const nextLabel =
            patch.label !== undefined
              ? patch.label.trim() || chapter.label
              : chapter.label;
          const nextColor =
            patch.color !== undefined
              ? patch.color.trim() || undefined
              : chapter.color;
          return {
            ...chapter,
            time: nextTime,
            label: nextLabel,
            color: nextColor,
          };
        }),
      ),
    }));
  },

  removeChapter: (id) => {
    const existing = get().chapters.find((c) => c.id === id);
    if (!existing) return;
    get().pushHistory(`Remove chapter ${existing.label}`);
    set((s) => ({
      chapters: s.chapters.filter((c) => c.id !== id),
      liveAnnouncement: `Removed chapter ${existing.label}`,
    }));
  },

  clearChapters: () => {
    if (get().chapters.length === 0) return;
    get().pushHistory('Clear chapters');
    set({
      chapters: [],
      liveAnnouncement: 'Cleared all chapter markers',
    });
  },

  setInPoint: (time) => {
    const s = get();
    if (time === null) {
      if (s.inPoint === null) return;
      s.pushHistory('Clear In point');
      set({
        inPoint: null,
        liveAnnouncement: 'Cleared In point',
      });
      return;
    }
    if (!Number.isFinite(time)) return;
    const maxDur = Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 0;
    const clamped = Math.max(0, Math.min(maxDur, Number(time.toFixed(3))));
    const nextOut = s.outPoint !== null && clamped >= s.outPoint ? null : s.outPoint;
    if (s.inPoint === clamped && s.outPoint === nextOut) return;
    s.pushHistory('Set In point');
    set({
      inPoint: clamped,
      outPoint: nextOut,
      liveAnnouncement: `Set In point at ${formatChapterTimestamp(clamped)}`,
    });
  },

  setOutPoint: (time) => {
    const s = get();
    if (time === null) {
      if (s.outPoint === null) return;
      s.pushHistory('Clear Out point');
      set({
        outPoint: null,
        liveAnnouncement: 'Cleared Out point',
      });
      return;
    }
    if (!Number.isFinite(time)) return;
    const maxDur = Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 0;
    const clamped = Math.max(0, Math.min(maxDur, Number(time.toFixed(3))));
    const nextIn = s.inPoint !== null && clamped <= s.inPoint ? null : s.inPoint;
    if (s.outPoint === clamped && s.inPoint === nextIn) return;
    s.pushHistory('Set Out point');
    set({
      inPoint: nextIn,
      outPoint: clamped,
      liveAnnouncement: `Set Out point at ${formatChapterTimestamp(clamped)}`,
    });
  },

  setInOutToClip: (clipId) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId)) return false;
    const clip = s.clips[clipId];
    if (!clip || !Number.isFinite(clip.duration) || clip.duration <= 0 || !Number.isFinite(clip.startOnTimeline)) {
      return false;
    }
    const roundTime = (value: number) => Math.round(value * 1000) / 1000;
    const nextIn = roundTime(Math.max(0, clip.startOnTimeline));
    const nextOut = roundTime(Math.max(nextIn + 0.01, clip.startOnTimeline + clip.duration));
    if (s.inPoint === nextIn && s.outPoint === nextOut) return false;
    s.pushHistory('Set In/Out range to clip');
    const clipName = clip.label || clip.sourceFileName || 'clip';
    set({
      inPoint: nextIn,
      outPoint: nextOut,
      liveAnnouncement: `Set In/Out range to ${clipName} (${formatChapterTimestamp(nextIn)}–${formatChapterTimestamp(nextOut)})`,
    });
    return true;
  },

  clearInOutRange: () => {
    const s = get();
    if (s.inPoint === null && s.outPoint === null) return;
    s.pushHistory('Clear In/Out range');
    set({
      inPoint: null,
      outPoint: null,
      liveAnnouncement: 'Cleared In/Out export range',
    });
  },

  clearInOutPoints: () => {
    get().clearInOutRange();
  },

  toggleGangSync: () => {
    const next = !get().gangSyncEnabled;
    set({
      gangSyncEnabled: next,
      liveAnnouncement: next
        ? 'Source/Program Gang Sync enabled'
        : 'Source/Program Gang Sync disabled',
    });
  },

  setActiveMulticamAngle: (angleIndex) => {
    if (!Number.isFinite(angleIndex)) return;
    const clamped = Math.max(0, Math.min(15, Math.trunc(angleIndex)));
    if (get().activeMulticamAngle === clamped) return;
    set({
      activeMulticamAngle: clamped,
      liveAnnouncement: `Switched to Multi-Cam Angle ${clamped + 1}`,
    });
  },

  syncMulticamClips: (clipIds, offsetsByClipId) => {
    const s = get();
    if (!Array.isArray(clipIds) || clipIds.length === 0 || !offsetsByClipId) {
      return 0;
    }

    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const offsetMap = new Map<string, number>();
    for (const [id, rawOffset] of Object.entries(offsetsByClipId)) {
      if (Object.hasOwn(offsetsByClipId, id) && Number.isFinite(rawOffset)) {
        offsetMap.set(id, rawOffset);
      }
    }

    const seen = new Set<string>();
    const targetClips: Clip[] = [];
    for (const id of clipIds) {
      if (seen.has(id) || !Object.hasOwn(s.clips, id)) continue;
      seen.add(id);
      const clip = s.clips[id];
      if (!clip || lockedTrackIds.has(clip.trackId)) continue;
      targetClips.push(clip);
    }

    if (targetClips.length === 0) return 0;

    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const rawTargets = targetClips.map((clip) => {
      const offset = offsetMap.get(clip.id) ?? 0;
      return {
        clip,
        rawStart: clip.startOnTimeline + offset,
      };
    });

    let minStart = Infinity;
    for (const item of rawTargets) {
      if (item.rawStart < minStart) {
        minStart = item.rawStart;
      }
    }
    const groupShift = Number.isFinite(minStart) && minStart < 0 ? -minStart : 0;

    const nextClipMap = new Map<string, Clip>(Object.entries(s.clips));
    let movedCount = 0;

    for (const item of rawTargets) {
      const alignedStart = Math.max(0, round3(item.rawStart + groupShift));
      if (Math.abs(alignedStart - item.clip.startOnTimeline) > 1e-6) {
        movedCount += 1;
        nextClipMap.set(item.clip.id, {
          ...cloneSingleClip(item.clip),
          startOnTimeline: alignedStart,
        });
      }
    }

    if (movedCount === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Sync multi-cam clips');
    const nextClips = Object.fromEntries(nextClipMap);
    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      duration: round3(nextDuration),
      hasUnsavedChanges: true,
      liveAnnouncement: `Synced ${targetClips.length} multi-cam ${targetClips.length === 1 ? 'clip' : 'clips'}`,
    });
    return movedCount;
  },

  liftRange: (start, end) => {
    const s = get();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    const rangeStart = Math.max(0, Math.min(start, end));
    const rangeEnd = Math.max(0, Math.max(start, end));
    if (rangeEnd - rangeStart <= 1e-6) return 0;

    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const nextClipMap = new Map<string, Clip>();
    const removedIds = new Set<string>();
    let affectedCount = 0;

    for (const [id, clip] of Object.entries(s.clips)) {
      if (lockedTrackIds.has(clip.trackId)) {
        nextClipMap.set(id, clip);
        continue;
      }

      const clipStart = clip.startOnTimeline;
      const clipEnd = clipStart + Math.max(0, clip.duration);
      const speed = Number.isFinite(clip.speed) && (clip.speed ?? 1) > 0 ? (clip.speed ?? 1) : 1;

      if (clipEnd <= rangeStart + 1e-6 || clipStart >= rangeEnd - 1e-6) {
        nextClipMap.set(id, clip);
        continue;
      }

      affectedCount += 1;

      if (clipStart >= rangeStart - 1e-6 && clipEnd <= rangeEnd + 1e-6) {
        removedIds.add(id);
        continue;
      }

      if (clipStart < rangeStart - 1e-6 && clipEnd > rangeEnd + 1e-6) {
        const leftDur = round3(rangeStart - clipStart);
        const rightDur = round3(clipEnd - rangeEnd);
        const leftClip: Clip = {
          ...cloneSingleClip(clip),
          duration: leftDur,
          trimEnd: round3(clip.trimStart + leftDur * speed),
        };
        const rightId = genId();
        const rightClip: Clip = {
          ...cloneSingleClip(clip),
          id: rightId,
          startOnTimeline: round3(rangeEnd),
          trimStart: round3(clip.trimStart + (rangeEnd - clipStart) * speed),
          duration: rightDur,
        };
        nextClipMap.set(id, leftClip);
        nextClipMap.set(rightId, rightClip);
        continue;
      }

      if (clipStart < rangeStart - 1e-6 && clipEnd <= rangeEnd + 1e-6) {
        const leftDur = round3(rangeStart - clipStart);
        nextClipMap.set(id, {
          ...cloneSingleClip(clip),
          duration: leftDur,
          trimEnd: round3(clip.trimStart + leftDur * speed),
        });
        continue;
      }

      const rightDur = round3(clipEnd - rangeEnd);
      nextClipMap.set(id, {
        ...cloneSingleClip(clip),
        startOnTimeline: round3(rangeEnd),
        trimStart: round3(clip.trimStart + (rangeEnd - clipStart) * speed),
        duration: rightDur,
      });
    }

    if (affectedCount === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Lift range');
    const nextClips = Object.fromEntries(nextClipMap);
    const nextSelection = s.selection.filter((id) => !removedIds.has(id) && nextClipMap.has(id));
    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      selection: nextSelection,
      duration: round3(nextDuration),
      hasUnsavedChanges: true,
      liveAnnouncement: `Lifted ${round3(rangeEnd - rangeStart)}s range across ${affectedCount} ${affectedCount === 1 ? 'clip' : 'clips'}`,
    });
    return affectedCount;
  },

  extractRange: (start, end) => {
    const s = get();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    const rangeStart = Math.max(0, Math.min(start, end));
    const rangeEnd = Math.max(0, Math.max(start, end));
    const gap = rangeEnd - rangeStart;
    if (gap <= 1e-6) return 0;

    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const nextClipMap = new Map<string, Clip>();
    const removedIds = new Set<string>();
    let affectedCount = 0;

    for (const [id, clip] of Object.entries(s.clips)) {
      if (lockedTrackIds.has(clip.trackId)) {
        nextClipMap.set(id, clip);
        continue;
      }

      const clipStart = clip.startOnTimeline;
      const clipEnd = clipStart + Math.max(0, clip.duration);
      const speed = Number.isFinite(clip.speed) && (clip.speed ?? 1) > 0 ? (clip.speed ?? 1) : 1;

      if (clipEnd <= rangeStart + 1e-6) {
        nextClipMap.set(id, clip);
        continue;
      }

      if (clipStart >= rangeEnd - 1e-6) {
        affectedCount += 1;
        nextClipMap.set(id, {
          ...cloneSingleClip(clip),
          startOnTimeline: Math.max(0, round3(clipStart - gap)),
        });
        continue;
      }

      affectedCount += 1;

      if (clipStart >= rangeStart - 1e-6 && clipEnd <= rangeEnd + 1e-6) {
        removedIds.add(id);
        continue;
      }

      if (clipStart < rangeStart - 1e-6 && clipEnd > rangeEnd + 1e-6) {
        const leftDur = round3(rangeStart - clipStart);
        const rightDur = round3(clipEnd - rangeEnd);
        const leftClip: Clip = {
          ...cloneSingleClip(clip),
          duration: leftDur,
          trimEnd: round3(clip.trimStart + leftDur * speed),
        };
        const rightId = genId();
        const rightClip: Clip = {
          ...cloneSingleClip(clip),
          id: rightId,
          startOnTimeline: round3(rangeStart),
          trimStart: round3(clip.trimStart + (rangeEnd - clipStart) * speed),
          duration: rightDur,
        };
        nextClipMap.set(id, leftClip);
        nextClipMap.set(rightId, rightClip);
        continue;
      }

      if (clipStart < rangeStart - 1e-6 && clipEnd <= rangeEnd + 1e-6) {
        const leftDur = round3(rangeStart - clipStart);
        nextClipMap.set(id, {
          ...cloneSingleClip(clip),
          duration: leftDur,
          trimEnd: round3(clip.trimStart + leftDur * speed),
        });
        continue;
      }

      const rightDur = round3(clipEnd - rangeEnd);
      nextClipMap.set(id, {
        ...cloneSingleClip(clip),
        startOnTimeline: round3(rangeStart),
        trimStart: round3(clip.trimStart + (rangeEnd - clipStart) * speed),
        duration: rightDur,
      });
    }

    if (affectedCount === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Extract range');
    const nextClips = Object.fromEntries(nextClipMap);
    const nextSelection = s.selection.filter((id) => !removedIds.has(id) && nextClipMap.has(id));
    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      selection: nextSelection,
      duration: round3(nextDuration),
      hasUnsavedChanges: true,
      liveAnnouncement: `Extracted ${round3(gap)}s range and closed gap across ${affectedCount} ${affectedCount === 1 ? 'clip' : 'clips'}`,
    });
    return affectedCount;
  },

  splitClipAtTimestamps: (clipId, cutTimestamps) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId)) return 0;
    if (!Array.isArray(cutTimestamps) || cutTimestamps.length === 0) return 0;

    const targetClip = s.clips[clipId];
    const track = s.tracks.find((t) => t.id === targetClip.trackId);
    if (track?.locked) return 0;

    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const clipStart = targetClip.startOnTimeline;
    const clipEnd = clipStart + Math.max(0, targetClip.duration);
    const minSegDur = 0.05;

    const sortedCandidates = cutTimestamps
      .filter((t) => Number.isFinite(t) && t > clipStart + minSegDur && t < clipEnd - minSegDur)
      .map((t) => round3(t))
      .sort((a, b) => a - b);

    const validCuts: number[] = [];
    let prevBoundary = clipStart;
    for (const cutTime of sortedCandidates) {
      if (cutTime - prevBoundary >= minSegDur && clipEnd - cutTime >= minSegDur) {
        validCuts.push(cutTime);
        prevBoundary = cutTime;
      }
    }

    if (validCuts.length === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Split clip at timestamps');
    const speed =
      Number.isFinite(targetClip.speed) && (targetClip.speed ?? 1) > 0
        ? (targetClip.speed ?? 1)
        : 1;

    const boundaries = [clipStart, ...validCuts, clipEnd];
    const nextClipMap = new Map<string, Clip>(Object.entries(s.clips));
    const createdIds: string[] = [];

    for (let i = 0; i < boundaries.length - 1; i += 1) {
      const segStart = boundaries[i];
      const segEnd = boundaries[i + 1];
      const segDur = round3(segEnd - segStart);
      const offsetFromClipStart = segStart - clipStart;
      const segId = i === 0 ? targetClip.id : genId();
      const segClip: Clip = {
        ...cloneSingleClip(targetClip),
        id: segId,
        startOnTimeline: round3(segStart),
        duration: segDur,
        trimStart: round3(targetClip.trimStart + offsetFromClipStart * speed),
        trimEnd: round3(targetClip.trimStart + (offsetFromClipStart + segDur) * speed),
        filters: targetClip.filters.map((f) => ({
          ...f,
          id: i === 0 ? f.id : genId(),
          params: { ...f.params },
        })),
      };
      nextClipMap.set(segId, segClip);
      createdIds.push(segId);
    }

    const nextClips = Object.fromEntries(nextClipMap);
    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      selection: createdIds,
      hasUnsavedChanges: true,
      liveAnnouncement: `Split clip into ${createdIds.length} segments across ${validCuts.length} ${validCuts.length === 1 ? 'cut' : 'cuts'}`,
    });
    return validCuts.length;
  },

  applyTranscriptDeletions: (deleteRanges) => {
    const s = get();
    if (!Array.isArray(deleteRanges) || deleteRanges.length === 0) return 0;

    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const normalized = deleteRanges
      .filter(
        (r) =>
          r &&
          Number.isFinite(r.startSeconds) &&
          Number.isFinite(r.endSeconds) &&
          r.endSeconds > r.startSeconds + 1e-6,
      )
      .map((r) => ({
        startSeconds: Math.max(0, round3(r.startSeconds)),
        endSeconds: Math.max(0, round3(r.endSeconds)),
      }))
      .filter((r) => r.endSeconds > r.startSeconds + 1e-6)
      .sort((a, b) => a.startSeconds - b.startSeconds);

    if (normalized.length === 0) return 0;

    // Merge any overlapping or touching ranges first
    const mergedRanges: Array<{ startSeconds: number; endSeconds: number }> = [normalized[0]];
    for (let i = 1; i < normalized.length; i += 1) {
      const next = normalized[i];
      const curr = mergedRanges[mergedRanges.length - 1];
      if (next.startSeconds <= curr.endSeconds + 1e-6) {
        curr.endSeconds = Math.max(curr.endSeconds, next.endSeconds);
      } else {
        mergedRanges.push(next);
      }
    }

    // Apply in reverse chronological order so earlier timestamps remain accurate
    const descendingRanges = [...mergedRanges].reverse();
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    let workingMap = new Map<string, Clip>(Object.entries(s.clips));
    const removedIds = new Set<string>();
    let totalAffected = 0;

    for (const range of descendingRanges) {
      const rangeStart = range.startSeconds;
      const rangeEnd = range.endSeconds;
      const gap = rangeEnd - rangeStart;
      if (gap <= 1e-6) continue;

      const nextMap = new Map<string, Clip>();
      for (const [id, clip] of workingMap.entries()) {
        if (lockedTrackIds.has(clip.trackId)) {
          nextMap.set(id, clip);
          continue;
        }

        const clipStart = clip.startOnTimeline;
        const clipEnd = clipStart + Math.max(0, clip.duration);
        const speed = Number.isFinite(clip.speed) && (clip.speed ?? 1) > 0 ? (clip.speed ?? 1) : 1;

        if (clipEnd <= rangeStart + 1e-6) {
          nextMap.set(id, clip);
          continue;
        }

        if (clipStart >= rangeEnd - 1e-6) {
          totalAffected += 1;
          nextMap.set(id, {
            ...cloneSingleClip(clip),
            startOnTimeline: Math.max(0, round3(clipStart - gap)),
          });
          continue;
        }

        totalAffected += 1;

        if (clipStart >= rangeStart - 1e-6 && clipEnd <= rangeEnd + 1e-6) {
          removedIds.add(id);
          continue;
        }

        if (clipStart < rangeStart - 1e-6 && clipEnd > rangeEnd + 1e-6) {
          const leftDur = round3(rangeStart - clipStart);
          const rightDur = round3(clipEnd - rangeEnd);
          const leftClip: Clip = {
            ...cloneSingleClip(clip),
            duration: leftDur,
            trimEnd: round3(clip.trimStart + leftDur * speed),
          };
          const rightId = genId();
          const rightClip: Clip = {
            ...cloneSingleClip(clip),
            id: rightId,
            startOnTimeline: round3(rangeStart),
            trimStart: round3(clip.trimStart + (rangeEnd - clipStart) * speed),
            duration: rightDur,
          };
          nextMap.set(id, leftClip);
          nextMap.set(rightId, rightClip);
          continue;
        }

        if (clipStart < rangeStart - 1e-6 && clipEnd <= rangeEnd + 1e-6) {
          const leftDur = round3(rangeStart - clipStart);
          nextMap.set(id, {
            ...cloneSingleClip(clip),
            duration: leftDur,
            trimEnd: round3(clip.trimStart + leftDur * speed),
          });
          continue;
        }

        const rightDur = round3(clipEnd - rangeEnd);
        nextMap.set(id, {
          ...cloneSingleClip(clip),
          startOnTimeline: round3(rangeStart),
          trimStart: round3(clip.trimStart + (rangeEnd - clipStart) * speed),
          duration: rightDur,
        });
      }
      workingMap = nextMap;
    }

    if (totalAffected === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Apply transcript deletions');
    const nextClips = Object.fromEntries(workingMap);
    const nextSelection = s.selection.filter((id) => !removedIds.has(id) && workingMap.has(id));
    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      selection: nextSelection,
      duration: round3(nextDuration),
      hasUnsavedChanges: true,
      liveAnnouncement: `Applied ${mergedRanges.length} transcript ${mergedRanges.length === 1 ? 'deletion' : 'deletions'} across ${totalAffected} ${totalAffected === 1 ? 'clip' : 'clips'}`,
    });
    return totalAffected;
  },

  applyClipSpeedRamp: (clipId, points, presetId) => {
    const s = get();
    const clipsMap = new Map<string, Clip>(Object.entries(s.clips));
    const clip = clipsMap.get(clipId);
    if (!clip) return false;

    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return false;

    const normalized = normalizeSpeedRampPoints(points);
    if (normalized.length === 0) return false;

    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const currentSpeed = clampClipSpeed(clip.speed);
    const trimmedSpan = clip.trimEnd - clip.trimStart;
    const sourceDur =
      Number.isFinite(trimmedSpan) && trimmedSpan > 0
        ? trimmedSpan
        : Math.max(0.1, clip.duration * currentSpeed);

    const retimed = computeRetimedDuration(sourceDur, normalized);
    const nextDuration = Math.max(0.1, round3(retimed > 0 ? retimed : clip.duration));
    const effectiveSpeed = Number(clampClipSpeed(sourceDur / nextDuration).toFixed(3));

    const label = presetId ? `Apply speed ramp (${presetId})` : 'Apply speed ramp';
    const historyPatch = buildHistoryState(s, label);

    const updatedClip: Clip = {
      ...cloneSingleClip(clip),
      speed: effectiveSpeed,
      duration: nextDuration,
      speedRamp: {
        ...(presetId ? { presetId } : {}),
        points: normalized.map((pt) => ({ ...pt })),
      },
    };
    clipsMap.set(clipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);
    const nextDurationTotal = Math.max(
      10,
      round3(
        Object.values(nextClips).reduce(
          (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
          0,
        ),
      ),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      duration: nextDurationTotal,
      hasUnsavedChanges: true,
      liveAnnouncement: presetId
        ? `Applied ${presetId} speed ramp to ${clip.label || 'clip'}`
        : `Applied speed ramp (${normalized.length} ${normalized.length === 1 ? 'point' : 'points'}) to ${clip.label || 'clip'}`,
    });
    return true;
  },

  applyMotionTrackKeyframes: (clipId, trackPoints, frameWidth, frameHeight) => {
    const s = get();
    const clipsMap = new Map<string, Clip>(Object.entries(s.clips));
    const clip = clipsMap.get(clipId);
    if (!clip) return 0;

    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return 0;

    const generated = convertMotionTrackToKeyframes(trackPoints, frameWidth, frameHeight);
    const count = generated.positionX.length;
    if (count === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Apply motion track keyframes');
    const updatedClip: Clip = {
      ...cloneSingleClip(clip),
      motionTrackKeyframes: {
        positionX: generated.positionX.map((kf) => ({ ...kf })),
        positionY: generated.positionY.map((kf) => ({ ...kf })),
      },
    };
    clipsMap.set(clipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: `Applied ${count} motion track ${count === 1 ? 'keyframe' : 'keyframes'} to ${clip.label || 'clip'}`,
    });
    return count;
  },

  setClipChromaKey: (clipId, config) => {
    const s = get();
    const clipsMap = new Map<string, Clip>(Object.entries(s.clips));
    const clip = clipsMap.get(clipId);
    if (!clip) return false;

    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return false;

    const clamp01 = (v: number, fallback: number) =>
      Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;

    const nextChromaKey: ChromaKeyConfig | undefined = config
      ? {
          enabled: Boolean(config.enabled),
          keyColorHex:
            typeof config.keyColorHex === 'string' && config.keyColorHex.trim()
              ? config.keyColorHex.trim()
              : '#00b140',
          similarity: clamp01(config.similarity, 0.38),
          smoothness: clamp01(config.smoothness, 0.12),
          spillSuppression: clamp01(config.spillSuppression, 0.65),
          edgeFeather: clamp01(config.edgeFeather, 0.08),
        }
      : undefined;

    const label = nextChromaKey ? 'Apply chroma key' : 'Clear chroma key';
    const historyPatch = buildHistoryState(s, label);

    const updatedClip: Clip = {
      ...cloneSingleClip(clip),
      chromaKey: nextChromaKey,
    };
    clipsMap.set(clipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: nextChromaKey
        ? `Applied chroma key (${nextChromaKey.keyColorHex}) to ${clip.label || 'clip'}`
        : `Cleared chroma key on ${clip.label || 'clip'}`,
    });
    return true;
  },

  setClipShapeMask: (clipId, config) => {
    const s = get();
    const clipsMap = new Map<string, Clip>(Object.entries(s.clips));
    const clip = clipsMap.get(clipId);
    if (!clip) return false;

    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return false;

    const clamp01 = (v: number, fallback: number) =>
      Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
    const clampRadius = (v: number, fallback: number) =>
      Number.isFinite(v) ? Math.max(0.001, Math.min(2, v)) : fallback;

    const nextShapeMask: ShapeMaskConfig | undefined = config
      ? {
          shape: config.shape,
          centerX: clamp01(config.centerX, 0.5),
          centerY: clamp01(config.centerY, 0.5),
          radiusX: clampRadius(config.radiusX, 0.35),
          radiusY: clampRadius(config.radiusY, 0.35),
          feather: clamp01(config.feather, 0.05),
          invert: Boolean(config.invert),
        }
      : undefined;

    const label = nextShapeMask ? `Apply shape mask (${nextShapeMask.shape})` : 'Clear shape mask';
    const historyPatch = buildHistoryState(s, label);

    const updatedClip: Clip = {
      ...cloneSingleClip(clip),
      shapeMask: nextShapeMask,
    };
    clipsMap.set(clipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: nextShapeMask
        ? `Applied ${nextShapeMask.shape} shape mask to ${clip.label || 'clip'}`
        : `Cleared shape mask on ${clip.label || 'clip'}`,
    });
    return true;
  },

  setActiveSafeAreaGuide: (guide) => {
    const nextGuide: SafeAreaGuideId | null =
      guide && SAFE_AREA_GUIDE_PRESET_MAP.has(guide) ? guide : null;
    const preset = nextGuide ? SAFE_AREA_GUIDE_PRESET_MAP.get(nextGuide) : undefined;
    set({
      activeSafeAreaGuide: nextGuide,
      liveAnnouncement: preset
        ? `Safe area guide set to ${preset.label}`
        : 'Safe area guides hidden',
    });
  },

  cycleSafeAreaGuide: () => {
    const current = get().activeSafeAreaGuide;
    let nextGuide: SafeAreaGuideId | null;
    if (current === null) {
      nextGuide = SAFE_AREA_GUIDE_PRESETS[0]?.id ?? null;
    } else {
      const idx = SAFE_AREA_GUIDE_PRESETS.findIndex((p) => p.id === current);
      if (idx === -1 || idx + 1 >= SAFE_AREA_GUIDE_PRESETS.length) {
        nextGuide = null;
      } else {
        nextGuide = SAFE_AREA_GUIDE_PRESETS[idx + 1].id;
      }
    }
    const preset = nextGuide ? SAFE_AREA_GUIDE_PRESET_MAP.get(nextGuide) : undefined;
    set({
      activeSafeAreaGuide: nextGuide,
      liveAnnouncement: preset
        ? `Safe area guide set to ${preset.label}`
        : 'Safe area guides hidden',
    });
    return nextGuide;
  },

  applySmartReframeToClip: (clipId, targetAspect, samples) => {
    const s = get();
    const clipsMap = new Map<string, Clip>(Object.entries(s.clips));
    const clip = clipsMap.get(clipId);
    if (!clip) return 0;

    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return 0;

    const preset = SMART_REFRAME_PRESET_MAP.get(targetAspect);
    if (!preset) return 0;

    const media = clip.sourceFileId
      ? s.mediaFiles.find((m) => m.id === clip.sourceFileId)
      : undefined;
    const sourceWidth =
      typeof media?.width === 'number' && Number.isFinite(media.width) && media.width > 0
        ? media.width
        : 1920;
    const sourceHeight =
      typeof media?.height === 'number' && Number.isFinite(media.height) && media.height > 0
        ? media.height
        : 1080;

    const clipSpan = clip.duration > 0 ? clip.duration : 4;
    const effectiveSamples: ReframeSubjectSample[] =
      Array.isArray(samples) && samples.length > 0
        ? samples
        : [
            { timeSeconds: 0, focusX: 0.5, focusY: 0.5, confidence: 1 },
            { timeSeconds: Number((clipSpan * 0.5).toFixed(3)), focusX: 0.5, focusY: 0.5, confidence: 1 },
            { timeSeconds: Number(clipSpan.toFixed(3)), focusX: 0.5, focusY: 0.5, confidence: 1 },
          ];

    const generated = generateReframePanKeyframes(
      effectiveSamples,
      sourceWidth,
      sourceHeight,
      targetAspect,
      preset.defaultSmoothing,
    );
    const count = generated.positionX.length;
    if (count === 0) return 0;

    const historyPatch = buildHistoryState(s, `Smart reframe ${targetAspect}`);
    const updatedClip: Clip = {
      ...cloneSingleClip(clip),
      smartReframeKeyframes: {
        targetAspect: generated.targetAspect,
        positionX: generated.positionX.map((kf) => ({ ...kf })),
        positionY: generated.positionY.map((kf) => ({ ...kf })),
        scale: generated.scale.map((kf) => ({ ...kf })),
      },
    };
    clipsMap.set(clipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: `Applied ${targetAspect} smart reframe (${count} ${count === 1 ? 'keyframe' : 'keyframes'}) to ${clip.label || 'clip'}`,
    });
    return count;
  },

  insertGapOrRippleShift: (atTime, duration) => {
    const s = get();
    if (!Number.isFinite(atTime) || !Number.isFinite(duration) || duration <= 1e-6) {
      return 0;
    }
    const pivot = Math.max(0, atTime);
    const shift = Math.round(duration * 1000) / 1000;
    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const nextClipMap = new Map<string, Clip>();
    let shiftedCount = 0;

    for (const [id, clip] of Object.entries(s.clips)) {
      if (!lockedTrackIds.has(clip.trackId) && clip.startOnTimeline >= pivot - 1e-6) {
        shiftedCount += 1;
        nextClipMap.set(id, {
          ...cloneSingleClip(clip),
          startOnTimeline: round3(clip.startOnTimeline + shift),
        });
      } else {
        nextClipMap.set(id, clip);
      }
    }

    if (shiftedCount === 0) return 0;

    const historyPatch = buildHistoryState(s, 'Insert gap');
    const nextClips = Object.fromEntries(nextClipMap);
    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      duration: round3(nextDuration),
      hasUnsavedChanges: true,
      liveAnnouncement: `Inserted ${shift}s gap at ${formatChapterTimestamp(pivot)} (shifted ${shiftedCount} ${shiftedCount === 1 ? 'clip' : 'clips'})`,
    });
    return shiftedCount;
  },

  setActiveTool: (tool) => {
    if (!VALID_EDITOR_TOOL_MODE_SET.has(tool)) return;
    const prev = get().activeTool;
    if (prev === tool) return;
    set({
      activeTool: tool,
      liveAnnouncement: `Active tool: ${tool}`,
    });
  },

  setSkimmerTime: (time) => {
    if (time === null) {
      if (get().skimmerTime !== null) {
        set({ skimmerTime: null });
      }
      return;
    }
    if (!Number.isFinite(time)) return;
    const clamped = Math.max(0, Number(time.toFixed(4)));
    if (get().skimmerTime !== clamped) {
      set({ skimmerTime: clamped });
    }
  },

  toggleSkimmer: () => {
    const next = !get().skimmerEnabled;
    set({
      skimmerEnabled: next,
      skimmerTime: next ? get().skimmerTime : null,
      liveAnnouncement: next ? 'Hover skimmer enabled' : 'Hover skimmer disabled',
    });
  },

  toggleProxyMode: () => {
    const next = !get().proxyMode;
    set({
      proxyMode: next,
      liveAnnouncement: next
        ? 'Proxy playback mode enabled (exports always use original masters)'
        : 'Original media playback mode enabled',
    });
  },

  setProxyMode: (enabled) => {
    const next = Boolean(enabled);
    if (get().proxyMode === next) return;
    set({
      proxyMode: next,
      liveAnnouncement: next
        ? 'Proxy playback mode enabled (exports always use original masters)'
        : 'Original media playback mode enabled',
    });
  },

  slipClip: (clipId, deltaSec) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId) || !Number.isFinite(deltaSec) || deltaSec === 0) {
      return false;
    }
    const clip = s.clips[clipId];
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      return false;
    }
    const rawSourceDuration =
      resolveClipRawSourceDuration(clip, s.mediaFiles) ??
      (clip.sourceDuration && Number.isFinite(clip.sourceDuration) && clip.sourceDuration > 0
        ? clip.sourceDuration
        : undefined);
    if (rawSourceDuration === undefined) {
      return false;
    }
    const speed = clampClipSpeed(clip.speed);
    const currentTrimStart = Number.isFinite(clip.trimStart) ? Math.max(0, clip.trimStart) : 0;
    const sourceSpan =
      Number.isFinite(clip.trimEnd) && clip.trimEnd > currentTrimStart
        ? clip.trimEnd - currentTrimStart
        : clip.duration * speed;
    const maxTrimStart = Math.max(0, rawSourceDuration - sourceSpan);
    const nextTrimStart = Number(Math.max(0, Math.min(maxTrimStart, currentTrimStart + deltaSec)).toFixed(3));
    const nextTrimEnd = Number(Math.min(rawSourceDuration, nextTrimStart + sourceSpan).toFixed(3));
    if (Math.abs(nextTrimStart - currentTrimStart) < 0.001) {
      return false;
    }

    s.pushHistory('Slip clip');
    const nextClips: Record<string, Clip> = {
      ...s.clips,
      [clipId]: {
        ...clip,
        trimStart: nextTrimStart,
        trimEnd: nextTrimEnd,
      },
    };
    set({
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: `Slipped ${clip.label} source window to ${nextTrimStart.toFixed(2)}s–${nextTrimEnd.toFixed(2)}s`,
    });
    return true;
  },

  slideClip: (clipId, deltaSec) => {
    const s = get();
    if (!clipId || !Object.hasOwn(s.clips, clipId) || !Number.isFinite(deltaSec) || deltaSec === 0) {
      return false;
    }
    const clip = s.clips[clipId];
    const track = s.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      return false;
    }

    const trackClips = Object.values(s.clips)
      .filter((c) => c.trackId === clip.trackId)
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));
    const idx = trackClips.findIndex((c) => c.id === clipId);
    if (idx === -1) return false;

    const TOUCH_EPS = 0.05;
    const prevCandidate = idx > 0 ? trackClips[idx - 1] : undefined;
    const nextCandidate = idx < trackClips.length - 1 ? trackClips[idx + 1] : undefined;
    const prevTouching =
      prevCandidate && Math.abs(prevCandidate.startOnTimeline + prevCandidate.duration - clip.startOnTimeline) <= TOUCH_EPS
        ? prevCandidate
        : undefined;
    const nextTouching =
      nextCandidate && Math.abs(nextCandidate.startOnTimeline - (clip.startOnTimeline + clip.duration)) <= TOUCH_EPS
        ? nextCandidate
        : undefined;

    let minDelta = -clip.startOnTimeline;
    let maxDelta = Infinity;

    if (prevTouching) {
      const prevSpeed = clampClipSpeed(prevTouching.speed);
      minDelta = Math.max(minDelta, -(prevTouching.duration - 0.1));
      const prevSourceDur = resolveClipRawSourceDuration(prevTouching, s.mediaFiles) ?? prevTouching.sourceDuration;
      if (prevSourceDur && Number.isFinite(prevSourceDur) && prevSourceDur > 0) {
        const prevTrimStart = Number.isFinite(prevTouching.trimStart) ? Math.max(0, prevTouching.trimStart) : 0;
        const prevMaxTimelineDur = Math.max(0.1, (prevSourceDur - prevTrimStart) / prevSpeed);
        maxDelta = Math.min(maxDelta, Math.max(0, prevMaxTimelineDur - prevTouching.duration));
      }
    } else if (prevCandidate) {
      minDelta = Math.max(minDelta, prevCandidate.startOnTimeline + prevCandidate.duration - clip.startOnTimeline);
    }

    if (nextTouching) {
      const nextSpeed = clampClipSpeed(nextTouching.speed);
      maxDelta = Math.min(maxDelta, nextTouching.duration - 0.1);
      const nextSourceDur = resolveClipRawSourceDuration(nextTouching, s.mediaFiles) ?? nextTouching.sourceDuration;
      if (nextSourceDur && Number.isFinite(nextSourceDur) && nextSourceDur > 0) {
        const nextTrimStart = Number.isFinite(nextTouching.trimStart) ? Math.max(0, nextTouching.trimStart) : 0;
        minDelta = Math.max(minDelta, -(nextTrimStart / nextSpeed));
      }
    } else if (nextCandidate) {
      maxDelta = Math.min(maxDelta, nextCandidate.startOnTimeline - (clip.startOnTimeline + clip.duration));
    }

    const effectiveDelta = Number(Math.max(minDelta, Math.min(maxDelta, deltaSec)).toFixed(3));
    if (!Number.isFinite(effectiveDelta) || Math.abs(effectiveDelta) < 0.001) {
      return false;
    }

    s.pushHistory('Slide clip');
    const nextClips: Record<string, Clip> = { ...s.clips };
    nextClips[clipId] = {
      ...clip,
      startOnTimeline: Number(Math.max(0, clip.startOnTimeline + effectiveDelta).toFixed(3)),
    };

    if (prevTouching) {
      const prevSpeed = clampClipSpeed(prevTouching.speed);
      const nextPrevDur = Number(Math.max(0.1, prevTouching.duration + effectiveDelta).toFixed(3));
      const nextPrevTrimEnd = Number(Math.max(prevTouching.trimStart + 0.01, prevTouching.trimEnd + effectiveDelta * prevSpeed).toFixed(3));
      nextClips[prevTouching.id] = {
        ...prevTouching,
        duration: nextPrevDur,
        trimEnd: nextPrevTrimEnd,
      };
    }

    if (nextTouching) {
      const nextSpeed = clampClipSpeed(nextTouching.speed);
      const nextRightStart = Number(Math.max(0, nextTouching.startOnTimeline + effectiveDelta).toFixed(3));
      const nextRightDur = Number(Math.max(0.1, nextTouching.duration - effectiveDelta).toFixed(3));
      const nextRightTrimStart = Number(Math.max(0, nextTouching.trimStart + effectiveDelta * nextSpeed).toFixed(3));
      nextClips[nextTouching.id] = {
        ...nextTouching,
        startOnTimeline: nextRightStart,
        duration: nextRightDur,
        trimStart: nextRightTrimStart,
      };
    }

    set({
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: `Slid ${clip.label} by ${effectiveDelta >= 0 ? '+' : ''}${effectiveDelta.toFixed(2)}s`,
    });
    return true;
  },

  rollEdit: (leftClipId, rightClipId, deltaSec) => {
    const s = get();
    if (
      !leftClipId ||
      !rightClipId ||
      leftClipId === rightClipId ||
      !Object.hasOwn(s.clips, leftClipId) ||
      !Object.hasOwn(s.clips, rightClipId) ||
      !Number.isFinite(deltaSec) ||
      deltaSec === 0
    ) {
      return false;
    }

    const left = s.clips[leftClipId];
    const right = s.clips[rightClipId];
    if (left.trackId !== right.trackId) {
      return false;
    }
    const track = s.tracks.find((t) => t.id === left.trackId);
    if (track?.locked) {
      return false;
    }

    const TOUCH_EPS = 0.05;
    if (Math.abs(left.startOnTimeline + left.duration - right.startOnTimeline) > TOUCH_EPS) {
      return false;
    }

    const leftSpeed = clampClipSpeed(left.speed);
    const rightSpeed = clampClipSpeed(right.speed);

    let minDelta = -(left.duration - 0.1);
    let maxDelta = right.duration - 0.1;

    const leftSourceDur = resolveClipRawSourceDuration(left, s.mediaFiles) ?? left.sourceDuration;
    if (leftSourceDur && Number.isFinite(leftSourceDur) && leftSourceDur > 0) {
      const leftTrimStart = Number.isFinite(left.trimStart) ? Math.max(0, left.trimStart) : 0;
      const leftMaxTimelineDur = Math.max(0.1, (leftSourceDur - leftTrimStart) / leftSpeed);
      maxDelta = Math.min(maxDelta, Math.max(0, leftMaxTimelineDur - left.duration));
    }

    const rightSourceDur = resolveClipRawSourceDuration(right, s.mediaFiles) ?? right.sourceDuration;
    if (rightSourceDur && Number.isFinite(rightSourceDur) && rightSourceDur > 0) {
      const rightTrimStart = Number.isFinite(right.trimStart) ? Math.max(0, right.trimStart) : 0;
      minDelta = Math.max(minDelta, -(rightTrimStart / rightSpeed));
    }

    const effectiveDelta = Number(Math.max(minDelta, Math.min(maxDelta, deltaSec)).toFixed(3));
    if (!Number.isFinite(effectiveDelta) || Math.abs(effectiveDelta) < 0.001) {
      return false;
    }

    s.pushHistory('Roll edit');
    const nextLeftDur = Number(Math.max(0.1, left.duration + effectiveDelta).toFixed(3));
    const nextLeftTrimEnd = Number(Math.max(left.trimStart + 0.01, left.trimEnd + effectiveDelta * leftSpeed).toFixed(3));
    const nextRightStart = Number(Math.max(0, right.startOnTimeline + effectiveDelta).toFixed(3));
    const nextRightDur = Number(Math.max(0.1, right.duration - effectiveDelta).toFixed(3));
    const nextRightTrimStart = Number(Math.max(0, right.trimStart + effectiveDelta * rightSpeed).toFixed(3));

    const nextClips: Record<string, Clip> = {
      ...s.clips,
      [leftClipId]: {
        ...left,
        duration: nextLeftDur,
        trimEnd: nextLeftTrimEnd,
      },
      [rightClipId]: {
        ...right,
        startOnTimeline: nextRightStart,
        duration: nextRightDur,
        trimStart: nextRightTrimStart,
      },
    };

    set({
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: `Rolled edit point between ${left.label} and ${right.label} by ${effectiveDelta >= 0 ? '+' : ''}${effectiveDelta.toFixed(2)}s`,
    });
    return true;
  },

  createCompoundClip: (clipIds, name) => {
    const s = get();
    const rawIds = clipIds && clipIds.length > 0 ? clipIds : s.selection;
    const lockedTrackIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    const trackOrder = new Map(s.tracks.map((t, idx) => [t.id, idx]));

    const seen = new Set<string>();
    const targetClips: Clip[] = [];
    for (const id of rawIds) {
      if (seen.has(id) || !Object.hasOwn(s.clips, id)) continue;
      seen.add(id);
      const clip = s.clips[id];
      if (lockedTrackIds.has(clip.trackId)) continue;
      targetClips.push(clip);
    }

    if (targetClips.length < 2) {
      return null;
    }

    targetClips.sort(
      (a, b) =>
        a.startOnTimeline - b.startOnTimeline ||
        (trackOrder.get(a.trackId) ?? 0) - (trackOrder.get(b.trackId) ?? 0) ||
        a.id.localeCompare(b.id),
    );

    const earliest = targetClips[0];
    const minStart = Number(
      Math.min(...targetClips.map((c) => Math.max(0, c.startOnTimeline))).toFixed(3),
    );
    const maxEnd = Number(
      Math.max(...targetClips.map((c) => Math.max(0, c.startOnTimeline) + Math.max(0.1, c.duration))).toFixed(3),
    );
    const compoundDuration = Number(Math.max(0.1, maxEnd - minStart).toFixed(3));
    const compoundId = genId();
    const existingCount = Object.keys(s.compoundClips).length;
    const compoundName = name?.trim() || `Compound Clip ${existingCount + 1}`;

    const normalizedChildren: Clip[] = targetClips.map((c) => ({
      ...cloneSingleClip(c),
      startOnTimeline: Number(Math.max(0, c.startOnTimeline - minStart).toFixed(3)),
    }));

    const compoundDef: CompoundClipDefinition = {
      id: compoundId,
      name: compoundName,
      duration: compoundDuration,
      childClips: normalizedChildren,
      createdAt: Date.now(),
    };

    const compoundClip: Clip = {
      id: compoundId,
      trackId: earliest.trackId,
      type: earliest.type ?? 'video',
      sourceFileId: earliest.sourceFileId,
      sourceFileName: compoundName,
      startOnTimeline: minStart,
      trimStart: 0,
      trimEnd: compoundDuration,
      duration: compoundDuration,
      sourceDuration: compoundDuration,
      filters: [],
      color: getNextClipColor(),
      colorLabel: 'violet',
      label: compoundName,
      opacity: 1,
      volume: 1,
      speed: 1,
      fadeIn: 0,
      fadeOut: 0,
      isCompound: true,
      compoundClipId: compoundId,
    };

    const historyPatch = buildHistoryState(s, 'Create compound clip');
    const removeSet = new Set(targetClips.map((c) => c.id));
    const nextClips: Record<string, Clip> = {};
    for (const [id, c] of Object.entries(s.clips)) {
      if (!removeSet.has(id)) {
        nextClips[id] = c;
      }
    }
    nextClips[compoundId] = compoundClip;

    const nextCompoundClips: Record<string, CompoundClipDefinition> = {
      ...s.compoundClips,
      [compoundId]: compoundDef,
    };

    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      compoundClips: nextCompoundClips,
      selection: [compoundId],
      duration: Number(nextDuration.toFixed(3)),
      hasUnsavedChanges: true,
      liveAnnouncement: `Created compound clip "${compoundName}" from ${targetClips.length} clips`,
    });
    return compoundId;
  },

  breakApartCompoundClip: (compoundClipId) => {
    const s = get();
    if (!Object.hasOwn(s.clips, compoundClipId)) {
      return 0;
    }
    const compoundClip = s.clips[compoundClipId];
    if (!compoundClip.isCompound) {
      return 0;
    }
    const defId = compoundClip.compoundClipId ?? compoundClip.id;
    if (!Object.hasOwn(s.compoundClips, defId)) {
      return 0;
    }
    const def = s.compoundClips[defId];
    if (!def.childClips.length) {
      return 0;
    }

    const trackMap = new Map(s.tracks.map((t) => [t.id, t]));
    const hostTrack = trackMap.get(compoundClip.trackId);
    if (hostTrack?.locked) {
      return 0;
    }
    for (const child of def.childClips) {
      const childTrack = trackMap.get(child.trackId);
      if (childTrack?.locked) {
        return 0;
      }
    }

    const historyPatch = buildHistoryState(s, 'Break apart compound clip');
    const nextClips: Record<string, Clip> = {};
    for (const [id, c] of Object.entries(s.clips)) {
      if (id !== compoundClipId) {
        nextClips[id] = c;
      }
    }

    const restoredIds: string[] = [];
    for (const child of def.childClips) {
      const restoredId = Object.hasOwn(nextClips, child.id) ? genId() : child.id;
      const targetTrackId = trackMap.has(child.trackId) ? child.trackId : compoundClip.trackId;
      const shiftedStart = Number(
        Math.max(0, compoundClip.startOnTimeline + child.startOnTimeline).toFixed(3),
      );
      nextClips[restoredId] = {
        ...cloneSingleClip(child),
        id: restoredId,
        trackId: targetTrackId,
        startOnTimeline: shiftedStart,
      };
      restoredIds.push(restoredId);
    }

    const stillReferenced = Object.values(nextClips).some(
      (c) => c.isCompound && (c.compoundClipId ?? c.id) === defId,
    );
    const nextCompoundClips: Record<string, CompoundClipDefinition> = {};
    for (const [id, entry] of Object.entries(s.compoundClips)) {
      if (id !== defId || stillReferenced) {
        nextCompoundClips[id] = entry;
      }
    }

    const nextDuration = Math.max(
      60,
      Object.values(nextClips).reduce((max, c) => Math.max(max, c.startOnTimeline + c.duration), 0),
    );

    set({
      ...(historyPatch ?? {}),
      clips: nextClips,
      compoundClips: nextCompoundClips,
      selection: restoredIds,
      duration: Number(nextDuration.toFixed(3)),
      hasUnsavedChanges: true,
      liveAnnouncement: `Broke apart compound clip "${def.name}" into ${restoredIds.length} clips`,
    });
    return restoredIds.length;
  },

  setTrackAudioDsp: (trackId, patch) => {
    const s = get();
    const track = s.tracks.find((t) => t.id === trackId);
    if (!track || track.locked) {
      return false;
    }
    const current = getTrackAudioDspConfig(s.trackAudioDsp, trackId);
    const nextConfig = normalizeTrackAudioDspConfig({
      ...current,
      ...patch,
      presetId: patch.presetId ?? 'custom',
    });
    const historyPatch = buildHistoryState(s, `Update audio DSP on ${track.label}`);
    set({
      ...(historyPatch ?? {}),
      trackAudioDsp: withTrackAudioDspEntry(s.trackAudioDsp, trackId, nextConfig),
      hasUnsavedChanges: true,
      liveAnnouncement: `Updated audio DSP on ${track.label}`,
    });
    return true;
  },

  applyTrackAudioPreset: (trackId, presetId) => {
    const s = get();
    const track = s.tracks.find((t) => t.id === trackId);
    if (!track || track.locked) {
      return false;
    }
    const preset = AUDIO_DSP_PRESET_MAP.get(presetId);
    if (!preset) {
      return false;
    }
    const nextConfig = getAudioDspPresetConfig(preset.id);
    const historyPatch = buildHistoryState(s, `Apply ${preset.label} preset to ${track.label}`);
    set({
      ...(historyPatch ?? {}),
      trackAudioDsp: withTrackAudioDspEntry(s.trackAudioDsp, trackId, nextConfig),
      hasUnsavedChanges: true,
      liveAnnouncement: `Applied ${preset.label} DSP preset to ${track.label}`,
    });
    return true;
  },

  autoDuckMusicUnderDialogue: (dialogueTrackId, musicTrackId, duckDepthDb = -12) => {
    const s = get();
    if (!dialogueTrackId || !musicTrackId || dialogueTrackId === musicTrackId) {
      return false;
    }
    const dialogueTrack = s.tracks.find((t) => t.id === dialogueTrackId);
    const musicTrack = s.tracks.find((t) => t.id === musicTrackId);
    if (!dialogueTrack || !musicTrack || musicTrack.locked) {
      return false;
    }
    const safeDepthDb = Number.isFinite(duckDepthDb)
      ? Math.max(-36, Math.min(0, -Math.abs(duckDepthDb)))
      : -12;
    const current = getTrackAudioDspConfig(s.trackAudioDsp, musicTrackId);
    const nextConfig = normalizeTrackAudioDspConfig({
      ...current,
      bypass: false,
      autoDuckEnabled: true,
      autoDuckDepthDb: safeDepthDb,
      duckSourceTrackId: dialogueTrackId,
      lastAutoDuckedAt: Date.now(),
    });
    const historyPatch = buildHistoryState(
      s,
      `Auto-duck ${musicTrack.label} under ${dialogueTrack.label}`,
    );
    set({
      ...(historyPatch ?? {}),
      trackAudioDsp: withTrackAudioDspEntry(s.trackAudioDsp, musicTrackId, nextConfig),
      hasUnsavedChanges: true,
      liveAnnouncement: `Auto-ducked ${musicTrack.label} (${safeDepthDb} dB) under ${dialogueTrack.label}`,
    });
    return true;
  },

  setLastSavedAt: (ts) => set({ lastSavedAt: ts }),
  hydrateProject: (data, mediaFiles, projectId) => {
    if (typeof URL.revokeObjectURL === 'function') {
      for (const file of get().mediaFiles) {
        if (file.url.startsWith('blob:')) {
          URL.revokeObjectURL(file.url);
        }
        if (file.proxyUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(file.proxyUrl);
        }
      }
    }
    const targetId = projectId ?? get().activeProjectId ?? get().projectId;
    const hydratedDuration = data.duration || 60;
    const rawIn = typeof data.inPoint === 'number' && Number.isFinite(data.inPoint)
      ? Math.max(0, Math.min(hydratedDuration, Number(data.inPoint.toFixed(3))))
      : null;
    const rawOut = typeof data.outPoint === 'number' && Number.isFinite(data.outPoint)
      ? Math.max(0, Math.min(hydratedDuration, Number(data.outPoint.toFixed(3))))
      : null;
    const hydratedInPoint = rawIn;
    const hydratedOutPoint =
      rawOut !== null && (hydratedInPoint === null || rawOut > hydratedInPoint) ? rawOut : null;
    set({
      projectId: targetId,
      activeProjectId: targetId,
      projectName: data.projectName || 'Untitled Project',
      aspectRatio: data.aspectRatio || '16:9',
      fps: data.fps || 30,
      tracks: data.tracks.length > 0 ? data.tracks : defaultTracks(),
      clips: data.clips || {},
      compoundClips: data.compoundClips ? cloneCompoundClips(data.compoundClips) : {},
      trackAudioDsp: data.trackAudioDsp ? cloneTrackAudioDsp(data.trackAudioDsp) : {},
      duration: hydratedDuration,
      playhead: typeof data.playhead === 'number' ? data.playhead : 0,
      zoom: typeof data.zoom === 'number' ? data.zoom : 80,
      beatMarkers: Array.isArray(data.beatMarkers) ? data.beatMarkers : [],
      bpm: typeof data.bpm === 'number' ? data.bpm : 0,
      rippleMode: Boolean(data.rippleMode),
      chapters: Array.isArray(data.chapters) ? sortChapters(data.chapters) : [],
      inPoint: hydratedInPoint,
      outPoint: hydratedOutPoint,
      mediaFiles,
      selection: [],
      isPlaying: false,
      history: [],
      past: [],
      future: [],
      historyIndex: -1,
      activeHistoryTransaction: null,
      saveStatus: 'saved',
      hasUnsavedChanges: false,
      lastSavedAt: data.updatedAt || Date.now(),
    });
  },
  resetProject: (nextProjectId) => {
    if (typeof URL.revokeObjectURL === 'function') {
      for (const file of get().mediaFiles) {
        if (file.url.startsWith('blob:')) {
          URL.revokeObjectURL(file.url);
        }
        if (file.proxyUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(file.proxyUrl);
        }
      }
    }
    const targetId = nextProjectId ?? get().activeProjectId ?? get().projectId;
    set({
      projectId: targetId,
      activeProjectId: targetId,
      projectName: 'Untitled Project',
      aspectRatio: '16:9',
      fps: 30,
      mediaFiles: [],
      tracks: defaultTracks(),
      clips: {},
      compoundClips: {},
      trackAudioDsp: {},
      playhead: 0,
      zoom: 80,
      duration: 60,
      selection: [],
      isPlaying: false,
      history: [],
      past: [],
      future: [],
      historyIndex: -1,
      activeHistoryTransaction: null,
      beatMarkers: [],
      bpm: 0,
      rippleMode: false,
      activeTool: 'select',
      skimmerTime: null,
      skimmerEnabled: true,
      proxyMode: false,
      activeMulticamAngle: 0,
      gangSyncEnabled: false,
      activeSafeAreaGuide: get().activeSafeAreaGuide,
      chapters: [],
      inPoint: null,
      outPoint: null,
      copiedClipAttributes: null,
      saveStatus: 'idle',
      hasUnsavedChanges: false,
      lastSavedAt: null,
    });
  },
}));

export function getNextClipColor() {
  const c = TRACK_COLORS[colorIdx % TRACK_COLORS.length];
  colorIdx++;
  return c;
}
