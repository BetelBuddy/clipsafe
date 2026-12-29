import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';

export type ConfigCategoryKey =
  | 'cutTrimTransformSpeed'
  | 'colorFilters'
  | 'proColor'
  | 'audio'
  | 'transitions'
  | 'formatSocial'
  | 'textCaptions'
  | 'combineExtract'
  | 'stabilizeAi';

export const CATEGORY_CONFIG_LOADERS: Record<
  ConfigCategoryKey,
  () => Promise<Record<string, FilterToolConfig>>
> = {
  cutTrimTransformSpeed: () =>
    import('./cutTrimTransformSpeed').then((m) => m.CUT_TRIM_TRANSFORM_SPEED_CONFIGS),
  colorFilters: () =>
    import('./colorFilters').then((m) => m.COLOR_FILTERS_CONFIGS),
  proColor: () =>
    import('./proColor').then((m) => m.PRO_COLOR_CONFIGS),
  audio: () =>
    import('./audio').then((m) => m.AUDIO_CONFIGS),
  transitions: () =>
    import('./transitions').then((m) => m.TRANSITIONS_CONFIGS),
  formatSocial: () =>
    import('./formatSocial').then((m) => m.FORMAT_SOCIAL_CONFIGS),
  textCaptions: () =>
    import('./textCaptions').then((m) => m.TEXT_CAPTIONS_CONFIGS),
  combineExtract: () =>
    import('./combineExtract').then((m) => m.COMBINE_EXTRACT_CONFIGS),
  stabilizeAi: () =>
    import('./stabilizeAi').then((m) => m.STABILIZE_AI_CONFIGS),
};

export const TOOL_TO_CONFIG_CATEGORY: Record<string, ConfigCategoryKey> = {
  AcesConvertTool: 'proColor',
  AnimatedCaptionSlideTool: 'textCaptions',
  ApngMakerTool: 'formatSocial',
  AspectRatioTool: 'cutTrimTransformSpeed',
  AudioClickRemoveTool: 'stabilizeAi',
  AudioDelayTool: 'audio',
  AudioFadeTool: 'audio',
  AudioHumRemoveTool: 'stabilizeAi',
  AudioOnlyExportTool: 'formatSocial',
  AudioReverseTool: 'audio',
  AudioSpeedTool: 'audio',
  AudioVisualizerTool: 'audio',
  AutoCaptionStyleTool: 'textCaptions',
  AutoColorCorrectAiTool: 'stabilizeAi',
  AutoEnhanceTool: 'stabilizeAi',
  AutoLevelsTool: 'colorFilters',
  AutoReframeTool: 'stabilizeAi',
  AutoRotateFixTool: 'stabilizeAi',
  Av1EncodeTool: 'formatSocial',
  BackgroundRemoveTool: 'stabilizeAi',
  BassBoostTool: 'audio',
  BitrateGraphTool: 'combineExtract',
  BlackWhiteTool: 'colorFilters',
  BlurBackgroundTool: 'textCaptions',
  BlurTool: 'colorFilters',
  BoomerangTool: 'cutTrimTransformSpeed',
  BorderFrameTool: 'textCaptions',
  CaptionBoxTool: 'textCaptions',
  CaptionColorTool: 'textCaptions',
  CaptionFadeInTool: 'textCaptions',
  CaptionGradientBgTool: 'textCaptions',
  CaptionOutlineTool: 'textCaptions',
  CaptionPositionTool: 'textCaptions',
  CaptionShadowTool: 'textCaptions',
  CaptionSizeTool: 'textCaptions',
  CaptionStrokeTool: 'textCaptions',
  CartoonTool: 'colorFilters',
  ChromaKeyTool: 'colorFilters',
  ChromaticAberrationTool: 'colorFilters',
  CinematicOrangeTealTool: 'proColor',
  CircleWipeTransitionTool: 'transitions',
  ClockWipeTransitionTool: 'transitions',
  ColorBalanceTool: 'colorFilters',
  ColorHistogramTool: 'combineExtract',
  ColorMatchTool: 'proColor',
  CompressorTool: 'audio',
  CountdownTimerTool: 'textCaptions',
  CropTool: 'cutTrimTransformSpeed',
  CrossDissolveTool: 'combineExtract',
  CrossZoomTransitionTool: 'transitions',
  CurvesTool: 'colorFilters',
  DeEsserTool: 'audio',
  DeadPixelFixTool: 'stabilizeAi',
  DeinterlaceTool: 'formatSocial',
  DenoiseTool: 'colorFilters',
  DitherTool: 'colorFilters',
  DuotoneTool: 'colorFilters',
  DurationInfoTool: 'combineExtract',
  EchoTool: 'audio',
  EdgeDetectTool: 'colorFilters',
  EmbossTool: 'colorFilters',
  EqualizerTool: 'audio',
  EveryNthFrameTool: 'combineExtract',
  ExposureFixTool: 'proColor',
  ExtractFramesTool: 'formatSocial',
  ExtractSegmentTool: 'cutTrimTransformSpeed',
  FaceTrackZoomTool: 'stabilizeAi',
  FacebookCoverTool: 'formatSocial',
  FadeBlackTransitionTool: 'transitions',
  FadeToBlackTool: 'cutTrimTransformSpeed',
  FadeTool: 'colorFilters',
  FadeWhiteTransitionTool: 'transitions',
  FalseColorTool: 'proColor',
  FilmBurnTransitionTool: 'transitions',
  FilmGrainTool: 'colorFilters',
  FilmPrintTool: 'proColor',
  FirstFrameTool: 'combineExtract',
  FitToCanvasTool: 'cutTrimTransformSpeed',
  FlickerRemoveTool: 'stabilizeAi',
  FlipTool: 'cutTrimTransformSpeed',
  FrameAtTimeTool: 'combineExtract',
  FrameCountTool: 'combineExtract',
  FreezeFrameTool: 'cutTrimTransformSpeed',
  FujiVelviaTool: 'proColor',
  GlitchTool: 'colorFilters',
  GlitchTransitionTool: 'transitions',
  Grid2x2Tool: 'combineExtract',
  Grid3x3Tool: 'combineExtract',
  HalftoneTool: 'colorFilters',
  HdrToSdrTool: 'proColor',
  HorizonLevelTool: 'stabilizeAi',
  HueShiftTool: 'colorFilters',
  ImageOverlayTool: 'textCaptions',
  InstagramReelsTool: 'formatSocial',
  InvertTool: 'colorFilters',
  IrisInTransitionTool: 'transitions',
  IrisOutTransitionTool: 'transitions',
  KaraokeCaptionsTool: 'textCaptions',
  KenBurnsTool: 'cutTrimTransformSpeed',
  KodachromeTool: 'proColor',
  KodakPortraTool: 'proColor',
  LastFrameTool: 'combineExtract',
  LensCorrectionTool: 'cutTrimTransformSpeed',
  LinkedInVideoTool: 'formatSocial',
  LogToRec709Tool: 'proColor',
  LoudnormTool: 'audio',
  LowerThirdTool: 'textCaptions',
  LutImportTool: 'proColor',
  MirrorTool: 'colorFilters',
  MotionBlurTool: 'colorFilters',
  MultiLineCaptionsTool: 'textCaptions',
  NightVisionTool: 'colorFilters',
  NoiseGateTool: 'audio',
  ObjectBlurTool: 'stabilizeAi',
  OilPaintTool: 'colorFilters',
  OverlayBlendTool: 'combineExtract',
  PadTool: 'cutTrimTransformSpeed',
  PencilSketchTool: 'colorFilters',
  PinterestPinTool: 'formatSocial',
  PipTool: 'combineExtract',
  PitchShiftTool: 'audio',
  PixelateTool: 'colorFilters',
  PosterizeTool: 'colorFilters',
  ProResExportTool: 'formatSocial',
  ProgressBarTool: 'textCaptions',
  PushTransitionTool: 'transitions',
  RemoveSilenceTool: 'cutTrimTransformSpeed',
  RgbParadeTool: 'proColor',
  RollingShutterFixTool: 'stabilizeAi',
  RotateTool: 'cutTrimTransformSpeed',
  Scale2xTool: 'cutTrimTransformSpeed',
  SceneDetectTool: 'cutTrimTransformSpeed',
  ScrollingTextTool: 'textCaptions',
  SdrToHdrTool: 'proColor',
  SepiaTool: 'colorFilters',
  ShakeReduceTool: 'stabilizeAi',
  SharpenTool: 'colorFilters',
  SideBySideTool: 'combineExtract',
  SilenceDetectTool: 'combineExtract',
  SkinToneFixTool: 'proColor',
  SlideDownTransitionTool: 'transitions',
  SlideLeftTransitionTool: 'transitions',
  SlideRightTransitionTool: 'transitions',
  SlideUpTransitionTool: 'transitions',
  SlowMotionTool: 'cutTrimTransformSpeed',
  SmartCropAiTool: 'stabilizeAi',
  SolarizeTool: 'colorFilters',
  SpeedChangeTool: 'cutTrimTransformSpeed',
  Spin360TransitionTool: 'transitions',
  SplitScreenTool: 'combineExtract',
  SplitToneTool: 'proColor',
  SquareExportTool: 'formatSocial',
  SrtBurnInTool: 'textCaptions',
  StackVerticalTool: 'combineExtract',
  StepPrintTool: 'cutTrimTransformSpeed',
  StereoWidenTool: 'audio',
  StoriesExportTool: 'formatSocial',
  SyncAudioVideoTool: 'stabilizeAi',
  TextOverlayTool: 'textCaptions',
  ThermalTool: 'colorFilters',
  ThumbnailGeneratorTool: 'formatSocial',
  ThumbnailGridTool: 'combineExtract',
  TikTok916Tool: 'formatSocial',
  TiltShiftTool: 'colorFilters',
  TimelapseTool: 'cutTrimTransformSpeed',
  TimestampOverlayTool: 'textCaptions',
  TrebleBoostTool: 'audio',
  TwitterXVideoTool: 'formatSocial',
  UppercaseCaptionsTool: 'textCaptions',
  UpscaleAiTool: 'stabilizeAi',
  VectorscopeTool: 'proColor',
  VideoStabilizeTool: 'stabilizeAi',
  VignetteTool: 'colorFilters',
  VintageTool: 'colorFilters',
  VolumeNormalizeTool: 'audio',
  WaveformMonitorTool: 'proColor',
  WebpMakerTool: 'formatSocial',
  WhipPanTransitionTool: 'transitions',
  WhiteBalanceAutoTool: 'proColor',
  WipeLeftTransitionTool: 'transitions',
  WipeRightTransitionTool: 'transitions',
  YouTubeShortsTool: 'formatSocial',
  ZebraStripesTool: 'proColor',
  ZoomInTransitionTool: 'transitions',
  ZoomOutTransitionTool: 'transitions',
};

const categoryCache = new Map<ConfigCategoryKey, Promise<Record<string, FilterToolConfig>>>();

export function loadCategoryConfigs(
  category: ConfigCategoryKey,
): Promise<Record<string, FilterToolConfig>> {
  let cached = categoryCache.get(category);
  if (!cached) {
    cached = CATEGORY_CONFIG_LOADERS[category]().catch((err) => {
      categoryCache.delete(category);
      throw err;
    });
    categoryCache.set(category, cached);
  }
  return cached;
}

export async function loadToolConfig(componentName: string): Promise<FilterToolConfig> {
  const category = TOOL_TO_CONFIG_CATEGORY[componentName];
  if (!category) {
    throw new Error(`Missing tool config for ${componentName}`);
  }
  const configs = await loadCategoryConfigs(category);
  const cfg = configs[componentName];
  if (!cfg) {
    throw new Error(`Missing tool config for ${componentName} in category ${category}`);
  }
  return cfg;
}

export function clearToolConfigCache(): void {
  categoryCache.clear();
}
