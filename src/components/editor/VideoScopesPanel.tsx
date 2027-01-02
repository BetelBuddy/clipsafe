import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  computeHistogram,
  computeLumaWaveform,
  computeRgbParade,
  computeVectorscope,
  type VideoScopeMode,
} from '@/lib/videoScopes';
import {
  COLOR_LOOK_PRESETS,
  buildCssFilterFromLook,
  computeSplitScreenClipPaths,
  getColorLookPreset,
  type ColorLookPreset,
  type ColorLookPresetId,
} from '@/lib/colorLookPresets';
import {
  COLOR_WHEEL_PRESETS,
  DEFAULT_COLOR_WHEEL_PRESET_ID,
  buildColorWheelsCssFilter,
  createNeutralColorGrade,
  getColorWheelPreset,
  sanitizeColorGrade,
  summarizeColorGrade,
  type ColorWheelGrade,
  type ColorWheelPresetId,
} from '@/lib/colorWheelsEngine';
import {
  DENOISE_GRAIN_PRESETS,
  DEFAULT_DENOISE_GRAIN_PRESET_ID,
  createBypassDenoiseGrainConfig,
  estimateNoiseLevel,
  getDenoiseGrainPreset,
  sanitizeDenoiseGrainConfig,
  summarizeDenoiseGrainConfig,
  type DenoiseGrainConfig,
  type DenoiseGrainPresetId,
} from '@/lib/denoiseGrainEngine';
import {
  LENS_OPTICS_PRESETS,
  DEFAULT_LENS_OPTICS_PRESET_ID,
  createNeutralLensOpticsConfig,
  getLensOpticsPreset,
  sanitizeLensOpticsConfig,
  summarizeLensOpticsConfig,
  type LensOpticsConfig,
  type LensOpticsPresetId,
} from '@/lib/lensOpticsEngine';
import {
  HALATION_BLOOM_PRESETS,
  DEFAULT_HALATION_BLOOM_PRESET_ID,
  buildHalationBloomFilterCss,
  createNeutralHalationBloomConfig,
  getHalationBloomPreset,
  normalizeHalationBloomConfig,
  summarizeHalationBloomImpact,
  type HalationBloomConfig,
  type HalationBloomPresetId,
} from '@/lib/halationBloomEngine';
import {
  FILM_GATE_WEAVE_PRESETS,
  DEFAULT_FILM_GATE_WEAVE_PRESET_ID,
  createCleanBypassFilmGateWeaveConfig,
  getFilmGateWeavePreset,
  normalizeFilmGateWeaveConfig,
  summarizeFilmGateWeaveConfig,
  type FilmGateWeaveConfig,
  type FilmGateWeavePresetId,
  type FilmGateWeaveSummary,
} from '@/lib/filmGateWeaveEngine';
import {
  COLOR_CURVES_PRESETS,
  DEFAULT_COLOR_CURVES_PRESET_ID,
  buildColorCurveSvgPath,
  createLinearBypassColorCurvesConfig,
  evaluateMonotoneCurve,
  getColorCurvesPreset,
  normalizeColorCurvesConfig,
  normalizeCurvePoints,
  summarizeColorCurvesConfig,
  type ColorCurveChannel,
  type ColorCurvePoint,
  type ColorCurvesConfig,
  type ColorCurvesPresetId,
  type ColorCurvesSummary,
} from '@/lib/colorCurvesEngine';
import {
  FILM_PRINT_PRESETS,
  createBypassFilmPrintConfig,
  getFilmPrintPresetById,
  normalizeFilmPrintConfig,
  summarizeFilmPrintConfig,
  type FilmPrintEmulationConfig,
  type FilmPrintPresetId,
} from '@/lib/filmPrintEmulationEngine';
import {
  VINTAGE_STYLIZER_PRESETS,
  createBypassVintageStylizerConfig,
  getVintageStylizerPresetById,
  normalizeVintageStylizerConfig,
  summarizeVintageStylizerConfig,
  type VintageStylizerConfig,
  type VintageStylizerPresetId,
} from '@/lib/vintageFilmCrtEngine';
import {
  GLITCH_VHS_PRESETS,
  createBypassGlitchVhsConfig,
  getGlitchVhsPresetById,
  normalizeGlitchVhsConfig,
  summarizeGlitchVhsConfig,
  type GlitchVhsFxConfig,
} from '@/lib/glitchVhsFxEngine';
import {
  MOTION_BLUR_DOF_PRESETS,
  createBypassMotionBlurDofConfig,
  getMotionBlurDofPresetById,
  normalizeMotionBlurDofConfig,
  summarizeMotionBlurDofConfig,
  type MotionBlurDofConfig,
  type MotionBlurDofPresetId,
} from '@/lib/motionBlurDofEngine';
import {
  RETRO_GLITCH_VHS_PRESETS,
  createBypassRetroGlitchVhsConfig,
  getRetroGlitchVhsPresetById,
  normalizeRetroGlitchVhsConfig,
  summarizeRetroGlitchVhsConfig,
  type RetroGlitchVhsConfig,
  type RetroGlitchVhsPresetId,
} from '@/lib/retroGlitchVhsEngine';
import {
  BROADCAST_LEGALIZER_PRESETS,
  createBypassBroadcastLegalizerConfig,
  getBroadcastLegalizerPresetById,
  normalizeBroadcastLegalizerConfig,
  summarizeBroadcastLegalizerConfig,
  type BroadcastLegalizerConfig,
  type BroadcastLegalizerPresetId,
} from '@/lib/broadcastLegalizerEngine';
import {
  FILM_HALATION_BLOOM_PRESETS,
  createBypassFilmHalationBloomConfig,
  getFilmHalationBloomPresetById,
  normalizeFilmHalationBloomConfig,
  summarizeFilmHalationBloomConfig,
  type FilmHalationBloomConfig,
  type FilmHalationBloomPresetId,
} from '@/lib/filmHalationBloomEngine';
import {
  FILM_GRAIN_TEXTURE_PRESETS,
  createBypassFilmGrainTextureConfig,
  getFilmGrainTexturePresetById,
  normalizeFilmGrainTextureConfig,
  summarizeFilmGrainTextureConfig,
  type FilmGrainTextureConfig,
  type FilmGrainTexturePresetId,
} from '@/lib/filmGrainTextureEngine';
import {
  LENS_DISTORTION_VIGNETTE_PRESETS,
  createBypassLensDistortionVignetteConfig,
  getLensDistortionVignettePresetById,
  normalizeLensDistortionVignetteConfig,
  summarizeLensDistortionVignetteConfig,
  type LensDistortionPresetId,
  type LensDistortionVignetteConfig,
} from '@/lib/lensDistortionVignetteEngine';
import {
  COLOR_TEMP_SPLIT_TONE_PRESETS,
  createBypassColorTempSplitToneConfig,
  getColorTempSplitTonePresetById,
  normalizeColorTempSplitToneConfig,
  summarizeColorTempSplitToneConfig,
  type ColorTempSplitToneConfig,
  type ColorTempSplitTonePresetId,
} from '@/lib/colorTempSplitToneEngine';
import {
  VIDEO_SHARPEN_CLARITY_PRESETS,
  createBypassVideoSharpenClarityConfig,
  getVideoSharpenClarityPresetById,
  normalizeVideoSharpenClarityConfig,
  summarizeVideoSharpenClarityConfig,
  type VideoSharpenClarityConfig,
  type VideoSharpenClarityPresetId,
} from '@/lib/videoSharpenClarityEngine';
import {
  VIDEO_DEINTERLACE_DEFLICKER_PRESETS,
  createBypassVideoDeinterlaceDeflickerConfig,
  getVideoDeinterlaceDeflickerPresetById,
  normalizeVideoDeinterlaceDeflickerConfig,
  summarizeVideoDeinterlaceDeflickerConfig,
  type VideoDeinterlaceDeflickerConfig,
  type VideoDeinterlaceDeflickerPresetId,
} from '@/lib/videoDeinterlaceDeflickerEngine';
import {
  VIDEO_ANAMORPHIC_FLARE_PRESETS,
  createBypassVideoAnamorphicFlareConfig,
  getVideoAnamorphicFlarePresetById,
  normalizeVideoAnamorphicFlareConfig,
  summarizeVideoAnamorphicFlareConfig,
  type VideoAnamorphicFlareConfig,
  type VideoAnamorphicFlarePresetId,
} from '@/lib/videoAnamorphicFlareEngine';
import {
  VIDEO_DEHAZE_CLARITY_PRESETS,
  createBypassVideoDehazeClarityConfig,
  getVideoDehazeClarityPresetById,
  normalizeVideoDehazeClarityConfig,
  summarizeVideoDehazeClarityConfig,
  type VideoDehazeClarityConfig,
  type VideoDehazeClarityPresetId,
} from '@/lib/videoDehazeClarityEngine';
import {
  VIDEO_SKIN_TONE_RETOUCH_PRESETS,
  buildSkinToneQualifierMask,
  createBypassVideoSkinToneRetouchConfig,
  getVideoSkinToneRetouchPresetById,
  normalizeVideoSkinToneRetouchConfig,
  summarizeVideoSkinToneRetouchConfig,
  type VideoSkinToneRetouchConfig,
  type VideoSkinToneRetouchPresetId,
} from '@/lib/videoSkinToneRetouchEngine';
import {
  VIDEO_CHROMA_KEY_SPILL_PRESETS,
  analyzeVideoChromaKeySpillFrame,
  createBypassVideoChromaKeySpillConfig,
  getVideoChromaKeySpillPresetById,
  normalizeVideoChromaKeySpillConfig,
  summarizeVideoChromaKeySpillConfig,
  type VideoChromaKeySpillConfig,
  type VideoChromaKeySpillPresetId,
} from '@/lib/videoChromaKeySpillEngine';
import {
  VIDEO_TEMPORAL_DENOISE_PRESETS,
  analyzeVideoTemporalDenoiseFrame,
  createBypassVideoTemporalDenoiseConfig,
  getVideoTemporalDenoisePresetById,
  normalizeVideoTemporalDenoiseConfig,
  summarizeVideoTemporalDenoiseConfig,
  type VideoTemporalDenoiseConfig,
  type VideoTemporalDenoisePresetId,
} from '@/lib/videoTemporalDenoiseEngine';
import {
  VIDEO_SHOT_COLOR_MATCH_PRESETS,
  applyVideoShotColorMatchToRgba,
  computeShotColorDeltaMetrics,
  createBypassVideoShotColorMatchConfig,
  extractFrameColorStats,
  getVideoShotColorMatchPresetById,
  normalizeVideoShotColorMatchConfig,
  summarizeVideoShotColorMatchConfig,
  type VideoShotColorMatchConfig,
  type VideoShotColorMatchPresetId,
} from '@/lib/videoShotColorMatchEngine';
import {
  VIDEO_HDR_TONE_MAP_PRESETS,
  createBypassVideoHdrToneMapConfig,
  getVideoHdrToneMapPresetById,
  normalizeVideoHdrToneMapConfig,
  summarizeVideoHdrToneMapConfig,
  type VideoHdrToneMapConfig,
  type VideoHdrToneMapPresetId,
} from '@/lib/videoHdrToneMapLutEngine';
import {
  VIDEO_SELECTIVE_HSL_PRESETS,
  createBypassVideoSelectiveHslConfig,
  getVideoSelectiveHslPresetById,
  normalizeVideoSelectiveHslConfig,
  summarizeVideoSelectiveHslConfig,
  type VideoSelectiveHslConfig,
  type VideoSelectiveHslPresetId,
} from '@/lib/videoSelectiveHslQualifierEngine';
import {
  VIDEO_FALSE_COLOR_ZEBRA_PRESETS,
  analyzeVideoExposureZones,
  createBypassVideoFalseColorZebraConfig,
  getVideoFalseColorZebraPresetById,
  normalizeVideoFalseColorZebraConfig,
  summarizeVideoFalseColorZebraConfig,
  type VideoFalseColorZebraConfig,
  type VideoFalseColorZebraPresetId,
} from '@/lib/videoFalseColorZebraEngine';
import {
  VIDEO_COLOR_WHEELS_PIVOT_PRESETS,
  createBypassVideoColorWheelsPivotConfig,
  getVideoColorWheelsPivotPresetById,
  normalizeVideoColorWheelsPivotConfig,
  summarizeVideoColorWheelsPivotConfig,
  type VideoColorWheelsPivotConfig,
  type VideoColorWheelsPivotPresetId,
} from '@/lib/videoColorWheelsPivotEngine';
import {
  VIDEO_PARAMETRIC_CURVES_PRESETS,
  createBypassVideoParametricCurvesConfig,
  getVideoParametricCurvesPresetById,
  normalizeVideoParametricCurvesConfig,
  summarizeVideoParametricCurvesConfig,
  type VideoParametricCurvesConfig,
  type VideoParametricCurvesPresetId,
} from '@/lib/videoParametricCurvesEngine';
import {
  VIDEO_CHROMATIC_ABERRATION_PRESETS,
  createBypassVideoChromaticAberrationConfig,
  getVideoChromaticAberrationPresetById,
  normalizeVideoChromaticAberrationConfig,
  summarizeVideoChromaticAberrationConfig,
  type VideoChromaticAberrationConfig,
  type VideoChromaticAberrationPresetId,
} from '@/lib/videoChromaticAberrationEngine';
import {
  VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS,
  createBypassVideoShadowHighlightRecoveryConfig,
  getVideoShadowHighlightRecoveryPresetById,
  sanitizeVideoShadowHighlightRecoveryConfig,
  summarizeVideoShadowHighlightRecoveryConfig,
  type VideoShadowHighlightRecoveryConfig,
  type VideoShadowHighlightRecoveryPresetId,
} from '@/lib/videoShadowHighlightRecoveryEngine';
import {
  VIDEO_GRADUATED_ND_PRESETS,
  createBypassVideoGraduatedNdConfig,
  getVideoGraduatedNdPresetById,
  normalizeVideoGraduatedNdConfig,
  summarizeVideoGraduatedNdConfig,
  type VideoGraduatedNdConfig,
  type VideoGraduatedNdPresetId,
} from '@/lib/videoGraduatedNdEngine';
import {
  VIDEO_SPLIT_TONE_BLEACH_PRESETS,
  createBypassVideoSplitToneBleachConfig,
  getVideoSplitToneBleachPresetById,
  sanitizeVideoSplitToneBleachConfig,
  summarizeVideoSplitToneBleachConfig,
  type VideoSplitToneBleachConfig,
  type VideoSplitToneBleachPresetId,
} from '@/lib/videoSplitToneBleachEngine';
import {
  VIDEO_CUBE_LUT_TRANSFORM_PRESETS,
  createBypassVideoCubeLutTransformConfig,
  getVideoCubeLutTransformPresetById,
  sanitizeVideoCubeLutTransformConfig,
  summarizeVideoCubeLutTransformConfig,
  type VideoCubeLutTransformConfig,
  type VideoCubeLutTransformPresetId,
} from '@/lib/videoCubeLutTransformEngine';
import {
  VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS,
  createBypassVideoTemporalTrailEchoConfig,
  getVideoTemporalTrailEchoModeLabel,
  getVideoTemporalTrailEchoPresetById,
  normalizeVideoTemporalTrailEchoConfig,
  summarizeVideoTemporalTrailEchoConfig,
  type VideoTemporalTrailEchoConfig,
  type VideoTemporalTrailEchoMode,
  type VideoTemporalTrailEchoPresetId,
} from '@/lib/videoTemporalTrailEchoEngine';
import {
  VIDEO_HUE_LUMA_CURVES_PRESETS,
  createBypassVideoHueLumaCurvesConfig,
  getVideoHueLumaCurvesModeLabel,
  getVideoHueLumaCurvesPresetById,
  normalizeVideoHueLumaCurvesConfig,
  summarizeVideoHueLumaCurvesConfig,
  type VideoHueLumaCurvesConfig,
  type VideoHueLumaCurvesMode,
  type VideoHueLumaCurvesPresetId,
} from '@/lib/videoHueLumaCurvesEngine';
import {
  VIDEO_COLOR_SPIDER_WARP_PRESETS,
  createBypassVideoColorSpiderWarpConfig,
  getVideoColorSpiderWarpModeLabel,
  getVideoColorSpiderWarpPresetById,
  normalizeVideoColorSpiderWarpConfig,
  summarizeVideoColorSpiderWarpConfig,
  type VideoColorSpiderWarpConfig,
  type VideoColorSpiderWarpMode,
  type VideoColorSpiderWarpPresetId,
} from '@/lib/videoColorSpiderWarpEngine';
import {
  VIDEO_PRISM_DISPERSION_FLARE_PRESETS,
  createBypassVideoPrismDispersionFlareConfig,
  getVideoPrismDispersionFlareModeLabel,
  getVideoPrismDispersionFlarePresetById,
  sanitizeVideoPrismDispersionFlareConfig,
  summarizeVideoPrismDispersionFlareConfig,
  type VideoPrismDispersionFlareConfig,
  type VideoPrismDispersionFlareMode,
  type VideoPrismDispersionFlarePresetId,
} from '@/lib/videoPrismDispersionFlareEngine';
import {
  VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS,
  createBypassVideoOpticalVignetteSpotlightConfig,
  getVideoOpticalVignetteSpotlightModeLabel,
  getVideoOpticalVignetteSpotlightPresetById,
  sanitizeVideoOpticalVignetteSpotlightConfig,
  summarizeVideoOpticalVignetteSpotlightConfig,
  type VideoOpticalVignetteSpotlightConfig,
  type VideoOpticalVignetteSpotlightMode,
  type VideoOpticalVignetteSpotlightPresetId,
} from '@/lib/videoOpticalVignetteSpotlightEngine';
import {
  VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS,
  createBypassVideoFilmGateWeaveFlickerConfig,
  getVideoFilmGateWeaveFlickerModeLabel,
  getVideoFilmGateWeaveFlickerPresetById,
  sanitizeVideoFilmGateWeaveFlickerConfig,
  summarizeVideoFilmGateWeaveFlickerConfig,
  type VideoFilmGateWeaveFlickerConfig,
  type VideoFilmGateWeaveFlickerMode,
  type VideoFilmGateWeaveFlickerPresetId,
} from '@/lib/videoFilmGateWeaveFlickerEngine';
import {
  VIDEO_LENS_BREATHING_BOKEH_PRESETS,
  createBypassVideoLensBreathingBokehConfig,
  getVideoLensBreathingBokehModeLabel,
  getVideoLensBreathingBokehPresetById,
  sanitizeVideoLensBreathingBokehConfig,
  summarizeVideoLensBreathingBokehConfig,
  type VideoLensBreathingBokehConfig,
  type VideoLensBreathingBokehMode,
  type VideoLensBreathingBokehPresetId,
} from '@/lib/videoLensBreathingBokehEngine';
import {
  VIDEO_INFRARED_EMULSION_GLOW_PRESETS,
  createBypassVideoInfraredEmulsionGlowConfig,
  getVideoInfraredEmulsionGlowModeLabel,
  getVideoInfraredEmulsionGlowPresetById,
  sanitizeVideoInfraredEmulsionGlowConfig,
  summarizeVideoInfraredEmulsionGlowConfig,
  type VideoInfraredEmulsionGlowConfig,
  type VideoInfraredEmulsionGlowMode,
  type VideoInfraredEmulsionGlowPresetId,
} from '@/lib/videoInfraredEmulsionGlowEngine';
import {
  VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS,
  createBypassVideoAnamorphicDesqueezeMatteConfig,
  getVideoAnamorphicDesqueezeMatteModeLabel,
  getVideoAnamorphicDesqueezeMattePresetById,
  sanitizeVideoAnamorphicDesqueezeMatteConfig,
  summarizeVideoAnamorphicDesqueezeMatteConfig,
  type VideoAnamorphicDesqueezeMatteConfig,
  type VideoAnamorphicDesqueezeMatteMode,
  type VideoAnamorphicDesqueezeMattePresetId,
} from '@/lib/videoAnamorphicDesqueezeMatteEngine';
import {
  VIDEO_CROSS_PROCESS_SLIDE_MODES,
  VIDEO_CROSS_PROCESS_SLIDE_PRESETS,
  createBypassVideoCrossProcessSlideConfig,
  getVideoCrossProcessSlideModeLabel,
  getVideoCrossProcessSlidePresetById,
  sanitizeVideoCrossProcessSlideConfig,
  summarizeVideoCrossProcessSlideConfig,
  type VideoCrossProcessSlideConfig,
  type VideoCrossProcessSlideMode,
  type VideoCrossProcessSlidePresetId,
} from '@/lib/videoCrossProcessSlideEngine';
import {
  VIDEO_OPTICAL_DIFFUSION_GLOW_MODES,
  VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS,
  createBypassVideoOpticalDiffusionGlowConfig,
  getVideoOpticalDiffusionGlowModeLabel,
  getVideoOpticalDiffusionGlowPresetById,
  sanitizeVideoOpticalDiffusionGlowConfig,
  summarizeVideoOpticalDiffusionGlowConfig,
  type VideoOpticalDiffusionGlowConfig,
  type VideoOpticalDiffusionGlowMode,
  type VideoOpticalDiffusionGlowPresetId,
} from '@/lib/videoOpticalDiffusionGlowEngine';
import {
  VIDEO_ANAMORPHIC_OPTICS_MODES,
  VIDEO_ANAMORPHIC_OPTICS_PRESETS,
  createBypassVideoAnamorphicOpticsConfig,
  getVideoAnamorphicOpticsModeLabel,
  getVideoAnamorphicOpticsPresetById,
  isVideoAnamorphicOpticsBypassed,
  sanitizeVideoAnamorphicOpticsConfig,
  summarizeVideoAnamorphicOpticsConfig,
  type VideoAnamorphicOpticsConfig,
  type VideoAnamorphicOpticsMode,
  type VideoAnamorphicOpticsPresetId,
} from '@/lib/videoAnamorphicOpticsEngine';
import {
  VIDEO_DEBANDING_DITHER_MODES,
  VIDEO_DEBANDING_DITHER_PRESETS,
  createBypassVideoDebandingDitherConfig,
  getVideoDebandingDitherModeLabel,
  getVideoDebandingDitherPresetById,
  isVideoDebandingDitherBypassed,
  sanitizeVideoDebandingDitherConfig,
  summarizeVideoDebandingDitherConfig,
  type VideoDebandingDitherConfig,
  type VideoDebandingDitherMode,
  type VideoDebandingDitherPresetId,
} from '@/lib/videoDebandingDitherEngine';
import {
  VIDEO_TECHNICOLOR_DYE_TRANSFER_MODES,
  VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS,
  createBypassVideoTechnicolorDyeTransferConfig,
  getVideoTechnicolorDyeTransferModeLabel,
  getVideoTechnicolorDyeTransferPresetById,
  isVideoTechnicolorDyeTransferBypassed,
  sanitizeVideoTechnicolorDyeTransferConfig,
  summarizeVideoTechnicolorDyeTransferConfig,
  type VideoTechnicolorDyeTransferConfig,
  type VideoTechnicolorDyeTransferMode,
  type VideoTechnicolorDyeTransferPresetId,
} from '@/lib/videoTechnicolorDyeTransferEngine';
import {
  VIDEO_SPLIT_DIOPTER_MODES,
  VIDEO_SPLIT_DIOPTER_PRESETS,
  createBypassVideoSplitDiopterConfig,
  getVideoSplitDiopterModeLabel,
  getVideoSplitDiopterPresetById,
  isVideoSplitDiopterBypassed,
  sanitizeVideoSplitDiopterConfig,
  summarizeVideoSplitDiopterConfig,
  type VideoSplitDiopterFocusConfig,
  type VideoSplitDiopterMode,
  type VideoSplitDiopterPresetId,
} from '@/lib/videoSplitDiopterFocusEngine';
import {
  VIDEO_DAY_FOR_NIGHT_MODES,
  VIDEO_DAY_FOR_NIGHT_PRESETS,
  createBypassVideoDayForNightConfig,
  getVideoDayForNightModeLabel,
  getVideoDayForNightPresetById,
  isVideoDayForNightBypassed,
  sanitizeVideoDayForNightConfig,
  summarizeVideoDayForNightConfig,
  type VideoDayForNightConfig,
  type VideoDayForNightMode,
  type VideoDayForNightPresetId,
} from '@/lib/videoDayForNightMoonlightEngine';
import {
  VIDEO_OPTICAL_PRISM_CAUSTICS_MODES,
  VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS,
  createBypassVideoOpticalPrismCausticsConfig,
  getVideoOpticalPrismCausticsModeLabel,
  getVideoOpticalPrismCausticsPresetById,
  isVideoOpticalPrismCausticsBypassed,
  sanitizeVideoOpticalPrismCausticsConfig,
  summarizeVideoOpticalPrismCausticsConfig,
  type VideoOpticalPrismCausticsConfig,
  type VideoOpticalPrismCausticsMode,
  type VideoOpticalPrismCausticsPresetId,
} from '@/lib/videoOpticalPrismCausticsEngine';
import { VideoStarburstApertureGlarePanel } from './VideoStarburstApertureGlarePanel';
import type { VideoStarburstApertureGlareConfig } from '@/lib/videoStarburstApertureGlareEngine';
import type { VideoHeatHazeRefractionConfig } from '@/lib/videoHeatHazeRefractionEngine';
import type { VideoHalationBokehSwirlConfig } from '@/lib/videoHalationBokehSwirlEngine';
import type { VideoInfraredThermalNightVisionConfig } from '@/lib/videoInfraredThermalNightVisionEngine';
import type { VideoDarkroomCollodionToningConfig } from '@/lib/videoDarkroomCollodionToningEngine';
import type { VideoDichroicPolarizerConfig } from '@/lib/videoDichroicPolarizerEngine';
import type { VideoBiColorGelLightingConfig } from '@/lib/videoBiColorGelLightingEngine';
import type { VideoAnaglyphDepthParallaxConfig } from '@/lib/videoAnaglyphDepthParallaxEngine';
import type { VideoCatadioptricMirrorLensConfig } from '@/lib/videoCatadioptricMirrorLensEngine';
import type { VideoLithPrintSolarizationConfig } from '@/lib/videoLithPrintSolarizationEngine';
import type { VideoTwoStripBipackConfig } from '@/lib/videoTwoStripBipackEmulsionEngine';
import type { VideoAutochromeStarchPlateConfig } from '@/lib/videoAutochromeStarchPlateEngine';
import type { VideoPetzvalSwirlAstigmatismConfig } from '@/lib/videoPetzvalSwirlAstigmatismEngine';
import type { VideoDaguerreotypeSilverPlateConfig } from '@/lib/videoDaguerreotypeSilverPlateEngine';
import { cn } from '@/lib/utils';

const LazyVideoHeatHazeRefractionPanel = lazy(() =>
  import('./VideoHeatHazeRefractionPanel').then((mod) => ({
    default: mod.VideoHeatHazeRefractionPanel,
  })),
);

const LazyVideoHalationBokehSwirlPanel = lazy(() =>
  import('./VideoHalationBokehSwirlPanel').then((mod) => ({
    default: mod.VideoHalationBokehSwirlPanel,
  })),
);

const LazyVideoInfraredThermalNightVisionPanel = lazy(() =>
  import('./VideoInfraredThermalNightVisionPanel').then((mod) => ({
    default: mod.VideoInfraredThermalNightVisionPanel,
  })),
);

const LazyVideoDarkroomCollodionToningPanel = lazy(() =>
  import('./VideoDarkroomCollodionToningPanel').then((mod) => ({
    default: mod.VideoDarkroomCollodionToningPanel,
  })),
);

const LazyVideoDichroicPolarizerPanel = lazy(() =>
  import('./VideoDichroicPolarizerPanel').then((mod) => ({
    default: mod.VideoDichroicPolarizerPanel,
  })),
);

const LazyVideoBiColorGelLightingPanel = lazy(() =>
  import('./VideoBiColorGelLightingPanel').then((mod) => ({
    default: mod.VideoBiColorGelLightingPanel,
  })),
);

const LazyVideoAnaglyphDepthParallaxPanel = lazy(() =>
  import('./VideoAnaglyphDepthParallaxPanel').then((mod) => ({
    default: mod.VideoAnaglyphDepthParallaxPanel,
  })),
);

const LazyVideoCatadioptricMirrorLensPanel = lazy(() =>
  import('./VideoCatadioptricMirrorLensPanel').then((mod) => ({
    default: mod.VideoCatadioptricMirrorLensPanel,
  })),
);

const LazyVideoLithPrintSolarizationPanel = lazy(() =>
  import('./VideoLithPrintSolarizationPanel').then((mod) => ({
    default: mod.VideoLithPrintSolarizationPanel,
  })),
);

const LazyVideoTwoStripBipackEmulsionPanel = lazy(() =>
  import('./VideoTwoStripBipackEmulsionPanel').then((mod) => ({
    default: mod.VideoTwoStripBipackEmulsionPanel,
  })),
);

const LazyVideoAutochromeStarchPlatePanel = lazy(() =>
  import('./VideoAutochromeStarchPlatePanel').then((mod) => ({
    default: mod.VideoAutochromeStarchPlatePanel,
  })),
);

const LazyVideoPetzvalSwirlAstigmatismPanel = lazy(() =>
  import('./VideoPetzvalSwirlAstigmatismPanel').then((mod) => ({
    default: mod.VideoPetzvalSwirlAstigmatismPanel,
  })),
);

const LazyVideoDaguerreotypeSilverPlatePanel = lazy(() =>
  import('./VideoDaguerreotypeSilverPlatePanel').then((mod) => ({
    default: mod.VideoDaguerreotypeSilverPlatePanel,
  })),
);

export interface VideoScopesPanelProps {
  /** Optional RGBA pixel buffer from the active monitor frame. */
  rgba?: Uint8ClampedArray | null;
  /** Width of the RGBA buffer in pixels. */
  width?: number;
  /** Height of the RGBA buffer in pixels. */
  height?: number;
  /** Initial scope mode. */
  initialMode?: VideoScopeMode;
  /** Optional callback fired when active look preset or split comparison toggles. */
  onLookChange?: (preset: ColorLookPreset, cssFilter: string, splitEnabled: boolean) => void;
  /** Optional callback fired when 3-way color wheels or HSL qualifier grade changes. */
  onGradeChange?: (grade: ColorWheelGrade, cssFilter: string) => void;
  /** Optional callback fired when Denoise, Clarity & Film Grain settings change. */
  onDenoiseGrainChange?: (config: DenoiseGrainConfig) => void;
  /** Optional callback fired when Lens Optics, Chromatic Aberration & Vignette settings change. */
  onLensOpticsChange?: (config: LensOpticsConfig) => void;
  /** Optional callback fired when Halation, Film Bloom & Soft-Diffusion settings change. */
  onHalationBloomChange?: (config: HalationBloomConfig, cssFilter: string) => void;
  /** Optional callback fired when Film Gate Weave, Cinema Flicker & Anamorphic Matte settings change. */
  onFilmGateWeaveChange?: (config: FilmGateWeaveConfig, summary: FilmGateWeaveSummary) => void;
  /** Optional callback fired when Color Curves (Luma / RGB / Hue-vs-Sat) settings change. */
  onColorCurvesChange?: (config: ColorCurvesConfig, summary: ColorCurvesSummary) => void;
  /** Optional callback fired when Film Print 2383 & Split-Tone settings change. */
  onFilmPrintChange?: (config: FilmPrintEmulationConfig, summary: string) => void;
  /** Optional callback fired when Film Scratches, Dust & CRT Stylizer settings change. */
  onVintageStylizerChange?: (config: VintageStylizerConfig, summary: string) => void;
  /** Optional callback fired when Glitch, RGB Split & VHS Tracking FX settings change. */
  onGlitchVhsFxChange?: (config: GlitchVhsFxConfig, summary: string) => void;
  /** Optional callback fired when Motion Blur, Radial Zoom & Tilt-Shift DoF settings change. */
  onMotionBlurDofChange?: (config: MotionBlurDofConfig, summary: string) => void;
  /** Optional callback fired when Retro Glitch, Chromatic Aberration & VHS/CRT Signal settings change. */
  onRetroGlitchVhsChange?: (config: RetroGlitchVhsConfig, summary: string) => void;
  /** Optional callback fired when Broadcast Legalizer, Safe Area Guides & Gamut Limiter settings change. */
  onBroadcastLegalizerChange?: (config: BroadcastLegalizerConfig, summary: string) => void;
  /** Optional callback fired when Film Halation, Bloom & Optical Glow settings change. */
  onFilmHalationBloomChange?: (config: FilmHalationBloomConfig, summary: string) => void;
  /** Optional callback fired when Film Grain, 35mm Dust/Gate Weave & Organic Texture settings change. */
  onFilmGrainTextureChange?: (config: FilmGrainTextureConfig, summary: string) => void;
  /** Optional callback fired when Video Chromatic Dispersion, Lens Distortion & Anamorphic Vignette settings change. */
  onLensDistortionVignetteChange?: (
    config: LensDistortionVignetteConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Color Temperature, Split-Tone & Film Print settings change. */
  onColorTempSplitToneChange?: (
    config: ColorTempSplitToneConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Sharpen, Unsharp Mask & Clarity settings change. */
  onVideoSharpenClarityChange?: (
    config: VideoSharpenClarityConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video De-Interlace, Deflicker & Rolling-Shutter Stabilizer settings change. */
  onVideoDeinterlaceDeflickerChange?: (
    config: VideoDeinterlaceDeflickerConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Anamorphic Streak, Prism Flare & Optical Light Leak settings change. */
  onVideoAnamorphicFlareChange?: (
    config: VideoAnamorphicFlareConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Dehaze, Atmospheric Clarity & Mist/Fog Removal settings change. */
  onVideoDehazeClarityChange?: (
    config: VideoDehazeClarityConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Skin Tone Qualifier, Portrait Smoothing & Beauty Retouch settings change. */
  onVideoSkinToneRetouchChange?: (
    config: VideoSkinToneRetouchConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Chromatic Keyer, Green-Screen Spill Suppressor & Edge Matte Refiner settings change. */
  onVideoChromaKeySpillChange?: (
    config: VideoChromaKeySpillConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Temporal Frame-Blend Denoise & Low-Light Chroma NR settings change. */
  onVideoTemporalDenoiseChange?: (
    config: VideoTemporalDenoiseConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Shot-to-Shot Color Match & White-Balance Auto-Align settings change. */
  onVideoShotColorMatchChange?: (
    config: VideoShotColorMatchConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video HDR Tone-Mapping, Highlight Roll-Off & Log-to-Rec.709 LUT settings change. */
  onVideoHdrToneMapChange?: (
    config: VideoHdrToneMapConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Selective HSL Color Qualifier & Hue-vs-Hue Recolor settings change. */
  onVideoSelectiveHslChange?: (
    config: VideoSelectiveHslConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video False-Color IRE Exposure, Focus Peaking & Zebra Clipping settings change. */
  onVideoFalseColorZebraChange?: (
    config: VideoFalseColorZebraConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video 3-Way Lift/Gamma/Gain Color Wheels & Contrast Pivot settings change. */
  onVideoColorWheelsPivotChange?: (
    config: VideoColorWheelsPivotConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Parametric RGB & Luma Spline Curves settings change. */
  onVideoParametricCurvesChange?: (
    config: VideoParametricCurvesConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Chromatic Aberration, RGB Channel Shift & Lens Dispersion settings change. */
  onVideoChromaticAberrationChange?: (
    config: VideoChromaticAberrationConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Shadow/Highlight Recovery, Local Tone Compression & Midtone Contrast settings change. */
  onVideoShadowHighlightRecoveryChange?: (
    config: VideoShadowHighlightRecoveryConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Graduated ND Filter, Radial Spot-Exposure & Horizon Sky-Darkener settings change. */
  onVideoGraduatedNdChange?: (config: VideoGraduatedNdConfig, summary: string) => void;
  /** Optional callback fired when Video Split-Tone, Dual-Curve Color Balance & Film Bleach-Bypass settings change. */
  onVideoSplitToneBleachChange?: (config: VideoSplitToneBleachConfig, summary: string) => void;
  /** Optional callback fired when Video 3D LUT Cube & Tetrahedral Color-Space Transform settings change. */
  onVideoCubeLutTransformChange?: (config: VideoCubeLutTransformConfig, summary: string) => void;
  /** Optional callback fired when Video Temporal Frame-Trail, Optical Echo & Shutter-Angle Ghosting settings change. */
  onVideoTemporalTrailEchoChange?: (
    config: VideoTemporalTrailEchoConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Hue-vs-Sat, Hue-vs-Luma & Luma-vs-Sat Secondary Color Curves settings change. */
  onVideoHueLumaCurvesChange?: (config: VideoHueLumaCurvesConfig, summary: string) => void;
  /** Optional callback fired when Video 3D Spherical Color Warp & Vector Spider settings change. */
  onVideoColorSpiderWarpChange?: (config: VideoColorSpiderWarpConfig, summary: string) => void;
  /** Optional callback fired when Video Chromatic Prism Dispersion & Anamorphic Lens Flare settings change. */
  onVideoPrismDispersionFlareChange?: (
    config: VideoPrismDispersionFlareConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Vignette Falloff, Anamorphic Edge Softness & Center Spotlight settings change. */
  onVideoOpticalVignetteSpotlightChange?: (
    config: VideoOpticalVignetteSpotlightConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Film Gate Weave, Frame Jitter & Organic Projector Flicker settings change. */
  onVideoFilmGateWeaveFlickerChange?: (
    config: VideoFilmGateWeaveFlickerConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Anamorphic Lens Breathing, Focus Rack Blur & Iris Bokeh settings change. */
  onVideoLensBreathingBokehChange?: (
    config: VideoLensBreathingBokehConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Film Halation, Infrared Wood Effect & Emulsion Glow settings change. */
  onVideoInfraredEmulsionGlowChange?: (
    config: VideoInfraredEmulsionGlowConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Anamorphic De-Squeeze, Cinema Aspect Framing & Letterbox Matte settings change. */
  onVideoAnamorphicDesqueezeMatteChange?: (
    config: VideoAnamorphicDesqueezeMatteConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Film Bleach-Bypass, Cross-Process Color Shift & Vintage Slide Emulsion settings change. */
  onVideoCrossProcessSlideChange?: (
    config: VideoCrossProcessSlideConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Diffusion Glow, Black Pro-Mist Halation & Highlight Bloom Softener settings change. */
  onVideoOpticalDiffusionGlowChange?: (
    config: VideoOpticalDiffusionGlowConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Anamorphic Streak Flare, Edge Chromatic Dispersion & Oval Bokeh settings change. */
  onVideoAnamorphicOpticsChange?: (
    config: VideoAnamorphicOpticsConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video 10-Bit Gradient Debanding, Blue-Noise Dither & 4:2:0 Chroma Edge Repair settings change. */
  onVideoDebandingDitherChange?: (
    config: VideoDebandingDitherConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Film Print Halation, 3-Strip Technicolor Dye-Transfer & Cineon Log Shoulder settings change. */
  onVideoTechnicolorDyeTransferChange?: (
    config: VideoTechnicolorDyeTransferConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Split-Field Diopter, Tilt-Plane Focus Blur & Anamorphic Edge Bokeh settings change. */
  onVideoSplitDiopterFocusChange?: (
    config: VideoSplitDiopterFocusConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Cinema Day-for-Night, Moonlight Spectral Shift & Practical Highlight settings change. */
  onVideoDayForNightChange?: (config: VideoDayForNightConfig, summary: string) => void;
  /** Optional callback fired when Video Optical Prism Kaleidoscope, Diopter Split-Mirror & Chromatic Caustics settings change. */
  onVideoOpticalPrismCausticsChange?: (
    config: VideoOpticalPrismCausticsConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Cinema Starburst Diffraction, Optical Cross-Screen Flare & Specular Aperture Glare settings change. */
  onVideoStarburstApertureGlareChange?: (
    config: VideoStarburstApertureGlareConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Heat-Haze Shimmer, Atmospheric Refraction & Thermal Mirage Distortion settings change. */
  onVideoHeatHazeRefractionChange?: (
    config: VideoHeatHazeRefractionConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Cinema Halation Streak, Anamorphic Bokeh Cat-Eye & Edge Swirl Vignette settings change. */
  onVideoHalationBokehSwirlChange?: (
    config: VideoHalationBokehSwirlConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Infrared-Cut False-Color Thermal, Night-Vision Phosphor & Spectral Dual-Band Matte settings change. */
  onVideoInfraredThermalNightVisionChange?: (
    config: VideoInfraredThermalNightVisionConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Wet-Plate Collodion, Cyanotype Prussian-Blue & Silver-Gelatin Darkroom Toning settings change. */
  onVideoDarkroomCollodionToningChange?: (
    config: VideoDarkroomCollodionToningConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Dichroic Polarizer, Specular Glare Cut & Sky-Foliage Contrast settings change. */
  onVideoDichroicPolarizerChange?: (
    config: VideoDichroicPolarizerConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Bi-Color Gel, Split-Key Cinema Lighting & Color-Contrast settings change. */
  onVideoBiColorGelLightingChange?: (
    config: VideoBiColorGelLightingConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Stereo Anaglyph 3D Depth, Parallax Convergence & Lenticular Relief settings change. */
  onVideoAnaglyphDepthParallaxChange?: (
    config: VideoAnaglyphDepthParallaxConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Catadioptric Donut Bokeh, Mirror-Lens Vignette & Telephoto Compression settings change. */
  onVideoCatadioptricMirrorLensChange?: (
    config: VideoCatadioptricMirrorLensConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Cinema Lith-Print Infective Development, Sabattier Solarization & Split-Grade Darkroom settings change. */
  onVideoLithPrintSolarizationChange?: (
    config: VideoLithPrintSolarizationConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Cinema Two-Strip Bi-Pack Red-Cyan Emulsion & Silver-Halide Density settings change. */
  onVideoTwoStripBipackChange?: (
    config: VideoTwoStripBipackConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Cinema Autochrome Lumière Starch-Grain & Orthochromatic Plate settings change. */
  onVideoAutochromeStarchPlateChange?: (
    config: VideoAutochromeStarchPlateConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Cinema Petzval Swirl Field-Curvature & Brass-Lens Radial Astigmatism settings change. */
  onVideoPetzvalSwirlAstigmatismChange?: (
    config: VideoPetzvalSwirlAstigmatismConfig,
    summary: string,
  ) => void;
  /** Optional callback fired when Video Optical Cinema Daguerreotype Mercury-Vapor Silvered Copper Plate & Specular Angle-Shift settings change. */
  onVideoDaguerreotypeSilverPlateChange?: (
    config: VideoDaguerreotypeSilverPlateConfig,
    summary: string,
  ) => void;
  /** Optional close handler for docked/overlay views. */
  onClose?: () => void;
  className?: string;
}

const SCOPE_MODES: ReadonlyArray<{ id: VideoScopeMode; label: string; title: string }> = [
  { id: 'waveform', label: 'Waveform', title: 'Rec.709 Luma Waveform (0–100 IRE)' },
  { id: 'parade', label: 'RGB Parade', title: 'Separate R, G, B vertical waveform parades' },
  { id: 'histogram', label: 'Histogram', title: 'RGB & Luma tonal distribution histogram' },
  { id: 'vectorscope', label: 'Vectorscope', title: 'Rec.709 Cb/Cr chroma scatter & skin-tone line' },
];

const CURVE_CHANNELS: ReadonlyArray<{ id: ColorCurveChannel; label: string; title: string }> = [
  { id: 'luma', label: 'Luma', title: 'Master Luminance Spline Curve' },
  { id: 'red', label: 'R', title: 'Red Channel Spline Curve' },
  { id: 'green', label: 'G', title: 'Green Channel Spline Curve' },
  { id: 'blue', label: 'B', title: 'Blue Channel Spline Curve' },
];

const CURVE_CHANNEL_STROKES: ReadonlyMap<ColorCurveChannel, string> = new Map([
  ['luma', '#f4f4f5'],
  ['red', '#f87171'],
  ['green', '#4ade80'],
  ['blue', '#60a5fa'],
]);

function getCurveChannelPoints(
  cfg: ColorCurvesConfig,
  channel: ColorCurveChannel,
): readonly ColorCurvePoint[] {
  switch (channel) {
    case 'red':
      return cfg.red;
    case 'green':
      return cfg.green;
    case 'blue':
      return cfg.blue;
    case 'luma':
    default:
      return cfg.luma;
  }
}

function applyMidtoneLiftToChannel(
  cfg: ColorCurvesConfig,
  channel: ColorCurveChannel,
  lift: number,
): ColorCurvesConfig {
  const existing = getCurveChannelPoints(cfg, channel);
  const targetY = Math.max(0.05, Math.min(0.95, 0.5 + lift));
  const filtered = existing.filter((pt) => Math.abs(pt.x - 0.5) > 0.02);
  const nextPoints = normalizeCurvePoints([...filtered, { x: 0.5, y: targetY }]);
  const base = { ...cfg, enabled: true, activeChannel: channel };
  switch (channel) {
    case 'red':
      return { ...base, red: nextPoints };
    case 'green':
      return { ...base, green: nextPoints };
    case 'blue':
      return { ...base, blue: nextPoints };
    case 'luma':
    default:
      return { ...base, luma: nextPoints };
  }
}

const FALLBACK_WIDTH = 32;
const FALLBACK_HEIGHT = 18;

/** Generates a lightweight neutral SMPTE-inspired reference gradient when no live frame is supplied. */
function buildReferenceFrame(): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(FALLBACK_WIDTH * FALLBACK_HEIGHT * 4);
  for (let y = 0; y < FALLBACK_HEIGHT; y += 1) {
    for (let x = 0; x < FALLBACK_WIDTH; x += 1) {
      const idx = (y * FALLBACK_WIDTH + x) * 4;
      const t = x / Math.max(1, FALLBACK_WIDTH - 1);
      const v = Math.round(24 + t * 208);
      buf[idx] = v;
      buf[idx + 1] = Math.round(v * 0.96);
      buf[idx + 2] = Math.round(255 - (255 - v) * 0.9);
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

const DEFAULT_REFERENCE_FRAME = buildReferenceFrame();

export function VideoScopesPanel({
  rgba,
  width,
  height,
  initialMode = 'waveform',
  onLookChange,
  onGradeChange,
  onDenoiseGrainChange,
  onLensOpticsChange,
  onHalationBloomChange,
  onFilmGateWeaveChange,
  onColorCurvesChange,
  onFilmPrintChange,
  onVintageStylizerChange,
  onGlitchVhsFxChange,
  onMotionBlurDofChange,
  onRetroGlitchVhsChange,
  onBroadcastLegalizerChange,
  onFilmHalationBloomChange,
  onFilmGrainTextureChange,
  onLensDistortionVignetteChange,
  onColorTempSplitToneChange,
  onVideoSharpenClarityChange,
  onVideoDeinterlaceDeflickerChange,
  onVideoAnamorphicFlareChange,
  onVideoDehazeClarityChange,
  onVideoSkinToneRetouchChange,
  onVideoChromaKeySpillChange,
  onVideoTemporalDenoiseChange,
  onVideoShotColorMatchChange,
  onVideoHdrToneMapChange,
  onVideoSelectiveHslChange,
  onVideoFalseColorZebraChange,
  onVideoColorWheelsPivotChange,
  onVideoParametricCurvesChange,
  onVideoChromaticAberrationChange,
  onVideoShadowHighlightRecoveryChange,
  onVideoGraduatedNdChange,
  onVideoSplitToneBleachChange,
  onVideoCubeLutTransformChange,
  onVideoTemporalTrailEchoChange,
  onVideoHueLumaCurvesChange,
  onVideoColorSpiderWarpChange,
  onVideoPrismDispersionFlareChange,
  onVideoOpticalVignetteSpotlightChange,
  onVideoFilmGateWeaveFlickerChange,
  onVideoLensBreathingBokehChange,
  onVideoInfraredEmulsionGlowChange,
  onVideoAnamorphicDesqueezeMatteChange,
  onVideoCrossProcessSlideChange,
  onVideoOpticalDiffusionGlowChange,
  onVideoAnamorphicOpticsChange,
  onVideoDebandingDitherChange,
  onVideoTechnicolorDyeTransferChange,
  onVideoSplitDiopterFocusChange,
  onVideoDayForNightChange,
  onVideoOpticalPrismCausticsChange,
  onVideoStarburstApertureGlareChange,
  onVideoHeatHazeRefractionChange,
  onVideoHalationBokehSwirlChange,
  onVideoInfraredThermalNightVisionChange,
  onVideoDarkroomCollodionToningChange,
  onVideoDichroicPolarizerChange,
  onVideoBiColorGelLightingChange,
  onVideoAnaglyphDepthParallaxChange,
  onVideoCatadioptricMirrorLensChange,
  onVideoLithPrintSolarizationChange,
  onVideoTwoStripBipackChange,
  onVideoAutochromeStarchPlateChange,
  onVideoPetzvalSwirlAstigmatismChange,
  onVideoDaguerreotypeSilverPlateChange,
  onClose,
  className,
}: VideoScopesPanelProps) {
  const [mode, setMode] = useState<VideoScopeMode>(initialMode);
  const [activeLookId, setActiveLookId] = useState<ColorLookPresetId>('neutral-rec709');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [wheelsExpanded, setWheelsExpanded] = useState(true);
  const [activeWheelPresetId, setActiveWheelPresetId] = useState<ColorWheelPresetId | null>(
    DEFAULT_COLOR_WHEEL_PRESET_ID,
  );
  const [wheelGrade, setWheelGrade] = useState<ColorWheelGrade>(() => createNeutralColorGrade());
  const [denoiseExpanded, setDenoiseExpanded] = useState(true);
  const [activeDenoisePresetId, setActiveDenoisePresetId] =
    useState<DenoiseGrainPresetId | null>(DEFAULT_DENOISE_GRAIN_PRESET_ID);
  const [denoiseConfig, setDenoiseConfig] = useState<DenoiseGrainConfig>(() =>
    createBypassDenoiseGrainConfig(),
  );
  const [lensOpticsExpanded, setLensOpticsExpanded] = useState(true);
  const [activeLensOpticsPresetId, setActiveLensOpticsPresetId] =
    useState<LensOpticsPresetId | null>(DEFAULT_LENS_OPTICS_PRESET_ID);
  const [lensOpticsConfig, setLensOpticsConfig] = useState<LensOpticsConfig>(() =>
    createNeutralLensOpticsConfig(),
  );
  const [halationExpanded, setHalationExpanded] = useState(true);
  const [activeHalationPresetId, setActiveHalationPresetId] =
    useState<HalationBloomPresetId | null>(DEFAULT_HALATION_BLOOM_PRESET_ID);
  const [halationConfig, setHalationConfig] = useState<HalationBloomConfig>(() =>
    createNeutralHalationBloomConfig(),
  );
  const [filmGateExpanded, setFilmGateExpanded] = useState(true);
  const [activeFilmGatePresetId, setActiveFilmGatePresetId] =
    useState<FilmGateWeavePresetId | null>(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
  const [filmGateConfig, setFilmGateConfig] = useState<FilmGateWeaveConfig>(() =>
    createCleanBypassFilmGateWeaveConfig(),
  );
  const [colorCurvesExpanded, setColorCurvesExpanded] = useState(true);
  const [activeColorCurvesPresetId, setActiveColorCurvesPresetId] =
    useState<ColorCurvesPresetId | null>(DEFAULT_COLOR_CURVES_PRESET_ID);
  const [colorCurvesConfig, setColorCurvesConfig] = useState<ColorCurvesConfig>(() =>
    createLinearBypassColorCurvesConfig(),
  );
  const [filmPrintExpanded, setFilmPrintExpanded] = useState(true);
  const [activeFilmPrintPresetId, setActiveFilmPrintPresetId] =
    useState<FilmPrintPresetId | null>(null);
  const [filmPrintConfig, setFilmPrintConfig] = useState<FilmPrintEmulationConfig>(() =>
    createBypassFilmPrintConfig(),
  );
  const [vintageStylizerExpanded, setVintageStylizerExpanded] = useState(true);
  const [activeVintageStylizerPresetId, setActiveVintageStylizerPresetId] =
    useState<VintageStylizerPresetId | null>(null);
  const [vintageStylizerConfig, setVintageStylizerConfig] = useState<VintageStylizerConfig>(() =>
    createBypassVintageStylizerConfig(),
  );
  const [glitchVhsExpanded, setGlitchVhsExpanded] = useState(true);
  const [activeGlitchVhsPresetId, setActiveGlitchVhsPresetId] = useState<string | null>(null);
  const [glitchVhsConfig, setGlitchVhsConfig] = useState<GlitchVhsFxConfig>(() =>
    createBypassGlitchVhsConfig(),
  );
  const [motionBlurDofExpanded, setMotionBlurDofExpanded] = useState(true);
  const [activeMotionBlurDofPresetId, setActiveMotionBlurDofPresetId] =
    useState<MotionBlurDofPresetId | null>(null);
  const [motionBlurDofConfig, setMotionBlurDofConfig] = useState<MotionBlurDofConfig>(() =>
    createBypassMotionBlurDofConfig(),
  );
  const [retroGlitchVhsExpanded, setRetroGlitchVhsExpanded] = useState(true);
  const [activeRetroGlitchVhsPresetId, setActiveRetroGlitchVhsPresetId] =
    useState<RetroGlitchVhsPresetId | null>(null);
  const [retroGlitchVhsConfig, setRetroGlitchVhsConfig] = useState<RetroGlitchVhsConfig>(() =>
    createBypassRetroGlitchVhsConfig(),
  );
  const [broadcastLegalizerExpanded, setBroadcastLegalizerExpanded] = useState(true);
  const [activeBroadcastLegalizerPresetId, setActiveBroadcastLegalizerPresetId] =
    useState<BroadcastLegalizerPresetId | null>(null);
  const [broadcastLegalizerConfig, setBroadcastLegalizerConfig] =
    useState<BroadcastLegalizerConfig>(() => createBypassBroadcastLegalizerConfig());
  const [filmHalationBloomExpanded, setFilmHalationBloomExpanded] = useState(true);
  const [activeFilmHalationBloomPresetId, setActiveFilmHalationBloomPresetId] =
    useState<FilmHalationBloomPresetId | null>(null);
  const [filmHalationBloomConfig, setFilmHalationBloomConfig] = useState<FilmHalationBloomConfig>(
    () => createBypassFilmHalationBloomConfig(),
  );
  const [filmGrainTextureExpanded, setFilmGrainTextureExpanded] = useState(true);
  const [activeFilmGrainTexturePresetId, setActiveFilmGrainTexturePresetId] =
    useState<FilmGrainTexturePresetId | null>(null);
  const [filmGrainTextureConfig, setFilmGrainTextureConfig] = useState<FilmGrainTextureConfig>(
    () => createBypassFilmGrainTextureConfig(),
  );
  const [lensDistortionVignetteExpanded, setLensDistortionVignetteExpanded] = useState(true);
  const [activeLensDistortionVignettePresetId, setActiveLensDistortionVignettePresetId] =
    useState<LensDistortionPresetId | null>(null);
  const [lensDistortionVignetteConfig, setLensDistortionVignetteConfig] =
    useState<LensDistortionVignetteConfig>(() => createBypassLensDistortionVignetteConfig());
  const [colorTempSplitToneExpanded, setColorTempSplitToneExpanded] = useState(true);
  const [activeColorTempSplitTonePresetId, setActiveColorTempSplitTonePresetId] =
    useState<ColorTempSplitTonePresetId | null>(null);
  const [colorTempSplitToneConfig, setColorTempSplitToneConfig] =
    useState<ColorTempSplitToneConfig>(() => createBypassColorTempSplitToneConfig());
  const [videoSharpenClarityExpanded, setVideoSharpenClarityExpanded] = useState(true);
  const [activeVideoSharpenClarityPresetId, setActiveVideoSharpenClarityPresetId] =
    useState<VideoSharpenClarityPresetId | null>(null);
  const [videoSharpenClarityConfig, setVideoSharpenClarityConfig] =
    useState<VideoSharpenClarityConfig>(() => createBypassVideoSharpenClarityConfig());
  const [videoDeinterlaceDeflickerExpanded, setVideoDeinterlaceDeflickerExpanded] = useState(true);
  const [activeVideoDeinterlaceDeflickerPresetId, setActiveVideoDeinterlaceDeflickerPresetId] =
    useState<VideoDeinterlaceDeflickerPresetId | null>(null);
  const [videoDeinterlaceDeflickerConfig, setVideoDeinterlaceDeflickerConfig] =
    useState<VideoDeinterlaceDeflickerConfig>(() => createBypassVideoDeinterlaceDeflickerConfig());
  const [videoAnamorphicFlareExpanded, setVideoAnamorphicFlareExpanded] = useState(true);
  const [activeVideoAnamorphicFlarePresetId, setActiveVideoAnamorphicFlarePresetId] =
    useState<VideoAnamorphicFlarePresetId | null>(null);
  const [videoAnamorphicFlareConfig, setVideoAnamorphicFlareConfig] =
    useState<VideoAnamorphicFlareConfig>(() => createBypassVideoAnamorphicFlareConfig());
  const [videoDehazeClarityExpanded, setVideoDehazeClarityExpanded] = useState(true);
  const [activeVideoDehazeClarityPresetId, setActiveVideoDehazeClarityPresetId] =
    useState<VideoDehazeClarityPresetId | null>(null);
  const [videoDehazeClarityConfig, setVideoDehazeClarityConfig] =
    useState<VideoDehazeClarityConfig>(() => createBypassVideoDehazeClarityConfig());
  const [videoSkinToneRetouchExpanded, setVideoSkinToneRetouchExpanded] = useState(true);
  const [activeVideoSkinToneRetouchPresetId, setActiveVideoSkinToneRetouchPresetId] =
    useState<VideoSkinToneRetouchPresetId | null>(null);
  const [videoSkinToneRetouchConfig, setVideoSkinToneRetouchConfig] =
    useState<VideoSkinToneRetouchConfig>(() => createBypassVideoSkinToneRetouchConfig());
  const [videoChromaKeySpillExpanded, setVideoChromaKeySpillExpanded] = useState(true);
  const [activeVideoChromaKeySpillPresetId, setActiveVideoChromaKeySpillPresetId] =
    useState<VideoChromaKeySpillPresetId | null>(null);
  const [videoChromaKeySpillConfig, setVideoChromaKeySpillConfig] =
    useState<VideoChromaKeySpillConfig>(() => createBypassVideoChromaKeySpillConfig());
  const [videoTemporalDenoiseExpanded, setVideoTemporalDenoiseExpanded] = useState(true);
  const [activeVideoTemporalDenoisePresetId, setActiveVideoTemporalDenoisePresetId] =
    useState<VideoTemporalDenoisePresetId | null>(null);
  const [videoTemporalDenoiseConfig, setVideoTemporalDenoiseConfig] =
    useState<VideoTemporalDenoiseConfig>(() => createBypassVideoTemporalDenoiseConfig());
  const [videoShotColorMatchExpanded, setVideoShotColorMatchExpanded] = useState(true);
  const [activeVideoShotColorMatchPresetId, setActiveVideoShotColorMatchPresetId] =
    useState<VideoShotColorMatchPresetId | null>(null);
  const [videoShotColorMatchConfig, setVideoShotColorMatchConfig] =
    useState<VideoShotColorMatchConfig>(() => createBypassVideoShotColorMatchConfig());
  const [videoHdrToneMapExpanded, setVideoHdrToneMapExpanded] = useState(true);
  const [activeVideoHdrToneMapPresetId, setActiveVideoHdrToneMapPresetId] =
    useState<VideoHdrToneMapPresetId | null>(null);
  const [videoHdrToneMapConfig, setVideoHdrToneMapConfig] =
    useState<VideoHdrToneMapConfig>(() => createBypassVideoHdrToneMapConfig());
  const [videoSelectiveHslExpanded, setVideoSelectiveHslExpanded] = useState(true);
  const [activeVideoSelectiveHslPresetId, setActiveVideoSelectiveHslPresetId] =
    useState<VideoSelectiveHslPresetId | null>(null);
  const [videoSelectiveHslConfig, setVideoSelectiveHslConfig] =
    useState<VideoSelectiveHslConfig>(() => createBypassVideoSelectiveHslConfig());
  const [videoFalseColorZebraExpanded, setVideoFalseColorZebraExpanded] = useState(true);
  const [activeVideoFalseColorZebraPresetId, setActiveVideoFalseColorZebraPresetId] =
    useState<VideoFalseColorZebraPresetId | null>(null);
  const [videoFalseColorZebraConfig, setVideoFalseColorZebraConfig] =
    useState<VideoFalseColorZebraConfig>(() => createBypassVideoFalseColorZebraConfig());
  const [videoColorWheelsPivotExpanded, setVideoColorWheelsPivotExpanded] = useState(true);
  const [activeVideoColorWheelsPivotPresetId, setActiveVideoColorWheelsPivotPresetId] =
    useState<VideoColorWheelsPivotPresetId | null>(null);
  const [videoColorWheelsPivotConfig, setVideoColorWheelsPivotConfig] =
    useState<VideoColorWheelsPivotConfig>(() => createBypassVideoColorWheelsPivotConfig());
  const [videoParametricCurvesExpanded, setVideoParametricCurvesExpanded] = useState(true);
  const [activeVideoParametricCurvesPresetId, setActiveVideoParametricCurvesPresetId] =
    useState<VideoParametricCurvesPresetId | null>(null);
  const [videoParametricCurvesConfig, setVideoParametricCurvesConfig] =
    useState<VideoParametricCurvesConfig>(() => createBypassVideoParametricCurvesConfig());
  const [videoChromaticAberrationExpanded, setVideoChromaticAberrationExpanded] = useState(true);
  const [activeVideoChromaticAberrationPresetId, setActiveVideoChromaticAberrationPresetId] =
    useState<VideoChromaticAberrationPresetId | null>(null);
  const [videoChromaticAberrationConfig, setVideoChromaticAberrationConfig] =
    useState<VideoChromaticAberrationConfig>(() => createBypassVideoChromaticAberrationConfig());
  const [videoShadowHighlightRecoveryExpanded, setVideoShadowHighlightRecoveryExpanded] =
    useState(true);
  const [
    activeVideoShadowHighlightRecoveryPresetId,
    setActiveVideoShadowHighlightRecoveryPresetId,
  ] = useState<VideoShadowHighlightRecoveryPresetId | null>(null);
  const [videoShadowHighlightRecoveryConfig, setVideoShadowHighlightRecoveryConfig] =
    useState<VideoShadowHighlightRecoveryConfig>(() =>
      createBypassVideoShadowHighlightRecoveryConfig(),
    );
  const [videoGraduatedNdExpanded, setVideoGraduatedNdExpanded] = useState(true);
  const [activeVideoGraduatedNdPresetId, setActiveVideoGraduatedNdPresetId] =
    useState<VideoGraduatedNdPresetId | null>(null);
  const [videoGraduatedNdConfig, setVideoGraduatedNdConfig] = useState<VideoGraduatedNdConfig>(() =>
    createBypassVideoGraduatedNdConfig(),
  );
  const [videoSplitToneBleachExpanded, setVideoSplitToneBleachExpanded] = useState(true);
  const [activeVideoSplitToneBleachPresetId, setActiveVideoSplitToneBleachPresetId] =
    useState<VideoSplitToneBleachPresetId | null>(null);
  const [videoSplitToneBleachConfig, setVideoSplitToneBleachConfig] =
    useState<VideoSplitToneBleachConfig>(() => createBypassVideoSplitToneBleachConfig());
  const [videoCubeLutTransformExpanded, setVideoCubeLutTransformExpanded] = useState(true);
  const [activeVideoCubeLutTransformPresetId, setActiveVideoCubeLutTransformPresetId] =
    useState<VideoCubeLutTransformPresetId | null>(null);
  const [videoCubeLutTransformConfig, setVideoCubeLutTransformConfig] =
    useState<VideoCubeLutTransformConfig>(() => createBypassVideoCubeLutTransformConfig());
  const [videoTemporalTrailEchoExpanded, setVideoTemporalTrailEchoExpanded] = useState(true);
  const [activeVideoTemporalTrailEchoPresetId, setActiveVideoTemporalTrailEchoPresetId] =
    useState<VideoTemporalTrailEchoPresetId | null>(null);
  const [videoTemporalTrailEchoConfig, setVideoTemporalTrailEchoConfig] =
    useState<VideoTemporalTrailEchoConfig>(() => createBypassVideoTemporalTrailEchoConfig());
  const [videoHueLumaCurvesExpanded, setVideoHueLumaCurvesExpanded] = useState(true);
  const [activeVideoHueLumaCurvesPresetId, setActiveVideoHueLumaCurvesPresetId] =
    useState<VideoHueLumaCurvesPresetId | null>(null);
  const [videoHueLumaCurvesConfig, setVideoHueLumaCurvesConfig] =
    useState<VideoHueLumaCurvesConfig>(() => createBypassVideoHueLumaCurvesConfig());
  const [videoColorSpiderWarpExpanded, setVideoColorSpiderWarpExpanded] = useState(true);
  const [activeVideoColorSpiderWarpPresetId, setActiveVideoColorSpiderWarpPresetId] =
    useState<VideoColorSpiderWarpPresetId | null>(null);
  const [videoColorSpiderWarpConfig, setVideoColorSpiderWarpConfig] =
    useState<VideoColorSpiderWarpConfig>(() => createBypassVideoColorSpiderWarpConfig());
  const [videoPrismDispersionFlareExpanded, setVideoPrismDispersionFlareExpanded] = useState(true);
  const [activeVideoPrismDispersionFlarePresetId, setActiveVideoPrismDispersionFlarePresetId] =
    useState<VideoPrismDispersionFlarePresetId | null>(null);
  const [videoPrismDispersionFlareConfig, setVideoPrismDispersionFlareConfig] =
    useState<VideoPrismDispersionFlareConfig>(() => createBypassVideoPrismDispersionFlareConfig());
  const [videoOpticalVignetteSpotlightExpanded, setVideoOpticalVignetteSpotlightExpanded] =
    useState(true);
  const [
    activeVideoOpticalVignetteSpotlightPresetId,
    setActiveVideoOpticalVignetteSpotlightPresetId,
  ] = useState<VideoOpticalVignetteSpotlightPresetId | null>(null);
  const [videoOpticalVignetteSpotlightConfig, setVideoOpticalVignetteSpotlightConfig] =
    useState<VideoOpticalVignetteSpotlightConfig>(() =>
      createBypassVideoOpticalVignetteSpotlightConfig(),
    );
  const [videoFilmGateWeaveFlickerExpanded, setVideoFilmGateWeaveFlickerExpanded] =
    useState(true);
  const [
    activeVideoFilmGateWeaveFlickerPresetId,
    setActiveVideoFilmGateWeaveFlickerPresetId,
  ] = useState<VideoFilmGateWeaveFlickerPresetId | null>(null);
  const [videoFilmGateWeaveFlickerConfig, setVideoFilmGateWeaveFlickerConfig] =
    useState<VideoFilmGateWeaveFlickerConfig>(() =>
      createBypassVideoFilmGateWeaveFlickerConfig(),
    );
  const [videoLensBreathingBokehExpanded, setVideoLensBreathingBokehExpanded] = useState(true);
  const [activeVideoLensBreathingBokehPresetId, setActiveVideoLensBreathingBokehPresetId] =
    useState<VideoLensBreathingBokehPresetId | null>(null);
  const [videoLensBreathingBokehConfig, setVideoLensBreathingBokehConfig] =
    useState<VideoLensBreathingBokehConfig>(() => createBypassVideoLensBreathingBokehConfig());
  const [videoInfraredEmulsionGlowExpanded, setVideoInfraredEmulsionGlowExpanded] = useState(true);
  const [activeVideoInfraredEmulsionGlowPresetId, setActiveVideoInfraredEmulsionGlowPresetId] =
    useState<VideoInfraredEmulsionGlowPresetId | null>(null);
  const [videoInfraredEmulsionGlowConfig, setVideoInfraredEmulsionGlowConfig] =
    useState<VideoInfraredEmulsionGlowConfig>(() => createBypassVideoInfraredEmulsionGlowConfig());
  const [videoAnamorphicDesqueezeMatteExpanded, setVideoAnamorphicDesqueezeMatteExpanded] =
    useState(true);
  const [
    activeVideoAnamorphicDesqueezeMattePresetId,
    setActiveVideoAnamorphicDesqueezeMattePresetId,
  ] = useState<VideoAnamorphicDesqueezeMattePresetId | null>(null);
  const [videoAnamorphicDesqueezeMatteConfig, setVideoAnamorphicDesqueezeMatteConfig] =
    useState<VideoAnamorphicDesqueezeMatteConfig>(() =>
      createBypassVideoAnamorphicDesqueezeMatteConfig(),
    );
  const [videoCrossProcessSlideExpanded, setVideoCrossProcessSlideExpanded] = useState(true);
  const [activeVideoCrossProcessSlidePresetId, setActiveVideoCrossProcessSlidePresetId] =
    useState<VideoCrossProcessSlidePresetId | null>(null);
  const [videoCrossProcessSlideConfig, setVideoCrossProcessSlideConfig] =
    useState<VideoCrossProcessSlideConfig>(() => createBypassVideoCrossProcessSlideConfig());
  const [videoOpticalDiffusionGlowExpanded, setVideoOpticalDiffusionGlowExpanded] = useState(true);
  const [activeVideoOpticalDiffusionGlowPresetId, setActiveVideoOpticalDiffusionGlowPresetId] =
    useState<VideoOpticalDiffusionGlowPresetId | null>(null);
  const [videoOpticalDiffusionGlowConfig, setVideoOpticalDiffusionGlowConfig] =
    useState<VideoOpticalDiffusionGlowConfig>(() =>
      createBypassVideoOpticalDiffusionGlowConfig(),
    );
  const [videoAnamorphicOpticsExpanded, setVideoAnamorphicOpticsExpanded] = useState(true);
  const [activeVideoAnamorphicOpticsPresetId, setActiveVideoAnamorphicOpticsPresetId] =
    useState<VideoAnamorphicOpticsPresetId | null>(null);
  const [videoAnamorphicOpticsConfig, setVideoAnamorphicOpticsConfig] =
    useState<VideoAnamorphicOpticsConfig>(() => createBypassVideoAnamorphicOpticsConfig());
  const [videoDebandingDitherExpanded, setVideoDebandingDitherExpanded] = useState(true);
  const [activeVideoDebandingDitherPresetId, setActiveVideoDebandingDitherPresetId] =
    useState<VideoDebandingDitherPresetId | null>(null);
  const [videoDebandingDitherConfig, setVideoDebandingDitherConfig] =
    useState<VideoDebandingDitherConfig>(() => createBypassVideoDebandingDitherConfig());
  const [videoTechnicolorDyeTransferExpanded, setVideoTechnicolorDyeTransferExpanded] =
    useState(true);
  const [activeVideoTechnicolorDyeTransferPresetId, setActiveVideoTechnicolorDyeTransferPresetId] =
    useState<VideoTechnicolorDyeTransferPresetId | null>(null);
  const [videoTechnicolorDyeTransferConfig, setVideoTechnicolorDyeTransferConfig] =
    useState<VideoTechnicolorDyeTransferConfig>(() =>
      createBypassVideoTechnicolorDyeTransferConfig(),
    );
  const [videoSplitDiopterFocusExpanded, setVideoSplitDiopterFocusExpanded] = useState(true);
  const [activeVideoSplitDiopterPresetId, setActiveVideoSplitDiopterPresetId] =
    useState<VideoSplitDiopterPresetId | null>(null);
  const [videoSplitDiopterFocusConfig, setVideoSplitDiopterFocusConfig] =
    useState<VideoSplitDiopterFocusConfig>(() => createBypassVideoSplitDiopterConfig());
  const [videoDayForNightExpanded, setVideoDayForNightExpanded] = useState(true);
  const [activeVideoDayForNightPresetId, setActiveVideoDayForNightPresetId] =
    useState<VideoDayForNightPresetId | null>(null);
  const [videoDayForNightConfig, setVideoDayForNightConfig] = useState<VideoDayForNightConfig>(() =>
    createBypassVideoDayForNightConfig(),
  );
  const [videoOpticalPrismExpanded, setVideoOpticalPrismExpanded] = useState(true);
  const [activeVideoOpticalPrismPresetId, setActiveVideoOpticalPrismPresetId] =
    useState<VideoOpticalPrismCausticsPresetId | null>(null);
  const [videoOpticalPrismConfig, setVideoOpticalPrismConfig] =
    useState<VideoOpticalPrismCausticsConfig>(() => createBypassVideoOpticalPrismCausticsConfig());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeLook = useMemo(() => getColorLookPreset(activeLookId), [activeLookId]);
  const activeCssFilter = useMemo(() => buildCssFilterFromLook(activeLook, 1), [activeLook]);
  const wheelCssFilter = useMemo(() => buildColorWheelsCssFilter(wheelGrade), [wheelGrade]);
  const wheelSummary = useMemo(() => summarizeColorGrade(wheelGrade), [wheelGrade]);
  const denoiseSummary = useMemo(
    () => summarizeDenoiseGrainConfig(denoiseConfig),
    [denoiseConfig],
  );
  const lensOpticsSummary = useMemo(
    () => summarizeLensOpticsConfig(lensOpticsConfig),
    [lensOpticsConfig],
  );
  const halationSummary = useMemo(
    () => summarizeHalationBloomImpact(halationConfig),
    [halationConfig],
  );
  const halationCssFilter = useMemo(
    () => buildHalationBloomFilterCss(halationConfig),
    [halationConfig],
  );
  const filmGateSummary = useMemo(
    () => summarizeFilmGateWeaveConfig(filmGateConfig),
    [filmGateConfig],
  );
  const colorCurvesSummary = useMemo(
    () => summarizeColorCurvesConfig(colorCurvesConfig),
    [colorCurvesConfig],
  );
  const filmPrintSummary = useMemo(
    () => summarizeFilmPrintConfig(filmPrintConfig),
    [filmPrintConfig],
  );
  const vintageStylizerSummary = useMemo(
    () => summarizeVintageStylizerConfig(vintageStylizerConfig),
    [vintageStylizerConfig],
  );
  const glitchVhsSummary = useMemo(
    () => summarizeGlitchVhsConfig(glitchVhsConfig),
    [glitchVhsConfig],
  );
  const motionBlurDofSummary = useMemo(
    () => summarizeMotionBlurDofConfig(motionBlurDofConfig),
    [motionBlurDofConfig],
  );
  const retroGlitchVhsSummary = useMemo(
    () => summarizeRetroGlitchVhsConfig(retroGlitchVhsConfig),
    [retroGlitchVhsConfig],
  );
  const broadcastLegalizerSummary = useMemo(
    () => summarizeBroadcastLegalizerConfig(broadcastLegalizerConfig),
    [broadcastLegalizerConfig],
  );
  const filmHalationBloomSummary = useMemo(
    () => summarizeFilmHalationBloomConfig(filmHalationBloomConfig),
    [filmHalationBloomConfig],
  );
  const filmGrainTextureSummary = useMemo(
    () => summarizeFilmGrainTextureConfig(filmGrainTextureConfig),
    [filmGrainTextureConfig],
  );
  const lensDistortionVignetteSummary = useMemo(
    () => summarizeLensDistortionVignetteConfig(lensDistortionVignetteConfig),
    [lensDistortionVignetteConfig],
  );
  const colorTempSplitToneSummary = useMemo(
    () => summarizeColorTempSplitToneConfig(colorTempSplitToneConfig),
    [colorTempSplitToneConfig],
  );
  const videoSharpenClaritySummary = useMemo(
    () => summarizeVideoSharpenClarityConfig(videoSharpenClarityConfig),
    [videoSharpenClarityConfig],
  );
  const videoDeinterlaceDeflickerSummary = useMemo(
    () => summarizeVideoDeinterlaceDeflickerConfig(videoDeinterlaceDeflickerConfig),
    [videoDeinterlaceDeflickerConfig],
  );
  const videoAnamorphicFlareSummary = useMemo(
    () => summarizeVideoAnamorphicFlareConfig(videoAnamorphicFlareConfig),
    [videoAnamorphicFlareConfig],
  );
  const videoDehazeClaritySummary = useMemo(
    () => summarizeVideoDehazeClarityConfig(videoDehazeClarityConfig),
    [videoDehazeClarityConfig],
  );
  const skinToneCoveragePct = useMemo(() => {
    if (!rgba || !width || !height) return undefined;
    return buildSkinToneQualifierMask(rgba, width, height, videoSkinToneRetouchConfig).skinCoveragePct;
  }, [rgba, width, height, videoSkinToneRetouchConfig]);
  const videoSkinToneRetouchSummary = useMemo(
    () => summarizeVideoSkinToneRetouchConfig(videoSkinToneRetouchConfig, skinToneCoveragePct),
    [videoSkinToneRetouchConfig, skinToneCoveragePct],
  );
  const chromaKeySpillTelemetry = useMemo(() => {
    if (!rgba || !width || !height) return null;
    return analyzeVideoChromaKeySpillFrame(rgba, width, height, videoChromaKeySpillConfig);
  }, [rgba, width, height, videoChromaKeySpillConfig]);
  const videoChromaKeySpillSummary = useMemo(
    () => summarizeVideoChromaKeySpillConfig(videoChromaKeySpillConfig, chromaKeySpillTelemetry),
    [videoChromaKeySpillConfig, chromaKeySpillTelemetry],
  );
  const temporalDenoiseTelemetry = useMemo(() => {
    if (!rgba || !width || !height) return null;
    return analyzeVideoTemporalDenoiseFrame(
      rgba,
      null,
      width,
      height,
      videoTemporalDenoiseConfig,
    );
  }, [rgba, width, height, videoTemporalDenoiseConfig]);
  const videoTemporalDenoiseSummary = useMemo(
    () => summarizeVideoTemporalDenoiseConfig(videoTemporalDenoiseConfig, temporalDenoiseTelemetry),
    [videoTemporalDenoiseConfig, temporalDenoiseTelemetry],
  );
  const shotColorMatchDelta = useMemo(() => {
    if (!rgba || !width || !height || !videoShotColorMatchConfig.enabled) return null;
    const srcStats = extractFrameColorStats(rgba, width, height);
    const matched = applyVideoShotColorMatchToRgba(
      rgba,
      width,
      height,
      videoShotColorMatchConfig,
    );
    const matchedStats = extractFrameColorStats(matched, width, height);
    return computeShotColorDeltaMetrics(srcStats, matchedStats);
  }, [rgba, width, height, videoShotColorMatchConfig]);
  const videoShotColorMatchSummary = useMemo(
    () => summarizeVideoShotColorMatchConfig(videoShotColorMatchConfig, shotColorMatchDelta),
    [videoShotColorMatchConfig, shotColorMatchDelta],
  );
  const videoHdrToneMapSummary = useMemo(
    () => summarizeVideoHdrToneMapConfig(videoHdrToneMapConfig),
    [videoHdrToneMapConfig],
  );
  const videoSelectiveHslSummary = useMemo(
    () => summarizeVideoSelectiveHslConfig(videoSelectiveHslConfig),
    [videoSelectiveHslConfig],
  );
  const videoFalseColorZebraZones = useMemo(() => {
    if (!rgba || !width || !height || !videoFalseColorZebraConfig.enabled) return null;
    return analyzeVideoExposureZones(rgba, width, height, videoFalseColorZebraConfig);
  }, [rgba, width, height, videoFalseColorZebraConfig]);
  const videoFalseColorZebraSummary = useMemo(
    () => summarizeVideoFalseColorZebraConfig(videoFalseColorZebraConfig, videoFalseColorZebraZones),
    [videoFalseColorZebraConfig, videoFalseColorZebraZones],
  );
  const videoColorWheelsPivotSummary = useMemo(
    () => summarizeVideoColorWheelsPivotConfig(videoColorWheelsPivotConfig),
    [videoColorWheelsPivotConfig],
  );
  const videoParametricCurvesSummary = useMemo(
    () => summarizeVideoParametricCurvesConfig(videoParametricCurvesConfig),
    [videoParametricCurvesConfig],
  );
  const videoChromaticAberrationSummary = useMemo(
    () => summarizeVideoChromaticAberrationConfig(videoChromaticAberrationConfig),
    [videoChromaticAberrationConfig],
  );
  const videoShadowHighlightRecoverySummary = useMemo(
    () => summarizeVideoShadowHighlightRecoveryConfig(videoShadowHighlightRecoveryConfig),
    [videoShadowHighlightRecoveryConfig],
  );
  const videoGraduatedNdSummary = useMemo(
    () => summarizeVideoGraduatedNdConfig(videoGraduatedNdConfig),
    [videoGraduatedNdConfig],
  );
  const videoSplitToneBleachSummary = useMemo(
    () => summarizeVideoSplitToneBleachConfig(videoSplitToneBleachConfig),
    [videoSplitToneBleachConfig],
  );
  const videoCubeLutTransformSummary = useMemo(
    () => summarizeVideoCubeLutTransformConfig(videoCubeLutTransformConfig),
    [videoCubeLutTransformConfig],
  );
  const videoTemporalTrailEchoSummary = useMemo(
    () => summarizeVideoTemporalTrailEchoConfig(videoTemporalTrailEchoConfig),
    [videoTemporalTrailEchoConfig],
  );
  const videoHueLumaCurvesSummary = useMemo(
    () => summarizeVideoHueLumaCurvesConfig(videoHueLumaCurvesConfig),
    [videoHueLumaCurvesConfig],
  );
  const videoColorSpiderWarpSummary = useMemo(
    () => summarizeVideoColorSpiderWarpConfig(videoColorSpiderWarpConfig),
    [videoColorSpiderWarpConfig],
  );
  const videoPrismDispersionFlareSummary = useMemo(
    () => summarizeVideoPrismDispersionFlareConfig(videoPrismDispersionFlareConfig),
    [videoPrismDispersionFlareConfig],
  );
  const videoOpticalVignetteSpotlightSummary = useMemo(
    () => summarizeVideoOpticalVignetteSpotlightConfig(videoOpticalVignetteSpotlightConfig),
    [videoOpticalVignetteSpotlightConfig],
  );
  const videoFilmGateWeaveFlickerSummary = useMemo(
    () => summarizeVideoFilmGateWeaveFlickerConfig(videoFilmGateWeaveFlickerConfig),
    [videoFilmGateWeaveFlickerConfig],
  );
  const videoLensBreathingBokehSummary = useMemo(
    () => summarizeVideoLensBreathingBokehConfig(videoLensBreathingBokehConfig),
    [videoLensBreathingBokehConfig],
  );
  const videoInfraredEmulsionGlowSummary = useMemo(
    () => summarizeVideoInfraredEmulsionGlowConfig(videoInfraredEmulsionGlowConfig),
    [videoInfraredEmulsionGlowConfig],
  );
  const videoAnamorphicDesqueezeMatteSummary = useMemo(
    () => summarizeVideoAnamorphicDesqueezeMatteConfig(videoAnamorphicDesqueezeMatteConfig),
    [videoAnamorphicDesqueezeMatteConfig],
  );
  const videoCrossProcessSlideSummary = useMemo(
    () => summarizeVideoCrossProcessSlideConfig(videoCrossProcessSlideConfig),
    [videoCrossProcessSlideConfig],
  );
  const videoOpticalDiffusionGlowSummary = useMemo(
    () => summarizeVideoOpticalDiffusionGlowConfig(videoOpticalDiffusionGlowConfig),
    [videoOpticalDiffusionGlowConfig],
  );
  const videoAnamorphicOpticsSummary = useMemo(
    () => summarizeVideoAnamorphicOpticsConfig(videoAnamorphicOpticsConfig),
    [videoAnamorphicOpticsConfig],
  );
  const videoDebandingDitherSummary = useMemo(
    () => summarizeVideoDebandingDitherConfig(videoDebandingDitherConfig),
    [videoDebandingDitherConfig],
  );
  const videoTechnicolorDyeTransferSummary = useMemo(
    () => summarizeVideoTechnicolorDyeTransferConfig(videoTechnicolorDyeTransferConfig),
    [videoTechnicolorDyeTransferConfig],
  );
  const videoSplitDiopterFocusSummary = useMemo(
    () => summarizeVideoSplitDiopterConfig(videoSplitDiopterFocusConfig),
    [videoSplitDiopterFocusConfig],
  );
  const videoDayForNightSummary = useMemo(
    () => summarizeVideoDayForNightConfig(videoDayForNightConfig),
    [videoDayForNightConfig],
  );
  const videoOpticalPrismSummary = useMemo(
    () => summarizeVideoOpticalPrismCausticsConfig(videoOpticalPrismConfig),
    [videoOpticalPrismConfig],
  );
  const activeChannelPoints = useMemo(
    () => getCurveChannelPoints(colorCurvesConfig, colorCurvesConfig.activeChannel),
    [colorCurvesConfig],
  );
  const activeCurveSvgPath = useMemo(
    () => buildColorCurveSvgPath(activeChannelPoints, 160, 72, 32),
    [activeChannelPoints],
  );
  const activeMidtoneLift = useMemo(() => {
    const raw = evaluateMonotoneCurve(activeChannelPoints, 0.5) - 0.5;
    return Math.max(-0.35, Math.min(0.35, Number(raw.toFixed(2))));
  }, [activeChannelPoints]);
  const splitPaths = useMemo(
    () => computeSplitScreenClipPaths(splitEnabled ? 0.5 : 1, 'vertical'),
    [splitEnabled],
  );

  const commitDenoiseConfig = (
    nextConfig: DenoiseGrainConfig,
    presetId: DenoiseGrainPresetId | null,
  ) => {
    const sanitized = sanitizeDenoiseGrainConfig(nextConfig);
    setDenoiseConfig(sanitized);
    setActiveDenoisePresetId(presetId);
    onDenoiseGrainChange?.(sanitized);
  };

  const handleSelectDenoisePreset = (presetId: DenoiseGrainPresetId) => {
    const preset = getDenoiseGrainPreset(presetId);
    commitDenoiseConfig(preset.config, preset.id);
  };

  const handleResetDenoiseConfig = () => {
    commitDenoiseConfig(createBypassDenoiseGrainConfig(), DEFAULT_DENOISE_GRAIN_PRESET_ID);
  };

  const commitLensOpticsConfig = (
    nextConfig: LensOpticsConfig,
    presetId: LensOpticsPresetId | null,
  ) => {
    const sanitized = sanitizeLensOpticsConfig(nextConfig);
    setLensOpticsConfig(sanitized);
    setActiveLensOpticsPresetId(presetId);
    onLensOpticsChange?.(sanitized);
  };

  const handleSelectLensOpticsPreset = (presetId: LensOpticsPresetId) => {
    const preset = getLensOpticsPreset(presetId);
    commitLensOpticsConfig(preset.config, preset.id);
  };

  const handleResetLensOpticsConfig = () => {
    commitLensOpticsConfig(createNeutralLensOpticsConfig(), DEFAULT_LENS_OPTICS_PRESET_ID);
  };

  const commitHalationBloomConfig = (
    nextConfig: HalationBloomConfig,
    presetId: HalationBloomPresetId | null,
  ) => {
    const normalized = normalizeHalationBloomConfig(nextConfig);
    setHalationConfig(normalized);
    setActiveHalationPresetId(presetId);
    onHalationBloomChange?.(normalized, buildHalationBloomFilterCss(normalized));
  };

  const handleSelectHalationPreset = (presetId: HalationBloomPresetId) => {
    const preset = getHalationBloomPreset(presetId);
    commitHalationBloomConfig(preset.config, preset.id);
  };

  const handleResetHalationBloom = () => {
    commitHalationBloomConfig(createNeutralHalationBloomConfig(), DEFAULT_HALATION_BLOOM_PRESET_ID);
  };

  const commitFilmGateWeaveConfig = (
    nextConfig: FilmGateWeaveConfig,
    presetId: FilmGateWeavePresetId | null,
  ) => {
    const normalized = normalizeFilmGateWeaveConfig(nextConfig);
    setFilmGateConfig(normalized);
    setActiveFilmGatePresetId(presetId);
    onFilmGateWeaveChange?.(normalized, summarizeFilmGateWeaveConfig(normalized));
  };

  const handleSelectFilmGatePreset = (presetId: FilmGateWeavePresetId) => {
    const preset = getFilmGateWeavePreset(presetId);
    commitFilmGateWeaveConfig(preset.config, preset.id);
  };

  const handleResetFilmGateWeave = () => {
    commitFilmGateWeaveConfig(
      createCleanBypassFilmGateWeaveConfig(),
      DEFAULT_FILM_GATE_WEAVE_PRESET_ID,
    );
  };

  const commitColorCurvesConfig = (
    nextConfig: ColorCurvesConfig,
    presetId: ColorCurvesPresetId | null,
  ) => {
    const normalized = normalizeColorCurvesConfig(nextConfig);
    setColorCurvesConfig(normalized);
    setActiveColorCurvesPresetId(presetId);
    onColorCurvesChange?.(normalized, summarizeColorCurvesConfig(normalized));
  };

  const handleSelectColorCurvesPreset = (presetId: ColorCurvesPresetId) => {
    const preset = getColorCurvesPreset(presetId);
    commitColorCurvesConfig(
      { ...preset.config, activeChannel: colorCurvesConfig.activeChannel },
      preset.id,
    );
  };

  const handleSelectColorCurvesChannel = (channel: ColorCurveChannel) => {
    commitColorCurvesConfig(
      { ...colorCurvesConfig, activeChannel: channel },
      activeColorCurvesPresetId,
    );
  };

  const handleResetColorCurves = () => {
    commitColorCurvesConfig(
      createLinearBypassColorCurvesConfig(),
      DEFAULT_COLOR_CURVES_PRESET_ID,
    );
  };

  const commitFilmPrintConfig = (
    nextConfig: FilmPrintEmulationConfig,
    presetId: FilmPrintPresetId | null,
  ) => {
    const normalized = normalizeFilmPrintConfig(nextConfig);
    setFilmPrintConfig(normalized);
    setActiveFilmPrintPresetId(presetId);
    onFilmPrintChange?.(normalized, summarizeFilmPrintConfig(normalized));
  };

  const handleSelectFilmPrintPreset = (presetId: FilmPrintPresetId) => {
    const preset = getFilmPrintPresetById(presetId);
    commitFilmPrintConfig(preset.config, preset.id);
  };

  const handleResetFilmPrint = () => {
    commitFilmPrintConfig(createBypassFilmPrintConfig(), null);
  };

  const commitVintageStylizerConfig = (
    nextConfig: VintageStylizerConfig,
    presetId: VintageStylizerPresetId | null,
  ) => {
    const normalized = normalizeVintageStylizerConfig(nextConfig);
    setVintageStylizerConfig(normalized);
    setActiveVintageStylizerPresetId(presetId);
    onVintageStylizerChange?.(normalized, summarizeVintageStylizerConfig(normalized));
  };

  const handleSelectVintageStylizerPreset = (presetId: VintageStylizerPresetId) => {
    const preset = getVintageStylizerPresetById(presetId);
    if (!preset) return;
    commitVintageStylizerConfig(preset.config, preset.id);
  };

  const handleResetVintageStylizer = () => {
    commitVintageStylizerConfig(createBypassVintageStylizerConfig(), null);
  };

  const commitGlitchVhsConfig = (nextConfig: Partial<GlitchVhsFxConfig>, presetId: string | null) => {
    const normalized = normalizeGlitchVhsConfig(nextConfig);
    setGlitchVhsConfig(normalized);
    setActiveGlitchVhsPresetId(presetId);
    onGlitchVhsFxChange?.(normalized, summarizeGlitchVhsConfig(normalized));
  };

  const handleSelectGlitchVhsPreset = (presetId: string) => {
    const preset = getGlitchVhsPresetById(presetId);
    commitGlitchVhsConfig(preset.config, preset.id);
  };

  const handleResetGlitchVhs = () => {
    commitGlitchVhsConfig(createBypassGlitchVhsConfig(), null);
  };

  const commitMotionBlurDofConfig = (
    nextConfig: Partial<MotionBlurDofConfig>,
    presetId: MotionBlurDofPresetId | null,
  ) => {
    const normalized = normalizeMotionBlurDofConfig(nextConfig);
    setMotionBlurDofConfig(normalized);
    setActiveMotionBlurDofPresetId(presetId);
    onMotionBlurDofChange?.(normalized, summarizeMotionBlurDofConfig(normalized));
  };

  const handleSelectMotionBlurDofPreset = (presetId: MotionBlurDofPresetId) => {
    const preset = getMotionBlurDofPresetById(presetId);
    commitMotionBlurDofConfig(preset.config, preset.id);
  };

  const handleResetMotionBlurDof = () => {
    commitMotionBlurDofConfig(createBypassMotionBlurDofConfig(), null);
  };

  const commitRetroGlitchVhsConfig = (
    nextConfig: Partial<RetroGlitchVhsConfig>,
    presetId: RetroGlitchVhsPresetId | null,
  ) => {
    const normalized = normalizeRetroGlitchVhsConfig(nextConfig);
    setRetroGlitchVhsConfig(normalized);
    setActiveRetroGlitchVhsPresetId(presetId);
    onRetroGlitchVhsChange?.(normalized, summarizeRetroGlitchVhsConfig(normalized));
  };

  const handleSelectRetroGlitchVhsPreset = (presetId: RetroGlitchVhsPresetId) => {
    const preset = getRetroGlitchVhsPresetById(presetId);
    commitRetroGlitchVhsConfig(preset.config, preset.id);
  };

  const handleResetRetroGlitchVhs = () => {
    commitRetroGlitchVhsConfig(createBypassRetroGlitchVhsConfig(), null);
  };

  const commitBroadcastLegalizerConfig = (
    nextConfig: Partial<BroadcastLegalizerConfig>,
    presetId: BroadcastLegalizerPresetId | null,
  ) => {
    const normalized = normalizeBroadcastLegalizerConfig(nextConfig);
    setBroadcastLegalizerConfig(normalized);
    setActiveBroadcastLegalizerPresetId(presetId);
    onBroadcastLegalizerChange?.(normalized, summarizeBroadcastLegalizerConfig(normalized));
  };

  const handleSelectBroadcastLegalizerPreset = (presetId: BroadcastLegalizerPresetId) => {
    const preset = getBroadcastLegalizerPresetById(presetId);
    commitBroadcastLegalizerConfig(preset.config, preset.id);
  };

  const handleResetBroadcastLegalizer = () => {
    commitBroadcastLegalizerConfig(createBypassBroadcastLegalizerConfig(), null);
  };

  const commitFilmHalationBloomConfig = (
    nextConfig: Partial<FilmHalationBloomConfig>,
    presetId: FilmHalationBloomPresetId | null,
  ) => {
    const normalized = normalizeFilmHalationBloomConfig(nextConfig);
    setFilmHalationBloomConfig(normalized);
    setActiveFilmHalationBloomPresetId(presetId);
    onFilmHalationBloomChange?.(normalized, summarizeFilmHalationBloomConfig(normalized));
  };

  const handleSelectFilmHalationBloomPreset = (presetId: FilmHalationBloomPresetId) => {
    const preset = getFilmHalationBloomPresetById(presetId);
    commitFilmHalationBloomConfig(preset.config, preset.id);
  };

  const handleResetFilmHalationBloom = () => {
    commitFilmHalationBloomConfig(createBypassFilmHalationBloomConfig(), null);
  };

  const commitFilmGrainTextureConfig = (
    nextConfig: Partial<FilmGrainTextureConfig>,
    presetId: FilmGrainTexturePresetId | null,
  ) => {
    const normalized = normalizeFilmGrainTextureConfig(nextConfig);
    setFilmGrainTextureConfig(normalized);
    setActiveFilmGrainTexturePresetId(presetId);
    onFilmGrainTextureChange?.(normalized, summarizeFilmGrainTextureConfig(normalized));
  };

  const handleSelectFilmGrainTexturePreset = (presetId: FilmGrainTexturePresetId) => {
    const preset = getFilmGrainTexturePresetById(presetId);
    commitFilmGrainTextureConfig(preset.config, preset.id);
  };

  const handleResetFilmGrainTexture = () => {
    commitFilmGrainTextureConfig(createBypassFilmGrainTextureConfig(), null);
  };

  const commitLensDistortionVignetteConfig = (
    nextConfig: Partial<LensDistortionVignetteConfig>,
    presetId: LensDistortionPresetId | null,
  ) => {
    const normalized = normalizeLensDistortionVignetteConfig(nextConfig);
    setLensDistortionVignetteConfig(normalized);
    setActiveLensDistortionVignettePresetId(presetId);
    onLensDistortionVignetteChange?.(
      normalized,
      summarizeLensDistortionVignetteConfig(normalized),
    );
  };

  const handleSelectLensDistortionVignettePreset = (presetId: LensDistortionPresetId) => {
    const preset = getLensDistortionVignettePresetById(presetId);
    commitLensDistortionVignetteConfig(preset.config, preset.id);
  };

  const handleResetLensDistortionVignette = () => {
    commitLensDistortionVignetteConfig(createBypassLensDistortionVignetteConfig(), null);
  };

  const commitColorTempSplitToneConfig = (
    nextConfig: Partial<ColorTempSplitToneConfig>,
    presetId: ColorTempSplitTonePresetId | null,
  ) => {
    const normalized = normalizeColorTempSplitToneConfig(nextConfig);
    setColorTempSplitToneConfig(normalized);
    setActiveColorTempSplitTonePresetId(presetId);
    onColorTempSplitToneChange?.(normalized, summarizeColorTempSplitToneConfig(normalized));
  };

  const handleSelectColorTempSplitTonePreset = (presetId: ColorTempSplitTonePresetId) => {
    const preset = getColorTempSplitTonePresetById(presetId);
    commitColorTempSplitToneConfig(preset.config, preset.id);
  };

  const handleResetColorTempSplitTone = () => {
    commitColorTempSplitToneConfig(createBypassColorTempSplitToneConfig(), null);
  };

  const commitVideoSharpenClarityConfig = (
    nextConfig: Partial<VideoSharpenClarityConfig>,
    presetId: VideoSharpenClarityPresetId | null,
  ) => {
    const normalized = normalizeVideoSharpenClarityConfig(nextConfig);
    setVideoSharpenClarityConfig(normalized);
    setActiveVideoSharpenClarityPresetId(presetId);
    onVideoSharpenClarityChange?.(normalized, summarizeVideoSharpenClarityConfig(normalized));
  };

  const handleSelectVideoSharpenClarityPreset = (presetId: VideoSharpenClarityPresetId) => {
    const preset = getVideoSharpenClarityPresetById(presetId);
    commitVideoSharpenClarityConfig(preset.config, preset.id);
  };

  const handleResetVideoSharpenClarity = () => {
    commitVideoSharpenClarityConfig(createBypassVideoSharpenClarityConfig(), null);
  };

  const commitVideoDeinterlaceDeflickerConfig = (
    nextConfig: Partial<VideoDeinterlaceDeflickerConfig>,
    presetId: VideoDeinterlaceDeflickerPresetId | null,
  ) => {
    const normalized = normalizeVideoDeinterlaceDeflickerConfig(nextConfig);
    setVideoDeinterlaceDeflickerConfig(normalized);
    setActiveVideoDeinterlaceDeflickerPresetId(presetId);
    onVideoDeinterlaceDeflickerChange?.(
      normalized,
      summarizeVideoDeinterlaceDeflickerConfig(normalized),
    );
  };

  const handleSelectVideoDeinterlaceDeflickerPreset = (
    presetId: VideoDeinterlaceDeflickerPresetId,
  ) => {
    const preset = getVideoDeinterlaceDeflickerPresetById(presetId);
    commitVideoDeinterlaceDeflickerConfig(preset.config, preset.id);
  };

  const handleResetVideoDeinterlaceDeflicker = () => {
    commitVideoDeinterlaceDeflickerConfig(createBypassVideoDeinterlaceDeflickerConfig(), null);
  };

  const commitVideoAnamorphicFlareConfig = (
    nextConfig: Partial<VideoAnamorphicFlareConfig>,
    presetId: VideoAnamorphicFlarePresetId | null,
  ) => {
    const normalized = normalizeVideoAnamorphicFlareConfig(nextConfig);
    setVideoAnamorphicFlareConfig(normalized);
    setActiveVideoAnamorphicFlarePresetId(presetId);
    onVideoAnamorphicFlareChange?.(
      normalized,
      summarizeVideoAnamorphicFlareConfig(normalized),
    );
  };

  const handleSelectVideoAnamorphicFlarePreset = (
    presetId: VideoAnamorphicFlarePresetId,
  ) => {
    const preset = getVideoAnamorphicFlarePresetById(presetId);
    commitVideoAnamorphicFlareConfig(preset.config, preset.id);
  };

  const handleResetVideoAnamorphicFlare = () => {
    commitVideoAnamorphicFlareConfig(createBypassVideoAnamorphicFlareConfig(), null);
  };

  const commitVideoDehazeClarityConfig = (
    nextConfig: Partial<VideoDehazeClarityConfig>,
    presetId: VideoDehazeClarityPresetId | null,
  ) => {
    const normalized = normalizeVideoDehazeClarityConfig(nextConfig);
    setVideoDehazeClarityConfig(normalized);
    setActiveVideoDehazeClarityPresetId(presetId);
    onVideoDehazeClarityChange?.(
      normalized,
      summarizeVideoDehazeClarityConfig(normalized),
    );
  };

  const handleSelectVideoDehazeClarityPreset = (
    presetId: VideoDehazeClarityPresetId,
  ) => {
    const preset = getVideoDehazeClarityPresetById(presetId);
    commitVideoDehazeClarityConfig(preset.config, preset.id);
  };

  const handleResetVideoDehazeClarity = () => {
    commitVideoDehazeClarityConfig(createBypassVideoDehazeClarityConfig(), null);
  };

  const commitVideoSkinToneRetouchConfig = (
    nextConfig: Partial<VideoSkinToneRetouchConfig>,
    presetId: VideoSkinToneRetouchPresetId | null,
  ) => {
    const normalized = normalizeVideoSkinToneRetouchConfig({
      ...nextConfig,
      presetId,
    });
    setVideoSkinToneRetouchConfig(normalized);
    setActiveVideoSkinToneRetouchPresetId(presetId);
    onVideoSkinToneRetouchChange?.(
      normalized,
      summarizeVideoSkinToneRetouchConfig(normalized, skinToneCoveragePct),
    );
  };

  const handleSelectVideoSkinToneRetouchPreset = (
    presetId: VideoSkinToneRetouchPresetId,
  ) => {
    const preset = getVideoSkinToneRetouchPresetById(presetId);
    commitVideoSkinToneRetouchConfig(preset.config, preset.id);
  };

  const handleResetVideoSkinToneRetouch = () => {
    commitVideoSkinToneRetouchConfig(createBypassVideoSkinToneRetouchConfig(), null);
  };

  const commitVideoChromaKeySpillConfig = (
    nextConfig: Partial<VideoChromaKeySpillConfig>,
    presetId: VideoChromaKeySpillPresetId | null,
  ) => {
    const normalized = normalizeVideoChromaKeySpillConfig({
      ...nextConfig,
      presetId,
    });
    setVideoChromaKeySpillConfig(normalized);
    setActiveVideoChromaKeySpillPresetId(presetId);
    onVideoChromaKeySpillChange?.(
      normalized,
      summarizeVideoChromaKeySpillConfig(normalized, chromaKeySpillTelemetry),
    );
  };

  const handleSelectVideoChromaKeySpillPreset = (
    presetId: VideoChromaKeySpillPresetId,
  ) => {
    const preset = getVideoChromaKeySpillPresetById(presetId);
    commitVideoChromaKeySpillConfig(preset.config, preset.id);
  };

  const handleResetVideoChromaKeySpill = () => {
    commitVideoChromaKeySpillConfig(createBypassVideoChromaKeySpillConfig(), null);
  };

  const commitVideoTemporalDenoiseConfig = (
    nextConfig: Partial<VideoTemporalDenoiseConfig>,
    presetId: VideoTemporalDenoisePresetId | null,
  ) => {
    const normalized = normalizeVideoTemporalDenoiseConfig({
      ...nextConfig,
      presetId,
    });
    setVideoTemporalDenoiseConfig(normalized);
    setActiveVideoTemporalDenoisePresetId(presetId);
    onVideoTemporalDenoiseChange?.(
      normalized,
      summarizeVideoTemporalDenoiseConfig(normalized, temporalDenoiseTelemetry),
    );
  };

  const handleSelectVideoTemporalDenoisePreset = (
    presetId: VideoTemporalDenoisePresetId,
  ) => {
    const preset = getVideoTemporalDenoisePresetById(presetId);
    commitVideoTemporalDenoiseConfig(preset.config, preset.id);
  };

  const handleResetVideoTemporalDenoise = () => {
    commitVideoTemporalDenoiseConfig(createBypassVideoTemporalDenoiseConfig(), null);
  };

  const commitVideoShotColorMatchConfig = (
    nextConfig: Partial<VideoShotColorMatchConfig>,
    presetId: VideoShotColorMatchPresetId | null,
  ) => {
    const normalized = normalizeVideoShotColorMatchConfig({
      ...nextConfig,
      presetId,
    });
    setVideoShotColorMatchConfig(normalized);
    setActiveVideoShotColorMatchPresetId(presetId);
    onVideoShotColorMatchChange?.(
      normalized,
      summarizeVideoShotColorMatchConfig(normalized, shotColorMatchDelta),
    );
  };

  const handleSelectVideoShotColorMatchPreset = (
    presetId: VideoShotColorMatchPresetId,
  ) => {
    const preset = getVideoShotColorMatchPresetById(presetId);
    commitVideoShotColorMatchConfig(preset.config, preset.id);
  };

  const handleResetVideoShotColorMatch = () => {
    commitVideoShotColorMatchConfig(createBypassVideoShotColorMatchConfig(), null);
  };

  const commitVideoHdrToneMapConfig = (
    nextConfig: Partial<VideoHdrToneMapConfig>,
    presetId: VideoHdrToneMapPresetId | null,
  ) => {
    const normalized = normalizeVideoHdrToneMapConfig(nextConfig);
    setVideoHdrToneMapConfig(normalized);
    setActiveVideoHdrToneMapPresetId(presetId);
    onVideoHdrToneMapChange?.(normalized, summarizeVideoHdrToneMapConfig(normalized));
  };

  const handleSelectVideoHdrToneMapPreset = (presetId: VideoHdrToneMapPresetId) => {
    const preset = getVideoHdrToneMapPresetById(presetId);
    commitVideoHdrToneMapConfig(preset.config, preset.id);
  };

  const handleResetVideoHdrToneMap = () => {
    commitVideoHdrToneMapConfig(createBypassVideoHdrToneMapConfig(), null);
  };

  const commitVideoSelectiveHslConfig = (
    nextConfig: Partial<VideoSelectiveHslConfig>,
    presetId: VideoSelectiveHslPresetId | null,
  ) => {
    const normalized = normalizeVideoSelectiveHslConfig(nextConfig);
    setVideoSelectiveHslConfig(normalized);
    setActiveVideoSelectiveHslPresetId(presetId);
    onVideoSelectiveHslChange?.(normalized, summarizeVideoSelectiveHslConfig(normalized));
  };

  const handleSelectVideoSelectiveHslPreset = (presetId: VideoSelectiveHslPresetId) => {
    const preset = getVideoSelectiveHslPresetById(presetId);
    commitVideoSelectiveHslConfig(preset.config, preset.id);
  };

  const handleToggleVideoSelectiveHslMatte = () => {
    const nextMatte = !videoSelectiveHslConfig.showMatte;
    commitVideoSelectiveHslConfig(
      {
        ...videoSelectiveHslConfig,
        enabled: true,
        mix: Math.max(100, videoSelectiveHslConfig.mix),
        showMatte: nextMatte,
      },
      activeVideoSelectiveHslPresetId,
    );
  };

  const handleResetVideoSelectiveHsl = () => {
    commitVideoSelectiveHslConfig(createBypassVideoSelectiveHslConfig(), null);
  };

  const commitVideoFalseColorZebraConfig = (
    nextConfig: Partial<VideoFalseColorZebraConfig>,
    presetId: VideoFalseColorZebraPresetId | null,
  ) => {
    const normalized = normalizeVideoFalseColorZebraConfig(nextConfig);
    setVideoFalseColorZebraConfig(normalized);
    setActiveVideoFalseColorZebraPresetId(presetId);
    const zones =
      rgba && width && height && normalized.enabled
        ? analyzeVideoExposureZones(rgba, width, height, normalized)
        : null;
    onVideoFalseColorZebraChange?.(
      normalized,
      summarizeVideoFalseColorZebraConfig(normalized, zones),
    );
  };

  const handleSelectVideoFalseColorZebraPreset = (presetId: VideoFalseColorZebraPresetId) => {
    const preset = getVideoFalseColorZebraPresetById(presetId);
    commitVideoFalseColorZebraConfig(preset.config, preset.id);
  };

  const handleResetVideoFalseColorZebra = () => {
    commitVideoFalseColorZebraConfig(createBypassVideoFalseColorZebraConfig(), null);
  };

  const commitVideoColorWheelsPivotConfig = (
    nextConfig: Partial<VideoColorWheelsPivotConfig>,
    presetId: VideoColorWheelsPivotPresetId | null,
  ) => {
    const normalized = normalizeVideoColorWheelsPivotConfig(nextConfig);
    setVideoColorWheelsPivotConfig(normalized);
    setActiveVideoColorWheelsPivotPresetId(presetId);
    onVideoColorWheelsPivotChange?.(
      normalized,
      summarizeVideoColorWheelsPivotConfig(normalized),
    );
  };

  const handleSelectVideoColorWheelsPivotPreset = (
    presetId: VideoColorWheelsPivotPresetId,
  ) => {
    const preset = getVideoColorWheelsPivotPresetById(presetId);
    commitVideoColorWheelsPivotConfig(preset.config, preset.id);
  };

  const handleResetVideoColorWheelsPivot = () => {
    commitVideoColorWheelsPivotConfig(createBypassVideoColorWheelsPivotConfig(), null);
  };

  const commitVideoParametricCurvesConfig = (
    nextConfig: Partial<VideoParametricCurvesConfig>,
    presetId: VideoParametricCurvesPresetId | null,
  ) => {
    const normalized = normalizeVideoParametricCurvesConfig(nextConfig);
    setVideoParametricCurvesConfig(normalized);
    setActiveVideoParametricCurvesPresetId(presetId);
    onVideoParametricCurvesChange?.(
      normalized,
      summarizeVideoParametricCurvesConfig(normalized),
    );
  };

  const handleSelectVideoParametricCurvesPreset = (
    presetId: VideoParametricCurvesPresetId,
  ) => {
    const preset = getVideoParametricCurvesPresetById(presetId);
    if (!preset) return;
    commitVideoParametricCurvesConfig(preset.config, preset.id);
  };

  const handleResetVideoParametricCurves = () => {
    commitVideoParametricCurvesConfig(createBypassVideoParametricCurvesConfig(), null);
  };

  const commitVideoChromaticAberrationConfig = (
    nextConfig: Partial<VideoChromaticAberrationConfig>,
    presetId: VideoChromaticAberrationPresetId | null,
  ) => {
    const normalized = normalizeVideoChromaticAberrationConfig(nextConfig);
    setVideoChromaticAberrationConfig(normalized);
    setActiveVideoChromaticAberrationPresetId(presetId);
    onVideoChromaticAberrationChange?.(
      normalized,
      summarizeVideoChromaticAberrationConfig(normalized),
    );
  };

  const handleSelectVideoChromaticAberrationPreset = (
    presetId: VideoChromaticAberrationPresetId,
  ) => {
    const preset = getVideoChromaticAberrationPresetById(presetId);
    if (!preset) return;
    commitVideoChromaticAberrationConfig(preset.config, preset.id);
  };

  const handleResetVideoChromaticAberration = () => {
    commitVideoChromaticAberrationConfig(createBypassVideoChromaticAberrationConfig(), null);
  };

  const commitVideoShadowHighlightRecoveryConfig = (
    nextConfig: Partial<VideoShadowHighlightRecoveryConfig>,
    presetId: VideoShadowHighlightRecoveryPresetId | null,
  ) => {
    const sanitized = sanitizeVideoShadowHighlightRecoveryConfig(nextConfig);
    setVideoShadowHighlightRecoveryConfig(sanitized);
    setActiveVideoShadowHighlightRecoveryPresetId(presetId);
    onVideoShadowHighlightRecoveryChange?.(
      sanitized,
      summarizeVideoShadowHighlightRecoveryConfig(sanitized),
    );
  };

  const handleSelectVideoShadowHighlightRecoveryPreset = (
    presetId: VideoShadowHighlightRecoveryPresetId,
  ) => {
    const preset = getVideoShadowHighlightRecoveryPresetById(presetId);
    if (!preset) return;
    commitVideoShadowHighlightRecoveryConfig(preset.config, preset.id);
  };

  const handleResetVideoShadowHighlightRecovery = () => {
    commitVideoShadowHighlightRecoveryConfig(
      createBypassVideoShadowHighlightRecoveryConfig(),
      null,
    );
  };

  const commitVideoGraduatedNdConfig = (
    nextConfig: Partial<VideoGraduatedNdConfig>,
    presetId: VideoGraduatedNdPresetId | null,
  ) => {
    const normalized = normalizeVideoGraduatedNdConfig(nextConfig);
    setVideoGraduatedNdConfig(normalized);
    setActiveVideoGraduatedNdPresetId(presetId);
    onVideoGraduatedNdChange?.(normalized, summarizeVideoGraduatedNdConfig(normalized));
  };

  const handleSelectVideoGraduatedNdPreset = (presetId: VideoGraduatedNdPresetId) => {
    const preset = getVideoGraduatedNdPresetById(presetId);
    if (!preset) return;
    commitVideoGraduatedNdConfig(preset.config, preset.id);
  };

  const handleResetVideoGraduatedNd = () => {
    commitVideoGraduatedNdConfig(createBypassVideoGraduatedNdConfig(), null);
  };

  const commitVideoSplitToneBleachConfig = (
    nextConfig: Partial<VideoSplitToneBleachConfig>,
    presetId: VideoSplitToneBleachPresetId | null,
  ) => {
    const sanitized = sanitizeVideoSplitToneBleachConfig(nextConfig);
    setVideoSplitToneBleachConfig(sanitized);
    setActiveVideoSplitToneBleachPresetId(presetId);
    onVideoSplitToneBleachChange?.(sanitized, summarizeVideoSplitToneBleachConfig(sanitized));
  };

  const handleSelectVideoSplitToneBleachPreset = (presetId: VideoSplitToneBleachPresetId) => {
    const preset = getVideoSplitToneBleachPresetById(presetId);
    if (!preset) return;
    commitVideoSplitToneBleachConfig(preset.config, preset.id);
  };

  const handleResetVideoSplitToneBleach = () => {
    commitVideoSplitToneBleachConfig(createBypassVideoSplitToneBleachConfig(), null);
  };

  const commitVideoCubeLutTransformConfig = (
    nextConfig: Partial<VideoCubeLutTransformConfig>,
    presetId: VideoCubeLutTransformPresetId | null,
  ) => {
    const sanitized = sanitizeVideoCubeLutTransformConfig(nextConfig);
    setVideoCubeLutTransformConfig(sanitized);
    setActiveVideoCubeLutTransformPresetId(presetId);
    onVideoCubeLutTransformChange?.(sanitized, summarizeVideoCubeLutTransformConfig(sanitized));
  };

  const handleSelectVideoCubeLutTransformPreset = (presetId: VideoCubeLutTransformPresetId) => {
    const preset = getVideoCubeLutTransformPresetById(presetId);
    if (!preset) return;
    commitVideoCubeLutTransformConfig(preset.config, preset.id);
  };

  const handleResetVideoCubeLutTransform = () => {
    commitVideoCubeLutTransformConfig(createBypassVideoCubeLutTransformConfig(), null);
  };

  const commitVideoTemporalTrailEchoConfig = (
    nextConfig: Partial<VideoTemporalTrailEchoConfig>,
    presetId: VideoTemporalTrailEchoPresetId | null,
  ) => {
    const normalized = normalizeVideoTemporalTrailEchoConfig(nextConfig);
    setVideoTemporalTrailEchoConfig(normalized);
    setActiveVideoTemporalTrailEchoPresetId(presetId);
    onVideoTemporalTrailEchoChange?.(
      normalized,
      summarizeVideoTemporalTrailEchoConfig(normalized),
    );
  };

  const handleSelectVideoTemporalTrailEchoPreset = (presetId: VideoTemporalTrailEchoPresetId) => {
    const preset = getVideoTemporalTrailEchoPresetById(presetId);
    if (!preset) return;
    commitVideoTemporalTrailEchoConfig(preset.config, preset.id);
  };

  const handleResetVideoTemporalTrailEcho = () => {
    commitVideoTemporalTrailEchoConfig(createBypassVideoTemporalTrailEchoConfig(), null);
  };

  const commitVideoHueLumaCurvesConfig = (
    nextConfig: Partial<VideoHueLumaCurvesConfig>,
    presetId: VideoHueLumaCurvesPresetId | null,
  ) => {
    const normalized = normalizeVideoHueLumaCurvesConfig(nextConfig);
    setVideoHueLumaCurvesConfig(normalized);
    setActiveVideoHueLumaCurvesPresetId(presetId);
    onVideoHueLumaCurvesChange?.(normalized, summarizeVideoHueLumaCurvesConfig(normalized));
  };

  const handleSelectVideoHueLumaCurvesPreset = (presetId: VideoHueLumaCurvesPresetId) => {
    const preset = getVideoHueLumaCurvesPresetById(presetId);
    if (!preset) return;
    commitVideoHueLumaCurvesConfig(preset.config, preset.id);
  };

  const handleResetVideoHueLumaCurves = () => {
    commitVideoHueLumaCurvesConfig(createBypassVideoHueLumaCurvesConfig(), null);
  };

  const commitVideoColorSpiderWarpConfig = (
    nextConfig: Partial<VideoColorSpiderWarpConfig>,
    presetId: VideoColorSpiderWarpPresetId | null,
  ) => {
    const normalized = normalizeVideoColorSpiderWarpConfig(nextConfig);
    setVideoColorSpiderWarpConfig(normalized);
    setActiveVideoColorSpiderWarpPresetId(presetId);
    onVideoColorSpiderWarpChange?.(normalized, summarizeVideoColorSpiderWarpConfig(normalized));
  };

  const handleSelectVideoColorSpiderWarpPreset = (presetId: VideoColorSpiderWarpPresetId) => {
    const preset = getVideoColorSpiderWarpPresetById(presetId);
    if (!preset) return;
    commitVideoColorSpiderWarpConfig(preset.config, preset.id);
  };

  const handleResetVideoColorSpiderWarp = () => {
    commitVideoColorSpiderWarpConfig(createBypassVideoColorSpiderWarpConfig(), null);
  };

  const commitVideoPrismDispersionFlareConfig = (
    nextConfig: Partial<VideoPrismDispersionFlareConfig>,
    presetId: VideoPrismDispersionFlarePresetId | null,
  ) => {
    const sanitized = sanitizeVideoPrismDispersionFlareConfig(nextConfig);
    setVideoPrismDispersionFlareConfig(sanitized);
    setActiveVideoPrismDispersionFlarePresetId(presetId);
    onVideoPrismDispersionFlareChange?.(
      sanitized,
      summarizeVideoPrismDispersionFlareConfig(sanitized),
    );
  };

  const handleSelectVideoPrismDispersionFlarePreset = (
    presetId: VideoPrismDispersionFlarePresetId,
  ) => {
    const preset = getVideoPrismDispersionFlarePresetById(presetId);
    if (!preset) return;
    commitVideoPrismDispersionFlareConfig(preset.config, preset.id);
  };

  const handleResetVideoPrismDispersionFlare = () => {
    commitVideoPrismDispersionFlareConfig(createBypassVideoPrismDispersionFlareConfig(), null);
  };

  const commitVideoOpticalVignetteSpotlightConfig = (
    nextConfig: Partial<VideoOpticalVignetteSpotlightConfig>,
    presetId: VideoOpticalVignetteSpotlightPresetId | null,
  ) => {
    const sanitized = sanitizeVideoOpticalVignetteSpotlightConfig(nextConfig);
    setVideoOpticalVignetteSpotlightConfig(sanitized);
    setActiveVideoOpticalVignetteSpotlightPresetId(presetId);
    onVideoOpticalVignetteSpotlightChange?.(
      sanitized,
      summarizeVideoOpticalVignetteSpotlightConfig(sanitized),
    );
  };

  const handleSelectVideoOpticalVignetteSpotlightPreset = (
    presetId: VideoOpticalVignetteSpotlightPresetId,
  ) => {
    const preset = getVideoOpticalVignetteSpotlightPresetById(presetId);
    if (!preset) return;
    commitVideoOpticalVignetteSpotlightConfig(preset.config, preset.id);
  };

  const handleResetVideoOpticalVignetteSpotlight = () => {
    commitVideoOpticalVignetteSpotlightConfig(
      createBypassVideoOpticalVignetteSpotlightConfig(),
      null,
    );
  };

  const commitVideoFilmGateWeaveFlickerConfig = (
    nextConfig: Partial<VideoFilmGateWeaveFlickerConfig>,
    presetId: VideoFilmGateWeaveFlickerPresetId | null,
  ) => {
    const sanitized = sanitizeVideoFilmGateWeaveFlickerConfig(nextConfig);
    setVideoFilmGateWeaveFlickerConfig(sanitized);
    setActiveVideoFilmGateWeaveFlickerPresetId(presetId);
    onVideoFilmGateWeaveFlickerChange?.(
      sanitized,
      summarizeVideoFilmGateWeaveFlickerConfig(sanitized),
    );
  };

  const handleSelectVideoFilmGateWeaveFlickerPreset = (
    presetId: VideoFilmGateWeaveFlickerPresetId,
  ) => {
    const preset = getVideoFilmGateWeaveFlickerPresetById(presetId);
    if (!preset) return;
    commitVideoFilmGateWeaveFlickerConfig(preset.config, preset.id);
  };

  const handleResetVideoFilmGateWeaveFlicker = () => {
    commitVideoFilmGateWeaveFlickerConfig(createBypassVideoFilmGateWeaveFlickerConfig(), null);
  };

  const commitVideoLensBreathingBokehConfig = (
    nextConfig: Partial<VideoLensBreathingBokehConfig>,
    presetId: VideoLensBreathingBokehPresetId | null,
  ) => {
    const sanitized = sanitizeVideoLensBreathingBokehConfig(nextConfig);
    setVideoLensBreathingBokehConfig(sanitized);
    setActiveVideoLensBreathingBokehPresetId(presetId);
    onVideoLensBreathingBokehChange?.(
      sanitized,
      summarizeVideoLensBreathingBokehConfig(sanitized),
    );
  };

  const handleSelectVideoLensBreathingBokehPreset = (
    presetId: VideoLensBreathingBokehPresetId,
  ) => {
    const preset = getVideoLensBreathingBokehPresetById(presetId);
    if (!preset) return;
    commitVideoLensBreathingBokehConfig(preset.config, preset.id);
  };

  const handleResetVideoLensBreathingBokeh = () => {
    commitVideoLensBreathingBokehConfig(createBypassVideoLensBreathingBokehConfig(), null);
  };

  const commitVideoInfraredEmulsionGlowConfig = (
    nextConfig: Partial<VideoInfraredEmulsionGlowConfig>,
    presetId: VideoInfraredEmulsionGlowPresetId | null,
  ) => {
    const sanitized = sanitizeVideoInfraredEmulsionGlowConfig(nextConfig);
    setVideoInfraredEmulsionGlowConfig(sanitized);
    setActiveVideoInfraredEmulsionGlowPresetId(presetId);
    onVideoInfraredEmulsionGlowChange?.(
      sanitized,
      summarizeVideoInfraredEmulsionGlowConfig(sanitized),
    );
  };

  const handleSelectVideoInfraredEmulsionGlowPreset = (
    presetId: VideoInfraredEmulsionGlowPresetId,
  ) => {
    const preset = getVideoInfraredEmulsionGlowPresetById(presetId);
    if (!preset) return;
    commitVideoInfraredEmulsionGlowConfig(preset.config, preset.id);
  };

  const handleResetVideoInfraredEmulsionGlow = () => {
    commitVideoInfraredEmulsionGlowConfig(createBypassVideoInfraredEmulsionGlowConfig(), null);
  };

  const commitVideoAnamorphicDesqueezeMatteConfig = (
    nextConfig: Partial<VideoAnamorphicDesqueezeMatteConfig>,
    presetId: VideoAnamorphicDesqueezeMattePresetId | null,
  ) => {
    const sanitized = sanitizeVideoAnamorphicDesqueezeMatteConfig(nextConfig);
    setVideoAnamorphicDesqueezeMatteConfig(sanitized);
    setActiveVideoAnamorphicDesqueezeMattePresetId(presetId);
    onVideoAnamorphicDesqueezeMatteChange?.(
      sanitized,
      summarizeVideoAnamorphicDesqueezeMatteConfig(sanitized),
    );
  };

  const handleSelectVideoAnamorphicDesqueezeMattePreset = (
    presetId: VideoAnamorphicDesqueezeMattePresetId,
  ) => {
    const preset = getVideoAnamorphicDesqueezeMattePresetById(presetId);
    if (!preset) return;
    commitVideoAnamorphicDesqueezeMatteConfig(preset.config, preset.id);
  };

  const handleResetVideoAnamorphicDesqueezeMatte = () => {
    commitVideoAnamorphicDesqueezeMatteConfig(
      createBypassVideoAnamorphicDesqueezeMatteConfig(),
      null,
    );
  };

  const commitVideoCrossProcessSlideConfig = (
    nextConfig: Partial<VideoCrossProcessSlideConfig>,
    presetId: VideoCrossProcessSlidePresetId | null,
  ) => {
    const sanitized = sanitizeVideoCrossProcessSlideConfig(nextConfig);
    setVideoCrossProcessSlideConfig(sanitized);
    setActiveVideoCrossProcessSlidePresetId(presetId);
    onVideoCrossProcessSlideChange?.(sanitized, summarizeVideoCrossProcessSlideConfig(sanitized));
  };

  const handleSelectVideoCrossProcessSlidePreset = (presetId: VideoCrossProcessSlidePresetId) => {
    const preset = getVideoCrossProcessSlidePresetById(presetId);
    if (!preset) return;
    commitVideoCrossProcessSlideConfig(preset.config, preset.id);
  };

  const handleResetVideoCrossProcessSlide = () => {
    commitVideoCrossProcessSlideConfig(createBypassVideoCrossProcessSlideConfig(), null);
  };

  const commitVideoOpticalDiffusionGlowConfig = (
    nextConfig: Partial<VideoOpticalDiffusionGlowConfig>,
    presetId: VideoOpticalDiffusionGlowPresetId | null,
  ) => {
    const sanitized = sanitizeVideoOpticalDiffusionGlowConfig(nextConfig);
    setVideoOpticalDiffusionGlowConfig(sanitized);
    setActiveVideoOpticalDiffusionGlowPresetId(presetId);
    onVideoOpticalDiffusionGlowChange?.(
      sanitized,
      summarizeVideoOpticalDiffusionGlowConfig(sanitized),
    );
  };

  const handleSelectVideoOpticalDiffusionGlowPreset = (
    presetId: VideoOpticalDiffusionGlowPresetId,
  ) => {
    const preset = getVideoOpticalDiffusionGlowPresetById(presetId);
    if (!preset) return;
    commitVideoOpticalDiffusionGlowConfig(preset.config, preset.id);
  };

  const handleResetVideoOpticalDiffusionGlow = () => {
    commitVideoOpticalDiffusionGlowConfig(createBypassVideoOpticalDiffusionGlowConfig(), null);
  };

  const commitVideoAnamorphicOpticsConfig = (
    nextConfig: Partial<VideoAnamorphicOpticsConfig>,
    presetId: VideoAnamorphicOpticsPresetId | null,
  ) => {
    const sanitized = sanitizeVideoAnamorphicOpticsConfig(nextConfig);
    setVideoAnamorphicOpticsConfig(sanitized);
    setActiveVideoAnamorphicOpticsPresetId(presetId);
    onVideoAnamorphicOpticsChange?.(sanitized, summarizeVideoAnamorphicOpticsConfig(sanitized));
  };

  const handleSelectVideoAnamorphicOpticsPreset = (presetId: VideoAnamorphicOpticsPresetId) => {
    const preset = getVideoAnamorphicOpticsPresetById(presetId);
    if (!preset) return;
    commitVideoAnamorphicOpticsConfig(preset.config, preset.id);
  };

  const handleResetVideoAnamorphicOptics = () => {
    commitVideoAnamorphicOpticsConfig(createBypassVideoAnamorphicOpticsConfig(), null);
  };

  const commitVideoDebandingDitherConfig = (
    nextConfig: Partial<VideoDebandingDitherConfig>,
    presetId: VideoDebandingDitherPresetId | null,
  ) => {
    const sanitized = sanitizeVideoDebandingDitherConfig(nextConfig);
    setVideoDebandingDitherConfig(sanitized);
    setActiveVideoDebandingDitherPresetId(presetId);
    onVideoDebandingDitherChange?.(sanitized, summarizeVideoDebandingDitherConfig(sanitized));
  };

  const handleSelectVideoDebandingDitherPreset = (presetId: VideoDebandingDitherPresetId) => {
    const preset = getVideoDebandingDitherPresetById(presetId);
    if (!preset) return;
    commitVideoDebandingDitherConfig(preset.config, preset.id);
  };

  const handleResetVideoDebandingDither = () => {
    commitVideoDebandingDitherConfig(createBypassVideoDebandingDitherConfig(), null);
  };

  const commitVideoTechnicolorDyeTransferConfig = (
    nextConfig: Partial<VideoTechnicolorDyeTransferConfig>,
    presetId: VideoTechnicolorDyeTransferPresetId | null,
  ) => {
    const sanitized = sanitizeVideoTechnicolorDyeTransferConfig(nextConfig);
    setVideoTechnicolorDyeTransferConfig(sanitized);
    setActiveVideoTechnicolorDyeTransferPresetId(presetId);
    onVideoTechnicolorDyeTransferChange?.(
      sanitized,
      summarizeVideoTechnicolorDyeTransferConfig(sanitized),
    );
  };

  const handleSelectVideoTechnicolorDyeTransferPreset = (
    presetId: VideoTechnicolorDyeTransferPresetId,
  ) => {
    const preset = getVideoTechnicolorDyeTransferPresetById(presetId);
    if (!preset) return;
    commitVideoTechnicolorDyeTransferConfig(preset.config, preset.id);
  };

  const handleResetVideoTechnicolorDyeTransfer = () => {
    commitVideoTechnicolorDyeTransferConfig(createBypassVideoTechnicolorDyeTransferConfig(), null);
  };

  const commitVideoSplitDiopterFocusConfig = (
    nextConfig: Partial<VideoSplitDiopterFocusConfig>,
    presetId: VideoSplitDiopterPresetId | null,
  ) => {
    const sanitized = sanitizeVideoSplitDiopterConfig(nextConfig);
    setVideoSplitDiopterFocusConfig(sanitized);
    setActiveVideoSplitDiopterPresetId(presetId);
    onVideoSplitDiopterFocusChange?.(sanitized, summarizeVideoSplitDiopterConfig(sanitized));
  };

  const handleSelectVideoSplitDiopterPreset = (presetId: VideoSplitDiopterPresetId) => {
    const preset = getVideoSplitDiopterPresetById(presetId);
    if (!preset) return;
    commitVideoSplitDiopterFocusConfig(preset.config, preset.id);
  };

  const handleResetVideoSplitDiopterFocus = () => {
    commitVideoSplitDiopterFocusConfig(createBypassVideoSplitDiopterConfig(), null);
  };

  const commitVideoDayForNightConfig = (
    nextConfig: Partial<VideoDayForNightConfig>,
    presetId: VideoDayForNightPresetId | null,
  ) => {
    const sanitized = sanitizeVideoDayForNightConfig(nextConfig);
    setVideoDayForNightConfig(sanitized);
    setActiveVideoDayForNightPresetId(presetId);
    onVideoDayForNightChange?.(sanitized, summarizeVideoDayForNightConfig(sanitized));
  };

  const handleSelectVideoDayForNightPreset = (presetId: VideoDayForNightPresetId) => {
    const preset = getVideoDayForNightPresetById(presetId);
    if (!preset) return;
    commitVideoDayForNightConfig(preset.config, preset.id);
  };

  const handleResetVideoDayForNight = () => {
    commitVideoDayForNightConfig(createBypassVideoDayForNightConfig(), null);
  };

  const commitVideoOpticalPrismConfig = (
    nextConfig: Partial<VideoOpticalPrismCausticsConfig>,
    presetId: VideoOpticalPrismCausticsPresetId | null,
  ) => {
    const sanitized = sanitizeVideoOpticalPrismCausticsConfig(nextConfig);
    setVideoOpticalPrismConfig(sanitized);
    setActiveVideoOpticalPrismPresetId(presetId);
    onVideoOpticalPrismCausticsChange?.(
      sanitized,
      summarizeVideoOpticalPrismCausticsConfig(sanitized),
    );
  };

  const handleSelectVideoOpticalPrismPreset = (presetId: VideoOpticalPrismCausticsPresetId) => {
    const preset = getVideoOpticalPrismCausticsPresetById(presetId);
    if (!preset) return;
    commitVideoOpticalPrismConfig(preset.config, preset.id);
  };

  const handleResetVideoOpticalPrism = () => {
    commitVideoOpticalPrismConfig(createBypassVideoOpticalPrismCausticsConfig(), null);
  };

  const commitWheelGrade = (
    nextGrade: ColorWheelGrade,
    presetId: ColorWheelPresetId | null,
  ) => {
    const sanitized = sanitizeColorGrade(nextGrade);
    setWheelGrade(sanitized);
    setActiveWheelPresetId(presetId);
    onGradeChange?.(sanitized, buildColorWheelsCssFilter(sanitized));
  };

  const handleSelectWheelPreset = (presetId: ColorWheelPresetId) => {
    const preset = getColorWheelPreset(presetId);
    commitWheelGrade(preset.grade, preset.id);
  };

  const handleResetWheelGrade = () => {
    commitWheelGrade(createNeutralColorGrade(), DEFAULT_COLOR_WHEEL_PRESET_ID);
  };

  const handleToggleQualifier = () => {
    commitWheelGrade(
      {
        ...wheelGrade,
        qualifier: {
          ...wheelGrade.qualifier,
          enabled: !wheelGrade.qualifier.enabled,
          mattePreview: !wheelGrade.qualifier.enabled ? wheelGrade.qualifier.mattePreview : false,
        },
      },
      null,
    );
  };

  const handleToggleMattePreview = () => {
    commitWheelGrade(
      {
        ...wheelGrade,
        qualifier: {
          ...wheelGrade.qualifier,
          enabled: true,
          mattePreview: !wheelGrade.qualifier.mattePreview,
        },
      },
      null,
    );
  };

  const handleSelectLook = (presetId: ColorLookPresetId) => {
    setActiveLookId(presetId);
    const nextPreset = getColorLookPreset(presetId);
    onLookChange?.(nextPreset, buildCssFilterFromLook(nextPreset, 1), splitEnabled);
  };

  const handleToggleSplit = () => {
    const nextSplit = !splitEnabled;
    setSplitEnabled(nextSplit);
    onLookChange?.(activeLook, activeCssFilter, nextSplit);
  };

  const frameData = useMemo(() => {
    if (rgba && width && height && width > 0 && height > 0 && rgba.length >= width * height * 4) {
      return { buffer: rgba, width, height, isLive: true };
    }
    return {
      buffer: DEFAULT_REFERENCE_FRAME,
      width: FALLBACK_WIDTH,
      height: FALLBACK_HEIGHT,
      isLive: false,
    };
  }, [rgba, width, height]);

  const histogram = useMemo(
    () => computeHistogram(frameData.buffer, 128),
    [frameData.buffer],
  );

  const estimatedNoise = useMemo(
    () => estimateNoiseLevel(frameData.buffer, frameData.width, frameData.height),
    [frameData.buffer, frameData.height, frameData.width],
  );

  const waveform = useMemo(
    () =>
      mode === 'waveform'
        ? computeLumaWaveform(frameData.buffer, frameData.width, frameData.height, 96, 48)
        : null,
    [frameData.buffer, frameData.height, frameData.width, mode],
  );

  const parade = useMemo(
    () =>
      mode === 'parade'
        ? computeRgbParade(frameData.buffer, frameData.width, frameData.height, 48, 48)
        : null,
    [frameData.buffer, frameData.height, frameData.width, mode],
  );

  const vectorscope = useMemo(
    () =>
      mode === 'vectorscope'
        ? computeVectorscope(frameData.buffer, frameData.width, frameData.height, 96)
        : null,
    [frameData.buffer, frameData.height, frameData.width, mode],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);

    // Subtle broadcast graticule lines
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i += 1) {
      const gy = Math.round((h * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    if (mode === 'histogram') {
      const bins = histogram.bins;
      const barW = w / bins;
      const drawChannel = (arr: Float32Array, color: string) => {
        ctx.fillStyle = color;
        for (let i = 0; i < bins; i += 1) {
          const barH = arr[i] * (h - 6);
          if (barH > 0.25) {
            ctx.fillRect(i * barW, h - barH, Math.max(1, barW), barH);
          }
        }
      };
      drawChannel(histogram.r, 'rgba(239,68,68,0.45)');
      drawChannel(histogram.g, 'rgba(34,197,94,0.45)');
      drawChannel(histogram.b, 'rgba(59,130,246,0.45)');
      drawChannel(histogram.luma, 'rgba(250,250,250,0.65)');
      return;
    }

    if (mode === 'waveform' && waveform) {
      const cellW = w / waveform.columns;
      const cellH = h / waveform.rows;
      for (let r = 0; r < waveform.rows; r += 1) {
        const py = h - (r + 1) * cellH;
        for (let c = 0; c < waveform.columns; c += 1) {
          const intensity = waveform.matrix[r * waveform.columns + c];
          if (intensity <= 0.01) continue;
          ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(1, 0.2 + intensity * 0.8)})`;
          ctx.fillRect(c * cellW, py, Math.max(1, cellW), Math.max(1, cellH));
        }
      }
      return;
    }

    if (mode === 'parade' && parade) {
      const thirdW = w / 3;
      const cellW = thirdW / parade.columns;
      const cellH = h / parade.rows;
      const drawParadeChannel = (
        mat: Float32Array,
        offsetX: number,
        rgb: string,
      ) => {
        for (let r = 0; r < parade.rows; r += 1) {
          const py = h - (r + 1) * cellH;
          for (let c = 0; c < parade.columns; c += 1) {
            const intensity = mat[r * parade.columns + c];
            if (intensity <= 0.01) continue;
            ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, 0.25 + intensity * 0.75)})`;
            ctx.fillRect(offsetX + c * cellW, py, Math.max(1, cellW), Math.max(1, cellH));
          }
        }
      };
      drawParadeChannel(parade.r, 0, '239, 68, 68');
      drawParadeChannel(parade.g, thirdW, '34, 197, 94');
      drawParadeChannel(parade.b, thirdW * 2, '59, 130, 246');
      return;
    }

    if (mode === 'vectorscope' && vectorscope) {
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.44;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Skin-tone I-line indicator
      const rad = (vectorscope.skinToneAngleDeg * Math.PI) / 180;
      ctx.strokeStyle = 'rgba(251,191,36,0.6)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * radius, cy - Math.sin(rad) * radius);
      ctx.stroke();

      const scale = (radius * 2) / vectorscope.size;
      const originX = cx - radius;
      const originY = cy - radius;
      for (let y = 0; y < vectorscope.size; y += 1) {
        for (let x = 0; x < vectorscope.size; x += 1) {
          const density = vectorscope.grid[y * vectorscope.size + x];
          if (density <= 0.01) continue;
          ctx.fillStyle = `rgba(52, 211, 153, ${Math.min(1, 0.25 + density * 0.75)})`;
          ctx.fillRect(originX + x * scale, originY + y * scale, Math.max(1.5, scale), Math.max(1.5, scale));
        }
      }
    }
  }, [histogram, mode, parade, vectorscope, waveform]);

  const hasClippingWarning =
    histogram.crushedBlacksPct >= 5 || histogram.clippedHighlightsPct >= 5;

  return (
    <VStack
      as="section"
      gap={1.5}
      data-testid="video-scopes-panel"
      aria-label="Broadcast Video Scopes"
      className={cn(
        'rounded border border-border bg-card p-2 text-xs',
        className,
      )}
    >
      <HStack align="center" justify="between" gap={2}>
        <HStack
          role="group"
          aria-label="Video scope mode"
          align="center"
          gap={1}
        >
          {SCOPE_MODES.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`scope-mode-${item.id}`}
                aria-pressed={active}
                title={item.title}
                onClick={() => setMode(item.id)}
                className={cn(
                  'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {item.label}
              </button>
            );
          })}
        </HStack>

        {onClose && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            aria-label="Close Video Scopes"
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Close
          </Button>
        )}
      </HStack>

      <canvas
        ref={canvasRef}
        width={288}
        height={112}
        data-testid="video-scopes-canvas"
        aria-label={`${mode} scope display`}
        className="w-full h-28 rounded border border-border bg-background"
      />

      <Card
        padding={0}
        data-testid="color-look-presets-panel"
        aria-label="Look Presets and Before/After Split"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <HStack
            role="group"
            aria-label="Color look presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {COLOR_LOOK_PRESETS.map((preset) => {
              const active = activeLook.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`color-look-preset-${preset.id}`}
                  aria-pressed={active}
                  title={preset.description}
                  onClick={() => handleSelectLook(preset.id)}
                  className={cn(
                    'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </HStack>

          <button
            type="button"
            data-testid="color-look-split-toggle"
            aria-pressed={splitEnabled}
            title="Toggle 50/50 split-screen Before/After comparison"
            onClick={handleToggleSplit}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              splitEnabled
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            Before / After Split
          </button>
        </HStack>
      </Card>

      <div
        data-testid="color-wheels-panel"
        aria-label="3-Way Color Wheels and HSL Qualifier"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="color-wheels-collapse-toggle"
            aria-expanded={wheelsExpanded}
            onClick={() => setWheelsExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {wheelsExpanded ? '▾' : '▸'} 3-Way Wheels &amp; HSL Qualifier
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="hsl-qualifier-toggle"
              aria-pressed={wheelGrade.qualifier.enabled}
              onClick={handleToggleQualifier}
              className={cn(
                'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                wheelGrade.qualifier.enabled
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
              )}
            >
              HSL Qualifier
            </button>
            <button
              type="button"
              data-testid="hsl-matte-preview-toggle"
              aria-pressed={wheelGrade.qualifier.enabled && wheelGrade.qualifier.mattePreview}
              onClick={handleToggleMattePreview}
              className={cn(
                'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                wheelGrade.qualifier.enabled && wheelGrade.qualifier.mattePreview
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
              )}
            >
              Matte
            </button>
            <button
              type="button"
              data-testid="color-wheels-reset"
              aria-label="Reset 3-Way Color Wheels"
              onClick={handleResetWheelGrade}
              className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              Reset
            </button>
          </div>
        </div>

        {wheelsExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="3-Way Color Wheel presets"
              className="flex flex-wrap items-center gap-1"
            >
              {COLOR_WHEEL_PRESETS.map((preset) => {
                const active = activeWheelPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`color-wheel-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectWheelPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Lift</span>
                  <span className="font-mono">{wheelGrade.lift.luma.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  aria-label="Lift luma balance"
                  data-testid="wheel-lift-luma"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={wheelGrade.lift.luma}
                  onChange={(e) =>
                    commitWheelGrade(
                      {
                        ...wheelGrade,
                        lift: { ...wheelGrade.lift, luma: Number(e.target.value) },
                      },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Gamma</span>
                  <span className="font-mono">{wheelGrade.gamma.luma.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  aria-label="Gamma luma balance"
                  data-testid="wheel-gamma-luma"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={wheelGrade.gamma.luma}
                  onChange={(e) =>
                    commitWheelGrade(
                      {
                        ...wheelGrade,
                        gamma: { ...wheelGrade.gamma, luma: Number(e.target.value) },
                      },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Gain</span>
                  <span className="font-mono">{wheelGrade.gain.luma.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  aria-label="Gain luma balance"
                  data-testid="wheel-gain-luma"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={wheelGrade.gain.luma}
                  onChange={(e) =>
                    commitWheelGrade(
                      {
                        ...wheelGrade,
                        gain: { ...wheelGrade.gain, luma: Number(e.target.value) },
                      },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Temp</span>
                  <span className="font-mono">{Math.round(wheelGrade.temperature)}</span>
                </span>
                <input
                  type="range"
                  aria-label="White balance temperature"
                  data-testid="wheel-temperature"
                  min={-100}
                  max={100}
                  step={1}
                  value={wheelGrade.temperature}
                  onChange={(e) =>
                    commitWheelGrade(
                      { ...wheelGrade, temperature: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Tint</span>
                  <span className="font-mono">{Math.round(wheelGrade.tint)}</span>
                </span>
                <input
                  type="range"
                  aria-label="White balance tint"
                  data-testid="wheel-tint"
                  min={-100}
                  max={100}
                  step={1}
                  value={wheelGrade.tint}
                  onChange={(e) =>
                    commitWheelGrade(
                      { ...wheelGrade, tint: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            {wheelGrade.qualifier.enabled && (
              <label className="flex flex-col gap-0.5 text-3xs text-muted-foreground">
                <span className="flex justify-between">
                  <span>Qualifier Hue Center</span>
                  <span className="font-mono">{Math.round(wheelGrade.qualifier.hueCenter)}°</span>
                </span>
                <input
                  type="range"
                  aria-label="HSL Qualifier hue center"
                  data-testid="hsl-qualifier-hue"
                  min={0}
                  max={359}
                  step={1}
                  value={wheelGrade.qualifier.hueCenter}
                  onChange={(e) =>
                    commitWheelGrade(
                      {
                        ...wheelGrade,
                        qualifier: {
                          ...wheelGrade.qualifier,
                          hueCenter: Number(e.target.value),
                        },
                      },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            )}

            <p
              aria-live="polite"
              data-testid="color-wheels-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {wheelSummary} · {wheelCssFilter}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="denoise-grain-panel"
        aria-label="Denoise, Clarity and Film Grain"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="denoise-grain-collapse-toggle"
            aria-expanded={denoiseExpanded}
            onClick={() => setDenoiseExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {denoiseExpanded ? '▾' : '▸'} Denoise, Clarity &amp; Film Grain
          </button>

          <button
            type="button"
            data-testid="denoise-grain-reset"
            aria-label="Reset Denoise, Clarity and Film Grain"
            onClick={handleResetDenoiseConfig}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {denoiseExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Denoise, Clarity and Film Grain presets"
              className="flex flex-wrap items-center gap-1"
            >
              {DENOISE_GRAIN_PRESETS.map((preset) => {
                const active = activeDenoisePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`denoise-grain-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectDenoisePreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Denoise</span>
                  <span className="font-mono">{Math.round(denoiseConfig.denoiseStrength * 100)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Bilateral denoise strength"
                  data-testid="denoise-strength-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={denoiseConfig.denoiseStrength}
                  onChange={(e) =>
                    commitDenoiseConfig(
                      { ...denoiseConfig, denoiseStrength: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Clarity</span>
                  <span className="font-mono">{Math.round(denoiseConfig.clarityAmount * 100)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Unsharp-mask clarity amount"
                  data-testid="clarity-amount-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={denoiseConfig.clarityAmount}
                  onChange={(e) =>
                    commitDenoiseConfig(
                      { ...denoiseConfig, clarityAmount: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Film Grain</span>
                  <span className="font-mono">{Math.round(denoiseConfig.grainAmount * 100)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Organic film grain amount"
                  data-testid="grain-amount-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={denoiseConfig.grainAmount}
                  onChange={(e) =>
                    commitDenoiseConfig(
                      { ...denoiseConfig, grainAmount: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="denoise-grain-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {denoiseSummary} · Est. Noise {estimatedNoise.toFixed(1)}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="lens-optics-panel"
        aria-label="Lens Optics, Chromatic Aberration and Vignette"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="lens-optics-collapse-toggle"
            aria-expanded={lensOpticsExpanded}
            onClick={() => setLensOpticsExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {lensOpticsExpanded ? '▾' : '▸'} Lens Optics, Chromatic Aberration &amp; Vignette
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="lens-optics-autoscale-toggle"
              aria-pressed={lensOpticsConfig.autoScale}
              title="Automatically zoom to remove black undistortion borders"
              onClick={() =>
                commitLensOpticsConfig(
                  { ...lensOpticsConfig, autoScale: !lensOpticsConfig.autoScale },
                  null,
                )
              }
              className={cn(
                'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                lensOpticsConfig.autoScale
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
              )}
            >
              Auto-Scale
            </button>
            <button
              type="button"
              data-testid="lens-optics-reset"
              aria-label="Reset Lens Optics, Chromatic Aberration and Vignette"
              onClick={handleResetLensOpticsConfig}
              className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              Reset
            </button>
          </div>
        </div>

        {lensOpticsExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Lens Optics presets"
              className="flex flex-wrap items-center gap-1"
            >
              {LENS_OPTICS_PRESETS.map((preset) => {
                const active = activeLensOpticsPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`lens-optics-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectLensOpticsPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Distortion (K1)</span>
                  <span className="font-mono">{lensOpticsConfig.distortionK1.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  aria-label="Radial lens distortion K1"
                  data-testid="lens-distortion-k1-slider"
                  min={-0.8}
                  max={0.8}
                  step={0.02}
                  value={lensOpticsConfig.distortionK1}
                  onChange={(e) =>
                    commitLensOpticsConfig(
                      { ...lensOpticsConfig, distortionK1: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Chromatic</span>
                  <span className="font-mono">
                    {(lensOpticsConfig.chromaticAberration * 100).toFixed(1)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Chromatic aberration shift"
                  data-testid="lens-chromatic-aberration-slider"
                  min={-0.03}
                  max={0.03}
                  step={0.001}
                  value={lensOpticsConfig.chromaticAberration}
                  onChange={(e) =>
                    commitLensOpticsConfig(
                      { ...lensOpticsConfig, chromaticAberration: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Vignette</span>
                  <span className="font-mono">
                    {Math.round(lensOpticsConfig.vignetteAmount * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Optical vignette amount"
                  data-testid="lens-vignette-amount-slider"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={lensOpticsConfig.vignetteAmount}
                  onChange={(e) =>
                    commitLensOpticsConfig(
                      { ...lensOpticsConfig, vignetteAmount: Number(e.target.value) },
                      null,
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="lens-optics-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {lensOpticsSummary}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="halation-bloom-panel"
        aria-label="Halation and Optical Bloom"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="halation-bloom-collapse-toggle"
            aria-expanded={halationExpanded}
            onClick={() => setHalationExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {halationExpanded ? '▾' : '▸'} Halation &amp; Optical Bloom
          </button>

          <button
            type="button"
            data-testid="halation-bloom-reset"
            aria-label="Reset Halation and Optical Bloom"
            onClick={handleResetHalationBloom}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {halationExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Halation and Optical Bloom presets"
              className="flex flex-wrap items-center gap-1"
            >
              {HALATION_BLOOM_PRESETS.map((preset) => {
                const active = activeHalationPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`halation-bloom-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectHalationPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Halation</span>
                  <span className="font-mono">{Math.round(halationConfig.halationStrength)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Halation strength"
                  data-testid="halation-strength-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={halationConfig.halationStrength}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      nextVal > 0 ||
                      halationConfig.bloomIntensity > 0 ||
                      halationConfig.diffusionStrength > 0;
                    commitHalationBloomConfig(
                      {
                        ...halationConfig,
                        enabled: hasAny,
                        halationStrength: nextVal,
                        halationSpreadPx:
                          nextVal > 0 && halationConfig.halationSpreadPx === 0
                            ? 8
                            : halationConfig.halationSpreadPx,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Bloom</span>
                  <span className="font-mono">{Math.round(halationConfig.bloomIntensity)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Bloom intensity"
                  data-testid="bloom-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={halationConfig.bloomIntensity}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      halationConfig.halationStrength > 0 ||
                      nextVal > 0 ||
                      halationConfig.diffusionStrength > 0;
                    commitHalationBloomConfig(
                      {
                        ...halationConfig,
                        enabled: hasAny,
                        bloomIntensity: nextVal,
                        bloomRadiusPx:
                          nextVal > 0 && halationConfig.bloomRadiusPx === 0
                            ? 14
                            : halationConfig.bloomRadiusPx,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Pro-Mist</span>
                  <span className="font-mono">{Math.round(halationConfig.diffusionStrength)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Pro-Mist diffusion strength"
                  data-testid="diffusion-strength-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={halationConfig.diffusionStrength}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      halationConfig.halationStrength > 0 ||
                      halationConfig.bloomIntensity > 0 ||
                      nextVal > 0;
                    commitHalationBloomConfig(
                      {
                        ...halationConfig,
                        enabled: hasAny,
                        diffusionStrength: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="halation-bloom-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {halationSummary.activePresetLabel} · Halation {halationSummary.halationLabel} · Bloom{' '}
              {halationSummary.bloomLabel} · Diffusion {halationSummary.diffusionLabel} ·{' '}
              {halationSummary.estimatedGpuCostLabel} · {halationCssFilter}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="film-gate-weave-panel"
        aria-label="Film Gate Weave and Anamorphic Matte"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="film-gate-weave-collapse-toggle"
            aria-expanded={filmGateExpanded}
            onClick={() => setFilmGateExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {filmGateExpanded ? '▾' : '▸'} Film Gate Weave &amp; Anamorphic Matte
          </button>

          <button
            type="button"
            data-testid="film-gate-weave-reset"
            aria-label="Reset Film Gate Weave and Anamorphic Matte"
            onClick={handleResetFilmGateWeave}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {filmGateExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Film Gate Weave and Anamorphic Matte presets"
              className="flex flex-wrap items-center gap-1"
            >
              {FILM_GATE_WEAVE_PRESETS.map((preset) => {
                const active = activeFilmGatePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`film-gate-weave-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectFilmGatePreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Gate Weave</span>
                  <span className="font-mono">{filmGateConfig.weaveAmplitudePx.toFixed(1)}px</span>
                </span>
                <input
                  type="range"
                  aria-label="Gate weave amplitude"
                  data-testid="film-gate-weave-amplitude-slider"
                  min={0}
                  max={12}
                  step={0.2}
                  value={filmGateConfig.weaveAmplitudePx}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      nextVal > 0 ||
                      filmGateConfig.weaveRotationDeg > 0 ||
                      filmGateConfig.flickerIntensity > 0 ||
                      filmGateConfig.aspectMatteRatio !== 'none' ||
                      filmGateConfig.gateCornerRadiusPx > 0;
                    commitFilmGateWeaveConfig(
                      {
                        ...filmGateConfig,
                        enabled: hasAny,
                        weaveAmplitudePx: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Cinema Flicker</span>
                  <span className="font-mono">{Math.round(filmGateConfig.flickerIntensity)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Cinema flicker intensity"
                  data-testid="film-gate-flicker-intensity-slider"
                  min={0}
                  max={25}
                  step={1}
                  value={filmGateConfig.flickerIntensity}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      filmGateConfig.weaveAmplitudePx > 0 ||
                      filmGateConfig.weaveRotationDeg > 0 ||
                      nextVal > 0 ||
                      filmGateConfig.aspectMatteRatio !== 'none' ||
                      filmGateConfig.gateCornerRadiusPx > 0;
                    commitFilmGateWeaveConfig(
                      {
                        ...filmGateConfig,
                        enabled: hasAny,
                        flickerIntensity: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Gate Corners</span>
                  <span className="font-mono">{Math.round(filmGateConfig.gateCornerRadiusPx)}px</span>
                </span>
                <input
                  type="range"
                  aria-label="Gate corner radius"
                  data-testid="film-gate-corner-radius-slider"
                  min={0}
                  max={48}
                  step={1}
                  value={filmGateConfig.gateCornerRadiusPx}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      filmGateConfig.weaveAmplitudePx > 0 ||
                      filmGateConfig.weaveRotationDeg > 0 ||
                      filmGateConfig.flickerIntensity > 0 ||
                      filmGateConfig.aspectMatteRatio !== 'none' ||
                      nextVal > 0;
                    commitFilmGateWeaveConfig(
                      {
                        ...filmGateConfig,
                        enabled: hasAny,
                        gateCornerRadiusPx: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="film-gate-weave-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {filmGateSummary.summaryLine}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="color-curves-panel"
        aria-label="Color Curves (Luma / RGB)"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="color-curves-collapse-toggle"
            aria-expanded={colorCurvesExpanded}
            onClick={() => setColorCurvesExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {colorCurvesExpanded ? '▾' : '▸'} Color Curves (Luma / RGB)
          </button>

          <button
            type="button"
            data-testid="color-curves-reset"
            aria-label="Reset Color Curves"
            onClick={handleResetColorCurves}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {colorCurvesExpanded && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div
                role="group"
                aria-label="Color Curves presets"
                className="flex flex-wrap items-center gap-1"
              >
                {COLOR_CURVES_PRESETS.map((preset) => {
                  const active = activeColorCurvesPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`color-curves-preset-${preset.id}`}
                      aria-pressed={active}
                      title={preset.description}
                      onClick={() => handleSelectColorCurvesPreset(preset.id)}
                      className={cn(
                        'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                      )}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="Color Curve channel"
                className="flex items-center gap-1"
              >
                {CURVE_CHANNELS.map((item) => {
                  const active = colorCurvesConfig.activeChannel === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`color-curves-channel-${item.id}`}
                      aria-pressed={active}
                      title={item.title}
                      onClick={() => handleSelectColorCurvesChannel(item.id)}
                      className={cn(
                        'h-6 px-1.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <svg
              viewBox="0 0 160 72"
              data-testid="color-curves-svg"
              aria-label={`${colorCurvesConfig.activeChannel} monotone tone curve preview`}
              className="w-full h-18 rounded border border-border bg-zinc-950"
            >
              <line x1="40" y1="0" x2="40" y2="72" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <line x1="80" y1="0" x2="80" y2="72" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <line x1="120" y1="0" x2="120" y2="72" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <line x1="0" y1="18" x2="160" y2="18" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <line x1="0" y1="36" x2="160" y2="36" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <line x1="0" y1="54" x2="160" y2="54" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <line
                x1="0"
                y1="72"
                x2="160"
                y2="0"
                stroke="rgba(255,255,255,0.16)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <path
                data-testid="color-curves-svg-path"
                d={activeCurveSvgPath}
                fill="none"
                stroke={CURVE_CHANNEL_STROKES.get(colorCurvesConfig.activeChannel) ?? '#f4f4f5'}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Midtone Lift</span>
                  <span className="font-mono">
                    {activeMidtoneLift >= 0
                      ? `+${activeMidtoneLift.toFixed(2)}`
                      : activeMidtoneLift.toFixed(2)}
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Midtone Lift"
                  data-testid="color-curves-midtone-slider"
                  min={-0.35}
                  max={0.35}
                  step={0.01}
                  value={activeMidtoneLift}
                  onChange={(e) => {
                    const nextLift = Number(e.target.value);
                    commitColorCurvesConfig(
                      applyMidtoneLiftToChannel(
                        colorCurvesConfig,
                        colorCurvesConfig.activeChannel,
                        nextLift,
                      ),
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Hue-vs-Sat Boost</span>
                  <span className="font-mono">
                    {colorCurvesConfig.hueSatBoost >= 0
                      ? `+${Math.round(colorCurvesConfig.hueSatBoost * 100)}%`
                      : `${Math.round(colorCurvesConfig.hueSatBoost * 100)}%`}
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Hue-vs-Sat Boost"
                  data-testid="color-curves-huesat-slider"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={colorCurvesConfig.hueSatBoost}
                  onChange={(e) => {
                    const nextBoost = Number(e.target.value);
                    commitColorCurvesConfig(
                      {
                        ...colorCurvesConfig,
                        enabled: true,
                        hueSatBoost: nextBoost,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="color-curves-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {colorCurvesSummary.summaryLabel}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="film-print-emulation-panel"
        aria-label="Film Print 2383 and Split-Tone"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="film-print-emulation-collapse-toggle"
            aria-expanded={filmPrintExpanded}
            onClick={() => setFilmPrintExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {filmPrintExpanded ? '▾' : '▸'} Film Print 2383 &amp; Split-Tone
          </button>

          <button
            type="button"
            data-testid="film-print-emulation-reset"
            aria-label="Reset Film Print Emulation"
            onClick={handleResetFilmPrint}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {filmPrintExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Film Print 2383 presets"
              className="flex flex-wrap items-center gap-1"
            >
              {FILM_PRINT_PRESETS.map((preset) => {
                const active = activeFilmPrintPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`film-print-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectFilmPrintPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Contrast S</span>
                  <span className="font-mono">{Math.round(filmPrintConfig.contrastS)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Film Print Contrast S-Curve"
                  data-testid="film-print-contrast-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={filmPrintConfig.contrastS}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      nextVal > 0 ||
                      filmPrintConfig.highlightRollOff > 0 ||
                      filmPrintConfig.shadowTintAmount > 0 ||
                      filmPrintConfig.highlightTintAmount > 0 ||
                      filmPrintConfig.subtractiveDensity > 0;
                    commitFilmPrintConfig(
                      {
                        ...filmPrintConfig,
                        enabled: hasAny,
                        contrastS: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Highlight Roll-Off</span>
                  <span className="font-mono">{Math.round(filmPrintConfig.highlightRollOff)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Highlight Roll-Off"
                  data-testid="film-print-rolloff-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={filmPrintConfig.highlightRollOff}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      filmPrintConfig.contrastS > 0 ||
                      nextVal > 0 ||
                      filmPrintConfig.shadowTintAmount > 0 ||
                      filmPrintConfig.highlightTintAmount > 0 ||
                      filmPrintConfig.subtractiveDensity > 0;
                    commitFilmPrintConfig(
                      {
                        ...filmPrintConfig,
                        enabled: hasAny,
                        highlightRollOff: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Density</span>
                  <span className="font-mono">{Math.round(filmPrintConfig.subtractiveDensity)}%</span>
                </span>
                <input
                  type="range"
                  aria-label="Subtractive Density"
                  data-testid="film-print-density-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={filmPrintConfig.subtractiveDensity}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      filmPrintConfig.contrastS > 0 ||
                      filmPrintConfig.highlightRollOff > 0 ||
                      filmPrintConfig.shadowTintAmount > 0 ||
                      filmPrintConfig.highlightTintAmount > 0 ||
                      nextVal > 0;
                    commitFilmPrintConfig(
                      {
                        ...filmPrintConfig,
                        enabled: hasAny,
                        subtractiveDensity: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="film-print-emulation-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {filmPrintSummary}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="vintage-film-crt-panel"
        aria-label="Film Scratches, Dust and CRT Stylizer"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="vintage-film-crt-collapse-toggle"
            aria-expanded={vintageStylizerExpanded}
            onClick={() => setVintageStylizerExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {vintageStylizerExpanded ? '▾' : '▸'} Film Scratches, Dust &amp; CRT Stylizer
          </button>

          <button
            type="button"
            data-testid="vintage-film-crt-reset"
            aria-label="Bypass Film Scratches, Dust and CRT Stylizer"
            onClick={handleResetVintageStylizer}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {vintageStylizerExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Film Scratches, Dust and CRT Stylizer presets"
              className="flex flex-wrap items-center gap-1"
            >
              {VINTAGE_STYLIZER_PRESETS.map((preset) => {
                const active = activeVintageStylizerPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`vintage-film-crt-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVintageStylizerPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Scratches</span>
                  <span className="font-mono">
                    {Math.round(vintageStylizerConfig.scratchDensity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Scratches (%)"
                  data-testid="vintage-scratches-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(vintageStylizerConfig.scratchDensity * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const hasAny =
                      nextVal > 0 ||
                      vintageStylizerConfig.dustAmount > 0 ||
                      vintageStylizerConfig.scanlineIntensity > 0 ||
                      vintageStylizerConfig.phosphorMaskStrength > 0 ||
                      vintageStylizerConfig.crtCurvatureVignette > 0;
                    commitVintageStylizerConfig(
                      {
                        ...vintageStylizerConfig,
                        enabled: hasAny,
                        scratchDensity: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Dust</span>
                  <span className="font-mono">
                    {Math.round(vintageStylizerConfig.dustAmount * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Dust (%)"
                  data-testid="vintage-dust-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(vintageStylizerConfig.dustAmount * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const hasAny =
                      vintageStylizerConfig.scratchDensity > 0 ||
                      nextVal > 0 ||
                      vintageStylizerConfig.scanlineIntensity > 0 ||
                      vintageStylizerConfig.phosphorMaskStrength > 0 ||
                      vintageStylizerConfig.crtCurvatureVignette > 0;
                    commitVintageStylizerConfig(
                      {
                        ...vintageStylizerConfig,
                        enabled: hasAny,
                        dustAmount: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>CRT Scanlines</span>
                  <span className="font-mono">
                    {Math.round(vintageStylizerConfig.scanlineIntensity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="CRT Scanlines (%)"
                  data-testid="vintage-scanlines-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(vintageStylizerConfig.scanlineIntensity * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const hasAny =
                      vintageStylizerConfig.scratchDensity > 0 ||
                      vintageStylizerConfig.dustAmount > 0 ||
                      nextVal > 0 ||
                      vintageStylizerConfig.phosphorMaskStrength > 0 ||
                      vintageStylizerConfig.crtCurvatureVignette > 0;
                    commitVintageStylizerConfig(
                      {
                        ...vintageStylizerConfig,
                        enabled: hasAny,
                        scanlineIntensity: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Phosphor Grille</span>
                  <span className="font-mono">
                    {Math.round(vintageStylizerConfig.phosphorMaskStrength * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Phosphor Grille (%)"
                  data-testid="vintage-phosphor-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(vintageStylizerConfig.phosphorMaskStrength * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const hasAny =
                      vintageStylizerConfig.scratchDensity > 0 ||
                      vintageStylizerConfig.dustAmount > 0 ||
                      vintageStylizerConfig.scanlineIntensity > 0 ||
                      nextVal > 0 ||
                      vintageStylizerConfig.crtCurvatureVignette > 0;
                    commitVintageStylizerConfig(
                      {
                        ...vintageStylizerConfig,
                        enabled: hasAny,
                        phosphorMaskStrength: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="vintage-film-crt-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {vintageStylizerSummary}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="glitch-vhs-fx-panel"
        aria-label="Glitch, RGB Split and VHS Tracking FX"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="glitch-vhs-fx-collapse-toggle"
            aria-expanded={glitchVhsExpanded}
            onClick={() => setGlitchVhsExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {glitchVhsExpanded ? '▾' : '▸'} Glitch, RGB Split &amp; VHS Tracking FX
          </button>

          <button
            type="button"
            data-testid="glitch-vhs-fx-reset"
            aria-label="Bypass Glitch, RGB Split and VHS Tracking FX"
            onClick={handleResetGlitchVhs}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {glitchVhsExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Glitch, RGB Split and VHS Tracking FX presets"
              className="flex flex-wrap items-center gap-1"
            >
              {GLITCH_VHS_PRESETS.map((preset) => {
                const active = activeGlitchVhsPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`glitch-vhs-fx-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectGlitchVhsPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>RGB Split (px)</span>
                  <span className="font-mono">{Math.round(glitchVhsConfig.rgbSplitPx)}px</span>
                </span>
                <input
                  type="range"
                  aria-label="RGB Split (px)"
                  data-testid="glitch-rgb-split-slider"
                  min={0}
                  max={32}
                  step={1}
                  value={Math.round(glitchVhsConfig.rgbSplitPx)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const hasAny =
                      nextVal > 0 ||
                      (glitchVhsConfig.blockSliceAmount > 0 &&
                        glitchVhsConfig.sliceDisplacementPx > 0) ||
                      glitchVhsConfig.vhsTrackingError > 0 ||
                      glitchVhsConfig.vhsNoiseAmount > 0 ||
                      glitchVhsConfig.jitterPx > 0;
                    commitGlitchVhsConfig(
                      {
                        ...glitchVhsConfig,
                        enabled: hasAny,
                        presetId: hasAny ? 'custom' : 'bypass',
                        rgbSplitPx: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Block Slice (%)</span>
                  <span className="font-mono">
                    {Math.round(glitchVhsConfig.blockSliceAmount * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Block Slice (%)"
                  data-testid="glitch-block-slice-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(glitchVhsConfig.blockSliceAmount * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const nextDisp =
                      nextVal > 0 && glitchVhsConfig.sliceDisplacementPx === 0
                        ? 16
                        : glitchVhsConfig.sliceDisplacementPx;
                    const hasAny =
                      glitchVhsConfig.rgbSplitPx > 0 ||
                      (nextVal > 0 && nextDisp > 0) ||
                      glitchVhsConfig.vhsTrackingError > 0 ||
                      glitchVhsConfig.vhsNoiseAmount > 0 ||
                      glitchVhsConfig.jitterPx > 0;
                    commitGlitchVhsConfig(
                      {
                        ...glitchVhsConfig,
                        enabled: hasAny,
                        presetId: hasAny ? 'custom' : 'bypass',
                        blockSliceAmount: nextVal,
                        sliceDisplacementPx: nextDisp,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>VHS Tracking (%)</span>
                  <span className="font-mono">
                    {Math.round(glitchVhsConfig.vhsTrackingError * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="VHS Tracking (%)"
                  data-testid="glitch-vhs-tracking-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(glitchVhsConfig.vhsTrackingError * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const hasAny =
                      glitchVhsConfig.rgbSplitPx > 0 ||
                      (glitchVhsConfig.blockSliceAmount > 0 &&
                        glitchVhsConfig.sliceDisplacementPx > 0) ||
                      nextVal > 0 ||
                      glitchVhsConfig.vhsNoiseAmount > 0 ||
                      glitchVhsConfig.jitterPx > 0;
                    commitGlitchVhsConfig(
                      {
                        ...glitchVhsConfig,
                        enabled: hasAny,
                        presetId: hasAny ? 'custom' : 'bypass',
                        vhsTrackingError: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Tape Noise (%)</span>
                  <span className="font-mono">
                    {Math.round(glitchVhsConfig.vhsNoiseAmount * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Tape Noise (%)"
                  data-testid="glitch-vhs-noise-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(glitchVhsConfig.vhsNoiseAmount * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    const hasAny =
                      glitchVhsConfig.rgbSplitPx > 0 ||
                      (glitchVhsConfig.blockSliceAmount > 0 &&
                        glitchVhsConfig.sliceDisplacementPx > 0) ||
                      glitchVhsConfig.vhsTrackingError > 0 ||
                      nextVal > 0 ||
                      glitchVhsConfig.jitterPx > 0;
                    commitGlitchVhsConfig(
                      {
                        ...glitchVhsConfig,
                        enabled: hasAny,
                        presetId: hasAny ? 'custom' : 'bypass',
                        vhsNoiseAmount: nextVal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="glitch-vhs-fx-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {glitchVhsSummary}
            </p>
          </div>
        )}
      </div>

      <div
        data-testid="motion-blur-dof-panel"
        aria-label="Motion Blur and Tilt-Shift Depth of Field"
        className="flex flex-col gap-1.5 rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="motion-blur-dof-collapse-toggle"
            aria-expanded={motionBlurDofExpanded}
            onClick={() => setMotionBlurDofExpanded((prev) => !prev)}
            className="h-6 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {motionBlurDofExpanded ? '▾' : '▸'} Motion Blur &amp; Tilt-Shift DoF
          </button>

          <button
            type="button"
            data-testid="motion-blur-dof-reset"
            aria-label="Bypass Motion Blur and Tilt-Shift DoF"
            onClick={handleResetMotionBlurDof}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {motionBlurDofExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Motion Blur and Tilt-Shift DoF presets"
              className="flex flex-wrap items-center gap-1"
            >
              {MOTION_BLUR_DOF_PRESETS.map((preset) => {
                const active = activeMotionBlurDofPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`motion-blur-dof-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectMotionBlurDofPreset(preset.id)}
                    className={cn(
                      'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Strength (%)</span>
                  <span className="font-mono">
                    {Math.round(motionBlurDofConfig.strength * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Strength (%)"
                  data-testid="motion-blur-dof-strength-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(motionBlurDofConfig.strength * 100)}
                  onChange={(e) => {
                    const nextStrength = Number(e.target.value) / 100;
                    commitMotionBlurDofConfig(
                      {
                        ...motionBlurDofConfig,
                        enabled: nextStrength > 0,
                        strength: nextStrength,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Angle (°)</span>
                  <span className="font-mono">{Math.round(motionBlurDofConfig.angleDeg)}°</span>
                </span>
                <input
                  type="range"
                  aria-label="Angle (°)"
                  data-testid="motion-blur-dof-angle-slider"
                  min={-180}
                  max={180}
                  step={5}
                  value={Math.round(motionBlurDofConfig.angleDeg)}
                  onChange={(e) => {
                    const nextAngle = Number(e.target.value);
                    commitMotionBlurDofConfig(
                      {
                        ...motionBlurDofConfig,
                        angleDeg: nextAngle,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Focal Band (%)</span>
                  <span className="font-mono">
                    {Math.round(motionBlurDofConfig.focusBandWidth * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Focal Band (%)"
                  data-testid="motion-blur-dof-band-slider"
                  min={5}
                  max={80}
                  step={1}
                  value={Math.round(motionBlurDofConfig.focusBandWidth * 100)}
                  onChange={(e) => {
                    const nextBand = Number(e.target.value) / 100;
                    commitMotionBlurDofConfig(
                      {
                        ...motionBlurDofConfig,
                        focusBandWidth: nextBand,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Samples</span>
                  <span className="font-mono">{motionBlurDofConfig.samples}</span>
                </span>
                <input
                  type="range"
                  aria-label="Samples"
                  data-testid="motion-blur-dof-samples-slider"
                  min={3}
                  max={15}
                  step={2}
                  value={motionBlurDofConfig.samples}
                  onChange={(e) => {
                    const nextSamples = Number(e.target.value);
                    commitMotionBlurDofConfig(
                      {
                        ...motionBlurDofConfig,
                        samples: nextSamples,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <p
              aria-live="polite"
              data-testid="motion-blur-dof-status"
              className="text-3xs font-mono text-muted-foreground"
            >
              {motionBlurDofSummary}
            </p>
          </div>
        )}
      </div>

      <VStack
        gap={1.5}
        data-testid="retro-glitch-vhs-panel"
        aria-label="Retro Glitch and VHS/CRT Signal"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="retro-glitch-vhs-collapse-toggle"
            aria-expanded={retroGlitchVhsExpanded}
            onClick={() => setRetroGlitchVhsExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {retroGlitchVhsExpanded ? '▾' : '▸'} Retro Glitch &amp; VHS/CRT Signal
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="retro-glitch-vhs-reset"
            aria-label="Bypass Retro Glitch and VHS/CRT Signal"
            onClick={handleResetRetroGlitchVhs}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {retroGlitchVhsExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Retro Glitch and VHS/CRT Signal presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {RETRO_GLITCH_VHS_PRESETS.map((preset) => {
                const active = activeRetroGlitchVhsPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`retro-glitch-vhs-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectRetroGlitchVhsPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(retroGlitchVhsConfig.intensity * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Intensity (%)"
                  data-testid="retro-glitch-vhs-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(retroGlitchVhsConfig.intensity * 100)}
                  onChange={(e) => {
                    const nextIntensity = Number(e.target.value) / 100;
                    commitRetroGlitchVhsConfig(
                      {
                        ...retroGlitchVhsConfig,
                        enabled: nextIntensity > 0,
                        intensity: nextIntensity,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    RGB Shift (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(retroGlitchVhsConfig.rgbShiftPx)}px
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="RGB Shift (px)"
                  data-testid="retro-glitch-vhs-rgb-shift-slider"
                  min={0}
                  max={24}
                  step={1}
                  value={Math.round(retroGlitchVhsConfig.rgbShiftPx)}
                  onChange={(e) => {
                    const nextShift = Number(e.target.value);
                    commitRetroGlitchVhsConfig(
                      {
                        ...retroGlitchVhsConfig,
                        enabled: retroGlitchVhsConfig.intensity > 0 || nextShift > 0,
                        intensity:
                          retroGlitchVhsConfig.intensity > 0
                            ? retroGlitchVhsConfig.intensity
                            : nextShift > 0
                              ? 0.5
                              : 0,
                        rgbShiftPx: nextShift,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Scanlines (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(retroGlitchVhsConfig.scanlines * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Scanlines (%)"
                  data-testid="retro-glitch-vhs-scanlines-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(retroGlitchVhsConfig.scanlines * 100)}
                  onChange={(e) => {
                    const nextScanlines = Number(e.target.value) / 100;
                    commitRetroGlitchVhsConfig(
                      {
                        ...retroGlitchVhsConfig,
                        enabled: retroGlitchVhsConfig.intensity > 0 || nextScanlines > 0,
                        intensity:
                          retroGlitchVhsConfig.intensity > 0
                            ? retroGlitchVhsConfig.intensity
                            : nextScanlines > 0
                              ? 0.5
                              : 0,
                        scanlines: nextScanlines,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Jitter (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(retroGlitchVhsConfig.jitter * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Jitter (%)"
                  data-testid="retro-glitch-vhs-jitter-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(retroGlitchVhsConfig.jitter * 100)}
                  onChange={(e) => {
                    const nextJitter = Number(e.target.value) / 100;
                    commitRetroGlitchVhsConfig(
                      {
                        ...retroGlitchVhsConfig,
                        enabled: retroGlitchVhsConfig.intensity > 0 || nextJitter > 0,
                        intensity:
                          retroGlitchVhsConfig.intensity > 0
                            ? retroGlitchVhsConfig.intensity
                            : nextJitter > 0
                              ? 0.5
                              : 0,
                        jitter: nextJitter,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="retro-glitch-vhs-status"
              className="text-3xs font-mono"
            >
              {retroGlitchVhsSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="broadcast-legalizer-panel"
        aria-label="Broadcast Legalizer and Safe Area Guides"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="broadcast-legalizer-collapse-toggle"
            aria-expanded={broadcastLegalizerExpanded}
            onClick={() => setBroadcastLegalizerExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {broadcastLegalizerExpanded ? '▾' : '▸'} Broadcast Legalizer &amp; Safe Area Guides
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="broadcast-legalizer-reset"
            aria-label="Bypass Broadcast Legalizer and Safe Area Guides"
            onClick={handleResetBroadcastLegalizer}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {broadcastLegalizerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Broadcast Legalizer presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {BROADCAST_LEGALIZER_PRESETS.map((preset) => {
                const active = activeBroadcastLegalizerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`broadcast-legalizer-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectBroadcastLegalizerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Knee Softness (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(broadcastLegalizerConfig.kneeSoftness * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Knee Softness (%)"
                  data-testid="broadcast-legalizer-knee-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(broadcastLegalizerConfig.kneeSoftness * 100)}
                  onChange={(e) => {
                    const nextKnee = Number(e.target.value) / 100;
                    commitBroadcastLegalizerConfig(
                      {
                        ...broadcastLegalizerConfig,
                        enabled: true,
                        kneeSoftness: nextKnee,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Chroma Limit (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(broadcastLegalizerConfig.chromaLimit * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chroma Limit (%)"
                  data-testid="broadcast-legalizer-chroma-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(broadcastLegalizerConfig.chromaLimit * 100)}
                  onChange={(e) => {
                    const nextChroma = Number(e.target.value) / 100;
                    commitBroadcastLegalizerConfig(
                      {
                        ...broadcastLegalizerConfig,
                        enabled: true,
                        chromaLimit: nextChroma,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Action Safe (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(broadcastLegalizerConfig.actionSafePct)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Action Safe (%)"
                  data-testid="broadcast-legalizer-action-safe-slider"
                  min={75}
                  max={100}
                  step={1}
                  value={Math.round(broadcastLegalizerConfig.actionSafePct)}
                  onChange={(e) => {
                    const nextActionSafe = Number(e.target.value);
                    commitBroadcastLegalizerConfig(
                      {
                        ...broadcastLegalizerConfig,
                        enabled: true,
                        actionSafePct: nextActionSafe,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Title Safe (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(broadcastLegalizerConfig.titleSafePct)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Title Safe (%)"
                  data-testid="broadcast-legalizer-title-safe-slider"
                  min={60}
                  max={98}
                  step={1}
                  value={Math.round(broadcastLegalizerConfig.titleSafePct)}
                  onChange={(e) => {
                    const nextTitleSafe = Number(e.target.value);
                    commitBroadcastLegalizerConfig(
                      {
                        ...broadcastLegalizerConfig,
                        enabled: true,
                        titleSafePct: nextTitleSafe,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="broadcast-legalizer-status"
              className="text-3xs font-mono"
            >
              {broadcastLegalizerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="film-halation-bloom-panel"
        aria-label="Film Halation and Optical Bloom"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="film-halation-bloom-collapse-toggle"
            aria-expanded={filmHalationBloomExpanded}
            onClick={() => setFilmHalationBloomExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {filmHalationBloomExpanded ? '▾' : '▸'} Film Halation &amp; Optical Bloom
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="film-halation-bloom-reset"
            aria-label="Bypass Film Halation and Optical Bloom"
            onClick={handleResetFilmHalationBloom}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {filmHalationBloomExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Film Halation and Optical Bloom presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {FILM_HALATION_BLOOM_PRESETS.map((preset) => {
                const active = activeFilmHalationBloomPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`film-halation-bloom-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectFilmHalationBloomPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(filmHalationBloomConfig.intensity * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Intensity (%)"
                  data-testid="film-halation-bloom-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(filmHalationBloomConfig.intensity * 100)}
                  onChange={(e) => {
                    const nextIntensity = Number(e.target.value) / 100;
                    commitFilmHalationBloomConfig(
                      {
                        ...filmHalationBloomConfig,
                        enabled: nextIntensity > 0,
                        intensity: nextIntensity,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Threshold (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(filmHalationBloomConfig.threshold * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Threshold (%)"
                  data-testid="film-halation-bloom-threshold-slider"
                  min={30}
                  max={100}
                  step={1}
                  value={Math.round(filmHalationBloomConfig.threshold * 100)}
                  onChange={(e) => {
                    const nextThreshold = Number(e.target.value) / 100;
                    commitFilmHalationBloomConfig(
                      {
                        ...filmHalationBloomConfig,
                        enabled: true,
                        intensity:
                          filmHalationBloomConfig.intensity > 0
                            ? filmHalationBloomConfig.intensity
                            : 0.45,
                        threshold: nextThreshold,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {filmHalationBloomConfig.radiusPx}px
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Radius (px)"
                  data-testid="film-halation-bloom-radius-slider"
                  min={1}
                  max={16}
                  step={1}
                  value={filmHalationBloomConfig.radiusPx}
                  onChange={(e) => {
                    const nextRadius = Number(e.target.value);
                    commitFilmHalationBloomConfig(
                      {
                        ...filmHalationBloomConfig,
                        enabled: true,
                        intensity:
                          filmHalationBloomConfig.intensity > 0
                            ? filmHalationBloomConfig.intensity
                            : 0.45,
                        radiusPx: nextRadius,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Halation Red (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(filmHalationBloomConfig.halationRedShift * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Halation Red (%)"
                  data-testid="film-halation-bloom-red-shift-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(filmHalationBloomConfig.halationRedShift * 100)}
                  onChange={(e) => {
                    const nextRedShift = Number(e.target.value) / 100;
                    commitFilmHalationBloomConfig(
                      {
                        ...filmHalationBloomConfig,
                        enabled: true,
                        intensity:
                          filmHalationBloomConfig.intensity > 0
                            ? filmHalationBloomConfig.intensity
                            : 0.45,
                        halationRedShift: nextRedShift,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="film-halation-bloom-status"
              className="text-3xs font-mono"
            >
              {filmHalationBloomSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="film-grain-texture-panel"
        aria-label="Film Grain and 35mm Texture"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="film-grain-texture-collapse-toggle"
            aria-expanded={filmGrainTextureExpanded}
            onClick={() => setFilmGrainTextureExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {filmGrainTextureExpanded ? '▾' : '▸'} Film Grain &amp; 35mm Texture
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="film-grain-texture-reset"
            aria-label="Bypass Film Grain and 35mm Texture"
            onClick={handleResetFilmGrainTexture}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {filmGrainTextureExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Film Grain and 35mm Texture presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {FILM_GRAIN_TEXTURE_PRESETS.map((preset) => {
                const active = activeFilmGrainTexturePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`film-grain-texture-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectFilmGrainTexturePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(filmGrainTextureConfig.intensityPct)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Intensity (%)"
                  data-testid="film-grain-texture-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(filmGrainTextureConfig.intensityPct)}
                  onChange={(e) => {
                    const nextIntensity = Number(e.target.value);
                    const hasAny =
                      nextIntensity > 0 ||
                      filmGrainTextureConfig.dustAmountPct > 0 ||
                      filmGrainTextureConfig.gateWeavePx > 0;
                    commitFilmGrainTextureConfig(
                      {
                        ...filmGrainTextureConfig,
                        enabled: hasAny,
                        intensityPct: nextIntensity,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Grain Size (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {filmGrainTextureConfig.grainSizePx.toFixed(1)}px
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Grain Size (px)"
                  data-testid="film-grain-texture-size-slider"
                  min={0.5}
                  max={4}
                  step={0.1}
                  value={filmGrainTextureConfig.grainSizePx}
                  onChange={(e) => {
                    const nextSize = Number(e.target.value);
                    commitFilmGrainTextureConfig(
                      {
                        ...filmGrainTextureConfig,
                        enabled: true,
                        intensityPct:
                          filmGrainTextureConfig.intensityPct > 0
                            ? filmGrainTextureConfig.intensityPct
                            : 40,
                        grainSizePx: nextSize,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Dust (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(filmGrainTextureConfig.dustAmountPct)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Dust (%)"
                  data-testid="film-grain-texture-dust-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(filmGrainTextureConfig.dustAmountPct)}
                  onChange={(e) => {
                    const nextDust = Number(e.target.value);
                    const hasAny =
                      filmGrainTextureConfig.intensityPct > 0 ||
                      nextDust > 0 ||
                      filmGrainTextureConfig.gateWeavePx > 0;
                    commitFilmGrainTextureConfig(
                      {
                        ...filmGrainTextureConfig,
                        enabled: hasAny,
                        dustAmountPct: nextDust,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Gate Weave (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {filmGrainTextureConfig.gateWeavePx.toFixed(1)}px
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Gate Weave (px)"
                  data-testid="film-grain-texture-weave-slider"
                  min={0}
                  max={4}
                  step={0.1}
                  value={filmGrainTextureConfig.gateWeavePx}
                  onChange={(e) => {
                    const nextWeave = Number(e.target.value);
                    const hasAny =
                      filmGrainTextureConfig.intensityPct > 0 ||
                      filmGrainTextureConfig.dustAmountPct > 0 ||
                      nextWeave > 0;
                    commitFilmGrainTextureConfig(
                      {
                        ...filmGrainTextureConfig,
                        enabled: hasAny,
                        gateWeavePx: nextWeave,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="film-grain-texture-status"
              className="text-3xs font-mono"
            >
              {filmGrainTextureSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="lens-distortion-vignette-panel"
        aria-label="Lens Distortion and Vignette"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="lens-distortion-vignette-collapse-toggle"
            aria-expanded={lensDistortionVignetteExpanded}
            onClick={() => setLensDistortionVignetteExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {lensDistortionVignetteExpanded ? '▾' : '▸'} Lens Distortion &amp; Vignette
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="lens-distortion-vignette-reset"
            aria-label="Bypass Lens Distortion and Vignette"
            onClick={handleResetLensDistortionVignette}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {lensDistortionVignetteExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Lens Distortion and Vignette presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {LENS_DISTORTION_VIGNETTE_PRESETS.map((preset) => {
                const active = activeLensDistortionVignettePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`lens-distortion-vignette-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectLensDistortionVignettePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Distortion (K1)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {lensDistortionVignetteConfig.distortionK1 > 0
                      ? `+${lensDistortionVignetteConfig.distortionK1.toFixed(2)}`
                      : lensDistortionVignetteConfig.distortionK1.toFixed(2)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Distortion (K1)"
                  data-testid="lens-distortion-vignette-k1-slider"
                  min={-0.6}
                  max={0.6}
                  step={0.02}
                  value={lensDistortionVignetteConfig.distortionK1}
                  onChange={(e) => {
                    const nextK1 = Number(e.target.value);
                    const hasAny =
                      nextK1 !== 0 ||
                      lensDistortionVignetteConfig.chromaticFringe > 0 ||
                      lensDistortionVignetteConfig.vignetteStrength > 0 ||
                      lensDistortionVignetteConfig.edgeScale !== 1;
                    commitLensDistortionVignetteConfig(
                      {
                        ...lensDistortionVignetteConfig,
                        enabled: hasAny,
                        mode:
                          nextK1 < 0
                            ? 'pincushion-dewarp'
                            : nextK1 > 0.25
                              ? 'barrel-fisheye'
                              : lensDistortionVignetteConfig.mode,
                        distortionK1: nextK1,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Chromatic Fringe (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(lensDistortionVignetteConfig.chromaticFringe * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chromatic Fringe (%)"
                  data-testid="lens-distortion-vignette-fringe-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(lensDistortionVignetteConfig.chromaticFringe * 100)}
                  onChange={(e) => {
                    const nextFringe = Number(e.target.value) / 100;
                    const hasAny =
                      lensDistortionVignetteConfig.distortionK1 !== 0 ||
                      nextFringe > 0 ||
                      lensDistortionVignetteConfig.vignetteStrength > 0 ||
                      lensDistortionVignetteConfig.edgeScale !== 1;
                    commitLensDistortionVignetteConfig(
                      {
                        ...lensDistortionVignetteConfig,
                        enabled: hasAny,
                        chromaticFringe: nextFringe,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Vignette (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(lensDistortionVignetteConfig.vignetteStrength * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Vignette (%)"
                  data-testid="lens-distortion-vignette-vignette-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(lensDistortionVignetteConfig.vignetteStrength * 100)}
                  onChange={(e) => {
                    const nextVignette = Number(e.target.value) / 100;
                    const hasAny =
                      lensDistortionVignetteConfig.distortionK1 !== 0 ||
                      lensDistortionVignetteConfig.chromaticFringe > 0 ||
                      nextVignette > 0 ||
                      lensDistortionVignetteConfig.edgeScale !== 1;
                    commitLensDistortionVignetteConfig(
                      {
                        ...lensDistortionVignetteConfig,
                        enabled: hasAny,
                        vignetteStrength: nextVignette,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Edge Scale (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(lensDistortionVignetteConfig.edgeScale * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Edge Scale (%)"
                  data-testid="lens-distortion-vignette-scale-slider"
                  min={80}
                  max={130}
                  step={1}
                  value={Math.round(lensDistortionVignetteConfig.edgeScale * 100)}
                  onChange={(e) => {
                    const nextScale = Number(e.target.value) / 100;
                    const hasAny =
                      lensDistortionVignetteConfig.distortionK1 !== 0 ||
                      lensDistortionVignetteConfig.chromaticFringe > 0 ||
                      lensDistortionVignetteConfig.vignetteStrength > 0 ||
                      nextScale !== 1;
                    commitLensDistortionVignetteConfig(
                      {
                        ...lensDistortionVignetteConfig,
                        enabled: hasAny,
                        edgeScale: nextScale,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="lens-distortion-vignette-status"
              className="text-3xs font-mono"
            >
              {lensDistortionVignetteSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="color-temp-split-tone-panel"
        aria-label="Color Temp, Split-Tone and Film Print"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="color-temp-split-tone-collapse-toggle"
            aria-expanded={colorTempSplitToneExpanded}
            onClick={() => setColorTempSplitToneExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {colorTempSplitToneExpanded ? '▾' : '▸'} Color Temp, Split-Tone &amp; Film Print
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="color-temp-split-tone-reset"
            aria-label="Bypass Color Temp, Split-Tone and Film Print"
            onClick={handleResetColorTempSplitTone}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {colorTempSplitToneExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Color Temp, Split-Tone and Film Print presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {COLOR_TEMP_SPLIT_TONE_PRESETS.map((preset) => {
                const active = activeColorTempSplitTonePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`color-temp-split-tone-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectColorTempSplitTonePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Temp (K)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {colorTempSplitToneConfig.temperature > 0
                      ? `+${colorTempSplitToneConfig.temperature}`
                      : colorTempSplitToneConfig.temperature}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Temp (K)"
                  data-testid="color-temp-split-tone-temp-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={colorTempSplitToneConfig.temperature}
                  onChange={(e) => {
                    const nextTemp = Number(e.target.value);
                    const nextMix =
                      colorTempSplitToneConfig.mix > 0 ? colorTempSplitToneConfig.mix : 100;
                    const hasAny =
                      nextTemp !== 0 ||
                      colorTempSplitToneConfig.tint !== 0 ||
                      colorTempSplitToneConfig.shadowSat > 0 ||
                      colorTempSplitToneConfig.highlightSat > 0 ||
                      colorTempSplitToneConfig.printProfile !== 'neutral-rec709';
                    commitColorTempSplitToneConfig(
                      {
                        ...colorTempSplitToneConfig,
                        enabled: hasAny,
                        temperature: nextTemp,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Tint (G/M)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {colorTempSplitToneConfig.tint > 0
                      ? `+${colorTempSplitToneConfig.tint}`
                      : colorTempSplitToneConfig.tint}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Tint (G/M)"
                  data-testid="color-temp-split-tone-tint-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={colorTempSplitToneConfig.tint}
                  onChange={(e) => {
                    const nextTint = Number(e.target.value);
                    const nextMix =
                      colorTempSplitToneConfig.mix > 0 ? colorTempSplitToneConfig.mix : 100;
                    const hasAny =
                      colorTempSplitToneConfig.temperature !== 0 ||
                      nextTint !== 0 ||
                      colorTempSplitToneConfig.shadowSat > 0 ||
                      colorTempSplitToneConfig.highlightSat > 0 ||
                      colorTempSplitToneConfig.printProfile !== 'neutral-rec709';
                    commitColorTempSplitToneConfig(
                      {
                        ...colorTempSplitToneConfig,
                        enabled: hasAny,
                        tint: nextTint,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Split Balance (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {colorTempSplitToneConfig.balance > 0
                      ? `+${colorTempSplitToneConfig.balance}%`
                      : `${colorTempSplitToneConfig.balance}%`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Split Balance (%)"
                  data-testid="color-temp-split-tone-balance-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={colorTempSplitToneConfig.balance}
                  onChange={(e) => {
                    const nextBalance = Number(e.target.value);
                    const nextMix =
                      colorTempSplitToneConfig.mix > 0 ? colorTempSplitToneConfig.mix : 100;
                    const hasAny =
                      colorTempSplitToneConfig.temperature !== 0 ||
                      colorTempSplitToneConfig.tint !== 0 ||
                      colorTempSplitToneConfig.shadowSat > 0 ||
                      colorTempSplitToneConfig.highlightSat > 0 ||
                      colorTempSplitToneConfig.printProfile !== 'neutral-rec709';
                    commitColorTempSplitToneConfig(
                      {
                        ...colorTempSplitToneConfig,
                        enabled: hasAny,
                        balance: nextBalance,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Print Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {colorTempSplitToneConfig.mix}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Print Mix (%)"
                  data-testid="color-temp-split-tone-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={colorTempSplitToneConfig.mix}
                  onChange={(e) => {
                    const nextMix = Number(e.target.value);
                    const hasAny =
                      nextMix > 0 &&
                      (colorTempSplitToneConfig.temperature !== 0 ||
                        colorTempSplitToneConfig.tint !== 0 ||
                        colorTempSplitToneConfig.shadowSat > 0 ||
                        colorTempSplitToneConfig.highlightSat > 0 ||
                        colorTempSplitToneConfig.printProfile !== 'neutral-rec709');
                    commitColorTempSplitToneConfig(
                      {
                        ...colorTempSplitToneConfig,
                        enabled: hasAny,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="color-temp-split-tone-status"
              className="text-3xs font-mono"
            >
              {colorTempSplitToneSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="video-sharpen-clarity-panel"
        aria-label="Sharpen, Unsharp Mask and Clarity"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-sharpen-clarity-collapse-toggle"
            aria-expanded={videoSharpenClarityExpanded}
            onClick={() => setVideoSharpenClarityExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoSharpenClarityExpanded ? '▾' : '▸'} Sharpen, Unsharp Mask &amp; Clarity
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="video-sharpen-clarity-reset"
            aria-label="Bypass Sharpen, Unsharp Mask and Clarity"
            onClick={handleResetVideoSharpenClarity}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoSharpenClarityExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Sharpen, Unsharp Mask and Clarity presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SHARPEN_CLARITY_PRESETS.map((preset) => {
                const active = activeVideoSharpenClarityPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-sharpen-clarity-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoSharpenClarityPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Amount (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSharpenClarityConfig.amount}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Amount (%)"
                  data-testid="video-sharpen-clarity-amount-slider"
                  min={0}
                  max={200}
                  step={1}
                  value={videoSharpenClarityConfig.amount}
                  onChange={(e) => {
                    const nextAmount = Number(e.target.value);
                    const nextMix =
                      videoSharpenClarityConfig.mix > 0 ? videoSharpenClarityConfig.mix : 100;
                    const hasAny =
                      nextAmount > 0 || videoSharpenClarityConfig.clarity !== 0;
                    commitVideoSharpenClarityConfig(
                      {
                        ...videoSharpenClarityConfig,
                        enabled: hasAny,
                        amount: nextAmount,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSharpenClarityConfig.radiusPx}px
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Radius (px)"
                  data-testid="video-sharpen-clarity-radius-slider"
                  min={1}
                  max={8}
                  step={1}
                  value={videoSharpenClarityConfig.radiusPx}
                  onChange={(e) => {
                    const nextRadius = Number(e.target.value);
                    const hasAny =
                      videoSharpenClarityConfig.amount > 0 ||
                      videoSharpenClarityConfig.clarity !== 0;
                    commitVideoSharpenClarityConfig(
                      {
                        ...videoSharpenClarityConfig,
                        enabled: hasAny,
                        radiusPx: nextRadius,
                        mix: hasAny
                          ? videoSharpenClarityConfig.mix > 0
                            ? videoSharpenClarityConfig.mix
                            : 100
                          : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Threshold
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSharpenClarityConfig.threshold}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Threshold"
                  data-testid="video-sharpen-clarity-threshold-slider"
                  min={0}
                  max={50}
                  step={1}
                  value={videoSharpenClarityConfig.threshold}
                  onChange={(e) => {
                    const nextThreshold = Number(e.target.value);
                    const hasAny =
                      videoSharpenClarityConfig.amount > 0 ||
                      videoSharpenClarityConfig.clarity !== 0;
                    commitVideoSharpenClarityConfig(
                      {
                        ...videoSharpenClarityConfig,
                        enabled: hasAny,
                        threshold: nextThreshold,
                        mix: hasAny
                          ? videoSharpenClarityConfig.mix > 0
                            ? videoSharpenClarityConfig.mix
                            : 100
                          : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Clarity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSharpenClarityConfig.clarity > 0
                      ? `+${videoSharpenClarityConfig.clarity}%`
                      : `${videoSharpenClarityConfig.clarity}%`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Clarity (%)"
                  data-testid="video-sharpen-clarity-clarity-slider"
                  min={-50}
                  max={100}
                  step={1}
                  value={videoSharpenClarityConfig.clarity}
                  onChange={(e) => {
                    const nextClarity = Number(e.target.value);
                    const nextMix =
                      videoSharpenClarityConfig.mix > 0 ? videoSharpenClarityConfig.mix : 100;
                    const hasAny =
                      videoSharpenClarityConfig.amount > 0 || nextClarity !== 0;
                    commitVideoSharpenClarityConfig(
                      {
                        ...videoSharpenClarityConfig,
                        enabled: hasAny,
                        clarity: nextClarity,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-sharpen-clarity-status"
              className="text-3xs font-mono"
            >
              {videoSharpenClaritySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <VStack
        gap={1.5}
        data-testid="video-deinterlace-deflicker-panel"
        aria-label="De-Interlace, Deflicker and Rolling-Shutter Stabilizer"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-deinterlace-deflicker-collapse-toggle"
            aria-expanded={videoDeinterlaceDeflickerExpanded}
            onClick={() => setVideoDeinterlaceDeflickerExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoDeinterlaceDeflickerExpanded ? '▾' : '▸'} De-Interlace, Deflicker &amp; Deskew
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="video-deinterlace-deflicker-reset"
            aria-label="Bypass De-Interlace, Deflicker and Rolling-Shutter Stabilizer"
            onClick={handleResetVideoDeinterlaceDeflicker}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoDeinterlaceDeflickerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="De-Interlace, Deflicker and Rolling-Shutter Stabilizer presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_DEINTERLACE_DEFLICKER_PRESETS.map((preset) => {
                const active = activeVideoDeinterlaceDeflickerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-deinterlace-deflicker-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoDeinterlaceDeflickerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    De-Interlace (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDeinterlaceDeflickerConfig.deinterlaceStrength}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="De-Interlace (%)"
                  data-testid="video-deinterlace-deflicker-deinterlace-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoDeinterlaceDeflickerConfig.deinterlaceStrength}
                  onChange={(e) => {
                    const nextDeinterlace = Number(e.target.value);
                    const nextMix =
                      videoDeinterlaceDeflickerConfig.mix > 0
                        ? videoDeinterlaceDeflickerConfig.mix
                        : 100;
                    const hasAny =
                      nextDeinterlace > 0 ||
                      videoDeinterlaceDeflickerConfig.deflickerStrength > 0 ||
                      videoDeinterlaceDeflickerConfig.rollingShutterSkew !== 0;
                    commitVideoDeinterlaceDeflickerConfig(
                      {
                        ...videoDeinterlaceDeflickerConfig,
                        enabled: hasAny,
                        deinterlaceStrength: nextDeinterlace,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Deflicker (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDeinterlaceDeflickerConfig.deflickerStrength}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Deflicker (%)"
                  data-testid="video-deinterlace-deflicker-deflicker-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoDeinterlaceDeflickerConfig.deflickerStrength}
                  onChange={(e) => {
                    const nextDeflicker = Number(e.target.value);
                    const nextMix =
                      videoDeinterlaceDeflickerConfig.mix > 0
                        ? videoDeinterlaceDeflickerConfig.mix
                        : 100;
                    const hasAny =
                      videoDeinterlaceDeflickerConfig.deinterlaceStrength > 0 ||
                      nextDeflicker > 0 ||
                      videoDeinterlaceDeflickerConfig.rollingShutterSkew !== 0;
                    commitVideoDeinterlaceDeflickerConfig(
                      {
                        ...videoDeinterlaceDeflickerConfig,
                        enabled: hasAny,
                        deflickerStrength: nextDeflicker,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Skew (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDeinterlaceDeflickerConfig.rollingShutterSkew > 0
                      ? `+${videoDeinterlaceDeflickerConfig.rollingShutterSkew}px`
                      : `${videoDeinterlaceDeflickerConfig.rollingShutterSkew}px`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Skew (px)"
                  data-testid="video-deinterlace-deflicker-skew-slider"
                  min={-40}
                  max={40}
                  step={1}
                  value={videoDeinterlaceDeflickerConfig.rollingShutterSkew}
                  onChange={(e) => {
                    const nextSkew = Number(e.target.value);
                    const nextMix =
                      videoDeinterlaceDeflickerConfig.mix > 0
                        ? videoDeinterlaceDeflickerConfig.mix
                        : 100;
                    const hasAny =
                      videoDeinterlaceDeflickerConfig.deinterlaceStrength > 0 ||
                      videoDeinterlaceDeflickerConfig.deflickerStrength > 0 ||
                      nextSkew !== 0;
                    commitVideoDeinterlaceDeflickerConfig(
                      {
                        ...videoDeinterlaceDeflickerConfig,
                        enabled: hasAny,
                        rollingShutterSkew: nextSkew,
                        mix: hasAny ? nextMix : 0,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDeinterlaceDeflickerConfig.mix}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="video-deinterlace-deflicker-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoDeinterlaceDeflickerConfig.mix}
                  onChange={(e) => {
                    const nextMix = Number(e.target.value);
                    const hasAny =
                      videoDeinterlaceDeflickerConfig.deinterlaceStrength > 0 ||
                      videoDeinterlaceDeflickerConfig.deflickerStrength > 0 ||
                      videoDeinterlaceDeflickerConfig.rollingShutterSkew !== 0;
                    commitVideoDeinterlaceDeflickerConfig(
                      {
                        ...videoDeinterlaceDeflickerConfig,
                        enabled: hasAny && nextMix > 0,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-deinterlace-deflicker-status"
              className="text-3xs font-mono"
            >
              {videoDeinterlaceDeflickerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack
        as="section"
        aria-label="Anamorphic Streak, Prism Flare and Optical Light Leak"
        data-testid="video-anamorphic-flare-panel"
        gap={1.5}
      >
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-anamorphic-flare-toggle"
            aria-expanded={videoAnamorphicFlareExpanded}
            onClick={() => setVideoAnamorphicFlareExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoAnamorphicFlareExpanded ? '▾' : '▸'} Anamorphic Flare &amp; Light Leaks
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-anamorphic-flare-reset"
            aria-label="Bypass Anamorphic Flare and Optical Light Leaks"
            onClick={handleResetVideoAnamorphicFlare}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoAnamorphicFlareExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Anamorphic Flare and Light Leak presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_ANAMORPHIC_FLARE_PRESETS.map((preset) => {
                const active = activeVideoAnamorphicFlarePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-anamorphic-flare-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoAnamorphicFlarePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoAnamorphicFlareConfig.intensity}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Flare Intensity (%)"
                  data-testid="video-anamorphic-flare-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoAnamorphicFlareConfig.intensity}
                  onChange={(e) => {
                    const nextIntensity = Number(e.target.value);
                    commitVideoAnamorphicFlareConfig(
                      {
                        ...videoAnamorphicFlareConfig,
                        enabled: nextIntensity > 0,
                        intensity: nextIntensity,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Threshold
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoAnamorphicFlareConfig.threshold.toFixed(2)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Flare Threshold"
                  data-testid="video-anamorphic-flare-threshold-slider"
                  min={0.4}
                  max={0.98}
                  step={0.02}
                  value={videoAnamorphicFlareConfig.threshold}
                  onChange={(e) => {
                    const nextThreshold = Number(e.target.value);
                    const nextIntensity =
                      videoAnamorphicFlareConfig.intensity > 0
                        ? videoAnamorphicFlareConfig.intensity
                        : 60;
                    commitVideoAnamorphicFlareConfig(
                      {
                        ...videoAnamorphicFlareConfig,
                        enabled: true,
                        intensity: nextIntensity,
                        threshold: nextThreshold,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Streak Length (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoAnamorphicFlareConfig.streakLength}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Streak Length (%)"
                  data-testid="video-anamorphic-flare-length-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoAnamorphicFlareConfig.streakLength}
                  onChange={(e) => {
                    const nextLength = Number(e.target.value);
                    const nextIntensity =
                      videoAnamorphicFlareConfig.intensity > 0
                        ? videoAnamorphicFlareConfig.intensity
                        : 60;
                    commitVideoAnamorphicFlareConfig(
                      {
                        ...videoAnamorphicFlareConfig,
                        enabled: true,
                        intensity: nextIntensity,
                        streakLength: nextLength,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Tint Hue (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoAnamorphicFlareConfig.tintHueDeg}°
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Tint Hue (°)"
                  data-testid="video-anamorphic-flare-hue-slider"
                  min={0}
                  max={360}
                  step={1}
                  value={videoAnamorphicFlareConfig.tintHueDeg}
                  onChange={(e) => {
                    const nextHue = Number(e.target.value);
                    const nextIntensity =
                      videoAnamorphicFlareConfig.intensity > 0
                        ? videoAnamorphicFlareConfig.intensity
                        : 60;
                    commitVideoAnamorphicFlareConfig(
                      {
                        ...videoAnamorphicFlareConfig,
                        enabled: true,
                        intensity: nextIntensity,
                        tintHueDeg: nextHue,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-anamorphic-flare-status"
              className="text-3xs font-mono"
            >
              {videoAnamorphicFlareSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-dehaze-clarity-panel">
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-dehaze-clarity-toggle"
            aria-expanded={videoDehazeClarityExpanded}
            onClick={() => setVideoDehazeClarityExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoDehazeClarityExpanded ? '▾' : '▸'} Dehaze &amp; Atmospheric Clarity
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-dehaze-clarity-reset"
            aria-label="Bypass Video Dehaze and Atmospheric Clarity"
            onClick={handleResetVideoDehazeClarity}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoDehazeClarityExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Video Dehaze and Atmospheric Clarity presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_DEHAZE_CLARITY_PRESETS.map((preset) => {
                const active = activeVideoDehazeClarityPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-dehaze-clarity-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoDehazeClarityPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Dehaze (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDehazeClarityConfig.dehazeStrength > 0
                      ? `+${videoDehazeClarityConfig.dehazeStrength}%`
                      : `${videoDehazeClarityConfig.dehazeStrength}%`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Dehaze (%)"
                  data-testid="video-dehaze-clarity-dehaze-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={videoDehazeClarityConfig.dehazeStrength}
                  onChange={(e) => {
                    const nextStrength = Number(e.target.value);
                    const nextMix =
                      videoDehazeClarityConfig.mix > 0 ? videoDehazeClarityConfig.mix : 100;
                    commitVideoDehazeClarityConfig(
                      {
                        ...videoDehazeClarityConfig,
                        enabled: nextStrength !== 0 || videoDehazeClarityConfig.contrastRecovery > 0,
                        dehazeStrength: nextStrength,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Sky Protect (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDehazeClarityConfig.skyProtection}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sky Protect (%)"
                  data-testid="video-dehaze-clarity-sky-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoDehazeClarityConfig.skyProtection}
                  onChange={(e) => {
                    const nextSky = Number(e.target.value);
                    const nextMix =
                      videoDehazeClarityConfig.mix > 0 ? videoDehazeClarityConfig.mix : 100;
                    commitVideoDehazeClarityConfig(
                      {
                        ...videoDehazeClarityConfig,
                        enabled: true,
                        skyProtection: nextSky,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Clarity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDehazeClarityConfig.contrastRecovery}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Clarity (%)"
                  data-testid="video-dehaze-clarity-clarity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoDehazeClarityConfig.contrastRecovery}
                  onChange={(e) => {
                    const nextClarity = Number(e.target.value);
                    const nextMix =
                      videoDehazeClarityConfig.mix > 0 ? videoDehazeClarityConfig.mix : 100;
                    commitVideoDehazeClarityConfig(
                      {
                        ...videoDehazeClarityConfig,
                        enabled: true,
                        contrastRecovery: nextClarity,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoDehazeClarityConfig.mix}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="video-dehaze-clarity-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoDehazeClarityConfig.mix}
                  onChange={(e) => {
                    const nextMix = Number(e.target.value);
                    commitVideoDehazeClarityConfig(
                      {
                        ...videoDehazeClarityConfig,
                        enabled: nextMix > 0,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-dehaze-clarity-status"
              className="text-3xs font-mono"
            >
              {videoDehazeClaritySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-skin-tone-retouch-panel">
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-skin-tone-retouch-toggle"
            aria-expanded={videoSkinToneRetouchExpanded}
            onClick={() => setVideoSkinToneRetouchExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoSkinToneRetouchExpanded ? '▾' : '▸'} Skin Tone Qualifier &amp; Portrait Retouch
          </Button>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant={videoSkinToneRetouchConfig.showMask ? 'default' : 'outline'}
              size="sm"
              data-testid="video-skin-tone-retouch-mask-toggle"
              aria-pressed={videoSkinToneRetouchConfig.showMask}
              onClick={() => {
                const nextShowMask = !videoSkinToneRetouchConfig.showMask;
                commitVideoSkinToneRetouchConfig(
                  {
                    ...videoSkinToneRetouchConfig,
                    enabled: nextShowMask ? true : videoSkinToneRetouchConfig.enabled,
                    showMask: nextShowMask,
                  },
                  activeVideoSkinToneRetouchPresetId,
                );
              }}
              className="h-6 px-2 text-3xs"
            >
              Mask
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-skin-tone-retouch-reset"
              aria-label="Bypass Video Skin Tone Qualifier and Portrait Retouch"
              onClick={handleResetVideoSkinToneRetouch}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {videoSkinToneRetouchExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Video Skin Tone Qualifier and Portrait Retouch presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SKIN_TONE_RETOUCH_PRESETS.map((preset) => {
                const active = activeVideoSkinToneRetouchPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-skin-tone-retouch-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoSkinToneRetouchPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Smoothing (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSkinToneRetouchConfig.smoothing}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Smoothing (%)"
                  data-testid="video-skin-tone-retouch-smoothing-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoSkinToneRetouchConfig.smoothing}
                  onChange={(e) => {
                    const nextSmooth = Number(e.target.value);
                    const nextMix =
                      videoSkinToneRetouchConfig.mix > 0 ? videoSkinToneRetouchConfig.mix : 100;
                    commitVideoSkinToneRetouchConfig(
                      {
                        ...videoSkinToneRetouchConfig,
                        enabled:
                          nextSmooth > 0 ||
                          videoSkinToneRetouchConfig.rednessBalance > 0 ||
                          videoSkinToneRetouchConfig.shineControl > 0 ||
                          videoSkinToneRetouchConfig.warmth !== 0 ||
                          videoSkinToneRetouchConfig.showMask,
                        smoothing: nextSmooth,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Redness (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSkinToneRetouchConfig.rednessBalance}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Redness (%)"
                  data-testid="video-skin-tone-retouch-redness-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoSkinToneRetouchConfig.rednessBalance}
                  onChange={(e) => {
                    const nextRedness = Number(e.target.value);
                    const nextMix =
                      videoSkinToneRetouchConfig.mix > 0 ? videoSkinToneRetouchConfig.mix : 100;
                    commitVideoSkinToneRetouchConfig(
                      {
                        ...videoSkinToneRetouchConfig,
                        enabled: true,
                        rednessBalance: nextRedness,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Shine Control (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSkinToneRetouchConfig.shineControl}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Shine Control (%)"
                  data-testid="video-skin-tone-retouch-shine-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoSkinToneRetouchConfig.shineControl}
                  onChange={(e) => {
                    const nextShine = Number(e.target.value);
                    const nextMix =
                      videoSkinToneRetouchConfig.mix > 0 ? videoSkinToneRetouchConfig.mix : 100;
                    commitVideoSkinToneRetouchConfig(
                      {
                        ...videoSkinToneRetouchConfig,
                        enabled: true,
                        shineControl: nextShine,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Warmth
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoSkinToneRetouchConfig.warmth > 0
                      ? `+${videoSkinToneRetouchConfig.warmth}`
                      : `${videoSkinToneRetouchConfig.warmth}`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Skin Warmth"
                  data-testid="video-skin-tone-retouch-warmth-slider"
                  min={-50}
                  max={50}
                  step={1}
                  value={videoSkinToneRetouchConfig.warmth}
                  onChange={(e) => {
                    const nextWarmth = Number(e.target.value);
                    const nextMix =
                      videoSkinToneRetouchConfig.mix > 0 ? videoSkinToneRetouchConfig.mix : 100;
                    commitVideoSkinToneRetouchConfig(
                      {
                        ...videoSkinToneRetouchConfig,
                        enabled: true,
                        warmth: nextWarmth,
                        mix: nextMix,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-skin-tone-retouch-status"
              className="text-3xs font-mono"
            >
              {videoSkinToneRetouchSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-chroma-key-spill-panel">
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-chroma-key-spill-toggle"
            aria-expanded={videoChromaKeySpillExpanded}
            onClick={() => setVideoChromaKeySpillExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoChromaKeySpillExpanded ? '▾' : '▸'} Chromatic Keyer &amp; Spill Suppressor
          </Button>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant={videoChromaKeySpillConfig.showMatte ? 'default' : 'outline'}
              size="sm"
              data-testid="video-chroma-key-spill-matte-toggle"
              aria-pressed={videoChromaKeySpillConfig.showMatte}
              onClick={() => {
                const nextShowMatte = !videoChromaKeySpillConfig.showMatte;
                commitVideoChromaKeySpillConfig(
                  {
                    ...videoChromaKeySpillConfig,
                    enabled: nextShowMatte ? true : videoChromaKeySpillConfig.enabled,
                    similarity:
                      nextShowMatte &&
                      videoChromaKeySpillConfig.similarity <= 0 &&
                      videoChromaKeySpillConfig.spillSuppression <= 0
                        ? 35
                        : videoChromaKeySpillConfig.similarity,
                    showMatte: nextShowMatte,
                  },
                  activeVideoChromaKeySpillPresetId,
                );
              }}
              className="h-6 px-2 text-3xs"
            >
              Matte
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-chroma-key-spill-reset"
              aria-label="Bypass Video Chromatic Keyer and Spill Suppressor"
              onClick={handleResetVideoChromaKeySpill}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {videoChromaKeySpillExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Video Chromatic Keyer and Spill Suppressor presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_CHROMA_KEY_SPILL_PRESETS.map((preset) => {
                const active = activeVideoChromaKeySpillPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-chroma-key-spill-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoChromaKeySpillPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Similarity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoChromaKeySpillConfig.similarity}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Similarity (%)"
                  data-testid="video-chroma-key-spill-similarity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoChromaKeySpillConfig.similarity}
                  onChange={(e) => {
                    const nextSimilarity = Number(e.target.value);
                    commitVideoChromaKeySpillConfig(
                      {
                        ...videoChromaKeySpillConfig,
                        enabled:
                          nextSimilarity > 0 || videoChromaKeySpillConfig.spillSuppression > 0,
                        similarity: nextSimilarity,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Smoothness (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoChromaKeySpillConfig.smoothness}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Smoothness (%)"
                  data-testid="video-chroma-key-spill-smoothness-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoChromaKeySpillConfig.smoothness}
                  onChange={(e) => {
                    const nextSmoothness = Number(e.target.value);
                    commitVideoChromaKeySpillConfig(
                      {
                        ...videoChromaKeySpillConfig,
                        enabled: true,
                        similarity:
                          videoChromaKeySpillConfig.similarity > 0 ||
                          videoChromaKeySpillConfig.spillSuppression > 0
                            ? videoChromaKeySpillConfig.similarity
                            : 35,
                        smoothness: nextSmoothness,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Spill Suppress (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoChromaKeySpillConfig.spillSuppression}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Spill Suppress (%)"
                  data-testid="video-chroma-key-spill-despill-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoChromaKeySpillConfig.spillSuppression}
                  onChange={(e) => {
                    const nextSpill = Number(e.target.value);
                    commitVideoChromaKeySpillConfig(
                      {
                        ...videoChromaKeySpillConfig,
                        enabled: nextSpill > 0 || videoChromaKeySpillConfig.similarity > 0,
                        spillSuppression: nextSpill,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Edge Choke
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoChromaKeySpillConfig.edgeChoke > 0
                      ? `+${videoChromaKeySpillConfig.edgeChoke}`
                      : `${videoChromaKeySpillConfig.edgeChoke}`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Edge Choke"
                  data-testid="video-chroma-key-spill-choke-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={videoChromaKeySpillConfig.edgeChoke}
                  onChange={(e) => {
                    const nextChoke = Number(e.target.value);
                    commitVideoChromaKeySpillConfig(
                      {
                        ...videoChromaKeySpillConfig,
                        enabled: true,
                        similarity:
                          videoChromaKeySpillConfig.similarity > 0 ||
                          videoChromaKeySpillConfig.spillSuppression > 0
                            ? videoChromaKeySpillConfig.similarity
                            : 35,
                        edgeChoke: nextChoke,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-chroma-key-spill-status"
              className="text-3xs font-mono"
            >
              {videoChromaKeySpillSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack data-testid="video-temporal-denoise-panel" gap={1.5}>
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-temporal-denoise-toggle"
            aria-expanded={videoTemporalDenoiseExpanded}
            onClick={() => setVideoTemporalDenoiseExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoTemporalDenoiseExpanded ? '▾' : '▸'} Temporal Denoise &amp; Chroma NR
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-temporal-denoise-reset"
            aria-label="Bypass Video Temporal Denoise and Chroma NR"
            onClick={handleResetVideoTemporalDenoise}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoTemporalDenoiseExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Video Temporal Denoise and Chroma NR presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_TEMPORAL_DENOISE_PRESETS.map((preset) => {
                const active = activeVideoTemporalDenoisePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-temporal-denoise-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoTemporalDenoisePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-1.5 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Luma NR (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoTemporalDenoiseConfig.lumaDenoise}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Luma NR (%)"
                  data-testid="video-temporal-denoise-luma-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoTemporalDenoiseConfig.lumaDenoise}
                  onChange={(e) => {
                    const nextLuma = Number(e.target.value);
                    const hasStrength =
                      nextLuma > 0 ||
                      videoTemporalDenoiseConfig.chromaDenoise > 0 ||
                      videoTemporalDenoiseConfig.temporalBlend > 0;
                    commitVideoTemporalDenoiseConfig(
                      {
                        ...videoTemporalDenoiseConfig,
                        enabled: hasStrength,
                        mix: hasStrength
                          ? Math.max(100, videoTemporalDenoiseConfig.mix)
                          : 0,
                        lumaDenoise: nextLuma,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Chroma NR (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoTemporalDenoiseConfig.chromaDenoise}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chroma NR (%)"
                  data-testid="video-temporal-denoise-chroma-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoTemporalDenoiseConfig.chromaDenoise}
                  onChange={(e) => {
                    const nextChroma = Number(e.target.value);
                    const hasStrength =
                      videoTemporalDenoiseConfig.lumaDenoise > 0 ||
                      nextChroma > 0 ||
                      videoTemporalDenoiseConfig.temporalBlend > 0;
                    commitVideoTemporalDenoiseConfig(
                      {
                        ...videoTemporalDenoiseConfig,
                        enabled: hasStrength,
                        mix: hasStrength
                          ? Math.max(100, videoTemporalDenoiseConfig.mix)
                          : 0,
                        chromaDenoise: nextChroma,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Temporal Blend (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoTemporalDenoiseConfig.temporalBlend}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Temporal Blend (%)"
                  data-testid="video-temporal-denoise-temporal-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoTemporalDenoiseConfig.temporalBlend}
                  onChange={(e) => {
                    const nextTemporal = Number(e.target.value);
                    const hasStrength =
                      videoTemporalDenoiseConfig.lumaDenoise > 0 ||
                      videoTemporalDenoiseConfig.chromaDenoise > 0 ||
                      nextTemporal > 0;
                    commitVideoTemporalDenoiseConfig(
                      {
                        ...videoTemporalDenoiseConfig,
                        enabled: hasStrength,
                        mix: hasStrength
                          ? Math.max(100, videoTemporalDenoiseConfig.mix)
                          : 0,
                        temporalBlend: nextTemporal,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Motion Guard (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {videoTemporalDenoiseConfig.motionThreshold}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Motion Guard (%)"
                  data-testid="video-temporal-denoise-motion-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={videoTemporalDenoiseConfig.motionThreshold}
                  onChange={(e) => {
                    const nextMotion = Number(e.target.value);
                    const hasStrength =
                      videoTemporalDenoiseConfig.lumaDenoise > 0 ||
                      videoTemporalDenoiseConfig.chromaDenoise > 0 ||
                      videoTemporalDenoiseConfig.temporalBlend > 0;
                    commitVideoTemporalDenoiseConfig(
                      {
                        ...videoTemporalDenoiseConfig,
                        enabled: true,
                        temporalBlend: hasStrength
                          ? videoTemporalDenoiseConfig.temporalBlend
                          : 45,
                        mix: Math.max(100, videoTemporalDenoiseConfig.mix),
                        motionThreshold: nextMotion,
                      },
                      null,
                    );
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-temporal-denoise-status"
              className="text-3xs font-mono"
            >
              {videoTemporalDenoiseSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack data-testid="video-shot-color-match-panel" gap={1.5}>
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-shot-color-match-toggle"
            aria-expanded={videoShotColorMatchExpanded}
            onClick={() => setVideoShotColorMatchExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoShotColorMatchExpanded ? '▾' : '▸'} Shot Color Match &amp; WB Auto-Align
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-shot-color-match-reset"
            aria-label="Bypass Video Shot Color Match and White-Balance Auto-Align"
            onClick={handleResetVideoShotColorMatch}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoShotColorMatchExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Video Shot Color Match presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SHOT_COLOR_MATCH_PRESETS.map((preset) => {
                const active = activeVideoShotColorMatchPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-shot-color-match-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoShotColorMatchPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Color Match (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShotColorMatchConfig.colorStrength}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Color Match (%)"
                    data-testid="video-shot-color-match-color-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoShotColorMatchConfig.colorStrength}
                    onChange={(e) => {
                      const nextColor = Number(e.target.value);
                      const hasStrength =
                        nextColor > 0 ||
                        videoShotColorMatchConfig.lumaMatch > 0 ||
                        videoShotColorMatchConfig.whiteBalanceAlign > 0;
                      commitVideoShotColorMatchConfig(
                        {
                          ...videoShotColorMatchConfig,
                          enabled: hasStrength,
                          mix: hasStrength
                            ? Math.max(100, videoShotColorMatchConfig.mix)
                            : 0,
                          colorStrength: nextColor,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Luma Match (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShotColorMatchConfig.lumaMatch}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Luma Match (%)"
                    data-testid="video-shot-color-match-luma-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoShotColorMatchConfig.lumaMatch}
                    onChange={(e) => {
                      const nextLuma = Number(e.target.value);
                      const hasStrength =
                        videoShotColorMatchConfig.colorStrength > 0 ||
                        nextLuma > 0 ||
                        videoShotColorMatchConfig.whiteBalanceAlign > 0;
                      commitVideoShotColorMatchConfig(
                        {
                          ...videoShotColorMatchConfig,
                          enabled: hasStrength,
                          mix: hasStrength
                            ? Math.max(100, videoShotColorMatchConfig.mix)
                            : 0,
                          lumaMatch: nextLuma,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      WB Align (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShotColorMatchConfig.whiteBalanceAlign}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="WB Align (%)"
                    data-testid="video-shot-color-match-wb-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoShotColorMatchConfig.whiteBalanceAlign}
                    onChange={(e) => {
                      const nextWb = Number(e.target.value);
                      const hasStrength =
                        videoShotColorMatchConfig.colorStrength > 0 ||
                        videoShotColorMatchConfig.lumaMatch > 0 ||
                        nextWb > 0;
                      commitVideoShotColorMatchConfig(
                        {
                          ...videoShotColorMatchConfig,
                          enabled: hasStrength,
                          mix: hasStrength
                            ? Math.max(100, videoShotColorMatchConfig.mix)
                            : 0,
                          whiteBalanceAlign: nextWb,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Skin Protect (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShotColorMatchConfig.skinProtect}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Skin Protect (%)"
                    data-testid="video-shot-color-match-skin-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoShotColorMatchConfig.skinProtect}
                    onChange={(e) => {
                      const nextSkin = Number(e.target.value);
                      const hasStrength =
                        videoShotColorMatchConfig.colorStrength > 0 ||
                        videoShotColorMatchConfig.lumaMatch > 0 ||
                        videoShotColorMatchConfig.whiteBalanceAlign > 0;
                      commitVideoShotColorMatchConfig(
                        {
                          ...videoShotColorMatchConfig,
                          enabled: true,
                          colorStrength: hasStrength
                            ? videoShotColorMatchConfig.colorStrength
                            : 65,
                          mix: Math.max(100, videoShotColorMatchConfig.mix),
                          skinProtect: nextSkin,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-shot-color-match-status"
              className="text-3xs font-mono"
            >
              {videoShotColorMatchSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack data-testid="video-hdr-tone-map-panel" gap={1.5}>
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-hdr-tone-map-toggle"
            aria-expanded={videoHdrToneMapExpanded}
            onClick={() => setVideoHdrToneMapExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoHdrToneMapExpanded ? '▾' : '▸'} HDR Tone-Map &amp; Log LUT
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-hdr-tone-map-reset"
            aria-label="Bypass HDR Tone-Map and Log LUT"
            onClick={handleResetVideoHdrToneMap}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoHdrToneMapExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="HDR Tone-Map and Log LUT presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_HDR_TONE_MAP_PRESETS.map((preset) => {
                const active = activeVideoHdrToneMapPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-hdr-tone-map-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoHdrToneMapPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Exposure (EV)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoHdrToneMapConfig.exposureEv >= 0 ? '+' : ''}
                      {videoHdrToneMapConfig.exposureEv.toFixed(1)} EV
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Exposure (EV)"
                    data-testid="video-hdr-tone-map-exposure-slider"
                    min={-3}
                    max={3}
                    step={0.05}
                    value={videoHdrToneMapConfig.exposureEv}
                    onChange={(e) => {
                      const nextEv = Number(e.target.value);
                      commitVideoHdrToneMapConfig(
                        {
                          ...videoHdrToneMapConfig,
                          enabled: true,
                          mix: Math.max(100, videoHdrToneMapConfig.mix),
                          exposureEv: nextEv,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Highlight Roll-Off (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoHdrToneMapConfig.highlightRolloff)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Highlight Roll-Off (%)"
                    data-testid="video-hdr-tone-map-rolloff-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoHdrToneMapConfig.highlightRolloff}
                    onChange={(e) => {
                      const nextRolloff = Number(e.target.value);
                      commitVideoHdrToneMapConfig(
                        {
                          ...videoHdrToneMapConfig,
                          enabled: nextRolloff > 0 || videoHdrToneMapConfig.mix > 0,
                          mix:
                            nextRolloff > 0
                              ? Math.max(100, videoHdrToneMapConfig.mix)
                              : videoHdrToneMapConfig.mix,
                          highlightRolloff: nextRolloff,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Saturation (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoHdrToneMapConfig.saturation)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Saturation (%)"
                    data-testid="video-hdr-tone-map-saturation-slider"
                    min={0}
                    max={200}
                    step={1}
                    value={videoHdrToneMapConfig.saturation}
                    onChange={(e) => {
                      const nextSat = Number(e.target.value);
                      commitVideoHdrToneMapConfig(
                        {
                          ...videoHdrToneMapConfig,
                          enabled: true,
                          mix: Math.max(100, videoHdrToneMapConfig.mix),
                          saturation: nextSat,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Mix (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoHdrToneMapConfig.mix)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Mix (%)"
                    data-testid="video-hdr-tone-map-mix-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoHdrToneMapConfig.mix}
                    onChange={(e) => {
                      const nextMix = Number(e.target.value);
                      commitVideoHdrToneMapConfig(
                        {
                          ...videoHdrToneMapConfig,
                          enabled: nextMix > 0,
                          mix: nextMix,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-hdr-tone-map-status"
              className="text-3xs font-mono"
            >
              {videoHdrToneMapSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack data-testid="video-selective-hsl-qualifier-panel" gap={1.5}>
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-selective-hsl-toggle"
            aria-expanded={videoSelectiveHslExpanded}
            onClick={() => setVideoSelectiveHslExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoSelectiveHslExpanded ? '▾' : '▸'} Selective HSL Qualifier
          </Button>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant={videoSelectiveHslConfig.showMatte ? 'default' : 'outline'}
              size="sm"
              data-testid="video-selective-hsl-matte-toggle"
              aria-pressed={videoSelectiveHslConfig.showMatte}
              onClick={handleToggleVideoSelectiveHslMatte}
              className="h-6 px-2 text-3xs"
            >
              Matte
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-selective-hsl-reset"
              aria-label="Bypass Selective HSL Qualifier"
              onClick={handleResetVideoSelectiveHsl}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {videoSelectiveHslExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Selective HSL Qualifier presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SELECTIVE_HSL_PRESETS.map((preset) => {
                const active = activeVideoSelectiveHslPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-selective-hsl-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoSelectiveHslPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Target Hue (°)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoSelectiveHslConfig.targetHue)}°
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Target Hue (°)"
                    data-testid="video-selective-hsl-target-hue-slider"
                    min={0}
                    max={360}
                    step={1}
                    value={videoSelectiveHslConfig.targetHue}
                    onChange={(e) => {
                      const nextHue = Number(e.target.value);
                      commitVideoSelectiveHslConfig(
                        {
                          ...videoSelectiveHslConfig,
                          enabled: true,
                          mix: Math.max(100, videoSelectiveHslConfig.mix),
                          targetHue: nextHue,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Hue Shift (°)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoSelectiveHslConfig.hueShift >= 0 ? '+' : ''}
                      {Math.round(videoSelectiveHslConfig.hueShift)}°
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Hue Shift (°)"
                    data-testid="video-selective-hsl-hue-shift-slider"
                    min={-180}
                    max={180}
                    step={1}
                    value={videoSelectiveHslConfig.hueShift}
                    onChange={(e) => {
                      const nextShift = Number(e.target.value);
                      commitVideoSelectiveHslConfig(
                        {
                          ...videoSelectiveHslConfig,
                          enabled: true,
                          mix: Math.max(100, videoSelectiveHslConfig.mix),
                          hueShift: nextShift,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Sat Shift (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoSelectiveHslConfig.satShift >= 0 ? '+' : ''}
                      {Math.round(videoSelectiveHslConfig.satShift)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Sat Shift (%)"
                    data-testid="video-selective-hsl-sat-shift-slider"
                    min={-100}
                    max={100}
                    step={1}
                    value={videoSelectiveHslConfig.satShift}
                    onChange={(e) => {
                      const nextSat = Number(e.target.value);
                      commitVideoSelectiveHslConfig(
                        {
                          ...videoSelectiveHslConfig,
                          enabled: true,
                          mix: Math.max(100, videoSelectiveHslConfig.mix),
                          satShift: nextSat,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Feather (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoSelectiveHslConfig.feather)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Feather (%)"
                    data-testid="video-selective-hsl-feather-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoSelectiveHslConfig.feather}
                    onChange={(e) => {
                      const nextFeather = Number(e.target.value);
                      commitVideoSelectiveHslConfig(
                        {
                          ...videoSelectiveHslConfig,
                          enabled: true,
                          mix: Math.max(100, videoSelectiveHslConfig.mix),
                          feather: nextFeather,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-selective-hsl-qualifier-status"
              className="text-3xs font-mono"
            >
              {videoSelectiveHslSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack data-testid="video-false-color-zebra-panel" gap={1.5}>
        <HStack align="center" justify="between" gap={1}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-false-color-zebra-toggle"
            aria-expanded={videoFalseColorZebraExpanded}
            onClick={() => setVideoFalseColorZebraExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoFalseColorZebraExpanded ? '▾' : '▸'} False-Color IRE & Focus Peaking
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-false-color-zebra-reset"
            aria-label="Bypass False-Color IRE & Focus Peaking"
            onClick={handleResetVideoFalseColorZebra}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoFalseColorZebraExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="False-Color IRE & Focus Peaking presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_FALSE_COLOR_ZEBRA_PRESETS.map((preset) => {
                const active = activeVideoFalseColorZebraPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-false-color-zebra-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoFalseColorZebraPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Zebra IRE (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoFalseColorZebraConfig.zebraIre)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Zebra IRE (%)"
                    data-testid="video-false-color-zebra-ire-slider"
                    min={70}
                    max={100}
                    step={1}
                    value={videoFalseColorZebraConfig.zebraIre}
                    onChange={(e) => {
                      const nextZebraIre = Number(e.target.value);
                      commitVideoFalseColorZebraConfig(
                        {
                          ...videoFalseColorZebraConfig,
                          enabled: true,
                          mode: 'zebra-highlight-clip',
                          overlayOpacity: Math.max(85, videoFalseColorZebraConfig.overlayOpacity),
                          zebraIre: nextZebraIre,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Shadow Clip IRE (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoFalseColorZebraConfig.shadowClipIre)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Shadow Clip IRE (%)"
                    data-testid="video-false-color-shadow-clip-slider"
                    min={0}
                    max={15}
                    step={1}
                    value={videoFalseColorZebraConfig.shadowClipIre}
                    onChange={(e) => {
                      const nextShadowClip = Number(e.target.value);
                      commitVideoFalseColorZebraConfig(
                        {
                          ...videoFalseColorZebraConfig,
                          enabled: true,
                          mode: 'zebra-highlight-clip',
                          overlayOpacity: Math.max(85, videoFalseColorZebraConfig.overlayOpacity),
                          shadowClipIre: nextShadowClip,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Peaking Threshold (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoFalseColorZebraConfig.peakingThreshold)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Peaking Threshold (%)"
                    data-testid="video-false-color-peaking-threshold-slider"
                    min={5}
                    max={95}
                    step={1}
                    value={videoFalseColorZebraConfig.peakingThreshold}
                    onChange={(e) => {
                      const nextThreshold = Number(e.target.value);
                      commitVideoFalseColorZebraConfig(
                        {
                          ...videoFalseColorZebraConfig,
                          enabled: true,
                          mode: 'focus-peaking-edge',
                          overlayOpacity: Math.max(90, videoFalseColorZebraConfig.overlayOpacity),
                          peakingThreshold: nextThreshold,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Overlay Opacity (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoFalseColorZebraConfig.overlayOpacity)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Overlay Opacity (%)"
                    data-testid="video-false-color-overlay-opacity-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoFalseColorZebraConfig.overlayOpacity}
                    onChange={(e) => {
                      const nextOpacity = Number(e.target.value);
                      commitVideoFalseColorZebraConfig(
                        {
                          ...videoFalseColorZebraConfig,
                          enabled: nextOpacity > 0,
                          overlayOpacity: nextOpacity,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-false-color-zebra-status"
              className="text-3xs font-mono"
            >
              {videoFalseColorZebraSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack
        data-testid="video-color-wheels-pivot-panel"
        gap={1.5}
        className="w-full"
      >
        <HStack align="center" justify="between" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-color-wheels-pivot-toggle"
            aria-expanded={videoColorWheelsPivotExpanded}
            onClick={() => setVideoColorWheelsPivotExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {videoColorWheelsPivotExpanded ? '▾' : '▸'} 3-Way Color Wheels &amp; Contrast Pivot
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-color-wheels-pivot-reset"
            aria-label="Bypass 3-Way Color Wheels & Contrast Pivot"
            onClick={handleResetVideoColorWheelsPivot}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoColorWheelsPivotExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="3-Way Color Wheels & Contrast Pivot presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_COLOR_WHEELS_PIVOT_PRESETS.map((preset) => {
                const active = activeVideoColorWheelsPivotPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-color-wheels-pivot-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoColorWheelsPivotPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Contrast (×)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoColorWheelsPivotConfig.contrast.toFixed(2)}×
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Contrast (×)"
                    data-testid="video-color-wheels-pivot-contrast-slider"
                    min={0.5}
                    max={2.0}
                    step={0.02}
                    value={videoColorWheelsPivotConfig.contrast}
                    onChange={(e) => {
                      const nextContrast = Number(e.target.value);
                      commitVideoColorWheelsPivotConfig(
                        {
                          ...videoColorWheelsPivotConfig,
                          enabled: true,
                          mix: Math.max(80, videoColorWheelsPivotConfig.mix),
                          contrast: nextContrast,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Pivot
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoColorWheelsPivotConfig.pivot.toFixed(2)}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Pivot"
                    data-testid="video-color-wheels-pivot-point-slider"
                    min={0.15}
                    max={0.85}
                    step={0.01}
                    value={videoColorWheelsPivotConfig.pivot}
                    onChange={(e) => {
                      const nextPivot = Number(e.target.value);
                      commitVideoColorWheelsPivotConfig(
                        {
                          ...videoColorWheelsPivotConfig,
                          enabled: true,
                          mix: Math.max(80, videoColorWheelsPivotConfig.mix),
                          pivot: nextPivot,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Saturation (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoColorWheelsPivotConfig.saturation * 100)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Saturation (%)"
                    data-testid="video-color-wheels-pivot-saturation-slider"
                    min={0}
                    max={2.0}
                    step={0.02}
                    value={videoColorWheelsPivotConfig.saturation}
                    onChange={(e) => {
                      const nextSat = Number(e.target.value);
                      commitVideoColorWheelsPivotConfig(
                        {
                          ...videoColorWheelsPivotConfig,
                          enabled: true,
                          mix: Math.max(80, videoColorWheelsPivotConfig.mix),
                          saturation: nextSat,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Mix (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoColorWheelsPivotConfig.mix)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Mix (%)"
                    data-testid="video-color-wheels-pivot-mix-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoColorWheelsPivotConfig.mix}
                    onChange={(e) => {
                      const nextMix = Number(e.target.value);
                      commitVideoColorWheelsPivotConfig(
                        {
                          ...videoColorWheelsPivotConfig,
                          enabled: nextMix > 0,
                          mix: nextMix,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-color-wheels-pivot-status"
              className="text-3xs font-mono"
            >
              {videoColorWheelsPivotSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack
        data-testid="video-parametric-curves-panel"
        gap={1.5}
        className="rounded-md border border-border/60 bg-background/40 p-2"
      >
        <HStack align="center" justify="between" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-parametric-curves-toggle"
            aria-expanded={videoParametricCurvesExpanded}
            onClick={() => setVideoParametricCurvesExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-2xs font-medium text-foreground"
          >
            {videoParametricCurvesExpanded ? '▾' : '▸'} Parametric RGB &amp; Luma Spline Curves
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="video-parametric-curves-reset"
            onClick={handleResetVideoParametricCurves}
            className="h-6 px-2 text-3xs"
          >
            Bypass
          </Button>
        </HStack>

        {videoParametricCurvesExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Parametric RGB & Luma Spline Curves presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_PARAMETRIC_CURVES_PRESETS.map((preset) => {
                const active = activeVideoParametricCurvesPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-parametric-curves-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoParametricCurvesPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Shadows
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoParametricCurvesConfig.shadows > 0
                        ? `+${videoParametricCurvesConfig.shadows}`
                        : videoParametricCurvesConfig.shadows}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Shadows"
                    data-testid="video-parametric-curves-shadows-slider"
                    min={-100}
                    max={100}
                    step={2}
                    value={videoParametricCurvesConfig.shadows}
                    onChange={(e) => {
                      const nextShadows = Number(e.target.value);
                      commitVideoParametricCurvesConfig(
                        {
                          ...videoParametricCurvesConfig,
                          enabled: true,
                          mix: Math.max(80, videoParametricCurvesConfig.mix),
                          shadows: nextShadows,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Highlights
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoParametricCurvesConfig.highlights > 0
                        ? `+${videoParametricCurvesConfig.highlights}`
                        : videoParametricCurvesConfig.highlights}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Highlights"
                    data-testid="video-parametric-curves-highlights-slider"
                    min={-100}
                    max={100}
                    step={2}
                    value={videoParametricCurvesConfig.highlights}
                    onChange={(e) => {
                      const nextHighlights = Number(e.target.value);
                      commitVideoParametricCurvesConfig(
                        {
                          ...videoParametricCurvesConfig,
                          enabled: true,
                          mix: Math.max(80, videoParametricCurvesConfig.mix),
                          highlights: nextHighlights,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Black Point
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoParametricCurvesConfig.blackPoint.toFixed(2)}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Black Point"
                    data-testid="video-parametric-curves-black-point-slider"
                    min={0}
                    max={0.35}
                    step={0.01}
                    value={videoParametricCurvesConfig.blackPoint}
                    onChange={(e) => {
                      const nextBlackPoint = Number(e.target.value);
                      commitVideoParametricCurvesConfig(
                        {
                          ...videoParametricCurvesConfig,
                          enabled: true,
                          mix: Math.max(80, videoParametricCurvesConfig.mix),
                          blackPoint: nextBlackPoint,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Mix (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoParametricCurvesConfig.mix)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Mix (%)"
                    data-testid="video-parametric-curves-mix-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoParametricCurvesConfig.mix}
                    onChange={(e) => {
                      const nextMix = Number(e.target.value);
                      commitVideoParametricCurvesConfig(
                        {
                          ...videoParametricCurvesConfig,
                          enabled: nextMix > 0,
                          mix: nextMix,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-parametric-curves-status"
              className="text-3xs font-mono"
            >
              {videoParametricCurvesSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack
        data-testid="video-chromatic-aberration-panel"
        gap={1.5}
        className="rounded-md border border-border/60 bg-background/40 p-2"
      >
        <HStack align="center" justify="between" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-chromatic-aberration-toggle"
            aria-expanded={videoChromaticAberrationExpanded}
            onClick={() => setVideoChromaticAberrationExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-2xs font-medium text-foreground"
          >
            {videoChromaticAberrationExpanded ? '▾' : '▸'} Chromatic Aberration &amp; Lens Dispersion
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="video-chromatic-aberration-reset"
            onClick={handleResetVideoChromaticAberration}
            className="h-6 px-2 text-3xs"
          >
            Bypass
          </Button>
        </HStack>

        {videoChromaticAberrationExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Chromatic Aberration & Lens Dispersion presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_CHROMATIC_ABERRATION_PRESETS.map((preset) => {
                const active = activeVideoChromaticAberrationPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-chromatic-aberration-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoChromaticAberrationPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Red Shift (px)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoChromaticAberrationConfig.redShiftPx > 0
                        ? `+${videoChromaticAberrationConfig.redShiftPx}`
                        : videoChromaticAberrationConfig.redShiftPx}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Red Shift (px)"
                    data-testid="video-chromatic-aberration-red-shift-slider"
                    min={-24}
                    max={24}
                    step={0.5}
                    value={videoChromaticAberrationConfig.redShiftPx}
                    onChange={(e) => {
                      const nextRed = Number(e.target.value);
                      commitVideoChromaticAberrationConfig(
                        {
                          ...videoChromaticAberrationConfig,
                          enabled: true,
                          mix: Math.max(80, videoChromaticAberrationConfig.mix),
                          redShiftPx: nextRed,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Blue Shift (px)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoChromaticAberrationConfig.blueShiftPx > 0
                        ? `+${videoChromaticAberrationConfig.blueShiftPx}`
                        : videoChromaticAberrationConfig.blueShiftPx}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Blue Shift (px)"
                    data-testid="video-chromatic-aberration-blue-shift-slider"
                    min={-24}
                    max={24}
                    step={0.5}
                    value={videoChromaticAberrationConfig.blueShiftPx}
                    onChange={(e) => {
                      const nextBlue = Number(e.target.value);
                      commitVideoChromaticAberrationConfig(
                        {
                          ...videoChromaticAberrationConfig,
                          enabled: true,
                          mix: Math.max(80, videoChromaticAberrationConfig.mix),
                          blueShiftPx: nextBlue,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Radial Falloff (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoChromaticAberrationConfig.radialFalloff)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Radial Falloff (%)"
                    data-testid="video-chromatic-aberration-falloff-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoChromaticAberrationConfig.radialFalloff}
                    onChange={(e) => {
                      const nextFalloff = Number(e.target.value);
                      commitVideoChromaticAberrationConfig(
                        {
                          ...videoChromaticAberrationConfig,
                          enabled: true,
                          mix: Math.max(80, videoChromaticAberrationConfig.mix),
                          radialFalloff: nextFalloff,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Mix (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoChromaticAberrationConfig.mix)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Mix (%)"
                    data-testid="video-chromatic-aberration-mix-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoChromaticAberrationConfig.mix}
                    onChange={(e) => {
                      const nextMix = Number(e.target.value);
                      commitVideoChromaticAberrationConfig(
                        {
                          ...videoChromaticAberrationConfig,
                          enabled: nextMix > 0,
                          mix: nextMix,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-chromatic-aberration-status"
              className="text-3xs font-mono"
            >
              {videoChromaticAberrationSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack
        gap={1.5}
        data-testid="video-shadow-highlight-recovery-panel"
        aria-label="Shadow/Highlight Recovery & Local Tone Compression"
      >
        <HStack align="center" justify="between" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-shadow-highlight-recovery-toggle"
            aria-expanded={videoShadowHighlightRecoveryExpanded}
            onClick={() => setVideoShadowHighlightRecoveryExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-medium"
          >
            {videoShadowHighlightRecoveryExpanded ? '▾' : '▸'} Shadow/Highlight Recovery &amp; Local Tone
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="video-shadow-highlight-recovery-reset"
            onClick={handleResetVideoShadowHighlightRecovery}
            className="h-6 px-2 text-3xs"
          >
            Bypass
          </Button>
        </HStack>

        {videoShadowHighlightRecoveryExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Shadow/Highlight Recovery presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS.map((preset) => {
                const active = activeVideoShadowHighlightRecoveryPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-shadow-highlight-recovery-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoShadowHighlightRecoveryPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5} className="text-3xs">
              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Shadows
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShadowHighlightRecoveryConfig.shadows > 0
                        ? `+${Math.round(videoShadowHighlightRecoveryConfig.shadows)}`
                        : Math.round(videoShadowHighlightRecoveryConfig.shadows)}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Shadows"
                    data-testid="video-shadow-highlight-recovery-shadows-slider"
                    min={-100}
                    max={100}
                    step={1}
                    value={videoShadowHighlightRecoveryConfig.shadows}
                    onChange={(e) => {
                      const nextShadows = Number(e.target.value);
                      commitVideoShadowHighlightRecoveryConfig(
                        {
                          ...videoShadowHighlightRecoveryConfig,
                          enabled: true,
                          mix: Math.max(80, videoShadowHighlightRecoveryConfig.mix),
                          shadows: nextShadows,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Highlights
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShadowHighlightRecoveryConfig.highlights > 0
                        ? `+${Math.round(videoShadowHighlightRecoveryConfig.highlights)}`
                        : Math.round(videoShadowHighlightRecoveryConfig.highlights)}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Highlights"
                    data-testid="video-shadow-highlight-recovery-highlights-slider"
                    min={-100}
                    max={100}
                    step={1}
                    value={videoShadowHighlightRecoveryConfig.highlights}
                    onChange={(e) => {
                      const nextHighlights = Number(e.target.value);
                      commitVideoShadowHighlightRecoveryConfig(
                        {
                          ...videoShadowHighlightRecoveryConfig,
                          enabled: true,
                          mix: Math.max(80, videoShadowHighlightRecoveryConfig.mix),
                          highlights: nextHighlights,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>

              <HStack align="stretch" gap={1.5}>
                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Midtone Contrast
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {videoShadowHighlightRecoveryConfig.midtoneContrast > 0
                        ? `+${Math.round(videoShadowHighlightRecoveryConfig.midtoneContrast)}`
                        : Math.round(videoShadowHighlightRecoveryConfig.midtoneContrast)}
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Midtone Contrast"
                    data-testid="video-shadow-highlight-recovery-midtone-slider"
                    min={-50}
                    max={50}
                    step={1}
                    value={videoShadowHighlightRecoveryConfig.midtoneContrast}
                    onChange={(e) => {
                      const nextMidtone = Number(e.target.value);
                      commitVideoShadowHighlightRecoveryConfig(
                        {
                          ...videoShadowHighlightRecoveryConfig,
                          enabled: true,
                          mix: Math.max(80, videoShadowHighlightRecoveryConfig.mix),
                          midtoneContrast: nextMidtone,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="flex flex-1 flex-col gap-0.5 text-muted-foreground">
                  <HStack align="center" justify="between" gap={1}>
                    <Text as="span" className="text-3xs">
                      Mix (%)
                    </Text>
                    <Text as="span" className="text-3xs font-mono">
                      {Math.round(videoShadowHighlightRecoveryConfig.mix)}%
                    </Text>
                  </HStack>
                  <input
                    type="range"
                    aria-label="Mix (%)"
                    data-testid="video-shadow-highlight-recovery-mix-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={videoShadowHighlightRecoveryConfig.mix}
                    onChange={(e) => {
                      const nextMix = Number(e.target.value);
                      commitVideoShadowHighlightRecoveryConfig(
                        {
                          ...videoShadowHighlightRecoveryConfig,
                          enabled: nextMix > 0,
                          mix: nextMix,
                        },
                        null,
                      );
                    }}
                    className="w-full accent-primary"
                  />
                </label>
              </HStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-shadow-highlight-recovery-status"
              className="text-3xs font-mono"
            >
              {videoShadowHighlightRecoverySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-graduated-nd-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-graduated-nd-toggle"
              aria-expanded={videoGraduatedNdExpanded}
              onClick={() => setVideoGraduatedNdExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoGraduatedNdExpanded ? '▾' : '▸'} Graduated ND &amp; Radial Spot-Exposure
            </Button>
            <Badge
              variant={
                videoGraduatedNdConfig.enabled && videoGraduatedNdConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoGraduatedNdConfig.enabled && videoGraduatedNdConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-graduated-nd-reset"
            onClick={handleResetVideoGraduatedNd}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoGraduatedNdExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Graduated ND Filter presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_GRADUATED_ND_PRESETS.map((preset) => {
                const active = activeVideoGraduatedNdPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-graduated-nd-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoGraduatedNdPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Graduated ND mask options"
              align="center"
              wrap="wrap"
              gap={1}
            >
              <Button
                type="button"
                variant={videoGraduatedNdConfig.invertMask ? 'default' : 'outline'}
                size="sm"
                data-testid="video-graduated-nd-invert-toggle"
                aria-pressed={videoGraduatedNdConfig.invertMask}
                onClick={() =>
                  commitVideoGraduatedNdConfig(
                    {
                      ...videoGraduatedNdConfig,
                      enabled: true,
                      mix: Math.max(85, videoGraduatedNdConfig.mix),
                      invertMask: !videoGraduatedNdConfig.invertMask,
                    },
                    null,
                  )
                }
                className="h-6 px-2 text-3xs"
              >
                Invert Mask
              </Button>
              <Button
                type="button"
                variant={videoGraduatedNdConfig.showMask ? 'default' : 'outline'}
                size="sm"
                data-testid="video-graduated-nd-mask-preview-toggle"
                aria-pressed={videoGraduatedNdConfig.showMask}
                onClick={() =>
                  commitVideoGraduatedNdConfig(
                    {
                      ...videoGraduatedNdConfig,
                      enabled: true,
                      mix: Math.max(85, videoGraduatedNdConfig.mix),
                      showMask: !videoGraduatedNdConfig.showMask,
                    },
                    null,
                  )
                }
                className="h-6 px-2 text-3xs"
              >
                Mask Preview
              </Button>
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Exposure (EV)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoGraduatedNdConfig.exposureEv > 0 ? '+' : ''}
                    {videoGraduatedNdConfig.exposureEv.toFixed(1)} EV
                  </Text>
                </HStack>
                <Slider
                  aria-label="Graduated ND Exposure (EV)"
                  data-testid="video-graduated-nd-exposure-slider"
                  min={-4}
                  max={2}
                  step={0.1}
                  value={[videoGraduatedNdConfig.exposureEv]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoGraduatedNdConfig(
                      {
                        ...videoGraduatedNdConfig,
                        enabled: true,
                        mix: Math.max(85, videoGraduatedNdConfig.mix),
                        exposureEv: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Feather (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoGraduatedNdConfig.feather)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Graduated ND Feather (%)"
                  data-testid="video-graduated-nd-feather-slider"
                  min={5}
                  max={100}
                  step={1}
                  value={[videoGraduatedNdConfig.feather]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoGraduatedNdConfig(
                      {
                        ...videoGraduatedNdConfig,
                        enabled: true,
                        mix: Math.max(85, videoGraduatedNdConfig.mix),
                        feather: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Angle (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoGraduatedNdConfig.angleDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Graduated ND Angle (degrees)"
                  data-testid="video-graduated-nd-angle-slider"
                  min={-180}
                  max={180}
                  step={1}
                  value={[videoGraduatedNdConfig.angleDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoGraduatedNdConfig(
                      {
                        ...videoGraduatedNdConfig,
                        enabled: true,
                        mix: Math.max(85, videoGraduatedNdConfig.mix),
                        angleDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoGraduatedNdConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Graduated ND Mix (%)"
                  data-testid="video-graduated-nd-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoGraduatedNdConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoGraduatedNdConfig(
                      {
                        ...videoGraduatedNdConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-graduated-nd-status"
              className="text-3xs font-mono"
            >
              {videoGraduatedNdSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-split-tone-bleach-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-split-tone-bleach-toggle"
              aria-expanded={videoSplitToneBleachExpanded}
              onClick={() => setVideoSplitToneBleachExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoSplitToneBleachExpanded ? '▾' : '▸'} Split-Tone &amp; Film Bleach-Bypass
            </Button>
            <Badge
              variant={
                videoSplitToneBleachConfig.enabled && videoSplitToneBleachConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoSplitToneBleachConfig.enabled && videoSplitToneBleachConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-split-tone-bleach-reset"
            onClick={handleResetVideoSplitToneBleach}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoSplitToneBleachExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Split-Tone and Bleach-Bypass presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SPLIT_TONE_BLEACH_PRESETS.map((preset) => {
                const active = activeVideoSplitToneBleachPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-split-tone-bleach-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoSplitToneBleachPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Shadow Tint ({Math.round(videoSplitToneBleachConfig.shadowHueDeg)}°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitToneBleachConfig.shadowSaturation)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Split-Tone Shadow Saturation (%)"
                  data-testid="video-split-tone-bleach-shadow-sat-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitToneBleachConfig.shadowSaturation]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitToneBleachConfig(
                      {
                        ...videoSplitToneBleachConfig,
                        enabled: true,
                        mix: Math.max(85, videoSplitToneBleachConfig.mix),
                        shadowSaturation: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Tint ({Math.round(videoSplitToneBleachConfig.highlightHueDeg)}°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitToneBleachConfig.highlightSaturation)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Split-Tone Highlight Saturation (%)"
                  data-testid="video-split-tone-bleach-highlight-sat-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitToneBleachConfig.highlightSaturation]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitToneBleachConfig(
                      {
                        ...videoSplitToneBleachConfig,
                        enabled: true,
                        mix: Math.max(85, videoSplitToneBleachConfig.mix),
                        highlightSaturation: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bleach Bypass (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitToneBleachConfig.bleachAmount)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Film Bleach-Bypass Amount (%)"
                  data-testid="video-split-tone-bleach-amount-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitToneBleachConfig.bleachAmount]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitToneBleachConfig(
                      {
                        ...videoSplitToneBleachConfig,
                        enabled: true,
                        mix: Math.max(85, videoSplitToneBleachConfig.mix),
                        bleachAmount: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Silver Contrast (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitToneBleachConfig.silverContrast)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Silver Retention Contrast (%)"
                  data-testid="video-split-tone-bleach-contrast-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitToneBleachConfig.silverContrast]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitToneBleachConfig(
                      {
                        ...videoSplitToneBleachConfig,
                        enabled: true,
                        mix: Math.max(85, videoSplitToneBleachConfig.mix),
                        silverContrast: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Split Balance
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoSplitToneBleachConfig.balance > 0 ? '+' : ''}
                    {Math.round(videoSplitToneBleachConfig.balance)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Split-Tone Balance (-100 to +100)"
                  data-testid="video-split-tone-bleach-balance-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={[videoSplitToneBleachConfig.balance]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitToneBleachConfig(
                      {
                        ...videoSplitToneBleachConfig,
                        enabled: true,
                        mix: Math.max(85, videoSplitToneBleachConfig.mix),
                        balance: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitToneBleachConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Split-Tone and Bleach-Bypass Mix (%)"
                  data-testid="video-split-tone-bleach-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitToneBleachConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitToneBleachConfig(
                      {
                        ...videoSplitToneBleachConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-split-tone-bleach-status"
              className="text-3xs font-mono"
            >
              {videoSplitToneBleachSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-cube-lut-transform-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-cube-lut-transform-toggle"
              aria-expanded={videoCubeLutTransformExpanded}
              onClick={() => setVideoCubeLutTransformExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoCubeLutTransformExpanded ? '▾' : '▸'} 3D LUT Cube Transform
            </Button>
            <Badge
              variant={
                videoCubeLutTransformConfig.enabled &&
                videoCubeLutTransformConfig.intensity > 0 &&
                videoCubeLutTransformConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoCubeLutTransformConfig.enabled &&
                videoCubeLutTransformConfig.intensity > 0 &&
                videoCubeLutTransformConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-cube-lut-transform-reset"
            onClick={handleResetVideoCubeLutTransform}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoCubeLutTransformExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="3D LUT Cube Transform presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_CUBE_LUT_TRANSFORM_PRESETS.map((preset) => {
                const active = activeVideoCubeLutTransformPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-cube-lut-transform-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoCubeLutTransformPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="3D LUT interpolation method"
              align="center"
              gap={1}
            >
              <Button
                type="button"
                variant={
                  videoCubeLutTransformConfig.interpolation === 'tetrahedral'
                    ? 'default'
                    : 'outline'
                }
                size="sm"
                data-testid="video-cube-lut-transform-interp-tetrahedral"
                aria-pressed={videoCubeLutTransformConfig.interpolation === 'tetrahedral'}
                onClick={() =>
                  commitVideoCubeLutTransformConfig(
                    {
                      ...videoCubeLutTransformConfig,
                      interpolation: 'tetrahedral',
                    },
                    null,
                  )
                }
                className="h-6 px-2 text-3xs"
              >
                Tetrahedral
              </Button>
              <Button
                type="button"
                variant={
                  videoCubeLutTransformConfig.interpolation === 'trilinear' ? 'default' : 'outline'
                }
                size="sm"
                data-testid="video-cube-lut-transform-interp-trilinear"
                aria-pressed={videoCubeLutTransformConfig.interpolation === 'trilinear'}
                onClick={() =>
                  commitVideoCubeLutTransformConfig(
                    {
                      ...videoCubeLutTransformConfig,
                      interpolation: 'trilinear',
                    },
                    null,
                  )
                }
                className="h-6 px-2 text-3xs"
              >
                Trilinear
              </Button>
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    LUT Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCubeLutTransformConfig.intensity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="3D LUT Intensity (%)"
                  data-testid="video-cube-lut-transform-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCubeLutTransformConfig.intensity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCubeLutTransformConfig(
                      {
                        ...videoCubeLutTransformConfig,
                        enabled: value > 0,
                        mix: Math.max(85, videoCubeLutTransformConfig.mix),
                        intensity: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Roll-Off (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCubeLutTransformConfig.highlightRolloff)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="3D LUT Highlight Roll-Off (%)"
                  data-testid="video-cube-lut-transform-rolloff-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCubeLutTransformConfig.highlightRolloff]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCubeLutTransformConfig(
                      {
                        ...videoCubeLutTransformConfig,
                        enabled: true,
                        intensity: Math.max(80, videoCubeLutTransformConfig.intensity),
                        mix: Math.max(85, videoCubeLutTransformConfig.mix),
                        highlightRolloff: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Shadow Lift
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoCubeLutTransformConfig.shadowLift > 0 ? '+' : ''}
                    {Math.round(videoCubeLutTransformConfig.shadowLift)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="3D LUT Shadow Lift (-50 to +50)"
                  data-testid="video-cube-lut-transform-lift-slider"
                  min={-50}
                  max={50}
                  step={1}
                  value={[videoCubeLutTransformConfig.shadowLift]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCubeLutTransformConfig(
                      {
                        ...videoCubeLutTransformConfig,
                        enabled: true,
                        intensity: Math.max(80, videoCubeLutTransformConfig.intensity),
                        mix: Math.max(85, videoCubeLutTransformConfig.mix),
                        shadowLift: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Saturation (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCubeLutTransformConfig.saturation)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="3D LUT Saturation (%)"
                  data-testid="video-cube-lut-transform-saturation-slider"
                  min={0}
                  max={200}
                  step={1}
                  value={[videoCubeLutTransformConfig.saturation]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCubeLutTransformConfig(
                      {
                        ...videoCubeLutTransformConfig,
                        enabled: true,
                        intensity: Math.max(80, videoCubeLutTransformConfig.intensity),
                        mix: Math.max(85, videoCubeLutTransformConfig.mix),
                        saturation: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCubeLutTransformConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="3D LUT Transform Mix (%)"
                  data-testid="video-cube-lut-transform-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCubeLutTransformConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCubeLutTransformConfig(
                      {
                        ...videoCubeLutTransformConfig,
                        enabled: value > 0,
                        intensity:
                          value > 0
                            ? Math.max(80, videoCubeLutTransformConfig.intensity)
                            : videoCubeLutTransformConfig.intensity,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-cube-lut-transform-status"
              className="text-3xs font-mono"
            >
              {videoCubeLutTransformSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-temporal-trail-echo-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-temporal-trail-echo-toggle"
              aria-expanded={videoTemporalTrailEchoExpanded}
              onClick={() => setVideoTemporalTrailEchoExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoTemporalTrailEchoExpanded ? '▾' : '▸'} Temporal Trail &amp; Echo
            </Button>
            <Badge
              variant={
                videoTemporalTrailEchoConfig.enabled && videoTemporalTrailEchoConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoTemporalTrailEchoConfig.enabled && videoTemporalTrailEchoConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-temporal-trail-echo-reset"
            onClick={handleResetVideoTemporalTrailEcho}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoTemporalTrailEchoExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Temporal Trail and Echo presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS.map((preset) => {
                const active = activeVideoTemporalTrailEchoPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-temporal-trail-echo-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoTemporalTrailEchoPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Temporal Trail mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'shutter-ghosting',
                  'light-trail-max',
                  'chromatic-rgb-lag',
                  'feedback-echo-decay',
                ] as ReadonlyArray<VideoTemporalTrailEchoMode>
              ).map((modeId) => {
                const active = videoTemporalTrailEchoConfig.mode === modeId;
                return (
                  <Button
                    key={modeId}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-temporal-trail-echo-mode-${modeId}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitVideoTemporalTrailEchoConfig(
                        {
                          ...videoTemporalTrailEchoConfig,
                          mode: modeId,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoTemporalTrailEchoModeLabel(modeId)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Trail Frames
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoTemporalTrailEchoConfig.trailFrames}f
                  </Text>
                </HStack>
                <Slider
                  aria-label="Temporal Trail Frames (1 to 12)"
                  data-testid="video-temporal-trail-echo-frames-slider"
                  min={1}
                  max={12}
                  step={1}
                  value={[videoTemporalTrailEchoConfig.trailFrames]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTemporalTrailEchoConfig(
                      {
                        ...videoTemporalTrailEchoConfig,
                        enabled: true,
                        mix: Math.max(75, videoTemporalTrailEchoConfig.mix),
                        trailFrames: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Decay (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTemporalTrailEchoConfig.decay)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Temporal Trail Decay (%)"
                  data-testid="video-temporal-trail-echo-decay-slider"
                  min={0}
                  max={95}
                  step={1}
                  value={[videoTemporalTrailEchoConfig.decay]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTemporalTrailEchoConfig(
                      {
                        ...videoTemporalTrailEchoConfig,
                        enabled: true,
                        mix: Math.max(75, videoTemporalTrailEchoConfig.mix),
                        decay: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Luma Threshold (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTemporalTrailEchoConfig.lumaThreshold)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Light Trail Luma Threshold (%)"
                  data-testid="video-temporal-trail-echo-luma-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTemporalTrailEchoConfig.lumaThreshold]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTemporalTrailEchoConfig(
                      {
                        ...videoTemporalTrailEchoConfig,
                        enabled: true,
                        mix: Math.max(75, videoTemporalTrailEchoConfig.mix),
                        lumaThreshold: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Chroma Spread (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTemporalTrailEchoConfig.chromaSpread)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Chromatic RGB Lag Spread (%)"
                  data-testid="video-temporal-trail-echo-chroma-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTemporalTrailEchoConfig.chromaSpread]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTemporalTrailEchoConfig(
                      {
                        ...videoTemporalTrailEchoConfig,
                        enabled: true,
                        mix: Math.max(75, videoTemporalTrailEchoConfig.mix),
                        chromaSpread: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTemporalTrailEchoConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Temporal Trail Echo Mix (%)"
                  data-testid="video-temporal-trail-echo-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTemporalTrailEchoConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTemporalTrailEchoConfig(
                      {
                        ...videoTemporalTrailEchoConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-temporal-trail-echo-status"
              className="text-3xs font-mono"
            >
              {videoTemporalTrailEchoSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-hue-luma-curves-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-hue-luma-curves-toggle"
              aria-expanded={videoHueLumaCurvesExpanded}
              onClick={() => setVideoHueLumaCurvesExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoHueLumaCurvesExpanded ? '▾' : '▸'} Hue &amp; Luma Secondary Curves
            </Button>
            <Badge
              variant={
                videoHueLumaCurvesConfig.enabled && videoHueLumaCurvesConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoHueLumaCurvesConfig.enabled && videoHueLumaCurvesConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-hue-luma-curves-reset"
            onClick={handleResetVideoHueLumaCurves}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoHueLumaCurvesExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Hue and Luma Secondary Curves presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_HUE_LUMA_CURVES_PRESETS.map((preset) => {
                const active = activeVideoHueLumaCurvesPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-hue-luma-curves-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoHueLumaCurvesPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Secondary Color Curves mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'hue-vs-sat',
                  'hue-vs-luma',
                  'luma-vs-sat',
                  'full-secondary-curves',
                ] as ReadonlyArray<VideoHueLumaCurvesMode>
              ).map((modeId) => {
                const active = videoHueLumaCurvesConfig.mode === modeId;
                return (
                  <Button
                    key={modeId}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-hue-luma-curves-mode-${modeId}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitVideoHueLumaCurvesConfig(
                        {
                          ...videoHueLumaCurvesConfig,
                          mode: modeId,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoHueLumaCurvesModeLabel(modeId)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Target Hue (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoHueLumaCurvesConfig.targetHueDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Target Hue Angle (0 to 360 degrees)"
                  data-testid="video-hue-luma-curves-hue-slider"
                  min={0}
                  max={360}
                  step={1}
                  value={[videoHueLumaCurvesConfig.targetHueDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: true,
                        mix: Math.max(75, videoHueLumaCurvesConfig.mix),
                        targetHueDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Hue Bandwidth (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    ±{Math.round(videoHueLumaCurvesConfig.hueBandwidthDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Hue Bandwidth (10 to 120 degrees)"
                  data-testid="video-hue-luma-curves-bandwidth-slider"
                  min={10}
                  max={120}
                  step={1}
                  value={[videoHueLumaCurvesConfig.hueBandwidthDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: true,
                        mix: Math.max(75, videoHueLumaCurvesConfig.mix),
                        hueBandwidthDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Hue-vs-Sat Boost (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoHueLumaCurvesConfig.satBoostPct >= 0 ? '+' : ''}
                    {Math.round(videoHueLumaCurvesConfig.satBoostPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Hue-vs-Sat Boost (-100 to +100%)"
                  data-testid="video-hue-luma-curves-sat-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={[videoHueLumaCurvesConfig.satBoostPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: true,
                        mix: Math.max(75, videoHueLumaCurvesConfig.mix),
                        satBoostPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Hue-vs-Luma Shift (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoHueLumaCurvesConfig.lumaShiftPct >= 0 ? '+' : ''}
                    {Math.round(videoHueLumaCurvesConfig.lumaShiftPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Hue-vs-Luma Shift (-50 to +50%)"
                  data-testid="video-hue-luma-curves-luma-slider"
                  min={-50}
                  max={50}
                  step={1}
                  value={[videoHueLumaCurvesConfig.lumaShiftPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: true,
                        mix: Math.max(75, videoHueLumaCurvesConfig.mix),
                        lumaShiftPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Shadow Desat (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoHueLumaCurvesConfig.shadowDesatPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Luma-vs-Sat Shadow Desaturation (0 to 100%)"
                  data-testid="video-hue-luma-curves-shadow-desat-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoHueLumaCurvesConfig.shadowDesatPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: true,
                        mix: Math.max(75, videoHueLumaCurvesConfig.mix),
                        shadowDesatPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Desat (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoHueLumaCurvesConfig.highlightDesatPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Luma-vs-Sat Highlight Desaturation (0 to 100%)"
                  data-testid="video-hue-luma-curves-highlight-desat-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoHueLumaCurvesConfig.highlightDesatPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: true,
                        mix: Math.max(75, videoHueLumaCurvesConfig.mix),
                        highlightDesatPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoHueLumaCurvesConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Secondary Color Curves Mix (%)"
                  data-testid="video-hue-luma-curves-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoHueLumaCurvesConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoHueLumaCurvesConfig(
                      {
                        ...videoHueLumaCurvesConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-hue-luma-curves-status"
              className="text-3xs font-mono"
            >
              {videoHueLumaCurvesSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-color-spider-warp-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-color-spider-warp-toggle"
              aria-expanded={videoColorSpiderWarpExpanded}
              onClick={() => setVideoColorSpiderWarpExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoColorSpiderWarpExpanded ? '▾' : '▸'} 3D Color Spider Warp
            </Button>
            <Badge
              variant={
                videoColorSpiderWarpConfig.enabled && videoColorSpiderWarpConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoColorSpiderWarpConfig.enabled && videoColorSpiderWarpConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-color-spider-warp-reset"
            onClick={handleResetVideoColorSpiderWarp}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoColorSpiderWarpExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="3D Color Spider Warp presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_COLOR_SPIDER_WARP_PRESETS.map((preset) => {
                const active = activeVideoColorSpiderWarpPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-color-spider-warp-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoColorSpiderWarpPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="3D Color Spider Warp mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'six-vector-spider',
                  'teal-orange-cinema',
                  'skin-safe-pastel-warp',
                  'gamut-compressed-vivid',
                ] as ReadonlyArray<VideoColorSpiderWarpMode>
              ).map((modeId) => {
                const active = videoColorSpiderWarpConfig.mode === modeId;
                return (
                  <Button
                    key={modeId}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-color-spider-warp-mode-${modeId}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitVideoColorSpiderWarpConfig(
                        {
                          ...videoColorSpiderWarpConfig,
                          mode: modeId,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoColorSpiderWarpModeLabel(modeId)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Red Vector Shift (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoColorSpiderWarpConfig.redShiftDeg >= 0 ? '+' : ''}
                    {Math.round(videoColorSpiderWarpConfig.redShiftDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Red Vector Shift (-30 to +30 degrees)"
                  data-testid="video-color-spider-warp-red-slider"
                  min={-30}
                  max={30}
                  step={1}
                  value={[videoColorSpiderWarpConfig.redShiftDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        redShiftDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Green Vector Shift (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoColorSpiderWarpConfig.greenShiftDeg >= 0 ? '+' : ''}
                    {Math.round(videoColorSpiderWarpConfig.greenShiftDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Green Vector Shift (-30 to +30 degrees)"
                  data-testid="video-color-spider-warp-green-slider"
                  min={-30}
                  max={30}
                  step={1}
                  value={[videoColorSpiderWarpConfig.greenShiftDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        greenShiftDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Blue Vector Shift (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoColorSpiderWarpConfig.blueShiftDeg >= 0 ? '+' : ''}
                    {Math.round(videoColorSpiderWarpConfig.blueShiftDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Blue Vector Shift (-30 to +30 degrees)"
                  data-testid="video-color-spider-warp-blue-slider"
                  min={-30}
                  max={30}
                  step={1}
                  value={[videoColorSpiderWarpConfig.blueShiftDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        blueShiftDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Cyan Sat Scale (×)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoColorSpiderWarpConfig.cyanSatScale.toFixed(2)}×
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cyan Radial Saturation Scale (0.2 to 1.8)"
                  data-testid="video-color-spider-warp-cyan-sat-slider"
                  min={0.2}
                  max={1.8}
                  step={0.02}
                  value={[videoColorSpiderWarpConfig.cyanSatScale]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        cyanSatScale: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Warm Sat Scale (×)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoColorSpiderWarpConfig.warmSatScale.toFixed(2)}×
                  </Text>
                </HStack>
                <Slider
                  aria-label="Warm Radial Saturation Scale (0.2 to 1.8)"
                  data-testid="video-color-spider-warp-warm-sat-slider"
                  min={0.2}
                  max={1.8}
                  step={0.02}
                  value={[videoColorSpiderWarpConfig.warmSatScale]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        warmSatScale: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Skin-Tone Protect (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoColorSpiderWarpConfig.skinProtect)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rec.709 Skin-Tone Hue Protection (0 to 100%)"
                  data-testid="video-color-spider-warp-skin-protect-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoColorSpiderWarpConfig.skinProtect]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        skinProtect: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Gamut Compression (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoColorSpiderWarpConfig.gamutCompression)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rec.709 Gamut Compression (0 to 100%)"
                  data-testid="video-color-spider-warp-gamut-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoColorSpiderWarpConfig.gamutCompression]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: true,
                        mix: Math.max(75, videoColorSpiderWarpConfig.mix),
                        gamutCompression: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoColorSpiderWarpConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="3D Color Spider Warp Mix (%)"
                  data-testid="video-color-spider-warp-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoColorSpiderWarpConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoColorSpiderWarpConfig(
                      {
                        ...videoColorSpiderWarpConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-color-spider-warp-status"
              className="text-3xs font-mono"
            >
              {videoColorSpiderWarpSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-prism-dispersion-flare-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-prism-dispersion-flare-toggle"
              aria-expanded={videoPrismDispersionFlareExpanded}
              onClick={() => setVideoPrismDispersionFlareExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoPrismDispersionFlareExpanded ? '▾' : '▸'} Prism Dispersion &amp; Flare
            </Button>
            <Badge
              variant={
                videoPrismDispersionFlareConfig.enabled && videoPrismDispersionFlareConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoPrismDispersionFlareConfig.enabled && videoPrismDispersionFlareConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-prism-dispersion-flare-reset"
            onClick={handleResetVideoPrismDispersionFlare}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoPrismDispersionFlareExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Prism Dispersion & Lens Flare presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_PRISM_DISPERSION_FLARE_PRESETS.map((preset) => {
                const active = activeVideoPrismDispersionFlarePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-prism-dispersion-flare-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoPrismDispersionFlarePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Prism Dispersion & Lens Flare mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'prism-spectral-edge',
                  'anamorphic-cyan-streak',
                  'golden-caustic-bloom',
                  'rainbow-halo-ghost',
                ] as ReadonlyArray<VideoPrismDispersionFlareMode>
              ).map((modeId) => {
                const active = videoPrismDispersionFlareConfig.mode === modeId;
                return (
                  <Button
                    key={modeId}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-prism-dispersion-flare-mode-${modeId}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitVideoPrismDispersionFlareConfig(
                        {
                          ...videoPrismDispersionFlareConfig,
                          mode: modeId,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoPrismDispersionFlareModeLabel(modeId)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Prism Dispersion (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoPrismDispersionFlareConfig.dispersionPx.toFixed(1)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Chromatic Prism Dispersion (0 to 16 px)"
                  data-testid="video-prism-dispersion-flare-dispersion-slider"
                  min={0}
                  max={16}
                  step={0.5}
                  value={[videoPrismDispersionFlareConfig.dispersionPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoPrismDispersionFlareConfig(
                      {
                        ...videoPrismDispersionFlareConfig,
                        enabled: true,
                        mix: Math.max(70, videoPrismDispersionFlareConfig.mix),
                        dispersionPx: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Flare Threshold (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoPrismDispersionFlareConfig.flareThreshold)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rec.709 Highlight Flare Threshold (40 to 98%)"
                  data-testid="video-prism-dispersion-flare-threshold-slider"
                  min={40}
                  max={98}
                  step={1}
                  value={[videoPrismDispersionFlareConfig.flareThreshold]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoPrismDispersionFlareConfig(
                      {
                        ...videoPrismDispersionFlareConfig,
                        enabled: true,
                        mix: Math.max(70, videoPrismDispersionFlareConfig.mix),
                        flareThreshold: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Anamorphic Streak (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoPrismDispersionFlareConfig.streakIntensity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Streak Intensity (0 to 100%)"
                  data-testid="video-prism-dispersion-flare-streak-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoPrismDispersionFlareConfig.streakIntensity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoPrismDispersionFlareConfig(
                      {
                        ...videoPrismDispersionFlareConfig,
                        enabled: true,
                        mix: Math.max(70, videoPrismDispersionFlareConfig.mix),
                        streakIntensity: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Caustic Glow (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoPrismDispersionFlareConfig.causticGlow)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Spectral Caustic Glow (0 to 100%)"
                  data-testid="video-prism-dispersion-flare-caustic-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoPrismDispersionFlareConfig.causticGlow]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoPrismDispersionFlareConfig(
                      {
                        ...videoPrismDispersionFlareConfig,
                        enabled: true,
                        mix: Math.max(70, videoPrismDispersionFlareConfig.mix),
                        causticGlow: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Flare Angle (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoPrismDispersionFlareConfig.flareAngleDeg >= 0 ? '+' : ''}
                    {Math.round(videoPrismDispersionFlareConfig.flareAngleDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Flare Angle (-45 to +45 degrees)"
                  data-testid="video-prism-dispersion-flare-angle-slider"
                  min={-45}
                  max={45}
                  step={1}
                  value={[videoPrismDispersionFlareConfig.flareAngleDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoPrismDispersionFlareConfig(
                      {
                        ...videoPrismDispersionFlareConfig,
                        enabled: true,
                        mix: Math.max(70, videoPrismDispersionFlareConfig.mix),
                        flareAngleDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoPrismDispersionFlareConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Prism Dispersion & Lens Flare Mix (%)"
                  data-testid="video-prism-dispersion-flare-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoPrismDispersionFlareConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoPrismDispersionFlareConfig(
                      {
                        ...videoPrismDispersionFlareConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-prism-dispersion-flare-status"
              className="text-3xs font-mono"
            >
              {videoPrismDispersionFlareSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-optical-vignette-spotlight-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-optical-vignette-spotlight-toggle"
              aria-expanded={videoOpticalVignetteSpotlightExpanded}
              onClick={() => setVideoOpticalVignetteSpotlightExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoOpticalVignetteSpotlightExpanded ? '▾' : '▸'} Optical Vignette &amp; Spotlight
            </Button>
            <Badge
              variant={
                videoOpticalVignetteSpotlightConfig.enabled &&
                videoOpticalVignetteSpotlightConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoOpticalVignetteSpotlightConfig.enabled &&
                videoOpticalVignetteSpotlightConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-optical-vignette-spotlight-reset"
            onClick={handleResetVideoOpticalVignetteSpotlight}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoOpticalVignetteSpotlightExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Optical Vignette & Spotlight presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS.map((preset) => {
                const active = activeVideoOpticalVignetteSpotlightPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-optical-vignette-spotlight-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoOpticalVignetteSpotlightPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Optical Vignette & Spotlight mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'cinema-cosine-vignette',
                  'anamorphic-oval-falloff',
                  'center-key-spotlight',
                  'edge-soft-feather',
                ] as ReadonlyArray<VideoOpticalVignetteSpotlightMode>
              ).map((modeId) => {
                const active = videoOpticalVignetteSpotlightConfig.mode === modeId;
                return (
                  <Button
                    key={modeId}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-optical-vignette-spotlight-mode-${modeId}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitVideoOpticalVignetteSpotlightConfig(
                        {
                          ...videoOpticalVignetteSpotlightConfig,
                          mode: modeId,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoOpticalVignetteSpotlightModeLabel(modeId)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Vignette Strength (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoOpticalVignetteSpotlightConfig.vignetteStrength >= 0 ? '+' : ''}
                    {Math.round(videoOpticalVignetteSpotlightConfig.vignetteStrength)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Vignette Strength (-100 to +100%)"
                  data-testid="video-optical-vignette-spotlight-strength-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.vignetteStrength]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        vignetteStrength: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Midpoint (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.midpoint)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Vignette Midpoint (10 to 90%)"
                  data-testid="video-optical-vignette-spotlight-midpoint-slider"
                  min={10}
                  max={90}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.midpoint]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        midpoint: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Roundness (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.roundness)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Oval Roundness (20 to 100%)"
                  data-testid="video-optical-vignette-spotlight-roundness-slider"
                  min={20}
                  max={100}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.roundness]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        roundness: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Feather (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.feather)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Falloff Feather (10 to 100%)"
                  data-testid="video-optical-vignette-spotlight-feather-slider"
                  min={10}
                  max={100}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.feather]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        feather: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Edge Softness (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.edgeSoftness)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Edge Softness (0 to 100%)"
                  data-testid="video-optical-vignette-spotlight-softness-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.edgeSoftness]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        edgeSoftness: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Center X (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.centerX)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Spotlight Center X (10 to 90%)"
                  data-testid="video-optical-vignette-spotlight-center-x-slider"
                  min={10}
                  max={90}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.centerX]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        centerX: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Center Y (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.centerY)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Spotlight Center Y (10 to 90%)"
                  data-testid="video-optical-vignette-spotlight-center-y-slider"
                  min={10}
                  max={90}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.centerY]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: true,
                        mix: Math.max(70, videoOpticalVignetteSpotlightConfig.mix),
                        centerY: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalVignetteSpotlightConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Vignette & Spotlight Mix (%)"
                  data-testid="video-optical-vignette-spotlight-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalVignetteSpotlightConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalVignetteSpotlightConfig(
                      {
                        ...videoOpticalVignetteSpotlightConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-optical-vignette-spotlight-status"
              className="text-3xs font-mono"
            >
              {videoOpticalVignetteSpotlightSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-film-gate-weave-flicker-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-film-gate-weave-flicker-toggle"
              aria-expanded={videoFilmGateWeaveFlickerExpanded}
              onClick={() => setVideoFilmGateWeaveFlickerExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoFilmGateWeaveFlickerExpanded ? '▾' : '▸'} Film Gate Weave &amp; Projector
              Flicker
            </Button>
            <Badge
              variant={
                videoFilmGateWeaveFlickerConfig.enabled && videoFilmGateWeaveFlickerConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoFilmGateWeaveFlickerConfig.enabled && videoFilmGateWeaveFlickerConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-film-gate-weave-flicker-reset"
            onClick={handleResetVideoFilmGateWeaveFlicker}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoFilmGateWeaveFlickerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Film Gate Weave & Projector Flicker presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS.map((preset) => {
                const active = activeVideoFilmGateWeaveFlickerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-film-gate-weave-flicker-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectVideoFilmGateWeaveFlickerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Film Gate Weave & Projector Flicker mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'super8-gate-weave',
                  '16mm-projector-flicker',
                  '35mm-subtle-breathe',
                  'archival-reel-jitter',
                ] as ReadonlyArray<VideoFilmGateWeaveFlickerMode>
              ).map((modeId) => {
                const active = videoFilmGateWeaveFlickerConfig.mode === modeId;
                return (
                  <Button
                    key={modeId}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`video-film-gate-weave-flicker-mode-${modeId}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitVideoFilmGateWeaveFlickerConfig(
                        {
                          ...videoFilmGateWeaveFlickerConfig,
                          mode: modeId,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoFilmGateWeaveFlickerModeLabel(modeId)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Weave Amplitude (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoFilmGateWeaveFlickerConfig.weaveAmplitudePx.toFixed(1)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Film Gate Weave Amplitude (0 to 16 px)"
                  data-testid="video-film-gate-weave-flicker-weave-slider"
                  min={0}
                  max={16}
                  step={0.1}
                  value={[videoFilmGateWeaveFlickerConfig.weaveAmplitudePx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoFilmGateWeaveFlickerConfig(
                      {
                        ...videoFilmGateWeaveFlickerConfig,
                        enabled: true,
                        mix: Math.max(70, videoFilmGateWeaveFlickerConfig.mix),
                        weaveAmplitudePx: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Rotation Jitter (deg)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    ±{videoFilmGateWeaveFlickerConfig.rotationJitterDeg.toFixed(2)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Film Gate Rotation Jitter (0 to 2 deg)"
                  data-testid="video-film-gate-weave-flicker-rotation-slider"
                  min={0}
                  max={2}
                  step={0.05}
                  value={[videoFilmGateWeaveFlickerConfig.rotationJitterDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoFilmGateWeaveFlickerConfig(
                      {
                        ...videoFilmGateWeaveFlickerConfig,
                        enabled: true,
                        mix: Math.max(70, videoFilmGateWeaveFlickerConfig.mix),
                        rotationJitterDeg: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Flicker Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoFilmGateWeaveFlickerConfig.flickerDepth)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Projector Flicker Depth (0 to 40%)"
                  data-testid="video-film-gate-weave-flicker-depth-slider"
                  min={0}
                  max={40}
                  step={1}
                  value={[videoFilmGateWeaveFlickerConfig.flickerDepth]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoFilmGateWeaveFlickerConfig(
                      {
                        ...videoFilmGateWeaveFlickerConfig,
                        enabled: true,
                        mix: Math.max(70, videoFilmGateWeaveFlickerConfig.mix),
                        flickerDepth: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Edge Overscan (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoFilmGateWeaveFlickerConfig.edgeOverscan.toFixed(1)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Film Gate Edge Overscan (0 to 10%)"
                  data-testid="video-film-gate-weave-flicker-overscan-slider"
                  min={0}
                  max={10}
                  step={0.5}
                  value={[videoFilmGateWeaveFlickerConfig.edgeOverscan]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoFilmGateWeaveFlickerConfig(
                      {
                        ...videoFilmGateWeaveFlickerConfig,
                        enabled: true,
                        mix: Math.max(70, videoFilmGateWeaveFlickerConfig.mix),
                        edgeOverscan: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Frame Seed (#)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    #{videoFilmGateWeaveFlickerConfig.frameIndex}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Deterministic Frame Index Seed (0 to 240)"
                  data-testid="video-film-gate-weave-flicker-frame-slider"
                  min={0}
                  max={240}
                  step={1}
                  value={[Math.min(240, videoFilmGateWeaveFlickerConfig.frameIndex)]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoFilmGateWeaveFlickerConfig(
                      {
                        ...videoFilmGateWeaveFlickerConfig,
                        enabled: true,
                        mix: Math.max(70, videoFilmGateWeaveFlickerConfig.mix),
                        frameIndex: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoFilmGateWeaveFlickerConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Film Gate Weave & Projector Flicker Mix (%)"
                  data-testid="video-film-gate-weave-flicker-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoFilmGateWeaveFlickerConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoFilmGateWeaveFlickerConfig(
                      {
                        ...videoFilmGateWeaveFlickerConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-film-gate-weave-flicker-status"
              className="text-3xs font-mono"
            >
              {videoFilmGateWeaveFlickerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-lens-breathing-bokeh-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-lens-breathing-bokeh-toggle"
              aria-expanded={videoLensBreathingBokehExpanded}
              onClick={() => setVideoLensBreathingBokehExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoLensBreathingBokehExpanded ? '▾' : '▸'} Anamorphic Lens Breathing &amp; Iris
              Bokeh
            </Button>
            <Badge
              variant={
                videoLensBreathingBokehConfig.enabled && videoLensBreathingBokehConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoLensBreathingBokehConfig.enabled && videoLensBreathingBokehConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-lens-breathing-bokeh-reset"
            onClick={handleResetVideoLensBreathingBokeh}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoLensBreathingBokehExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Anamorphic Lens Breathing & Iris Bokeh presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_LENS_BREATHING_BOKEH_PRESETS.map((preset) => {
                const isActive = activeVideoLensBreathingBokehPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-lens-breathing-bokeh-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoLensBreathingBokehPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Anamorphic Lens Breathing & Iris Bokeh modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'focus-rack-pull',
                  'anamorphic-oval-bokeh',
                  'portrait-iris-falloff',
                  'cinematic-breathing-zoom',
                ] as ReadonlyArray<VideoLensBreathingBokehMode>
              ).map((opticalMode) => {
                const isActive = videoLensBreathingBokehConfig.mode === opticalMode;
                return (
                  <Button
                    key={opticalMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-lens-breathing-bokeh-mode-${opticalMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoLensBreathingBokehConfig(
                        {
                          ...videoLensBreathingBokehConfig,
                          enabled: true,
                          mode: opticalMode,
                          mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                          blurRadiusPx:
                            videoLensBreathingBokehConfig.blurRadiusPx > 0
                              ? videoLensBreathingBokehConfig.blurRadiusPx
                              : 5.5,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoLensBreathingBokehModeLabel(opticalMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Focus Rack Pull (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoLensBreathingBokehConfig.focusPull)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Focus Rack Pull Progression (0 to 100%)"
                  data-testid="video-lens-breathing-bokeh-focus-pull-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoLensBreathingBokehConfig.focusPull]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: true,
                        mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                        focusPull: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Blur Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoLensBreathingBokehConfig.blurRadiusPx.toFixed(1)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Iris Bokeh Blur Radius (0 to 12 px)"
                  data-testid="video-lens-breathing-bokeh-blur-radius-slider"
                  min={0}
                  max={12}
                  step={0.5}
                  value={[videoLensBreathingBokehConfig.blurRadiusPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: true,
                        mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                        blurRadiusPx: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Breathing Zoom (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{videoLensBreathingBokehConfig.breathingZoomPct.toFixed(1)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Lens Breathing Magnification (0 to 12%)"
                  data-testid="video-lens-breathing-bokeh-breathing-zoom-slider"
                  min={0}
                  max={12}
                  step={0.5}
                  value={[videoLensBreathingBokehConfig.breathingZoomPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: true,
                        mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                        breathingZoomPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Anamorphic Oval Ratio (×)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoLensBreathingBokehConfig.anamorphicRatio.toFixed(2)}×
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Oval Bokeh Ratio (1.0 to 2.0x)"
                  data-testid="video-lens-breathing-bokeh-anamorphic-ratio-slider"
                  min={1}
                  max={2}
                  step={0.05}
                  value={[videoLensBreathingBokehConfig.anamorphicRatio]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: true,
                        mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                        anamorphicRatio: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bokeh Highlight Bloom (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoLensBreathingBokehConfig.bokehHighlightBoost)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Specular Bokeh Highlight Bloom (0 to 100%)"
                  data-testid="video-lens-breathing-bokeh-highlight-boost-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoLensBreathingBokehConfig.bokehHighlightBoost]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: true,
                        mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                        bokehHighlightBoost: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Focus Plane Center Y (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoLensBreathingBokehConfig.focusCenterY)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vertical Focus Plane Center (10 to 90%)"
                  data-testid="video-lens-breathing-bokeh-focus-center-slider"
                  min={10}
                  max={90}
                  step={1}
                  value={[videoLensBreathingBokehConfig.focusCenterY]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: true,
                        mix: Math.max(75, videoLensBreathingBokehConfig.mix),
                        focusCenterY: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoLensBreathingBokehConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Lens Breathing & Iris Bokeh Mix (%)"
                  data-testid="video-lens-breathing-bokeh-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoLensBreathingBokehConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoLensBreathingBokehConfig(
                      {
                        ...videoLensBreathingBokehConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-lens-breathing-bokeh-status"
              className="text-3xs font-mono"
            >
              {videoLensBreathingBokehSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-infrared-emulsion-glow-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-infrared-emulsion-glow-toggle"
              aria-expanded={videoInfraredEmulsionGlowExpanded}
              onClick={() => setVideoInfraredEmulsionGlowExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoInfraredEmulsionGlowExpanded ? '▾' : '▸'} Infrared Wood &amp; Emulsion Halation
            </Button>
            <Badge
              variant={
                videoInfraredEmulsionGlowConfig.enabled && videoInfraredEmulsionGlowConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoInfraredEmulsionGlowConfig.enabled && videoInfraredEmulsionGlowConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-infrared-emulsion-glow-reset"
            onClick={handleResetVideoInfraredEmulsionGlow}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoInfraredEmulsionGlowExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Infrared Wood & Emulsion Halation presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_INFRARED_EMULSION_GLOW_PRESETS.map((preset) => {
                const isActive = activeVideoInfraredEmulsionGlowPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-infrared-emulsion-glow-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoInfraredEmulsionGlowPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Infrared Wood & Emulsion Halation modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'aerochrome-infrared',
                  'bw-ir-720nm-wood',
                  'red-emulsion-halation',
                  'golden-dream-bloom',
                ] as ReadonlyArray<VideoInfraredEmulsionGlowMode>
              ).map((emulsionMode) => {
                const isActive = videoInfraredEmulsionGlowConfig.mode === emulsionMode;
                return (
                  <Button
                    key={emulsionMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-infrared-emulsion-glow-mode-${emulsionMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoInfraredEmulsionGlowConfig(
                        {
                          ...videoInfraredEmulsionGlowConfig,
                          enabled: true,
                          mode: emulsionMode,
                          mix: Math.max(80, videoInfraredEmulsionGlowConfig.mix),
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoInfraredEmulsionGlowModeLabel(emulsionMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Foliage IR Boost (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoInfraredEmulsionGlowConfig.foliageIrBoost)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Infrared Foliage Boost (%)"
                  data-testid="video-infrared-emulsion-glow-foliage-ir-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.foliageIrBoost]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: true,
                        mix: Math.max(75, videoInfraredEmulsionGlowConfig.mix),
                        foliageIrBoost: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sky Darken (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoInfraredEmulsionGlowConfig.skyDarken)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Infrared Sky Darken (%)"
                  data-testid="video-infrared-emulsion-glow-sky-darken-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.skyDarken]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: true,
                        mix: Math.max(75, videoInfraredEmulsionGlowConfig.mix),
                        skyDarken: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Halation Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoInfraredEmulsionGlowConfig.halationIntensity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Emulsion Halation Intensity (%)"
                  data-testid="video-infrared-emulsion-glow-halation-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.halationIntensity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: true,
                        mix: Math.max(75, videoInfraredEmulsionGlowConfig.mix),
                        halationIntensity: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Halation Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoInfraredEmulsionGlowConfig.halationRadiusPx)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Emulsion Halation Radius (px)"
                  data-testid="video-infrared-emulsion-glow-halation-radius-slider"
                  min={1}
                  max={16}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.halationRadiusPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: true,
                        mix: Math.max(75, videoInfraredEmulsionGlowConfig.mix),
                        halationRadiusPx: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Threshold (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoInfraredEmulsionGlowConfig.highlightThreshold)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Emulsion Highlight Threshold (%)"
                  data-testid="video-infrared-emulsion-glow-highlight-threshold-slider"
                  min={50}
                  max={98}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.highlightThreshold]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: true,
                        mix: Math.max(75, videoInfraredEmulsionGlowConfig.mix),
                        highlightThreshold: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Warmth Shift
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoInfraredEmulsionGlowConfig.warmthShift > 0 ? '+' : ''}
                    {Math.round(videoInfraredEmulsionGlowConfig.warmthShift)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Emulsion Warmth Shift"
                  data-testid="video-infrared-emulsion-glow-warmth-shift-slider"
                  min={-50}
                  max={50}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.warmthShift]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: true,
                        mix: Math.max(75, videoInfraredEmulsionGlowConfig.mix),
                        warmthShift: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoInfraredEmulsionGlowConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Infrared Wood & Emulsion Halation Mix (%)"
                  data-testid="video-infrared-emulsion-glow-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoInfraredEmulsionGlowConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoInfraredEmulsionGlowConfig(
                      {
                        ...videoInfraredEmulsionGlowConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-infrared-emulsion-glow-status"
              className="text-3xs font-mono"
            >
              {videoInfraredEmulsionGlowSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-anamorphic-desqueeze-matte-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-anamorphic-desqueeze-matte-toggle"
              aria-expanded={videoAnamorphicDesqueezeMatteExpanded}
              onClick={() => setVideoAnamorphicDesqueezeMatteExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoAnamorphicDesqueezeMatteExpanded ? '▾' : '▸'} Anamorphic De-Squeeze &amp; Cinema
              Matte
            </Button>
            <Badge
              variant={
                videoAnamorphicDesqueezeMatteConfig.enabled &&
                videoAnamorphicDesqueezeMatteConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoAnamorphicDesqueezeMatteConfig.enabled &&
                videoAnamorphicDesqueezeMatteConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-anamorphic-desqueeze-matte-reset"
            onClick={handleResetVideoAnamorphicDesqueezeMatte}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoAnamorphicDesqueezeMatteExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Anamorphic De-Squeeze & Cinema Matte presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS.map((preset) => {
                const isActive = activeVideoAnamorphicDesqueezeMattePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-anamorphic-desqueeze-matte-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoAnamorphicDesqueezeMattePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Anamorphic De-Squeeze & Cinema Matte modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {(
                [
                  'anamorphic-133x',
                  'anamorphic-15x',
                  'anamorphic-2x-scope',
                  'cinema-matte-crop',
                ] as ReadonlyArray<VideoAnamorphicDesqueezeMatteMode>
              ).map((anamorphicMode) => {
                const isActive = videoAnamorphicDesqueezeMatteConfig.mode === anamorphicMode;
                return (
                  <Button
                    key={anamorphicMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-anamorphic-desqueeze-matte-mode-${anamorphicMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoAnamorphicDesqueezeMatteConfig(
                        {
                          ...videoAnamorphicDesqueezeMatteConfig,
                          enabled: true,
                          mode: anamorphicMode,
                          squeezeRatio:
                            anamorphicMode === 'anamorphic-133x'
                              ? 1.33
                              : anamorphicMode === 'anamorphic-15x'
                                ? 1.5
                                : anamorphicMode === 'anamorphic-2x-scope'
                                  ? 2.0
                                  : 1.0,
                          mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoAnamorphicDesqueezeMatteModeLabel(anamorphicMode)}
                  </Button>
                );
              })}
              <Button
                type="button"
                size="sm"
                variant={videoAnamorphicDesqueezeMatteConfig.showSafeGuides ? 'secondary' : 'outline'}
                data-testid="video-anamorphic-desqueeze-matte-safe-guides-toggle"
                aria-pressed={videoAnamorphicDesqueezeMatteConfig.showSafeGuides}
                onClick={() =>
                  commitVideoAnamorphicDesqueezeMatteConfig(
                    {
                      ...videoAnamorphicDesqueezeMatteConfig,
                      enabled: true,
                      mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                      showSafeGuides: !videoAnamorphicDesqueezeMatteConfig.showSafeGuides,
                    },
                    null,
                  )
                }
                className="h-6 px-2 text-3xs"
              >
                Safe Guides
              </Button>
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Squeeze Ratio (x)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoAnamorphicDesqueezeMatteConfig.squeezeRatio.toFixed(2)}x
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Squeeze Ratio (x)"
                  data-testid="video-anamorphic-desqueeze-matte-squeeze-ratio-slider"
                  min={1.0}
                  max={2.2}
                  step={0.01}
                  value={[videoAnamorphicDesqueezeMatteConfig.squeezeRatio]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: true,
                        mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        squeezeRatio: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Target Aspect (:1)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoAnamorphicDesqueezeMatteConfig.targetAspect.toFixed(2)}:1
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cinema Target Aspect Ratio"
                  data-testid="video-anamorphic-desqueeze-matte-target-aspect-slider"
                  min={1.33}
                  max={2.76}
                  step={0.01}
                  value={[videoAnamorphicDesqueezeMatteConfig.targetAspect]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: true,
                        mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        targetAspect: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Pan X (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoAnamorphicDesqueezeMatteConfig.panX > 0 ? '+' : ''}
                    {Math.round(videoAnamorphicDesqueezeMatteConfig.panX)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Framing Pan X (%)"
                  data-testid="video-anamorphic-desqueeze-matte-pan-x-slider"
                  min={-50}
                  max={50}
                  step={1}
                  value={[videoAnamorphicDesqueezeMatteConfig.panX]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: true,
                        mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        panX: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Pan Y (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoAnamorphicDesqueezeMatteConfig.panY > 0 ? '+' : ''}
                    {Math.round(videoAnamorphicDesqueezeMatteConfig.panY)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Framing Pan Y (%)"
                  data-testid="video-anamorphic-desqueeze-matte-pan-y-slider"
                  min={-50}
                  max={50}
                  step={1}
                  value={[videoAnamorphicDesqueezeMatteConfig.panY]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: true,
                        mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        panY: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Matte Opacity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicDesqueezeMatteConfig.matteOpacity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cinema Matte Opacity (%)"
                  data-testid="video-anamorphic-desqueeze-matte-opacity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoAnamorphicDesqueezeMatteConfig.matteOpacity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: true,
                        mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        matteOpacity: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Matte Softness (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicDesqueezeMatteConfig.matteSoftnessPx)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cinema Matte Softness (px)"
                  data-testid="video-anamorphic-desqueeze-matte-softness-slider"
                  min={0}
                  max={16}
                  step={1}
                  value={[videoAnamorphicDesqueezeMatteConfig.matteSoftnessPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: true,
                        mix: Math.max(100, videoAnamorphicDesqueezeMatteConfig.mix),
                        matteSoftnessPx: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicDesqueezeMatteConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic De-Squeeze & Cinema Matte Mix (%)"
                  data-testid="video-anamorphic-desqueeze-matte-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoAnamorphicDesqueezeMatteConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicDesqueezeMatteConfig(
                      {
                        ...videoAnamorphicDesqueezeMatteConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-anamorphic-desqueeze-matte-status"
              className="text-3xs font-mono"
            >
              {videoAnamorphicDesqueezeMatteSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-cross-process-slide-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-cross-process-slide-toggle"
              aria-expanded={videoCrossProcessSlideExpanded}
              onClick={() => setVideoCrossProcessSlideExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoCrossProcessSlideExpanded ? '▾' : '▸'} Film Bleach-Bypass &amp; Cross-Process
              Slide
            </Button>
            <Badge
              variant={
                videoCrossProcessSlideConfig.enabled && videoCrossProcessSlideConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoCrossProcessSlideConfig.enabled && videoCrossProcessSlideConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-cross-process-slide-reset"
            onClick={handleResetVideoCrossProcessSlide}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoCrossProcessSlideExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Film Bleach-Bypass & Cross-Process Slide presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_CROSS_PROCESS_SLIDE_PRESETS.map((preset) => {
                const isActive = activeVideoCrossProcessSlidePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-cross-process-slide-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoCrossProcessSlidePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Film Bleach-Bypass & Cross-Process Slide modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_CROSS_PROCESS_SLIDE_MODES.map((slideMode: VideoCrossProcessSlideMode) => {
                const isActive = videoCrossProcessSlideConfig.mode === slideMode;
                return (
                  <Button
                    key={slideMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-cross-process-slide-mode-${slideMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoCrossProcessSlideConfig(
                        {
                          ...videoCrossProcessSlideConfig,
                          enabled: true,
                          mode: slideMode,
                          mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoCrossProcessSlideModeLabel(slideMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bleach Strength (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCrossProcessSlideConfig.bleachStrength)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Bleach Strength (%)"
                  data-testid="video-cross-process-slide-bleach-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCrossProcessSlideConfig.bleachStrength]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: true,
                        mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        bleachStrength: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Shadow Silver Density (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCrossProcessSlideConfig.shadowSilverDensity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Shadow Silver Density (%)"
                  data-testid="video-cross-process-slide-silver-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCrossProcessSlideConfig.shadowSilverDensity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: true,
                        mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        shadowSilverDensity: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Cross-Process Shift (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCrossProcessSlideConfig.crossProcessShift)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cross-Process Shift (%)"
                  data-testid="video-cross-process-slide-shift-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCrossProcessSlideConfig.crossProcessShift]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: true,
                        mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        crossProcessShift: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Emulsion Saturation (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCrossProcessSlideConfig.emulsionSaturation)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Emulsion Saturation (%)"
                  data-testid="video-cross-process-slide-saturation-slider"
                  min={0}
                  max={200}
                  step={1}
                  value={[videoCrossProcessSlideConfig.emulsionSaturation]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: true,
                        mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        emulsionSaturation: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tonal Split-Balance
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoCrossProcessSlideConfig.splitBalance > 0 ? '+' : ''}
                    {Math.round(videoCrossProcessSlideConfig.splitBalance)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tonal Split-Balance"
                  data-testid="video-cross-process-slide-split-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={[videoCrossProcessSlideConfig.splitBalance]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: true,
                        mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        splitBalance: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Roll-Off (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCrossProcessSlideConfig.highlightRolloff)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Highlight Roll-Off (%)"
                  data-testid="video-cross-process-slide-rolloff-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCrossProcessSlideConfig.highlightRolloff]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: true,
                        mix: Math.max(85, videoCrossProcessSlideConfig.mix),
                        highlightRolloff: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoCrossProcessSlideConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Film Bleach-Bypass & Cross-Process Mix (%)"
                  data-testid="video-cross-process-slide-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoCrossProcessSlideConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoCrossProcessSlideConfig(
                      {
                        ...videoCrossProcessSlideConfig,
                        enabled: value > 0,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-cross-process-slide-status"
              className="text-3xs font-mono"
            >
              {videoCrossProcessSlideSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-optical-diffusion-glow-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-optical-diffusion-glow-toggle"
              aria-expanded={videoOpticalDiffusionGlowExpanded}
              onClick={() => setVideoOpticalDiffusionGlowExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoOpticalDiffusionGlowExpanded ? '▾' : '▸'} Optical Diffusion Glow &amp; Black
              Pro-Mist
            </Button>
            <Badge
              variant={
                videoOpticalDiffusionGlowConfig.enabled &&
                videoOpticalDiffusionGlowConfig.mix > 0 &&
                videoOpticalDiffusionGlowConfig.diffusionStrength > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                videoOpticalDiffusionGlowConfig.enabled &&
                videoOpticalDiffusionGlowConfig.mix > 0 &&
                videoOpticalDiffusionGlowConfig.diffusionStrength > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-optical-diffusion-glow-reset"
            onClick={handleResetVideoOpticalDiffusionGlow}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoOpticalDiffusionGlowExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Optical Diffusion Glow & Black Pro-Mist presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS.map((preset) => {
                const isActive = activeVideoOpticalDiffusionGlowPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-optical-diffusion-glow-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoOpticalDiffusionGlowPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Optical Diffusion Glow & Black Pro-Mist modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_OPTICAL_DIFFUSION_GLOW_MODES.map(
                (diffusionMode: VideoOpticalDiffusionGlowMode) => {
                  const isActive = videoOpticalDiffusionGlowConfig.mode === diffusionMode;
                  return (
                    <Button
                      key={diffusionMode}
                      type="button"
                      size="sm"
                      variant={isActive ? 'secondary' : 'ghost'}
                      data-testid={`video-optical-diffusion-glow-mode-${diffusionMode}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        commitVideoOpticalDiffusionGlowConfig(
                          {
                            ...videoOpticalDiffusionGlowConfig,
                            enabled: true,
                            mode: diffusionMode,
                            diffusionStrength: Math.max(
                              45,
                              videoOpticalDiffusionGlowConfig.diffusionStrength,
                            ),
                            mix: Math.max(85, videoOpticalDiffusionGlowConfig.mix),
                          },
                          null,
                        )
                      }
                      className="h-6 px-2 text-3xs"
                    >
                      {getVideoOpticalDiffusionGlowModeLabel(diffusionMode)}
                    </Button>
                  );
                },
              )}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Diffusion Strength (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.diffusionStrength)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Diffusion Strength (%)"
                  data-testid="video-optical-diffusion-glow-strength-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.diffusionStrength]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: value > 0,
                        diffusionStrength: value,
                        mix: value > 0 ? Math.max(85, videoOpticalDiffusionGlowConfig.mix) : 0,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Threshold (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.highlightThreshold)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Highlight Threshold (%)"
                  data-testid="video-optical-diffusion-glow-threshold-slider"
                  min={40}
                  max={98}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.highlightThreshold]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: true,
                        diffusionStrength: Math.max(
                          45,
                          videoOpticalDiffusionGlowConfig.diffusionStrength,
                        ),
                        mix: Math.max(85, videoOpticalDiffusionGlowConfig.mix),
                        highlightThreshold: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bloom Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.bloomRadiusPx)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Bloom Radius (px)"
                  data-testid="video-optical-diffusion-glow-radius-slider"
                  min={1}
                  max={24}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.bloomRadiusPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: true,
                        diffusionStrength: Math.max(
                          45,
                          videoOpticalDiffusionGlowConfig.diffusionStrength,
                        ),
                        mix: Math.max(85, videoOpticalDiffusionGlowConfig.mix),
                        bloomRadiusPx: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Halation Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.halationWarmth)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Halation Warmth (%)"
                  data-testid="video-optical-diffusion-glow-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.halationWarmth]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: true,
                        diffusionStrength: Math.max(
                          45,
                          videoOpticalDiffusionGlowConfig.diffusionStrength,
                        ),
                        mix: Math.max(85, videoOpticalDiffusionGlowConfig.mix),
                        halationWarmth: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Contrast Preserve (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.contrastPreserve)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Contrast Preserve (%)"
                  data-testid="video-optical-diffusion-glow-contrast-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.contrastPreserve]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: true,
                        diffusionStrength: Math.max(
                          45,
                          videoOpticalDiffusionGlowConfig.diffusionStrength,
                        ),
                        mix: Math.max(85, videoOpticalDiffusionGlowConfig.mix),
                        contrastPreserve: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Shadow Lift (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.shadowLift)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Shadow Lift (%)"
                  data-testid="video-optical-diffusion-glow-shadow-slider"
                  min={0}
                  max={40}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.shadowLift]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: true,
                        diffusionStrength: Math.max(
                          45,
                          videoOpticalDiffusionGlowConfig.diffusionStrength,
                        ),
                        mix: Math.max(85, videoOpticalDiffusionGlowConfig.mix),
                        shadowLift: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalDiffusionGlowConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Diffusion Glow Mix (%)"
                  data-testid="video-optical-diffusion-glow-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalDiffusionGlowConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalDiffusionGlowConfig(
                      {
                        ...videoOpticalDiffusionGlowConfig,
                        enabled: value > 0,
                        diffusionStrength:
                          value > 0
                            ? Math.max(45, videoOpticalDiffusionGlowConfig.diffusionStrength)
                            : videoOpticalDiffusionGlowConfig.diffusionStrength,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-optical-diffusion-glow-status"
              className="text-3xs font-mono"
            >
              {videoOpticalDiffusionGlowSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-anamorphic-optics-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-anamorphic-optics-toggle"
              aria-expanded={videoAnamorphicOpticsExpanded}
              onClick={() => setVideoAnamorphicOpticsExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoAnamorphicOpticsExpanded ? '▾' : '▸'} Anamorphic Streak Flare &amp; Oval Bokeh
            </Button>
            <Badge
              variant={
                !isVideoAnamorphicOpticsBypassed(videoAnamorphicOpticsConfig)
                  ? 'success'
                  : 'neutral'
              }
              label={
                !isVideoAnamorphicOpticsBypassed(videoAnamorphicOpticsConfig)
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-anamorphic-optics-reset"
            onClick={handleResetVideoAnamorphicOptics}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoAnamorphicOpticsExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Anamorphic Streak Flare & Oval Bokeh presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_ANAMORPHIC_OPTICS_PRESETS.map((preset) => {
                const isActive = activeVideoAnamorphicOpticsPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-anamorphic-optics-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoAnamorphicOpticsPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Anamorphic Streak Flare & Oval Bokeh modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_ANAMORPHIC_OPTICS_MODES.map((opticsMode: VideoAnamorphicOpticsMode) => {
                const isActive = videoAnamorphicOpticsConfig.mode === opticsMode;
                return (
                  <Button
                    key={opticsMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-anamorphic-optics-mode-${opticsMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoAnamorphicOpticsConfig(
                        {
                          ...videoAnamorphicOpticsConfig,
                          enabled: true,
                          mode: opticsMode,
                          streakIntensity:
                            videoAnamorphicOpticsConfig.streakIntensity > 0
                              ? videoAnamorphicOpticsConfig.streakIntensity
                              : 64,
                          mix:
                            videoAnamorphicOpticsConfig.mix > 0
                              ? videoAnamorphicOpticsConfig.mix
                              : 95,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoAnamorphicOpticsModeLabel(opticsMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Streak Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicOpticsConfig.streakIntensity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Streak Intensity (%)"
                  data-testid="video-anamorphic-optics-streak-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoAnamorphicOpticsConfig.streakIntensity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: true,
                        streakIntensity: value,
                        mix: Math.max(85, videoAnamorphicOpticsConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Streak Threshold
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicOpticsConfig.streakThreshold)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Streak Threshold"
                  data-testid="video-anamorphic-optics-streak-threshold-slider"
                  min={140}
                  max={250}
                  step={1}
                  value={[videoAnamorphicOpticsConfig.streakThreshold]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: true,
                        streakThreshold: value,
                        streakIntensity: Math.max(45, videoAnamorphicOpticsConfig.streakIntensity),
                        mix: Math.max(85, videoAnamorphicOpticsConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Streak Length (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicOpticsConfig.streakLength)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Streak Length (%)"
                  data-testid="video-anamorphic-optics-streak-length-slider"
                  min={10}
                  max={100}
                  step={1}
                  value={[videoAnamorphicOpticsConfig.streakLength]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: true,
                        streakLength: value,
                        streakIntensity: Math.max(45, videoAnamorphicOpticsConfig.streakIntensity),
                        mix: Math.max(85, videoAnamorphicOpticsConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Oval Bokeh Blur (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicOpticsConfig.ovalBokehBlur)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Oval Bokeh Blur (%)"
                  data-testid="video-anamorphic-optics-oval-bokeh-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoAnamorphicOpticsConfig.ovalBokehBlur]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: true,
                        ovalBokehBlur: value,
                        mix: Math.max(85, videoAnamorphicOpticsConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Edge Chromatic Shift (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoAnamorphicOpticsConfig.edgeChromaticShift.toFixed(1)}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Edge Chromatic Shift (px)"
                  data-testid="video-anamorphic-optics-chromatic-shift-slider"
                  min={0}
                  max={12}
                  step={0.5}
                  value={[videoAnamorphicOpticsConfig.edgeChromaticShift]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: true,
                        edgeChromaticShift: value,
                        mix: Math.max(85, videoAnamorphicOpticsConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Squeeze Ratio (x)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoAnamorphicOpticsConfig.squeezeRatio.toFixed(2)}x
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Squeeze Ratio (x)"
                  data-testid="video-anamorphic-optics-squeeze-ratio-slider"
                  min={1.33}
                  max={2.0}
                  step={0.01}
                  value={[videoAnamorphicOpticsConfig.squeezeRatio]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: true,
                        squeezeRatio: value,
                        mix: Math.max(85, videoAnamorphicOpticsConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoAnamorphicOpticsConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Optics Mix (%)"
                  data-testid="video-anamorphic-optics-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoAnamorphicOpticsConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoAnamorphicOpticsConfig(
                      {
                        ...videoAnamorphicOpticsConfig,
                        enabled: value > 0,
                        streakIntensity:
                          value > 0 &&
                          videoAnamorphicOpticsConfig.streakIntensity <= 0 &&
                          videoAnamorphicOpticsConfig.ovalBokehBlur <= 0 &&
                          videoAnamorphicOpticsConfig.edgeChromaticShift <= 0
                            ? 55
                            : videoAnamorphicOpticsConfig.streakIntensity,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-anamorphic-optics-status"
              className="text-3xs font-mono"
            >
              {videoAnamorphicOpticsSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-debanding-dither-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-debanding-dither-toggle"
              aria-expanded={videoDebandingDitherExpanded}
              onClick={() => setVideoDebandingDitherExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoDebandingDitherExpanded ? '▾' : '▸'} 10-Bit Gradient Debanding &amp; Blue-Noise Dither
            </Button>
            <Badge
              variant={
                !isVideoDebandingDitherBypassed(videoDebandingDitherConfig)
                  ? 'success'
                  : 'neutral'
              }
              label={
                !isVideoDebandingDitherBypassed(videoDebandingDitherConfig)
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-debanding-dither-reset"
            onClick={handleResetVideoDebandingDither}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoDebandingDitherExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="10-Bit Gradient Debanding & Blue-Noise Dither presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_DEBANDING_DITHER_PRESETS.map((preset) => {
                const isActive = activeVideoDebandingDitherPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-debanding-dither-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoDebandingDitherPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="10-Bit Gradient Debanding & Blue-Noise Dither modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_DEBANDING_DITHER_MODES.map((debandMode: VideoDebandingDitherMode) => {
                const isActive = videoDebandingDitherConfig.mode === debandMode;
                return (
                  <Button
                    key={debandMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-debanding-dither-mode-${debandMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoDebandingDitherConfig(
                        {
                          ...videoDebandingDitherConfig,
                          enabled: true,
                          mode: debandMode,
                          debandThreshold:
                            videoDebandingDitherConfig.debandThreshold > 0
                              ? videoDebandingDitherConfig.debandThreshold
                              : 18,
                          mixPct:
                            videoDebandingDitherConfig.mixPct > 0
                              ? videoDebandingDitherConfig.mixPct
                              : 95,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoDebandingDitherModeLabel(debandMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Deband Threshold
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDebandingDitherConfig.debandThreshold)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Deband Threshold"
                  data-testid="video-debanding-dither-threshold-slider"
                  min={0}
                  max={64}
                  step={1}
                  value={[videoDebandingDitherConfig.debandThreshold]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDebandingDitherConfig(
                      {
                        ...videoDebandingDitherConfig,
                        enabled: true,
                        debandThreshold: value,
                        mixPct: Math.max(85, videoDebandingDitherConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sample Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoDebandingDitherConfig.sampleRadiusPx}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Deband Sample Radius (px)"
                  data-testid="video-debanding-dither-radius-slider"
                  min={4}
                  max={32}
                  step={1}
                  value={[videoDebandingDitherConfig.sampleRadiusPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDebandingDitherConfig(
                      {
                        ...videoDebandingDitherConfig,
                        enabled: true,
                        sampleRadiusPx: value,
                        mixPct: Math.max(85, videoDebandingDitherConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Detail Protect (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDebandingDitherConfig.detailProtectPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Gradient Detail Protect (%)"
                  data-testid="video-debanding-dither-detail-protect-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDebandingDitherConfig.detailProtectPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDebandingDitherConfig(
                      {
                        ...videoDebandingDitherConfig,
                        enabled: true,
                        detailProtectPct: value,
                        mixPct: Math.max(85, videoDebandingDitherConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Blue-Noise Dither (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDebandingDitherConfig.ditherStrengthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Blue-Noise Dither Strength (%)"
                  data-testid="video-debanding-dither-dither-strength-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDebandingDitherConfig.ditherStrengthPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDebandingDitherConfig(
                      {
                        ...videoDebandingDitherConfig,
                        enabled: true,
                        ditherStrengthPct: value,
                        mixPct: Math.max(85, videoDebandingDitherConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    4:2:0 Chroma Edge Repair (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDebandingDitherConfig.chromaEdgeRepairPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="4:2:0 Chroma Edge Repair (%)"
                  data-testid="video-debanding-dither-chroma-repair-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDebandingDitherConfig.chromaEdgeRepairPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDebandingDitherConfig(
                      {
                        ...videoDebandingDitherConfig,
                        enabled: true,
                        chromaEdgeRepairPct: value,
                        mixPct: Math.max(85, videoDebandingDitherConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDebandingDitherConfig.mixPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Debanding & Dither Mix (%)"
                  data-testid="video-debanding-dither-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDebandingDitherConfig.mixPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDebandingDitherConfig(
                      {
                        ...videoDebandingDitherConfig,
                        enabled: value > 0,
                        debandThreshold:
                          value > 0 &&
                          videoDebandingDitherConfig.debandThreshold <= 0 &&
                          videoDebandingDitherConfig.ditherStrengthPct <= 0 &&
                          videoDebandingDitherConfig.chromaEdgeRepairPct <= 0
                            ? 18
                            : videoDebandingDitherConfig.debandThreshold,
                        mixPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-debanding-dither-status"
              className="text-3xs font-mono"
            >
              {videoDebandingDitherSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-technicolor-dye-transfer-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-technicolor-dye-transfer-toggle"
              aria-expanded={videoTechnicolorDyeTransferExpanded}
              onClick={() => setVideoTechnicolorDyeTransferExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoTechnicolorDyeTransferExpanded ? '▾' : '▸'} 3-Strip Technicolor &amp; Print Halation
            </Button>
            <Badge
              variant={
                !isVideoTechnicolorDyeTransferBypassed(videoTechnicolorDyeTransferConfig)
                  ? 'success'
                  : 'neutral'
              }
              label={
                !isVideoTechnicolorDyeTransferBypassed(videoTechnicolorDyeTransferConfig)
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-technicolor-dye-transfer-reset"
            onClick={handleResetVideoTechnicolorDyeTransfer}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoTechnicolorDyeTransferExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="3-Strip Technicolor & Print Halation presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS.map((preset) => {
                const isActive = activeVideoTechnicolorDyeTransferPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-technicolor-dye-transfer-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoTechnicolorDyeTransferPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="3-Strip Technicolor & Print Halation modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_TECHNICOLOR_DYE_TRANSFER_MODES.map(
                (techMode: VideoTechnicolorDyeTransferMode) => {
                  const isActive = videoTechnicolorDyeTransferConfig.mode === techMode;
                  return (
                    <Button
                      key={techMode}
                      type="button"
                      size="sm"
                      variant={isActive ? 'secondary' : 'ghost'}
                      data-testid={`video-technicolor-dye-transfer-mode-${techMode}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        commitVideoTechnicolorDyeTransferConfig(
                          {
                            ...videoTechnicolorDyeTransferConfig,
                            enabled: true,
                            mode: techMode,
                            cyanDyeDensityPct:
                              videoTechnicolorDyeTransferConfig.cyanDyeDensityPct > 0
                                ? videoTechnicolorDyeTransferConfig.cyanDyeDensityPct
                                : 28,
                            mixPct:
                              videoTechnicolorDyeTransferConfig.mixPct > 0
                                ? videoTechnicolorDyeTransferConfig.mixPct
                                : 92,
                          },
                          null,
                        )
                      }
                      className="h-6 px-2 text-3xs"
                    >
                      {getVideoTechnicolorDyeTransferModeLabel(techMode)}
                    </Button>
                  );
                },
              )}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Cyan Dye Density (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.cyanDyeDensityPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cyan Dye Density (%)"
                  data-testid="video-technicolor-dye-transfer-cyan-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.cyanDyeDensityPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        cyanDyeDensityPct: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Magenta Dye Density (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.magentaDyeDensityPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Magenta Dye Density (%)"
                  data-testid="video-technicolor-dye-transfer-magenta-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.magentaDyeDensityPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        magentaDyeDensityPct: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Yellow Dye Density (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.yellowDyeDensityPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Yellow Dye Density (%)"
                  data-testid="video-technicolor-dye-transfer-yellow-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.yellowDyeDensityPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        yellowDyeDensityPct: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bleach Bypass Silver (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.bleachBypassSilverPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Bleach Bypass Silver Retention (%)"
                  data-testid="video-technicolor-dye-transfer-silver-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.bleachBypassSilverPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        bleachBypassSilverPct: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Film Gamma
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoTechnicolorDyeTransferConfig.filmGamma.toFixed(2)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Print Film Gamma"
                  data-testid="video-technicolor-dye-transfer-gamma-slider"
                  min={0.6}
                  max={2.4}
                  step={0.02}
                  value={[videoTechnicolorDyeTransferConfig.filmGamma]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        filmGamma: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Cineon Shoulder Softness (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.shoulderKneeSoftnessPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cineon Shoulder Softness (%)"
                  data-testid="video-technicolor-dye-transfer-shoulder-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.shoulderKneeSoftnessPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        shoulderKneeSoftnessPct: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Halation Intensity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.halationIntensityPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Highlight Halation Intensity (%)"
                  data-testid="video-technicolor-dye-transfer-halation-intensity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.halationIntensityPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        halationIntensityPct: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Halation Radius (px)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoTechnicolorDyeTransferConfig.halationRadiusPx}px
                  </Text>
                </HStack>
                <Slider
                  aria-label="Highlight Halation Radius (px)"
                  data-testid="video-technicolor-dye-transfer-halation-radius-slider"
                  min={1}
                  max={16}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.halationRadiusPx]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: true,
                        halationRadiusPx: value,
                        mixPct: Math.max(85, videoTechnicolorDyeTransferConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoTechnicolorDyeTransferConfig.mixPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="3-Strip Technicolor & Halation Mix (%)"
                  data-testid="video-technicolor-dye-transfer-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoTechnicolorDyeTransferConfig.mixPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoTechnicolorDyeTransferConfig(
                      {
                        ...videoTechnicolorDyeTransferConfig,
                        enabled: value > 0,
                        cyanDyeDensityPct:
                          value > 0 &&
                          videoTechnicolorDyeTransferConfig.cyanDyeDensityPct <= 0 &&
                          videoTechnicolorDyeTransferConfig.magentaDyeDensityPct <= 0 &&
                          videoTechnicolorDyeTransferConfig.yellowDyeDensityPct <= 0 &&
                          videoTechnicolorDyeTransferConfig.halationIntensityPct <= 0 &&
                          videoTechnicolorDyeTransferConfig.bleachBypassSilverPct <= 0
                            ? 28
                            : videoTechnicolorDyeTransferConfig.cyanDyeDensityPct,
                        mixPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-technicolor-dye-transfer-status"
              className="text-3xs font-mono"
            >
              {videoTechnicolorDyeTransferSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-split-diopter-focus-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-split-diopter-focus-toggle"
              aria-expanded={videoSplitDiopterFocusExpanded}
              onClick={() => setVideoSplitDiopterFocusExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoSplitDiopterFocusExpanded ? '▾' : '▸'} Split-Field Diopter &amp; Tilt-Plane Bokeh
            </Button>
            <Badge
              variant={
                !isVideoSplitDiopterBypassed(videoSplitDiopterFocusConfig) ? 'success' : 'neutral'
              }
              label={
                !isVideoSplitDiopterBypassed(videoSplitDiopterFocusConfig) ? 'Active' : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-split-diopter-focus-reset"
            onClick={handleResetVideoSplitDiopterFocus}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoSplitDiopterFocusExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Split-Field Diopter & Tilt-Plane Bokeh presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SPLIT_DIOPTER_PRESETS.map((preset) => {
                const isActive = activeVideoSplitDiopterPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-split-diopter-focus-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoSplitDiopterPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Split-Field Diopter & Tilt-Plane Bokeh modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_SPLIT_DIOPTER_MODES.map((diopterMode: VideoSplitDiopterMode) => {
                const isActive = videoSplitDiopterFocusConfig.mode === diopterMode;
                return (
                  <Button
                    key={diopterMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-split-diopter-focus-mode-${diopterMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoSplitDiopterFocusConfig(
                        {
                          ...videoSplitDiopterFocusConfig,
                          enabled: true,
                          mode: diopterMode,
                          nearDiopterPower:
                            videoSplitDiopterFocusConfig.nearDiopterPower > 0
                              ? videoSplitDiopterFocusConfig.nearDiopterPower
                              : 2.0,
                          mixPct:
                            videoSplitDiopterFocusConfig.mixPct > 0
                              ? videoSplitDiopterFocusConfig.mixPct
                              : 92,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoSplitDiopterModeLabel(diopterMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Split Position (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.splitPositionPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Split Position (%)"
                  data-testid="video-split-diopter-focus-split-position-slider"
                  min={10}
                  max={90}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.splitPositionPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        splitPositionPct: value,
                        nearDiopterPower:
                          videoSplitDiopterFocusConfig.nearDiopterPower > 0
                            ? videoSplitDiopterFocusConfig.nearDiopterPower
                            : 2.0,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Seam Feather (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.seamFeatherPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Seam Feather (%)"
                  data-testid="video-split-diopter-focus-seam-feather-slider"
                  min={2}
                  max={35}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.seamFeatherPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        seamFeatherPct: value,
                        nearDiopterPower:
                          videoSplitDiopterFocusConfig.nearDiopterPower > 0
                            ? videoSplitDiopterFocusConfig.nearDiopterPower
                            : 2.0,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Near Diopter Power (D)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{videoSplitDiopterFocusConfig.nearDiopterPower.toFixed(1)}D
                  </Text>
                </HStack>
                <Slider
                  aria-label="Near Diopter Power (D)"
                  data-testid="video-split-diopter-focus-diopter-power-slider"
                  min={0}
                  max={4}
                  step={0.1}
                  value={[videoSplitDiopterFocusConfig.nearDiopterPower]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        nearDiopterPower: value,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Far Focus Retention (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.farFocusRetentionPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Far Focus Retention (%)"
                  data-testid="video-split-diopter-focus-far-retention-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.farFocusRetentionPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        farFocusRetentionPct: value,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tilt-Plane Falloff (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.falloffGradientPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tilt-Plane Falloff Gradient (%)"
                  data-testid="video-split-diopter-focus-falloff-slider"
                  min={5}
                  max={100}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.falloffGradientPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        falloffGradientPct: value,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Anamorphic Squeeze (x)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoSplitDiopterFocusConfig.aspectRatio.toFixed(2)}x
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Bokeh Squeeze Ratio"
                  data-testid="video-split-diopter-focus-aspect-ratio-slider"
                  min={1}
                  max={2.4}
                  step={0.05}
                  value={[videoSplitDiopterFocusConfig.aspectRatio]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        aspectRatio: value,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Cat&apos;s-Eye Vignette (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.catsEyeIntensity)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Cat's-Eye Edge Bokeh Vignetting (%)"
                  data-testid="video-split-diopter-focus-cats-eye-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.catsEyeIntensity]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        catsEyeIntensity: value,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Highlight Bloom (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.highlightBloom)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Anamorphic Highlight Bloom (%)"
                  data-testid="video-split-diopter-focus-highlight-bloom-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.highlightBloom]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: true,
                        highlightBloom: value,
                        mixPct: Math.max(85, videoSplitDiopterFocusConfig.mixPct),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoSplitDiopterFocusConfig.mixPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Split-Field Diopter & Bokeh Mix (%)"
                  data-testid="video-split-diopter-focus-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoSplitDiopterFocusConfig.mixPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoSplitDiopterFocusConfig(
                      {
                        ...videoSplitDiopterFocusConfig,
                        enabled: value > 0,
                        nearDiopterPower:
                          value > 0 &&
                          videoSplitDiopterFocusConfig.nearDiopterPower <= 0 &&
                          videoSplitDiopterFocusConfig.catsEyeIntensity <= 0 &&
                          videoSplitDiopterFocusConfig.highlightBloom <= 0
                            ? 2.0
                            : videoSplitDiopterFocusConfig.nearDiopterPower,
                        mixPct: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-split-diopter-focus-status"
              className="text-3xs font-mono"
            >
              {videoSplitDiopterFocusSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-day-for-night-moonlight-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-day-for-night-moonlight-toggle"
              aria-expanded={videoDayForNightExpanded}
              onClick={() => setVideoDayForNightExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoDayForNightExpanded ? '▾' : '▸'} Day-for-Night Moonlight &amp; Practical Grade
            </Button>
            <Badge
              variant={!isVideoDayForNightBypassed(videoDayForNightConfig) ? 'success' : 'neutral'}
              label={!isVideoDayForNightBypassed(videoDayForNightConfig) ? 'Active' : 'Bypass'}
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-day-for-night-moonlight-reset"
            onClick={handleResetVideoDayForNight}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoDayForNightExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Day-for-Night Moonlight studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_DAY_FOR_NIGHT_PRESETS.map((preset) => {
                const isActive = activeVideoDayForNightPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-day-for-night-moonlight-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoDayForNightPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Day-for-Night Moonlight operating modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_DAY_FOR_NIGHT_MODES.map((dfnMode: VideoDayForNightMode) => {
                const isActive = videoDayForNightConfig.mode === dfnMode;
                return (
                  <Button
                    key={dfnMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-day-for-night-moonlight-mode-${dfnMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoDayForNightConfig(
                        {
                          ...videoDayForNightConfig,
                          enabled: true,
                          mode: dfnMode,
                          exposureEv:
                            videoDayForNightConfig.exposureEv < 0
                              ? videoDayForNightConfig.exposureEv
                              : -2.0,
                          moonlightTintStrength:
                            videoDayForNightConfig.moonlightTintStrength > 0
                              ? videoDayForNightConfig.moonlightTintStrength
                              : 64,
                          dryWetMix:
                            videoDayForNightConfig.dryWetMix > 0
                              ? videoDayForNightConfig.dryWetMix
                              : 92,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoDayForNightModeLabel(dfnMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Exposure (EV)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoDayForNightConfig.exposureEv.toFixed(1)} EV
                  </Text>
                </HStack>
                <Slider
                  aria-label="Day-for-Night Exposure (EV)"
                  data-testid="video-day-for-night-moonlight-exposure-slider"
                  min={-4}
                  max={0}
                  step={0.1}
                  value={[videoDayForNightConfig.exposureEv]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        exposureEv: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Moonlight Tint (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.moonlightTintStrength)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Moonlight Spectral Tint Strength (%)"
                  data-testid="video-day-for-night-moonlight-tint-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.moonlightTintStrength]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        moonlightTintStrength: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sky Darken (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.skyDarkenPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Sky Luminance Suppression (%)"
                  data-testid="video-day-for-night-moonlight-sky-darken-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.skyDarkenPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        skyDarkenPct: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Shadow Crush (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.shadowCrushPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Deep Shadow Toe Compression (%)"
                  data-testid="video-day-for-night-moonlight-shadow-crush-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.shadowCrushPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        shadowCrushPct: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Practical Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.practicalWarmthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Warm Practical Highlight Protection (%)"
                  data-testid="video-day-for-night-moonlight-practical-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.practicalWarmthPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        practicalWarmthPct: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Scotopic Desat (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.desaturationPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Scotopic Color Desaturation (%)"
                  data-testid="video-day-for-night-moonlight-desaturation-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.desaturationPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        desaturationPct: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Contrast Boost (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.contrastBoostPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Moonlight Midtone & Specular Contrast (%)"
                  data-testid="video-day-for-night-moonlight-contrast-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.contrastBoostPct]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: true,
                        contrastBoostPct: value,
                        dryWetMix: Math.max(85, videoDayForNightConfig.dryWetMix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoDayForNightConfig.dryWetMix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Day-for-Night Dry/Wet Mix (%)"
                  data-testid="video-day-for-night-moonlight-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoDayForNightConfig.dryWetMix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoDayForNightConfig(
                      {
                        ...videoDayForNightConfig,
                        enabled: value > 0,
                        exposureEv:
                          value > 0 && videoDayForNightConfig.exposureEv >= 0
                            ? -2.0
                            : videoDayForNightConfig.exposureEv,
                        dryWetMix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-day-for-night-moonlight-status"
              className="text-3xs font-mono"
            >
              {videoDayForNightSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VStack gap={1.5} data-testid="video-optical-prism-caustics-panel">
        <HStack align="center" justify="between" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="video-optical-prism-caustics-toggle"
              aria-expanded={videoOpticalPrismExpanded}
              onClick={() => setVideoOpticalPrismExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {videoOpticalPrismExpanded ? '▾' : '▸'} Optical Prism Kaleidoscope &amp; Caustics
            </Button>
            <Badge
              variant={
                !isVideoOpticalPrismCausticsBypassed(videoOpticalPrismConfig)
                  ? 'success'
                  : 'neutral'
              }
              label={
                !isVideoOpticalPrismCausticsBypassed(videoOpticalPrismConfig)
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-optical-prism-caustics-reset"
            onClick={handleResetVideoOpticalPrism}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {videoOpticalPrismExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Optical Prism Kaleidoscope studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS.map((preset) => {
                const isActive = activeVideoOpticalPrismPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'outline'}
                    data-testid={`video-optical-prism-caustics-preset-${preset.id}`}
                    aria-pressed={isActive}
                    title={preset.description}
                    onClick={() => handleSelectVideoOpticalPrismPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Optical Prism Kaleidoscope topologies"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {VIDEO_OPTICAL_PRISM_CAUSTICS_MODES.map((prismMode: VideoOpticalPrismCausticsMode) => {
                const isActive = videoOpticalPrismConfig.mode === prismMode;
                return (
                  <Button
                    key={prismMode}
                    type="button"
                    size="sm"
                    variant={isActive ? 'secondary' : 'ghost'}
                    data-testid={`video-optical-prism-caustics-mode-${prismMode}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      commitVideoOpticalPrismConfig(
                        {
                          ...videoOpticalPrismConfig,
                          enabled: true,
                          mode: prismMode,
                          refractionIndex:
                            videoOpticalPrismConfig.refractionIndex > 0
                              ? videoOpticalPrismConfig.refractionIndex
                              : 60,
                          chromaticDispersion:
                            videoOpticalPrismConfig.chromaticDispersion > 0
                              ? videoOpticalPrismConfig.chromaticDispersion
                              : 45,
                          mix:
                            videoOpticalPrismConfig.mix > 0 ? videoOpticalPrismConfig.mix : 90,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoOpticalPrismCausticsModeLabel(prismMode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Facet Count
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoOpticalPrismConfig.facetCount}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Prism Facet Count"
                  data-testid="video-optical-prism-caustics-facets-slider"
                  min={2}
                  max={12}
                  step={1}
                  value={[videoOpticalPrismConfig.facetCount]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        facetCount: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Prism Rotation (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {videoOpticalPrismConfig.rotationDeg > 0 ? '+' : ''}
                    {videoOpticalPrismConfig.rotationDeg.toFixed(0)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Prism Rotation Angle (degrees)"
                  data-testid="video-optical-prism-caustics-rotation-slider"
                  min={-180}
                  max={180}
                  step={1}
                  value={[videoOpticalPrismConfig.rotationDeg]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        rotationDeg: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Refraction Index (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalPrismConfig.refractionIndex)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Prism Refraction Index (%)"
                  data-testid="video-optical-prism-caustics-refraction-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalPrismConfig.refractionIndex]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        refractionIndex: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Chromatic Dispersion (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalPrismConfig.chromaticDispersion)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Spectral Chromatic Dispersion (%)"
                  data-testid="video-optical-prism-caustics-dispersion-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalPrismConfig.chromaticDispersion]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        chromaticDispersion: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Caustic Glow (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalPrismConfig.causticGlow)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Specular Caustic Highlight Glow (%)"
                  data-testid="video-optical-prism-caustics-glow-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalPrismConfig.causticGlow]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        causticGlow: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Center Protect (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalPrismConfig.centerRadius)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Center Subject Protection Radius (%)"
                  data-testid="video-optical-prism-caustics-center-slider"
                  min={0}
                  max={85}
                  step={1}
                  value={[videoOpticalPrismConfig.centerRadius]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        centerRadius: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Edge Feather (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalPrismConfig.edgeFeather)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Prism Edge Transition Feather (%)"
                  data-testid="video-optical-prism-caustics-feather-slider"
                  min={5}
                  max={100}
                  step={1}
                  value={[videoOpticalPrismConfig.edgeFeather]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: true,
                        edgeFeather: value,
                        mix: Math.max(85, videoOpticalPrismConfig.mix),
                      },
                      null,
                    );
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(videoOpticalPrismConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Optical Prism Dry/Wet Mix (%)"
                  data-testid="video-optical-prism-caustics-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[videoOpticalPrismConfig.mix]}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    commitVideoOpticalPrismConfig(
                      {
                        ...videoOpticalPrismConfig,
                        enabled: value > 0,
                        refractionIndex:
                          value > 0 && videoOpticalPrismConfig.refractionIndex <= 0
                            ? 60
                            : videoOpticalPrismConfig.refractionIndex,
                        mix: value,
                      },
                      null,
                    );
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="video-optical-prism-caustics-status"
              className="text-3xs font-mono"
            >
              {videoOpticalPrismSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <VideoStarburstApertureGlarePanel
        onVideoStarburstApertureGlareChange={onVideoStarburstApertureGlareChange}
      />

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoHeatHazeRefractionPanel
          onVideoHeatHazeRefractionChange={onVideoHeatHazeRefractionChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoHalationBokehSwirlPanel
          onVideoHalationBokehSwirlChange={onVideoHalationBokehSwirlChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoInfraredThermalNightVisionPanel
          onVideoInfraredThermalNightVisionChange={onVideoInfraredThermalNightVisionChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoDarkroomCollodionToningPanel
          onVideoDarkroomCollodionToningChange={onVideoDarkroomCollodionToningChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoDichroicPolarizerPanel
          onVideoDichroicPolarizerChange={onVideoDichroicPolarizerChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoBiColorGelLightingPanel
          onVideoBiColorGelLightingChange={onVideoBiColorGelLightingChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoAnaglyphDepthParallaxPanel
          onVideoAnaglyphDepthParallaxChange={onVideoAnaglyphDepthParallaxChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoCatadioptricMirrorLensPanel
          onVideoCatadioptricMirrorLensChange={onVideoCatadioptricMirrorLensChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoLithPrintSolarizationPanel
          onVideoLithPrintSolarizationChange={onVideoLithPrintSolarizationChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoTwoStripBipackEmulsionPanel
          onVideoTwoStripBipackChange={onVideoTwoStripBipackChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoAutochromeStarchPlatePanel
          onVideoAutochromeStarchPlateChange={onVideoAutochromeStarchPlateChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoPetzvalSwirlAstigmatismPanel
          onVideoPetzvalSwirlAstigmatismChange={onVideoPetzvalSwirlAstigmatismChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyVideoDaguerreotypeSilverPlatePanel
          onVideoDaguerreotypeSilverPlateChange={onVideoDaguerreotypeSilverPlateChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <HStack
        role="status"
        aria-live="polite"
        data-testid="video-scopes-status"
        align="center"
        justify="between"
        wrap="wrap"
        gap={2}
        className={cn(
          'text-3xs font-mono',
          hasClippingWarning ? 'text-amber-400' : 'text-muted-foreground',
        )}
      >
        <span>
          Blacks: {histogram.crushedBlacksPct.toFixed(1)}% · Highlights:{' '}
          {histogram.clippedHighlightsPct.toFixed(1)}%
        </span>
        <span>
          {vectorscope
            ? `Chroma ${vectorscope.maxSaturationPct.toFixed(0)}% · Skin ${vectorscope.skinToneAngleDeg}°`
            : frameData.isLive
              ? 'Rec.709 Live'
              : 'Rec.709 Reference'}
        </span>
        <span data-testid="color-look-status" className="w-full text-muted-foreground">
          Look: {activeLook.label} · {activeCssFilter} · Split:{' '}
          {splitEnabled ? `${splitPaths.dividerPercent}%` : 'Off'}
        </span>
      </HStack>
    </VStack>
  );
}
