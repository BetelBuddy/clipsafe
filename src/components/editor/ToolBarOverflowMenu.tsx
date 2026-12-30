import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Button } from '@/components/ui/button';
import {
  Undo2, Redo2, History, Magnet, Play, Pause, SkipBack, SkipForward,
  Scissors, Upload, Sun, Moon, Keyboard, Home, RotateCcw, Copy,
  ZoomIn, ZoomOut, SlidersHorizontal, FolderOpen, Mic, Wand2, Grid2x2, Settings, Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatTimecode } from '@/lib/formatBytes';
import { computeMulticamAlignment } from '@/lib/multicamSync';
import { detectAudioBeatMarkers } from '@/lib/sceneAndBeatEngine';
import { getSpeedRampPreset } from '@/lib/speedRampEngine';
import { getChromaKeyPreset } from '@/lib/chromaKeyEngine';
import { getShapeMaskPreset } from '@/lib/shapeMaskEngine';
import { exportToCmx3600Edl, exportToFcpxml, exportToOtio } from '@/lib/nleInterchange';
import {
  createProjectSnapshot,
  diffProjectSnapshots,
  loadProjectSnapshots,
  saveProjectSnapshots,
} from '@/lib/projectSnapshots';
import {
  computeRippleCloseAllGapsPlan,
  detectFlashFrames,
  detectTimelineGaps,
  summarizeGapReport,
  type GapCleanerTrack,
} from '@/lib/timelineGapCleaner';
import {
  TRANSITION_PRESETS as TRANSITION_CURVE_PRESETS,
  computeAdjacentTransitionPlan,
  getTransitionPreset,
  type TransitionPresetId,
} from '@/lib/transitionCurves';
import {
  computeMediaBinStats,
  type OrganizerTrack,
} from '@/lib/mediaBinOrganizer';
import {
  ALL_CLIP_ATTRIBUTE_CATEGORIES,
  applyClipAttributesToClips,
  extractClipAttributes,
  formatAttributeSnapshotSummary,
  type ClipAttributeCategory,
  type ClipAttributeSnapshot,
  type ClipAttributeTrack,
} from '@/lib/clipAttributesEngine';
import { toSafeBlobUrl } from '@/lib/videoStoreLoader';
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu';
import {
  getUnusedMediaIds,
  hasActiveClipTransition,
  hasAnyUnlockedTimelineGap,
  hasModifiedClipFlip,
  hasModifiedClipOpacity,
  hasModifiedClipPosition,
  hasModifiedClipRotation,
  hasModifiedClipScale,
  hasModifiedClipTransform,
  hasModifiedClipVolume,
  isClipAtPlayhead,
  isClipOverlappingAnother,
  isClipOverlappingRange,
  isClipTrimmed,
  isClipUntrimmed,
  isClipWithoutAudio,
  isLongClip,
  isMediaFileOffline,
  isShortClip,
  useEditorStore,
} from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useLayoutStore } from '@/stores/layoutStore';
import { useShallow } from 'zustand/react/shallow';
import {
  prefetchHistoryModal,
  prefetchKeyboardShortcutsModal,
  prefetchMediaImportModal,
  prefetchProjectSettingsModal,
  prefetchProjectsModal,
  prefetchResetProjectDialog,
  prefetchTimelineSearchModal,
} from './lazyPanels';

export interface ToolBarOverflowMenuProps {
  isCloudAiActive: boolean;
  onTogglePlay: () => void;
  onShowImportModal: () => void;
  onShowProjectsModal: () => void;
  onShowHistoryModal?: () => void;
  onShowSettingsModal?: () => void;
  onShowResetConfirm: () => void;
  onShowShortcuts?: () => void;
  onShowTimelineSearch?: () => void;
}

function toGapCleanerTracks(
  tracks: readonly { id: string; label?: string; locked?: boolean }[],
  clips: Record<string, { id: string; trackId: string; label?: string; startOnTimeline: number; duration: number }>,
): GapCleanerTrack[] {
  const clipsByTrack = new Map<string, Array<{ id: string; name?: string; startTime: number; duration: number }>>();
  for (const clip of Object.values(clips)) {
    let bucket = clipsByTrack.get(clip.trackId);
    if (!bucket) {
      bucket = [];
      clipsByTrack.set(clip.trackId, bucket);
    }
    bucket.push({
      id: clip.id,
      name: clip.label,
      startTime: clip.startOnTimeline,
      duration: clip.duration,
    });
  }
  return tracks.map((track) => ({
    id: track.id,
    label: track.label,
    locked: Boolean(track.locked),
    clips: clipsByTrack.get(track.id) ?? [],
  }));
}

function toOrganizerTracks(
  tracks: readonly { id: string; label?: string }[],
  clips: Record<string, { id: string; trackId: string; sourceFileId?: string }>,
): OrganizerTrack[] {
  const clipsByTrack = new Map<string, Array<{ id: string; mediaId?: string }>>();
  for (const clip of Object.values(clips)) {
    let bucket = clipsByTrack.get(clip.trackId);
    if (!bucket) {
      bucket = [];
      clipsByTrack.set(clip.trackId, bucket);
    }
    bucket.push({
      id: clip.id,
      mediaId: clip.sourceFileId,
    });
  }
  return tracks.map((track) => ({
    id: track.id,
    label: track.label,
    clips: clipsByTrack.get(track.id) ?? [],
  }));
}

interface PasteAttributeChipDef {
  readonly id: 'transform' | 'color' | 'audio' | 'speed' | 'mask-key' | 'opacity';
  readonly label: string;
  readonly categories: readonly ClipAttributeCategory[];
}

const PASTE_ATTRIBUTE_CHIPS: readonly PasteAttributeChipDef[] = Object.freeze([
  Object.freeze({
    id: 'transform',
    label: 'Transform',
    categories: Object.freeze(['transform'] as const),
  }),
  Object.freeze({
    id: 'color',
    label: 'Color',
    categories: Object.freeze(['color'] as const),
  }),
  Object.freeze({
    id: 'audio',
    label: 'Audio',
    categories: Object.freeze(['audio'] as const),
  }),
  Object.freeze({
    id: 'speed',
    label: 'Speed',
    categories: Object.freeze(['speed'] as const),
  }),
  Object.freeze({
    id: 'mask-key',
    label: 'Mask/Key',
    categories: Object.freeze(['chromaKey', 'shapeMask'] as const),
  }),
  Object.freeze({
    id: 'opacity',
    label: 'Opacity',
    categories: Object.freeze(['opacity'] as const),
  }),
]);

function toAttributeTracks(
  tracks: readonly { id: string; label?: string; locked?: boolean }[],
  clips: Record<string, import('@/stores/editorStore').Clip>,
): ClipAttributeTrack[] {
  const clipsByTrack = new Map<string, import('@/stores/editorStore').Clip[]>();
  for (const clip of Object.values(clips)) {
    let bucket = clipsByTrack.get(clip.trackId);
    if (!bucket) {
      bucket = [];
      clipsByTrack.set(clip.trackId, bucket);
    }
    bucket.push(clip);
  }
  return tracks.map((track) => ({
    id: track.id,
    label: track.label,
    locked: Boolean(track.locked),
    clips: clipsByTrack.get(track.id) ?? [],
  }));
}

export function ToolBarOverflowMenu({
  isCloudAiActive,
  onTogglePlay,
  onShowImportModal,
  onShowProjectsModal,
  onShowHistoryModal,
  onShowSettingsModal,
  onShowResetConfirm,
  onShowShortcuts,
  onShowTimelineSearch,
}: ToolBarOverflowMenuProps) {
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [gapCleanerFeedback, setGapCleanerFeedback] = useState<string>('');
  const [selectedTransitionPresetId, setSelectedTransitionPresetId] =
    useState<TransitionPresetId>('film-dissolve');
  const [transitionFeedback, setTransitionFeedback] = useState<string>('');
  const [mediaBinCleanupFeedback, setMediaBinCleanupFeedback] = useState<string>('');
  const [copiedAttrSnapshot, setCopiedAttrSnapshot] = useState<ClipAttributeSnapshot | null>(null);
  const [selectedAttrCategories, setSelectedAttrCategories] = useState<readonly ClipAttributeCategory[]>(
    () => [...ALL_CLIP_ATTRIBUTE_CATEGORIES],
  );
  const [pasteAttrFeedback, setPasteAttrFeedback] = useState<string>('');

  const {
    undo, redo, pastLength, futureLength, snapEnabled, toggleSnap,
    isPlaying, setPlayhead, splitClipAtPlayhead, splitAllAtPlayhead, selectClipsFromPlayhead, invertClipSelection,
    hasSoloedTrack, hasMutedTrack, hasModifiedTrackVolume, hasLockedTrack, hasHiddenTrack, hasRemovableEmptyTrack, hasDisabledUnlockedClip, disabledUnlockedClipsCount, enabledUnlockedClipsCount, hasModifiedClipSpeed, defaultSpeedUnlockedClipsCount, hasFilteredUnlockedClip, unfilteredUnlockedClipsCount, hasMutedUnlockedClip, mutedUnlockedClipsCount, unmutedUnlockedClipsCount, hasMutedOrZeroVolumeUnlockedClip, silentUnlockedClipsCount, withAudioUnlockedClipsCount, sameMediaUnlockedClipsCount, shortUnlockedClipsCount, unlabeledUnlockedClipsCount, textUnlockedClipsCount, longUnlockedClipsCount, untrimmedUnlockedClipsCount, imageUnlockedClipsCount, overlappingUnlockedClipsCount, defaultTransformUnlockedClipsCount, audioUnlockedClipsCount, videoUnlockedClipsCount, hasAudioFadeUnlockedClip, noAudioFadeUnlockedCount, modifiedVolumeUnlockedCount, defaultVolumeUnlockedCount, colorLabeledUnlockedCount, inRangeUnlockedCount, outsideRangeUnlockedCount, clipsAtPlayheadCount, clipsBeforePlayheadCount, beatMarkersCount, hiddenTrackClipsCount, visibleTrackClipsCount, mutedTrackClipsCount, unmutedTrackClipsCount, soloTrackClipsCount, nonSoloTrackClipsCount, offlineMediaClipsCount, onlineMediaClipsCount, unusedMediaCount, hasTransitionUnlockedClip, transitionFreeUnlockedClipsCount, hasModifiedTransformUnlockedClip, hasUnlockedTimelineGap, hasTextUnlockedClip, hasAudioUnlockedClip, hasVideoUnlockedClip, hasImageUnlockedClip, hasTrimmedUnlockedClip, hasModifiedOpacityUnlockedClip, hasModifiedRotationUnlockedClip, hasModifiedScaleUnlockedClip, hasModifiedPositionUnlockedClip, hasFlippedUnlockedClip, hasChapters, hasInOutRange, hasUnlockedClip,
    clearAllTrackSolos, unmuteAllTracks, resetAllTrackVolumes, unlockAllTracks, showAllTracks, removeEmptyTracks, enableAllDisabledClips, removeDisabledClips, removeMutedClips, removeTextClips, removeImageClips, removeAudioClips, removeVideoClips, removeOfflineMediaClips, removeClipsOnHiddenTracks, removeClipsOnMutedTracks, removeClipsOutsideRange, removeShortClips, removeLongClips, resetAllClipSpeeds, selectDisabledClips, selectEnabledClips, clearAllClipFilters, selectClipsWithFilters, selectClipsWithoutFilters, unmuteAllClips, selectMutedClips, selectUnmutedClips, selectClipsUsingSameMedia, selectClipsWithoutAudio, selectClipsWithAudio, selectShortClips, selectLongClips, selectUntrimmedClips, selectOverlappingClips, selectClipsWithDefaultTransform, selectClipsWithoutColorLabel, selectClipsWithTransitions, selectClipsWithoutTransitions, selectClipsWithModifiedSpeed, selectClipsAtDefaultSpeed, closeAllGapsAllTracks, selectTextClips, selectAudioClips, selectVideoClips, selectImageClips, selectClipsWithAudioFades, selectClipsWithoutAudioFades, selectTrimmedClips, selectClipsWithModifiedOpacity, selectClipsWithModifiedScale, selectClipsWithModifiedPosition, selectClipsWithModifiedRotation, selectFlippedClips, selectClipsWithColorLabels, selectClipsWithModifiedVolume, selectClipsAtDefaultVolume, selectClipsInRange, selectClipsOutsideRange, selectClipsWithKeyframes, selectClipsWithoutKeyframes, selectClipsAtPlayhead, selectClipsBeforePlayhead, clearBeatMarkers, selectClipsOnHiddenTracks, selectClipsOnVisibleTracks, selectClipsOnMutedTracks, selectClipsOnUnmutedTracks, selectClipsOnSoloTracks, selectClipsOnNonSoloTracks, selectClipsWithOfflineMedia, selectClipsWithOnlineMedia, removeUnusedMedia, resetAllClipTrims, resetAllClipOpacities, resetAllClipRotations, resetAllClipScales, resetAllClipPositions, resetAllClipFlips, clearChapters, clearInOutRange, clearAllAudioFades, resetAllClipVolumes, clearAllClipColorLabels, clearAllTransitions, resetAllClipTransforms, zoom, setZoom,
    selectedUnlockedClipsCount, selectedCompoundClipId, createCompoundClip, breakApartCompoundClip,
    syncMulticamClips, inPoint, outPoint, liftRange, extractRange,
    selectedUnlockedClipId, selectedVisualUnlockedClipId, markersInsideSelectedClipCount, addBeatMarkers, splitClipAtTimestamps, applyClipSpeedRamp,
    setClipChromaKey, setClipShapeMask, applySmartReframeToClip,
    gapCleanerTotalGaps, gapCleanerUnlockedGaps, gapCleanerGapDurationSec, gapCleanerFlashFrames, gapCleanerUnlockedFlashFrames, gapCleanerHeadline,
    transitionReadyCutCount, transitionSkippedShortCount, transitionLockedTrackCount,
    mediaBinTotalCount, mediaBinUsedCount, mediaBinUnusedCount, mediaBinUnusedDurationSec, mediaBinSummary,
    selectedCount,
  } = useEditorStore(
    useShallow((s) => ({
      undo: s.undo,
      redo: s.redo,
      pastLength: s.past.length,
      futureLength: s.future.length,
      snapEnabled: s.snapEnabled,
      toggleSnap: s.toggleSnap,
      isPlaying: s.isPlaying,
      setPlayhead: s.setPlayhead,
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      splitAllAtPlayhead: s.splitAllAtPlayhead,
      selectClipsFromPlayhead: s.selectClipsFromPlayhead,
      invertClipSelection: s.invertClipSelection,
      hasSoloedTrack: s.tracks.some((t) => Boolean(t.solo)),
      hasMutedTrack: s.tracks.some((t) => Boolean(t.muted)),
      hasModifiedTrackVolume: s.tracks.some((t) => (t.volume ?? 1) !== 1),
      hasLockedTrack: s.tracks.some((t) => Boolean(t.locked)),
      hasHiddenTrack: s.tracks.some((t) => t.visible === false),
      hasRemovableEmptyTrack: (() => {
        if (s.tracks.length <= 1) return false;
        const nonEmpty = new Set(Object.values(s.clips).map((c) => c.trackId));
        return s.tracks.some((t) => !t.locked && !nonEmpty.has(t.id));
      })(),
      hasDisabledUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some((c) => Boolean(c.disabled) && !lockedIds.has(c.trackId));
      })(),
      disabledUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (c.disabled === true && !lockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      enabledUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!c.disabled && !lockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      hasModifiedClipSpeed: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && Math.abs((c.speed ?? 1) - 1) > 0.005,
        );
      })(),
      defaultSpeedUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && Math.abs((c.speed ?? 1) - 1) <= 0.005) count += 1;
        }
        return count;
      })(),
      hasFilteredUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && Array.isArray(c.filters) && c.filters.length > 0,
        );
      })(),
      hasMutedUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && c.muted === true,
        );
      })(),
      mutedUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (c.muted === true && !lockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      unmutedUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!c.muted && !lockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      hasMutedOrZeroVolumeUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && (c.muted === true || c.volume === 0),
        );
      })(),
      silentUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && isClipWithoutAudio(c)) count += 1;
        }
        return count;
      })(),
      withAudioUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && !isClipWithoutAudio(c)) count += 1;
        }
        return count;
      })(),
      sameMediaUnlockedClipsCount: (() => {
        const activeId = s.selection[0];
        const activeClip = activeId && Object.hasOwn(s.clips, activeId) ? s.clips[activeId] : undefined;
        const targetMediaId = activeClip?.sourceFileId?.trim();
        if (!targetMediaId) return 0;
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && c.sourceFileId?.trim() === targetMediaId) count += 1;
        }
        return count;
      })(),
      shortUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && isShortClip(c)) count += 1;
        }
        return count;
      })(),
      unlabeledUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && (!c.colorLabel || c.colorLabel === 'default')) count += 1;
        }
        return count;
      })(),
      textUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && c.type === 'text') count += 1;
        }
        return count;
      })(),
      longUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && isLongClip(c)) count += 1;
        }
        return count;
      })(),
      untrimmedUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && isClipUntrimmed(c, s.mediaFiles)) count += 1;
        }
        return count;
      })(),
      imageUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && c.type === 'image') count += 1;
        }
        return count;
      })(),
      overlappingUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        const unlocked = Object.values(s.clips).filter((c) => !lockedIds.has(c.trackId));
        let count = 0;
        for (const c of unlocked) {
          if (isClipOverlappingAnother(c, unlocked)) count += 1;
        }
        return count;
      })(),
      defaultTransformUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (
            !lockedIds.has(c.trackId) &&
            !hasModifiedClipPosition(c) &&
            !hasModifiedClipScale(c) &&
            !hasModifiedClipRotation(c) &&
            !hasModifiedClipFlip(c) &&
            !hasModifiedClipOpacity(c)
          ) {
            count += 1;
          }
        }
        return count;
      })(),
      audioUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && c.type === 'audio') count += 1;
        }
        return count;
      })(),
      videoUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && c.type === 'video') count += 1;
        }
        return count;
      })(),
      unfilteredUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && (!c.filters || c.filters.length === 0)) count += 1;
        }
        return count;
      })(),
      transitionFreeUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && !hasActiveClipTransition(c)) count += 1;
        }
        return count;
      })(),
      hasAudioFadeUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && ((c.fadeIn ?? 0) > 0.005 || (c.fadeOut ?? 0) > 0.005),
        );
      })(),
      noAudioFadeUnlockedCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && (c.fadeIn ?? 0) <= 0.005 && (c.fadeOut ?? 0) <= 0.005) {
            count += 1;
          }
        }
        return count;
      })(),
      modifiedVolumeUnlockedCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && hasModifiedClipVolume(c)) count += 1;
        }
        return count;
      })(),
      defaultVolumeUnlockedCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && !hasModifiedClipVolume(c)) count += 1;
        }
        return count;
      })(),
      colorLabeledUnlockedCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && Boolean(c.colorLabel && c.colorLabel !== 'default')) count += 1;
        }
        return count;
      })(),
      inRangeUnlockedCount: (() => {
        if (s.inPoint === null && s.outPoint === null) return 0;
        const effectiveDuration = Object.values(s.clips).reduce(
          (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
          s.duration,
        );
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && isClipOverlappingRange(c, s.inPoint, s.outPoint, effectiveDuration)) {
            count += 1;
          }
        }
        return count;
      })(),
      outsideRangeUnlockedCount: (() => {
        if (s.inPoint === null && s.outPoint === null) return 0;
        const effectiveDuration = Object.values(s.clips).reduce(
          (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
          s.duration,
        );
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && !isClipOverlappingRange(c, s.inPoint, s.outPoint, effectiveDuration)) {
            count += 1;
          }
        }
        return count;
      })(),
      clipsAtPlayheadCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && isClipAtPlayhead(c, s.playhead)) {
            count += 1;
          }
        }
        return count;
      })(),
      clipsBeforePlayheadCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (!lockedIds.has(c.trackId) && c.startOnTimeline + Math.max(0, c.duration) < s.playhead) {
            count += 1;
          }
        }
        return count;
      })(),
      beatMarkersCount: s.beatMarkers.length,
      hiddenTrackClipsCount: (() => {
        const hiddenUnlockedIds = new Set(
          s.tracks.filter((t) => t.visible === false && !t.locked).map((t) => t.id),
        );
        if (hiddenUnlockedIds.size === 0) return 0;
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (hiddenUnlockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      visibleTrackClipsCount: (() => {
        const visibleUnlockedIds = new Set(
          s.tracks.filter((t) => !t.locked && t.visible !== false).map((t) => t.id),
        );
        if (visibleUnlockedIds.size === 0) return 0;
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (visibleUnlockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      mutedTrackClipsCount: (() => {
        const mutedUnlockedIds = new Set(
          s.tracks.filter((t) => t.muted === true && !t.locked).map((t) => t.id),
        );
        if (mutedUnlockedIds.size === 0) return 0;
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (mutedUnlockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      unmutedTrackClipsCount: (() => {
        const unmutedUnlockedIds = new Set(
          s.tracks.filter((t) => !t.locked && !t.muted).map((t) => t.id),
        );
        if (unmutedUnlockedIds.size === 0) return 0;
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (unmutedUnlockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      soloTrackClipsCount: (() => {
        const soloUnlockedIds = new Set(
          s.tracks.filter((t) => t.solo === true && !t.locked).map((t) => t.id),
        );
        if (soloUnlockedIds.size === 0) return 0;
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (soloUnlockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      nonSoloTrackClipsCount: (() => {
        const nonSoloUnlockedIds = new Set(
          s.tracks.filter((t) => !t.locked && !t.solo).map((t) => t.id),
        );
        if (nonSoloUnlockedIds.size === 0) return 0;
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (nonSoloUnlockedIds.has(c.trackId)) count += 1;
        }
        return count;
      })(),
      offlineMediaClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        const mediaById = new Map(s.mediaFiles.map((m) => [m.id, m]));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (lockedIds.has(c.trackId)) continue;
          if (!c.sourceFileId || c.type === 'text') continue;
          if (isMediaFileOffline(mediaById.get(c.sourceFileId))) count += 1;
        }
        return count;
      })(),
      onlineMediaClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        const mediaById = new Map(s.mediaFiles.map((m) => [m.id, m]));
        let count = 0;
        for (const c of Object.values(s.clips)) {
          if (lockedIds.has(c.trackId)) continue;
          if (!c.sourceFileId || c.type === 'text') continue;
          if (!isMediaFileOffline(mediaById.get(c.sourceFileId))) count += 1;
        }
        return count;
      })(),
      unusedMediaCount: getUnusedMediaIds(s.mediaFiles, s.clips).length,
      hasTransitionUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasActiveClipTransition(c),
        );
      })(),
      hasModifiedTransformUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasModifiedClipTransform(c),
        );
      })(),
      hasUnlockedTimelineGap: hasAnyUnlockedTimelineGap(s.tracks, s.clips),
      hasTextUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some((c) => !lockedIds.has(c.trackId) && c.type === 'text');
      })(),
      hasAudioUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some((c) => !lockedIds.has(c.trackId) && c.type === 'audio');
      })(),
      hasVideoUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some((c) => !lockedIds.has(c.trackId) && c.type === 'video');
      })(),
      hasImageUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some((c) => !lockedIds.has(c.trackId) && c.type === 'image');
      })(),
      hasTrimmedUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && isClipTrimmed(c, s.mediaFiles),
        );
      })(),
      hasModifiedOpacityUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasModifiedClipOpacity(c),
        );
      })(),
      hasModifiedRotationUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasModifiedClipRotation(c),
        );
      })(),
      hasModifiedScaleUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasModifiedClipScale(c),
        );
      })(),
      hasModifiedPositionUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasModifiedClipPosition(c),
        );
      })(),
      hasFlippedUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some(
          (c) => !lockedIds.has(c.trackId) && hasModifiedClipFlip(c),
        );
      })(),
      hasChapters: s.chapters.length > 0,
      hasInOutRange: s.inPoint !== null || s.outPoint !== null,
      hasUnlockedClip: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        return Object.values(s.clips).some((c) => !lockedIds.has(c.trackId));
      })(),
      clearAllTrackSolos: s.clearAllTrackSolos,
      unmuteAllTracks: s.unmuteAllTracks,
      resetAllTrackVolumes: s.resetAllTrackVolumes,
      unlockAllTracks: s.unlockAllTracks,
      showAllTracks: s.showAllTracks,
      removeEmptyTracks: s.removeEmptyTracks,
      enableAllDisabledClips: s.enableAllDisabledClips,
      removeDisabledClips: s.removeDisabledClips,
      removeMutedClips: s.removeMutedClips,
      removeTextClips: s.removeTextClips,
      removeImageClips: s.removeImageClips,
      removeAudioClips: s.removeAudioClips,
      removeVideoClips: s.removeVideoClips,
      removeOfflineMediaClips: s.removeOfflineMediaClips,
      resetAllClipSpeeds: s.resetAllClipSpeeds,
      selectDisabledClips: s.selectDisabledClips,
      selectEnabledClips: s.selectEnabledClips,
      clearAllClipFilters: s.clearAllClipFilters,
      selectClipsWithFilters: s.selectClipsWithFilters,
      selectClipsWithoutFilters: s.selectClipsWithoutFilters,
      unmuteAllClips: s.unmuteAllClips,
      selectMutedClips: s.selectMutedClips,
      selectUnmutedClips: s.selectUnmutedClips,
      selectClipsUsingSameMedia: s.selectClipsUsingSameMedia,
      selectClipsWithoutAudio: s.selectClipsWithoutAudio,
      selectClipsWithAudio: s.selectClipsWithAudio,
      selectShortClips: s.selectShortClips,
      removeShortClips: s.removeShortClips,
      selectLongClips: s.selectLongClips,
      removeLongClips: s.removeLongClips,
      selectUntrimmedClips: s.selectUntrimmedClips,
      selectOverlappingClips: s.selectOverlappingClips,
      selectClipsWithDefaultTransform: s.selectClipsWithDefaultTransform,
      selectClipsWithoutColorLabel: s.selectClipsWithoutColorLabel,
      selectClipsWithTransitions: s.selectClipsWithTransitions,
      selectClipsWithoutTransitions: s.selectClipsWithoutTransitions,
      selectClipsWithModifiedSpeed: s.selectClipsWithModifiedSpeed,
      selectClipsAtDefaultSpeed: s.selectClipsAtDefaultSpeed,
      closeAllGapsAllTracks: s.closeAllGapsAllTracks,
      selectTextClips: s.selectTextClips,
      selectAudioClips: s.selectAudioClips,
      selectVideoClips: s.selectVideoClips,
      selectImageClips: s.selectImageClips,
      selectClipsWithAudioFades: s.selectClipsWithAudioFades,
      selectClipsWithoutAudioFades: s.selectClipsWithoutAudioFades,
      selectTrimmedClips: s.selectTrimmedClips,
      selectClipsWithModifiedOpacity: s.selectClipsWithModifiedOpacity,
      selectClipsWithModifiedScale: s.selectClipsWithModifiedScale,
      selectClipsWithModifiedPosition: s.selectClipsWithModifiedPosition,
      selectClipsWithModifiedRotation: s.selectClipsWithModifiedRotation,
      selectFlippedClips: s.selectFlippedClips,
      selectClipsWithColorLabels: s.selectClipsWithColorLabels,
      selectClipsWithModifiedVolume: s.selectClipsWithModifiedVolume,
      selectClipsAtDefaultVolume: s.selectClipsAtDefaultVolume,
      selectClipsInRange: s.selectClipsInRange,
      selectClipsOutsideRange: s.selectClipsOutsideRange,
      removeClipsOutsideRange: s.removeClipsOutsideRange,
      selectClipsWithKeyframes: s.selectClipsWithKeyframes,
      selectClipsWithoutKeyframes: s.selectClipsWithoutKeyframes,
      selectClipsAtPlayhead: s.selectClipsAtPlayhead,
      selectClipsBeforePlayhead: s.selectClipsBeforePlayhead,
      clearBeatMarkers: s.clearBeatMarkers,
      selectClipsOnHiddenTracks: s.selectClipsOnHiddenTracks,
      selectClipsOnVisibleTracks: s.selectClipsOnVisibleTracks,
      removeClipsOnHiddenTracks: s.removeClipsOnHiddenTracks,
      selectClipsOnMutedTracks: s.selectClipsOnMutedTracks,
      selectClipsOnUnmutedTracks: s.selectClipsOnUnmutedTracks,
      removeClipsOnMutedTracks: s.removeClipsOnMutedTracks,
      selectClipsOnSoloTracks: s.selectClipsOnSoloTracks,
      selectClipsOnNonSoloTracks: s.selectClipsOnNonSoloTracks,
      selectClipsWithOfflineMedia: s.selectClipsWithOfflineMedia,
      selectClipsWithOnlineMedia: s.selectClipsWithOnlineMedia,
      removeUnusedMedia: s.removeUnusedMedia,
      resetAllClipTrims: s.resetAllClipTrims,
      resetAllClipOpacities: s.resetAllClipOpacities,
      resetAllClipRotations: s.resetAllClipRotations,
      resetAllClipScales: s.resetAllClipScales,
      resetAllClipPositions: s.resetAllClipPositions,
      resetAllClipFlips: s.resetAllClipFlips,
      clearChapters: s.clearChapters,
      clearInOutRange: s.clearInOutRange,
      clearAllAudioFades: s.clearAllAudioFades,
      resetAllClipVolumes: s.resetAllClipVolumes,
      clearAllClipColorLabels: s.clearAllClipColorLabels,
      clearAllTransitions: s.clearAllTransitions,
      resetAllClipTransforms: s.resetAllClipTransforms,
      zoom: s.zoom,
      setZoom: s.setZoom,
      selectedUnlockedClipsCount: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let count = 0;
        const seen = new Set<string>();
        for (const id of s.selection) {
          if (seen.has(id) || !Object.hasOwn(s.clips, id)) continue;
          seen.add(id);
          if (!lockedIds.has(s.clips[id].trackId)) count += 1;
        }
        return count;
      })(),
      selectedCompoundClipId: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        for (const id of s.selection) {
          if (!Object.hasOwn(s.clips, id)) continue;
          const clip = s.clips[id];
          if (clip.isCompound && !lockedIds.has(clip.trackId)) {
            return clip.id;
          }
        }
        return null;
      })(),
      createCompoundClip: s.createCompoundClip,
      breakApartCompoundClip: s.breakApartCompoundClip,
      syncMulticamClips: s.syncMulticamClips,
      inPoint: s.inPoint,
      outPoint: s.outPoint,
      liftRange: s.liftRange,
      extractRange: s.extractRange,
      selectedUnlockedClipId: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        for (const id of s.selection) {
          if (!Object.hasOwn(s.clips, id)) continue;
          const clip = s.clips[id];
          if (!lockedIds.has(clip.trackId)) return clip.id;
        }
        return null;
      })(),
      selectedVisualUnlockedClipId: (() => {
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        for (const id of s.selection) {
          if (!Object.hasOwn(s.clips, id)) continue;
          const clip = s.clips[id];
          if (!lockedIds.has(clip.trackId) && (clip.type === 'video' || clip.type === 'image')) {
            return clip.id;
          }
        }
        return null;
      })(),
      markersInsideSelectedClipCount: (() => {
        if (s.beatMarkers.length === 0) return 0;
        const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
        let selectedClip: (typeof s.clips)[string] | undefined;
        for (const id of s.selection) {
          if (!Object.hasOwn(s.clips, id)) continue;
          const clip = s.clips[id];
          if (!lockedIds.has(clip.trackId)) {
            selectedClip = clip;
            break;
          }
        }
        if (!selectedClip) return 0;
        const start = selectedClip.startOnTimeline;
        const end = start + Math.max(0, selectedClip.duration);
        let count = 0;
        for (const marker of s.beatMarkers) {
          if (marker.time > start + 0.05 && marker.time < end - 0.05) {
            count += 1;
          }
        }
        return count;
      })(),
      addBeatMarkers: s.addBeatMarkers,
      splitClipAtTimestamps: s.splitClipAtTimestamps,
      applyClipSpeedRamp: s.applyClipSpeedRamp,
      setClipChromaKey: s.setClipChromaKey,
      setClipShapeMask: s.setClipShapeMask,
      applySmartReframeToClip: s.applySmartReframeToClip,
      ...(() => {
        const cleanerTracks = toGapCleanerTracks(s.tracks, s.clips);
        const allGaps = detectTimelineGaps(cleanerTracks, { includeLeadingGap: true });
        const allFlash = detectFlashFrames(cleanerTracks);
        const report = summarizeGapReport(allGaps, allFlash);
        const unlockedGaps = allGaps.filter((g) => !g.locked).length;
        const unlockedFlash = allFlash.filter((f) => !f.locked).length;
        const transitionPlan = computeAdjacentTransitionPlan(cleanerTracks, 'film-dissolve');
        const mediaStats = computeMediaBinStats(
          s.mediaFiles,
          toOrganizerTracks(s.tracks, s.clips),
        );
        return {
          gapCleanerTotalGaps: report.totalGaps,
          gapCleanerUnlockedGaps: unlockedGaps,
          gapCleanerGapDurationSec: report.totalGapDurationSec,
          gapCleanerFlashFrames: report.flashFrameCount,
          gapCleanerUnlockedFlashFrames: unlockedFlash,
          gapCleanerHeadline: report.headline,
          transitionReadyCutCount: transitionPlan.appliedCount,
          transitionSkippedShortCount: transitionPlan.skippedShortCount,
          transitionLockedTrackCount: transitionPlan.skippedLockedTrackIds.length,
          mediaBinTotalCount: mediaStats.totalCount,
          mediaBinUsedCount: mediaStats.usedCount,
          mediaBinUnusedCount: mediaStats.unusedCount,
          mediaBinUnusedDurationSec: mediaStats.unusedDurationSec,
          mediaBinSummary: mediaStats.summary,
          selectedCount: s.selection.length,
        };
      })(),
    })),
  );

  const keyframes = useKeyframeStore((s) => s.keyframes);
  const clearKeyframesForClips = useKeyframeStore((s) => s.clearKeyframesForClips);
  const keyframedUnlockedCount = useEditorStore((s) => {
    if (keyframes.length === 0) return 0;
    const kfClipIds = new Set(keyframes.map((k) => k.clipId));
    const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    let count = 0;
    for (const c of Object.values(s.clips)) {
      if (!lockedIds.has(c.trackId) && kfClipIds.has(c.id)) count += 1;
    }
    return count;
  });
  const unkeyframedUnlockedCount = useEditorStore((s) => {
    const kfClipIds = new Set(keyframes.map((k) => k.clipId));
    const lockedIds = new Set(s.tracks.filter((t) => t.locked).map((t) => t.id));
    let count = 0;
    for (const c of Object.values(s.clips)) {
      if (!lockedIds.has(c.trackId) && !kfClipIds.has(c.id)) count += 1;
    }
    return count;
  });

  const handleSyncMulticamAngles = () => {
    const state = useEditorStore.getState();
    const lockedIds = new Set(state.tracks.filter((t) => t.locked).map((t) => t.id));
    const mediaById = new Map(state.mediaFiles.map((m) => [m.id, m]));
    const selectedClips = state.selection
      .filter((id) => Object.hasOwn(state.clips, id))
      .map((id) => state.clips[id])
      .filter((c) => !lockedIds.has(c.trackId));
    if (selectedClips.length < 2) return;

    const tracks = selectedClips.map((c) => {
      const media = c.sourceFileId ? mediaById.get(c.sourceFileId) : undefined;
      const wf = Array.isArray(media?.waveform) && media.waveform.length > 0
        ? Float32Array.from(media.waveform)
        : new Float32Array(0);
      return {
        clipId: c.id,
        startTime: c.startOnTimeline,
        envelope: wf,
      };
    });

    const alignment = computeMulticamAlignment(tracks, 0.05, 15);
    const offsetEntries: Array<[string, number]> = alignment.map((r) => [r.clipId, r.deltaSeconds]);
    const offsetsByClipId = Object.fromEntries(offsetEntries);
    const moved = syncMulticamClips(
      selectedClips.map((c) => c.id),
      offsetsByClipId,
    );
    const message =
      moved > 0
        ? `Synced ${selectedClips.length} multi-cam angles`
        : `Multi-cam angles (${selectedClips.length}) are already aligned`;
    useEditorStore.setState({ liveAnnouncement: message });
    toast.success(message);
  };

  const hasValidThreePointRange =
    inPoint !== null && outPoint !== null && outPoint > inPoint;

  const handleAddBeatMarkers = () => {
    if (!selectedUnlockedClipId) return;
    const state = useEditorStore.getState();
    if (!Object.hasOwn(state.clips, selectedUnlockedClipId)) return;
    const clip = state.clips[selectedUnlockedClipId];
    const media = clip.sourceFileId
      ? state.mediaFiles.find((m) => m.id === clip.sourceFileId)
      : undefined;

    let detectedBeats: Array<{ timeSeconds: number; label?: string; strength?: number }> = [];
    if (Array.isArray(media?.waveform) && media.waveform.length > 0 && clip.duration > 0) {
      const sampleRate = Math.max(10, Math.round(media.waveform.length / clip.duration));
      const result = detectAudioBeatMarkers(Float32Array.from(media.waveform), sampleRate);
      detectedBeats = result.beats.map((b, idx) => ({
        timeSeconds: clip.startOnTimeline + b.timeSeconds,
        strength: b.strength,
        label: `Beat ${idx + 1}`,
      }));
    }

    if (detectedBeats.length === 0) {
      // Fallback 120 BPM rhythmic beat grid inside the selected clip
      const step = 0.5;
      let idx = 1;
      for (
        let t = clip.startOnTimeline + step;
        t < clip.startOnTimeline + clip.duration - 0.05;
        t += step
      ) {
        detectedBeats.push({ timeSeconds: t, strength: 1, label: `Beat ${idx}` });
        idx += 1;
      }
    }

    const added = addBeatMarkers(detectedBeats, '#f59e0b');
    if (added > 0) {
      toast.success(`Added ${added} beat ${added === 1 ? 'marker' : 'markers'}`);
    } else {
      const message = 'Beat markers already exist in this clip range';
      useEditorStore.setState({ liveAnnouncement: message });
      toast.info(message);
    }
  };

  const handleSplitClipAtMarkers = () => {
    if (!selectedUnlockedClipId) return;
    const state = useEditorStore.getState();
    const markerTimes = state.beatMarkers.map((m) => m.time);
    const cuts = splitClipAtTimestamps(selectedUnlockedClipId, markerTimes);
    if (cuts > 0) {
      toast.success(`Split clip across ${cuts} ${cuts === 1 ? 'marker' : 'markers'}`);
    }
  };

  const handleApplyHeroSlowMoRamp = () => {
    if (!selectedUnlockedClipId) return;
    const preset = getSpeedRampPreset('hero-slow-mo');
    if (!preset) return;
    const state = useEditorStore.getState();
    if (!Object.hasOwn(state.clips, selectedUnlockedClipId)) return;
    const clip = state.clips[selectedUnlockedClipId];
    const span = preset.points[preset.points.length - 1]?.timeSeconds || 4;
    const scale = clip.duration > 0 ? clip.duration / span : 1;
    const scaledPoints = preset.points.map((pt) => ({
      timeSeconds: Number((pt.timeSeconds * scale).toFixed(3)),
      speed: pt.speed,
      easing: pt.easing,
    }));
    const applied = applyClipSpeedRamp(selectedUnlockedClipId, scaledPoints, preset.id);
    if (applied) {
      toast.success(`Applied ${preset.label} speed ramp`);
    }
  };

  const handleApplyStudioGreenKey = () => {
    if (!selectedUnlockedClipId) return;
    const preset = getChromaKeyPreset('studio-green');
    if (!preset) return;
    const applied = setClipChromaKey(selectedUnlockedClipId, { ...preset.config });
    if (applied) {
      const message = `Applied ${preset.label} chroma key`;
      useEditorStore.setState({ liveAnnouncement: message });
      toast.success(message);
    }
  };

  const handleApplyCirclePipMask = () => {
    if (!selectedUnlockedClipId) return;
    const preset = getShapeMaskPreset('circle-pip');
    if (!preset) return;
    const applied = setClipShapeMask(selectedUnlockedClipId, { ...preset.config });
    if (applied) {
      const message = `Applied ${preset.label} mask`;
      useEditorStore.setState({ liveAnnouncement: message });
      toast.success(message);
    }
  };

  const handleApplySmartReframeVertical = () => {
    if (!selectedVisualUnlockedClipId) return;
    const count = applySmartReframeToClip(selectedVisualUnlockedClipId, '9:16');
    if (count > 0) {
      const message = `Applied Smart Reframe 9:16 (Vertical) (${count} ${count === 1 ? 'keyframe' : 'keyframes'})`;
      useEditorStore.setState({ liveAnnouncement: message });
      toast.success(message);
    }
  };

  const handleSaveProjectSnapshot = () => {
    const state = useEditorStore.getState();
    const effectiveDuration = Object.values(state.clips).reduce(
      (max, c) => Math.max(max, c.startOnTimeline + Math.max(0, c.duration)),
      state.duration,
    );
    const existing = loadProjectSnapshots();
    const snapshotNumber = existing.length + 1;
    const baseLabel = (state.projectName || 'Project').trim() || 'Project';
    const snapshot = createProjectSnapshot({
      id: `snapshot-${Date.now()}-${snapshotNumber}`,
      label: `${baseLabel} #${snapshotNumber}`,
      tracks: state.tracks,
      clips: state.clips,
      totalDuration: effectiveDuration,
    });
    saveProjectSnapshots([...existing, snapshot]);

    const message =
      existing.length > 0
        ? `Saved snapshot "${snapshot.label}": ${diffProjectSnapshots(existing[existing.length - 1], snapshot).summary}`
        : `Saved snapshot "${snapshot.label}" (${snapshot.clipCount} ${snapshot.clipCount === 1 ? 'clip' : 'clips'})`;
    useEditorStore.setState({ liveAnnouncement: message });
    toast.success(message);
  };

  const handleRunGapCleaner = (removeFlashFrames: boolean) => {
    const state = useEditorStore.getState();
    const cleanerTracks = toGapCleanerTracks(state.tracks, state.clips);
    const plan = computeRippleCloseAllGapsPlan(cleanerTracks, {
      respectLockedTracks: true,
      removeFlashFrames,
      includeLeadingGap: true,
    });

    if (plan.closedGapCount === 0 && plan.removedFlashFrameCount === 0) {
      const noOpMessage =
        plan.skippedLockedTrackIds.length > 0
          ? 'No unlocked timeline gaps or flash frames to clean (locked tracks preserved)'
          : 'Timeline is already clean — no gaps to close';
      setGapCleanerFeedback(noOpMessage);
      useEditorStore.setState({ liveAnnouncement: noOpMessage });
      toast.info(noOpMessage);
      return;
    }

    const removedIdSet = new Set(plan.removedClipIds);
    const nextStartByClipId = new Map<string, number>();
    for (const track of plan.updatedTracks) {
      for (const clip of track.clips) {
        nextStartByClipId.set(clip.id, clip.startTime);
      }
    }

    const historyLabel = removeFlashFrames
      ? `Clean ${plan.removedFlashFrameCount} flash ${plan.removedFlashFrameCount === 1 ? 'frame' : 'frames'} & close ${plan.closedGapCount} ${plan.closedGapCount === 1 ? 'gap' : 'gaps'}`
      : `Close ${plan.closedGapCount} timeline ${plan.closedGapCount === 1 ? 'gap' : 'gaps'}`;

    state.pushHistory(historyLabel);

    const nextClipEntries: Array<[string, (typeof state.clips)[string]]> = [];
    let maxEnd = 0;
    for (const [clipId, clip] of Object.entries(state.clips)) {
      if (removedIdSet.has(clipId)) continue;
      const nextStart = nextStartByClipId.get(clipId);
      const updatedClip =
        nextStart !== undefined && Math.abs(clip.startOnTimeline - nextStart) > 0.0005
          ? { ...clip, startOnTimeline: nextStart }
          : clip;
      nextClipEntries.push([clipId, updatedClip]);
      maxEnd = Math.max(maxEnd, updatedClip.startOnTimeline + Math.max(0, updatedClip.duration));
    }

    const nextClips = Object.fromEntries(nextClipEntries);
    const nextSelection = state.selection.filter((id) => !removedIdSet.has(id));
    const lockedNote =
      plan.skippedLockedTrackIds.length > 0
        ? ` (${plan.skippedLockedTrackIds.length} locked ${plan.skippedLockedTrackIds.length === 1 ? 'track' : 'tracks'} preserved)`
        : '';
    const summaryParts: string[] = [];
    if (plan.removedFlashFrameCount > 0) {
      summaryParts.push(
        `Removed ${plan.removedFlashFrameCount} flash ${plan.removedFlashFrameCount === 1 ? 'frame' : 'frames'}`,
      );
    }
    if (plan.closedGapCount > 0) {
      summaryParts.push(
        `closed ${plan.closedGapCount} ${plan.closedGapCount === 1 ? 'gap' : 'gaps'} (${plan.totalTimeRemovedSec}s)`,
      );
    }
    const message = `${summaryParts.join(' and ')}${lockedNote}`;

    useEditorStore.setState({
      clips: nextClips,
      selection: nextSelection,
      duration: Math.max(10, Number(maxEnd.toFixed(3))),
      liveAnnouncement: message,
    });
    setGapCleanerFeedback(message);
    toast.success(message);
  };

  const activeTransitionPreset =
    getTransitionPreset(selectedTransitionPresetId) ?? TRANSITION_CURVE_PRESETS[0];

  const handleApplyTransitionPreset = () => {
    const state = useEditorStore.getState();
    const planTracks = toGapCleanerTracks(state.tracks, state.clips);
    const plan = computeAdjacentTransitionPlan(planTracks, selectedTransitionPresetId);

    if (plan.appliedCount === 0) {
      const noOpMessage =
        plan.skippedLockedTrackIds.length > 0
          ? 'No unlocked adjacent cuts ready for transitions (locked tracks preserved)'
          : 'No eligible adjacent cuts found on unlocked tracks';
      setTransitionFeedback(noOpMessage);
      useEditorStore.setState({ liveAnnouncement: noOpMessage });
      toast.info(noOpMessage);
      return;
    }

    const preset = getTransitionPreset(plan.presetId) ?? TRANSITION_CURVE_PRESETS[0];
    const cutWord = plan.appliedCount === 1 ? 'cut' : 'cuts';
    state.pushHistory(`Apply ${preset.label} to ${plan.appliedCount} adjacent ${cutWord}`);

    interface ClipTransitionPatch {
      transitionIn?: string;
      transitionOut?: string;
      transitionDuration?: number;
      fadeIn?: number;
      fadeOut?: number;
    }

    const patchByClipId = new Map<string, ClipTransitionPatch>();
    for (const tr of plan.transitions) {
      const outPatch = patchByClipId.get(tr.outgoingClipId) ?? {};
      outPatch.transitionOut = tr.transitionType;
      outPatch.transitionDuration =
        outPatch.transitionDuration !== undefined
          ? Math.min(outPatch.transitionDuration, tr.durationSec)
          : tr.durationSec;
      outPatch.fadeOut = tr.durationSec;
      patchByClipId.set(tr.outgoingClipId, outPatch);

      const inPatch = patchByClipId.get(tr.incomingClipId) ?? {};
      inPatch.transitionIn = tr.transitionType;
      inPatch.transitionDuration =
        inPatch.transitionDuration !== undefined
          ? Math.min(inPatch.transitionDuration, tr.durationSec)
          : tr.durationSec;
      inPatch.fadeIn = tr.durationSec;
      patchByClipId.set(tr.incomingClipId, inPatch);
    }

    const nextClipEntries: Array<[string, (typeof state.clips)[string]]> = [];
    for (const [clipId, clip] of Object.entries(state.clips)) {
      const patch = patchByClipId.get(clipId);
      if (!patch) {
        nextClipEntries.push([clipId, clip]);
        continue;
      }
      nextClipEntries.push([
        clipId,
        {
          ...clip,
          ...(patch.transitionIn !== undefined ? { transitionIn: patch.transitionIn } : {}),
          ...(patch.transitionOut !== undefined ? { transitionOut: patch.transitionOut } : {}),
          ...(patch.transitionDuration !== undefined
            ? { transitionDuration: patch.transitionDuration }
            : {}),
          ...(patch.fadeIn !== undefined ? { fadeIn: patch.fadeIn } : {}),
          ...(patch.fadeOut !== undefined ? { fadeOut: patch.fadeOut } : {}),
        },
      ]);
    }

    const nextClips = Object.fromEntries(nextClipEntries);
    const lockedNote =
      plan.skippedLockedTrackIds.length > 0
        ? ` (${plan.skippedLockedTrackIds.length} locked ${plan.skippedLockedTrackIds.length === 1 ? 'track' : 'tracks'} preserved)`
        : '';
    const message = `Applied ${preset.label} (${preset.curve}, ${preset.durationSec}s) to ${plan.appliedCount} adjacent ${cutWord}${lockedNote}`;

    useEditorStore.setState({
      clips: nextClips,
      liveAnnouncement: message,
    });
    setTransitionFeedback(message);
    toast.success(message);
  };

  const handleCleanUnusedMediaBin = () => {
    const removed = removeUnusedMedia();
    if (removed === 0) {
      const noOpMessage = 'No unused media assets to remove';
      setMediaBinCleanupFeedback(noOpMessage);
      useEditorStore.setState({ liveAnnouncement: noOpMessage });
      toast.info(noOpMessage);
      return;
    }
    const assetWord = removed === 1 ? 'asset' : 'assets';
    const message = `Removed ${removed} unused media ${assetWord}`;
    setMediaBinCleanupFeedback(message);
    useEditorStore.setState({ liveAnnouncement: message });
    toast.success(message);
  };

  const handleCopyClipAttributes = () => {
    const state = useEditorStore.getState();
    let sourceClip: (typeof state.clips)[string] | undefined;
    for (const id of state.selection) {
      if (Object.hasOwn(state.clips, id)) {
        sourceClip = state.clips[id];
        break;
      }
    }
    if (!sourceClip) {
      const noSelectionMessage = 'Select a clip to copy attributes';
      setPasteAttrFeedback(noSelectionMessage);
      useEditorStore.setState({ liveAnnouncement: noSelectionMessage });
      toast.info(noSelectionMessage);
      return;
    }
    const snapshot = extractClipAttributes(sourceClip);
    setCopiedAttrSnapshot(snapshot);
    const summary = formatAttributeSnapshotSummary(snapshot, selectedAttrCategories);
    setPasteAttrFeedback(summary);
    useEditorStore.setState({ liveAnnouncement: summary });
    toast.success(summary);
  };

  const handleToggleAttrChip = (chip: PasteAttributeChipDef) => {
    setSelectedAttrCategories((prev) => {
      const nextSet = new Set<ClipAttributeCategory>(prev);
      const allActive = chip.categories.every((cat) => nextSet.has(cat));
      for (const cat of chip.categories) {
        if (allActive) {
          nextSet.delete(cat);
        } else {
          nextSet.add(cat);
        }
      }
      return ALL_CLIP_ATTRIBUTE_CATEGORIES.filter((cat) => nextSet.has(cat));
    });
    setPasteAttrFeedback('');
  };

  const handlePasteClipAttributes = () => {
    if (!copiedAttrSnapshot) return;
    const state = useEditorStore.getState();
    const attrTracks = toAttributeTracks(state.tracks, state.clips);
    const result = applyClipAttributesToClips(
      attrTracks,
      state.selection,
      copiedAttrSnapshot,
      selectedAttrCategories,
    );

    if (result.updatedCount === 0) {
      setPasteAttrFeedback(result.summary);
      useEditorStore.setState({ liveAnnouncement: result.summary });
      toast.info(result.summary);
      return;
    }

    state.pushHistory(result.summary);
    const updatedClipById = new Map<string, (typeof state.clips)[string]>();
    for (const track of result.tracks) {
      for (const clip of track.clips) {
        updatedClipById.set(clip.id, clip);
      }
    }
    const nextClipEntries: Array<[string, (typeof state.clips)[string]]> = Object.entries(
      state.clips,
    ).map(([clipId, existingClip]) => [clipId, updatedClipById.get(clipId) ?? existingClip]);
    const nextClips = Object.fromEntries(nextClipEntries);

    useEditorStore.setState({
      clips: nextClips,
      liveAnnouncement: result.summary,
    });
    setPasteAttrFeedback(result.summary);
    toast.success(result.summary);
  };

  const handleDownloadInterchange = (format: 'fcpxml' | 'edl' | 'otio') => {
    const state = useEditorStore.getState();
    const safeBase =
      (state.projectName || 'clipsafe-project')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'clipsafe-project';

    let content: string;
    let ext: string;
    let mimeType: string;
    let label: string;

    if (format === 'fcpxml') {
      content = exportToFcpxml(state, { fps: state.fps });
      ext = 'fcpxml';
      mimeType = 'application/xml;charset=utf-8';
      label = 'FCPXML (.fcpxml)';
    } else if (format === 'edl') {
      content = exportToCmx3600Edl(state, { fps: state.fps, title: state.projectName });
      ext = 'edl';
      mimeType = 'text/plain;charset=utf-8';
      label = 'EDL (.edl)';
    } else {
      content = exportToOtio(state, { fps: state.fps });
      ext = 'otio';
      mimeType = 'application/json;charset=utf-8';
      label = 'OTIO (.otio)';
    }

    if (typeof window !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([content], { type: mimeType });
      const rawUrl = URL.createObjectURL(blob);
      const safeUrl = toSafeBlobUrl(rawUrl);
      if (safeUrl) {
        const anchor = document.createElement('a');
        anchor.href = safeUrl;
        anchor.download = `${safeBase}.${ext}`;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      setTimeout(() => URL.revokeObjectURL(rawUrl), 1000);
    }

    const message = `Exported ${label} timeline`;
    useEditorStore.setState({ liveAnnouncement: message });
    toast.success(message);
  };

  const handleCopyPlayheadTimecode = () => {
    const state = useEditorStore.getState();
    const projectFps = Number.isFinite(state.fps) && state.fps > 0 ? state.fps : 30;
    const formatted = formatTimecode(state.playhead, projectFps);
    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clipboard && typeof clipboard.writeText === 'function') {
      void clipboard
        .writeText(formatted)
        .then(() => {
          toast.success(`Copied playhead timecode ${formatted}`);
          useEditorStore.setState({ liveAnnouncement: `Copied playhead timecode ${formatted}` });
        })
        .catch(() => {
          toast.info(`Playhead timecode: ${formatted}`);
          useEditorStore.setState({ liveAnnouncement: `Playhead timecode ${formatted} (clipboard unavailable)` });
        });
    } else {
      toast.info(`Playhead timecode: ${formatted}`);
      useEditorStore.setState({ liveAnnouncement: `Playhead timecode ${formatted} (clipboard unavailable)` });
    }
  };

  const {
    showMediaBin,
    showProperties,
    showCaptions,
    toggleShowMediaBin,
    toggleShowProperties,
    toggleShowCaptions,
    setActiveMobileTab,
  } = useLayoutStore(
    useShallow((s) => ({
      showMediaBin: s.showMediaBin,
      showProperties: s.showProperties,
      showCaptions: s.showCaptions,
      toggleShowMediaBin: s.toggleShowMediaBin,
      toggleShowProperties: s.toggleShowProperties,
      toggleShowCaptions: s.toggleShowCaptions,
      setActiveMobileTab: s.setActiveMobileTab,
    })),
  );

  return (
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuLabel className="flex items-center justify-between text-xs">
        <span>Editor Tools</span>
        <span className="text-3xs font-normal text-muted-foreground">
          {isCloudAiActive ? 'Cloud AI Active' : 'Local Only'}
        </span>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />

      <DropdownMenuItem
        onSelect={onShowImportModal}
        onPointerEnter={prefetchMediaImportModal}
        onFocus={prefetchMediaImportModal}
      >
        <Upload className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Import media
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onTogglePlay}>
        {isPlaying ? (
          <Pause className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        ) : (
          <Play className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        )}
        {isPlaying ? 'Pause' : 'Play'}
        <DropdownMenuShortcut>Space</DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem onSelect={undo} disabled={pastLength === 0}>
        <Undo2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Undo
        <DropdownMenuShortcut>⌘Z</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={redo} disabled={futureLength === 0}>
        <Redo2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Redo
        <DropdownMenuShortcut>⇧⌘Z</DropdownMenuShortcut>
      </DropdownMenuItem>
      {onShowHistoryModal && (
        <DropdownMenuItem
          onSelect={onShowHistoryModal}
          onPointerEnter={prefetchHistoryModal}
          onFocus={prefetchHistoryModal}
          disabled={pastLength === 0 && futureLength === 0}
        >
          <History className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Edit history
        </DropdownMenuItem>
      )}
      <DropdownMenuCheckboxItem checked={snapEnabled} onCheckedChange={toggleSnap}>
        <Magnet className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Snap to edges
      </DropdownMenuCheckboxItem>
      <DropdownMenuItem onSelect={splitClipAtPlayhead}>
        <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Split at playhead
        <DropdownMenuShortcut>S</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => splitAllAtPlayhead()}>
        <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Split all tracks at playhead
        <DropdownMenuShortcut>⇧⌘K</DropdownMenuShortcut>
      </DropdownMenuItem>
      {selectedUnlockedClipsCount >= 2 && (
        <DropdownMenuItem onSelect={handleSyncMulticamAngles}>
          <Mic className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Sync Multi-Cam Angles ({selectedUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasValidThreePointRange && (
        <>
          <DropdownMenuItem
            onSelect={() => {
              if (inPoint === null || outPoint === null) return;
              const affected = liftRange(inPoint, outPoint);
              if (affected > 0) {
                toast.success(`Lifted In/Out range across ${affected} ${affected === 1 ? 'clip' : 'clips'}`);
              }
            }}
          >
            <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
            Lift In/Out Range
            <DropdownMenuShortcut>;</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              if (inPoint === null || outPoint === null) return;
              const affected = extractRange(inPoint, outPoint);
              if (affected > 0) {
                toast.success(`Extracted In/Out range and closed gap`);
              }
            }}
          >
            <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
            Extract In/Out Range
            <DropdownMenuShortcut>&apos;</DropdownMenuShortcut>
          </DropdownMenuItem>
        </>
      )}
      {selectedUnlockedClipsCount >= 2 && (
        <DropdownMenuItem
          onSelect={() => {
            const id = createCompoundClip();
            if (id) {
              toast.success(`Created compound clip from ${selectedUnlockedClipsCount} clips`);
            }
          }}
        >
          <FolderOpen className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Create Compound Clip ({selectedUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {selectedCompoundClipId !== null && (
        <DropdownMenuItem
          onSelect={() => {
            const restored = breakApartCompoundClip(selectedCompoundClipId);
            if (restored > 0) {
              toast.success(`Broke apart compound clip into ${restored} clips`);
            }
          }}
        >
          <Grid2x2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Break Apart Compound Clip
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => selectClipsFromPlayhead()}>
        <SkipForward className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Select clips forward
        <DropdownMenuShortcut>⌥A</DropdownMenuShortcut>
      </DropdownMenuItem>
      {clipsAtPlayheadCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsAtPlayhead();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} at playhead`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips at Playhead ({clipsAtPlayheadCount})
        </DropdownMenuItem>
      )}
      {clipsBeforePlayheadCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsBeforePlayhead();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} before playhead`);
            }
          }}
        >
          <SkipBack className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips Before Playhead ({clipsBeforePlayheadCount})
        </DropdownMenuItem>
      )}
      {selectedUnlockedClipId !== null && (
        <DropdownMenuItem onSelect={handleAddBeatMarkers}>
          <Mic className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Add Beat Markers
        </DropdownMenuItem>
      )}
      {selectedUnlockedClipId !== null && (
        <DropdownMenuItem onSelect={handleApplyHeroSlowMoRamp}>
          <Wand2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Apply Hero Slow-Mo Ramp
        </DropdownMenuItem>
      )}
      {selectedUnlockedClipId !== null && (
        <DropdownMenuItem onSelect={handleApplyStudioGreenKey}>
          <Wand2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Apply Studio Green Screen Key
        </DropdownMenuItem>
      )}
      {selectedUnlockedClipId !== null && (
        <DropdownMenuItem onSelect={handleApplyCirclePipMask}>
          <Grid2x2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Apply Circle PiP Mask
        </DropdownMenuItem>
      )}
      {selectedVisualUnlockedClipId !== null && (
        <DropdownMenuItem onSelect={handleApplySmartReframeVertical}>
          <Grid2x2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Smart Reframe 9:16 (Vertical)
        </DropdownMenuItem>
      )}
      {selectedUnlockedClipId !== null && markersInsideSelectedClipCount > 0 && (
        <DropdownMenuItem onSelect={handleSplitClipAtMarkers}>
          <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Split Clip at Markers ({markersInsideSelectedClipCount})
        </DropdownMenuItem>
      )}
      {beatMarkersCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const cleared = clearBeatMarkers();
            if (cleared > 0) {
              toast.success(`Cleared ${cleared} beat ${cleared === 1 ? 'marker' : 'markers'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear Beat Markers ({beatMarkersCount})
        </DropdownMenuItem>
      )}
      {hiddenTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOnHiddenTracks();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on hidden tracks`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips on Hidden Tracks ({hiddenTrackClipsCount})
        </DropdownMenuItem>
      )}
      {visibleTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOnVisibleTracks();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on visible tracks`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Visible-Track Clips ({visibleTrackClipsCount})
        </DropdownMenuItem>
      )}
      {hiddenTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeClipsOnHiddenTracks();
            if (removed > 0) {
              toast.success(`Deleted ${removed} hidden-track ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Hidden-Track Clips ({hiddenTrackClipsCount})
        </DropdownMenuItem>
      )}
      {mutedTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOnMutedTracks();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on muted tracks`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips on Muted Tracks ({mutedTrackClipsCount})
        </DropdownMenuItem>
      )}
      {unmutedTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOnUnmutedTracks();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on unmuted tracks`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Unmuted-Track Clips ({unmutedTrackClipsCount})
        </DropdownMenuItem>
      )}
      {mutedTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeClipsOnMutedTracks();
            if (removed > 0) {
              toast.success(`Deleted ${removed} muted-track ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Muted-Track Clips ({mutedTrackClipsCount})
        </DropdownMenuItem>
      )}
      {soloTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOnSoloTracks();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on solo tracks`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips on Solo Tracks ({soloTrackClipsCount})
        </DropdownMenuItem>
      )}
      {nonSoloTrackClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOnNonSoloTracks();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on non-solo tracks`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Non-Solo Track Clips ({nonSoloTrackClipsCount})
        </DropdownMenuItem>
      )}
      {offlineMediaClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithOfflineMedia();
            if (count > 0) {
              toast.success(`Selected ${count} offline media ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Offline Media Clips ({offlineMediaClipsCount})
        </DropdownMenuItem>
      )}
      {onlineMediaClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithOnlineMedia();
            if (count > 0) {
              toast.success(`Selected ${count} online media ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Online Media Clips ({onlineMediaClipsCount})
        </DropdownMenuItem>
      )}
      {offlineMediaClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeOfflineMediaClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} offline media ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Offline Media Clips ({offlineMediaClipsCount})
        </DropdownMenuItem>
      )}
      {unusedMediaCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeUnusedMedia();
            if (removed > 0) {
              toast.success(`Removed ${removed} unused media ${removed === 1 ? 'item' : 'items'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Remove Unused Media ({unusedMediaCount})
        </DropdownMenuItem>
      )}
      {hasUnlockedClip && (
        <DropdownMenuItem onSelect={() => invertClipSelection()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Invert Clip Selection
        </DropdownMenuItem>
      )}
      {hasSoloedTrack && (
        <DropdownMenuItem onSelect={() => clearAllTrackSolos()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Solos
        </DropdownMenuItem>
      )}
      {hasMutedTrack && (
        <DropdownMenuItem onSelect={() => unmuteAllTracks()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Unmute All Tracks
        </DropdownMenuItem>
      )}
      {hasModifiedTrackVolume && (
        <DropdownMenuItem onSelect={() => resetAllTrackVolumes()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset Track Volumes
        </DropdownMenuItem>
      )}
      {hasLockedTrack && (
        <DropdownMenuItem onSelect={() => unlockAllTracks()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Unlock All Tracks
        </DropdownMenuItem>
      )}
      {hasHiddenTrack && (
        <DropdownMenuItem onSelect={() => showAllTracks()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Show All Tracks
        </DropdownMenuItem>
      )}
      {hasRemovableEmptyTrack && (
        <DropdownMenuItem onSelect={() => removeEmptyTracks()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Remove Empty Tracks
        </DropdownMenuItem>
      )}
      {hasDisabledUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectDisabledClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Bypassed Clips
        </DropdownMenuItem>
      )}
      {enabledUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectEnabledClips();
            if (count > 0) {
              toast.success(`Selected ${count} active (non-bypassed) ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Active (Non-Bypassed) Clips ({enabledUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasDisabledUnlockedClip && (
        <DropdownMenuItem onSelect={() => enableAllDisabledClips()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Enable All Bypassed Clips
        </DropdownMenuItem>
      )}
      {disabledUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeDisabledClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} bypassed ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Bypassed Clips ({disabledUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasModifiedClipSpeed && (
        <DropdownMenuItem onSelect={() => selectClipsWithModifiedSpeed()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Speed-Adjusted Clips
        </DropdownMenuItem>
      )}
      {defaultSpeedUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsAtDefaultSpeed();
            if (count > 0) {
              toast.success(`Selected ${count} normal-speed ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Normal-Speed Clips ({defaultSpeedUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasModifiedClipSpeed && (
        <DropdownMenuItem onSelect={() => resetAllClipSpeeds()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Speeds
        </DropdownMenuItem>
      )}
      {hasFilteredUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithFilters()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Filters
        </DropdownMenuItem>
      )}
      {unfilteredUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithoutFilters();
            if (count > 0) {
              toast.success(`Selected ${count} unfiltered ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Unfiltered Clips ({unfilteredUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasFilteredUnlockedClip && (
        <DropdownMenuItem onSelect={() => clearAllClipFilters()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Clip Filters
        </DropdownMenuItem>
      )}
      {sameMediaUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsUsingSameMedia();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} using the same media`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Same-Media Clips ({sameMediaUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {silentUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithoutAudio();
            if (count > 0) {
              toast.success(`Selected ${count} silent or muted ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Silent / Muted Clips ({silentUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {withAudioUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithAudio();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} with audio`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips With Audio ({withAudioUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasMutedOrZeroVolumeUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectMutedClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Muted Clips
        </DropdownMenuItem>
      )}
      {unmutedUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectUnmutedClips();
            if (count > 0) {
              toast.success(`Selected ${count} unmuted ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Unmuted Clips ({unmutedUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasMutedUnlockedClip && (
        <DropdownMenuItem onSelect={() => unmuteAllClips()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Unmute All Clips
        </DropdownMenuItem>
      )}
      {mutedUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeMutedClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} muted ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Muted Clips ({mutedUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasAudioFadeUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithAudioFades()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Audio Fades
        </DropdownMenuItem>
      )}
      {noAudioFadeUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithoutAudioFades();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} without audio fades`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips Without Audio Fades ({noAudioFadeUnlockedCount})
        </DropdownMenuItem>
      )}
      {hasAudioFadeUnlockedClip && (
        <DropdownMenuItem onSelect={() => clearAllAudioFades()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Audio Fades
        </DropdownMenuItem>
      )}
      {modifiedVolumeUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithModifiedVolume();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} with modified volume`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Modified Volume Clips ({modifiedVolumeUnlockedCount})
        </DropdownMenuItem>
      )}
      {defaultVolumeUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsAtDefaultVolume();
            if (count > 0) {
              toast.success(`Selected ${count} default-volume ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Default-Volume Clips ({defaultVolumeUnlockedCount})
        </DropdownMenuItem>
      )}
      {modifiedVolumeUnlockedCount > 0 && (
        <DropdownMenuItem onSelect={() => resetAllClipVolumes()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Volumes
        </DropdownMenuItem>
      )}
      {colorLabeledUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithColorLabels();
            if (count > 0) {
              toast.success(`Selected ${count} color-labeled ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Color-Labeled Clips ({colorLabeledUnlockedCount})
        </DropdownMenuItem>
      )}
      {colorLabeledUnlockedCount > 0 && (
        <DropdownMenuItem onSelect={() => clearAllClipColorLabels()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Color Labels
        </DropdownMenuItem>
      )}
      {unlabeledUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithoutColorLabel();
            if (count > 0) {
              toast.success(`Selected ${count} unlabeled ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Unlabeled Clips ({unlabeledUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {shortUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectShortClips();
            if (count > 0) {
              toast.success(`Selected ${count} short ${count === 1 ? 'clip' : 'clips'} (≤1s)`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Short Clips (≤1s) ({shortUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {shortUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeShortClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} short ${removed === 1 ? 'clip' : 'clips'} (≤1s)`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Short Clips (≤1s) ({shortUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {longUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectLongClips();
            if (count > 0) {
              toast.success(`Selected ${count} long ${count === 1 ? 'clip' : 'clips'} (≥10s)`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Long Clips (≥10s) ({longUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {longUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeLongClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} long ${removed === 1 ? 'clip' : 'clips'} (≥10s)`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Long Clips (≥10s) ({longUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasTransitionUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithTransitions()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Transitions
        </DropdownMenuItem>
      )}
      {transitionFreeUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithoutTransitions();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} without transitions`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips Without Transitions ({transitionFreeUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasTransitionUnlockedClip && (
        <DropdownMenuItem onSelect={() => clearAllTransitions()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Transitions
        </DropdownMenuItem>
      )}
      {hasUnlockedTimelineGap && (
        <DropdownMenuItem onSelect={() => closeAllGapsAllTracks()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Close All Timeline Gaps
        </DropdownMenuItem>
      )}
      {hasModifiedTransformUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipTransforms()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Transforms
        </DropdownMenuItem>
      )}
      {overlappingUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectOverlappingClips();
            if (count > 0) {
              toast.success(`Selected ${count} overlapping ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Overlapping Clips ({overlappingUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {defaultTransformUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithDefaultTransform();
            if (count > 0) {
              toast.success(`Selected ${count} default-transform ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Default-Transform Clips ({defaultTransformUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasTextUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectTextClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Text Clips
        </DropdownMenuItem>
      )}
      {textUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeTextClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} text ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Text Clips ({textUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasAudioUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectAudioClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Audio Clips
        </DropdownMenuItem>
      )}
      {audioUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeAudioClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} audio ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Audio Clips ({audioUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasVideoUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectVideoClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Video Clips
        </DropdownMenuItem>
      )}
      {videoUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeVideoClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} video ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Video Clips ({videoUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasImageUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectImageClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Image Clips
        </DropdownMenuItem>
      )}
      {imageUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeImageClips();
            if (removed > 0) {
              toast.success(`Deleted ${removed} image ${removed === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Image Clips ({imageUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasTrimmedUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectTrimmedClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Trimmed Clips
        </DropdownMenuItem>
      )}
      {untrimmedUnlockedClipsCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectUntrimmedClips();
            if (count > 0) {
              toast.success(`Selected ${count} untrimmed ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Untrimmed Clips ({untrimmedUnlockedClipsCount})
        </DropdownMenuItem>
      )}
      {hasTrimmedUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipTrims()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Trims
        </DropdownMenuItem>
      )}
      {hasModifiedOpacityUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithModifiedOpacity()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Modified Opacity
        </DropdownMenuItem>
      )}
      {hasModifiedOpacityUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipOpacities()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Opacities
        </DropdownMenuItem>
      )}
      {hasModifiedRotationUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithModifiedRotation()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Modified Rotation
        </DropdownMenuItem>
      )}
      {hasModifiedRotationUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipRotations()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Rotations
        </DropdownMenuItem>
      )}
      {hasModifiedScaleUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithModifiedScale()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Modified Scale
        </DropdownMenuItem>
      )}
      {hasModifiedScaleUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipScales()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Scales
        </DropdownMenuItem>
      )}
      {hasModifiedPositionUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectClipsWithModifiedPosition()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips with Modified Position
        </DropdownMenuItem>
      )}
      {hasModifiedPositionUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipPositions()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Positions
        </DropdownMenuItem>
      )}
      {hasFlippedUnlockedClip && (
        <DropdownMenuItem onSelect={() => selectFlippedClips()}>
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Flipped Clips
        </DropdownMenuItem>
      )}
      {hasFlippedUnlockedClip && (
        <DropdownMenuItem onSelect={() => resetAllClipFlips()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Reset All Clip Flips
        </DropdownMenuItem>
      )}
      {hasChapters && (
        <DropdownMenuItem onSelect={() => clearChapters()}>
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Chapters
        </DropdownMenuItem>
      )}
      {hasInOutRange && inRangeUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsInRange();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} in In/Out range`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips in In/Out Range ({inRangeUnlockedCount})
        </DropdownMenuItem>
      )}
      {hasInOutRange && outsideRangeUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsOutsideRange();
            if (count > 0) {
              toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} outside In/Out range`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Clips Outside In/Out Range ({outsideRangeUnlockedCount})
        </DropdownMenuItem>
      )}
      {hasInOutRange && outsideRangeUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const removed = removeClipsOutsideRange();
            if (removed > 0) {
              toast.success(`Deleted ${removed} ${removed === 1 ? 'clip' : 'clips'} outside In/Out range`);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Clips Outside In/Out Range ({outsideRangeUnlockedCount})
        </DropdownMenuItem>
      )}
      {hasInOutRange && (
        <DropdownMenuItem
          onSelect={() => {
            clearInOutRange();
            toast.success('Cleared In/Out range');
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear In/Out Range
        </DropdownMenuItem>
      )}
      {keyframedUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithKeyframes();
            if (count > 0) {
              toast.success(`Selected ${count} keyframed ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Keyframed Clips ({keyframedUnlockedCount})
        </DropdownMenuItem>
      )}
      {unkeyframedUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const count = selectClipsWithoutKeyframes();
            if (count > 0) {
              toast.success(`Selected ${count} unkeyframed ${count === 1 ? 'clip' : 'clips'}`);
            }
          }}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Select Unkeyframed Clips ({unkeyframedUnlockedCount})
        </DropdownMenuItem>
      )}
      {keyframedUnlockedCount > 0 && (
        <DropdownMenuItem
          onSelect={() => {
            const editorState = useEditorStore.getState();
            const lockedIds = new Set(editorState.tracks.filter((t) => t.locked).map((t) => t.id));
            const unlockedIds = Object.values(editorState.clips)
              .filter((c) => !lockedIds.has(c.trackId))
              .map((c) => c.id);
            const cleared = clearKeyframesForClips(unlockedIds);
            if (cleared > 0) {
              const message = `Cleared keyframes on ${cleared} ${cleared === 1 ? 'clip' : 'clips'}`;
              useEditorStore.setState({ liveAnnouncement: message });
              toast.success(message);
            }
          }}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clear All Keyframes ({keyframedUnlockedCount})
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={handleCopyPlayheadTimecode}>
        <Copy className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Copy Playhead Timecode
      </DropdownMenuItem>
      {onShowTimelineSearch && (
        <DropdownMenuItem
          onSelect={onShowTimelineSearch}
          onPointerEnter={prefetchTimelineSearchModal}
          onFocus={prefetchTimelineSearchModal}
        >
          <Search className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Find clip or chapter
          <DropdownMenuShortcut>⇧⌘F</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}

      <DropdownMenuSeparator />

      <DropdownMenuItem onSelect={() => setPlayhead(Math.max(0, useEditorStore.getState().playhead - 5))}>
        <SkipBack className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Skip back 5s
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setPlayhead(useEditorStore.getState().playhead + 5)}>
        <SkipForward className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Skip forward 5s
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem onSelect={() => setZoom(Math.min(200, zoom + 20))}>
        <ZoomIn className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Zoom in timeline
        <DropdownMenuShortcut>{Math.round(zoom)}%</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setZoom(Math.max(20, zoom - 20))}>
        <ZoomOut className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Zoom out timeline
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuCheckboxItem
        checked={showProperties}
        onCheckedChange={() => {
          toggleShowProperties();
          setActiveMobileTab('properties');
        }}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Inspector panel
      </DropdownMenuCheckboxItem>
      <DropdownMenuItem onSelect={() => setActiveMobileTab('tools')}>
        <Wand2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Effects &amp; Tools
      </DropdownMenuItem>
      <DropdownMenuCheckboxItem
        checked={showMediaBin}
        onCheckedChange={() => {
          toggleShowMediaBin();
          setActiveMobileTab('media');
        }}
      >
        <FolderOpen className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Media bin
      </DropdownMenuCheckboxItem>
      <DropdownMenuCheckboxItem
        checked={showCaptions}
        onCheckedChange={() => {
          toggleShowCaptions();
          setActiveMobileTab('captions');
        }}
      >
        <Mic className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Captions panel
      </DropdownMenuCheckboxItem>

      <DropdownMenuSeparator />

      <DropdownMenuLabel className="text-3xs font-medium text-muted-foreground">
        Timeline Gap &amp; Flash-Frame Cleaner
      </DropdownMenuLabel>
      <Text
        as="div"
        role="status"
        aria-live="polite"
        data-testid="gap-cleaner-status"
        color="secondary"
        className="px-2 py-1 text-3xs leading-snug"
      >
        {gapCleanerFeedback || gapCleanerHeadline}
        {!gapCleanerFeedback && (gapCleanerTotalGaps > 0 || gapCleanerFlashFrames > 0) && (
          <span className="block text-[10px] opacity-80">
            {gapCleanerTotalGaps} {gapCleanerTotalGaps === 1 ? 'gap' : 'gaps'} ({gapCleanerGapDurationSec}s) · {gapCleanerFlashFrames} flash {gapCleanerFlashFrames === 1 ? 'frame' : 'frames'}
          </span>
        )}
      </Text>
      <DropdownMenuItem
        disabled={gapCleanerUnlockedGaps === 0}
        onSelect={() => handleRunGapCleaner(false)}
        data-testid="gap-cleaner-close-all"
      >
        <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Close All Gaps{gapCleanerUnlockedGaps > 0 ? ` (${gapCleanerUnlockedGaps})` : ''}
      </DropdownMenuItem>
      {gapCleanerUnlockedFlashFrames > 0 && (
        <DropdownMenuItem
          onSelect={() => handleRunGapCleaner(true)}
          data-testid="gap-cleaner-remove-flash-and-close"
        >
          <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Remove Flash Frames &amp; Close Gaps ({gapCleanerUnlockedFlashFrames})
        </DropdownMenuItem>
      )}

      <DropdownMenuSeparator />

      <VStack gap={0} data-testid="transition-presets-panel">
        <DropdownMenuLabel className="text-3xs font-medium text-muted-foreground">
          Transition &amp; Crossfade Presets
        </DropdownMenuLabel>
        <div
          className="grid grid-cols-2 gap-1 px-2 py-1"
          role="group"
          aria-label="Transition curve presets"
        >
          {TRANSITION_CURVE_PRESETS.map((preset) => {
            const isSelected = selectedTransitionPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                data-testid={`transition-preset-${preset.id}`}
                onClick={() => {
                  setSelectedTransitionPresetId(preset.id);
                  setTransitionFeedback('');
                }}
                className={`rounded border px-2 py-1 text-left text-3xs font-medium transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-background/60 text-foreground hover:bg-accent'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <Text
          as="div"
          role="status"
          aria-live="polite"
          data-testid="transition-presets-status"
          color="secondary"
          className="px-2 py-1 text-3xs leading-snug"
        >
          {transitionFeedback ||
            `${transitionReadyCutCount} adjacent ${transitionReadyCutCount === 1 ? 'cut' : 'cuts'} ready · ${activeTransitionPreset.label} (${activeTransitionPreset.curve}, ${activeTransitionPreset.durationSec}s)`}
          {!transitionFeedback &&
            (transitionSkippedShortCount > 0 || transitionLockedTrackCount > 0) && (
              <span className="block text-[10px] opacity-80">
                {transitionSkippedShortCount > 0
                  ? `${transitionSkippedShortCount} short skipped`
                  : ''}
                {transitionSkippedShortCount > 0 && transitionLockedTrackCount > 0 ? ' · ' : ''}
                {transitionLockedTrackCount > 0
                  ? `${transitionLockedTrackCount} locked ${transitionLockedTrackCount === 1 ? 'track' : 'tracks'} preserved`
                  : ''}
              </span>
            )}
        </Text>
        <DropdownMenuItem
          disabled={transitionReadyCutCount === 0}
          onSelect={handleApplyTransitionPreset}
          data-testid="transition-presets-apply"
        >
          <Wand2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Apply to Adjacent Cuts{transitionReadyCutCount > 0 ? ` (${transitionReadyCutCount})` : ''}
        </DropdownMenuItem>
      </VStack>

      <DropdownMenuSeparator />

      <VStack gap={0} data-testid="media-bin-cleanup-panel">
        <DropdownMenuLabel className="text-3xs font-medium text-muted-foreground">
          Media Bin Smart Cleanup
        </DropdownMenuLabel>
        <Text
          as="div"
          role="status"
          aria-live="polite"
          data-testid="media-bin-cleanup-status"
          color="secondary"
          className="px-2 py-1 text-3xs leading-snug"
        >
          {mediaBinCleanupFeedback || mediaBinSummary}
          {!mediaBinCleanupFeedback && mediaBinTotalCount > 0 && (
            <span className="block text-[10px] opacity-80">
              {mediaBinUsedCount} in timeline · {mediaBinUnusedCount} unused
              {mediaBinUnusedDurationSec > 0 ? ` (${mediaBinUnusedDurationSec}s)` : ''}
            </span>
          )}
        </Text>
        <DropdownMenuItem
          disabled={mediaBinUnusedCount === 0}
          onSelect={handleCleanUnusedMediaBin}
          data-testid="media-bin-remove-unused"
          aria-label="Remove Unused Media"
        >
          <FolderOpen className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Clean Up Unused Assets{mediaBinUnusedCount > 0 ? ` (${mediaBinUnusedCount})` : ''}
        </DropdownMenuItem>
      </VStack>

      <DropdownMenuSeparator />

      <VStack gap={0} data-testid="paste-attributes-panel">
        <DropdownMenuLabel className="text-3xs font-medium text-muted-foreground">
          Paste Clip Attributes
        </DropdownMenuLabel>
        <VStack gap={1.5} className="px-2 py-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={selectedCount === 0}
            onClick={handleCopyClipAttributes}
            data-testid="copy-clip-attributes"
            className="w-full h-7 text-3xs gap-1.5"
          >
            <Copy className="w-3 h-3" aria-hidden="true" />
            Copy Attributes from Selected
          </Button>
          <div
            className="grid grid-cols-3 gap-1"
            role="group"
            aria-label="Clip attribute categories"
          >
            {PASTE_ATTRIBUTE_CHIPS.map((chip) => {
              const isSelected = chip.categories.every((cat) =>
                selectedAttrCategories.includes(cat),
              );
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`paste-attr-chip-${chip.id}`}
                  onClick={() => handleToggleAttrChip(chip)}
                  className={`rounded border px-1.5 py-1 text-center text-3xs font-medium transition-colors ${
                    isSelected
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-background/60 text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <Text
            as="div"
            role="status"
            aria-live="polite"
            data-testid="paste-attributes-status"
            color="secondary"
            className="text-3xs leading-snug"
          >
            {pasteAttrFeedback ||
              (copiedAttrSnapshot
                ? formatAttributeSnapshotSummary(copiedAttrSnapshot, selectedAttrCategories)
                : selectedCount > 0
                  ? `${selectedCount} ${selectedCount === 1 ? 'clip' : 'clips'} selected · copy attributes to start`
                  : 'Select a clip to copy and batch-paste attributes')}
          </Text>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!copiedAttrSnapshot || selectedCount === 0 || selectedAttrCategories.length === 0}
            onClick={handlePasteClipAttributes}
            data-testid="paste-clip-attributes"
            className="w-full h-7 text-3xs gap-1.5 border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
          >
            <Wand2 className="w-3 h-3" aria-hidden="true" />
            Paste Attributes to Selection{selectedCount > 0 ? ` (${selectedCount})` : ''}
          </Button>
        </VStack>
      </VStack>

      <DropdownMenuSeparator />

      <DropdownMenuLabel className="text-3xs font-medium text-muted-foreground">
        Pro NLE Interchange
      </DropdownMenuLabel>
      <DropdownMenuItem onSelect={() => handleDownloadInterchange('fcpxml')}>
        <Upload className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Export FCPXML (.fcpxml)
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => handleDownloadInterchange('edl')}>
        <Upload className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Export EDL (.edl)
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => handleDownloadInterchange('otio')}>
        <Upload className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Export OTIO (.otio)
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      <DropdownMenuItem
        onSelect={handleSaveProjectSnapshot}
        data-testid="menu-save-project-snapshot"
      >
        <History className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Save Project Snapshot
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={onShowProjectsModal}
        onPointerEnter={prefetchProjectsModal}
        onFocus={prefetchProjectsModal}
      >
        <FolderOpen className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Projects
      </DropdownMenuItem>
      {onShowSettingsModal && (
        <DropdownMenuItem
          onSelect={onShowSettingsModal}
          onPointerEnter={prefetchProjectSettingsModal}
          onFocus={prefetchProjectSettingsModal}
          aria-label="Project settings"
        >
          <Settings className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Project settings
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={onShowResetConfirm}
        onPointerEnter={prefetchResetProjectDialog}
        onFocus={prefetchResetProjectDialog}
      >
        <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        New blank project
      </DropdownMenuItem>
      {onShowShortcuts && (
        <DropdownMenuItem
          onSelect={onShowShortcuts}
          onPointerEnter={prefetchKeyboardShortcutsModal}
          onFocus={prefetchKeyboardShortcutsModal}
        >
          <Keyboard className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Keyboard shortcuts
          <DropdownMenuShortcut>?</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        {theme === 'dark' ? (
          <Sun className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        ) : (
          <Moon className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        )}
        Switch to {theme === 'dark' ? 'light' : 'dark'} theme
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => navigate('/app')}>
        <Grid2x2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        All Tools
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => navigate('/')}>
        <Home className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
        Back to Home
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
