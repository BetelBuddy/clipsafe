import { useState, useMemo, useId, useRef } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { X, Download, Loader2, Captions, Layers, Sparkles, RotateCw, Bookmark, Scissors, Cpu } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore, isMediaFileOffline, type Clip } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegSession, cancelActiveJob, fetchFile, triggerDownload, ensureCaptionFont } from '@/lib/ffmpeg';
import type { ClassifiedFFmpegError } from '@/lib/ffmpegErrors';
import {
  buildExportArgs,
  getExportSummary,
  type FramingMode,
} from '@/lib/exportPipeline';
import {
  detectWebCodecsCapabilities,
  transcodeWithWebCodecs,
} from '@/lib/webcodecsEngine';
import {
  EXPORT_PRESET_PROFILES,
  estimateExportFileSizeBytes,
  isAudioOnlyExportFormat,
  resolveExportPresetSettings,
  type ExportPresetProfileId,
} from '@/lib/exportPresets';
import {
  DELIVERY_PRESETS,
  DELIVERY_PRESET_MAP,
  formatDeliveryPresetSummary,
  type DeliveryPresetId,
} from '@/lib/deliveryPresets';
import { runProjectPreflightCheck } from '@/lib/projectPreflight';
import {
  exportYouTubeChapters,
  exportPodcastChaptersJson,
  exportWebVttChapters,
} from '@/lib/chapterExporter';
import {
  createRenderQueueJob,
  addRenderQueueJob,
  removeRenderQueueJob,
  summarizeRenderQueue,
  type RenderQueueJob,
} from '@/lib/renderQueueEngine';
import {
  TIMECODE_RATE_PRESET_MAP,
  formatSecondsToTimecode,
  exportMarkerCueSheetCsv,
  exportMarkerCueSheetMarkdown,
  type TimecodeRateId,
} from '@/lib/timecodeEngine';
import {
  serializeProjectBackup,
  validateAndMigrateProjectBackup,
  summarizeProjectBackup,
  type ProjectBackupEnvelope,
  type ProjectBackupUiSummary,
} from '@/lib/projectBackupSchema';
import { formatBytes } from '@/lib/formatBytes';
import { serializeCaptionsToSRT, serializeCaptionsToVTT } from '@/lib/subtitleUtils';
import { toSafeBlobUrl } from '@/lib/videoStoreLoader';
import { Progress } from '@/components/ui/progress';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { LazyBatchExportModal, prefetchBatchExportModal } from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { CopyChaptersButton } from './ChapterMarkerBar';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const TIMECODE_SELECTOR_RATES: readonly TimecodeRateId[] = ['24', '29.97-df', '30', '60'];

interface Props {
  onClose: () => void;
}

export function ExportModal({ onClose }: Props) {
  const baseId = useId();
  const [showBatch, setShowBatch] = useState(false);
  const { clips, mediaFiles, tracks, chapters, inPoint, outPoint, projectName, projectFps } = useEditorStore(
    useShallow((s) => ({
      clips: s.clips,
      mediaFiles: s.mediaFiles,
      tracks: s.tracks,
      chapters: s.chapters,
      inPoint: s.inPoint,
      outPoint: s.outPoint,
      projectName: s.projectName,
      projectFps: s.fps,
    }))
  );
  const { segments: captions, captionStyle } = useCaptionsStore(
    useShallow((s) => ({
      segments: s.segments,
      captionStyle: s.captionStyle,
    }))
  );
  const progress = useVideoStore((s) => s.processingProgress);

  const [activePresetId, setActivePresetId] = useState<ExportPresetProfileId | null>(null);
  const [activeDeliveryPresetId, setActiveDeliveryPresetId] = useState<DeliveryPresetId | null>(null);
  const [enginePreference, setEnginePreference] = useState<'auto' | 'ffmpeg'>('auto');
  const [webCodecsProgress, setWebCodecsProgress] = useState<number | null>(null);
  const webCodecsAbortRef = useRef<AbortController | null>(null);
  const [format, setFormat] = useState('mp4');
  const [quality, setQuality] = useState('high');
  const [crf, setCrf] = useState(20);
  const [fps, setFps] = useState(projectFps || 30);
  const [resolution, setResolution] = useState('1920x1080');
  const [framingMode, setFramingMode] = useState<FramingMode | undefined>(undefined);
  const [customAudioBitrateKbps, setCustomAudioBitrateKbps] = useState<number | undefined>(undefined);
  const [burnCaptions, setBurnCaptions] = useState(captions.length > 0);
  const hasValidInOutRange = inPoint !== null && outPoint !== null && outPoint > inPoint;
  const [exportRangeOnly, setExportRangeOnly] = useState(hasValidInOutRange);
  const [exporting, setExporting] = useState(false);
  const [showPreflightIssues, setShowPreflightIssues] = useState(true);
  const [showChaptersSection, setShowChaptersSection] = useState(false);
  const [chaptersStatus, setChaptersStatus] = useState('');
  const [selectedTimecodeRate, setSelectedTimecodeRate] = useState<TimecodeRateId>('30');
  const [cueSheetActionStatus, setCueSheetActionStatus] = useState('');
  const [showBackupValidator, setShowBackupValidator] = useState(false);
  const [backupJsonInput, setBackupJsonInput] = useState('');
  const [validatedBackup, setValidatedBackup] = useState<ProjectBackupEnvelope | null>(null);
  const [validatedBackupSummary, setValidatedBackupSummary] = useState<ProjectBackupUiSummary | null>(null);
  const [backupStatus, setBackupStatus] = useState('');
  const [backupErrors, setBackupErrors] = useState<readonly string[]>([]);
  const [renderQueue, setRenderQueue] = useState<readonly RenderQueueJob[]>([]);
  const renderQueueSeqRef = useRef(0);
  const [exportError, setExportError] = useState<ClassifiedFFmpegError | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const validationErrorId = `${baseId}-validation-error`;

  const clipList = useMemo(() => Object.values(clips), [clips]);
  const firstClip = clipList.find((c) => c.sourceFileId) || clipList[0];
  const media = firstClip ? mediaFiles.find((m) => m.id === firstClip.sourceFileId) : null;
  const offlineMediaNames = useMemo(() => {
    const names = new Set<string>();
    for (const clip of clipList) {
      if (clip.type === 'text' || !clip.sourceFileId) continue;
      const source = mediaFiles.find((m) => m.id === clip.sourceFileId);
      if (!source || isMediaFileOffline(source)) {
        names.add(source?.name || clip.sourceFileName || clip.label || clip.sourceFileId);
      }
    }
    return Array.from(names);
  }, [clipList, mediaFiles]);

  const activeInOutRange = useMemo(
    () =>
      hasValidInOutRange && exportRangeOnly && inPoint !== null && outPoint !== null
        ? { start: inPoint, end: outPoint }
        : null,
    [hasValidInOutRange, exportRangeOnly, inPoint, outPoint],
  );

  const effectiveExportDuration = useMemo(() => {
    if (activeInOutRange) {
      return Math.max(0, activeInOutRange.end - activeInOutRange.start);
    }
    let maxEnd = 0;
    for (const c of clipList) {
      if (c.disabled) continue;
      const end = c.startOnTimeline + c.duration;
      if (end > maxEnd) maxEnd = end;
    }
    if (maxEnd > 0) return maxEnd;
    return media?.duration && Number.isFinite(media.duration) && media.duration > 0 ? media.duration : 0;
  }, [activeInOutRange, clipList, media]);

  const discordPlan = useMemo(
    () => (activePresetId === 'discord-10mb' ? resolveExportPresetSettings('discord-10mb', effectiveExportDuration) : null),
    [activePresetId, effectiveExportDuration],
  );

  const activeDeliveryPreset = activeDeliveryPresetId
    ? DELIVERY_PRESET_MAP.get(activeDeliveryPresetId) ?? null
    : null;

  const effectiveResolution = discordPlan ? discordPlan.resolution : resolution;
  const effectiveVideoBitrateKbps =
    discordPlan?.videoBitrateKbps ??
    (activeDeliveryPreset ? activeDeliveryPreset.videoBitrateMbps * 1000 : undefined);
  const effectiveAudioBitrateKbps = discordPlan?.audioBitrateKbps ?? customAudioBitrateKbps;
  const isAudioOnly = isAudioOnlyExportFormat(format);

  const applyPresetProfile = (presetId: ExportPresetProfileId) => {
    const resolved = resolveExportPresetSettings(presetId, effectiveExportDuration);
    setActivePresetId(presetId);
    setActiveDeliveryPresetId(null);
    setFormat(resolved.format);
    setResolution(resolved.resolution);
    setFps(resolved.fps);
    setCrf(resolved.crf);
    setQuality(resolved.quality);
    setFramingMode(resolved.framingMode);
    setCustomAudioBitrateKbps(resolved.audioBitrateKbps);
  };

  const applyDeliveryPreset = (presetId: DeliveryPresetId) => {
    const preset = DELIVERY_PRESET_MAP.get(presetId);
    if (!preset) return;
    setActiveDeliveryPresetId(preset.id);
    setActivePresetId(null);
    setFormat(preset.container);
    setResolution(`${preset.width}x${preset.height}`);
    setFps(preset.fps);
    setCrf(preset.videoBitrateMbps >= 25 ? 18 : 20);
    setQuality('high');
    setFramingMode(preset.aspectRatio === '9:16' ? 'center-crop' : 'letterbox');
    setCustomAudioBitrateKbps(preset.audioBitrateKbps);
  };

  const estimatedBytes = useMemo(
    () =>
      estimateExportFileSizeBytes(effectiveExportDuration, {
        format,
        resolution: effectiveResolution,
        fps,
        crf,
        videoBitrateKbps: effectiveVideoBitrateKbps,
        audioBitrateKbps: effectiveAudioBitrateKbps,
      }),
    [effectiveExportDuration, format, effectiveResolution, fps, crf, effectiveVideoBitrateKbps, effectiveAudioBitrateKbps],
  );

  const exportOptions = useMemo(
    () => ({
      clips: clipList,
      tracks,
      chapters,
      inOutRange: activeInOutRange,
      format,
      quality,
      crf,
      videoBitrateKbps: effectiveVideoBitrateKbps,
      audioBitrateKbps: effectiveAudioBitrateKbps,
      fps,
      resolution: effectiveResolution,
      framingMode,
      burnCaptions,
      captions,
      captionStyle,
      mediaDuration: media?.duration,
    }),
    [
      clipList,
      tracks,
      chapters,
      activeInOutRange,
      format,
      quality,
      crf,
      effectiveVideoBitrateKbps,
      effectiveAudioBitrateKbps,
      fps,
      effectiveResolution,
      framingMode,
      burnCaptions,
      captions,
      captionStyle,
      media,
    ],
  );

  const summary = useMemo(() => getExportSummary(exportOptions), [exportOptions]);
  const preflightReport = useMemo(
    () =>
      runProjectPreflightCheck({
        tracks,
        clips: clipList,
        mediaLibrary: mediaFiles,
        totalDuration: effectiveExportDuration,
      }),
    [tracks, clipList, mediaFiles, effectiveExportDuration],
  );
  const youtubeChaptersExport = useMemo(
    () => exportYouTubeChapters(chapters, effectiveExportDuration),
    [chapters, effectiveExportDuration],
  );
  const renderQueueSummary = useMemo(
    () => summarizeRenderQueue(renderQueue),
    [renderQueue],
  );
  const activeTimecodePreset = TIMECODE_RATE_PRESET_MAP.get(selectedTimecodeRate);
  const formattedDurationTimecode = useMemo(
    () => formatSecondsToTimecode(effectiveExportDuration, selectedTimecodeRate),
    [effectiveExportDuration, selectedTimecodeRate],
  );
  const webCodecsCapabilities = useMemo(() => detectWebCodecsCapabilities(), []);

  const webCodecsEligibility = useMemo(() => {
    if (enginePreference === 'ffmpeg') {
      return {
        canAccelerate: false,
        badgeLabel: 'FFmpeg.wasm (Universal)',
        statusText: 'Universal FFmpeg.wasm selected for full filtergraph and format compatibility.',
      };
    }

    if (!webCodecsCapabilities.supported) {
      return {
        canAccelerate: false,
        badgeLabel: 'FFmpeg.wasm Fallback',
        statusText: 'WebCodecs hardware APIs unavailable in this browser — falls back seamlessly to FFmpeg.wasm.',
      };
    }

    if (format !== 'mp4' && format !== 'webm') {
      return {
        canAccelerate: false,
        badgeLabel: 'FFmpeg.wasm Fallback',
        statusText: `${format.toUpperCase()} export uses FFmpeg.wasm automatically (WebCodecs accelerates MP4 & WebM).`,
      };
    }

    const activeClips = clipList.filter((c) => !c.disabled);
    const hasComplexPipeline =
      activeClips.length !== 1 ||
      activeClips[0]?.type !== 'video' ||
      (burnCaptions && captions.length > 0) ||
      Boolean(framingMode) ||
      (activeClips[0]?.speed !== undefined && activeClips[0].speed !== 1) ||
      (activeClips[0]?.filters && activeClips[0].filters.length > 0) ||
      Boolean(activeClips[0]?.transitionIn) ||
      Boolean(activeClips[0]?.transitionOut);

    if (hasComplexPipeline) {
      return {
        canAccelerate: false,
        badgeLabel: 'FFmpeg.wasm Fallback',
        statusText: 'Multi-track or filtergraph edits fall back seamlessly to FFmpeg.wasm.',
      };
    }

    return {
      canAccelerate: true,
      badgeLabel: 'WebCodecs Hardware Active',
      statusText: 'Hardware-accelerated WebCodecs export active (with automatic FFmpeg.wasm fallback).',
    };
  }, [enginePreference, webCodecsCapabilities.supported, format, clipList, burnCaptions, captions.length, framingMode]);

  if (showBatch) {
    return (
      <LazyPanelBoundary panelName="Batch Export" modal onClose={onClose}>
        <LazyBatchExportModal onClose={onClose} />
      </LazyPanelBoundary>
    );
  }

  const handleCancel = () => {
    if (exporting) {
      webCodecsAbortRef.current?.abort();
      webCodecsAbortRef.current = null;
      cancelActiveJob();
      setExporting(false);
      setWebCodecsProgress(null);
      setExportError(null);
      return;
    }
    onClose();
  };

  const handleClose = () => {
    if (exporting) {
      webCodecsAbortRef.current?.abort();
      webCodecsAbortRef.current = null;
      cancelActiveJob();
      setExporting(false);
      setWebCodecsProgress(null);
    }
    onClose();
  };

  const handleDownloadSidecarSubtitles = (subtitleFormat: 'srt' | 'vtt') => {
    const content =
      subtitleFormat === 'srt'
        ? serializeCaptionsToSRT(captions)
        : serializeCaptionsToVTT(captions);
    if (!content) {
      toast.error('No active captions to export.');
      return;
    }
    const mime = subtitleFormat === 'srt' ? 'text/srt;charset=utf-8' : 'text/vtt;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const rawUrl = URL.createObjectURL(blob);
    const safeUrl = toSafeBlobUrl(rawUrl);
    if (!safeUrl) {
      URL.revokeObjectURL(rawUrl);
      toast.error('Unable to prepare subtitle download.');
      return;
    }
    const safeName = (projectName || 'clipsafe-export').replace(/[^a-z0-9-_]/gi, '_');
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = `${safeName}.${subtitleFormat}`;
    a.click();
    URL.revokeObjectURL(rawUrl);
    toast.success(`Downloaded ${safeName}.${subtitleFormat}`);
  };

  const handleCopyYouTubeChapters = async () => {
    if (!youtubeChaptersExport.text) {
      const msg = 'Add chapter markers on the timeline (press M) to copy YouTube chapters.';
      setChaptersStatus(msg);
      return;
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(youtubeChaptersExport.text);
      }
      const msg = `Copied ${youtubeChaptersExport.chapterCount} YouTube ${youtubeChaptersExport.chapterCount === 1 ? 'chapter' : 'chapters'} to clipboard.`;
      setChaptersStatus(msg);
      toast.success(msg);
    } catch {
      const msg = 'Could not copy YouTube chapters to clipboard.';
      setChaptersStatus(msg);
      toast.error(msg);
    }
  };

  const handleDownloadChaptersFile = (kind: 'podcast-json' | 'webvtt') => {
    if (chapters.length === 0) {
      setChaptersStatus('Add chapter markers on the timeline before downloading chapters.');
      return;
    }
    const content =
      kind === 'podcast-json'
        ? exportPodcastChaptersJson(chapters)
        : exportWebVttChapters(chapters, effectiveExportDuration);
    const mime =
      kind === 'podcast-json'
        ? 'application/json+chapters;charset=utf-8'
        : 'text/vtt;charset=utf-8';
    const ext = kind === 'podcast-json' ? 'chapters.json' : 'chapters.vtt';
    const blob = new Blob([content], { type: mime });
    const rawUrl = URL.createObjectURL(blob);
    const safeUrl = toSafeBlobUrl(rawUrl);
    if (!safeUrl) {
      URL.revokeObjectURL(rawUrl);
      setChaptersStatus('Unable to prepare chapter file download.');
      return;
    }
    const safeName = (projectName || 'clipsafe-export').replace(/[^a-z0-9-_]/gi, '_');
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = `${safeName}.${ext}`;
    a.click();
    URL.revokeObjectURL(rawUrl);
    const label = kind === 'podcast-json' ? 'Podcast JSON' : 'WebVTT';
    const msg = `Downloaded ${label} chapters (${safeName}.${ext}).`;
    setChaptersStatus(msg);
    toast.success(msg);
  };

  const handleDownloadCueSheet = (kind: 'csv' | 'md') => {
    const markerInputs = chapters.map((ch) => ({
      id: ch.id,
      time: ch.time,
      label: ch.label,
      color: ch.color,
    }));
    const content =
      kind === 'csv'
        ? exportMarkerCueSheetCsv(markerInputs, selectedTimecodeRate, projectName || 'ClipSafe Project')
        : exportMarkerCueSheetMarkdown(markerInputs, selectedTimecodeRate, projectName || 'ClipSafe Project');
    const mime = kind === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8';
    const ext = kind === 'csv' ? 'cuesheet.csv' : 'cuesheet.md';
    const blob = new Blob([content], { type: mime });
    const rawUrl = URL.createObjectURL(blob);
    const safeUrl = toSafeBlobUrl(rawUrl);
    if (!safeUrl) {
      URL.revokeObjectURL(rawUrl);
      setCueSheetActionStatus('Unable to prepare cue sheet download.');
      return;
    }
    const safeName = (projectName || 'clipsafe-export').replace(/[^a-z0-9-_]/gi, '_');
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = `${safeName}.${ext}`;
    a.click();
    URL.revokeObjectURL(rawUrl);
    const rateLabel = activeTimecodePreset?.label ?? selectedTimecodeRate;
    const formatLabel = kind === 'csv' ? 'CSV' : 'Markdown';
    const msg = `Exported ${formatLabel} cue sheet (${safeName}.${ext}) at ${rateLabel} · ${formattedDurationTimecode} · ${chapters.length} ${chapters.length === 1 ? 'marker' : 'markers'}.`;
    setCueSheetActionStatus(msg);
    toast.success(`Downloaded ${safeName}.${ext}`);
  };

  const handleExportBackupJson = () => {
    const [resW, resH] = effectiveResolution.split('x').map(Number);
    const json = serializeProjectBackup({
      name: projectName || 'ClipSafe Project',
      fps: projectFps || fps || 30,
      width: Number.isFinite(resW) && resW > 0 ? resW : 1920,
      height: Number.isFinite(resH) && resH > 0 ? resH : 1080,
      durationSec: effectiveExportDuration,
      tracks,
      clips: clipList,
      markers: chapters,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const rawUrl = URL.createObjectURL(blob);
    const safeUrl = toSafeBlobUrl(rawUrl);
    if (!safeUrl) {
      URL.revokeObjectURL(rawUrl);
      setBackupStatus('Unable to prepare project backup JSON download.');
      return;
    }
    const safeName = (projectName || 'clipsafe-project').replace(/[^a-z0-9-_]/gi, '_');
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = `${safeName}.backup.json`;
    a.click();
    URL.revokeObjectURL(rawUrl);
    const msg = `Exported v2 backup (${safeName}.backup.json) · ${clipList.length} ${clipList.length === 1 ? 'clip' : 'clips'} · ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'} · ${chapters.length} ${chapters.length === 1 ? 'marker' : 'markers'}.`;
    setBackupErrors([]);
    setBackupStatus(msg);
    toast.success(`Downloaded ${safeName}.backup.json`);
  };

  const handleValidateBackupJson = () => {
    const result = validateAndMigrateProjectBackup(backupJsonInput);
    if (!result.ok) {
      setValidatedBackup(null);
      setValidatedBackupSummary(null);
      setBackupErrors(result.errors);
      setBackupStatus(`Validation failed: ${result.errors[0]}`);
      return;
    }
    const uiSummary = summarizeProjectBackup(result.backup, result.migratedFromVersion);
    setValidatedBackup(result.backup);
    setValidatedBackupSummary(uiSummary);
    setBackupErrors([]);
    const warnSuffix =
      result.warnings.length > 0
        ? ` (${result.warnings.length} ${result.warnings.length === 1 ? 'warning' : 'warnings'})`
        : '';
    setBackupStatus(`Valid backup — ${uiSummary.headline}${warnSuffix}`);
  };

  const handleApplyValidatedBackup = () => {
    if (!validatedBackup) return;
    const { project } = validatedBackup;
    const storeState = useEditorStore.getState();
    storeState.pushHistory?.('Restore project backup');

    const restoredTracks = project.tracks.map((t) => ({
      id: t.id,
      type: t.type,
      label: t.label,
      muted: t.muted,
      solo: t.solo,
      locked: t.locked,
      visible: t.visible,
      height: t.height,
      volume: t.volume,
    }));

    const restoredClipsEntries: Array<[string, Clip]> = project.clips.map((c) => [
      c.id,
      {
        id: c.id,
        trackId: c.trackId,
        type: c.type,
        sourceFileId: c.sourceFileId,
        sourceFileName: c.sourceFileName,
        startOnTimeline: c.start,
        trimStart: c.trimStart,
        trimEnd: c.trimEnd,
        duration: c.duration,
        filters: [],
        color: c.color,
        disabled: c.disabled,
        label: c.label,
        opacity: c.opacity,
        volume: c.volume,
        muted: c.muted,
        speed: c.speed,
      },
    ]);

    const restoredChapters = project.markers.map((m) => ({
      id: m.id,
      time: m.time,
      label: m.label,
      color: m.color,
    }));

    useEditorStore.setState({
      projectName: project.name,
      fps: project.fps,
      tracks: restoredTracks,
      clips: Object.fromEntries(restoredClipsEntries),
      chapters: restoredChapters,
      duration: project.durationSec,
      liveAnnouncement: `Restored project backup "${project.name}".`,
    });

    const msg = `Imported backup "${project.name}" (${project.clips.length} clips · ${project.tracks.length} tracks · ${project.markers.length} markers).`;
    setBackupStatus(msg);
    toast.success(msg);
  };

  const handleAddPresetToQueue = () => {
    const targetPresetId = activeDeliveryPresetId ?? DELIVERY_PRESETS[0].id;
    renderQueueSeqRef.current += 1;
    const job = createRenderQueueJob({
      id: `rq-${targetPresetId}-${renderQueueSeqRef.current}`,
      presetId: targetPresetId,
      projectName: projectName || 'clipsafe-export',
      durationSeconds: effectiveExportDuration,
      hardwareAccelerated: webCodecsEligibility.canAccelerate,
    });
    setRenderQueue((prev) => addRenderQueueJob(prev, job));
  };

  const handleRemoveQueueJob = (jobId: string) => {
    setRenderQueue((prev) => removeRenderQueueJob(prev, jobId));
  };

  const handleExport = async () => {
    if (offlineMediaNames.length > 0) {
      const msg = `Cannot export while ${offlineMediaNames.length} media ${offlineMediaNames.length === 1 ? 'file is' : 'files are'} offline (${offlineMediaNames.join(', ')}). Relink missing media in the Media Bin first.`;
      setValidationError(msg);
      toast.error(msg);
      return;
    }

    if (clipList.length === 0 || !media || !media.file) {
      const msg = 'Add a media clip to the timeline before exporting.';
      setValidationError(msg);
      toast.error(msg);
      return;
    }

    const primaryFile = media.file;
    setValidationError(null);
    setExporting(true);
    setExportError(null);
    setWebCodecsProgress(null);

    if (webCodecsEligibility.canAccelerate && (format === 'mp4' || format === 'webm')) {
      const controller = new AbortController();
      webCodecsAbortRef.current = controller;
      const [parsedWidth, parsedHeight] =
        effectiveResolution !== 'original' && effectiveResolution.includes('x')
          ? effectiveResolution.split('x').map((n) => Number(n))
          : [undefined, undefined];

      const activeClip = clipList.find((c) => !c.disabled && c.type === 'video');
      const trimStart = activeInOutRange
        ? activeInOutRange.start
        : activeClip && activeClip.trimStart > 0
          ? activeClip.trimStart
          : undefined;
      const trimEnd = activeInOutRange
        ? activeInOutRange.end
        : activeClip && activeClip.trimEnd > 0
          ? activeClip.trimEnd
          : undefined;

      const wcResult = await transcodeWithWebCodecs({
        file: primaryFile,
        format,
        width: parsedWidth && Number.isFinite(parsedWidth) ? parsedWidth : undefined,
        height: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : undefined,
        fps,
        videoBitrateBps: effectiveVideoBitrateKbps ? effectiveVideoBitrateKbps * 1000 : undefined,
        audioBitrateBps: effectiveAudioBitrateKbps ? effectiveAudioBitrateKbps * 1000 : undefined,
        trimStart,
        trimEnd,
        onProgress: (p) => setWebCodecsProgress(Math.round(p * 100)),
        signal: controller.signal,
      });

      webCodecsAbortRef.current = null;

      if (wcResult.status === 'success') {
        const url = URL.createObjectURL(wcResult.blob);
        const safeName = (projectName || 'clipsafe-export').replace(/[^a-z0-9-_]/gi, '_');
        triggerDownload(url, `${safeName}.${format}`);
        toast.success(`Exported ${safeName}.${format} (WebCodecs Hardware)`);
        setExporting(false);
        setWebCodecsProgress(null);
        return;
      }

      if (wcResult.status === 'cancelled') {
        setExporting(false);
        setWebCodecsProgress(null);
        setExportError(null);
        return;
      }

      // Structured fallback -> seamlessly continue with FFmpeg.wasm below
      setWebCodecsProgress(null);
    }

    const { args, outputFileName, virtualFiles, inputClipIds } = buildExportArgs(exportOptions);

    const result = await runFFmpegSession(
      { label: 'Exporting video...', showOverlay: false },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile(outputFileName);
        for (const vf of virtualFiles) {
          trackFile(vf.name);
        }

        if (inputClipIds && inputClipIds.length > 1) {
          for (let i = 0; i < inputClipIds.length; i++) {
            const c = clips[inputClipIds[i]];
            const clipMedia = c ? mediaFiles.find((m) => m.id === c.sourceFileId) : media;
            const inputFile = clipMedia?.file ?? primaryFile;
            const targetName = `input${i}`;
            trackFile(targetName);
            await ffmpeg.writeFile(targetName, await fetchFile(inputFile));
          }
        } else {
          trackFile('input');
          await ffmpeg.writeFile('input', await fetchFile(primaryFile));
        }

        if (virtualFiles.length > 0) {
          await ensureCaptionFont(ffmpeg);
          for (const vf of virtualFiles) {
            await ffmpeg.writeFile(vf.name, vf.content);
          }
        }

        await exec(args);

        const data = await ffmpeg.readFile(outputFileName);
        const mime =
          format === 'mp3'
            ? 'audio/mpeg'
            : format === 'wav'
              ? 'audio/wav'
              : format === 'gif'
                ? 'image/gif'
                : `video/${format}`;
        const blob = new Blob([data as unknown as BlobPart], { type: mime });
        const url = URL.createObjectURL(blob);
        const safeName = (projectName || 'clipsafe-export').replace(/[^a-z0-9-_]/gi, '_');
        triggerDownload(url, `${safeName}.${format}`);
        toast.success(`Exported ${safeName}.${format}`);
      }
    );

    setExporting(false);

    if (result.status === 'error') {
      setExportError(result.error);
      toast.error('Export failed. See error details below.');
    } else if (result.status === 'cancelled') {
      setExportError(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
      <Card
        padding={0}
        elevation="med"
        className="bg-card border border-border rounded-2xl shadow-elevated w-full max-w-lg p-5"
      >
        <VStack gap={4}>
          <HStack align="center" justify="between">
            <HStack align="center" gap={2}>
              <Heading level={2} weight="semibold" className="text-sm">
                Export Project
              </Heading>
              <Badge
                variant={webCodecsEligibility.canAccelerate ? 'default' : 'secondary'}
                data-testid="export-engine-badge"
                className="text-3xs"
              >
                {webCodecsEligibility.badgeLabel}
              </Badge>
            </HStack>
            <IconButton variant="ghost" className="h-7 w-7" onClick={handleClose} aria-label="Close export modal">
              <X className="w-4 h-4" aria-hidden="true" />
            </IconButton>
          </HStack>

          {/* Export Presets */}
          <VStack gap={1.5}>
            <HStack align="center" gap={1} className="text-3xs font-semibold uppercase text-muted-foreground">
              <Sparkles className="w-3 h-3 text-primary" aria-hidden="true" />
              <Text as="span" weight="semibold" color="secondary" className="text-3xs uppercase">
                Export Presets
              </Text>
            </HStack>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5" role="group" aria-label="Export presets">
            {EXPORT_PRESET_PROFILES.map((preset) => {
              const isSelected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`export-preset-${preset.id}`}
                  title={preset.description}
                  onClick={() => applyPresetProfile(preset.id)}
                  className={cn(
                    'min-h-[36px] min-w-[24px] px-2 py-1.5 rounded-md border text-3xs font-medium transition-colors text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <div className="truncate">{preset.shortLabel}</div>
                  <div className="text-3xs opacity-70 truncate">{preset.badge}</div>
                </button>
              );
            })}
          </div>
        </VStack>

        {/* Broadcast & Social Delivery Presets */}
        <VStack gap={1.5}>
          <Text as="span" weight="semibold" color="secondary" className="text-3xs uppercase">
            Delivery Presets (Broadcast &amp; Social)
          </Text>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="Delivery presets">
            {DELIVERY_PRESETS.map((preset) => {
              const isSelected = activeDeliveryPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`delivery-preset-${preset.id}`}
                  title={preset.description}
                  onClick={() => applyDeliveryPreset(preset.id)}
                  className={cn(
                    'min-h-[36px] min-w-[24px] px-2 py-1.5 rounded-md border text-3xs font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <div className="truncate font-semibold">{preset.name}</div>
                  <div className="text-3xs opacity-75 truncate">
                    {preset.aspectRatio} · {preset.targetLufs} LUFS
                  </div>
                </button>
              );
            })}
          </div>
          <Text
            as="p"
            role="status"
            aria-live="polite"
            data-testid="delivery-preset-status"
            color="secondary"
            className="text-3xs font-mono bg-muted/30 rounded px-2 py-1"
          >
            {activeDeliveryPreset
              ? formatDeliveryPresetSummary(activeDeliveryPreset, effectiveExportDuration)
              : 'Select a broadcast or social delivery preset to apply target LUFS loudness and bitrate sizing.'}
          </Text>
        </VStack>

        {/* Batch Render Queue & Delivery Planner */}
        <Card
          padding={0}
          data-testid="render-queue-section"
          className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2"
        >
          <VStack gap={1.5}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" weight="semibold" color="secondary" className="text-3xs uppercase">
                Batch Render Queue
              </Text>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="render-queue-add-btn"
              onClick={handleAddPresetToQueue}
              disabled={exporting || renderQueue.length >= 12}
              className="h-7 min-h-[24px] px-2 text-3xs gap-1"
            >
              Add Preset to Queue
            </Button>
          </HStack>
          {renderQueue.length > 0 && (
            <ul
              data-testid="render-queue-list"
              className="space-y-1 max-h-28 overflow-y-auto"
            >
              {renderQueue.map((job) => (
                <li
                  key={job.id}
                  data-testid={`render-queue-item-${job.id}`}
                  className="flex items-center justify-between gap-2 rounded bg-background/80 border border-border/60 px-2 py-1 text-3xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-foreground truncate">{job.outputFilename}</div>
                    <div className="text-muted-foreground font-mono truncate">
                      {job.label} · ~{job.estimatedSizeMb.toFixed(1)} MB · ~{Math.round(job.estimatedRenderSeconds)}s
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`render-queue-remove-${job.id}`}
                    aria-label={`Remove ${job.outputFilename} from render queue`}
                    onClick={() => handleRemoveQueueJob(job.id)}
                    className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Text
            as="p"
            role="status"
            aria-live="polite"
            data-testid="render-queue-status"
            color="secondary"
            className="text-3xs font-mono"
          >
            {renderQueueSummary.summary}
          </Text>
          </VStack>
        </Card>

        {/* Format, Resolution, FPS */}
        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <Label htmlFor={`${baseId}-format`} className="text-2xs font-normal text-muted-foreground block mb-1">Format</Label>
            <Select
              value={format}
              onValueChange={(v) => {
                setFormat(v);
                setActivePresetId(null);
                setActiveDeliveryPresetId(null);
                setFramingMode(undefined);
                setCustomAudioBitrateKbps(undefined);
              }}
            >
              <SelectTrigger id={`${baseId}-format`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="mp4">MP4 (H.264)</SelectItem>
                <SelectItem value="webm">WebM (VP9)</SelectItem>
                <SelectItem value="gif">GIF</SelectItem>
                <SelectItem value="mp3">MP3 (Audio)</SelectItem>
                <SelectItem value="wav">WAV (Lossless Audio)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor={`${baseId}-resolution`} className="text-2xs font-normal text-muted-foreground block mb-1">Resolution</Label>
            <Select
              value={effectiveResolution}
              onValueChange={(v) => {
                setResolution(v);
                setActivePresetId(null);
                setActiveDeliveryPresetId(null);
                setFramingMode(undefined);
              }}
              disabled={isAudioOnly}
            >
              <SelectTrigger id={`${baseId}-resolution`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="original">Original</SelectItem>
                <SelectItem value="3840x2160">4K (2160p)</SelectItem>
                <SelectItem value="1920x1080">1080p HD</SelectItem>
                <SelectItem value="1080x1920">1080×1920 (9:16)</SelectItem>
                <SelectItem value="1280x720">720p</SelectItem>
                <SelectItem value="854x480">480p</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor={`${baseId}-fps`} className="text-2xs font-normal text-muted-foreground block mb-1">Frame Rate</Label>
            <Select
              value={String(fps)}
              onValueChange={(v) => {
                setFps(Number(v));
                setActivePresetId(null);
                setActiveDeliveryPresetId(null);
              }}
              disabled={isAudioOnly}
            >
              <SelectTrigger id={`${baseId}-fps`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="24">24 fps</SelectItem>
                <SelectItem value="25">25 fps</SelectItem>
                <SelectItem value="30">30 fps</SelectItem>
                <SelectItem value="60">60 fps</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Quality / CRF */}
        {!isAudioOnly && format !== 'gif' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-2xs">
              <span className="text-muted-foreground">
                {discordPlan?.videoBitrateKbps
                  ? `Target Bitrate: ${discordPlan.videoBitrateKbps} kbps (auto-sized under 10 MB)`
                  : activeDeliveryPreset
                    ? `Delivery Bitrate: ${activeDeliveryPreset.videoBitrateMbps} Mbps · ${activeDeliveryPreset.targetLufs} LUFS`
                    : `Quality (CRF: ${crf} — lower is higher quality)`}
              </span>
              <span className="font-mono text-foreground">{crf <= 18 ? 'High' : crf <= 24 ? 'Balanced' : 'Compact'}</span>
            </div>
            <Slider
              value={[crf]}
              onValueChange={([v]) => {
                setCrf(v);
                setQuality(v <= 18 ? 'high' : v <= 26 ? 'medium' : 'low');
                setActivePresetId(null);
                setActiveDeliveryPresetId(null);
              }}
              min={12}
              max={35}
              step={1}
            />
          </div>
        )}

        {/* Export Engine Selector */}
        <div className="space-y-1.5 py-1.5 border-t border-border/60">
          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor={`${baseId}-engine`}
              className="text-2xs font-medium text-foreground flex items-center gap-1.5"
            >
              <Cpu className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              Export Engine
            </Label>
            <Select
              value={enginePreference}
              onValueChange={(v) => setEnginePreference(v === 'ffmpeg' ? 'ffmpeg' : 'auto')}
              disabled={exporting}
            >
              <SelectTrigger
                id={`${baseId}-engine`}
                data-testid="export-engine-select"
                className="h-7 w-56 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto (WebCodecs Hardware)</SelectItem>
                <SelectItem value="ffmpeg">FFmpeg.wasm (Universal)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p
            data-testid="export-engine-status"
            className="text-3xs text-muted-foreground"
          >
            {webCodecsEligibility.statusText}
          </p>
        </div>

        {/* Export In/Out Range Toggle */}
        {hasValidInOutRange && inPoint !== null && outPoint !== null && (
          <div
            data-testid="export-in-out-range-row"
            className="flex items-center justify-between gap-2 py-1.5 border-t border-border/60"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Scissors className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <Label
                  htmlFor={`${baseId}-in-out-range`}
                  className="text-xs font-medium block cursor-pointer"
                >
                  Export In/Out range only
                </Label>
                <span className="text-3xs text-muted-foreground font-mono">
                  {inPoint.toFixed(2)}s – {outPoint.toFixed(2)}s ({(outPoint - inPoint).toFixed(2)}s trimmed)
                </span>
              </div>
            </div>
            <Switch
              id={`${baseId}-in-out-range`}
              checked={exportRangeOnly}
              onCheckedChange={setExportRangeOnly}
              aria-label="Export In/Out range only"
            />
          </div>
        )}

        {/* Burn Captions */}
        {!isAudioOnly && (
          <div className="flex items-center justify-between py-1 border-t border-border/60">
            <div className="flex items-center gap-2">
              <Captions className="w-4 h-4 text-muted-foreground" />
              <div>
                <span className="text-xs font-medium">Burn-in Captions</span>
                {captions.length > 0 && (
                  <span className="text-3xs text-muted-foreground ml-2">
                    {captions.reduce((n, s) => n + s.words.filter((w) => !w.deleted).length, 0)} words
                  </span>
                )}
              </div>
            </div>
            <Switch checked={burnCaptions} onCheckedChange={setBurnCaptions} disabled={captions.length === 0} />
          </div>
        )}

        {/* Sidecar Subtitles (.SRT / .VTT) */}
        {captions.length > 0 && (
          <div
            data-testid="export-sidecar-subtitles-row"
            className="flex items-center justify-between gap-2 py-1.5 border-t border-border/60"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Captions className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span className="text-xs font-medium block">Sidecar Subtitles</span>
                <span className="text-3xs text-muted-foreground">
                  Download clean .SRT or .VTT alongside your export
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadSidecarSubtitles('srt')}
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-xs gap-1"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Download .SRT
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadSidecarSubtitles('vtt')}
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-xs gap-1"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Download .VTT
              </Button>
            </div>
          </div>
        )}

        {/* Chapters Export (YouTube / Podcast JSON / WebVTT) */}
        <div
          data-testid="export-chapters-section"
          className="space-y-1.5 py-1.5 border-t border-border/60"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bookmark className="w-4 h-4 text-amber-500 flex-shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span className="text-xs font-medium block">Chapters Export</span>
                <span className="text-3xs text-muted-foreground">
                  {chapters.length > 0
                    ? `${youtubeChaptersExport.chapterCount} YouTube ${youtubeChaptersExport.chapterCount === 1 ? 'chapter' : 'chapters'} · Podcast JSON · WebVTT`
                    : 'No timeline markers yet — press M on timeline to add chapters'}
                </span>
              </div>
            </div>
            {chapters.length === 0 ? (
              <button
                type="button"
                aria-expanded={showChaptersSection}
                data-testid="export-chapters-toggle"
                onClick={() => setShowChaptersSection((prev) => !prev)}
                className="text-3xs text-muted-foreground hover:text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
              >
                {showChaptersSection ? 'Hide' : 'Show'}
              </button>
            ) : (
              <CopyChaptersButton />
            )}
          </div>

          {(chapters.length > 0 || showChaptersSection) && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="export-copy-youtube-chapters"
                  onClick={() => {
                    void handleCopyYouTubeChapters();
                  }}
                  className="h-7 min-h-[24px] px-2 text-xs gap-1"
                >
                  Copy YouTube Chapters
                </Button>
                {chapters.length > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="export-download-podcast-chapters"
                      onClick={() => handleDownloadChaptersFile('podcast-json')}
                      className="h-7 min-h-[24px] px-2 text-xs gap-1"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      Podcast JSON
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="export-download-webvtt-chapters"
                      onClick={() => handleDownloadChaptersFile('webvtt')}
                      className="h-7 min-h-[24px] px-2 text-xs gap-1"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      WebVTT
                    </Button>
                  </>
                )}
              </div>
              {chapters.length > 0 && youtubeChaptersExport.warnings.length > 0 && (
                <p
                  data-testid="export-chapters-warning"
                  className="text-3xs text-amber-800 dark:text-amber-200 bg-amber-500/10 rounded px-2 py-1"
                >
                  {youtubeChaptersExport.warnings.join(' ')}
                </p>
              )}
              <p
                role="status"
                aria-live="polite"
                data-testid="export-chapters-status"
                className="text-3xs font-mono text-muted-foreground"
              >
                {chaptersStatus ||
                  (chapters.length > 0
                    ? `Ready: ${youtubeChaptersExport.chapterCount} chapter line(s) formatted for YouTube, Podcast 2.0 JSON, and WebVTT.`
                    : 'Add timeline markers (M) to copy YouTube timestamps or export Podcast JSON / WebVTT.')}
              </p>
            </div>
          )}
        </div>

        {/* SMPTE Timecode & Marker Cue Sheet */}
        <Card
          padding={0}
          data-testid="timecode-cuesheet-panel"
          className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2"
        >
          <VStack gap={1.5}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" weight="semibold" color="secondary" className="text-3xs uppercase">
                SMPTE Timecode &amp; Marker Cue Sheet
              </Text>
              <HStack
                align="center"
                gap={1}
                role="group"
                aria-label="SMPTE timecode frame rate"
              >
              {TIMECODE_SELECTOR_RATES.map((rateId) => {
                const preset = TIMECODE_RATE_PRESET_MAP.get(rateId);
                if (!preset) return null;
                const isSelected = selectedTimecodeRate === rateId;
                return (
                  <button
                    key={rateId}
                    type="button"
                    aria-pressed={isSelected}
                    data-testid={`timecode-rate-${rateId}`}
                    onClick={() => {
                      setSelectedTimecodeRate(rateId);
                      setCueSheetActionStatus('');
                    }}
                    className={cn(
                      'min-h-[24px] min-w-[24px] px-1.5 py-0.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'border-primary bg-primary/15 text-foreground'
                        : 'border-border bg-background/60 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
              </HStack>
            </HStack>
            <HStack align="center" wrap="wrap" gap={1.5}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="export-cuesheet-csv"
              onClick={() => handleDownloadCueSheet('csv')}
              className="h-7 min-h-[24px] px-2 text-xs gap-1"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Export Cue Sheet (.csv)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="export-cuesheet-md"
              onClick={() => handleDownloadCueSheet('md')}
              className="h-7 min-h-[24px] px-2 text-xs gap-1"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Export Cue Sheet (.md)
            </Button>
          </HStack>
          <Text
            as="p"
            role="status"
            aria-live="polite"
            data-testid="timecode-cuesheet-status"
            color="secondary"
            className="text-3xs font-mono"
          >
            {cueSheetActionStatus ||
              `Duration ${formattedDurationTimecode} (${activeTimecodePreset?.label ?? selectedTimecodeRate}) · ${chapters.length} ${chapters.length === 1 ? 'marker' : 'markers'}`}
          </Text>
          </VStack>
        </Card>

        {/* Project Backup JSON Export / Validate & Import */}
        <Card
          padding={0}
          data-testid="project-backup-panel"
          className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2"
        >
          <VStack gap={1.5}>
            <HStack align="center" justify="between" gap={2}>
              <HStack align="center" gap={1.5} className="min-w-0">
                <Text as="span" weight="semibold" color="secondary" className="text-3xs uppercase">
                  Project Backup JSON
                </Text>
                {validatedBackupSummary && (
                  <Badge
                    variant="secondary"
                    data-testid="project-backup-badge"
                    className="text-3xs"
                  >
                    {validatedBackupSummary.migrationBadge ?? validatedBackupSummary.versionBadge}
                  </Badge>
                )}
              </HStack>
              <button
                type="button"
                aria-expanded={showBackupValidator}
                data-testid="toggle-backup-validator"
                onClick={() => setShowBackupValidator((prev) => !prev)}
                className="text-3xs text-muted-foreground hover:text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
              >
                {showBackupValidator ? 'Hide validator' : 'Validate / Import JSON'}
              </button>
            </HStack>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="export-backup-json"
              aria-label="Export project backup as JSON"
              onClick={handleExportBackupJson}
              className="h-7 min-h-[24px] px-2 text-xs gap-1"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Export Backup (.json)
            </Button>
          </div>
          {showBackupValidator && (
            <div className="space-y-1.5 pt-1">
              <textarea
                aria-label="Project backup JSON payload"
                data-testid="backup-json-input"
                value={backupJsonInput}
                onChange={(e) => {
                  setBackupJsonInput(e.target.value);
                  setValidatedBackup(null);
                  setValidatedBackupSummary(null);
                  setBackupErrors([]);
                }}
                rows={3}
                placeholder='Paste ClipSafe v1 or v2 project backup JSON...'
                className="w-full rounded border border-border bg-background px-2 py-1 text-3xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="validate-backup-json"
                  onClick={handleValidateBackupJson}
                  className="h-7 min-h-[24px] px-2 text-xs"
                >
                  Validate &amp; Migrate JSON
                </Button>
                {validatedBackup && (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="import-backup-json"
                    onClick={handleApplyValidatedBackup}
                    className="h-7 min-h-[24px] px-2 text-xs"
                  >
                    Restore Validated Backup
                  </Button>
                )}
              </div>
              {backupErrors.length > 0 && (
                <ul
                  role="alert"
                  data-testid="project-backup-errors"
                  className="space-y-0.5 text-3xs text-destructive bg-destructive/10 rounded px-2 py-1"
                >
                  {backupErrors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <Text
            as="p"
            role="status"
            aria-live="polite"
            data-testid="project-backup-status"
            color="secondary"
            className="text-3xs font-mono"
          >
            {backupStatus ||
              `Schema v2 · ${clipList.length} ${clipList.length === 1 ? 'clip' : 'clips'} · ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'} · ${chapters.length} ${chapters.length === 1 ? 'marker' : 'markers'}`}
          </Text>
          </VStack>
        </Card>

        {/* Export Preflight Health Check */}
        <Card
          padding={0}
          data-testid="export-preflight-panel"
          className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2"
        >
          <VStack gap={1.5}>
            <HStack align="center" justify="between" gap={2}>
              <HStack align="center" gap={1.5} className="min-w-0">
                <Text as="span" weight="semibold" color="secondary" className="text-3xs uppercase">
                  Export Preflight
                </Text>
                <Badge
                  variant={
                    !preflightReport.ready
                      ? 'destructive'
                      : preflightReport.warningCount > 0
                        ? 'secondary'
                        : 'default'
                  }
                  data-testid="export-preflight-badge"
                  className="text-3xs"
                >
                  {!preflightReport.ready
                    ? `Blocked (${preflightReport.errorCount})`
                    : preflightReport.warningCount > 0
                      ? `${preflightReport.warningCount} ${preflightReport.warningCount === 1 ? 'Warning' : 'Warnings'}`
                      : 'Ready'}
                </Badge>
              </HStack>
              {preflightReport.issues.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showPreflightIssues}
                  onClick={() => setShowPreflightIssues((prev) => !prev)}
                  className="text-3xs text-muted-foreground hover:text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
                >
                  {showPreflightIssues ? 'Hide details' : 'Show details'}
                </button>
              )}
            </HStack>
            <Text
              as="p"
              role="status"
              aria-live="polite"
              data-testid="export-preflight-status"
              color="secondary"
              className="text-3xs"
            >
              {preflightReport.summary}
            </Text>
            {showPreflightIssues && preflightReport.issues.length > 0 && (
              <ul
                data-testid="export-preflight-issues"
                className="space-y-1 pt-0.5 text-3xs"
              >
                {preflightReport.issues.map((issue) => (
                  <li
                    key={issue.id}
                    data-testid={`preflight-issue-${issue.code}`}
                    className={cn(
                      'flex items-start gap-1.5 rounded px-1.5 py-0.5',
                      issue.severity === 'error'
                        ? 'bg-destructive/10 text-destructive'
                        : 'bg-amber-500/10 text-amber-800 dark:text-amber-200',
                    )}
                  >
                    <span className="font-mono uppercase shrink-0">[{issue.severity}]</span>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </VStack>
        </Card>

        {/* Summary */}
        <Card padding={0} className="text-3xs text-muted-foreground bg-muted/20 p-2 rounded-md border border-border/50">
          <VStack gap={1.5}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" color="secondary" className="text-3xs">
                {clipList.length} clip(s) · {tracks.length} track(s) · 100% browser-local rendering
              </Text>
              <Text
                as="span"
                data-testid="export-estimated-size"
                weight="medium"
                className="font-mono text-3xs text-foreground whitespace-nowrap"
              >
                Estimated size: {estimatedBytes > 0 ? `~${formatBytes(estimatedBytes)}` : '—'}
              </Text>
            </HStack>
            <HStack wrap="wrap" gap={1}>
              {summary.map((item, i) => (
                <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded bg-background border border-border text-foreground/80">
                  {item}
                </span>
              ))}
            </HStack>
          </VStack>
        </Card>

        {exporting && (
          <VStack gap={1}>
            <Progress value={webCodecsProgress ?? progress} className="h-2" />
            <Text as="span" color="secondary" className="text-3xs">
              {webCodecsProgress !== null
                ? `Hardware-accelerating via WebCodecs... ${webCodecsProgress}%`
                : `Rendering locally in browser... ${progress}%`}
            </Text>
          </VStack>
        )}

        {offlineMediaNames.length > 0 && (
          <div
            role="alert"
            data-testid="export-offline-media-warning"
            className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
          >
            <strong>Missing Media ({offlineMediaNames.length}):</strong> Relink{' '}
            {offlineMediaNames.join(', ')} in the Media Bin before exporting.
          </div>
        )}

        {validationError && (
          <div
            id={validationErrorId}
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {validationError}
          </div>
        )}

        {!exporting && exportError && (
          <ErrorRecoveryBanner error={exportError} titlePrefix="Export failed" />
        )}

        <Divider variant="subtle" />

        <HStack justify="end" gap={2} className="pt-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowBatch(true)}
            onPointerEnter={prefetchBatchExportModal}
            onFocus={prefetchBatchExportModal}
            disabled={exporting}
            className="gap-1 mr-auto text-xs"
          >
            <Layers className="w-3.5 h-3.5" /> Batch Export
          </Button>
          <Button variant="outline" size="sm" onClick={handleCancel} className="text-xs">Cancel</Button>
          <Button
            size="sm"
            onClick={handleExport}
            disabled={exporting || clipList.length === 0 || offlineMediaNames.length > 0}
            aria-describedby={validationError ? validationErrorId : undefined}
            className="gap-1.5 text-xs"
          >
            {exporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : exportError ? (
              <RotateCw className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {exportError ? 'Retry Export' : `Export ${format.toUpperCase()}`}
          </Button>
        </HStack>
        </VStack>
      </Card>
    </div>
  );
}
