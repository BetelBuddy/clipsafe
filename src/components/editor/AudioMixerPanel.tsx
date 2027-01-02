import { Suspense, lazy, useMemo, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { useShallow } from 'zustand/react/shallow';
import {
  AUDIO_DSP_PRESETS,
  AUDIO_DSP_PRESET_MAP,
  DEFAULT_TRACK_AUDIO_DSP,
  type AudioDspPresetId,
  type TrackAudioDspConfig,
} from '@/lib/audioDspEngine';
import {
  dbToLinearGain,
  evaluateLoudnessCompliance,
  LOUDNESS_STANDARDS,
  type LoudnessStandardId,
} from '@/lib/loudnessCompliance';
import {
  AUDIO_STEM_BUSES,
  buildStemExportPlan,
  createDefaultBusMixState,
  inferDefaultBusRole,
  setBusMute,
  setBusSolo,
  type AudioBusMixState,
  type AudioBusRole,
} from '@/lib/audioSubmixEngine';
import {
  SILENCE_SENSITIVITY_PRESETS,
  SILENCE_SENSITIVITY_PRESET_MAP,
  detectSilenceSpans,
  findNextSilenceBoundary,
  type SilenceSensitivityPresetId,
} from '@/lib/audioWaveformCache';
import {
  LOUDNESS_HISTORY_TARGETS,
  analyzeMultiTrackLoudnessHistory,
  buildLoudnessSparklineSvg,
} from '@/lib/loudnessHistoryEngine';
import {
  DEFAULT_PARAMETRIC_EQ_PRESET_ID,
  PARAMETRIC_EQ_PRESETS,
  buildParametricEqSvgCurve,
  getParametricEqPreset,
  summarizeEqPreset,
  type VoiceEqPresetId,
} from '@/lib/parametricEqEngine';
import {
  DEFAULT_SPATIAL_AUDIO_PRESET_ID,
  SPATIAL_AUDIO_PRESETS,
  createBypassSpatialAudioConfig,
  getSpatialAudioPreset,
  sanitizeSpatialAudioConfig,
  summarizeSpatialAudioConfig,
  type SpatialAudioConfig,
  type SpatialAudioPresetId,
} from '@/lib/spatialAudioDsp';
import {
  DEFAULT_MULTIBAND_PRESET_ID,
  MULTIBAND_PRESETS,
  createBypassMultibandConfig,
  getMultibandPreset,
  sanitizeMultibandConfig,
  summarizeMultibandConfig,
  type MultibandDynamicsConfig,
  type MultibandPresetId,
} from '@/lib/multibandDynamicsEngine';
import {
  DEFAULT_HARMONIC_WARMTH_PRESET_ID,
  HARMONIC_WARMTH_PRESETS,
  createBypassHarmonicWarmthConfig,
  getHarmonicWarmthPreset,
  normalizeHarmonicWarmthConfig,
  summarizeHarmonicWarmthConfig,
  type HarmonicWarmthConfig,
  type HarmonicWarmthPresetId,
} from '@/lib/harmonicWarmthDsp';
import {
  DEFAULT_TRANSIENT_DEREVERB_PRESET_ID,
  TRANSIENT_DEREVERB_PRESETS,
  createBypassTransientDereverbConfig,
  getTransientDereverbPreset,
  normalizeTransientDereverbConfig,
  summarizeTransientDereverbConfig,
  type TransientDereverbConfig,
  type TransientDereverbPresetId,
} from '@/lib/transientDereverbDsp';
import {
  AUDIO_NOISE_REDUCTION_PRESETS,
  createBypassAudioNoiseReductionConfig,
  getAudioNoiseReductionPresetById,
  normalizeAudioNoiseReductionConfig,
  summarizeNoiseReductionConfig,
  type AudioNoiseReductionConfig,
  type AudioNoiseReductionPresetId,
} from '@/lib/audioNoiseReductionDsp';
import {
  STEREO_IMAGER_PRESETS,
  createBypassStereoImagerConfig,
  getStereoImagerPresetById,
  normalizeStereoImagerConfig,
  summarizeStereoImagerConfig,
  type StereoImagerConfig,
  type StereoImagerPresetId,
} from '@/lib/stereoImagerDsp';
import {
  STEREO_DELAY_PRESETS,
  createBypassStereoDelayConfig,
  getStereoDelayPresetById,
  normalizeStereoDelayConfig,
  summarizeStereoDelayConfig,
  type StereoDelayConfig,
  type StereoDelayPresetId,
} from '@/lib/stereoDelayEchoDsp';
import {
  STEREO_MODULATION_PRESETS,
  createBypassStereoModulationConfig,
  getStereoModulationPresetById,
  normalizeStereoModulationConfig,
  summarizeStereoModulationConfig,
  type StereoModulationConfig,
} from '@/lib/stereoModulationDsp';
import {
  AUDIO_SPATIALIZER_PRESETS,
  createBypassAudioSpatializerConfig,
  getAudioSpatializerPresetById,
  normalizeAudioSpatializerConfig,
  summarizeAudioSpatializerConfig,
  type AudioSpatializerConfig,
  type AudioSpatializerPresetId,
} from '@/lib/audioSpatializerEngine';
import {
  AUDIO_TRANSIENT_SHAPER_PRESETS,
  createBypassAudioTransientShaperConfig,
  getAudioTransientShaperPresetById,
  normalizeAudioTransientShaperConfig,
  summarizeAudioTransientShaperConfig,
  type AudioTransientShaperConfig,
  type TransientShaperPresetId,
} from '@/lib/audioTransientShaperEngine';
import {
  AUDIO_PITCH_VARISPEED_PRESETS,
  createBypassAudioPitchVarispeedConfig,
  getAudioPitchVarispeedPresetById,
  normalizeAudioPitchVarispeedConfig,
  summarizeAudioPitchVarispeedConfig,
  type AudioPitchVarispeedConfig,
  type AudioPitchVarispeedPresetId,
} from '@/lib/audioPitchVarispeedEngine';
import {
  AUDIO_TAPE_SATURATION_PRESETS,
  createBypassAudioTapeSaturationConfig,
  getAudioTapeSaturationPresetById,
  normalizeAudioTapeSaturationConfig,
  summarizeAudioTapeSaturationConfig,
  type AudioTapeSaturationConfig,
  type AudioTapeSaturationPresetId,
} from '@/lib/audioTapeSaturationEngine';
import {
  AUDIO_MULTIBAND_COMP_PRESETS,
  createBypassAudioMultibandCompConfig,
  getAudioMultibandCompPresetById,
  normalizeAudioMultibandCompConfig,
  summarizeAudioMultibandCompConfig,
  type AudioMultibandCompConfig,
  type AudioMultibandCompPresetId,
} from '@/lib/audioMultibandCompEngine';
import {
  AUDIO_DEESSER_PLOSIVE_PRESETS,
  createBypassAudioDeEsserPlosiveConfig,
  getAudioDeEsserPlosivePresetById,
  normalizeAudioDeEsserPlosiveConfig,
  summarizeAudioDeEsserPlosiveConfig,
  type AudioDeEsserPlosiveConfig,
  type AudioDeEsserPlosivePresetId,
} from '@/lib/audioDeEsserPlosiveEngine';
import {
  AUDIO_SUB_BASS_ENHANCER_PRESETS,
  createBypassAudioSubBassEnhancerConfig,
  getAudioSubBassEnhancerPresetById,
  normalizeAudioSubBassEnhancerConfig,
  summarizeAudioSubBassEnhancerConfig,
  type AudioSubBassEnhancerConfig,
  type AudioSubBassEnhancerPresetId,
} from '@/lib/audioSubBassEnhancerEngine';
import {
  AUDIO_ROOM_REVERB_PRESETS,
  createBypassAudioRoomReverbConfig,
  getAudioRoomReverbPresetById,
  normalizeAudioRoomReverbConfig,
  summarizeAudioRoomReverbConfig,
  type AudioRoomReverbConfig,
  type AudioRoomReverbPresetId,
} from '@/lib/audioRoomReverbEngine';
import {
  AUDIO_TRUE_PEAK_LIMITER_PRESETS,
  createBypassAudioTruePeakLimiterConfig,
  getAudioTruePeakLimiterPresetById,
  normalizeAudioTruePeakLimiterConfig,
  summarizeAudioTruePeakLimiterConfig,
  type AudioTruePeakLimiterConfig,
  type AudioTruePeakLimiterPresetId,
} from '@/lib/audioTruePeakLimiterEngine';
import {
  AUDIO_PARAMETRIC_EQ_PRESETS,
  createBypassAudioParametricEqConfig,
  getAudioParametricEqPresetById,
  normalizeAudioParametricEqConfig,
  summarizeAudioParametricEqConfig,
  type AudioParametricEqConfig,
  type AudioParametricEqPresetId,
} from '@/lib/audioParametricEqEngine';
import {
  AUDIO_SPECTRAL_DENOISE_HUM_PRESETS,
  createBypassAudioSpectralDenoiseHumConfig,
  getAudioSpectralDenoiseHumPresetById,
  normalizeAudioSpectralDenoiseHumConfig,
  summarizeAudioSpectralDenoiseHumConfig,
  type AudioSpectralDenoiseHumConfig,
  type AudioSpectralDenoiseHumPresetId,
} from '@/lib/audioSpectralDenoiseHumEngine';
import {
  AUDIO_DIALOGUE_DUCKING_PRESETS,
  createBypassAudioDialogueDuckingConfig,
  getAudioDialogueDuckingPresetById,
  normalizeAudioDialogueDuckingConfig,
  summarizeAudioDialogueDuckingConfig,
  type AudioDialogueDuckingConfig,
  type AudioDialogueDuckingPresetId,
} from '@/lib/audioDialogueDuckingEngine';
import {
  AUDIO_VOICE_CLARITY_EXCITER_PRESETS,
  createBypassAudioVoiceClarityExciterConfig,
  getAudioVoiceClarityExciterPresetById,
  normalizeAudioVoiceClarityExciterConfig,
  summarizeAudioVoiceClarityExciterConfig,
  type AudioVoiceClarityExciterConfig,
  type AudioVoiceClarityExciterPresetId,
} from '@/lib/audioVoiceClarityExciterEngine';
import {
  AUDIO_MID_SIDE_MATRIX_PRESETS,
  createBypassAudioMidSideMatrixConfig,
  getAudioMidSideMatrixPresetById,
  normalizeAudioMidSideMatrixConfig,
  summarizeAudioMidSideMatrixConfig,
  type AudioMidSideMatrixConfig,
  type AudioMidSideMatrixPresetId,
} from '@/lib/audioMidSideMatrixEngine';
import {
  AUDIO_CHORUS_DOUBLER_PRESETS,
  createBypassAudioChorusDoublerConfig,
  getAudioChorusDoublerPresetById,
  normalizeAudioChorusDoublerConfig,
  summarizeAudioChorusDoublerConfig,
  type AudioChorusDoublerConfig,
  type AudioChorusDoublerPresetId,
} from '@/lib/audioChorusDoublerEngine';
import {
  AUDIO_DYNAMIC_EXPANDER_GATE_PRESETS,
  createBypassAudioDynamicExpanderGateConfig,
  getAudioDynamicExpanderGatePresetById,
  normalizeAudioDynamicExpanderGateConfig,
  summarizeAudioDynamicExpanderGateConfig,
  type AudioDynamicExpanderGateConfig,
  type AudioDynamicExpanderGatePresetId,
} from '@/lib/audioDynamicExpanderGateEngine';
import {
  AUDIO_BAXANDALL_TILT_EQ_PRESETS,
  createBypassAudioBaxandallTiltEqConfig,
  getAudioBaxandallTiltEqPresetById,
  normalizeAudioBaxandallTiltEqConfig,
  summarizeAudioBaxandallTiltEqConfig,
  type AudioBaxandallTiltEqConfig,
  type AudioBaxandallTiltEqPresetId,
} from '@/lib/audioBaxandallTiltEqEngine';
import {
  AUDIO_STEREO_TAPE_DELAY_PRESETS,
  createBypassAudioStereoTapeDelayConfig,
  getAudioStereoTapeDelayPresetById,
  sanitizeAudioStereoTapeDelayConfig,
  summarizeAudioStereoTapeDelayConfig,
  type AudioStereoTapeDelayConfig,
  type AudioStereoTapeDelayPresetId,
} from '@/lib/audioStereoTapeDelayEngine';
import {
  AUDIO_PHASER_FLANGER_PRESETS,
  createBypassAudioPhaserFlangerConfig,
  getAudioPhaserFlangerPresetById,
  normalizeAudioPhaserFlangerConfig,
  summarizeAudioPhaserFlangerConfig,
  type AudioPhaserFlangerConfig,
  type AudioPhaserFlangerPresetId,
} from '@/lib/audioPhaserFlangerEngine';
import {
  AUDIO_LOFI_BITCRUSHER_PRESETS,
  createBypassAudioLofiBitcrusherConfig,
  getAudioLofiBitcrusherPresetById,
  sanitizeAudioLofiBitcrusherConfig,
  summarizeAudioLofiBitcrusherConfig,
  type AudioLofiBitcrusherConfig,
  type AudioLofiBitcrusherPresetId,
} from '@/lib/audioLofiBitcrusherEngine';
import {
  AUDIO_TREMOLO_AUTO_PAN_PRESETS,
  createBypassAudioTremoloAutoPanConfig,
  getAudioTremoloAutoPanPresetById,
  sanitizeAudioTremoloAutoPanConfig,
  summarizeAudioTremoloAutoPanConfig,
  type AudioTremoloAutoPanConfig,
  type AudioTremoloAutoPanPresetId,
} from '@/lib/audioTremoloAutoPanEngine';
import {
  AUDIO_BINAURAL_CROSSFEED_PRESETS,
  createBypassAudioBinauralCrossfeedConfig,
  getAudioBinauralCrossfeedPresetById,
  normalizeAudioBinauralCrossfeedConfig,
  summarizeAudioBinauralCrossfeedConfig,
  type AudioBinauralCrossfeedConfig,
  type AudioBinauralCrossfeedPresetId,
} from '@/lib/audioBinauralCrossfeedEngine';
import {
  AUDIO_ENVELOPE_FILTER_WAH_MODES,
  AUDIO_ENVELOPE_FILTER_WAH_PRESETS,
  createBypassAudioEnvelopeFilterWahConfig,
  getAudioEnvelopeFilterWahModeLabel,
  getAudioEnvelopeFilterWahPresetById,
  normalizeAudioEnvelopeFilterWahConfig,
  summarizeAudioEnvelopeFilterWahConfig,
  type AudioEnvelopeFilterWahConfig,
  type AudioEnvelopeFilterWahMode,
  type AudioEnvelopeFilterWahPresetId,
} from '@/lib/audioEnvelopeFilterWahEngine';
import {
  AUDIO_PARALLEL_BUS_GLUE_MODES,
  AUDIO_PARALLEL_BUS_GLUE_PRESETS,
  createBypassAudioParallelBusGlueConfig,
  getAudioParallelBusGlueModeLabel,
  getAudioParallelBusGluePresetById,
  normalizeAudioParallelBusGlueConfig,
  summarizeAudioParallelBusGlueConfig,
  type AudioParallelBusGlueConfig,
  type AudioParallelBusGlueMode,
  type AudioParallelBusGluePresetId,
} from '@/lib/audioParallelBusGlueEngine';
import {
  AUDIO_SUB_OCTAVE_SHIMMER_MODES,
  AUDIO_SUB_OCTAVE_SHIMMER_PRESETS,
  createBypassAudioSubOctaveShimmerConfig,
  getAudioSubOctaveShimmerModeLabel,
  getAudioSubOctaveShimmerPresetById,
  sanitizeAudioSubOctaveShimmerConfig,
  summarizeAudioSubOctaveShimmerConfig,
  type AudioSubOctaveShimmerConfig,
  type AudioSubOctaveShimmerMode,
  type AudioSubOctaveShimmerPresetId,
} from '@/lib/audioSubOctaveShimmerEngine';
import {
  AUDIO_MULTIBAND_TUBE_EXCITER_MODES,
  AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS,
  createBypassAudioMultibandTubeExciterConfig,
  getAudioMultibandTubeExciterModeLabel,
  getAudioMultibandTubeExciterPresetById,
  sanitizeAudioMultibandTubeExciterConfig,
  summarizeAudioMultibandTubeExciterConfig,
  type AudioMultibandTubeExciterConfig,
  type AudioMultibandTubeExciterMode,
  type AudioMultibandTubeExciterPresetId,
} from '@/lib/audioMultibandTubeExciterEngine';
import {
  AUDIO_DIALOGUE_DEBOXER_CLARITY_MODES,
  AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS,
  createBypassAudioDialogueDeboxerClarityConfig,
  getAudioDialogueDeboxerClarityModeLabel,
  getAudioDialogueDeboxerClarityPresetById,
  sanitizeAudioDialogueDeboxerClarityConfig,
  summarizeAudioDialogueDeboxerClarityConfig,
  type AudioDialogueDeboxerClarityConfig,
  type AudioDialogueDeboxerClarityMode,
  type AudioDialogueDeboxerClarityPresetId,
} from '@/lib/audioDialogueDeboxerClarityEngine';
import {
  AUDIO_DOPPLER_DISTANCE_MODES,
  AUDIO_DOPPLER_DISTANCE_PRESETS,
  createBypassAudioDopplerDistanceConfig,
  getAudioDopplerDistanceModeLabel,
  getAudioDopplerDistancePresetById,
  sanitizeAudioDopplerDistanceConfig,
  summarizeAudioDopplerDistanceConfig,
  type AudioDopplerDistanceConfig,
  type AudioDopplerDistanceMode,
  type AudioDopplerDistancePresetId,
} from '@/lib/audioDopplerDistanceEngine';
import {
  AUDIO_TAPE_WOW_FLUTTER_MODES,
  AUDIO_TAPE_WOW_FLUTTER_PRESETS,
  createBypassAudioTapeWowFlutterConfig,
  getAudioTapeWowFlutterModeLabel,
  getAudioTapeWowFlutterPresetById,
  sanitizeAudioTapeWowFlutterConfig,
  summarizeAudioTapeWowFlutterConfig,
  type AudioTapeWowFlutterConfig,
  type AudioTapeWowFlutterMode,
  type AudioTapeWowFlutterPresetId,
} from '@/lib/audioTapeWowFlutterEngine';
import {
  AUDIO_SPECTRAL_DEREVERB_MODES,
  AUDIO_SPECTRAL_DEREVERB_PRESETS,
  createBypassAudioSpectralDereverbConfig,
  getAudioSpectralDereverbModeLabel,
  getAudioSpectralDereverbPresetById,
  sanitizeAudioSpectralDereverbConfig,
  summarizeAudioSpectralDereverbConfig,
  type AudioSpectralDereverbConfig,
  type AudioSpectralDereverbMode,
  type AudioSpectralDereverbPresetId,
} from '@/lib/audioSpectralDereverbEngine';
import {
  AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES,
  AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS,
  createBypassAudioPhaseAlignedSubSculptorConfig,
  getAudioPhaseAlignedSubSculptorModeLabel,
  getAudioPhaseAlignedSubSculptorPresetById,
  sanitizeAudioPhaseAlignedSubSculptorConfig,
  summarizeAudioPhaseAlignedSubSculptorConfig,
  type AudioPhaseAlignedSubSculptorConfig,
  type AudioPhaseAlignedSubSculptorMode,
  type AudioPhaseAlignedSubSculptorPresetId,
} from '@/lib/audioPhaseAlignedSubSculptorEngine';
import {
  AUDIO_DIALOGUE_INTELLIGIBILITY_MODES,
  AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS,
  createBypassAudioDialogueIntelligibilityConfig,
  getAudioDialogueIntelligibilityModeLabel,
  getAudioDialogueIntelligibilityPresetById,
  sanitizeAudioDialogueIntelligibilityConfig,
  summarizeAudioDialogueIntelligibilityConfig,
  type AudioDialogueIntelligibilityConfig,
  type AudioDialogueIntelligibilityMode,
  type AudioDialogueIntelligibilityPresetId,
} from '@/lib/audioDialogueIntelligibilityEngine';
import {
  AUDIO_PLATE_SPRING_REVERB_PRESETS,
  AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES,
  createBypassAudioPlateSpringReverbConfig,
  getAudioPlateSpringReverbPresetById,
  getAudioPlateSpringReverbTopologyLabel,
  sanitizeAudioPlateSpringReverbConfig,
  summarizeAudioPlateSpringReverbConfig,
  type AudioPlateSpringReverbConfig,
  type AudioPlateSpringReverbPresetId,
  type AudioPlateSpringReverbTopology,
} from '@/lib/audioPlateSpringReverbEngine';
import {
  AUDIO_DYNAMIC_RESONANCE_PRESETS,
  AUDIO_DYNAMIC_RESONANCE_PROCESSING_MODES,
  AUDIO_DYNAMIC_RESONANCE_STEREO_LINK_MODES,
  createBypassAudioDynamicResonanceConfig,
  getAudioDynamicResonanceModeLabel,
  getAudioDynamicResonancePresetById,
  getAudioDynamicResonanceStereoLinkLabel,
  sanitizeAudioDynamicResonanceConfig,
  summarizeAudioDynamicResonanceConfig,
  type AudioDynamicResonanceConfig,
  type AudioDynamicResonancePresetId,
  type AudioDynamicResonanceProcessingMode,
  type AudioDynamicResonanceStereoLinkMode,
} from '@/lib/audioDynamicResonanceSuppressorEngine';
import {
  AUDIO_ANALOG_CONSOLE_GLUE_MODES,
  AUDIO_ANALOG_CONSOLE_GLUE_PRESETS,
  createBypassAudioAnalogConsoleGlueConfig,
  getAudioAnalogConsoleGlueModeLabel,
  getAudioAnalogConsoleGluePresetById,
  sanitizeAudioAnalogConsoleGlueConfig,
  summarizeAudioAnalogConsoleGlueConfig,
  type AudioAnalogConsoleGlueConfig,
  type AudioAnalogConsoleGlueMode,
  type AudioAnalogConsoleGluePresetId,
} from '@/lib/audioAnalogConsoleGlueEngine';
import {
  AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES,
  AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS,
  createBypassAudioTransientEnvelopeShaperConfig,
  getAudioTransientEnvelopeShaperModeLabel,
  getAudioTransientEnvelopeShaperPresetById,
  sanitizeAudioTransientEnvelopeShaperConfig,
  summarizeAudioTransientEnvelopeShaperConfig,
  type AudioTransientEnvelopeShaperConfig,
  type AudioTransientEnvelopeShaperMode,
  type AudioTransientEnvelopeShaperPresetId,
} from '@/lib/audioTransientEnvelopeShaperEngine';
import {
  AUDIO_ACOUSTIC_WORLDIZER_MODES,
  AUDIO_ACOUSTIC_WORLDIZER_PRESETS,
  createBypassAudioAcousticWorldizerConfig,
  getAudioAcousticWorldizerModeLabel,
  getAudioAcousticWorldizerPresetById,
  sanitizeAudioAcousticWorldizerConfig,
  summarizeAudioAcousticWorldizerConfig,
  type AudioAcousticWorldizerConfig,
  type AudioAcousticWorldizerMode,
  type AudioAcousticWorldizerPresetId,
} from '@/lib/audioAcousticWorldizerEngine';
import {
  AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS,
  AUDIO_HARMONY_VOICINGS,
  calculatePsychoacousticMetrics,
  createBypassAudioFormantTimbreMorpherConfig,
  getAudioFormantTimbreMorpherPresetById,
  getAudioHarmonyVoicingLabel,
  sanitizeAudioFormantTimbreMorpherConfig,
  summarizeAudioFormantTimbreMorpherConfig,
  type AudioFormantTimbreMorpherConfig,
  type AudioFormantTimbreMorpherPresetId,
  type AudioHarmonyVoicing,
} from '@/lib/audioFormantTimbreMorpherEngine';
import {
  AUDIO_RHYTHMIC_DUCKING_DELAY_MODES,
  AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS,
  analyzeAudioRhythmicDuckingDelayTelemetry,
  createBypassAudioRhythmicDuckingDelayConfig,
  getAudioRhythmicDuckingDelayModeLabel,
  getAudioRhythmicDuckingDelayPresetById,
  sanitizeAudioRhythmicDuckingDelayConfig,
  summarizeAudioRhythmicDuckingDelayConfig,
  type AudioRhythmicDuckingDelayConfig,
  type AudioRhythmicDuckingDelayMode,
  type AudioRhythmicDuckingDelayPresetId,
} from '@/lib/audioRhythmicDuckingDelayEngine';
import type { AudioVinylRiaaMasteringConfig } from '@/lib/audioVinylRiaaMasteringEngine';
import type { AudioRotarySpeakerCabinetConfig } from '@/lib/audioRotarySpeakerCabinetEngine';
import type { AudioAnalogVocoderBankConfig } from '@/lib/audioAnalogVocoderBankEngine';
import type { AudioTapeDelaySpringMatrixConfig } from '@/lib/audioTapeDelaySpringMatrixEngine';
import type { AudioMasteringSoftClipperConfig } from '@/lib/audioMasteringSoftClipperEngine';
import type { AudioDeclipperRestorerConfig } from '@/lib/audioDeclipperRestorerEngine';
import type { AudioImpulseDeclickRestorerConfig } from '@/lib/audioImpulseDeclickRestorerEngine';
import type { AudioAzimuthPhaseAlignConfig } from '@/lib/audioAzimuthPhaseAlignEngine';
import type { AudioFletcherMunsonContourConfig } from '@/lib/audioFletcherMunsonContourEngine';
import type { AudioOptoLevelingAmpConfig } from '@/lib/audioOptoLevelingAmpEngine';
import type { AudioPultecProgramEqConfig } from '@/lib/audioPultecProgramEqEngine';
import type { AudioVariMuBusCompressorConfig } from '@/lib/audioVariMuBusCompressorEngine';
import type { AudioBbdDimensionChorusConfig } from '@/lib/audioBbdDimensionChorusEngine';
import { useEditorStore } from '@/stores/editorStore';
import { cn } from '@/lib/utils';

const LazyAudioVinylRiaaMasteringPanel = lazy(() =>
  import('./AudioVinylRiaaMasteringPanel').then((mod) => ({
    default: mod.AudioVinylRiaaMasteringPanel,
  })),
);

const LazyAudioRotarySpeakerCabinetPanel = lazy(() =>
  import('./AudioRotarySpeakerCabinetPanel').then((mod) => ({
    default: mod.AudioRotarySpeakerCabinetPanel,
  })),
);

const LazyAudioAnalogVocoderBankPanel = lazy(() =>
  import('./AudioAnalogVocoderBankPanel').then((mod) => ({
    default: mod.AudioAnalogVocoderBankPanel,
  })),
);

const LazyAudioTapeDelaySpringMatrixPanel = lazy(() =>
  import('./AudioTapeDelaySpringMatrixPanel').then((mod) => ({
    default: mod.AudioTapeDelaySpringMatrixPanel,
  })),
);

const LazyAudioMasteringSoftClipperPanel = lazy(() =>
  import('./AudioMasteringSoftClipperPanel').then((mod) => ({
    default: mod.AudioMasteringSoftClipperPanel,
  })),
);

const LazyAudioDeclipperRestorerPanel = lazy(() =>
  import('./AudioDeclipperRestorerPanel').then((mod) => ({
    default: mod.AudioDeclipperRestorerPanel,
  })),
);

const LazyAudioImpulseDeclickRestorerPanel = lazy(() =>
  import('./AudioImpulseDeclickRestorerPanel').then((mod) => ({
    default: mod.AudioImpulseDeclickRestorerPanel,
  })),
);

const LazyAudioAzimuthPhaseAlignPanel = lazy(() =>
  import('./AudioAzimuthPhaseAlignPanel').then((mod) => ({
    default: mod.AudioAzimuthPhaseAlignPanel,
  })),
);

const LazyAudioFletcherMunsonContourPanel = lazy(() =>
  import('./AudioFletcherMunsonContourPanel').then((mod) => ({
    default: mod.AudioFletcherMunsonContourPanel,
  })),
);

const LazyAudioOptoLevelingAmpPanel = lazy(() =>
  import('./AudioOptoLevelingAmpPanel').then((mod) => ({
    default: mod.AudioOptoLevelingAmpPanel,
  })),
);

const LazyAudioPultecProgramEqPanel = lazy(() =>
  import('./AudioPultecProgramEqPanel').then((mod) => ({
    default: mod.AudioPultecProgramEqPanel,
  })),
);

const LazyAudioVariMuBusCompressorPanel = lazy(() =>
  import('./AudioVariMuBusCompressorPanel').then((mod) => ({
    default: mod.AudioVariMuBusCompressorPanel,
  })),
);

const LazyAudioBbdDimensionChorusPanel = lazy(() =>
  import('./AudioBbdDimensionChorusPanel').then((mod) => ({
    default: mod.AudioBbdDimensionChorusPanel,
  })),
);

export interface AudioMixerPanelProps {
  /** Optional explicit initial track ID to focus. */
  initialTrackId?: string;
  /** Optional close handler for docked workspace views. */
  onClose?: () => void;
  /** Optional callback fired when Audio Spatializer & Haas Panning config updates. */
  onAudioSpatializerChange?: (
    config: Readonly<AudioSpatializerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Transient Shaper & Punch config updates. */
  onAudioTransientShaperChange?: (
    config: Readonly<AudioTransientShaperConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Pitch Shifter & Tape Varispeed config updates. */
  onAudioPitchVarispeedChange?: (
    config: Readonly<AudioPitchVarispeedConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Tape Saturation & Harmonic Exciter config updates. */
  onAudioTapeSaturationChange?: (
    config: Readonly<AudioTapeSaturationConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Multi-Band Compressor & Broadcast Voice Leveler config updates. */
  onAudioMultibandCompChange?: (
    config: Readonly<AudioMultibandCompConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio De-Esser, Plosive Guard & Sibilance Control config updates. */
  onAudioDeEsserPlosiveChange?: (
    config: Readonly<AudioDeEsserPlosiveConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Sub-Bass Harmonics, Bass Enhancer & Low-End Tightener config updates. */
  onAudioSubBassEnhancerChange?: (
    config: Readonly<AudioSubBassEnhancerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Studio Room Reverb, Early Reflections & Ambience Space config updates. */
  onAudioRoomReverbChange?: (
    config: Readonly<AudioRoomReverbConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Mastering Brickwall True-Peak Limiter & LUFS Maximizer config updates. */
  onAudioTruePeakLimiterChange?: (
    config: Readonly<AudioTruePeakLimiterConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Parametric 5-Band Mastering EQ & Linear-Phase Shelf config updates. */
  onAudioParametricEqChange?: (
    config: Readonly<AudioParametricEqConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Dynamic Spectral Noise Reduction & Hum/Buzz Notch config updates. */
  onAudioSpectralDenoiseHumChange?: (
    config: Readonly<AudioSpectralDenoiseHumConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Dialogue Ducking, Sidechain Auto-Leveler & Broadcast Mix Glue config updates. */
  onAudioDialogueDuckingChange?: (
    config: Readonly<AudioDialogueDuckingConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Voice Clarity, Broadcast Exciter & Dynamic Presence EQ config updates. */
  onAudioVoiceClarityExciterChange?: (
    config: Readonly<AudioVoiceClarityExciterConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Mid/Side Matrix, Mono Bass Tightener & Phase Correlation config updates. */
  onAudioMidSideMatrixChange?: (
    config: Readonly<AudioMidSideMatrixConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Dynamic Chorus, Ensemble Doubler & Haas Micro-Delay config updates. */
  onAudioChorusDoublerChange?: (
    config: Readonly<AudioChorusDoublerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Dynamic Sidechain Gate, Expander & Breath/Click Reducer config updates. */
  onAudioDynamicExpanderGateChange?: (
    config: Readonly<AudioDynamicExpanderGateConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Baxandall Tilt EQ & Stereo Air Enhancer config updates. */
  onAudioBaxandallTiltEqChange?: (
    config: Readonly<AudioBaxandallTiltEqConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Delay, Ping-Pong Echo & Tape Feedback config updates. */
  onAudioStereoTapeDelayChange?: (
    config: Readonly<AudioStereoTapeDelayConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Phaser, Flanger & Comb Resonator config updates. */
  onAudioPhaserFlangerChange?: (
    config: Readonly<AudioPhaserFlangerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Bitcrusher, Sample-Rate Reducer & Lo-Fi Vinyl Crackle config updates. */
  onAudioLofiBitcrusherChange?: (
    config: Readonly<AudioLofiBitcrusherConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Dynamic Tremolo, Auto-Pan & Rhythmic Stereo Gate config updates. */
  onAudioTremoloAutoPanChange?: (
    config: Readonly<AudioTremoloAutoPanConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Binaural Headphone Crossfeed & Studio Monitor Calibration config updates. */
  onAudioBinauralCrossfeedChange?: (
    config: Readonly<AudioBinauralCrossfeedConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Auto-Wah, Envelope Filter & Dynamic Resonance Sweeper config updates. */
  onAudioEnvelopeFilterWahChange?: (
    config: Readonly<AudioEnvelopeFilterWahConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Parallel New York Compression, Saturation Blend & Bus Glue config updates. */
  onAudioParallelBusGlueChange?: (
    config: Readonly<AudioParallelBusGlueConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Harmonic Sub-Octave Synthesizer & Octave-Up Shimmer config updates. */
  onAudioSubOctaveShimmerChange?: (
    config: Readonly<AudioSubOctaveShimmerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Multiband Stereo Exciter, Tube Presence Harmonics & High-Frequency Air Sculptor config updates. */
  onAudioMultibandTubeExciterChange?: (
    config: Readonly<AudioMultibandTubeExciterConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Dialogue De-Boxer, Dynamic Nasal Notch & Vocal Clarity Restorer config updates. */
  onAudioDialogueDeboxerClarityChange?: (
    config: Readonly<AudioDialogueDeboxerClarityConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Cinematic Doppler Shift, Distance Air-Absorption & Stereo Pan-Trajectory config updates. */
  onAudioDopplerDistanceChange?: (
    config: Readonly<AudioDopplerDistanceConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Vinyl/Tape Pitch Wow, Flutter & Warm Lo-Fi Character config updates. */
  onAudioTapeWowFlutterChange?: (
    config: Readonly<AudioTapeWowFlutterConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Spectral De-Reverb, Room Tail Suppressor & Dialogue Dryness config updates. */
  onAudioSpectralDereverbChange?: (
    config: Readonly<AudioSpectralDereverbConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Harmonic Sub-Bass Tightener, Phase-Aligned Low-End Sculptor & Club Mono-Sub config updates. */
  onAudioPhaseAlignedSubSculptorChange?: (
    config: Readonly<AudioPhaseAlignedSubSculptorConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Dialogue Intelligibility Enhancer, Spectral Formant Presence & Consonant Clarity config updates. */
  onAudioDialogueIntelligibilityChange?: (
    config: Readonly<AudioDialogueIntelligibilityConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Vintage Plate & Spring Reverb Damping, Pre-Delay & Tail Ducking config updates. */
  onAudioPlateSpringReverbChange?: (
    config: Readonly<AudioPlateSpringReverbConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Multiband Stereo Dynamic De-Harsher & Resonance Suppressor config updates. */
  onAudioDynamicResonanceChange?: (
    config: Readonly<AudioDynamicResonanceConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Stereo Harmonic Exciter, Analog Console Transformer & Bus Tape Glue config updates. */
  onAudioAnalogConsoleGlueChange?: (
    config: Readonly<AudioAnalogConsoleGlueConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Multiband Transient Envelope Shaper, Sub-Harmonic Punch & Room Decay Controller config updates. */
  onAudioTransientEnvelopeShaperChange?: (
    config: Readonly<AudioTransientEnvelopeShaperConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Acoustic Worldizer, Speaker Impulse & Environmental Distance Simulator config updates. */
  onAudioAcousticWorldizerChange?: (
    config: Readonly<AudioAcousticWorldizerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Psychoacoustic Vocal Formant Shifter, Timbre Morpher & Harmony Doubler config updates. */
  onAudioFormantTimbreMorpherChange?: (
    config: Readonly<AudioFormantTimbreMorpherConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Multi-Tap Rhythmic Stereo Ping-Pong Delay, Ducking Echo & Tape Feedback config updates. */
  onAudioRhythmicDuckingDelayChange?: (
    config: Readonly<AudioRhythmicDuckingDelayConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Vinyl Mastering RIAA Curve, Elliptical Low-End Monoizer & Groove Sibilance Limiter config updates. */
  onAudioVinylRiaaMasteringChange?: (
    config: Readonly<AudioVinylRiaaMasteringConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Rotary Speaker Cabinet, Dual-Rotor Doppler & Tube Preamp config updates. */
  onAudioRotarySpeakerCabinetChange?: (
    config: Readonly<AudioRotarySpeakerCabinetConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast 16-Band Analog Vocoder, Carrier Synth Formant Bank & Unvoiced Sibilance Bypass config updates. */
  onAudioAnalogVocoderBankChange?: (
    config: Readonly<AudioAnalogVocoderBankConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Mastering Tape Delay Matrix, Spring Tank Diffusion & Mid/Side Echo Ducking config updates. */
  onAudioTapeDelaySpringMatrixChange?: (
    config: Readonly<AudioTapeDelaySpringMatrixConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Mastering Soft-Clipper, Oversampled Crest-Factor Sculptor & Harmonic Ceiling config updates. */
  onAudioMasteringSoftClipperChange?: (
    config: Readonly<AudioMasteringSoftClipperConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo De-Clipper, Peak Interpolator & Distorted Transient Restorer config updates. */
  onAudioDeclipperRestorerChange?: (
    config: Readonly<AudioDeclipperRestorerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Vinyl Crackle, Impulse De-Click & Tape Splice Restorer config updates. */
  onAudioImpulseDeclickRestorerChange?: (
    config: Readonly<AudioImpulseDeclickRestorerConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Spectral Phase Linearizer, Azimuth Alignment & Tape Head Skew Corrector config updates. */
  onAudioAzimuthPhaseAlignChange?: (
    config: Readonly<AudioAzimuthPhaseAlignConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Fletcher-Munson Equal-Loudness Contour & Reference Monitor Calibration config updates. */
  onAudioFletcherMunsonContourChange?: (
    config: Readonly<AudioFletcherMunsonContourConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Optical T4B Opto-Cell Leveling Amplifier & Program-Dependent Release config updates. */
  onAudioOptoLevelingAmpChange?: (
    config: Readonly<AudioOptoLevelingAmpConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Passive Pultec-Style Dual-Band Boost/Attenuate Program EQ & Transformer Iron Saturation config updates. */
  onAudioPultecProgramEqChange?: (
    config: Readonly<AudioPultecProgramEqConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Vari-Mu Vacuum-Tube Mastering Bus Compressor & Harmonic Transformer Bloom config updates. */
  onAudioVariMuBusCompressorChange?: (
    config: Readonly<AudioVariMuBusCompressorConfig>,
    summary: string,
  ) => void;
  /** Optional callback fired when Audio Broadcast Stereo Analog BBD Bucket-Brigade Ensemble Dimension Chorus & Clock-Noise Compander config updates. */
  onAudioBbdDimensionChorusChange?: (
    config: Readonly<AudioBbdDimensionChorusConfig>,
    summary: string,
  ) => void;
  className?: string;
}

function formatDb(value: number): string {
  const rounded = Number(value.toFixed(1));
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

export function AudioMixerPanel({
  initialTrackId,
  onClose,
  onAudioSpatializerChange,
  onAudioTransientShaperChange,
  onAudioPitchVarispeedChange,
  onAudioTapeSaturationChange,
  onAudioMultibandCompChange,
  onAudioDeEsserPlosiveChange,
  onAudioSubBassEnhancerChange,
  onAudioRoomReverbChange,
  onAudioTruePeakLimiterChange,
  onAudioParametricEqChange,
  onAudioSpectralDenoiseHumChange,
  onAudioDialogueDuckingChange,
  onAudioVoiceClarityExciterChange,
  onAudioMidSideMatrixChange,
  onAudioChorusDoublerChange,
  onAudioDynamicExpanderGateChange,
  onAudioBaxandallTiltEqChange,
  onAudioStereoTapeDelayChange,
  onAudioPhaserFlangerChange,
  onAudioLofiBitcrusherChange,
  onAudioTremoloAutoPanChange,
  onAudioBinauralCrossfeedChange,
  onAudioEnvelopeFilterWahChange,
  onAudioParallelBusGlueChange,
  onAudioSubOctaveShimmerChange,
  onAudioMultibandTubeExciterChange,
  onAudioDialogueDeboxerClarityChange,
  onAudioDopplerDistanceChange,
  onAudioTapeWowFlutterChange,
  onAudioSpectralDereverbChange,
  onAudioPhaseAlignedSubSculptorChange,
  onAudioDialogueIntelligibilityChange,
  onAudioPlateSpringReverbChange,
  onAudioDynamicResonanceChange,
  onAudioAnalogConsoleGlueChange,
  onAudioTransientEnvelopeShaperChange,
  onAudioAcousticWorldizerChange,
  onAudioFormantTimbreMorpherChange,
  onAudioRhythmicDuckingDelayChange,
  onAudioVinylRiaaMasteringChange,
  onAudioRotarySpeakerCabinetChange,
  onAudioAnalogVocoderBankChange,
  onAudioTapeDelaySpringMatrixChange,
  onAudioMasteringSoftClipperChange,
  onAudioDeclipperRestorerChange,
  onAudioImpulseDeclickRestorerChange,
  onAudioAzimuthPhaseAlignChange,
  onAudioFletcherMunsonContourChange,
  onAudioOptoLevelingAmpChange,
  onAudioPultecProgramEqChange,
  onAudioVariMuBusCompressorChange,
  onAudioBbdDimensionChorusChange,
  className,
}: AudioMixerPanelProps) {
  const {
    tracks,
    clips,
    trackAudioDsp,
    setTrackAudioDsp,
    applyTrackAudioPreset,
    autoDuckMusicUnderDialogue,
    setTrackVolume,
    toggleTrackMute,
    toggleTrackSolo,
  } = useEditorStore(
    useShallow((s) => ({
      tracks: s.tracks,
      clips: s.clips,
      trackAudioDsp: s.trackAudioDsp,
      setTrackAudioDsp: s.setTrackAudioDsp,
      applyTrackAudioPreset: s.applyTrackAudioPreset,
      autoDuckMusicUnderDialogue: s.autoDuckMusicUnderDialogue,
      setTrackVolume: s.setTrackVolume,
      toggleTrackMute: s.toggleTrackMute,
      toggleTrackSolo: s.toggleTrackSolo,
    })),
  );

  // Audio-capable channel strips (audio + video tracks; fallback to all tracks if needed)
  const mixerTracks = useMemo(() => {
    const audioCapable = tracks.filter((t) => t.type === 'audio' || t.type === 'video');
    return audioCapable.length > 0 ? audioCapable : tracks;
  }, [tracks]);

  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => {
    if (initialTrackId) return initialTrackId;
    const firstAudio = mixerTracks.find((t) => t.type === 'audio');
    return firstAudio?.id ?? mixerTracks[0]?.id ?? '';
  });

  const activeTrack = useMemo(() => {
    const found = mixerTracks.find((t) => t.id === selectedTrackId);
    if (found) return found;
    return mixerTracks.find((t) => t.type === 'audio') ?? mixerTracks[0] ?? null;
  }, [mixerTracks, selectedTrackId]);

  const dspMap = useMemo(
    () => new Map<string, TrackAudioDspConfig>(Object.entries(trackAudioDsp)),
    [trackAudioDsp],
  );

  const activeConfig: TrackAudioDspConfig = useMemo(() => {
    if (!activeTrack) return { ...DEFAULT_TRACK_AUDIO_DSP };
    return dspMap.get(activeTrack.id) ?? { ...DEFAULT_TRACK_AUDIO_DSP };
  }, [activeTrack, dspMap]);

  // Pick a sensible dialogue source track different from the active music track
  const duckDialogueTrack = useMemo(() => {
    if (!activeTrack) return null;
    const candidates = mixerTracks.filter((t) => t.id !== activeTrack.id);
    if (candidates.length === 0) return null;
    return candidates.find((t) => t.type === 'video') ?? candidates[0];
  }, [activeTrack, mixerTracks]);

  const activePresetLabel = useMemo(() => {
    const preset = AUDIO_DSP_PRESET_MAP.get(activeConfig.presetId);
    return preset ? preset.label : 'Custom DSP';
  }, [activeConfig.presetId]);

  const [selectedStandardId, setSelectedStandardId] = useState<LoudnessStandardId>('youtube');
  const [busMixState, setBusMixState] = useState<AudioBusMixState>(() => createDefaultBusMixState());
  const [silencePresetId, setSilencePresetId] = useState<SilenceSensitivityPresetId>('standard');
  const [silenceJumpNote, setSilenceJumpNote] = useState<string>('');
  const [hotspotJumpNote, setHotspotJumpNote] = useState<string>('');
  const [eqPresetId, setEqPresetId] = useState<VoiceEqPresetId>(DEFAULT_PARAMETRIC_EQ_PRESET_ID);
  const [spatialExpanded, setSpatialExpanded] = useState<boolean>(true);
  const [spatialPresetId, setSpatialPresetId] = useState<SpatialAudioPresetId | null>(
    DEFAULT_SPATIAL_AUDIO_PRESET_ID,
  );
  const [spatialConfig, setSpatialConfig] = useState<SpatialAudioConfig>(() =>
    createBypassSpatialAudioConfig(),
  );

  const spatialSummary = useMemo(
    () => summarizeSpatialAudioConfig(spatialConfig),
    [spatialConfig],
  );

  const handleSelectSpatialPreset = (presetId: SpatialAudioPresetId) => {
    const preset = getSpatialAudioPreset(presetId);
    setSpatialPresetId(preset.id);
    setSpatialConfig(preset.config);
  };

  const handleUpdateSpatialConfig = (patch: Partial<SpatialAudioConfig>) => {
    setSpatialPresetId(null);
    setSpatialConfig((prev) => sanitizeSpatialAudioConfig({ ...prev, ...patch }));
  };

  const handleResetSpatialConfig = () => {
    const preset = getSpatialAudioPreset(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
    setSpatialPresetId(preset.id);
    setSpatialConfig(preset.config);
  };

  const [multibandExpanded, setMultibandExpanded] = useState<boolean>(true);
  const [multibandPresetId, setMultibandPresetId] = useState<MultibandPresetId | null>(
    DEFAULT_MULTIBAND_PRESET_ID,
  );
  const [multibandConfig, setMultibandConfig] = useState<MultibandDynamicsConfig>(() =>
    createBypassMultibandConfig(),
  );

  const multibandSummary = useMemo(
    () => summarizeMultibandConfig(multibandConfig),
    [multibandConfig],
  );

  const handleSelectMultibandPreset = (presetId: MultibandPresetId) => {
    const preset = getMultibandPreset(presetId);
    setMultibandPresetId(preset.id);
    setMultibandConfig(preset.config);
  };

  const handleUpdateMultibandConfig = (patch: Partial<MultibandDynamicsConfig>) => {
    setMultibandPresetId(null);
    setMultibandConfig((prev) =>
      sanitizeMultibandConfig({ ...prev, ...patch, bypass: false }),
    );
  };

  const handleResetMultibandConfig = () => {
    const preset = getMultibandPreset(DEFAULT_MULTIBAND_PRESET_ID);
    setMultibandPresetId(preset.id);
    setMultibandConfig(preset.config);
  };

  const [harmonicExpanded, setHarmonicExpanded] = useState<boolean>(true);
  const [harmonicPresetId, setHarmonicPresetId] = useState<HarmonicWarmthPresetId | null>(
    DEFAULT_HARMONIC_WARMTH_PRESET_ID,
  );
  const [harmonicConfig, setHarmonicConfig] = useState<HarmonicWarmthConfig>(() =>
    createBypassHarmonicWarmthConfig(),
  );

  const harmonicSummary = useMemo(
    () => summarizeHarmonicWarmthConfig(harmonicConfig),
    [harmonicConfig],
  );

  const handleSelectHarmonicPreset = (presetId: HarmonicWarmthPresetId) => {
    const preset = getHarmonicWarmthPreset(presetId);
    setHarmonicPresetId(preset.id);
    setHarmonicConfig(preset.config);
  };

  const handleUpdateHarmonicConfig = (patch: Partial<HarmonicWarmthConfig>) => {
    setHarmonicPresetId(null);
    setHarmonicConfig((prev) =>
      normalizeHarmonicWarmthConfig({ ...prev, ...patch, enabled: true }),
    );
  };

  const handleResetHarmonicConfig = () => {
    const preset = getHarmonicWarmthPreset(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
    setHarmonicPresetId(preset.id);
    setHarmonicConfig(preset.config);
  };

  const [transientExpanded, setTransientExpanded] = useState<boolean>(true);
  const [transientPresetId, setTransientPresetId] = useState<TransientDereverbPresetId | null>(
    DEFAULT_TRANSIENT_DEREVERB_PRESET_ID,
  );
  const [transientConfig, setTransientConfig] = useState<TransientDereverbConfig>(() =>
    createBypassTransientDereverbConfig(),
  );

  const transientSummary = useMemo(
    () => summarizeTransientDereverbConfig(transientConfig),
    [transientConfig],
  );

  const handleSelectTransientPreset = (presetId: TransientDereverbPresetId) => {
    const preset = getTransientDereverbPreset(presetId);
    setTransientPresetId(preset.id);
    setTransientConfig(preset.config);
  };

  const handleUpdateTransientConfig = (patch: Partial<TransientDereverbConfig>) => {
    setTransientPresetId(null);
    setTransientConfig((prev) =>
      normalizeTransientDereverbConfig({ ...prev, ...patch, enabled: true }),
    );
  };

  const handleResetTransientConfig = () => {
    const preset = getTransientDereverbPreset(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
    setTransientPresetId(preset.id);
    setTransientConfig(preset.config);
  };

  const [noiseReductionExpanded, setNoiseReductionExpanded] = useState<boolean>(true);
  const [noiseReductionPresetId, setNoiseReductionPresetId] =
    useState<AudioNoiseReductionPresetId | null>(null);
  const [noiseReductionConfig, setNoiseReductionConfig] = useState<AudioNoiseReductionConfig>(() =>
    createBypassAudioNoiseReductionConfig(),
  );

  const noiseReductionSummary = useMemo(
    () => summarizeNoiseReductionConfig(noiseReductionConfig),
    [noiseReductionConfig],
  );

  const handleSelectNoiseReductionPreset = (presetId: AudioNoiseReductionPresetId) => {
    const preset = getAudioNoiseReductionPresetById(presetId);
    if (!preset) return;
    setNoiseReductionPresetId(preset.id);
    setNoiseReductionConfig(preset.config);
  };

  const handleUpdateNoiseReductionConfig = (patch: Partial<AudioNoiseReductionConfig>) => {
    setNoiseReductionPresetId(null);
    setNoiseReductionConfig((prev) =>
      normalizeAudioNoiseReductionConfig({ ...prev, ...patch, enabled: true }),
    );
  };

  const handleResetNoiseReductionConfig = () => {
    setNoiseReductionPresetId(null);
    setNoiseReductionConfig(createBypassAudioNoiseReductionConfig());
  };

  const [stereoImagerExpanded, setStereoImagerExpanded] = useState<boolean>(true);
  const [stereoImagerPresetId, setStereoImagerPresetId] =
    useState<StereoImagerPresetId | null>(null);
  const [stereoImagerConfig, setStereoImagerConfig] = useState<StereoImagerConfig>(() =>
    createBypassStereoImagerConfig(),
  );

  const stereoImagerSummary = useMemo(
    () => summarizeStereoImagerConfig(stereoImagerConfig),
    [stereoImagerConfig],
  );

  const handleSelectStereoImagerPreset = (presetId: StereoImagerPresetId) => {
    const preset = getStereoImagerPresetById(presetId);
    if (!preset) return;
    setStereoImagerPresetId(preset.id);
    setStereoImagerConfig(preset.config);
  };

  const handleUpdateStereoImagerConfig = (patch: Partial<StereoImagerConfig>) => {
    setStereoImagerPresetId(null);
    setStereoImagerConfig((prev) =>
      normalizeStereoImagerConfig({ ...prev, ...patch, enabled: true }),
    );
  };

  const handleResetStereoImagerConfig = () => {
    setStereoImagerPresetId(null);
    setStereoImagerConfig(createBypassStereoImagerConfig());
  };

  const [stereoDelayExpanded, setStereoDelayExpanded] = useState<boolean>(true);
  const [stereoDelayPresetId, setStereoDelayPresetId] =
    useState<StereoDelayPresetId | null>(null);
  const [stereoDelayConfig, setStereoDelayConfig] = useState<StereoDelayConfig>(() =>
    createBypassStereoDelayConfig(),
  );

  const stereoDelaySummary = useMemo(
    () => summarizeStereoDelayConfig(stereoDelayConfig),
    [stereoDelayConfig],
  );

  const handleSelectStereoDelayPreset = (presetId: StereoDelayPresetId) => {
    const preset = getStereoDelayPresetById(presetId);
    if (!preset) return;
    setStereoDelayPresetId(preset.id);
    setStereoDelayConfig(preset.config);
  };

  const handleUpdateStereoDelayConfig = (patch: Partial<StereoDelayConfig>) => {
    setStereoDelayPresetId(null);
    setStereoDelayConfig((prev) =>
      normalizeStereoDelayConfig({
        ...prev,
        ...patch,
        enabled: true,
        wetMix:
          patch.wetMix !== undefined
            ? patch.wetMix
            : prev.wetMix <= 0
              ? 0.3
              : prev.wetMix,
      }),
    );
  };

  const handleResetStereoDelayConfig = () => {
    setStereoDelayPresetId(null);
    setStereoDelayConfig(createBypassStereoDelayConfig());
  };

  const [stereoModulationExpanded, setStereoModulationExpanded] = useState<boolean>(true);
  const [stereoModulationPresetId, setStereoModulationPresetId] = useState<string | null>(null);
  const [stereoModulationConfig, setStereoModulationConfig] = useState<StereoModulationConfig>(() =>
    createBypassStereoModulationConfig(),
  );

  const stereoModulationSummary = useMemo(
    () => summarizeStereoModulationConfig(stereoModulationConfig),
    [stereoModulationConfig],
  );

  const handleSelectStereoModulationPreset = (presetId: string) => {
    const preset = getStereoModulationPresetById(presetId);
    setStereoModulationPresetId(preset.id);
    setStereoModulationConfig(preset.config);
  };

  const handleUpdateStereoModulationConfig = (patch: Partial<StereoModulationConfig>) => {
    setStereoModulationPresetId(null);
    setStereoModulationConfig((prev) =>
      normalizeStereoModulationConfig({
        ...prev,
        ...patch,
        presetId: 'custom',
        enabled: true,
        wetMix:
          patch.wetMix !== undefined
            ? patch.wetMix
            : prev.wetMix <= 0
              ? 0.42
              : prev.wetMix,
      }),
    );
  };

  const handleResetStereoModulationConfig = () => {
    setStereoModulationPresetId(null);
    setStereoModulationConfig(createBypassStereoModulationConfig());
  };

  const [audioSpatializerExpanded, setAudioSpatializerExpanded] = useState<boolean>(true);
  const [audioSpatializerPresetId, setAudioSpatializerPresetId] =
    useState<AudioSpatializerPresetId | null>(null);
  const [audioSpatializerConfig, setAudioSpatializerConfig] = useState<
    Readonly<AudioSpatializerConfig>
  >(() => createBypassAudioSpatializerConfig());

  const audioSpatializerSummary = useMemo(
    () => summarizeAudioSpatializerConfig(audioSpatializerConfig),
    [audioSpatializerConfig],
  );

  const commitAudioSpatializerConfig = (
    nextConfig: Partial<AudioSpatializerConfig>,
    nextPresetId: AudioSpatializerPresetId | null,
  ) => {
    const normalized = normalizeAudioSpatializerConfig(nextConfig);
    setAudioSpatializerPresetId(nextPresetId);
    setAudioSpatializerConfig(normalized);
    onAudioSpatializerChange?.(normalized, summarizeAudioSpatializerConfig(normalized));
  };

  const handleSelectAudioSpatializerPreset = (presetId: AudioSpatializerPresetId) => {
    const preset = getAudioSpatializerPresetById(presetId);
    commitAudioSpatializerConfig(preset.config, preset.id);
  };

  const handleUpdateAudioSpatializerConfig = (patch: Partial<AudioSpatializerConfig>) => {
    const nextDryWet =
      patch.dryWetPct !== undefined
        ? patch.dryWetPct
        : audioSpatializerConfig.dryWetPct <= 0
          ? 75
          : audioSpatializerConfig.dryWetPct;
    commitAudioSpatializerConfig(
      {
        ...audioSpatializerConfig,
        ...patch,
        enabled: nextDryWet > 0,
        dryWetPct: nextDryWet,
      },
      null,
    );
  };

  const handleResetAudioSpatializerConfig = () => {
    commitAudioSpatializerConfig(createBypassAudioSpatializerConfig(), null);
  };

  const [transientShaperExpanded, setTransientShaperExpanded] = useState<boolean>(true);
  const [transientShaperPresetId, setTransientShaperPresetId] =
    useState<TransientShaperPresetId | null>(null);
  const [transientShaperConfig, setTransientShaperConfig] = useState<
    Readonly<AudioTransientShaperConfig>
  >(() => createBypassAudioTransientShaperConfig());

  const transientShaperSummary = useMemo(
    () => summarizeAudioTransientShaperConfig(transientShaperConfig),
    [transientShaperConfig],
  );

  const commitAudioTransientShaperConfig = (
    nextConfig: Partial<AudioTransientShaperConfig>,
    nextPresetId: TransientShaperPresetId | null,
  ) => {
    const normalized = normalizeAudioTransientShaperConfig(nextConfig);
    setTransientShaperPresetId(nextPresetId);
    setTransientShaperConfig(normalized);
    onAudioTransientShaperChange?.(normalized, summarizeAudioTransientShaperConfig(normalized));
  };

  const handleSelectTransientShaperPreset = (presetId: TransientShaperPresetId) => {
    const preset = getAudioTransientShaperPresetById(presetId);
    commitAudioTransientShaperConfig(preset.config, preset.id);
  };

  const handleUpdateTransientShaperConfig = (patch: Partial<AudioTransientShaperConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : transientShaperConfig.mix <= 0
          ? 0.85
          : transientShaperConfig.mix;
    commitAudioTransientShaperConfig(
      {
        ...transientShaperConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetTransientShaperConfig = () => {
    commitAudioTransientShaperConfig(createBypassAudioTransientShaperConfig(), null);
  };

  const [pitchVarispeedExpanded, setPitchVarispeedExpanded] = useState<boolean>(true);
  const [pitchVarispeedPresetId, setPitchVarispeedPresetId] =
    useState<AudioPitchVarispeedPresetId | null>(null);
  const [pitchVarispeedConfig, setPitchVarispeedConfig] = useState<
    Readonly<AudioPitchVarispeedConfig>
  >(() => createBypassAudioPitchVarispeedConfig());

  const pitchVarispeedSummary = useMemo(
    () => summarizeAudioPitchVarispeedConfig(pitchVarispeedConfig),
    [pitchVarispeedConfig],
  );

  const commitAudioPitchVarispeedConfig = (
    nextConfig: Partial<AudioPitchVarispeedConfig>,
    nextPresetId: AudioPitchVarispeedPresetId | null,
  ) => {
    const normalized = normalizeAudioPitchVarispeedConfig(nextConfig);
    setPitchVarispeedPresetId(nextPresetId);
    setPitchVarispeedConfig(normalized);
    onAudioPitchVarispeedChange?.(normalized, summarizeAudioPitchVarispeedConfig(normalized));
  };

  const handleSelectPitchVarispeedPreset = (presetId: AudioPitchVarispeedPresetId) => {
    const preset = getAudioPitchVarispeedPresetById(presetId);
    commitAudioPitchVarispeedConfig(preset.config, preset.id);
  };

  const handleUpdatePitchVarispeedConfig = (patch: Partial<AudioPitchVarispeedConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : pitchVarispeedConfig.mix <= 0
          ? 1
          : pitchVarispeedConfig.mix;
    commitAudioPitchVarispeedConfig(
      {
        ...pitchVarispeedConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetPitchVarispeedConfig = () => {
    commitAudioPitchVarispeedConfig(createBypassAudioPitchVarispeedConfig(), null);
  };

  const [tapeSaturationExpanded, setTapeSaturationExpanded] = useState<boolean>(true);
  const [tapeSaturationPresetId, setTapeSaturationPresetId] =
    useState<AudioTapeSaturationPresetId | null>(null);
  const [tapeSaturationConfig, setTapeSaturationConfig] = useState<
    Readonly<AudioTapeSaturationConfig>
  >(() => createBypassAudioTapeSaturationConfig());

  const tapeSaturationSummary = useMemo(
    () => summarizeAudioTapeSaturationConfig(tapeSaturationConfig),
    [tapeSaturationConfig],
  );

  const commitAudioTapeSaturationConfig = (
    nextConfig: Partial<AudioTapeSaturationConfig>,
    nextPresetId: AudioTapeSaturationPresetId | null,
  ) => {
    const normalized = normalizeAudioTapeSaturationConfig(nextConfig);
    setTapeSaturationPresetId(nextPresetId);
    setTapeSaturationConfig(normalized);
    onAudioTapeSaturationChange?.(normalized, summarizeAudioTapeSaturationConfig(normalized));
  };

  const handleSelectTapeSaturationPreset = (presetId: AudioTapeSaturationPresetId) => {
    const preset = getAudioTapeSaturationPresetById(presetId);
    commitAudioTapeSaturationConfig(preset.config, preset.id);
  };

  const handleUpdateTapeSaturationConfig = (patch: Partial<AudioTapeSaturationConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : tapeSaturationConfig.mix <= 0
          ? 75
          : tapeSaturationConfig.mix;
    commitAudioTapeSaturationConfig(
      {
        ...tapeSaturationConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetTapeSaturationConfig = () => {
    commitAudioTapeSaturationConfig(createBypassAudioTapeSaturationConfig(), null);
  };

  const [audioMultibandCompExpanded, setAudioMultibandCompExpanded] = useState<boolean>(true);
  const [audioMultibandCompPresetId, setAudioMultibandCompPresetId] =
    useState<AudioMultibandCompPresetId | null>(null);
  const [audioMultibandCompConfig, setAudioMultibandCompConfig] = useState<
    Readonly<AudioMultibandCompConfig>
  >(() => createBypassAudioMultibandCompConfig());

  const audioMultibandCompSummary = useMemo(
    () => summarizeAudioMultibandCompConfig(audioMultibandCompConfig),
    [audioMultibandCompConfig],
  );

  const commitAudioMultibandCompConfig = (
    nextConfig: Partial<AudioMultibandCompConfig>,
    nextPresetId: AudioMultibandCompPresetId | null,
  ) => {
    const normalized = normalizeAudioMultibandCompConfig(nextConfig);
    setAudioMultibandCompPresetId(nextPresetId);
    setAudioMultibandCompConfig(normalized);
    onAudioMultibandCompChange?.(normalized, summarizeAudioMultibandCompConfig(normalized));
  };

  const handleSelectAudioMultibandCompPreset = (presetId: AudioMultibandCompPresetId) => {
    const preset = getAudioMultibandCompPresetById(presetId);
    commitAudioMultibandCompConfig(preset.config, preset.id);
  };

  const handleUpdateAudioMultibandCompConfig = (patch: Partial<AudioMultibandCompConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioMultibandCompConfig.mix <= 0
          ? 90
          : audioMultibandCompConfig.mix;
    const nextLevelerStrength =
      patch.voiceLevelerStrength !== undefined
        ? patch.voiceLevelerStrength
        : audioMultibandCompConfig.voiceLevelerStrength <= 0 &&
            patch.voiceLevelerTargetDbfs !== undefined
          ? 75
          : audioMultibandCompConfig.voiceLevelerStrength;
    const nextMidBand = patch.midBand
      ? {
          ...audioMultibandCompConfig.midBand,
          ...patch.midBand,
          ratio:
            patch.midBand.ratio !== undefined
              ? patch.midBand.ratio
              : audioMultibandCompConfig.midBand.ratio <= 1
                ? 3.0
                : audioMultibandCompConfig.midBand.ratio,
        }
      : audioMultibandCompConfig.midBand;
    commitAudioMultibandCompConfig(
      {
        ...audioMultibandCompConfig,
        ...patch,
        midBand: nextMidBand,
        voiceLevelerStrength: nextLevelerStrength,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioMultibandCompConfig = () => {
    commitAudioMultibandCompConfig(createBypassAudioMultibandCompConfig(), null);
  };

  const [audioDeEsserPlosiveExpanded, setAudioDeEsserPlosiveExpanded] = useState<boolean>(true);
  const [audioDeEsserPlosivePresetId, setAudioDeEsserPlosivePresetId] =
    useState<AudioDeEsserPlosivePresetId | null>(null);
  const [audioDeEsserPlosiveConfig, setAudioDeEsserPlosiveConfig] = useState<
    Readonly<AudioDeEsserPlosiveConfig>
  >(() => createBypassAudioDeEsserPlosiveConfig());

  const audioDeEsserPlosiveSummary = useMemo(
    () => summarizeAudioDeEsserPlosiveConfig(audioDeEsserPlosiveConfig),
    [audioDeEsserPlosiveConfig],
  );

  const commitAudioDeEsserPlosiveConfig = (
    nextConfig: Partial<AudioDeEsserPlosiveConfig>,
    nextPresetId: AudioDeEsserPlosivePresetId | null,
  ) => {
    const normalized = normalizeAudioDeEsserPlosiveConfig(nextConfig);
    setAudioDeEsserPlosivePresetId(nextPresetId);
    setAudioDeEsserPlosiveConfig(normalized);
    onAudioDeEsserPlosiveChange?.(normalized, summarizeAudioDeEsserPlosiveConfig(normalized));
  };

  const handleSelectAudioDeEsserPlosivePreset = (presetId: AudioDeEsserPlosivePresetId) => {
    const preset = getAudioDeEsserPlosivePresetById(presetId);
    commitAudioDeEsserPlosiveConfig(preset.config, preset.id);
  };

  const handleUpdateAudioDeEsserPlosiveConfig = (
    patch: Partial<AudioDeEsserPlosiveConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioDeEsserPlosiveConfig.mix <= 0
          ? 100
          : audioDeEsserPlosiveConfig.mix;
    const nextMaxReductionDb =
      patch.maxReductionDb !== undefined
        ? patch.maxReductionDb
        : audioDeEsserPlosiveConfig.maxReductionDb <= 0
          ? 9
          : audioDeEsserPlosiveConfig.maxReductionDb;
    const nextPlosiveEnabled =
      patch.plosiveGuardEnabled !== undefined
        ? patch.plosiveGuardEnabled
        : patch.plosiveCutoffHz !== undefined
          ? true
          : audioDeEsserPlosiveConfig.plosiveGuardEnabled;
    const nextPlosiveClampDb =
      patch.plosiveClampDb !== undefined
        ? patch.plosiveClampDb
        : nextPlosiveEnabled && audioDeEsserPlosiveConfig.plosiveClampDb <= 0
          ? 12
          : audioDeEsserPlosiveConfig.plosiveClampDb;
    commitAudioDeEsserPlosiveConfig(
      {
        ...audioDeEsserPlosiveConfig,
        ...patch,
        maxReductionDb: nextMaxReductionDb,
        plosiveGuardEnabled: nextPlosiveEnabled,
        plosiveClampDb: nextPlosiveClampDb,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDeEsserPlosiveConfig = () => {
    commitAudioDeEsserPlosiveConfig(createBypassAudioDeEsserPlosiveConfig(), null);
  };

  const [audioSubBassExpanded, setAudioSubBassExpanded] = useState<boolean>(true);
  const [audioSubBassPresetId, setAudioSubBassPresetId] =
    useState<AudioSubBassEnhancerPresetId | null>(null);
  const [audioSubBassConfig, setAudioSubBassConfig] = useState<
    Readonly<AudioSubBassEnhancerConfig>
  >(() => createBypassAudioSubBassEnhancerConfig());

  const audioSubBassSummary = useMemo(
    () => summarizeAudioSubBassEnhancerConfig(audioSubBassConfig),
    [audioSubBassConfig],
  );

  const commitAudioSubBassConfig = (
    nextConfig: Partial<AudioSubBassEnhancerConfig>,
    nextPresetId: AudioSubBassEnhancerPresetId | null,
  ) => {
    const normalized = normalizeAudioSubBassEnhancerConfig(nextConfig);
    setAudioSubBassPresetId(nextPresetId);
    setAudioSubBassConfig(normalized);
    onAudioSubBassEnhancerChange?.(normalized, summarizeAudioSubBassEnhancerConfig(normalized));
  };

  const handleSelectAudioSubBassPreset = (presetId: AudioSubBassEnhancerPresetId) => {
    const preset = getAudioSubBassEnhancerPresetById(presetId);
    commitAudioSubBassConfig(preset.config, preset.id);
  };

  const handleUpdateAudioSubBassConfig = (patch: Partial<AudioSubBassEnhancerConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioSubBassConfig.mix <= 0
          ? 85
          : audioSubBassConfig.mix;
    commitAudioSubBassConfig(
      {
        ...audioSubBassConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioSubBassConfig = () => {
    commitAudioSubBassConfig(createBypassAudioSubBassEnhancerConfig(), null);
  };

  const [audioRoomReverbExpanded, setAudioRoomReverbExpanded] = useState<boolean>(true);
  const [audioRoomReverbPresetId, setAudioRoomReverbPresetId] =
    useState<AudioRoomReverbPresetId | null>(null);
  const [audioRoomReverbConfig, setAudioRoomReverbConfig] = useState<
    Readonly<AudioRoomReverbConfig>
  >(() => createBypassAudioRoomReverbConfig());

  const audioRoomReverbSummary = useMemo(
    () => summarizeAudioRoomReverbConfig(audioRoomReverbConfig),
    [audioRoomReverbConfig],
  );

  const commitAudioRoomReverbConfig = (
    nextConfig: Partial<AudioRoomReverbConfig>,
    nextPresetId: AudioRoomReverbPresetId | null,
  ) => {
    const normalized = normalizeAudioRoomReverbConfig(nextConfig);
    setAudioRoomReverbPresetId(nextPresetId);
    setAudioRoomReverbConfig(normalized);
    onAudioRoomReverbChange?.(normalized, summarizeAudioRoomReverbConfig(normalized));
  };

  const handleSelectAudioRoomReverbPreset = (presetId: AudioRoomReverbPresetId) => {
    const preset = getAudioRoomReverbPresetById(presetId);
    commitAudioRoomReverbConfig(preset.config, preset.id);
  };

  const handleUpdateAudioRoomReverbConfig = (patch: Partial<AudioRoomReverbConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioRoomReverbConfig.mix <= 0
          ? 24
          : audioRoomReverbConfig.mix;
    commitAudioRoomReverbConfig(
      {
        ...audioRoomReverbConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioRoomReverbConfig = () => {
    commitAudioRoomReverbConfig(createBypassAudioRoomReverbConfig(), null);
  };

  const [audioTruePeakLimiterExpanded, setAudioTruePeakLimiterExpanded] = useState<boolean>(true);
  const [audioTruePeakLimiterPresetId, setAudioTruePeakLimiterPresetId] =
    useState<AudioTruePeakLimiterPresetId | null>(null);
  const [audioTruePeakLimiterConfig, setAudioTruePeakLimiterConfig] = useState<
    Readonly<AudioTruePeakLimiterConfig>
  >(() => createBypassAudioTruePeakLimiterConfig());

  const audioTruePeakLimiterSummary = useMemo(
    () => summarizeAudioTruePeakLimiterConfig(audioTruePeakLimiterConfig),
    [audioTruePeakLimiterConfig],
  );

  const commitAudioTruePeakLimiterConfig = (
    nextConfig: Partial<AudioTruePeakLimiterConfig>,
    nextPresetId: AudioTruePeakLimiterPresetId | null,
  ) => {
    const normalized = normalizeAudioTruePeakLimiterConfig(nextConfig);
    setAudioTruePeakLimiterPresetId(nextPresetId);
    setAudioTruePeakLimiterConfig(normalized);
    onAudioTruePeakLimiterChange?.(
      normalized,
      summarizeAudioTruePeakLimiterConfig(normalized),
    );
  };

  const handleSelectAudioTruePeakLimiterPreset = (presetId: AudioTruePeakLimiterPresetId) => {
    const preset = getAudioTruePeakLimiterPresetById(presetId);
    commitAudioTruePeakLimiterConfig(preset.config, preset.id);
  };

  const handleUpdateAudioTruePeakLimiterConfig = (
    patch: Partial<AudioTruePeakLimiterConfig>,
  ) => {
    commitAudioTruePeakLimiterConfig(
      {
        ...audioTruePeakLimiterConfig,
        ...patch,
        enabled: true,
      },
      null,
    );
  };

  const handleResetAudioTruePeakLimiterConfig = () => {
    commitAudioTruePeakLimiterConfig(createBypassAudioTruePeakLimiterConfig(), null);
  };

  const [audioParametricEqExpanded, setAudioParametricEqExpanded] = useState<boolean>(true);
  const [audioParametricEqPresetId, setAudioParametricEqPresetId] =
    useState<AudioParametricEqPresetId | null>(null);
  const [audioParametricEqConfig, setAudioParametricEqConfig] = useState<
    Readonly<AudioParametricEqConfig>
  >(() => createBypassAudioParametricEqConfig());

  const audioParametricEqSummary = useMemo(
    () => summarizeAudioParametricEqConfig(audioParametricEqConfig),
    [audioParametricEqConfig],
  );

  const commitAudioParametricEqConfig = (
    nextConfig: Partial<AudioParametricEqConfig>,
    nextPresetId: AudioParametricEqPresetId | null,
  ) => {
    const normalized = normalizeAudioParametricEqConfig(nextConfig);
    setAudioParametricEqPresetId(nextPresetId);
    setAudioParametricEqConfig(normalized);
    onAudioParametricEqChange?.(normalized, summarizeAudioParametricEqConfig(normalized));
  };

  const handleSelectAudioParametricEqPreset = (presetId: AudioParametricEqPresetId) => {
    const preset = getAudioParametricEqPresetById(presetId);
    commitAudioParametricEqConfig(preset.config, preset.id);
  };

  const handleUpdateAudioParametricEqConfig = (patch: Partial<AudioParametricEqConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioParametricEqConfig.mix <= 0
          ? 100
          : audioParametricEqConfig.mix;
    commitAudioParametricEqConfig(
      {
        ...audioParametricEqConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioParametricEqConfig = () => {
    commitAudioParametricEqConfig(createBypassAudioParametricEqConfig(), null);
  };

  const [audioSpectralDenoiseHumExpanded, setAudioSpectralDenoiseHumExpanded] =
    useState<boolean>(true);
  const [audioSpectralDenoiseHumPresetId, setAudioSpectralDenoiseHumPresetId] =
    useState<AudioSpectralDenoiseHumPresetId | null>(null);
  const [audioSpectralDenoiseHumConfig, setAudioSpectralDenoiseHumConfig] = useState<
    Readonly<AudioSpectralDenoiseHumConfig>
  >(() => createBypassAudioSpectralDenoiseHumConfig());

  const audioSpectralDenoiseHumSummary = useMemo(
    () => summarizeAudioSpectralDenoiseHumConfig(audioSpectralDenoiseHumConfig),
    [audioSpectralDenoiseHumConfig],
  );

  const commitAudioSpectralDenoiseHumConfig = (
    nextConfig: Partial<AudioSpectralDenoiseHumConfig>,
    nextPresetId: AudioSpectralDenoiseHumPresetId | null,
  ) => {
    const normalized = normalizeAudioSpectralDenoiseHumConfig(nextConfig);
    setAudioSpectralDenoiseHumPresetId(nextPresetId);
    setAudioSpectralDenoiseHumConfig(normalized);
    onAudioSpectralDenoiseHumChange?.(
      normalized,
      summarizeAudioSpectralDenoiseHumConfig(normalized),
    );
  };

  const handleSelectAudioSpectralDenoiseHumPreset = (
    presetId: AudioSpectralDenoiseHumPresetId,
  ) => {
    const preset = getAudioSpectralDenoiseHumPresetById(presetId);
    if (!preset) return;
    commitAudioSpectralDenoiseHumConfig(preset.config, preset.id);
  };

  const handleUpdateAudioSpectralDenoiseHumConfig = (
    patch: Partial<AudioSpectralDenoiseHumConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioSpectralDenoiseHumConfig.mix <= 0
          ? 100
          : audioSpectralDenoiseHumConfig.mix;
    commitAudioSpectralDenoiseHumConfig(
      {
        ...audioSpectralDenoiseHumConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioSpectralDenoiseHumConfig = () => {
    commitAudioSpectralDenoiseHumConfig(createBypassAudioSpectralDenoiseHumConfig(), null);
  };

  const [audioDialogueDuckingExpanded, setAudioDialogueDuckingExpanded] =
    useState<boolean>(true);
  const [audioDialogueDuckingPresetId, setAudioDialogueDuckingPresetId] =
    useState<AudioDialogueDuckingPresetId | null>(null);
  const [audioDialogueDuckingConfig, setAudioDialogueDuckingConfig] = useState<
    Readonly<AudioDialogueDuckingConfig>
  >(() => createBypassAudioDialogueDuckingConfig());

  const audioDialogueDuckingSummary = useMemo(
    () => summarizeAudioDialogueDuckingConfig(audioDialogueDuckingConfig),
    [audioDialogueDuckingConfig],
  );

  const commitAudioDialogueDuckingConfig = (
    nextConfig: Partial<AudioDialogueDuckingConfig>,
    nextPresetId: AudioDialogueDuckingPresetId | null,
  ) => {
    const normalized = normalizeAudioDialogueDuckingConfig(nextConfig);
    setAudioDialogueDuckingPresetId(nextPresetId);
    setAudioDialogueDuckingConfig(normalized);
    onAudioDialogueDuckingChange?.(
      normalized,
      summarizeAudioDialogueDuckingConfig(normalized),
    );
  };

  const handleSelectAudioDialogueDuckingPreset = (
    presetId: AudioDialogueDuckingPresetId,
  ) => {
    const preset = getAudioDialogueDuckingPresetById(presetId);
    commitAudioDialogueDuckingConfig(preset.config, preset.id);
  };

  const handleUpdateAudioDialogueDuckingConfig = (
    patch: Partial<AudioDialogueDuckingConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioDialogueDuckingConfig.mix <= 0
          ? 1
          : audioDialogueDuckingConfig.mix;
    commitAudioDialogueDuckingConfig(
      {
        ...audioDialogueDuckingConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDialogueDuckingConfig = () => {
    commitAudioDialogueDuckingConfig(createBypassAudioDialogueDuckingConfig(), null);
  };

  const [audioVoiceClarityExciterExpanded, setAudioVoiceClarityExciterExpanded] =
    useState<boolean>(true);
  const [audioVoiceClarityExciterPresetId, setAudioVoiceClarityExciterPresetId] =
    useState<AudioVoiceClarityExciterPresetId | null>(null);
  const [audioVoiceClarityExciterConfig, setAudioVoiceClarityExciterConfig] = useState<
    Readonly<AudioVoiceClarityExciterConfig>
  >(() => createBypassAudioVoiceClarityExciterConfig());

  const audioVoiceClarityExciterSummary = useMemo(
    () => summarizeAudioVoiceClarityExciterConfig(audioVoiceClarityExciterConfig),
    [audioVoiceClarityExciterConfig],
  );

  const commitAudioVoiceClarityExciterConfig = (
    nextConfig: Partial<AudioVoiceClarityExciterConfig>,
    nextPresetId: AudioVoiceClarityExciterPresetId | null,
  ) => {
    const normalized = normalizeAudioVoiceClarityExciterConfig(nextConfig);
    setAudioVoiceClarityExciterPresetId(nextPresetId);
    setAudioVoiceClarityExciterConfig(normalized);
    onAudioVoiceClarityExciterChange?.(
      normalized,
      summarizeAudioVoiceClarityExciterConfig(normalized),
    );
  };

  const handleSelectAudioVoiceClarityExciterPreset = (
    presetId: AudioVoiceClarityExciterPresetId,
  ) => {
    const preset = getAudioVoiceClarityExciterPresetById(presetId);
    commitAudioVoiceClarityExciterConfig(preset.config, preset.id);
  };

  const handleUpdateAudioVoiceClarityExciterConfig = (
    patch: Partial<AudioVoiceClarityExciterConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioVoiceClarityExciterConfig.mix <= 0
          ? 1
          : audioVoiceClarityExciterConfig.mix;
    commitAudioVoiceClarityExciterConfig(
      {
        ...audioVoiceClarityExciterConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioVoiceClarityExciterConfig = () => {
    commitAudioVoiceClarityExciterConfig(createBypassAudioVoiceClarityExciterConfig(), null);
  };

  const [audioMidSideMatrixExpanded, setAudioMidSideMatrixExpanded] = useState<boolean>(true);
  const [audioMidSideMatrixPresetId, setAudioMidSideMatrixPresetId] =
    useState<AudioMidSideMatrixPresetId | null>(null);
  const [audioMidSideMatrixConfig, setAudioMidSideMatrixConfig] = useState<
    Readonly<AudioMidSideMatrixConfig>
  >(() => createBypassAudioMidSideMatrixConfig());

  const audioMidSideMatrixSummary = useMemo(
    () => summarizeAudioMidSideMatrixConfig(audioMidSideMatrixConfig),
    [audioMidSideMatrixConfig],
  );

  const commitAudioMidSideMatrixConfig = (
    nextConfig: Partial<AudioMidSideMatrixConfig>,
    nextPresetId: AudioMidSideMatrixPresetId | null,
  ) => {
    const normalized = normalizeAudioMidSideMatrixConfig(nextConfig);
    setAudioMidSideMatrixPresetId(nextPresetId);
    setAudioMidSideMatrixConfig(normalized);
    onAudioMidSideMatrixChange?.(normalized, summarizeAudioMidSideMatrixConfig(normalized));
  };

  const handleSelectAudioMidSideMatrixPreset = (presetId: AudioMidSideMatrixPresetId) => {
    const preset = getAudioMidSideMatrixPresetById(presetId);
    commitAudioMidSideMatrixConfig(preset.config, preset.id);
  };

  const handleUpdateAudioMidSideMatrixConfig = (patch: Partial<AudioMidSideMatrixConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioMidSideMatrixConfig.mix <= 0
          ? 1
          : audioMidSideMatrixConfig.mix;
    commitAudioMidSideMatrixConfig(
      {
        ...audioMidSideMatrixConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioMidSideMatrixConfig = () => {
    commitAudioMidSideMatrixConfig(createBypassAudioMidSideMatrixConfig(), null);
  };

  const [audioChorusDoublerExpanded, setAudioChorusDoublerExpanded] = useState<boolean>(true);
  const [audioChorusDoublerPresetId, setAudioChorusDoublerPresetId] =
    useState<AudioChorusDoublerPresetId | null>(null);
  const [audioChorusDoublerConfig, setAudioChorusDoublerConfig] = useState<
    Readonly<AudioChorusDoublerConfig>
  >(() => createBypassAudioChorusDoublerConfig());

  const audioChorusDoublerSummary = useMemo(
    () => summarizeAudioChorusDoublerConfig(audioChorusDoublerConfig),
    [audioChorusDoublerConfig],
  );

  const commitAudioChorusDoublerConfig = (
    nextConfig: Partial<AudioChorusDoublerConfig>,
    nextPresetId: AudioChorusDoublerPresetId | null,
  ) => {
    const normalized = normalizeAudioChorusDoublerConfig(nextConfig);
    setAudioChorusDoublerPresetId(nextPresetId);
    setAudioChorusDoublerConfig(normalized);
    onAudioChorusDoublerChange?.(normalized, summarizeAudioChorusDoublerConfig(normalized));
  };

  const handleSelectAudioChorusDoublerPreset = (presetId: AudioChorusDoublerPresetId) => {
    const preset = getAudioChorusDoublerPresetById(presetId);
    commitAudioChorusDoublerConfig(preset.config, preset.id);
  };

  const handleUpdateAudioChorusDoublerConfig = (patch: Partial<AudioChorusDoublerConfig>) => {
    const nextWetMix =
      patch.wetMix !== undefined
        ? patch.wetMix
        : audioChorusDoublerConfig.wetMix <= 0
          ? 0.35
          : audioChorusDoublerConfig.wetMix;
    commitAudioChorusDoublerConfig(
      {
        ...audioChorusDoublerConfig,
        ...patch,
        enabled: nextWetMix > 0,
        wetMix: nextWetMix,
      },
      null,
    );
  };

  const handleResetAudioChorusDoublerConfig = () => {
    commitAudioChorusDoublerConfig(createBypassAudioChorusDoublerConfig(), null);
  };

  const [audioDynamicExpanderGateExpanded, setAudioDynamicExpanderGateExpanded] =
    useState<boolean>(true);
  const [audioDynamicExpanderGatePresetId, setAudioDynamicExpanderGatePresetId] =
    useState<AudioDynamicExpanderGatePresetId | null>(null);
  const [audioDynamicExpanderGateConfig, setAudioDynamicExpanderGateConfig] = useState<
    Readonly<AudioDynamicExpanderGateConfig>
  >(() => createBypassAudioDynamicExpanderGateConfig());

  const audioDynamicExpanderGateSummary = useMemo(
    () => summarizeAudioDynamicExpanderGateConfig(audioDynamicExpanderGateConfig),
    [audioDynamicExpanderGateConfig],
  );

  const commitAudioDynamicExpanderGateConfig = (
    nextConfig: Partial<AudioDynamicExpanderGateConfig>,
    nextPresetId: AudioDynamicExpanderGatePresetId | null,
  ) => {
    const normalized = normalizeAudioDynamicExpanderGateConfig(nextConfig);
    setAudioDynamicExpanderGatePresetId(nextPresetId);
    setAudioDynamicExpanderGateConfig(normalized);
    onAudioDynamicExpanderGateChange?.(
      normalized,
      summarizeAudioDynamicExpanderGateConfig(normalized),
    );
  };

  const handleSelectAudioDynamicExpanderGatePreset = (
    presetId: AudioDynamicExpanderGatePresetId,
  ) => {
    const preset = getAudioDynamicExpanderGatePresetById(presetId);
    commitAudioDynamicExpanderGateConfig(preset.config, preset.id);
  };

  const handleUpdateAudioDynamicExpanderGateConfig = (
    patch: Partial<AudioDynamicExpanderGateConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioDynamicExpanderGateConfig.mix <= 0
          ? 0.9
          : audioDynamicExpanderGateConfig.mix;
    commitAudioDynamicExpanderGateConfig(
      {
        ...audioDynamicExpanderGateConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDynamicExpanderGateConfig = () => {
    commitAudioDynamicExpanderGateConfig(createBypassAudioDynamicExpanderGateConfig(), null);
  };

  const [audioBaxandallTiltEqExpanded, setAudioBaxandallTiltEqExpanded] =
    useState<boolean>(true);
  const [audioBaxandallTiltEqPresetId, setAudioBaxandallTiltEqPresetId] =
    useState<AudioBaxandallTiltEqPresetId | null>(null);
  const [audioBaxandallTiltEqConfig, setAudioBaxandallTiltEqConfig] = useState<
    Readonly<AudioBaxandallTiltEqConfig>
  >(() => createBypassAudioBaxandallTiltEqConfig());

  const audioBaxandallTiltEqSummary = useMemo(
    () => summarizeAudioBaxandallTiltEqConfig(audioBaxandallTiltEqConfig),
    [audioBaxandallTiltEqConfig],
  );

  const commitAudioBaxandallTiltEqConfig = (
    nextConfig: Partial<AudioBaxandallTiltEqConfig>,
    nextPresetId: AudioBaxandallTiltEqPresetId | null,
  ) => {
    const normalized = normalizeAudioBaxandallTiltEqConfig(nextConfig);
    setAudioBaxandallTiltEqPresetId(nextPresetId);
    setAudioBaxandallTiltEqConfig(normalized);
    onAudioBaxandallTiltEqChange?.(
      normalized,
      summarizeAudioBaxandallTiltEqConfig(normalized),
    );
  };

  const handleSelectAudioBaxandallTiltEqPreset = (
    presetId: AudioBaxandallTiltEqPresetId,
  ) => {
    const preset = getAudioBaxandallTiltEqPresetById(presetId);
    if (!preset) return;
    commitAudioBaxandallTiltEqConfig(preset.config, preset.id);
  };

  const handleUpdateAudioBaxandallTiltEqConfig = (
    patch: Partial<AudioBaxandallTiltEqConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioBaxandallTiltEqConfig.mix <= 0
          ? 100
          : audioBaxandallTiltEqConfig.mix;
    commitAudioBaxandallTiltEqConfig(
      {
        ...audioBaxandallTiltEqConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioBaxandallTiltEqConfig = () => {
    commitAudioBaxandallTiltEqConfig(createBypassAudioBaxandallTiltEqConfig(), null);
  };

  const [audioStereoTapeDelayExpanded, setAudioStereoTapeDelayExpanded] =
    useState<boolean>(true);
  const [audioStereoTapeDelayPresetId, setAudioStereoTapeDelayPresetId] =
    useState<AudioStereoTapeDelayPresetId | null>(null);
  const [audioStereoTapeDelayConfig, setAudioStereoTapeDelayConfig] = useState<
    Readonly<AudioStereoTapeDelayConfig>
  >(() => createBypassAudioStereoTapeDelayConfig());

  const audioStereoTapeDelaySummary = useMemo(
    () => summarizeAudioStereoTapeDelayConfig(audioStereoTapeDelayConfig),
    [audioStereoTapeDelayConfig],
  );

  const commitAudioStereoTapeDelayConfig = (
    nextConfig: Partial<AudioStereoTapeDelayConfig>,
    nextPresetId: AudioStereoTapeDelayPresetId | null,
  ) => {
    const sanitized = sanitizeAudioStereoTapeDelayConfig(nextConfig);
    setAudioStereoTapeDelayPresetId(nextPresetId);
    setAudioStereoTapeDelayConfig(sanitized);
    onAudioStereoTapeDelayChange?.(
      sanitized,
      summarizeAudioStereoTapeDelayConfig(sanitized),
    );
  };

  const handleSelectAudioStereoTapeDelayPreset = (
    presetId: AudioStereoTapeDelayPresetId,
  ) => {
    const preset = getAudioStereoTapeDelayPresetById(presetId);
    if (!preset) return;
    commitAudioStereoTapeDelayConfig(preset.config, preset.id);
  };

  const handleUpdateAudioStereoTapeDelayConfig = (
    patch: Partial<AudioStereoTapeDelayConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioStereoTapeDelayConfig.mix <= 0
          ? 35
          : audioStereoTapeDelayConfig.mix;
    commitAudioStereoTapeDelayConfig(
      {
        ...audioStereoTapeDelayConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioStereoTapeDelayConfig = () => {
    commitAudioStereoTapeDelayConfig(createBypassAudioStereoTapeDelayConfig(), null);
  };

  const [audioPhaserFlangerExpanded, setAudioPhaserFlangerExpanded] = useState<boolean>(true);
  const [audioPhaserFlangerPresetId, setAudioPhaserFlangerPresetId] =
    useState<AudioPhaserFlangerPresetId | null>(null);
  const [audioPhaserFlangerConfig, setAudioPhaserFlangerConfig] = useState<
    Readonly<AudioPhaserFlangerConfig>
  >(() => createBypassAudioPhaserFlangerConfig());

  const audioPhaserFlangerSummary = useMemo(
    () => summarizeAudioPhaserFlangerConfig(audioPhaserFlangerConfig),
    [audioPhaserFlangerConfig],
  );

  const commitAudioPhaserFlangerConfig = (
    nextConfig: Partial<AudioPhaserFlangerConfig>,
    nextPresetId: AudioPhaserFlangerPresetId | null,
  ) => {
    const normalized = normalizeAudioPhaserFlangerConfig(nextConfig);
    setAudioPhaserFlangerPresetId(nextPresetId);
    setAudioPhaserFlangerConfig(normalized);
    onAudioPhaserFlangerChange?.(
      normalized,
      summarizeAudioPhaserFlangerConfig(normalized),
    );
  };

  const handleSelectAudioPhaserFlangerPreset = (presetId: AudioPhaserFlangerPresetId) => {
    const preset = getAudioPhaserFlangerPresetById(presetId);
    if (!preset) return;
    commitAudioPhaserFlangerConfig(preset.config, preset.id);
  };

  const handleUpdateAudioPhaserFlangerConfig = (patch: Partial<AudioPhaserFlangerConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioPhaserFlangerConfig.mix <= 0
          ? 45
          : audioPhaserFlangerConfig.mix;
    commitAudioPhaserFlangerConfig(
      {
        ...audioPhaserFlangerConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioPhaserFlangerConfig = () => {
    commitAudioPhaserFlangerConfig(createBypassAudioPhaserFlangerConfig(), null);
  };

  const [audioLofiBitcrusherExpanded, setAudioLofiBitcrusherExpanded] = useState<boolean>(true);
  const [audioLofiBitcrusherPresetId, setAudioLofiBitcrusherPresetId] =
    useState<AudioLofiBitcrusherPresetId | null>(null);
  const [audioLofiBitcrusherConfig, setAudioLofiBitcrusherConfig] = useState<
    Readonly<AudioLofiBitcrusherConfig>
  >(() => createBypassAudioLofiBitcrusherConfig());

  const audioLofiBitcrusherSummary = useMemo(
    () => summarizeAudioLofiBitcrusherConfig(audioLofiBitcrusherConfig),
    [audioLofiBitcrusherConfig],
  );

  const commitAudioLofiBitcrusherConfig = (
    nextConfig: Partial<AudioLofiBitcrusherConfig>,
    nextPresetId: AudioLofiBitcrusherPresetId | null,
  ) => {
    const sanitized = sanitizeAudioLofiBitcrusherConfig(nextConfig);
    setAudioLofiBitcrusherPresetId(nextPresetId);
    setAudioLofiBitcrusherConfig(sanitized);
    onAudioLofiBitcrusherChange?.(sanitized, summarizeAudioLofiBitcrusherConfig(sanitized));
  };

  const handleSelectAudioLofiBitcrusherPreset = (presetId: AudioLofiBitcrusherPresetId) => {
    const preset = getAudioLofiBitcrusherPresetById(presetId);
    if (!preset) return;
    commitAudioLofiBitcrusherConfig(preset.config, preset.id);
  };

  const handleUpdateAudioLofiBitcrusherConfig = (patch: Partial<AudioLofiBitcrusherConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioLofiBitcrusherConfig.mix <= 0
          ? 60
          : audioLofiBitcrusherConfig.mix;
    commitAudioLofiBitcrusherConfig(
      {
        ...audioLofiBitcrusherConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioLofiBitcrusherConfig = () => {
    commitAudioLofiBitcrusherConfig(createBypassAudioLofiBitcrusherConfig(), null);
  };

  const [audioTremoloAutoPanExpanded, setAudioTremoloAutoPanExpanded] = useState<boolean>(true);
  const [audioTremoloAutoPanPresetId, setAudioTremoloAutoPanPresetId] =
    useState<AudioTremoloAutoPanPresetId | null>(null);
  const [audioTremoloAutoPanConfig, setAudioTremoloAutoPanConfig] = useState<
    Readonly<AudioTremoloAutoPanConfig>
  >(() => createBypassAudioTremoloAutoPanConfig());

  const audioTremoloAutoPanSummary = useMemo(
    () => summarizeAudioTremoloAutoPanConfig(audioTremoloAutoPanConfig),
    [audioTremoloAutoPanConfig],
  );

  const commitAudioTremoloAutoPanConfig = (
    nextConfig: Partial<AudioTremoloAutoPanConfig>,
    nextPresetId: AudioTremoloAutoPanPresetId | null,
  ) => {
    const sanitized = sanitizeAudioTremoloAutoPanConfig(nextConfig);
    setAudioTremoloAutoPanPresetId(nextPresetId);
    setAudioTremoloAutoPanConfig(sanitized);
    onAudioTremoloAutoPanChange?.(sanitized, summarizeAudioTremoloAutoPanConfig(sanitized));
  };

  const handleSelectAudioTremoloAutoPanPreset = (presetId: AudioTremoloAutoPanPresetId) => {
    const preset = getAudioTremoloAutoPanPresetById(presetId);
    if (!preset) return;
    commitAudioTremoloAutoPanConfig(preset.config, preset.id);
  };

  const handleUpdateAudioTremoloAutoPanConfig = (patch: Partial<AudioTremoloAutoPanConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioTremoloAutoPanConfig.mix <= 0
          ? 75
          : audioTremoloAutoPanConfig.mix;
    commitAudioTremoloAutoPanConfig(
      {
        ...audioTremoloAutoPanConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioTremoloAutoPanConfig = () => {
    commitAudioTremoloAutoPanConfig(createBypassAudioTremoloAutoPanConfig(), null);
  };

  const [audioBinauralCrossfeedExpanded, setAudioBinauralCrossfeedExpanded] =
    useState<boolean>(true);
  const [audioBinauralCrossfeedPresetId, setAudioBinauralCrossfeedPresetId] =
    useState<AudioBinauralCrossfeedPresetId | null>(null);
  const [audioBinauralCrossfeedConfig, setAudioBinauralCrossfeedConfig] = useState<
    Readonly<AudioBinauralCrossfeedConfig>
  >(() => createBypassAudioBinauralCrossfeedConfig());

  const audioBinauralCrossfeedSummary = useMemo(
    () => summarizeAudioBinauralCrossfeedConfig(audioBinauralCrossfeedConfig),
    [audioBinauralCrossfeedConfig],
  );

  const commitAudioBinauralCrossfeedConfig = (
    nextConfig: Partial<AudioBinauralCrossfeedConfig>,
    nextPresetId: AudioBinauralCrossfeedPresetId | null,
  ) => {
    const normalized = normalizeAudioBinauralCrossfeedConfig(nextConfig);
    setAudioBinauralCrossfeedPresetId(nextPresetId);
    setAudioBinauralCrossfeedConfig(normalized);
    onAudioBinauralCrossfeedChange?.(
      normalized,
      summarizeAudioBinauralCrossfeedConfig(normalized),
    );
  };

  const handleSelectAudioBinauralCrossfeedPreset = (presetId: AudioBinauralCrossfeedPresetId) => {
    const preset = getAudioBinauralCrossfeedPresetById(presetId);
    if (!preset) return;
    commitAudioBinauralCrossfeedConfig(preset.config, preset.id);
  };

  const handleUpdateAudioBinauralCrossfeedConfig = (
    patch: Partial<AudioBinauralCrossfeedConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioBinauralCrossfeedConfig.mix <= 0
          ? 80
          : audioBinauralCrossfeedConfig.mix;
    commitAudioBinauralCrossfeedConfig(
      {
        ...audioBinauralCrossfeedConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioBinauralCrossfeedConfig = () => {
    commitAudioBinauralCrossfeedConfig(createBypassAudioBinauralCrossfeedConfig(), null);
  };

  const [audioEnvelopeFilterWahExpanded, setAudioEnvelopeFilterWahExpanded] =
    useState<boolean>(true);
  const [audioEnvelopeFilterWahPresetId, setAudioEnvelopeFilterWahPresetId] =
    useState<AudioEnvelopeFilterWahPresetId | null>(null);
  const [audioEnvelopeFilterWahConfig, setAudioEnvelopeFilterWahConfig] = useState<
    Readonly<AudioEnvelopeFilterWahConfig>
  >(() => createBypassAudioEnvelopeFilterWahConfig());

  const audioEnvelopeFilterWahSummary = useMemo(
    () => summarizeAudioEnvelopeFilterWahConfig(audioEnvelopeFilterWahConfig),
    [audioEnvelopeFilterWahConfig],
  );

  const commitAudioEnvelopeFilterWahConfig = (
    nextConfig: Partial<AudioEnvelopeFilterWahConfig>,
    nextPresetId: AudioEnvelopeFilterWahPresetId | null,
  ) => {
    const normalized = normalizeAudioEnvelopeFilterWahConfig(nextConfig);
    setAudioEnvelopeFilterWahPresetId(nextPresetId);
    setAudioEnvelopeFilterWahConfig(normalized);
    onAudioEnvelopeFilterWahChange?.(
      normalized,
      summarizeAudioEnvelopeFilterWahConfig(normalized),
    );
  };

  const handleSelectAudioEnvelopeFilterWahPreset = (
    presetId: AudioEnvelopeFilterWahPresetId,
  ) => {
    const preset = getAudioEnvelopeFilterWahPresetById(presetId);
    if (!preset) return;
    commitAudioEnvelopeFilterWahConfig(preset.config, preset.id);
  };

  const handleSelectAudioEnvelopeFilterWahMode = (mode: AudioEnvelopeFilterWahMode) => {
    const nextMix =
      audioEnvelopeFilterWahConfig.mix <= 0 ? 80 : audioEnvelopeFilterWahConfig.mix;
    commitAudioEnvelopeFilterWahConfig(
      {
        ...audioEnvelopeFilterWahConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioEnvelopeFilterWahConfig = (
    patch: Partial<AudioEnvelopeFilterWahConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioEnvelopeFilterWahConfig.mix <= 0
          ? 80
          : audioEnvelopeFilterWahConfig.mix;
    commitAudioEnvelopeFilterWahConfig(
      {
        ...audioEnvelopeFilterWahConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioEnvelopeFilterWahConfig = () => {
    commitAudioEnvelopeFilterWahConfig(createBypassAudioEnvelopeFilterWahConfig(), null);
  };

  const [audioParallelBusGlueExpanded, setAudioParallelBusGlueExpanded] =
    useState<boolean>(true);
  const [audioParallelBusGluePresetId, setAudioParallelBusGluePresetId] =
    useState<AudioParallelBusGluePresetId | null>(null);
  const [audioParallelBusGlueConfig, setAudioParallelBusGlueConfig] = useState<
    Readonly<AudioParallelBusGlueConfig>
  >(() => createBypassAudioParallelBusGlueConfig());

  const audioParallelBusGlueSummary = useMemo(
    () => summarizeAudioParallelBusGlueConfig(audioParallelBusGlueConfig),
    [audioParallelBusGlueConfig],
  );

  const commitAudioParallelBusGlueConfig = (
    nextConfig: Partial<AudioParallelBusGlueConfig>,
    nextPresetId: AudioParallelBusGluePresetId | null,
  ) => {
    const normalized = normalizeAudioParallelBusGlueConfig(nextConfig);
    setAudioParallelBusGluePresetId(nextPresetId);
    setAudioParallelBusGlueConfig(normalized);
    onAudioParallelBusGlueChange?.(
      normalized,
      summarizeAudioParallelBusGlueConfig(normalized),
    );
  };

  const handleSelectAudioParallelBusGluePreset = (
    presetId: AudioParallelBusGluePresetId,
  ) => {
    const preset = getAudioParallelBusGluePresetById(presetId);
    if (!preset) return;
    commitAudioParallelBusGlueConfig(preset.config, preset.id);
  };

  const handleSelectAudioParallelBusGlueMode = (mode: AudioParallelBusGlueMode) => {
    const nextMix =
      audioParallelBusGlueConfig.mix <= 0 ? 40 : audioParallelBusGlueConfig.mix;
    commitAudioParallelBusGlueConfig(
      {
        ...audioParallelBusGlueConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioParallelBusGlueConfig = (
    patch: Partial<AudioParallelBusGlueConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioParallelBusGlueConfig.mix <= 0
          ? 40
          : audioParallelBusGlueConfig.mix;
    commitAudioParallelBusGlueConfig(
      {
        ...audioParallelBusGlueConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioParallelBusGlueConfig = () => {
    commitAudioParallelBusGlueConfig(createBypassAudioParallelBusGlueConfig(), null);
  };

  const [audioSubOctaveShimmerExpanded, setAudioSubOctaveShimmerExpanded] =
    useState<boolean>(true);
  const [audioSubOctaveShimmerPresetId, setAudioSubOctaveShimmerPresetId] =
    useState<AudioSubOctaveShimmerPresetId | null>(null);
  const [audioSubOctaveShimmerConfig, setAudioSubOctaveShimmerConfig] = useState<
    Readonly<AudioSubOctaveShimmerConfig>
  >(() => createBypassAudioSubOctaveShimmerConfig());

  const audioSubOctaveShimmerSummary = useMemo(
    () => summarizeAudioSubOctaveShimmerConfig(audioSubOctaveShimmerConfig),
    [audioSubOctaveShimmerConfig],
  );

  const commitAudioSubOctaveShimmerConfig = (
    nextConfig: Partial<AudioSubOctaveShimmerConfig>,
    nextPresetId: AudioSubOctaveShimmerPresetId | null,
  ) => {
    const sanitized = sanitizeAudioSubOctaveShimmerConfig(nextConfig);
    setAudioSubOctaveShimmerPresetId(nextPresetId);
    setAudioSubOctaveShimmerConfig(sanitized);
    onAudioSubOctaveShimmerChange?.(
      sanitized,
      summarizeAudioSubOctaveShimmerConfig(sanitized),
    );
  };

  const handleSelectAudioSubOctaveShimmerPreset = (
    presetId: AudioSubOctaveShimmerPresetId,
  ) => {
    const preset = getAudioSubOctaveShimmerPresetById(presetId);
    if (!preset) return;
    commitAudioSubOctaveShimmerConfig(preset.config, preset.id);
  };

  const handleSelectAudioSubOctaveShimmerMode = (mode: AudioSubOctaveShimmerMode) => {
    const nextMix =
      audioSubOctaveShimmerConfig.mix <= 0 ? 50 : audioSubOctaveShimmerConfig.mix;
    commitAudioSubOctaveShimmerConfig(
      {
        ...audioSubOctaveShimmerConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioSubOctaveShimmerConfig = (
    patch: Partial<AudioSubOctaveShimmerConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioSubOctaveShimmerConfig.mix <= 0
          ? 50
          : audioSubOctaveShimmerConfig.mix;
    commitAudioSubOctaveShimmerConfig(
      {
        ...audioSubOctaveShimmerConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioSubOctaveShimmerConfig = () => {
    commitAudioSubOctaveShimmerConfig(createBypassAudioSubOctaveShimmerConfig(), null);
  };

  const [audioMultibandTubeExciterExpanded, setAudioMultibandTubeExciterExpanded] =
    useState<boolean>(true);
  const [audioMultibandTubeExciterPresetId, setAudioMultibandTubeExciterPresetId] =
    useState<AudioMultibandTubeExciterPresetId | null>(null);
  const [audioMultibandTubeExciterConfig, setAudioMultibandTubeExciterConfig] = useState<
    Readonly<AudioMultibandTubeExciterConfig>
  >(() => createBypassAudioMultibandTubeExciterConfig());

  const audioMultibandTubeExciterSummary = useMemo(
    () => summarizeAudioMultibandTubeExciterConfig(audioMultibandTubeExciterConfig),
    [audioMultibandTubeExciterConfig],
  );

  const commitAudioMultibandTubeExciterConfig = (
    nextConfig: Partial<AudioMultibandTubeExciterConfig>,
    nextPresetId: AudioMultibandTubeExciterPresetId | null,
  ) => {
    const sanitized = sanitizeAudioMultibandTubeExciterConfig(nextConfig);
    setAudioMultibandTubeExciterPresetId(nextPresetId);
    setAudioMultibandTubeExciterConfig(sanitized);
    onAudioMultibandTubeExciterChange?.(
      sanitized,
      summarizeAudioMultibandTubeExciterConfig(sanitized),
    );
  };

  const handleSelectAudioMultibandTubeExciterPreset = (
    presetId: AudioMultibandTubeExciterPresetId,
  ) => {
    const preset = getAudioMultibandTubeExciterPresetById(presetId);
    if (!preset) return;
    commitAudioMultibandTubeExciterConfig(preset.config, preset.id);
  };

  const handleSelectAudioMultibandTubeExciterMode = (mode: AudioMultibandTubeExciterMode) => {
    const nextMix =
      audioMultibandTubeExciterConfig.mix <= 0 ? 50 : audioMultibandTubeExciterConfig.mix;
    commitAudioMultibandTubeExciterConfig(
      {
        ...audioMultibandTubeExciterConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioMultibandTubeExciterConfig = (
    patch: Partial<AudioMultibandTubeExciterConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioMultibandTubeExciterConfig.mix <= 0
          ? 50
          : audioMultibandTubeExciterConfig.mix;
    commitAudioMultibandTubeExciterConfig(
      {
        ...audioMultibandTubeExciterConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioMultibandTubeExciterConfig = () => {
    commitAudioMultibandTubeExciterConfig(createBypassAudioMultibandTubeExciterConfig(), null);
  };

  const [audioDialogueDeboxerClarityExpanded, setAudioDialogueDeboxerClarityExpanded] =
    useState<boolean>(true);
  const [audioDialogueDeboxerClarityPresetId, setAudioDialogueDeboxerClarityPresetId] =
    useState<AudioDialogueDeboxerClarityPresetId | null>(null);
  const [audioDialogueDeboxerClarityConfig, setAudioDialogueDeboxerClarityConfig] = useState<
    Readonly<AudioDialogueDeboxerClarityConfig>
  >(() => createBypassAudioDialogueDeboxerClarityConfig());

  const audioDialogueDeboxerClaritySummary = useMemo(
    () => summarizeAudioDialogueDeboxerClarityConfig(audioDialogueDeboxerClarityConfig),
    [audioDialogueDeboxerClarityConfig],
  );

  const commitAudioDialogueDeboxerClarityConfig = (
    nextConfig: Partial<AudioDialogueDeboxerClarityConfig>,
    nextPresetId: AudioDialogueDeboxerClarityPresetId | null,
  ) => {
    const sanitized = sanitizeAudioDialogueDeboxerClarityConfig(nextConfig);
    setAudioDialogueDeboxerClarityPresetId(nextPresetId);
    setAudioDialogueDeboxerClarityConfig(sanitized);
    onAudioDialogueDeboxerClarityChange?.(
      sanitized,
      summarizeAudioDialogueDeboxerClarityConfig(sanitized),
    );
  };

  const handleSelectAudioDialogueDeboxerClarityPreset = (
    presetId: AudioDialogueDeboxerClarityPresetId,
  ) => {
    const preset = getAudioDialogueDeboxerClarityPresetById(presetId);
    if (!preset) return;
    commitAudioDialogueDeboxerClarityConfig(preset.config, preset.id);
  };

  const handleSelectAudioDialogueDeboxerClarityMode = (
    mode: AudioDialogueDeboxerClarityMode,
  ) => {
    const nextMix =
      audioDialogueDeboxerClarityConfig.mix <= 0 ? 80 : audioDialogueDeboxerClarityConfig.mix;
    commitAudioDialogueDeboxerClarityConfig(
      {
        ...audioDialogueDeboxerClarityConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioDialogueDeboxerClarityConfig = (
    patch: Partial<AudioDialogueDeboxerClarityConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioDialogueDeboxerClarityConfig.mix <= 0
          ? 80
          : audioDialogueDeboxerClarityConfig.mix;
    commitAudioDialogueDeboxerClarityConfig(
      {
        ...audioDialogueDeboxerClarityConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDialogueDeboxerClarityConfig = () => {
    commitAudioDialogueDeboxerClarityConfig(createBypassAudioDialogueDeboxerClarityConfig(), null);
  };

  const [audioDopplerDistanceExpanded, setAudioDopplerDistanceExpanded] = useState<boolean>(true);
  const [audioDopplerDistancePresetId, setAudioDopplerDistancePresetId] =
    useState<AudioDopplerDistancePresetId | null>(null);
  const [audioDopplerDistanceConfig, setAudioDopplerDistanceConfig] = useState<
    Readonly<AudioDopplerDistanceConfig>
  >(() => createBypassAudioDopplerDistanceConfig());

  const audioDopplerDistanceSummary = useMemo(
    () => summarizeAudioDopplerDistanceConfig(audioDopplerDistanceConfig),
    [audioDopplerDistanceConfig],
  );

  const commitAudioDopplerDistanceConfig = (
    nextConfig: Partial<AudioDopplerDistanceConfig>,
    nextPresetId: AudioDopplerDistancePresetId | null,
  ) => {
    const sanitized = sanitizeAudioDopplerDistanceConfig(nextConfig);
    setAudioDopplerDistancePresetId(nextPresetId);
    setAudioDopplerDistanceConfig(sanitized);
    onAudioDopplerDistanceChange?.(sanitized, summarizeAudioDopplerDistanceConfig(sanitized));
  };

  const handleSelectAudioDopplerDistancePreset = (presetId: AudioDopplerDistancePresetId) => {
    const preset = getAudioDopplerDistancePresetById(presetId);
    if (!preset) return;
    commitAudioDopplerDistanceConfig(preset.config, preset.id);
  };

  const handleSelectAudioDopplerDistanceMode = (mode: AudioDopplerDistanceMode) => {
    const nextMix = audioDopplerDistanceConfig.mix <= 0 ? 85 : audioDopplerDistanceConfig.mix;
    commitAudioDopplerDistanceConfig(
      {
        ...audioDopplerDistanceConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioDopplerDistanceConfig = (patch: Partial<AudioDopplerDistanceConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioDopplerDistanceConfig.mix <= 0
          ? 85
          : audioDopplerDistanceConfig.mix;
    commitAudioDopplerDistanceConfig(
      {
        ...audioDopplerDistanceConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDopplerDistanceConfig = () => {
    commitAudioDopplerDistanceConfig(createBypassAudioDopplerDistanceConfig(), null);
  };

  const [audioTapeWowFlutterExpanded, setAudioTapeWowFlutterExpanded] = useState<boolean>(true);
  const [audioTapeWowFlutterPresetId, setAudioTapeWowFlutterPresetId] =
    useState<AudioTapeWowFlutterPresetId | null>(null);
  const [audioTapeWowFlutterConfig, setAudioTapeWowFlutterConfig] = useState<
    Readonly<AudioTapeWowFlutterConfig>
  >(() => createBypassAudioTapeWowFlutterConfig());

  const audioTapeWowFlutterSummary = useMemo(
    () => summarizeAudioTapeWowFlutterConfig(audioTapeWowFlutterConfig),
    [audioTapeWowFlutterConfig],
  );

  const commitAudioTapeWowFlutterConfig = (
    nextConfig: Partial<AudioTapeWowFlutterConfig>,
    nextPresetId: AudioTapeWowFlutterPresetId | null,
  ) => {
    const sanitized = sanitizeAudioTapeWowFlutterConfig(nextConfig);
    setAudioTapeWowFlutterPresetId(nextPresetId);
    setAudioTapeWowFlutterConfig(sanitized);
    onAudioTapeWowFlutterChange?.(sanitized, summarizeAudioTapeWowFlutterConfig(sanitized));
  };

  const handleSelectAudioTapeWowFlutterPreset = (presetId: AudioTapeWowFlutterPresetId) => {
    const preset = getAudioTapeWowFlutterPresetById(presetId);
    if (!preset) return;
    commitAudioTapeWowFlutterConfig(preset.config, preset.id);
  };

  const handleSelectAudioTapeWowFlutterMode = (mode: AudioTapeWowFlutterMode) => {
    const nextMix = audioTapeWowFlutterConfig.mix <= 0 ? 85 : audioTapeWowFlutterConfig.mix;
    commitAudioTapeWowFlutterConfig(
      {
        ...audioTapeWowFlutterConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioTapeWowFlutterConfig = (patch: Partial<AudioTapeWowFlutterConfig>) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioTapeWowFlutterConfig.mix <= 0
          ? 85
          : audioTapeWowFlutterConfig.mix;
    commitAudioTapeWowFlutterConfig(
      {
        ...audioTapeWowFlutterConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioTapeWowFlutterConfig = () => {
    commitAudioTapeWowFlutterConfig(createBypassAudioTapeWowFlutterConfig(), null);
  };

  const [audioSpectralDereverbExpanded, setAudioSpectralDereverbExpanded] =
    useState<boolean>(true);
  const [audioSpectralDereverbPresetId, setAudioSpectralDereverbPresetId] =
    useState<AudioSpectralDereverbPresetId | null>(null);
  const [audioSpectralDereverbConfig, setAudioSpectralDereverbConfig] = useState<
    Readonly<AudioSpectralDereverbConfig>
  >(() => createBypassAudioSpectralDereverbConfig());

  const audioSpectralDereverbSummary = useMemo(
    () => summarizeAudioSpectralDereverbConfig(audioSpectralDereverbConfig),
    [audioSpectralDereverbConfig],
  );

  const commitAudioSpectralDereverbConfig = (
    nextConfig: Partial<AudioSpectralDereverbConfig>,
    nextPresetId: AudioSpectralDereverbPresetId | null,
  ) => {
    const sanitized = sanitizeAudioSpectralDereverbConfig(nextConfig);
    setAudioSpectralDereverbPresetId(nextPresetId);
    setAudioSpectralDereverbConfig(sanitized);
    onAudioSpectralDereverbChange?.(sanitized, summarizeAudioSpectralDereverbConfig(sanitized));
  };

  const handleSelectAudioSpectralDereverbPreset = (presetId: AudioSpectralDereverbPresetId) => {
    const preset = getAudioSpectralDereverbPresetById(presetId);
    if (!preset) return;
    commitAudioSpectralDereverbConfig(preset.config, preset.id);
  };

  const handleSelectAudioSpectralDereverbMode = (mode: AudioSpectralDereverbMode) => {
    const nextMix =
      audioSpectralDereverbConfig.dryWetMix <= 0 ? 0.85 : audioSpectralDereverbConfig.dryWetMix;
    const nextDepth =
      audioSpectralDereverbConfig.reductionDepth <= 0
        ? 0.55
        : audioSpectralDereverbConfig.reductionDepth;
    commitAudioSpectralDereverbConfig(
      {
        ...audioSpectralDereverbConfig,
        mode,
        enabled: true,
        dryWetMix: nextMix,
        reductionDepth: nextDepth,
      },
      null,
    );
  };

  const handleUpdateAudioSpectralDereverbConfig = (
    patch: Partial<AudioSpectralDereverbConfig>,
  ) => {
    const nextMix =
      patch.dryWetMix !== undefined
        ? patch.dryWetMix
        : audioSpectralDereverbConfig.dryWetMix <= 0
          ? 0.85
          : audioSpectralDereverbConfig.dryWetMix;
    const nextDepth =
      patch.reductionDepth !== undefined
        ? patch.reductionDepth
        : audioSpectralDereverbConfig.reductionDepth <= 0
          ? 0.55
          : audioSpectralDereverbConfig.reductionDepth;
    commitAudioSpectralDereverbConfig(
      {
        ...audioSpectralDereverbConfig,
        ...patch,
        enabled: nextMix > 0 && nextDepth > 0,
        dryWetMix: nextMix,
        reductionDepth: nextDepth,
      },
      null,
    );
  };

  const handleResetAudioSpectralDereverbConfig = () => {
    commitAudioSpectralDereverbConfig(createBypassAudioSpectralDereverbConfig(), null);
  };

  const [audioPhaseAlignedSubSculptorExpanded, setAudioPhaseAlignedSubSculptorExpanded] =
    useState<boolean>(true);
  const [audioPhaseAlignedSubSculptorPresetId, setAudioPhaseAlignedSubSculptorPresetId] =
    useState<AudioPhaseAlignedSubSculptorPresetId | null>(null);
  const [audioPhaseAlignedSubSculptorConfig, setAudioPhaseAlignedSubSculptorConfig] = useState<
    Readonly<AudioPhaseAlignedSubSculptorConfig>
  >(() => createBypassAudioPhaseAlignedSubSculptorConfig());

  const audioPhaseAlignedSubSculptorSummary = useMemo(
    () => summarizeAudioPhaseAlignedSubSculptorConfig(audioPhaseAlignedSubSculptorConfig),
    [audioPhaseAlignedSubSculptorConfig],
  );

  const commitAudioPhaseAlignedSubSculptorConfig = (
    nextConfig: Partial<AudioPhaseAlignedSubSculptorConfig>,
    nextPresetId: AudioPhaseAlignedSubSculptorPresetId | null,
  ) => {
    const sanitized = sanitizeAudioPhaseAlignedSubSculptorConfig(nextConfig);
    setAudioPhaseAlignedSubSculptorPresetId(nextPresetId);
    setAudioPhaseAlignedSubSculptorConfig(sanitized);
    onAudioPhaseAlignedSubSculptorChange?.(
      sanitized,
      summarizeAudioPhaseAlignedSubSculptorConfig(sanitized),
    );
  };

  const handleSelectAudioPhaseAlignedSubSculptorPreset = (
    presetId: AudioPhaseAlignedSubSculptorPresetId,
  ) => {
    const preset = getAudioPhaseAlignedSubSculptorPresetById(presetId);
    if (!preset) return;
    commitAudioPhaseAlignedSubSculptorConfig(preset.config, preset.id);
  };

  const handleSelectAudioPhaseAlignedSubSculptorMode = (
    mode: AudioPhaseAlignedSubSculptorMode,
  ) => {
    const nextMix =
      audioPhaseAlignedSubSculptorConfig.mix <= 0 ? 100 : audioPhaseAlignedSubSculptorConfig.mix;
    commitAudioPhaseAlignedSubSculptorConfig(
      {
        ...audioPhaseAlignedSubSculptorConfig,
        mode,
        enabled: true,
        mix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioPhaseAlignedSubSculptorConfig = (
    patch: Partial<AudioPhaseAlignedSubSculptorConfig>,
  ) => {
    const nextMix =
      patch.mix !== undefined
        ? patch.mix
        : audioPhaseAlignedSubSculptorConfig.mix <= 0
          ? 100
          : audioPhaseAlignedSubSculptorConfig.mix;
    commitAudioPhaseAlignedSubSculptorConfig(
      {
        ...audioPhaseAlignedSubSculptorConfig,
        ...patch,
        enabled: nextMix > 0,
        mix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioPhaseAlignedSubSculptorConfig = () => {
    commitAudioPhaseAlignedSubSculptorConfig(createBypassAudioPhaseAlignedSubSculptorConfig(), null);
  };

  const [audioDialogueIntelligibilityExpanded, setAudioDialogueIntelligibilityExpanded] =
    useState<boolean>(true);
  const [audioDialogueIntelligibilityPresetId, setAudioDialogueIntelligibilityPresetId] =
    useState<AudioDialogueIntelligibilityPresetId | null>(null);
  const [audioDialogueIntelligibilityConfig, setAudioDialogueIntelligibilityConfig] = useState<
    Readonly<AudioDialogueIntelligibilityConfig>
  >(() => createBypassAudioDialogueIntelligibilityConfig());

  const audioDialogueIntelligibilitySummary = useMemo(
    () => summarizeAudioDialogueIntelligibilityConfig(audioDialogueIntelligibilityConfig),
    [audioDialogueIntelligibilityConfig],
  );

  const commitAudioDialogueIntelligibilityConfig = (
    nextConfig: Partial<AudioDialogueIntelligibilityConfig>,
    nextPresetId: AudioDialogueIntelligibilityPresetId | null,
  ) => {
    const sanitized = sanitizeAudioDialogueIntelligibilityConfig(nextConfig);
    setAudioDialogueIntelligibilityPresetId(nextPresetId);
    setAudioDialogueIntelligibilityConfig(sanitized);
    onAudioDialogueIntelligibilityChange?.(
      sanitized,
      summarizeAudioDialogueIntelligibilityConfig(sanitized),
    );
  };

  const handleSelectAudioDialogueIntelligibilityPreset = (
    presetId: AudioDialogueIntelligibilityPresetId,
  ) => {
    const preset = getAudioDialogueIntelligibilityPresetById(presetId);
    if (!preset) return;
    commitAudioDialogueIntelligibilityConfig(preset.config, preset.id);
  };

  const handleSelectAudioDialogueIntelligibilityMode = (
    mode: AudioDialogueIntelligibilityMode,
  ) => {
    const nextMix =
      audioDialogueIntelligibilityConfig.dryWetMix <= 0
        ? 100
        : audioDialogueIntelligibilityConfig.dryWetMix;
    commitAudioDialogueIntelligibilityConfig(
      {
        ...audioDialogueIntelligibilityConfig,
        mode,
        enabled: true,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioDialogueIntelligibilityConfig = (
    patch: Partial<AudioDialogueIntelligibilityConfig>,
  ) => {
    const nextMix =
      patch.dryWetMix !== undefined
        ? patch.dryWetMix
        : audioDialogueIntelligibilityConfig.dryWetMix <= 0
          ? 100
          : audioDialogueIntelligibilityConfig.dryWetMix;
    commitAudioDialogueIntelligibilityConfig(
      {
        ...audioDialogueIntelligibilityConfig,
        ...patch,
        enabled: nextMix > 0,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDialogueIntelligibilityConfig = () => {
    commitAudioDialogueIntelligibilityConfig(
      createBypassAudioDialogueIntelligibilityConfig(),
      null,
    );
  };

  const [audioPlateSpringReverbExpanded, setAudioPlateSpringReverbExpanded] =
    useState<boolean>(true);
  const [audioPlateSpringReverbPresetId, setAudioPlateSpringReverbPresetId] =
    useState<AudioPlateSpringReverbPresetId | null>(null);
  const [audioPlateSpringReverbConfig, setAudioPlateSpringReverbConfig] = useState<
    Readonly<AudioPlateSpringReverbConfig>
  >(() => createBypassAudioPlateSpringReverbConfig());

  const audioPlateSpringReverbSummary = useMemo(
    () => summarizeAudioPlateSpringReverbConfig(audioPlateSpringReverbConfig),
    [audioPlateSpringReverbConfig],
  );

  const commitAudioPlateSpringReverbConfig = (
    nextConfig: Partial<AudioPlateSpringReverbConfig>,
    nextPresetId: AudioPlateSpringReverbPresetId | null,
  ) => {
    const sanitized = sanitizeAudioPlateSpringReverbConfig(nextConfig);
    setAudioPlateSpringReverbPresetId(nextPresetId);
    setAudioPlateSpringReverbConfig(sanitized);
    onAudioPlateSpringReverbChange?.(
      sanitized,
      summarizeAudioPlateSpringReverbConfig(sanitized),
    );
  };

  const handleSelectAudioPlateSpringReverbPreset = (
    presetId: AudioPlateSpringReverbPresetId,
  ) => {
    const preset = getAudioPlateSpringReverbPresetById(presetId);
    if (!preset) return;
    commitAudioPlateSpringReverbConfig(preset.config, preset.id);
  };

  const handleSelectAudioPlateSpringReverbTopology = (
    topology: AudioPlateSpringReverbTopology,
  ) => {
    const nextMix =
      audioPlateSpringReverbConfig.wetDryMixPct <= 0
        ? 26
        : audioPlateSpringReverbConfig.wetDryMixPct;
    commitAudioPlateSpringReverbConfig(
      {
        ...audioPlateSpringReverbConfig,
        topology,
        enabled: true,
        wetDryMixPct: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioPlateSpringReverbConfig = (
    patch: Partial<AudioPlateSpringReverbConfig>,
  ) => {
    const nextMix =
      patch.wetDryMixPct !== undefined
        ? patch.wetDryMixPct
        : audioPlateSpringReverbConfig.wetDryMixPct <= 0
          ? 26
          : audioPlateSpringReverbConfig.wetDryMixPct;
    commitAudioPlateSpringReverbConfig(
      {
        ...audioPlateSpringReverbConfig,
        ...patch,
        enabled: nextMix > 0,
        wetDryMixPct: nextMix,
      },
      null,
    );
  };

  const handleResetAudioPlateSpringReverbConfig = () => {
    commitAudioPlateSpringReverbConfig(createBypassAudioPlateSpringReverbConfig(), null);
  };

  const [audioDynamicResonanceExpanded, setAudioDynamicResonanceExpanded] =
    useState<boolean>(true);
  const [audioDynamicResonancePresetId, setAudioDynamicResonancePresetId] =
    useState<AudioDynamicResonancePresetId | null>(null);
  const [audioDynamicResonanceConfig, setAudioDynamicResonanceConfig] = useState<
    Readonly<AudioDynamicResonanceConfig>
  >(() => createBypassAudioDynamicResonanceConfig());

  const audioDynamicResonanceSummary = useMemo(
    () => summarizeAudioDynamicResonanceConfig(audioDynamicResonanceConfig),
    [audioDynamicResonanceConfig],
  );

  const commitAudioDynamicResonanceConfig = (
    nextConfig: Partial<AudioDynamicResonanceConfig>,
    nextPresetId: AudioDynamicResonancePresetId | null,
  ) => {
    const sanitized = sanitizeAudioDynamicResonanceConfig(nextConfig);
    setAudioDynamicResonancePresetId(nextPresetId);
    setAudioDynamicResonanceConfig(sanitized);
    onAudioDynamicResonanceChange?.(
      sanitized,
      summarizeAudioDynamicResonanceConfig(sanitized),
    );
  };

  const handleSelectAudioDynamicResonancePreset = (
    presetId: AudioDynamicResonancePresetId,
  ) => {
    const preset = getAudioDynamicResonancePresetById(presetId);
    if (!preset) return;
    commitAudioDynamicResonanceConfig(preset.config, preset.id);
  };

  const handleSelectAudioDynamicResonanceProcessingMode = (
    processingMode: AudioDynamicResonanceProcessingMode,
  ) => {
    const nextMix =
      audioDynamicResonanceConfig.mixPct <= 0 ? 100 : audioDynamicResonanceConfig.mixPct;
    commitAudioDynamicResonanceConfig(
      {
        ...audioDynamicResonanceConfig,
        processingMode,
        enabled: true,
        mixPct: nextMix,
      },
      null,
    );
  };

  const handleSelectAudioDynamicResonanceStereoLinkMode = (
    stereoLinkMode: AudioDynamicResonanceStereoLinkMode,
  ) => {
    const nextMix =
      audioDynamicResonanceConfig.mixPct <= 0 ? 100 : audioDynamicResonanceConfig.mixPct;
    commitAudioDynamicResonanceConfig(
      {
        ...audioDynamicResonanceConfig,
        stereoLinkMode,
        enabled: true,
        mixPct: nextMix,
      },
      null,
    );
  };

  const handleToggleAudioDynamicResonanceDeltaAudition = () => {
    const nextDelta = !audioDynamicResonanceConfig.deltaAudition;
    const nextMix =
      audioDynamicResonanceConfig.mixPct <= 0 ? 100 : audioDynamicResonanceConfig.mixPct;
    commitAudioDynamicResonanceConfig(
      {
        ...audioDynamicResonanceConfig,
        deltaAudition: nextDelta,
        enabled: nextDelta || nextMix > 0,
        mixPct: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioDynamicResonanceConfig = (
    patch: Partial<AudioDynamicResonanceConfig>,
  ) => {
    const nextMix =
      patch.mixPct !== undefined
        ? patch.mixPct
        : audioDynamicResonanceConfig.mixPct <= 0
          ? 100
          : audioDynamicResonanceConfig.mixPct;
    const nextDelta =
      patch.deltaAudition !== undefined
        ? patch.deltaAudition
        : audioDynamicResonanceConfig.deltaAudition;
    commitAudioDynamicResonanceConfig(
      {
        ...audioDynamicResonanceConfig,
        ...patch,
        enabled: nextMix > 0 || nextDelta,
        mixPct: nextMix,
      },
      null,
    );
  };

  const handleResetAudioDynamicResonanceConfig = () => {
    commitAudioDynamicResonanceConfig(createBypassAudioDynamicResonanceConfig(), null);
  };

  const [audioAnalogConsoleGlueExpanded, setAudioAnalogConsoleGlueExpanded] =
    useState<boolean>(true);
  const [audioAnalogConsoleGluePresetId, setAudioAnalogConsoleGluePresetId] =
    useState<AudioAnalogConsoleGluePresetId | null>(null);
  const [audioAnalogConsoleGlueConfig, setAudioAnalogConsoleGlueConfig] = useState<
    Readonly<AudioAnalogConsoleGlueConfig>
  >(() => createBypassAudioAnalogConsoleGlueConfig());

  const audioAnalogConsoleGlueSummary = useMemo(
    () => summarizeAudioAnalogConsoleGlueConfig(audioAnalogConsoleGlueConfig),
    [audioAnalogConsoleGlueConfig],
  );

  const commitAudioAnalogConsoleGlueConfig = (
    nextConfig: Partial<AudioAnalogConsoleGlueConfig>,
    nextPresetId: AudioAnalogConsoleGluePresetId | null,
  ) => {
    const sanitized = sanitizeAudioAnalogConsoleGlueConfig(nextConfig);
    setAudioAnalogConsoleGluePresetId(nextPresetId);
    setAudioAnalogConsoleGlueConfig(sanitized);
    onAudioAnalogConsoleGlueChange?.(
      sanitized,
      summarizeAudioAnalogConsoleGlueConfig(sanitized),
    );
  };

  const handleSelectAudioAnalogConsoleGluePreset = (
    presetId: AudioAnalogConsoleGluePresetId,
  ) => {
    const preset = getAudioAnalogConsoleGluePresetById(presetId);
    if (!preset) return;
    commitAudioAnalogConsoleGlueConfig(preset.config, preset.id);
  };

  const handleSelectAudioAnalogConsoleGlueMode = (mode: AudioAnalogConsoleGlueMode) => {
    const nextMix =
      audioAnalogConsoleGlueConfig.mixPct <= 0 ? 100 : audioAnalogConsoleGlueConfig.mixPct;
    commitAudioAnalogConsoleGlueConfig(
      {
        ...audioAnalogConsoleGlueConfig,
        mode,
        enabled: true,
        mixPct: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioAnalogConsoleGlueConfig = (
    patch: Partial<AudioAnalogConsoleGlueConfig>,
  ) => {
    const nextMix =
      patch.mixPct !== undefined
        ? patch.mixPct
        : audioAnalogConsoleGlueConfig.mixPct <= 0
          ? 100
          : audioAnalogConsoleGlueConfig.mixPct;
    commitAudioAnalogConsoleGlueConfig(
      {
        ...audioAnalogConsoleGlueConfig,
        ...patch,
        enabled: nextMix > 0,
        mixPct: nextMix,
      },
      null,
    );
  };

  const handleResetAudioAnalogConsoleGlueConfig = () => {
    commitAudioAnalogConsoleGlueConfig(createBypassAudioAnalogConsoleGlueConfig(), null);
  };

  const [audioTransientEnvelopeShaperExpanded, setAudioTransientEnvelopeShaperExpanded] =
    useState<boolean>(true);
  const [audioTransientEnvelopeShaperPresetId, setAudioTransientEnvelopeShaperPresetId] =
    useState<AudioTransientEnvelopeShaperPresetId | null>(null);
  const [audioTransientEnvelopeShaperConfig, setAudioTransientEnvelopeShaperConfig] = useState<
    Readonly<AudioTransientEnvelopeShaperConfig>
  >(() => createBypassAudioTransientEnvelopeShaperConfig());

  const audioTransientEnvelopeShaperSummary = useMemo(
    () => summarizeAudioTransientEnvelopeShaperConfig(audioTransientEnvelopeShaperConfig),
    [audioTransientEnvelopeShaperConfig],
  );

  const commitAudioTransientEnvelopeShaperConfig = (
    nextConfig: Partial<AudioTransientEnvelopeShaperConfig>,
    nextPresetId: AudioTransientEnvelopeShaperPresetId | null,
  ) => {
    const sanitized = sanitizeAudioTransientEnvelopeShaperConfig(nextConfig);
    setAudioTransientEnvelopeShaperPresetId(nextPresetId);
    setAudioTransientEnvelopeShaperConfig(sanitized);
    onAudioTransientEnvelopeShaperChange?.(
      sanitized,
      summarizeAudioTransientEnvelopeShaperConfig(sanitized),
    );
  };

  const handleSelectAudioTransientEnvelopeShaperPreset = (
    presetId: AudioTransientEnvelopeShaperPresetId,
  ) => {
    const preset = getAudioTransientEnvelopeShaperPresetById(presetId);
    if (!preset) return;
    commitAudioTransientEnvelopeShaperConfig(preset.config, preset.id);
  };

  const handleSelectAudioTransientEnvelopeShaperMode = (
    mode: AudioTransientEnvelopeShaperMode,
  ) => {
    const nextMix =
      audioTransientEnvelopeShaperConfig.dryWetMix <= 0
        ? 100
        : audioTransientEnvelopeShaperConfig.dryWetMix;
    commitAudioTransientEnvelopeShaperConfig(
      {
        ...audioTransientEnvelopeShaperConfig,
        mode,
        enabled: true,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioTransientEnvelopeShaperConfig = (
    patch: Partial<AudioTransientEnvelopeShaperConfig>,
  ) => {
    const nextMix =
      patch.dryWetMix !== undefined
        ? patch.dryWetMix
        : audioTransientEnvelopeShaperConfig.dryWetMix <= 0
          ? 100
          : audioTransientEnvelopeShaperConfig.dryWetMix;
    commitAudioTransientEnvelopeShaperConfig(
      {
        ...audioTransientEnvelopeShaperConfig,
        ...patch,
        enabled: nextMix > 0,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioTransientEnvelopeShaperConfig = () => {
    commitAudioTransientEnvelopeShaperConfig(
      createBypassAudioTransientEnvelopeShaperConfig(),
      null,
    );
  };

  const [audioAcousticWorldizerExpanded, setAudioAcousticWorldizerExpanded] =
    useState<boolean>(true);
  const [audioAcousticWorldizerPresetId, setAudioAcousticWorldizerPresetId] =
    useState<AudioAcousticWorldizerPresetId | null>(null);
  const [audioAcousticWorldizerConfig, setAudioAcousticWorldizerConfig] = useState<
    Readonly<AudioAcousticWorldizerConfig>
  >(() => createBypassAudioAcousticWorldizerConfig());

  const audioAcousticWorldizerSummary = useMemo(
    () => summarizeAudioAcousticWorldizerConfig(audioAcousticWorldizerConfig),
    [audioAcousticWorldizerConfig],
  );

  const commitAudioAcousticWorldizerConfig = (
    nextConfig: Partial<AudioAcousticWorldizerConfig>,
    nextPresetId: AudioAcousticWorldizerPresetId | null,
  ) => {
    const sanitized = sanitizeAudioAcousticWorldizerConfig(nextConfig);
    setAudioAcousticWorldizerPresetId(nextPresetId);
    setAudioAcousticWorldizerConfig(sanitized);
    onAudioAcousticWorldizerChange?.(
      sanitized,
      summarizeAudioAcousticWorldizerConfig(sanitized),
    );
  };

  const handleSelectAudioAcousticWorldizerPreset = (
    presetId: AudioAcousticWorldizerPresetId,
  ) => {
    const preset = getAudioAcousticWorldizerPresetById(presetId);
    if (!preset) return;
    commitAudioAcousticWorldizerConfig(preset.config, preset.id);
  };

  const handleSelectAudioAcousticWorldizerMode = (mode: AudioAcousticWorldizerMode) => {
    const nextMix =
      audioAcousticWorldizerConfig.dryWetMix <= 0
        ? 100
        : audioAcousticWorldizerConfig.dryWetMix;
    commitAudioAcousticWorldizerConfig(
      {
        ...audioAcousticWorldizerConfig,
        mode,
        enabled: true,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioAcousticWorldizerConfig = (
    patch: Partial<AudioAcousticWorldizerConfig>,
  ) => {
    const nextMix =
      patch.dryWetMix !== undefined
        ? patch.dryWetMix
        : audioAcousticWorldizerConfig.dryWetMix <= 0
          ? 100
          : audioAcousticWorldizerConfig.dryWetMix;
    commitAudioAcousticWorldizerConfig(
      {
        ...audioAcousticWorldizerConfig,
        ...patch,
        enabled: nextMix > 0,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioAcousticWorldizerConfig = () => {
    commitAudioAcousticWorldizerConfig(createBypassAudioAcousticWorldizerConfig(), null);
  };

  const [audioFormantTimbreExpanded, setAudioFormantTimbreExpanded] =
    useState<boolean>(true);
  const [audioFormantTimbrePresetId, setAudioFormantTimbrePresetId] =
    useState<AudioFormantTimbreMorpherPresetId | null>(null);
  const [audioFormantTimbreConfig, setAudioFormantTimbreConfig] = useState<
    Readonly<AudioFormantTimbreMorpherConfig>
  >(() => createBypassAudioFormantTimbreMorpherConfig());

  const audioFormantTimbreSummary = useMemo(
    () => summarizeAudioFormantTimbreMorpherConfig(audioFormantTimbreConfig),
    [audioFormantTimbreConfig],
  );

  const audioFormantTimbreMetrics = useMemo(
    () => calculatePsychoacousticMetrics(audioFormantTimbreConfig),
    [audioFormantTimbreConfig],
  );

  const commitAudioFormantTimbreConfig = (
    nextConfig: Partial<AudioFormantTimbreMorpherConfig>,
    nextPresetId: AudioFormantTimbreMorpherPresetId | null,
  ) => {
    const sanitized = sanitizeAudioFormantTimbreMorpherConfig(nextConfig);
    setAudioFormantTimbrePresetId(nextPresetId);
    setAudioFormantTimbreConfig(sanitized);
    onAudioFormantTimbreMorpherChange?.(
      sanitized,
      summarizeAudioFormantTimbreMorpherConfig(sanitized),
    );
  };

  const handleSelectAudioFormantTimbrePreset = (
    presetId: AudioFormantTimbreMorpherPresetId,
  ) => {
    const preset = getAudioFormantTimbreMorpherPresetById(presetId);
    if (!preset) return;
    commitAudioFormantTimbreConfig(preset.config, preset.id);
  };

  const handleSelectAudioFormantHarmonyVoicing = (harmonyVoicing: AudioHarmonyVoicing) => {
    const nextMix =
      audioFormantTimbreConfig.dryWetMix <= 0 ? 70 : audioFormantTimbreConfig.dryWetMix;
    commitAudioFormantTimbreConfig(
      {
        ...audioFormantTimbreConfig,
        harmonyVoicing,
        enabled: true,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioFormantTimbreConfig = (
    patch: Partial<AudioFormantTimbreMorpherConfig>,
  ) => {
    const nextMix =
      patch.dryWetMix !== undefined
        ? patch.dryWetMix
        : audioFormantTimbreConfig.dryWetMix <= 0
          ? 70
          : audioFormantTimbreConfig.dryWetMix;
    commitAudioFormantTimbreConfig(
      {
        ...audioFormantTimbreConfig,
        ...patch,
        enabled: nextMix > 0,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioFormantTimbreConfig = () => {
    commitAudioFormantTimbreConfig(createBypassAudioFormantTimbreMorpherConfig(), null);
  };

  const [audioRhythmicDelayExpanded, setAudioRhythmicDelayExpanded] = useState<boolean>(false);
  const [audioRhythmicDelayPresetId, setAudioRhythmicDelayPresetId] =
    useState<AudioRhythmicDuckingDelayPresetId | null>(null);
  const [audioRhythmicDelayConfig, setAudioRhythmicDelayConfig] = useState<
    Readonly<AudioRhythmicDuckingDelayConfig>
  >(() => createBypassAudioRhythmicDuckingDelayConfig());

  const audioRhythmicDelaySummary = useMemo(
    () => summarizeAudioRhythmicDuckingDelayConfig(audioRhythmicDelayConfig),
    [audioRhythmicDelayConfig],
  );

  const audioRhythmicDelayTelemetry = useMemo(
    () => analyzeAudioRhythmicDuckingDelayTelemetry(audioRhythmicDelayConfig),
    [audioRhythmicDelayConfig],
  );

  const commitAudioRhythmicDelayConfig = (
    nextConfig: Partial<AudioRhythmicDuckingDelayConfig>,
    nextPresetId: AudioRhythmicDuckingDelayPresetId | null,
  ) => {
    const sanitized = sanitizeAudioRhythmicDuckingDelayConfig(nextConfig);
    setAudioRhythmicDelayPresetId(nextPresetId);
    setAudioRhythmicDelayConfig(sanitized);
    onAudioRhythmicDuckingDelayChange?.(
      sanitized,
      summarizeAudioRhythmicDuckingDelayConfig(sanitized),
    );
  };

  const handleSelectAudioRhythmicDelayPreset = (
    presetId: AudioRhythmicDuckingDelayPresetId,
  ) => {
    const preset = getAudioRhythmicDuckingDelayPresetById(presetId);
    if (!preset) return;
    commitAudioRhythmicDelayConfig(preset.config, preset.id);
  };

  const handleSelectAudioRhythmicDelayMode = (mode: AudioRhythmicDuckingDelayMode) => {
    const nextMix =
      audioRhythmicDelayConfig.dryWetMix <= 0 ? 0.35 : audioRhythmicDelayConfig.dryWetMix;
    commitAudioRhythmicDelayConfig(
      {
        ...audioRhythmicDelayConfig,
        mode,
        enabled: true,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleUpdateAudioRhythmicDelayConfig = (
    patch: Partial<AudioRhythmicDuckingDelayConfig>,
  ) => {
    const nextMix =
      patch.dryWetMix !== undefined
        ? patch.dryWetMix
        : audioRhythmicDelayConfig.dryWetMix <= 0
          ? 0.35
          : audioRhythmicDelayConfig.dryWetMix;
    commitAudioRhythmicDelayConfig(
      {
        ...audioRhythmicDelayConfig,
        ...patch,
        enabled: nextMix > 0,
        dryWetMix: nextMix,
      },
      null,
    );
  };

  const handleResetAudioRhythmicDelayConfig = () => {
    commitAudioRhythmicDelayConfig(createBypassAudioRhythmicDuckingDelayConfig(), null);
  };

  const activeEqPreset = useMemo(() => getParametricEqPreset(eqPresetId), [eqPresetId]);
  const parametricEqCurve = useMemo(
    () =>
      buildParametricEqSvgCurve(activeEqPreset, {
        width: 320,
        height: 72,
        padding: 6,
        sampleCount: 64,
      }),
    [activeEqPreset],
  );
  const parametricEqSummary = useMemo(() => summarizeEqPreset(activeEqPreset), [activeEqPreset]);

  const activeSilencePreset = useMemo(
    () => SILENCE_SENSITIVITY_PRESET_MAP.get(silencePresetId) ?? SILENCE_SENSITIVITY_PRESETS[1],
    [silencePresetId],
  );

  const silenceAnalysis = useMemo(() => {
    const sampleRate = 100;
    const trackMap = new Map(mixerTracks.map((t) => [t.id, t]));
    const allClips = Object.values(clips);
    const activeTrackClips = activeTrack
      ? allClips.filter((c) => c.trackId === activeTrack.id)
      : [];
    const targetClips =
      activeTrackClips.length > 0
        ? activeTrackClips
        : allClips.filter((c) => trackMap.has(c.trackId));

    let maxEndSec = 0;
    for (const clip of targetClips) {
      const start = Number.isFinite(clip.startOnTimeline) ? Math.max(0, clip.startOnTimeline) : 0;
      const dur = Number.isFinite(clip.duration) ? Math.max(0, clip.duration) : 0;
      if (start + dur > maxEndSec) {
        maxEndSec = start + dur;
      }
    }

    if (maxEndSec <= 0) {
      return detectSilenceSpans([], sampleRate, {
        thresholdDb: activeSilencePreset.thresholdDb,
        minSilenceSec: activeSilencePreset.minSilenceSec,
      });
    }

    const cappedDuration = Math.min(60, maxEndSec);
    const totalSamples = Math.max(1, Math.ceil(cappedDuration * sampleRate));
    const envelope = new Float32Array(totalSamples);

    for (const clip of targetClips) {
      if (clip.disabled) continue;
      const track = trackMap.get(clip.trackId);
      const trackMuted = Boolean(track?.muted);
      if (clip.muted || trackMuted) continue;

      const clipVol =
        typeof clip.volume === 'number' && Number.isFinite(clip.volume)
          ? Math.max(0, clip.volume)
          : 1;
      const trackVol =
        track && typeof track.volume === 'number' && Number.isFinite(track.volume)
          ? Math.max(0, track.volume)
          : 1;
      const amp = Math.min(1, clipVol * trackVol);
      if (amp <= 0) continue;

      const startSec = Number.isFinite(clip.startOnTimeline)
        ? Math.max(0, clip.startOnTimeline)
        : 0;
      const endSec = Math.min(
        cappedDuration,
        startSec + (Number.isFinite(clip.duration) ? Math.max(0, clip.duration) : 0),
      );
      const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
      const endIdx = Math.min(totalSamples, Math.ceil(endSec * sampleRate));
      for (let i = startIdx; i < endIdx; i += 1) {
        const current = envelope.at(i) ?? 0;
        if (amp > current) {
          envelope[i] = amp;
        }
      }
    }

    return detectSilenceSpans(envelope, sampleRate, {
      thresholdDb: activeSilencePreset.thresholdDb,
      minSilenceSec: activeSilencePreset.minSilenceSec,
    });
  }, [activeTrack, clips, mixerTracks, activeSilencePreset]);

  const silenceStatusText = silenceJumpNote
    ? `${silenceAnalysis.summary} · ${silenceJumpNote}`
    : silenceAnalysis.summary;

  const handleSelectSilencePreset = (presetId: SilenceSensitivityPresetId) => {
    setSilencePresetId(presetId);
    setSilenceJumpNote('');
  };

  const handleJumpNextSilence = () => {
    // Read playhead imperatively to keep 0 playhead subscriptions in AudioMixerPanel
    const state = useEditorStore.getState();
    const currentPlayhead = Number.isFinite(state.playhead) ? state.playhead : 0;
    const nextBoundary = findNextSilenceBoundary(
      silenceAnalysis.spans,
      currentPlayhead,
      'next',
    );
    if (nextBoundary !== null) {
      state.setPlayhead(nextBoundary);
      setSilenceJumpNote(`Jumped to ${nextBoundary.toFixed(2)}s`);
    } else {
      setSilenceJumpNote(`No next silence after ${currentPlayhead.toFixed(2)}s`);
    }
  };

  const trackBusAssignments = useMemo(() => {
    const map = new Map<string, AudioBusRole>();
    for (const track of mixerTracks) {
      map.set(track.id, inferDefaultBusRole(track));
    }
    return map;
  }, [mixerTracks]);

  const stemExportPlan = useMemo(
    () => buildStemExportPlan(mixerTracks, trackBusAssignments, busMixState),
    [mixerTracks, trackBusAssignments, busMixState],
  );

  const stemExportSummary = useMemo(() => {
    if (stemExportPlan.length === 0) {
      return 'Stems: 0 active';
    }
    const roles = stemExportPlan.map((stem) => stem.label).join(', ');
    const noun = stemExportPlan.length === 1 ? 'stem' : 'stems';
    return `Stems: ${stemExportPlan.length} active ${noun} (${roles})`;
  }, [stemExportPlan]);

  const handleToggleBusMute = (role: AudioBusRole) => {
    setBusMixState((prev) => {
      const current = prev.get(role);
      return setBusMute(prev, role, !current?.muted);
    });
  };

  const handleToggleBusSolo = (role: AudioBusRole) => {
    setBusMixState((prev) => {
      const current = prev.get(role);
      return setBusSolo(prev, role, !current?.soloed);
    });
  };

  const isLocked = Boolean(activeTrack?.locked);

  const trackLoudnessEstimate = useMemo(() => {
    const linearVol =
      activeTrack && typeof activeTrack.volume === 'number' && Number.isFinite(activeTrack.volume)
        ? Math.max(0.05, Math.min(2, activeTrack.volume))
        : 1;
    const volumeDb = 20 * Math.log10(linearVol);
    const eqBoostDb = activeConfig.bypass
      ? 0
      : (activeConfig.lowGainDb + activeConfig.midGainDb + activeConfig.highGainDb) / 3;
    const measuredLufs = -18 + volumeDb + eqBoostDb;
    const truePeakDbfs = measuredLufs + 12.5;
    return { measuredLufs, truePeakDbfs, linearVol };
  }, [activeTrack, activeConfig]);

  const loudnessCompliance = useMemo(
    () =>
      evaluateLoudnessCompliance(
        trackLoudnessEstimate.measuredLufs,
        trackLoudnessEstimate.truePeakDbfs,
        selectedStandardId,
      ),
    [trackLoudnessEstimate, selectedStandardId],
  );

  const loudnessHistory = useMemo(() => {
    const trackInputs = mixerTracks.map((track) => {
      const cfg = dspMap.get(track.id);
      const dspGainDb =
        cfg && !cfg.bypass ? (cfg.lowGainDb + cfg.midGainDb + cfg.highGainDb) / 3 : 0;
      return {
        id: track.id,
        type: track.type,
        muted: track.muted,
        solo: track.solo,
        volume: track.volume,
        dspGainDb,
      };
    });
    return analyzeMultiTrackLoudnessHistory(trackInputs, Object.values(clips), {
      targetId: selectedStandardId,
    });
  }, [mixerTracks, clips, dspMap, selectedStandardId]);

  const loudnessSparkline = useMemo(
    () =>
      buildLoudnessSparklineSvg(loudnessHistory.samples, {
        width: 320,
        height: 68,
        padding: 4,
        targetLufs: loudnessHistory.target.targetLufs,
      }),
    [loudnessHistory],
  );

  const worstHotspot = loudnessHistory.hotspots[0] ?? null;

  const handleSelectLoudnessTarget = (targetId: LoudnessStandardId) => {
    setSelectedStandardId(targetId);
    setHotspotJumpNote('');
  };

  const handleJumpWorstHotspot = () => {
    if (!worstHotspot) return;
    // Imperative seek keeps 0 playhead store subscriptions in AudioMixerPanel
    useEditorStore.getState().setPlayhead(worstHotspot.peakTimeSec);
    setHotspotJumpNote(
      `Jumped to ${worstHotspot.startTimecode} (${worstHotspot.maxTruePeakDbtp.toFixed(1)} dBTP)`,
    );
  };

  const handleNormalizeLoudness = () => {
    if (!activeTrack || isLocked || loudnessCompliance.compliant) return;
    const multiplier = dbToLinearGain(loudnessCompliance.gainAdjustmentDb);
    const nextVolume = Math.max(
      0.05,
      Math.min(2, Math.round(trackLoudnessEstimate.linearVol * multiplier * 100) / 100),
    );
    setTrackVolume(activeTrack.id, nextVolume);
  };

  const handlePresetClick = (presetId: Exclude<AudioDspPresetId, 'custom'>) => {
    if (!activeTrack || isLocked) return;
    applyTrackAudioPreset(activeTrack.id, presetId);
  };

  const handleDspSliderChange = (patch: Partial<TrackAudioDspConfig>) => {
    if (!activeTrack || isLocked) return;
    setTrackAudioDsp(activeTrack.id, {
      ...patch,
      bypass: false,
      presetId: 'custom',
    });
  };

  const handleAutoDuck = () => {
    if (!activeTrack || !duckDialogueTrack || isLocked) return;
    autoDuckMusicUnderDialogue(duckDialogueTrack.id, activeTrack.id, activeConfig.autoDuckDepthDb);
  };

  return (
    <VStack
      as="section"
      gap={2}
      data-testid="audio-mixer-panel"
      aria-label="Broadcast Audio DSP Mixer"
      className={cn(
        'rounded border border-border bg-card p-2.5 text-xs',
        className,
      )}
    >
      {/* Header: Track Channel Strip Selector + Close */}
      <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
        <HStack
          role="group"
          aria-label="Audio channel strips"
          align="center"
          wrap="wrap"
          gap={1}
        >
          {mixerTracks.map((track) => {
            const selected = activeTrack?.id === track.id;
            const cfg = dspMap.get(track.id);
            const dspActive = Boolean(cfg && !cfg.bypass);
            return (
              <button
                key={track.id}
                type="button"
                data-testid={`mixer-track-${track.id}`}
                aria-pressed={selected}
                onClick={() => setSelectedTrackId(track.id)}
                className={cn(
                  'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                <span>{track.label}</span>
                {dspActive && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                    title="DSP active"
                  />
                )}
              </button>
            );
          })}
        </HStack>

        <HStack align="center" gap={1}>
          {activeTrack && (
            <>
              <button
                type="button"
                data-testid="mixer-track-mute"
                aria-pressed={activeTrack.muted}
                onClick={() => toggleTrackMute(activeTrack.id)}
                className={cn(
                  'h-6 px-2 rounded border text-3xs font-medium transition-colors',
                  activeTrack.muted
                    ? 'border-destructive/60 bg-destructive/15 text-destructive'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                )}
              >
                M
              </button>
              <button
                type="button"
                data-testid="mixer-track-solo"
                aria-pressed={Boolean(activeTrack.solo)}
                onClick={() => toggleTrackSolo(activeTrack.id)}
                className={cn(
                  'h-6 px-2 rounded border text-3xs font-medium transition-colors',
                  activeTrack.solo
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-400'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                )}
              >
                S
              </button>
            </>
          )}
          {onClose && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              aria-label="Close Audio Mixer"
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Close
            </Button>
          )}
        </HStack>
      </HStack>

      {/* 4 Curated Broadcast DSP Presets */}
      <HStack
        role="group"
        aria-label="Broadcast audio DSP presets"
        align="center"
        wrap="wrap"
        gap={1}
      >
        {AUDIO_DSP_PRESETS.map((preset) => {
          const pressed = activeConfig.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`audio-dsp-preset-${preset.id}`}
              aria-pressed={pressed}
              disabled={!activeTrack || isLocked}
              title={preset.description}
              onClick={() => handlePresetClick(preset.id)}
              className={cn(
                'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40',
                pressed
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
              )}
            >
              {preset.label}
            </button>
          );
        })}
      </HStack>

      {/* 3-Band Parametric EQ + Dynamics Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 rounded border border-border bg-background/60 p-2">
        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>EQ Low</span>
            <span className="font-mono text-foreground">{formatDb(activeConfig.lowGainDb)}</span>
          </span>
          <input
            type="range"
            aria-label="Low EQ Gain (dB)"
            data-testid="mixer-eq-low"
            min={-12}
            max={12}
            step={0.5}
            disabled={!activeTrack || isLocked}
            value={activeConfig.lowGainDb}
            onChange={(e) => handleDspSliderChange({ lowGainDb: Number(e.target.value) })}
            className="w-full accent-primary"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>EQ Mid</span>
            <span className="font-mono text-foreground">{formatDb(activeConfig.midGainDb)}</span>
          </span>
          <input
            type="range"
            aria-label="Mid EQ Gain (dB)"
            data-testid="mixer-eq-mid"
            min={-12}
            max={12}
            step={0.5}
            disabled={!activeTrack || isLocked}
            value={activeConfig.midGainDb}
            onChange={(e) => handleDspSliderChange({ midGainDb: Number(e.target.value) })}
            className="w-full accent-primary"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>EQ High</span>
            <span className="font-mono text-foreground">{formatDb(activeConfig.highGainDb)}</span>
          </span>
          <input
            type="range"
            aria-label="High EQ Gain (dB)"
            data-testid="mixer-eq-high"
            min={-12}
            max={12}
            step={0.5}
            disabled={!activeTrack || isLocked}
            value={activeConfig.highGainDb}
            onChange={(e) => handleDspSliderChange({ highGainDb: Number(e.target.value) })}
            className="w-full accent-primary"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>Comp Thr</span>
            <span className="font-mono text-foreground">
              {activeConfig.compressorThresholdDb.toFixed(0)} dBFS
            </span>
          </span>
          <input
            type="range"
            aria-label="Compressor Threshold (dBFS)"
            data-testid="mixer-comp-threshold"
            min={-48}
            max={0}
            step={1}
            disabled={!activeTrack || isLocked}
            value={activeConfig.compressorThresholdDb}
            onChange={(e) =>
              handleDspSliderChange({
                compressorThresholdDb: Number(e.target.value),
                compressorRatio: activeConfig.compressorRatio <= 1 ? 2.5 : activeConfig.compressorRatio,
              })
            }
            className="w-full accent-primary"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>Gate Thr</span>
            <span className="font-mono text-foreground">
              {activeConfig.noiseGateThresholdDb.toFixed(0)} dBFS
            </span>
          </span>
          <input
            type="range"
            aria-label="Noise Gate Threshold (dBFS)"
            data-testid="mixer-gate-threshold"
            min={-80}
            max={-10}
            step={1}
            disabled={!activeTrack || isLocked}
            value={activeConfig.noiseGateThresholdDb}
            onChange={(e) =>
              handleDspSliderChange({ noiseGateThresholdDb: Number(e.target.value) })
            }
            className="w-full accent-primary"
          />
        </label>
      </div>

      {/* Broadcast Loudness Compliance & 1-Click Auto-Normalization */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5">
        <div
          role="group"
          aria-label="Broadcast loudness compliance targets"
          className="flex flex-wrap items-center gap-1"
        >
          {LOUDNESS_STANDARDS.map((std) => {
            const selected = selectedStandardId === std.id;
            return (
              <button
                key={std.id}
                type="button"
                data-testid={`loudness-standard-${std.id}`}
                aria-pressed={selected}
                title={std.description}
                onClick={() => setSelectedStandardId(std.id)}
                className={cn(
                  'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {std.shortLabel}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="mixer-normalize-button"
          disabled={!activeTrack || isLocked || loudnessCompliance.compliant}
          onClick={handleNormalizeLoudness}
          className={cn(
            'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40',
            loudnessCompliance.compliant
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
              : 'border-amber-500/60 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25',
          )}
        >
          1-Click Normalize
        </button>
      </div>

      {/* Submix Buses & Stems (Dialogue / Music / SFX) */}
      <div
        data-testid="audio-submix-panel"
        aria-label="Submix Buses and Stems"
        className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div
          role="group"
          aria-label="Audio submix bus solo and mute controls"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="text-3xs font-medium text-muted-foreground">Submix Buses</span>
          {AUDIO_STEM_BUSES.map((bus) => {
            const channel = busMixState.get(bus.role);
            const muted = Boolean(channel?.muted);
            const soloed = Boolean(channel?.soloed);
            return (
              <div
                key={bus.role}
                className="inline-flex items-center gap-1 rounded border border-border bg-muted/20 px-1.5 py-0.5"
              >
                <span className="text-3xs font-medium text-foreground">{bus.label}</span>
                <button
                  type="button"
                  data-testid={`submix-bus-solo-${bus.role}`}
                  aria-label={`Solo ${bus.label} bus`}
                  aria-pressed={soloed}
                  onClick={() => handleToggleBusSolo(bus.role)}
                  className={cn(
                    'h-5 px-1.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    soloed
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-400'
                      : 'border-border bg-background/60 text-muted-foreground hover:text-foreground',
                  )}
                >
                  S
                </button>
                <button
                  type="button"
                  data-testid={`submix-bus-mute-${bus.role}`}
                  aria-label={`Mute ${bus.label} bus`}
                  aria-pressed={muted}
                  onClick={() => handleToggleBusMute(bus.role)}
                  className={cn(
                    'h-5 px-1.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    muted
                      ? 'border-destructive/60 bg-destructive/15 text-destructive'
                      : 'border-border bg-background/60 text-muted-foreground hover:text-foreground',
                  )}
                >
                  M
                </button>
              </div>
            );
          })}
        </div>

        <span
          data-testid="audio-submix-summary"
          aria-live="polite"
          className="text-3xs font-mono text-muted-foreground"
        >
          {stemExportSummary}
        </span>
      </div>

      {/* Silence Detector & Jump (Zero playhead subscriptions) */}
      <div
        data-testid="audio-silence-panel"
        aria-label="Silence Detector and Jump"
        className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div
          role="group"
          aria-label="Silence sensitivity presets"
          className="flex flex-wrap items-center gap-1"
        >
          <span className="text-3xs font-medium text-muted-foreground">Silence Detector</span>
          {SILENCE_SENSITIVITY_PRESETS.map((preset) => {
            const pressed = silencePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`audio-silence-preset-${preset.id}`}
                aria-pressed={pressed}
                title={preset.description}
                onClick={() => handleSelectSilencePreset(preset.id)}
                className={cn(
                  'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  pressed
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="audio-silence-jump"
            onClick={handleJumpNextSilence}
            className="h-5 px-2 rounded border border-primary/50 bg-primary/15 text-3xs font-medium text-foreground hover:bg-primary/25 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Jump to Next Cut / Silence
          </button>
          <span
            data-testid="audio-silence-status"
            aria-live="polite"
            className="text-3xs font-mono text-muted-foreground"
          >
            {silenceStatusText}
          </span>
        </div>
      </div>

      {/* Multi-Track Loudness History Graph & True-Peak Hotspot Analyzer (Zero playhead subscriptions) */}
      <div
        data-testid="loudness-history-panel"
        aria-label="Multi-Track Audio Loudness History and True-Peak Graph"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div
            role="group"
            aria-label="Loudness history target selector"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-3xs font-medium text-muted-foreground">Loudness Graph</span>
            {LOUDNESS_HISTORY_TARGETS.map((target) => {
              const pressed = selectedStandardId === target.id;
              return (
                <button
                  key={target.id}
                  type="button"
                  data-testid={`loudness-history-target-${target.id}`}
                  aria-pressed={pressed}
                  title={target.description}
                  onClick={() => handleSelectLoudnessTarget(target.id)}
                  className={cn(
                    'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    pressed
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                  )}
                >
                  {target.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="loudness-jump-hotspot-button"
            disabled={!worstHotspot}
            onClick={handleJumpWorstHotspot}
            className={cn(
              'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40',
              worstHotspot
                ? 'border-destructive/60 bg-destructive/15 text-destructive hover:bg-destructive/25'
                : 'border-border bg-muted/20 text-muted-foreground',
            )}
          >
            {worstHotspot
              ? `Jump to Worst Peak (${worstHotspot.startTimecode})`
              : 'No Peak Hotspots'}
          </button>
        </div>

        <svg
          data-testid="loudness-history-svg"
          role="img"
          aria-label={`Short-term LUFS history graph for ${loudnessHistory.target.label}`}
          viewBox={`0 0 ${loudnessSparkline.width} ${loudnessSparkline.height}`}
          className="h-14 w-full rounded border border-border/60 bg-background/80"
          preserveAspectRatio="none"
        >
          <line
            data-testid="loudness-target-line"
            x1={0}
            y1={loudnessSparkline.targetLineY}
            x2={loudnessSparkline.width}
            y2={loudnessSparkline.targetLineY}
            stroke="currentColor"
            strokeOpacity={0.4}
            strokeDasharray="4 3"
            strokeWidth={1}
          />
          {loudnessSparkline.areaPath && (
            <path
              d={loudnessSparkline.areaPath}
              fill="currentColor"
              fillOpacity={0.12}
              className="text-primary"
            />
          )}
          {loudnessSparkline.shortTermPath && (
            <path
              data-testid="loudness-short-term-path"
              d={loudnessSparkline.shortTermPath}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              className="text-primary"
            />
          )}
          {loudnessSparkline.hotspotMarkers.map((pt, idx) => (
            <circle
              key={`hotspot-${pt.timeSec}-${idx}`}
              data-testid={`loudness-hotspot-marker-${idx}`}
              cx={pt.x}
              cy={pt.y}
              r={2.5}
              fill="#ef4444"
            />
          ))}
        </svg>

        <div
          data-testid="loudness-history-summary"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 text-3xs font-mono text-muted-foreground"
        >
          <span>
            Integrated {loudnessHistory.integratedLufs.toFixed(1)} LUFS · LRA{' '}
            {loudnessHistory.lraLu.toFixed(1)} LU · Max TP{' '}
            {loudnessHistory.maxTruePeakDbtp.toFixed(1)} dBTP · {loudnessHistory.hotspots.length}{' '}
            {loudnessHistory.hotspots.length === 1 ? 'hotspot' : 'hotspots'}
            {hotspotJumpNote ? ` · ${hotspotJumpNote}` : ''}
          </span>
          <span
            data-testid="loudness-history-compliance"
            className={cn(
              'font-semibold',
              loudnessHistory.complianceStatus === 'PASS'
                ? 'text-emerald-400'
                : loudnessHistory.complianceStatus === 'TRUE_PEAK_CLIP'
                  ? 'text-destructive'
                  : 'text-amber-400',
            )}
          >
            {loudnessHistory.complianceStatus}
          </span>
        </div>
      </div>

      {/* 5-Band Parametric EQ, De-Esser & Voice Isolation Curve (Zero playhead subscriptions) */}
      <div
        data-testid="parametric-eq-panel"
        aria-label="5-Band Parametric EQ, De-Esser and Voice Isolation Curve"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div
            role="group"
            aria-label="Voice EQ and De-Esser presets"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-3xs font-medium text-muted-foreground">5-Band EQ &amp; De-Esser</span>
            {PARAMETRIC_EQ_PRESETS.map((preset) => {
              const pressed = eqPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`parametric-eq-preset-${preset.id}`}
                  aria-pressed={pressed}
                  title={preset.description}
                  onClick={() => setEqPresetId(preset.id)}
                  className={cn(
                    'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    pressed
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                  )}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
          <span className="text-3xs font-mono text-muted-foreground">20 Hz – 20 kHz</span>
        </div>

        <svg
          data-testid="parametric-eq-svg"
          role="img"
          aria-label={`5-band parametric EQ response curve for ${activeEqPreset.label}`}
          viewBox={`0 0 ${parametricEqCurve.width} ${parametricEqCurve.height}`}
          className="h-16 w-full rounded border border-border/60 bg-background/80"
          preserveAspectRatio="none"
        >
          <line
            data-testid="parametric-eq-zero-line"
            x1={0}
            y1={parametricEqCurve.zeroDbY}
            x2={parametricEqCurve.width}
            y2={parametricEqCurve.zeroDbY}
            stroke="currentColor"
            strokeOpacity={0.35}
            strokeDasharray="4 3"
            strokeWidth={1}
          />
          {parametricEqCurve.areaPath && (
            <path
              d={parametricEqCurve.areaPath}
              fill="currentColor"
              fillOpacity={0.14}
              className="text-primary"
            />
          )}
          {parametricEqCurve.curvePath && (
            <path
              data-testid="parametric-eq-curve-path"
              d={parametricEqCurve.curvePath}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              className="text-primary"
            />
          )}
          {parametricEqCurve.bandNodes.map((node, idx) => (
            <circle
              key={node.id}
              data-testid={`parametric-eq-node-${idx}`}
              cx={node.x}
              cy={node.y}
              r={node.enabled ? 2.8 : 2}
              fill={node.enabled ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth={1.2}
              className={node.enabled ? 'text-emerald-400' : 'text-muted-foreground'}
            />
          ))}
          {parametricEqCurve.deEsserNode?.enabled && (
            <circle
              data-testid="parametric-eq-deesser-node"
              cx={parametricEqCurve.deEsserNode.x}
              cy={parametricEqCurve.deEsserNode.y}
              r={3}
              fill="#f59e0b"
            />
          )}
        </svg>

        <div
          data-testid="parametric-eq-status"
          aria-live="polite"
          className="text-3xs font-mono text-muted-foreground"
        >
          {parametricEqSummary}
        </div>
      </div>

      {/* Spatial Audio, Room Reverb & Pitch (Collapsible, zero playhead subscriptions) */}
      <div
        data-testid="spatial-audio-panel"
        aria-label="Spatial Audio, Room Reverb and Pitch"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="spatial-audio-collapse-toggle"
            aria-expanded={spatialExpanded}
            onClick={() => setSpatialExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {spatialExpanded ? '▾' : '▸'} Spatial Audio, Room Reverb &amp; Pitch
          </button>

          <button
            type="button"
            data-testid="spatial-audio-reset"
            aria-label="Reset Spatial Audio, Room Reverb and Pitch"
            onClick={handleResetSpatialConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {spatialExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Spatial audio and room reverb presets"
              className="flex flex-wrap items-center gap-1"
            >
              {SPATIAL_AUDIO_PRESETS.map((preset) => {
                const pressed = spatialPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`spatial-audio-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectSpatialPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Stereo Width</span>
                  <span className="font-mono text-foreground">
                    {Math.round(spatialConfig.stereoWidth * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Stereo Width"
                  data-testid="spatial-audio-width"
                  min={0}
                  max={2}
                  step={0.05}
                  value={spatialConfig.stereoWidth}
                  onChange={(e) =>
                    handleUpdateSpatialConfig({ stereoWidth: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Room Reverb</span>
                  <span className="font-mono text-foreground">
                    {Math.round(spatialConfig.reverbWet * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Room Reverb Wet Mix"
                  data-testid="spatial-audio-reverb-wet"
                  min={0}
                  max={1}
                  step={0.02}
                  value={spatialConfig.reverbWet}
                  onChange={(e) =>
                    handleUpdateSpatialConfig({ reverbWet: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Pitch (st)</span>
                  <span className="font-mono text-foreground">
                    {spatialConfig.pitchSemitones > 0 ? '+' : ''}
                    {spatialConfig.pitchSemitones.toFixed(1)} st
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Pitch Shift Semitones"
                  data-testid="spatial-audio-pitch"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={spatialConfig.pitchSemitones}
                  onChange={(e) =>
                    handleUpdateSpatialConfig({ pitchSemitones: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="spatial-audio-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {spatialSummary}
            </div>
          </div>
        )}
      </div>

      {/* Multiband Dynamics & True-Peak Limiter (Collapsible, zero playhead subscriptions) */}
      <div
        data-testid="multiband-dynamics-panel"
        aria-label="Multiband Dynamics and True-Peak Limiter"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="multiband-dynamics-collapse-toggle"
            aria-expanded={multibandExpanded}
            onClick={() => setMultibandExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {multibandExpanded ? '▾' : '▸'} Multiband Dynamics &amp; True-Peak Limiter
          </button>

          <button
            type="button"
            data-testid="multiband-dynamics-reset"
            aria-label="Reset Multiband Dynamics and True-Peak Limiter"
            onClick={handleResetMultibandConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {multibandExpanded && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div
                role="group"
                aria-label="Multiband dynamics presets"
                className="flex flex-wrap items-center gap-1"
              >
                {MULTIBAND_PRESETS.map((preset) => {
                  const pressed = multibandPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`multiband-preset-${preset.id}`}
                      aria-pressed={pressed}
                      title={preset.description}
                      onClick={() => handleSelectMultibandPreset(preset.id)}
                      className={cn(
                        'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        pressed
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
                aria-label="True-peak limiter ceiling"
                className="flex flex-wrap items-center gap-1"
              >
                <span className="text-3xs text-muted-foreground">Ceiling</span>
                {([-1.0, -1.5, -2.0] as const).map((ceilingDb) => {
                  const pressed =
                    !multibandConfig.bypass &&
                    Math.abs(multibandConfig.limiterCeilingDb - ceilingDb) < 0.01;
                  return (
                    <button
                      key={ceilingDb}
                      type="button"
                      data-testid={`multiband-ceiling-${Math.abs(ceilingDb).toFixed(1)}`}
                      aria-pressed={pressed}
                      onClick={() =>
                        handleUpdateMultibandConfig({ limiterCeilingDb: ceilingDb })
                      }
                      className={cn(
                        'h-5 px-1.5 rounded border text-3xs font-mono font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        pressed
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                      )}
                    >
                      {ceilingDb.toFixed(1)} dBTP
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Low Ratio</span>
                  <span className="font-mono text-foreground">
                    {multibandConfig.lowBand.ratio.toFixed(1)}:1
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Low Band Compression Ratio"
                  data-testid="multiband-low-ratio"
                  min={1}
                  max={20}
                  step={0.5}
                  value={multibandConfig.lowBand.ratio}
                  onChange={(e) =>
                    handleUpdateMultibandConfig({
                      lowBand: {
                        ...multibandConfig.lowBand,
                        ratio: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Mid Ratio</span>
                  <span className="font-mono text-foreground">
                    {multibandConfig.midBand.ratio.toFixed(1)}:1
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Mid Band Compression Ratio"
                  data-testid="multiband-mid-ratio"
                  min={1}
                  max={20}
                  step={0.5}
                  value={multibandConfig.midBand.ratio}
                  onChange={(e) =>
                    handleUpdateMultibandConfig({
                      midBand: {
                        ...multibandConfig.midBand,
                        ratio: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>High Ratio</span>
                  <span className="font-mono text-foreground">
                    {multibandConfig.highBand.ratio.toFixed(1)}:1
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="High Band Compression Ratio"
                  data-testid="multiband-high-ratio"
                  min={1}
                  max={20}
                  step={0.5}
                  value={multibandConfig.highBand.ratio}
                  onChange={(e) =>
                    handleUpdateMultibandConfig({
                      highBand: {
                        ...multibandConfig.highBand,
                        ratio: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="multiband-dynamics-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {multibandSummary}
            </div>
          </div>
        )}
      </div>

      {/* Harmonic Exciter & Tape Warmth (Collapsible, zero playhead subscriptions) */}
      <div
        data-testid="harmonic-warmth-panel"
        aria-label="Harmonic Exciter and Tape Warmth"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="harmonic-warmth-collapse-toggle"
            aria-expanded={harmonicExpanded}
            onClick={() => setHarmonicExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {harmonicExpanded ? '▾' : '▸'} Harmonic Exciter &amp; Tape Warmth
          </button>

          <button
            type="button"
            data-testid="harmonic-warmth-reset"
            aria-label="Reset Harmonic Exciter and Tape Warmth"
            onClick={handleResetHarmonicConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {harmonicExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Harmonic exciter and tape warmth presets"
              className="flex flex-wrap items-center gap-1"
            >
              {HARMONIC_WARMTH_PRESETS.map((preset) => {
                const pressed = harmonicPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`harmonic-warmth-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectHarmonicPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Exciter Air</span>
                  <span className="font-mono text-foreground">
                    {Math.round(harmonicConfig.exciterDrive)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Exciter Air Drive"
                  data-testid="harmonic-warmth-exciter"
                  min={0}
                  max={100}
                  step={1}
                  value={harmonicConfig.exciterDrive}
                  onChange={(e) =>
                    handleUpdateHarmonicConfig({ exciterDrive: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Sub-Bass Punch</span>
                  <span className="font-mono text-foreground">
                    {Math.round(harmonicConfig.subBassBoost)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Sub-Bass Punch Boost"
                  data-testid="harmonic-warmth-sub-bass"
                  min={0}
                  max={100}
                  step={1}
                  value={harmonicConfig.subBassBoost}
                  onChange={(e) =>
                    handleUpdateHarmonicConfig({ subBassBoost: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Tape Saturation</span>
                  <span className="font-mono text-foreground">
                    {Math.round(harmonicConfig.tapeSaturation)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Analog Tape Saturation"
                  data-testid="harmonic-warmth-tape"
                  min={0}
                  max={100}
                  step={1}
                  value={harmonicConfig.tapeSaturation}
                  onChange={(e) =>
                    handleUpdateHarmonicConfig({ tapeSaturation: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="harmonic-warmth-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {harmonicSummary.summaryLine}
            </div>
          </div>
        )}
      </div>

      {/* Transient Shaper & Acoustic De-Reverb (Collapsible, zero playhead subscriptions) */}
      <div
        data-testid="transient-dereverb-panel"
        aria-label="Transient Shaper and Acoustic De-Reverb"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="transient-dereverb-collapse-toggle"
            aria-expanded={transientExpanded}
            onClick={() => setTransientExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {transientExpanded ? '▾' : '▸'} Transient Shaper &amp; Acoustic De-Reverb
          </button>

          <button
            type="button"
            data-testid="transient-dereverb-reset"
            aria-label="Reset Transient Shaper and Acoustic De-Reverb"
            onClick={handleResetTransientConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Reset
          </button>
        </div>

        {transientExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Transient shaper and acoustic de-reverb presets"
              className="flex flex-wrap items-center gap-1"
            >
              {TRANSIENT_DEREVERB_PRESETS.map((preset) => {
                const pressed = transientPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`transient-dereverb-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectTransientPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Attack Punch (dB)</span>
                  <span className="font-mono text-foreground">
                    {formatDb(transientConfig.attackGainDb)}
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Attack Punch (dB)"
                  data-testid="transient-dereverb-attack"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={transientConfig.attackGainDb}
                  onChange={(e) =>
                    handleUpdateTransientConfig({ attackGainDb: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Sustain (dB)</span>
                  <span className="font-mono text-foreground">
                    {formatDb(transientConfig.sustainGainDb)}
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Sustain (dB)"
                  data-testid="transient-dereverb-sustain"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={transientConfig.sustainGainDb}
                  onChange={(e) =>
                    handleUpdateTransientConfig({ sustainGainDb: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>De-Reverb (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(transientConfig.deReverbStrength * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="De-Reverb (%)"
                  data-testid="transient-dereverb-strength"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(transientConfig.deReverbStrength * 100)}
                  onChange={(e) =>
                    handleUpdateTransientConfig({
                      deReverbStrength: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="transient-dereverb-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {transientSummary.summaryLabel}
            </div>
          </div>
        )}
      </div>

      {/* Spectral Noise Reduction, Hum/Buzz Notch & Dialogue Clarity (Collapsible, zero playhead subscriptions) */}
      <div
        data-testid="audio-noise-reduction-panel"
        aria-label="Noise Reduction and Hum Removal"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="audio-noise-reduction-collapse-toggle"
            aria-expanded={noiseReductionExpanded}
            onClick={() => setNoiseReductionExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {noiseReductionExpanded ? '▾' : '▸'} Noise Reduction &amp; Hum Removal
          </button>

          <button
            type="button"
            data-testid="audio-noise-reduction-reset"
            aria-label="Reset Noise Reduction and Hum Removal"
            onClick={handleResetNoiseReductionConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {noiseReductionExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Noise reduction and hum removal presets"
              className="flex flex-wrap items-center gap-1"
            >
              {AUDIO_NOISE_REDUCTION_PRESETS.map((preset) => {
                const pressed = noiseReductionPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`audio-noise-reduction-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectNoiseReductionPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Broadband Cut (dB)</span>
                  <span className="font-mono text-foreground">
                    -{noiseReductionConfig.broadbandReductionDb.toFixed(0)} dB
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Broadband Noise Reduction (dB)"
                  data-testid="audio-noise-reduction-broadband"
                  min={0}
                  max={24}
                  step={1}
                  value={noiseReductionConfig.broadbandReductionDb}
                  onChange={(e) =>
                    handleUpdateNoiseReductionConfig({
                      broadbandReductionDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Dialogue Clarity (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(noiseReductionConfig.dialogueClarity)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Dialogue Clarity Presence (%)"
                  data-testid="audio-noise-reduction-clarity"
                  min={0}
                  max={100}
                  step={5}
                  value={noiseReductionConfig.dialogueClarity}
                  onChange={(e) =>
                    handleUpdateNoiseReductionConfig({
                      dialogueClarity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>High-Pass Rumble (Hz)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(noiseReductionConfig.highPassHz)} Hz
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="High-Pass Rumble Cutoff (Hz)"
                  data-testid="audio-noise-reduction-highpass"
                  min={0}
                  max={160}
                  step={5}
                  value={noiseReductionConfig.highPassHz}
                  onChange={(e) =>
                    handleUpdateNoiseReductionConfig({
                      highPassHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="audio-noise-reduction-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {noiseReductionSummary}
            </div>
          </div>
        )}
      </div>

      {/* Stereo Imager, Haas Widener & Auto-Pan Mastering (Collapsible, zero playhead subscriptions) */}
      <div
        data-testid="stereo-imager-panel"
        aria-label="Stereo Imager, Haas and Auto-Pan"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="stereo-imager-collapse-toggle"
            aria-expanded={stereoImagerExpanded}
            onClick={() => setStereoImagerExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {stereoImagerExpanded ? '▾' : '▸'} Stereo Imager, Haas &amp; Auto-Pan
          </button>

          <button
            type="button"
            data-testid="stereo-imager-reset"
            aria-label="Reset Stereo Imager, Haas and Auto-Pan"
            onClick={handleResetStereoImagerConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {stereoImagerExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Stereo imager, Haas and auto-pan presets"
              className="flex flex-wrap items-center gap-1"
            >
              {STEREO_IMAGER_PRESETS.map((preset) => {
                const pressed = stereoImagerPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`stereo-imager-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectStereoImagerPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Side Gain (dB)</span>
                  <span className="font-mono text-foreground">
                    {formatDb(stereoImagerConfig.sideGainDb)}
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Stereo Side Gain (dB)"
                  data-testid="stereo-imager-side-gain"
                  min={-24}
                  max={12}
                  step={0.5}
                  value={stereoImagerConfig.sideGainDb}
                  onChange={(e) =>
                    handleUpdateStereoImagerConfig({
                      sideGainDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Mono-Maker (Hz)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoImagerConfig.monoMakerHz)} Hz
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Low-End Mono-Maker Crossover (Hz)"
                  data-testid="stereo-imager-mono-maker"
                  min={0}
                  max={300}
                  step={10}
                  value={stereoImagerConfig.monoMakerHz}
                  onChange={(e) =>
                    handleUpdateStereoImagerConfig({
                      monoMakerHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Haas Spread (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoImagerConfig.haasMix)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Haas Stereo Spread (%)"
                  data-testid="stereo-imager-haas-spread"
                  min={0}
                  max={100}
                  step={5}
                  value={stereoImagerConfig.haasMix}
                  onChange={(e) => {
                    const nextMix = Number(e.target.value);
                    handleUpdateStereoImagerConfig({
                      haasMix: nextMix,
                      haasDelayMs:
                        nextMix > 0 && stereoImagerConfig.haasDelayMs === 0
                          ? 12
                          : stereoImagerConfig.haasDelayMs,
                    });
                  }}
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Auto-Pan Depth (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoImagerConfig.autoPanDepth)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Auto-Pan Modulation Depth (%)"
                  data-testid="stereo-imager-autopan-depth"
                  min={0}
                  max={100}
                  step={5}
                  value={stereoImagerConfig.autoPanDepth}
                  onChange={(e) => {
                    const nextDepth = Number(e.target.value);
                    handleUpdateStereoImagerConfig({
                      autoPanDepth: nextDepth,
                      autoPanRateHz:
                        nextDepth > 0 && stereoImagerConfig.autoPanRateHz === 0
                          ? 0.5
                          : stereoImagerConfig.autoPanRateHz,
                    });
                  }}
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="stereo-imager-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {stereoImagerSummary}
            </div>
          </div>
        )}
      </div>

      {/* Wave 111: Stereo Delay, Tape Echo & Ping-Pong Rhythmic Sync */}
      <div
        data-testid="stereo-delay-echo-panel"
        aria-label="Stereo Delay, Tape Echo and Ping-Pong"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="stereo-delay-echo-collapse-toggle"
            aria-expanded={stereoDelayExpanded}
            onClick={() => setStereoDelayExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {stereoDelayExpanded ? '▾' : '▸'} Stereo Delay, Tape Echo &amp; Ping-Pong
          </button>

          <button
            type="button"
            data-testid="stereo-delay-echo-reset"
            aria-label="Reset Stereo Delay, Tape Echo and Ping-Pong"
            onClick={handleResetStereoDelayConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {stereoDelayExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Stereo delay, tape echo and ping-pong presets"
              className="flex flex-wrap items-center gap-1"
            >
              {STEREO_DELAY_PRESETS.map((preset) => {
                const pressed = stereoDelayPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`stereo-delay-echo-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectStereoDelayPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>BPM</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoDelayConfig.bpm)} BPM
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Delay Sync Tempo (BPM)"
                  data-testid="stereo-delay-echo-bpm"
                  min={40}
                  max={240}
                  step={1}
                  value={stereoDelayConfig.bpm}
                  onChange={(e) =>
                    handleUpdateStereoDelayConfig({
                      bpm: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Feedback (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoDelayConfig.feedback * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Delay Feedback (%)"
                  data-testid="stereo-delay-echo-feedback"
                  min={0}
                  max={85}
                  step={1}
                  value={Math.round(stereoDelayConfig.feedback * 100)}
                  onChange={(e) =>
                    handleUpdateStereoDelayConfig({
                      feedback: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Wet Mix (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoDelayConfig.wetMix * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Delay Wet Mix (%)"
                  data-testid="stereo-delay-echo-wet-mix"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(stereoDelayConfig.wetMix * 100)}
                  onChange={(e) =>
                    handleUpdateStereoDelayConfig({
                      wetMix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Tape Damping (Hz)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoDelayConfig.dampingHz)} Hz
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Tape Damping Low-Pass Cutoff (Hz)"
                  data-testid="stereo-delay-echo-damping"
                  min={800}
                  max={18000}
                  step={100}
                  value={stereoDelayConfig.dampingHz}
                  onChange={(e) =>
                    handleUpdateStereoDelayConfig({
                      dampingHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="stereo-delay-echo-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {stereoDelaySummary}
            </div>
          </div>
        )}
      </div>

      {/* Wave 113: Chorus, Flanger & Phaser Modulation */}
      <div
        data-testid="stereo-modulation-panel"
        aria-label="Chorus, Flanger and Phaser Modulation"
        className="flex flex-col gap-1.5 rounded border border-border bg-background/50 px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="stereo-modulation-collapse-toggle"
            aria-expanded={stereoModulationExpanded}
            onClick={() => setStereoModulationExpanded((prev) => !prev)}
            className="h-5 px-1.5 rounded text-3xs font-semibold text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {stereoModulationExpanded ? '▾' : '▸'} Chorus, Flanger &amp; Phaser Modulation
          </button>

          <button
            type="button"
            data-testid="stereo-modulation-reset"
            aria-label="Reset Chorus, Flanger and Phaser Modulation"
            onClick={handleResetStereoModulationConfig}
            className="h-5 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Bypass
          </button>
        </div>

        {stereoModulationExpanded && (
          <div className="flex flex-col gap-1.5">
            <div
              role="group"
              aria-label="Chorus, flanger and phaser modulation presets"
              className="flex flex-wrap items-center gap-1"
            >
              {STEREO_MODULATION_PRESETS.map((preset) => {
                const pressed = stereoModulationPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`stereo-modulation-preset-${preset.id}`}
                    aria-pressed={pressed}
                    title={preset.description}
                    onClick={() => handleSelectStereoModulationPreset(preset.id)}
                    className={cn(
                      'h-5 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Rate (Hz)</span>
                  <span className="font-mono text-foreground">
                    {Number(stereoModulationConfig.rateHz.toFixed(2))} Hz
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Modulation Rate (Hz)"
                  data-testid="stereo-modulation-rate"
                  min={0.05}
                  max={10}
                  step={0.05}
                  value={stereoModulationConfig.rateHz}
                  onChange={(e) =>
                    handleUpdateStereoModulationConfig({
                      rateHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Depth (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoModulationConfig.depth * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Modulation Depth (%)"
                  data-testid="stereo-modulation-depth"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(stereoModulationConfig.depth * 100)}
                  onChange={(e) =>
                    handleUpdateStereoModulationConfig({
                      depth: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Feedback (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoModulationConfig.feedback * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Modulation Feedback (%)"
                  data-testid="stereo-modulation-feedback"
                  min={-85}
                  max={85}
                  step={1}
                  value={Math.round(stereoModulationConfig.feedback * 100)}
                  onChange={(e) =>
                    handleUpdateStereoModulationConfig({
                      feedback: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="flex justify-between">
                  <span>Wet Mix (%)</span>
                  <span className="font-mono text-foreground">
                    {Math.round(stereoModulationConfig.wetMix * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  aria-label="Modulation Wet Mix (%)"
                  data-testid="stereo-modulation-wet-mix"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(stereoModulationConfig.wetMix * 100)}
                  onChange={(e) =>
                    handleUpdateStereoModulationConfig({
                      wetMix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <div
              data-testid="stereo-modulation-status"
              aria-live="polite"
              className="text-3xs font-mono text-muted-foreground"
            >
              {stereoModulationSummary}
            </div>
          </div>
        )}
      </div>

      {/* Wave 126: Audio Spatializer, Stereo Width & Haas Panning (100% Astryx UI) */}
      <VStack
        gap={1.5}
        data-testid="audio-spatializer-panel"
        aria-label="Audio Spatializer and Haas Panning"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-spatializer-collapse-toggle"
            aria-expanded={audioSpatializerExpanded}
            onClick={() => setAudioSpatializerExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {audioSpatializerExpanded ? '▾' : '▸'} Audio Spatializer &amp; Haas Panning
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-spatializer-reset"
            aria-label="Bypass Audio Spatializer and Haas Panning"
            onClick={handleResetAudioSpatializerConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioSpatializerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Spatializer presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SPATIALIZER_PRESETS.map((preset) => {
                const active = audioSpatializerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-spatializer-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioSpatializerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Stereo Width (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpatializerConfig.stereoWidthPct}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Stereo Width (%)"
                  data-testid="audio-spatializer-width-slider"
                  min={0}
                  max={200}
                  step={1}
                  value={audioSpatializerConfig.stereoWidthPct}
                  onChange={(e) =>
                    handleUpdateAudioSpatializerConfig({
                      stereoWidthPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Haas Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Number(audioSpatializerConfig.haasDelayMs.toFixed(1))} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Haas Delay (ms)"
                  data-testid="audio-spatializer-haas-slider"
                  min={0}
                  max={30}
                  step={0.5}
                  value={audioSpatializerConfig.haasDelayMs}
                  onChange={(e) =>
                    handleUpdateAudioSpatializerConfig({
                      haasDelayMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Pan (-100..100)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpatializerConfig.panPosition === 0
                      ? 'C'
                      : audioSpatializerConfig.panPosition < 0
                        ? `L${Math.abs(audioSpatializerConfig.panPosition)}`
                        : `R${audioSpatializerConfig.panPosition}`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Pan (-100..100)"
                  data-testid="audio-spatializer-pan-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={audioSpatializerConfig.panPosition}
                  onChange={(e) =>
                    handleUpdateAudioSpatializerConfig({
                      panPosition: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpatializerConfig.dryWetPct}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="audio-spatializer-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={audioSpatializerConfig.dryWetPct}
                  onChange={(e) =>
                    handleUpdateAudioSpatializerConfig({
                      dryWetPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-spatializer-status"
              className="text-3xs font-mono"
            >
              {audioSpatializerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      {/* Wave 130: Audio Transient Shaper, Punch & Sustain Dynamics (100% Astryx UI) */}
      <VStack
        gap={1.5}
        data-testid="audio-transient-shaper-panel"
        aria-label="Transient Shaper and Punch"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-transient-shaper-collapse-toggle"
            aria-expanded={transientShaperExpanded}
            onClick={() => setTransientShaperExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {transientShaperExpanded ? '▾' : '▸'} Transient Shaper &amp; Punch
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-transient-shaper-reset"
            aria-label="Bypass Transient Shaper and Punch"
            onClick={handleResetTransientShaperConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {transientShaperExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Transient Shaper presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TRANSIENT_SHAPER_PRESETS.map((preset) => {
                const active = transientShaperPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-transient-shaper-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectTransientShaperPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Attack (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(transientShaperConfig.attackDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Attack (dB)"
                  data-testid="audio-transient-shaper-attack-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={transientShaperConfig.attackDb}
                  onChange={(e) =>
                    handleUpdateTransientShaperConfig({
                      attackDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Sustain (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(transientShaperConfig.sustainDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sustain (dB)"
                  data-testid="audio-transient-shaper-sustain-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={transientShaperConfig.sustainDb}
                  onChange={(e) =>
                    handleUpdateTransientShaperConfig({
                      sustainDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Sensitivity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(transientShaperConfig.sensitivity * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sensitivity (%)"
                  data-testid="audio-transient-shaper-sensitivity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(transientShaperConfig.sensitivity * 100)}
                  onChange={(e) =>
                    handleUpdateTransientShaperConfig({
                      sensitivity: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(transientShaperConfig.mix * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="audio-transient-shaper-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(transientShaperConfig.mix * 100)}
                  onChange={(e) =>
                    handleUpdateTransientShaperConfig({
                      mix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-transient-shaper-status"
              className="text-3xs font-mono"
            >
              {transientShaperSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      {/* Wave 134: Audio Pitch Shifter, Formant & Tape Speed Varispeed (100% Astryx UI) */}
      <VStack
        gap={1.5}
        data-testid="audio-pitch-varispeed-panel"
        aria-label="Pitch Shifter and Tape Varispeed"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-pitch-varispeed-collapse-toggle"
            aria-expanded={pitchVarispeedExpanded}
            onClick={() => setPitchVarispeedExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {pitchVarispeedExpanded ? '▾' : '▸'} Pitch Shifter &amp; Tape Varispeed
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-pitch-varispeed-reset"
            aria-label="Bypass Pitch Shifter and Tape Varispeed"
            onClick={handleResetPitchVarispeedConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {pitchVarispeedExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Pitch Shifter and Tape Varispeed presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PITCH_VARISPEED_PRESETS.map((preset) => {
                const active = pitchVarispeedPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-pitch-varispeed-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectPitchVarispeedPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Pitch (st)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {pitchVarispeedConfig.semitones > 0
                      ? `+${pitchVarispeedConfig.semitones.toFixed(1)} st`
                      : `${pitchVarispeedConfig.semitones.toFixed(1)} st`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Pitch (st)"
                  data-testid="audio-pitch-varispeed-semitones-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={pitchVarispeedConfig.semitones}
                  onChange={(e) =>
                    handleUpdatePitchVarispeedConfig({
                      semitones: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Fine (¢)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {pitchVarispeedConfig.fineCents > 0
                      ? `+${Math.round(pitchVarispeedConfig.fineCents)}¢`
                      : `${Math.round(pitchVarispeedConfig.fineCents)}¢`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Fine (¢)"
                  data-testid="audio-pitch-varispeed-fine-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={Math.round(pitchVarispeedConfig.fineCents)}
                  onChange={(e) =>
                    handleUpdatePitchVarispeedConfig({
                      fineCents: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Formant (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(pitchVarispeedConfig.formantPreserve * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Formant (%)"
                  data-testid="audio-pitch-varispeed-formant-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(pitchVarispeedConfig.formantPreserve * 100)}
                  onChange={(e) =>
                    handleUpdatePitchVarispeedConfig({
                      formantPreserve: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(pitchVarispeedConfig.mix * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="audio-pitch-varispeed-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(pitchVarispeedConfig.mix * 100)}
                  onChange={(e) =>
                    handleUpdatePitchVarispeedConfig({
                      mix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-pitch-varispeed-status"
              className="text-3xs font-mono"
            >
              {pitchVarispeedSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      {/* Wave 138: Audio Tape Saturation, Harmonic Exciter & Analog Warmth (100% Astryx UI) */}
      <VStack
        gap={1.5}
        data-testid="audio-tape-saturation-panel"
        aria-label="Tape Saturation and Harmonic Exciter"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-tape-saturation-collapse-toggle"
            aria-expanded={tapeSaturationExpanded}
            onClick={() => setTapeSaturationExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {tapeSaturationExpanded ? '▾' : '▸'} Tape Saturation &amp; Harmonic Exciter
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-tape-saturation-reset"
            aria-label="Bypass Tape Saturation and Harmonic Exciter"
            onClick={handleResetTapeSaturationConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {tapeSaturationExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Tape Saturation and Harmonic Exciter presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TAPE_SATURATION_PRESETS.map((preset) => {
                const active = tapeSaturationPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-tape-saturation-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectTapeSaturationPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Drive (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {tapeSaturationConfig.driveDb > 0
                      ? `+${tapeSaturationConfig.driveDb.toFixed(1)} dB`
                      : `${tapeSaturationConfig.driveDb.toFixed(1)} dB`}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Drive (dB)"
                  data-testid="audio-tape-saturation-drive-slider"
                  min={0}
                  max={24}
                  step={0.5}
                  value={tapeSaturationConfig.driveDb}
                  onChange={(e) =>
                    handleUpdateTapeSaturationConfig({
                      driveDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(tapeSaturationConfig.warmth)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Warmth (%)"
                  data-testid="audio-tape-saturation-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(tapeSaturationConfig.warmth)}
                  onChange={(e) =>
                    handleUpdateTapeSaturationConfig({
                      warmth: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Air Exciter (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(tapeSaturationConfig.airExciter)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Air Exciter (%)"
                  data-testid="audio-tape-saturation-air-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(tapeSaturationConfig.airExciter)}
                  onChange={(e) =>
                    handleUpdateTapeSaturationConfig({
                      airExciter: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(tapeSaturationConfig.mix)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="audio-tape-saturation-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(tapeSaturationConfig.mix)}
                  onChange={(e) =>
                    handleUpdateTapeSaturationConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-tape-saturation-status"
              className="text-3xs font-mono"
            >
              {tapeSaturationSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      {/* Pro-NLE Phase 61: Audio Multi-Band Compressor & Broadcast Voice Leveler (100% Astryx UI) */}
      <VStack
        as="section"
        gap={1.5}
        data-testid="audio-multiband-comp-panel"
        aria-label="Multi-Band Compressor and Broadcast Voice Leveler"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-multiband-comp-collapse-toggle"
            aria-expanded={audioMultibandCompExpanded}
            onClick={() => setAudioMultibandCompExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {audioMultibandCompExpanded ? '▾' : '▸'} Multi-Band Compressor &amp; Voice Leveler
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-multiband-comp-reset"
            aria-label="Bypass Multi-Band Compressor and Broadcast Voice Leveler"
            onClick={handleResetAudioMultibandCompConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioMultibandCompExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Multi-Band Compressor and Broadcast Voice Leveler presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_MULTIBAND_COMP_PRESETS.map((preset) => {
                const active = audioMultibandCompPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-multiband-comp-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioMultibandCompPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Low/Mid Xover (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioMultibandCompConfig.lowMidHz)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Low/Mid Xover (Hz)"
                  data-testid="audio-multiband-comp-lowmid-slider"
                  min={60}
                  max={800}
                  step={10}
                  value={Math.round(audioMultibandCompConfig.lowMidHz)}
                  onChange={(e) =>
                    handleUpdateAudioMultibandCompConfig({
                      lowMidHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mid Threshold (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioMultibandCompConfig.midBand.thresholdDb.toFixed(0)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mid Threshold (dB)"
                  data-testid="audio-multiband-comp-mid-threshold-slider"
                  min={-48}
                  max={0}
                  step={1}
                  value={Math.round(audioMultibandCompConfig.midBand.thresholdDb)}
                  onChange={(e) =>
                    handleUpdateAudioMultibandCompConfig({
                      midBand: {
                        ...audioMultibandCompConfig.midBand,
                        thresholdDb: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Voice Leveler (dBFS)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioMultibandCompConfig.voiceLevelerTargetDbfs.toFixed(0)} dBFS
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Voice Leveler (dBFS)"
                  data-testid="audio-multiband-comp-leveler-target-slider"
                  min={-28}
                  max={-6}
                  step={1}
                  value={Math.round(audioMultibandCompConfig.voiceLevelerTargetDbfs)}
                  onChange={(e) =>
                    handleUpdateAudioMultibandCompConfig({
                      voiceLevelerTargetDbfs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioMultibandCompConfig.mix)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mix (%)"
                  data-testid="audio-multiband-comp-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioMultibandCompConfig.mix)}
                  onChange={(e) =>
                    handleUpdateAudioMultibandCompConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-multiband-comp-status"
              className="text-3xs font-mono"
            >
              {audioMultibandCompSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      {/* Pro-NLE Phase 63: Audio De-Esser, Plosive Guard & Sibilance Control (100% Astryx UI) */}
      <VStack
        as="section"
        gap={1.5}
        data-testid="audio-deesser-plosive-panel"
        aria-label="Audio De-Esser, Plosive Guard and Sibilance Control"
        className="rounded border border-border/70 bg-muted/15 p-1.5"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-deesser-plosive-collapse-toggle"
            aria-expanded={audioDeEsserPlosiveExpanded}
            onClick={() => setAudioDeEsserPlosiveExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {audioDeEsserPlosiveExpanded ? '▾' : '▸'} De-Esser, Plosive Guard &amp; Sibilance Control
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-deesser-plosive-reset"
            aria-label="Bypass Audio De-Esser and Plosive Guard"
            onClick={handleResetAudioDeEsserPlosiveConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioDeEsserPlosiveExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio De-Esser and Plosive Guard presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DEESSER_PLOSIVE_PRESETS.map((preset) => {
                const active = audioDeEsserPlosivePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-deesser-plosive-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioDeEsserPlosivePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Sibilance Freq (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDeEsserPlosiveConfig.centerFreqHz)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sibilance Freq (Hz)"
                  data-testid="audio-deesser-plosive-freq-slider"
                  min={3000}
                  max={11000}
                  step={100}
                  value={Math.round(audioDeEsserPlosiveConfig.centerFreqHz)}
                  onChange={(e) =>
                    handleUpdateAudioDeEsserPlosiveConfig({
                      centerFreqHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Threshold (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioDeEsserPlosiveConfig.thresholdDb.toFixed(0)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="De-Esser Threshold (dB)"
                  data-testid="audio-deesser-plosive-threshold-slider"
                  min={-48}
                  max={-6}
                  step={1}
                  value={Math.round(audioDeEsserPlosiveConfig.thresholdDb)}
                  onChange={(e) =>
                    handleUpdateAudioDeEsserPlosiveConfig({
                      thresholdDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Plosive Cutoff (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDeEsserPlosiveConfig.plosiveCutoffHz)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Plosive Cutoff (Hz)"
                  data-testid="audio-deesser-plosive-cutoff-slider"
                  min={50}
                  max={220}
                  step={5}
                  value={Math.round(audioDeEsserPlosiveConfig.plosiveCutoffHz)}
                  onChange={(e) =>
                    handleUpdateAudioDeEsserPlosiveConfig({
                      plosiveCutoffHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDeEsserPlosiveConfig.mix)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="De-Esser Mix (%)"
                  data-testid="audio-deesser-plosive-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioDeEsserPlosiveConfig.mix)}
                  onChange={(e) =>
                    handleUpdateAudioDeEsserPlosiveConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-deesser-plosive-status"
              className="text-3xs font-mono"
            >
              {audioDeEsserPlosiveSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Audio Sub-Bass Harmonics, Bass Enhancer & Low-End Tightener (Phase 65, 100% Astryx UI) */}
      <VStack
        gap={1.5}
        data-testid="audio-sub-bass-enhancer-panel"
        className="rounded border border-border/50 bg-background/40 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-sub-bass-enhancer-toggle"
            aria-expanded={audioSubBassExpanded}
            onClick={() => setAudioSubBassExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold text-foreground"
          >
            {audioSubBassExpanded ? '▾' : '▸'} Sub-Bass Harmonics &amp; Low-End Tightener
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="audio-sub-bass-enhancer-reset"
            aria-label="Bypass Audio Sub-Bass Harmonics and Low-End Tightener"
            onClick={handleResetAudioSubBassConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioSubBassExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Sub-Bass Enhancer presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SUB_BASS_ENHANCER_PRESETS.map((preset) => {
                const active = audioSubBassPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-sub-bass-enhancer-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioSubBassPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Cutoff (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioSubBassConfig.cutoffHz)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sub-Bass Crossover Cutoff (Hz)"
                  data-testid="audio-sub-bass-enhancer-cutoff-slider"
                  min={40}
                  max={220}
                  step={5}
                  value={Math.round(audioSubBassConfig.cutoffHz)}
                  onChange={(e) =>
                    handleUpdateAudioSubBassConfig({
                      cutoffHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Harmonics (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioSubBassConfig.harmonics)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sub-Bass Harmonics Drive (%)"
                  data-testid="audio-sub-bass-enhancer-harmonics-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioSubBassConfig.harmonics)}
                  onChange={(e) =>
                    handleUpdateAudioSubBassConfig({
                      harmonics: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Bass Gain (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSubBassConfig.bassGainDb > 0 ? '+' : ''}
                    {audioSubBassConfig.bassGainDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Sub-Bass Punch Gain (dB)"
                  data-testid="audio-sub-bass-enhancer-gain-slider"
                  min={-6}
                  max={12}
                  step={0.5}
                  value={audioSubBassConfig.bassGainDb}
                  onChange={(e) =>
                    handleUpdateAudioSubBassConfig({
                      bassGainDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mono Low (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioSubBassConfig.monoLowPercent)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mono Below Cutoff (%)"
                  data-testid="audio-sub-bass-enhancer-monolow-slider"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(audioSubBassConfig.monoLowPercent)}
                  onChange={(e) =>
                    handleUpdateAudioSubBassConfig({
                      monoLowPercent: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-sub-bass-enhancer-status"
              className="text-3xs font-mono"
            >
              {audioSubBassSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 67: Audio Studio Room Reverb, Early Reflections & Ambience Space */}
      <VStack
        data-testid="audio-room-reverb-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-room-reverb-toggle"
            aria-expanded={audioRoomReverbExpanded}
            onClick={() => setAudioRoomReverbExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioRoomReverbExpanded ? '▾' : '▸'} Studio Room Reverb &amp; Ambience Space
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-room-reverb-reset"
            onClick={handleResetAudioRoomReverbConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioRoomReverbExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Studio Room Reverb presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ROOM_REVERB_PRESETS.map((preset) => {
                const active = audioRoomReverbPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-room-reverb-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioRoomReverbPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Decay (s)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioRoomReverbConfig.decaySeconds.toFixed(2)}s
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Room Reverb Decay (s)"
                  data-testid="audio-room-reverb-decay-slider"
                  min={0.15}
                  max={6}
                  step={0.05}
                  value={audioRoomReverbConfig.decaySeconds}
                  onChange={(e) =>
                    handleUpdateAudioRoomReverbConfig({
                      decaySeconds: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Pre-Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioRoomReverbConfig.preDelayMs)} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Room Reverb Pre-Delay (ms)"
                  data-testid="audio-room-reverb-predelay-slider"
                  min={0}
                  max={120}
                  step={1}
                  value={Math.round(audioRoomReverbConfig.preDelayMs)}
                  onChange={(e) =>
                    handleUpdateAudioRoomReverbConfig({
                      preDelayMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Damping (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioRoomReverbConfig.dampingPercent)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Room Reverb HF Damping (%)"
                  data-testid="audio-room-reverb-damping-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioRoomReverbConfig.dampingPercent)}
                  onChange={(e) =>
                    handleUpdateAudioRoomReverbConfig({
                      dampingPercent: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioRoomReverbConfig.mix)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Room Reverb Mix (%)"
                  data-testid="audio-room-reverb-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioRoomReverbConfig.mix)}
                  onChange={(e) =>
                    handleUpdateAudioRoomReverbConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-room-reverb-status"
              className="text-3xs font-mono"
            >
              {audioRoomReverbSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 69: Audio Mastering Brickwall True-Peak Limiter & LUFS Loudness Maximizer */}
      <VStack
        data-testid="audio-true-peak-limiter-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-true-peak-limiter-toggle"
            aria-expanded={audioTruePeakLimiterExpanded}
            onClick={() => setAudioTruePeakLimiterExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioTruePeakLimiterExpanded ? '▾' : '▸'} Mastering True-Peak Limiter &amp; LUFS Maximizer
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-true-peak-limiter-reset"
            onClick={handleResetAudioTruePeakLimiterConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioTruePeakLimiterExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Mastering True-Peak Limiter presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TRUE_PEAK_LIMITER_PRESETS.map((preset) => {
                const active = audioTruePeakLimiterPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-true-peak-limiter-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioTruePeakLimiterPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Drive (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    +{audioTruePeakLimiterConfig.driveDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="True-Peak Limiter Drive (dB)"
                  data-testid="audio-true-peak-limiter-drive-slider"
                  min={0}
                  max={18}
                  step={0.5}
                  value={audioTruePeakLimiterConfig.driveDb}
                  onChange={(e) =>
                    handleUpdateAudioTruePeakLimiterConfig({
                      driveDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Ceiling (dBTP)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioTruePeakLimiterConfig.ceilingDb.toFixed(1)} dBTP
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="True-Peak Limiter Ceiling (dBTP)"
                  data-testid="audio-true-peak-limiter-ceiling-slider"
                  min={-6}
                  max={-0.1}
                  step={0.1}
                  value={audioTruePeakLimiterConfig.ceilingDb}
                  onChange={(e) =>
                    handleUpdateAudioTruePeakLimiterConfig({
                      ceilingDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Release (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioTruePeakLimiterConfig.releaseMs)} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="True-Peak Limiter Release (ms)"
                  data-testid="audio-true-peak-limiter-release-slider"
                  min={10}
                  max={500}
                  step={5}
                  value={Math.round(audioTruePeakLimiterConfig.releaseMs)}
                  onChange={(e) =>
                    handleUpdateAudioTruePeakLimiterConfig({
                      releaseMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Lookahead (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioTruePeakLimiterConfig.lookaheadMs.toFixed(1)} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="True-Peak Limiter Lookahead (ms)"
                  data-testid="audio-true-peak-limiter-lookahead-slider"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={audioTruePeakLimiterConfig.lookaheadMs}
                  onChange={(e) =>
                    handleUpdateAudioTruePeakLimiterConfig({
                      lookaheadMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-true-peak-limiter-status"
              className="text-3xs font-mono"
            >
              {audioTruePeakLimiterSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 71: Audio Parametric 5-Band Mastering EQ & Linear-Phase Shelf Engine */}
      <VStack
        data-testid="audio-parametric-eq-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-parametric-eq-toggle"
            aria-expanded={audioParametricEqExpanded}
            onClick={() => setAudioParametricEqExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioParametricEqExpanded ? '▾' : '▸'} Parametric 5-Band Mastering EQ &amp; Shelf
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-parametric-eq-reset"
            onClick={handleResetAudioParametricEqConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioParametricEqExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Parametric 5-Band Mastering EQ presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PARAMETRIC_EQ_PRESETS.map((preset) => {
                const active = audioParametricEqPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-parametric-eq-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioParametricEqPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Low Cut (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioParametricEqConfig.lowCutHz)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Parametric EQ Low Cut (Hz)"
                  data-testid="audio-parametric-eq-lowcut-slider"
                  min={20}
                  max={250}
                  step={5}
                  value={Math.round(audioParametricEqConfig.lowCutHz)}
                  onChange={(e) =>
                    handleUpdateAudioParametricEqConfig({
                      lowCutHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Low Shelf (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(audioParametricEqConfig.lowShelfDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Parametric EQ Low Shelf (dB)"
                  data-testid="audio-parametric-eq-lowshelf-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={audioParametricEqConfig.lowShelfDb}
                  onChange={(e) =>
                    handleUpdateAudioParametricEqConfig({
                      lowShelfDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Presence (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(audioParametricEqConfig.presenceBellDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Parametric EQ Presence (dB)"
                  data-testid="audio-parametric-eq-presence-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={audioParametricEqConfig.presenceBellDb}
                  onChange={(e) =>
                    handleUpdateAudioParametricEqConfig({
                      presenceBellDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Air Shelf (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(audioParametricEqConfig.highShelfDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Parametric EQ Air Shelf (dB)"
                  data-testid="audio-parametric-eq-highshelf-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={audioParametricEqConfig.highShelfDb}
                  onChange={(e) =>
                    handleUpdateAudioParametricEqConfig({
                      highShelfDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-parametric-eq-status"
              className="text-3xs font-mono"
            >
              {audioParametricEqSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 73: Audio Dynamic Spectral Noise Reduction & Hum/Buzz Notch Filter Engine */}
      <VStack
        data-testid="audio-spectral-denoise-hum-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-spectral-denoise-hum-toggle"
            aria-expanded={audioSpectralDenoiseHumExpanded}
            onClick={() => setAudioSpectralDenoiseHumExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioSpectralDenoiseHumExpanded ? '▾' : '▸'} Spectral Denoise &amp; 50/60Hz Hum Notch
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-spectral-denoise-hum-reset"
            onClick={handleResetAudioSpectralDenoiseHumConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioSpectralDenoiseHumExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Spectral Denoise & Hum Notch presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SPECTRAL_DENOISE_HUM_PRESETS.map((preset) => {
                const active = audioSpectralDenoiseHumPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-spectral-denoise-hum-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioSpectralDenoiseHumPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Reduction (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpectralDenoiseHumConfig.reductionPct}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Spectral Denoise Reduction (%)"
                  data-testid="audio-spectral-denoise-hum-reduction-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={audioSpectralDenoiseHumConfig.reductionPct}
                  onChange={(e) =>
                    handleUpdateAudioSpectralDenoiseHumConfig({
                      reductionPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Hum Notch Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpectralDenoiseHumConfig.notchDepth}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Spectral Denoise Hum Notch Depth (%)"
                  data-testid="audio-spectral-denoise-hum-notch-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={audioSpectralDenoiseHumConfig.notchDepth}
                  onChange={(e) =>
                    handleUpdateAudioSpectralDenoiseHumConfig({
                      notchDepth: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Noise Floor (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpectralDenoiseHumConfig.noiseFloorDb} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Spectral Denoise Noise Floor (dB)"
                  data-testid="audio-spectral-denoise-hum-floor-slider"
                  min={-80}
                  max={-12}
                  step={1}
                  value={audioSpectralDenoiseHumConfig.noiseFloorDb}
                  onChange={(e) =>
                    handleUpdateAudioSpectralDenoiseHumConfig({
                      noiseFloorDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Wet / Dry Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioSpectralDenoiseHumConfig.mix}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Spectral Denoise Wet / Dry Mix (%)"
                  data-testid="audio-spectral-denoise-hum-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={audioSpectralDenoiseHumConfig.mix}
                  onChange={(e) =>
                    handleUpdateAudioSpectralDenoiseHumConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-spectral-denoise-hum-status"
              className="text-3xs font-mono"
            >
              {audioSpectralDenoiseHumSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 75: Audio Dialogue Ducking, Sidechain Auto-Leveler & Broadcast Mix Glue Engine */}
      <VStack
        data-testid="audio-dialogue-ducking-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-dialogue-ducking-toggle"
            aria-expanded={audioDialogueDuckingExpanded}
            onClick={() => setAudioDialogueDuckingExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioDialogueDuckingExpanded ? '▾' : '▸'} Dialogue Ducking &amp; Mix Glue
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-dialogue-ducking-reset"
            onClick={handleResetAudioDialogueDuckingConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioDialogueDuckingExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Dialogue Ducking & Mix Glue presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DIALOGUE_DUCKING_PRESETS.map((preset) => {
                const active = audioDialogueDuckingPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-dialogue-ducking-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioDialogueDuckingPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Duck Depth (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioDialogueDuckingConfig.duckDepthDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Dialogue Ducking Depth (dB)"
                  data-testid="audio-dialogue-ducking-depth-slider"
                  min={-24}
                  max={0}
                  step={0.5}
                  value={audioDialogueDuckingConfig.duckDepthDb}
                  onChange={(e) =>
                    handleUpdateAudioDialogueDuckingConfig({
                      duckDepthDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Threshold (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDialogueDuckingConfig.thresholdDb)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Dialogue Ducking Threshold (dB)"
                  data-testid="audio-dialogue-ducking-threshold-slider"
                  min={-48}
                  max={-6}
                  step={1}
                  value={Math.round(audioDialogueDuckingConfig.thresholdDb)}
                  onChange={(e) =>
                    handleUpdateAudioDialogueDuckingConfig({
                      thresholdDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Release (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDialogueDuckingConfig.releaseMs)} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Dialogue Ducking Release (ms)"
                  data-testid="audio-dialogue-ducking-release-slider"
                  min={50}
                  max={1500}
                  step={10}
                  value={Math.round(audioDialogueDuckingConfig.releaseMs)}
                  onChange={(e) =>
                    handleUpdateAudioDialogueDuckingConfig({
                      releaseMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDialogueDuckingConfig.mix * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Dialogue Ducking Mix (%)"
                  data-testid="audio-dialogue-ducking-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioDialogueDuckingConfig.mix * 100)}
                  onChange={(e) =>
                    handleUpdateAudioDialogueDuckingConfig({
                      mix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-dialogue-ducking-status"
              className="text-3xs font-mono"
            >
              {audioDialogueDuckingSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 77: Audio Voice Clarity, Broadcast Exciter & Dynamic Presence EQ Engine */}
      <VStack
        data-testid="audio-voice-clarity-exciter-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-voice-clarity-exciter-toggle"
            aria-expanded={audioVoiceClarityExciterExpanded}
            onClick={() => setAudioVoiceClarityExciterExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioVoiceClarityExciterExpanded ? '▾' : '▸'} Voice Clarity &amp; Broadcast Exciter
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-voice-clarity-exciter-reset"
            onClick={handleResetAudioVoiceClarityExciterConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioVoiceClarityExciterExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Voice Clarity & Broadcast Exciter presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_VOICE_CLARITY_EXCITER_PRESETS.map((preset) => {
                const active = audioVoiceClarityExciterPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-voice-clarity-exciter-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioVoiceClarityExciterPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Presence (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioVoiceClarityExciterConfig.presenceGainDb >= 0 ? '+' : ''}
                    {audioVoiceClarityExciterConfig.presenceGainDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Voice Clarity Presence Lift (dB)"
                  data-testid="audio-voice-clarity-exciter-presence-slider"
                  min={-3}
                  max={9}
                  step={0.5}
                  value={audioVoiceClarityExciterConfig.presenceGainDb}
                  onChange={(e) =>
                    handleUpdateAudioVoiceClarityExciterConfig({
                      presenceGainDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mud Cut (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioVoiceClarityExciterConfig.mudCutDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Voice Clarity Mud Cut (dB)"
                  data-testid="audio-voice-clarity-exciter-mud-slider"
                  min={-12}
                  max={0}
                  step={0.5}
                  value={audioVoiceClarityExciterConfig.mudCutDb}
                  onChange={(e) =>
                    handleUpdateAudioVoiceClarityExciterConfig({
                      mudCutDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Air Exciter (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioVoiceClarityExciterConfig.airExciterPct)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Voice Clarity Air Exciter (%)"
                  data-testid="audio-voice-clarity-exciter-air-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioVoiceClarityExciterConfig.airExciterPct)}
                  onChange={(e) =>
                    handleUpdateAudioVoiceClarityExciterConfig({
                      airExciterPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioVoiceClarityExciterConfig.mix * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Voice Clarity Exciter Mix (%)"
                  data-testid="audio-voice-clarity-exciter-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioVoiceClarityExciterConfig.mix * 100)}
                  onChange={(e) =>
                    handleUpdateAudioVoiceClarityExciterConfig({
                      mix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-voice-clarity-exciter-status"
              className="text-3xs font-mono"
            >
              {audioVoiceClarityExciterSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 79: Audio Stereo Mid/Side Matrix, Mono Bass Tightener & Phase Correlation Engine */}
      <VStack
        data-testid="audio-mid-side-matrix-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-mid-side-matrix-toggle"
            aria-expanded={audioMidSideMatrixExpanded}
            onClick={() => setAudioMidSideMatrixExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioMidSideMatrixExpanded ? '▾' : '▸'} Stereo Mid/Side Matrix &amp; Mono Bass
          </Button>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant={audioMidSideMatrixConfig.invertRightPhase ? 'default' : 'outline'}
              size="sm"
              data-testid="audio-mid-side-matrix-invert-phase"
              aria-pressed={audioMidSideMatrixConfig.invertRightPhase}
              onClick={() =>
                handleUpdateAudioMidSideMatrixConfig({
                  invertRightPhase: !audioMidSideMatrixConfig.invertRightPhase,
                })
              }
              className="h-6 px-2 text-3xs"
            >
              Invert R-Phase
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-mid-side-matrix-reset"
              onClick={handleResetAudioMidSideMatrixConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioMidSideMatrixExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Stereo Mid/Side Matrix presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_MID_SIDE_MATRIX_PRESETS.map((preset) => {
                const active = audioMidSideMatrixPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-mid-side-matrix-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioMidSideMatrixPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mid Gain (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioMidSideMatrixConfig.midGainDb >= 0 ? '+' : ''}
                    {audioMidSideMatrixConfig.midGainDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Stereo Mid Channel Gain (dB)"
                  data-testid="audio-mid-side-matrix-mid-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={audioMidSideMatrixConfig.midGainDb}
                  onChange={(e) =>
                    handleUpdateAudioMidSideMatrixConfig({
                      midGainDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Side Gain (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioMidSideMatrixConfig.sideGainDb >= 0 ? '+' : ''}
                    {audioMidSideMatrixConfig.sideGainDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Stereo Side Channel Gain (dB)"
                  data-testid="audio-mid-side-matrix-side-slider"
                  min={-24}
                  max={12}
                  step={0.5}
                  value={audioMidSideMatrixConfig.sideGainDb}
                  onChange={(e) =>
                    handleUpdateAudioMidSideMatrixConfig({
                      sideGainDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Width (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioMidSideMatrixConfig.widthPct)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Stereo Width (%)"
                  data-testid="audio-mid-side-matrix-width-slider"
                  min={0}
                  max={200}
                  step={5}
                  value={Math.round(audioMidSideMatrixConfig.widthPct)}
                  onChange={(e) =>
                    handleUpdateAudioMidSideMatrixConfig({
                      widthPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mono Bass (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioMidSideMatrixConfig.monoBassHz)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mono Bass Crossover Frequency (Hz)"
                  data-testid="audio-mid-side-matrix-monobass-slider"
                  min={40}
                  max={300}
                  step={5}
                  value={Math.round(audioMidSideMatrixConfig.monoBassHz)}
                  onChange={(e) =>
                    handleUpdateAudioMidSideMatrixConfig({
                      monoBassEnabled: true,
                      monoBassHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-mid-side-matrix-status"
              className="text-3xs font-mono"
            >
              {audioMidSideMatrixSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 81: Audio Dynamic Chorus, Ensemble Doubler & Haas Micro-Delay Engine */}
      <VStack
        data-testid="audio-chorus-doubler-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-chorus-doubler-toggle"
            aria-expanded={audioChorusDoublerExpanded}
            onClick={() => setAudioChorusDoublerExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioChorusDoublerExpanded ? '▾' : '▸'} Dynamic Chorus, Doubler &amp; Haas Delay
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-chorus-doubler-reset"
            onClick={handleResetAudioChorusDoublerConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioChorusDoublerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Dynamic Chorus & Doubler presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_CHORUS_DOUBLER_PRESETS.map((preset) => {
                const active = audioChorusDoublerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-chorus-doubler-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioChorusDoublerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Rate (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioChorusDoublerConfig.rateHz.toFixed(2)} Hz
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chorus LFO Rate (Hz)"
                  data-testid="audio-chorus-doubler-rate-slider"
                  min={0.05}
                  max={6}
                  step={0.05}
                  value={audioChorusDoublerConfig.rateHz}
                  onChange={(e) =>
                    handleUpdateAudioChorusDoublerConfig({
                      rateHz: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Depth (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioChorusDoublerConfig.depthMs.toFixed(1)} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chorus Modulation Depth (ms)"
                  data-testid="audio-chorus-doubler-depth-slider"
                  min={0}
                  max={12}
                  step={0.1}
                  value={audioChorusDoublerConfig.depthMs}
                  onChange={(e) =>
                    handleUpdateAudioChorusDoublerConfig({
                      depthMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Base Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioChorusDoublerConfig.baseDelayMs)} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chorus Base Delay (ms)"
                  data-testid="audio-chorus-doubler-delay-slider"
                  min={1}
                  max={40}
                  step={1}
                  value={Math.round(audioChorusDoublerConfig.baseDelayMs)}
                  onChange={(e) =>
                    handleUpdateAudioChorusDoublerConfig({
                      baseDelayMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioChorusDoublerConfig.wetMix * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Chorus Wet Mix (%)"
                  data-testid="audio-chorus-doubler-wet-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioChorusDoublerConfig.wetMix * 100)}
                  onChange={(e) =>
                    handleUpdateAudioChorusDoublerConfig({
                      wetMix: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-chorus-doubler-status"
              className="text-3xs font-mono"
            >
              {audioChorusDoublerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 83: Audio Dynamic Sidechain Gate, Expander & Breath/Click Reducer */}
      <VStack
        data-testid="audio-dynamic-expander-gate-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-dynamic-expander-gate-toggle"
            aria-expanded={audioDynamicExpanderGateExpanded}
            onClick={() => setAudioDynamicExpanderGateExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioDynamicExpanderGateExpanded ? '▾' : '▸'} Dynamic Gate, Expander &amp; De-Click
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-dynamic-expander-gate-reset"
            onClick={handleResetAudioDynamicExpanderGateConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioDynamicExpanderGateExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Dynamic Gate & Expander presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DYNAMIC_EXPANDER_GATE_PRESETS.map((preset) => {
                const active = audioDynamicExpanderGatePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    data-testid={`audio-dynamic-expander-gate-preset-${preset.id}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => handleSelectAudioDynamicExpanderGatePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-3xs">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Threshold (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDynamicExpanderGateConfig.openThresholdDb)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Gate Open Threshold (dB)"
                  data-testid="audio-dynamic-expander-gate-threshold-slider"
                  min={-72}
                  max={-6}
                  step={1}
                  value={Math.round(audioDynamicExpanderGateConfig.openThresholdDb)}
                  onChange={(e) =>
                    handleUpdateAudioDynamicExpanderGateConfig({
                      openThresholdDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Ratio (:1)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioDynamicExpanderGateConfig.ratio.toFixed(1)}:1
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Expander Ratio (:1)"
                  data-testid="audio-dynamic-expander-gate-ratio-slider"
                  min={1}
                  max={10}
                  step={0.1}
                  value={audioDynamicExpanderGateConfig.ratio}
                  onChange={(e) =>
                    handleUpdateAudioDynamicExpanderGateConfig({
                      ratio: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Range (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDynamicExpanderGateConfig.rangeDb)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Max Attenuation Range (dB)"
                  data-testid="audio-dynamic-expander-gate-range-slider"
                  min={-60}
                  max={0}
                  step={1}
                  value={Math.round(audioDynamicExpanderGateConfig.rangeDb)}
                  onChange={(e) =>
                    handleUpdateAudioDynamicExpanderGateConfig({
                      rangeDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    De-Click (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioDynamicExpanderGateConfig.deClickStrength * 100)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Mouth De-Click Strength (%)"
                  data-testid="audio-dynamic-expander-gate-declick-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioDynamicExpanderGateConfig.deClickStrength * 100)}
                  onChange={(e) =>
                    handleUpdateAudioDynamicExpanderGateConfig({
                      deClickStrength: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-dynamic-expander-gate-status"
              className="text-3xs font-mono"
            >
              {audioDynamicExpanderGateSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 85: Audio Harmonic Bass/Treble Tilt EQ, Baxandall Shelf & Stereo Air Enhancer */}
      <VStack
        data-testid="audio-baxandall-tilt-eq-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-baxandall-tilt-eq-toggle"
            aria-expanded={audioBaxandallTiltEqExpanded}
            onClick={() => setAudioBaxandallTiltEqExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioBaxandallTiltEqExpanded ? '▾' : '▸'} Baxandall Tilt EQ &amp; Stereo Air
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-baxandall-tilt-eq-reset"
            onClick={handleResetAudioBaxandallTiltEqConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioBaxandallTiltEqExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Baxandall Tilt EQ presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_BAXANDALL_TILT_EQ_PRESETS.map((preset) => {
                const active = audioBaxandallTiltEqPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-baxandall-tilt-eq-preset-${preset.id}`}
                    onClick={() => handleSelectAudioBaxandallTiltEqPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Tilt (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(audioBaxandallTiltEqConfig.tiltDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Spectral Tilt (dB)"
                  data-testid="audio-baxandall-tilt-eq-tilt-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={audioBaxandallTiltEqConfig.tiltDb}
                  onChange={(e) =>
                    handleUpdateAudioBaxandallTiltEqConfig({
                      tiltDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Bass Shelf (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {formatDb(audioBaxandallTiltEqConfig.bassShelfDb)}
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Baxandall Bass Shelf (dB)"
                  data-testid="audio-baxandall-tilt-eq-bass-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={audioBaxandallTiltEqConfig.bassShelfDb}
                  onChange={(e) =>
                    handleUpdateAudioBaxandallTiltEqConfig({
                      bassShelfDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Air Boost (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    +{audioBaxandallTiltEqConfig.airBoostDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Stereo Air Boost (dB)"
                  data-testid="audio-baxandall-tilt-eq-air-slider"
                  min={0}
                  max={9}
                  step={0.5}
                  value={audioBaxandallTiltEqConfig.airBoostDb}
                  onChange={(e) =>
                    handleUpdateAudioBaxandallTiltEqConfig({
                      airBoostDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {Math.round(audioBaxandallTiltEqConfig.mix)}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Baxandall Tilt EQ Mix (%)"
                  data-testid="audio-baxandall-tilt-eq-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioBaxandallTiltEqConfig.mix)}
                  onChange={(e) =>
                    handleUpdateAudioBaxandallTiltEqConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-baxandall-tilt-eq-status"
              className="text-3xs font-mono"
            >
              {audioBaxandallTiltEqSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 87: Audio Stereo Delay, Ping-Pong Echo & Tape Feedback Engine */}
      <VStack
        data-testid="audio-stereo-tape-delay-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-stereo-tape-delay-toggle"
            aria-expanded={audioStereoTapeDelayExpanded}
            onClick={() => setAudioStereoTapeDelayExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {audioStereoTapeDelayExpanded ? '▾' : '▸'} Stereo Delay &amp; Tape Echo
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-stereo-tape-delay-reset"
            onClick={handleResetAudioStereoTapeDelayConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioStereoTapeDelayExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Stereo Delay presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_STEREO_TAPE_DELAY_PRESETS.map((preset) => {
                const active = audioStereoTapeDelayPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-stereo-tape-delay-preset-${preset.id}`}
                    onClick={() => handleSelectAudioStereoTapeDelayPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Left Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioStereoTapeDelayConfig.leftDelayMs} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Left Delay (ms)"
                  data-testid="audio-stereo-tape-delay-left-slider"
                  min={10}
                  max={1200}
                  step={5}
                  value={audioStereoTapeDelayConfig.leftDelayMs}
                  onChange={(e) =>
                    handleUpdateAudioStereoTapeDelayConfig({
                      leftDelayMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Right Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioStereoTapeDelayConfig.rightDelayMs} ms
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Right Delay (ms)"
                  data-testid="audio-stereo-tape-delay-right-slider"
                  min={10}
                  max={1200}
                  step={5}
                  value={audioStereoTapeDelayConfig.rightDelayMs}
                  onChange={(e) =>
                    handleUpdateAudioStereoTapeDelayConfig({
                      rightDelayMs: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Feedback (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioStereoTapeDelayConfig.feedback}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Delay Feedback (%)"
                  data-testid="audio-stereo-tape-delay-feedback-slider"
                  min={0}
                  max={85}
                  step={1}
                  value={audioStereoTapeDelayConfig.feedback}
                  onChange={(e) =>
                    handleUpdateAudioStereoTapeDelayConfig({
                      feedback: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-muted-foreground">
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono">
                    {audioStereoTapeDelayConfig.mix}%
                  </Text>
                </HStack>
                <input
                  type="range"
                  aria-label="Stereo Delay Mix (%)"
                  data-testid="audio-stereo-tape-delay-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={audioStereoTapeDelayConfig.mix}
                  onChange={(e) =>
                    handleUpdateAudioStereoTapeDelayConfig({
                      mix: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary"
                />
              </label>
            </div>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-stereo-tape-delay-status"
              className="text-3xs font-mono"
            >
              {audioStereoTapeDelaySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 89: Audio Stereo Phaser, Flanger & Comb Resonator Engine (100% Astryx UI) */}
      <VStack
        data-testid="audio-phaser-flanger-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-phaser-flanger-toggle"
              aria-expanded={audioPhaserFlangerExpanded}
              onClick={() => setAudioPhaserFlangerExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioPhaserFlangerExpanded ? '▾' : '▸'} Stereo Phaser, Flanger &amp; Comb
            </Button>
            <Badge
              variant={audioPhaserFlangerConfig.enabled && audioPhaserFlangerConfig.mix > 0 ? 'success' : 'neutral'}
              label={audioPhaserFlangerConfig.enabled && audioPhaserFlangerConfig.mix > 0 ? 'Active' : 'Bypass'}
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-phaser-flanger-reset"
            onClick={handleResetAudioPhaserFlangerConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioPhaserFlangerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Stereo Phaser and Flanger presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PHASER_FLANGER_PRESETS.map((preset) => {
                const active = audioPhaserFlangerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-phaser-flanger-preset-${preset.id}`}
                    onClick={() => handleSelectAudioPhaserFlangerPreset(preset.id)}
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
                    Rate (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPhaserFlangerConfig.rateHz.toFixed(2)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Phaser Flanger Rate (Hz)"
                  data-testid="audio-phaser-flanger-rate-slider"
                  min={0.05}
                  max={8}
                  step={0.05}
                  value={[audioPhaserFlangerConfig.rateHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined) handleUpdateAudioPhaserFlangerConfig({ rateHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPhaserFlangerConfig.depth}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Phaser Flanger Depth (%)"
                  data-testid="audio-phaser-flanger-depth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioPhaserFlangerConfig.depth]}
                  onValueChange={([value]) => {
                    if (value !== undefined) handleUpdateAudioPhaserFlangerConfig({ depth: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Feedback (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPhaserFlangerConfig.feedback > 0 ? '+' : ''}
                    {audioPhaserFlangerConfig.feedback}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Phaser Flanger Feedback (%)"
                  data-testid="audio-phaser-flanger-feedback-slider"
                  min={-85}
                  max={85}
                  step={1}
                  value={[audioPhaserFlangerConfig.feedback]}
                  onValueChange={([value]) => {
                    if (value !== undefined) handleUpdateAudioPhaserFlangerConfig({ feedback: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPhaserFlangerConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Phaser Flanger Mix (%)"
                  data-testid="audio-phaser-flanger-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioPhaserFlangerConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined) handleUpdateAudioPhaserFlangerConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-phaser-flanger-status"
              className="text-3xs font-mono"
            >
              {audioPhaserFlangerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 91: Audio Bitcrusher, Sample-Rate Reducer & Lo-Fi Vinyl Crackle Engine (100% Astryx UI) */}
      <VStack
        data-testid="audio-lofi-bitcrusher-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-lofi-bitcrusher-toggle"
              aria-expanded={audioLofiBitcrusherExpanded}
              onClick={() => setAudioLofiBitcrusherExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioLofiBitcrusherExpanded ? '▾' : '▸'} Bitcrusher &amp; Lo-Fi Vinyl
            </Button>
            <Badge
              variant={
                audioLofiBitcrusherConfig.enabled && audioLofiBitcrusherConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioLofiBitcrusherConfig.enabled && audioLofiBitcrusherConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-lofi-bitcrusher-reset"
            onClick={handleResetAudioLofiBitcrusherConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioLofiBitcrusherExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Bitcrusher and Lo-Fi Vinyl presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_LOFI_BITCRUSHER_PRESETS.map((preset) => {
                const active = audioLofiBitcrusherPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-lofi-bitcrusher-preset-${preset.id}`}
                    onClick={() => handleSelectAudioLofiBitcrusherPreset(preset.id)}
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
                    Bit Depth
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioLofiBitcrusherConfig.bitDepth}-bit
                  </Text>
                </HStack>
                <Slider
                  aria-label="Lo-Fi Bit Depth (bits)"
                  data-testid="audio-lofi-bitcrusher-bitdepth-slider"
                  min={4}
                  max={16}
                  step={1}
                  value={[audioLofiBitcrusherConfig.bitDepth]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioLofiBitcrusherConfig({ bitDepth: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Downsample Factor
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioLofiBitcrusherConfig.downsampleFactor}×
                  </Text>
                </HStack>
                <Slider
                  aria-label="Lo-Fi Downsample Factor"
                  data-testid="audio-lofi-bitcrusher-downsample-slider"
                  min={1}
                  max={16}
                  step={1}
                  value={[audioLofiBitcrusherConfig.downsampleFactor]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioLofiBitcrusherConfig({ downsampleFactor: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Vinyl Crackle (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioLofiBitcrusherConfig.crackleAmount}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Lo-Fi Vinyl Crackle (%)"
                  data-testid="audio-lofi-bitcrusher-crackle-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioLofiBitcrusherConfig.crackleAmount]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioLofiBitcrusherConfig({ crackleAmount: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioLofiBitcrusherConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Lo-Fi Bitcrusher Mix (%)"
                  data-testid="audio-lofi-bitcrusher-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioLofiBitcrusherConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined) handleUpdateAudioLofiBitcrusherConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-lofi-bitcrusher-status"
              className="text-3xs font-mono"
            >
              {audioLofiBitcrusherSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 93: Audio Dynamic Tremolo, Auto-Pan & Rhythmic Stereo Gate Engine (100% Astryx UI) */}
      <VStack
        data-testid="audio-tremolo-auto-pan-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-tremolo-auto-pan-toggle"
              aria-expanded={audioTremoloAutoPanExpanded}
              onClick={() => setAudioTremoloAutoPanExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioTremoloAutoPanExpanded ? '▾' : '▸'} Tremolo &amp; Auto-Pan Gate
            </Button>
            <Badge
              variant={
                audioTremoloAutoPanConfig.enabled && audioTremoloAutoPanConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioTremoloAutoPanConfig.enabled && audioTremoloAutoPanConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-tremolo-auto-pan-reset"
            onClick={handleResetAudioTremoloAutoPanConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioTremoloAutoPanExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Tremolo and Auto-Pan presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TREMOLO_AUTO_PAN_PRESETS.map((preset) => {
                const active = audioTremoloAutoPanPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-tremolo-auto-pan-preset-${preset.id}`}
                    onClick={() => handleSelectAudioTremoloAutoPanPreset(preset.id)}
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
                    Rate (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTremoloAutoPanConfig.rateHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tremolo Auto-Pan Rate (Hz)"
                  data-testid="audio-tremolo-auto-pan-rate-slider"
                  min={0.2}
                  max={20}
                  step={0.2}
                  value={[audioTremoloAutoPanConfig.rateHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTremoloAutoPanConfig({ rateHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTremoloAutoPanConfig.depth}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tremolo Auto-Pan Depth (%)"
                  data-testid="audio-tremolo-auto-pan-depth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTremoloAutoPanConfig.depth]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTremoloAutoPanConfig({ depth: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Phase (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTremoloAutoPanConfig.stereoPhaseDeg}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tremolo Auto-Pan Stereo Phase (degrees)"
                  data-testid="audio-tremolo-auto-pan-phase-slider"
                  min={0}
                  max={180}
                  step={1}
                  value={[audioTremoloAutoPanConfig.stereoPhaseDeg]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTremoloAutoPanConfig({ stereoPhaseDeg: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTremoloAutoPanConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tremolo Auto-Pan Mix (%)"
                  data-testid="audio-tremolo-auto-pan-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTremoloAutoPanConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined) handleUpdateAudioTremoloAutoPanConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-tremolo-auto-pan-status"
              className="text-3xs font-mono"
            >
              {audioTremoloAutoPanSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 95: Audio Binaural Headphone Crossfeed & Studio Monitor Calibration Engine (100% Astryx UI) */}
      <VStack
        data-testid="audio-binaural-crossfeed-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-binaural-crossfeed-toggle"
              aria-expanded={audioBinauralCrossfeedExpanded}
              onClick={() => setAudioBinauralCrossfeedExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioBinauralCrossfeedExpanded ? '▾' : '▸'} Binaural Headphone Crossfeed
            </Button>
            <Badge
              variant={
                audioBinauralCrossfeedConfig.enabled && audioBinauralCrossfeedConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioBinauralCrossfeedConfig.enabled && audioBinauralCrossfeedConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-binaural-crossfeed-reset"
            onClick={handleResetAudioBinauralCrossfeedConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioBinauralCrossfeedExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Binaural Crossfeed presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_BINAURAL_CROSSFEED_PRESETS.map((preset) => {
                const active = audioBinauralCrossfeedPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-binaural-crossfeed-preset-${preset.id}`}
                    onClick={() => handleSelectAudioBinauralCrossfeedPreset(preset.id)}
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
                    Cutoff (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioBinauralCrossfeedConfig.cutoffHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Binaural Crossfeed Cutoff (Hz)"
                  data-testid="audio-binaural-crossfeed-cutoff-slider"
                  min={300}
                  max={1500}
                  step={10}
                  value={[audioBinauralCrossfeedConfig.cutoffHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioBinauralCrossfeedConfig({ cutoffHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Feed Level (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioBinauralCrossfeedConfig.feedDb} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Binaural Crossfeed Feed Level (dB)"
                  data-testid="audio-binaural-crossfeed-feed-slider"
                  min={1}
                  max={15}
                  step={0.5}
                  value={[audioBinauralCrossfeedConfig.feedDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioBinauralCrossfeedConfig({ feedDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Speaker Angle (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioBinauralCrossfeedConfig.speakerAngleDeg}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Binaural Crossfeed Speaker Angle (degrees)"
                  data-testid="audio-binaural-crossfeed-angle-slider"
                  min={15}
                  max={60}
                  step={1}
                  value={[audioBinauralCrossfeedConfig.speakerAngleDeg]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioBinauralCrossfeedConfig({ speakerAngleDeg: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioBinauralCrossfeedConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Binaural Crossfeed Mix (%)"
                  data-testid="audio-binaural-crossfeed-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioBinauralCrossfeedConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioBinauralCrossfeedConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-binaural-crossfeed-status"
              className="text-3xs font-mono"
            >
              {audioBinauralCrossfeedSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 97: Audio Stereo Auto-Wah, Envelope Filter & Dynamic Resonance Sweeper Engine (100% Astryx UI) */}
      <VStack
        data-testid="audio-envelope-filter-wah-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-envelope-filter-wah-toggle"
              aria-expanded={audioEnvelopeFilterWahExpanded}
              onClick={() => setAudioEnvelopeFilterWahExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioEnvelopeFilterWahExpanded ? '▾' : '▸'} Auto-Wah & Envelope Filter
            </Button>
            <Badge
              variant={
                audioEnvelopeFilterWahConfig.enabled && audioEnvelopeFilterWahConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioEnvelopeFilterWahConfig.enabled && audioEnvelopeFilterWahConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-envelope-filter-wah-reset"
            onClick={handleResetAudioEnvelopeFilterWahConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioEnvelopeFilterWahExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Envelope Filter Wah presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ENVELOPE_FILTER_WAH_PRESETS.map((preset) => {
                const active = audioEnvelopeFilterWahPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-envelope-filter-wah-preset-${preset.id}`}
                    onClick={() => handleSelectAudioEnvelopeFilterWahPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Envelope Filter Wah modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ENVELOPE_FILTER_WAH_MODES.map((mode) => {
                const active = audioEnvelopeFilterWahConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-envelope-filter-wah-mode-${mode}`}
                    onClick={() => handleSelectAudioEnvelopeFilterWahMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioEnvelopeFilterWahModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sensitivity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioEnvelopeFilterWahConfig.sensitivity}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Envelope Filter Sensitivity (%)"
                  data-testid="audio-envelope-filter-wah-sensitivity-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioEnvelopeFilterWahConfig.sensitivity]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioEnvelopeFilterWahConfig({ sensitivity: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Base Cutoff (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioEnvelopeFilterWahConfig.baseFreqHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Envelope Filter Base Cutoff (Hz)"
                  data-testid="audio-envelope-filter-wah-basefreq-slider"
                  min={100}
                  max={2500}
                  step={10}
                  value={[audioEnvelopeFilterWahConfig.baseFreqHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioEnvelopeFilterWahConfig({ baseFreqHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Resonance (Q)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    Q {audioEnvelopeFilterWahConfig.resonanceQ}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Envelope Filter Resonance (Q)"
                  data-testid="audio-envelope-filter-wah-resonance-slider"
                  min={0.7}
                  max={12}
                  step={0.1}
                  value={[audioEnvelopeFilterWahConfig.resonanceQ]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioEnvelopeFilterWahConfig({ resonanceQ: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Attack (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioEnvelopeFilterWahConfig.attackMs} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Envelope Filter Attack (ms)"
                  data-testid="audio-envelope-filter-wah-attack-slider"
                  min={1}
                  max={100}
                  step={1}
                  value={[audioEnvelopeFilterWahConfig.attackMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioEnvelopeFilterWahConfig({ attackMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Release (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioEnvelopeFilterWahConfig.releaseMs} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Envelope Filter Release (ms)"
                  data-testid="audio-envelope-filter-wah-release-slider"
                  min={20}
                  max={500}
                  step={5}
                  value={[audioEnvelopeFilterWahConfig.releaseMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioEnvelopeFilterWahConfig({ releaseMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioEnvelopeFilterWahConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Envelope Filter Mix (%)"
                  data-testid="audio-envelope-filter-wah-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioEnvelopeFilterWahConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioEnvelopeFilterWahConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-envelope-filter-wah-status"
              className="text-3xs font-mono"
            >
              {audioEnvelopeFilterWahSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 99: Audio Parallel New York Compression, Saturation Blend & Bus Glue Engine (100% Astryx UI) */}
      <VStack
        data-testid="audio-parallel-bus-glue-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-parallel-bus-glue-toggle"
              aria-expanded={audioParallelBusGlueExpanded}
              onClick={() => setAudioParallelBusGlueExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioParallelBusGlueExpanded ? '▾' : '▸'} Parallel NY Compression & Bus Glue
            </Button>
            <Badge
              variant={
                audioParallelBusGlueConfig.enabled && audioParallelBusGlueConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioParallelBusGlueConfig.enabled && audioParallelBusGlueConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-parallel-bus-glue-reset"
            onClick={handleResetAudioParallelBusGlueConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioParallelBusGlueExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Parallel Bus Glue presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PARALLEL_BUS_GLUE_PRESETS.map((preset) => {
                const active = audioParallelBusGluePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-parallel-bus-glue-preset-${preset.id}`}
                    onClick={() => handleSelectAudioParallelBusGluePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Parallel Bus Glue modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PARALLEL_BUS_GLUE_MODES.map((mode) => {
                const active = audioParallelBusGlueConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-parallel-bus-glue-mode-${mode}`}
                    onClick={() => handleSelectAudioParallelBusGlueMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioParallelBusGlueModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Threshold (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioParallelBusGlueConfig.thresholdDb} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Threshold (dB)"
                  data-testid="audio-parallel-bus-glue-threshold-slider"
                  min={-40}
                  max={0}
                  step={0.5}
                  value={[audioParallelBusGlueConfig.thresholdDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ thresholdDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Ratio (:1)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioParallelBusGlueConfig.ratio}:1
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Ratio"
                  data-testid="audio-parallel-bus-glue-ratio-slider"
                  min={1.5}
                  max={20}
                  step={0.5}
                  value={[audioParallelBusGlueConfig.ratio]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ ratio: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Attack (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioParallelBusGlueConfig.attackMs} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Attack (ms)"
                  data-testid="audio-parallel-bus-glue-attack-slider"
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={[audioParallelBusGlueConfig.attackMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ attackMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Release (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioParallelBusGlueConfig.releaseMs} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Release (ms)"
                  data-testid="audio-parallel-bus-glue-release-slider"
                  min={20}
                  max={500}
                  step={5}
                  value={[audioParallelBusGlueConfig.releaseMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ releaseMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Saturation Drive (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioParallelBusGlueConfig.saturationDrive}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Saturation Drive (%)"
                  data-testid="audio-parallel-bus-glue-saturation-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioParallelBusGlueConfig.saturationDrive]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ saturationDrive: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Makeup Gain (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{audioParallelBusGlueConfig.makeupGainDb} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Makeup Gain (dB)"
                  data-testid="audio-parallel-bus-glue-makeup-slider"
                  min={0}
                  max={18}
                  step={0.5}
                  value={[audioParallelBusGlueConfig.makeupGainDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ makeupGainDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Parallel Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioParallelBusGlueConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Parallel Bus Glue Mix (%)"
                  data-testid="audio-parallel-bus-glue-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioParallelBusGlueConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioParallelBusGlueConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-parallel-bus-glue-status"
              className="text-3xs font-mono"
            >
              {audioParallelBusGlueSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 101: Audio Harmonic Sub-Octave Synthesizer, Octave-Up Shimmer & Pitch-Tracked Bass Generator (100% Astryx UI) */}
      <VStack
        data-testid="audio-sub-octave-shimmer-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-sub-octave-shimmer-toggle"
              aria-expanded={audioSubOctaveShimmerExpanded}
              onClick={() => setAudioSubOctaveShimmerExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioSubOctaveShimmerExpanded ? '▾' : '▸'} Sub-Octave Synth & Octave Shimmer
            </Button>
            <Badge
              variant={
                audioSubOctaveShimmerConfig.enabled && audioSubOctaveShimmerConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioSubOctaveShimmerConfig.enabled && audioSubOctaveShimmerConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-sub-octave-shimmer-reset"
            onClick={handleResetAudioSubOctaveShimmerConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioSubOctaveShimmerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Sub-Octave Shimmer presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SUB_OCTAVE_SHIMMER_PRESETS.map((preset) => {
                const active = audioSubOctaveShimmerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-sub-octave-shimmer-preset-${preset.id}`}
                    onClick={() => handleSelectAudioSubOctaveShimmerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Sub-Octave Shimmer modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SUB_OCTAVE_SHIMMER_MODES.map((mode) => {
                const active = audioSubOctaveShimmerConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-sub-octave-shimmer-mode-${mode}`}
                    onClick={() => handleSelectAudioSubOctaveShimmerMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioSubOctaveShimmerModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sub-Octave Level (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSubOctaveShimmerConfig.subLevel}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Sub-Octave Level (%)"
                  data-testid="audio-sub-octave-shimmer-sub-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioSubOctaveShimmerConfig.subLevel]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSubOctaveShimmerConfig({ subLevel: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Octave-Up Shimmer (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSubOctaveShimmerConfig.shimmerLevel}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Octave-Up Shimmer Level (%)"
                  data-testid="audio-sub-octave-shimmer-shimmer-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioSubOctaveShimmerConfig.shimmerLevel]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSubOctaveShimmerConfig({ shimmerLevel: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bass Crossover (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSubOctaveShimmerConfig.crossoverHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Sub-Octave Crossover (Hz)"
                  data-testid="audio-sub-octave-shimmer-crossover-slider"
                  min={40}
                  max={240}
                  step={5}
                  value={[audioSubOctaveShimmerConfig.crossoverHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSubOctaveShimmerConfig({ crossoverHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Harmonics Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSubOctaveShimmerConfig.harmonicsWarmth}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Harmonics Warmth (%)"
                  data-testid="audio-sub-octave-shimmer-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioSubOctaveShimmerConfig.harmonicsWarmth]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSubOctaveShimmerConfig({ harmonicsWarmth: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Spread (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSubOctaveShimmerConfig.stereoSpread}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Stereo Shimmer Spread (%)"
                  data-testid="audio-sub-octave-shimmer-spread-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioSubOctaveShimmerConfig.stereoSpread]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSubOctaveShimmerConfig({ stereoSpread: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSubOctaveShimmerConfig.mix}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Sub-Octave Shimmer Mix (%)"
                  data-testid="audio-sub-octave-shimmer-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioSubOctaveShimmerConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSubOctaveShimmerConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-sub-octave-shimmer-status"
              className="text-3xs font-mono"
            >
              {audioSubOctaveShimmerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 103: Audio Multiband Stereo Exciter, Tube Presence Harmonics & High-Frequency Air Sculptor (100% Astryx UI) */}
      <VStack
        data-testid="audio-multiband-tube-exciter-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-multiband-tube-exciter-toggle"
              aria-expanded={audioMultibandTubeExciterExpanded}
              onClick={() => setAudioMultibandTubeExciterExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioMultibandTubeExciterExpanded ? '▾' : '▸'} Multiband Stereo Exciter & Air
              Sculptor
            </Button>
            <Badge
              variant={
                audioMultibandTubeExciterConfig.enabled && audioMultibandTubeExciterConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioMultibandTubeExciterConfig.enabled && audioMultibandTubeExciterConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-multiband-tube-exciter-reset"
            onClick={handleResetAudioMultibandTubeExciterConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioMultibandTubeExciterExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Multiband Tube Exciter presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS.map((preset) => {
                const active = audioMultibandTubeExciterPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-multiband-tube-exciter-preset-${preset.id}`}
                    onClick={() => handleSelectAudioMultibandTubeExciterPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Multiband Tube Exciter modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_MULTIBAND_TUBE_EXCITER_MODES.map((mode) => {
                const active = audioMultibandTubeExciterConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-multiband-tube-exciter-mode-${mode}`}
                    onClick={() => handleSelectAudioMultibandTubeExciterMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioMultibandTubeExciterModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Crossover (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioMultibandTubeExciterConfig.crossoverHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Exciter Crossover (Hz)"
                  data-testid="audio-multiband-tube-exciter-crossover-slider"
                  min={800}
                  max={8000}
                  step={50}
                  value={[audioMultibandTubeExciterConfig.crossoverHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioMultibandTubeExciterConfig({ crossoverHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Even Harmonics (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioMultibandTubeExciterConfig.evenHarmonics)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Even Harmonics (%)"
                  data-testid="audio-multiband-tube-exciter-even-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioMultibandTubeExciterConfig.evenHarmonics]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioMultibandTubeExciterConfig({ evenHarmonics: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Odd Harmonics (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioMultibandTubeExciterConfig.oddHarmonics)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Odd Harmonics (%)"
                  data-testid="audio-multiband-tube-exciter-odd-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioMultibandTubeExciterConfig.oddHarmonics]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioMultibandTubeExciterConfig({ oddHarmonics: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Air Boost (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{audioMultibandTubeExciterConfig.airBoostDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Air Boost (dB)"
                  data-testid="audio-multiband-tube-exciter-air-slider"
                  min={0}
                  max={12}
                  step={0.5}
                  value={[audioMultibandTubeExciterConfig.airBoostDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioMultibandTubeExciterConfig({ airBoostDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Sheen (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioMultibandTubeExciterConfig.stereoSheen)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Stereo Sheen (%)"
                  data-testid="audio-multiband-tube-exciter-sheen-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioMultibandTubeExciterConfig.stereoSheen]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioMultibandTubeExciterConfig({ stereoSheen: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioMultibandTubeExciterConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Multiband Tube Exciter Mix (%)"
                  data-testid="audio-multiband-tube-exciter-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioMultibandTubeExciterConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioMultibandTubeExciterConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-multiband-tube-exciter-status"
              className="text-3xs font-mono"
            >
              {audioMultibandTubeExciterSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 105: Audio Broadcast Dialogue De-Boxer, Dynamic Nasal Notch & Vocal Clarity Restorer (100% Astryx UI) */}
      <VStack
        data-testid="audio-dialogue-deboxer-clarity-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-dialogue-deboxer-clarity-toggle"
              aria-expanded={audioDialogueDeboxerClarityExpanded}
              onClick={() => setAudioDialogueDeboxerClarityExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioDialogueDeboxerClarityExpanded ? '▾' : '▸'} Dialogue De-Boxer & Vocal Clarity
            </Button>
            <Badge
              variant={
                audioDialogueDeboxerClarityConfig.enabled &&
                audioDialogueDeboxerClarityConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioDialogueDeboxerClarityConfig.enabled &&
                audioDialogueDeboxerClarityConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-dialogue-deboxer-clarity-reset"
            onClick={handleResetAudioDialogueDeboxerClarityConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioDialogueDeboxerClarityExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Dialogue De-Boxer presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS.map((preset) => {
                const active = audioDialogueDeboxerClarityPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-dialogue-deboxer-clarity-preset-${preset.id}`}
                    onClick={() => handleSelectAudioDialogueDeboxerClarityPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Dialogue De-Boxer modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DIALOGUE_DEBOXER_CLARITY_MODES.map((mode) => {
                const active =
                  audioDialogueDeboxerClarityConfig.enabled &&
                  audioDialogueDeboxerClarityConfig.mix > 0 &&
                  audioDialogueDeboxerClarityConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-dialogue-deboxer-clarity-mode-${mode}`}
                    onClick={() => handleSelectAudioDialogueDeboxerClarityMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioDialogueDeboxerClarityModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    High-Pass Rumble (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueDeboxerClarityConfig.highPassHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue De-Boxer High-Pass (Hz)"
                  data-testid="audio-dialogue-deboxer-clarity-hpf-slider"
                  min={40}
                  max={160}
                  step={5}
                  value={[audioDialogueDeboxerClarityConfig.highPassHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ highPassHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Box Resonance Freq (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueDeboxerClarityConfig.boxFreqHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Box Resonance Freq (Hz)"
                  data-testid="audio-dialogue-deboxer-clarity-box-freq-slider"
                  min={150}
                  max={500}
                  step={10}
                  value={[audioDialogueDeboxerClarityConfig.boxFreqHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ boxFreqHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Box Cut (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDialogueDeboxerClarityConfig.boxCutDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Box Cut (dB)"
                  data-testid="audio-dialogue-deboxer-clarity-box-cut-slider"
                  min={-15}
                  max={0}
                  step={0.5}
                  value={[audioDialogueDeboxerClarityConfig.boxCutDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ boxCutDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Nasal Notch Freq (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueDeboxerClarityConfig.nasalFreqHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Nasal Notch Freq (Hz)"
                  data-testid="audio-dialogue-deboxer-clarity-nasal-freq-slider"
                  min={700}
                  max={2200}
                  step={25}
                  value={[audioDialogueDeboxerClarityConfig.nasalFreqHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ nasalFreqHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Nasal Cut (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDialogueDeboxerClarityConfig.nasalCutDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Nasal Cut (dB)"
                  data-testid="audio-dialogue-deboxer-clarity-nasal-cut-slider"
                  min={-12}
                  max={0}
                  step={0.5}
                  value={[audioDialogueDeboxerClarityConfig.nasalCutDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ nasalCutDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Clarity Boost (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{audioDialogueDeboxerClarityConfig.clarityBoostDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Clarity Boost (dB)"
                  data-testid="audio-dialogue-deboxer-clarity-boost-slider"
                  min={0}
                  max={9}
                  step={0.5}
                  value={[audioDialogueDeboxerClarityConfig.clarityBoostDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ clarityBoostDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueDeboxerClarityConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue De-Boxer Mix (%)"
                  data-testid="audio-dialogue-deboxer-clarity-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDialogueDeboxerClarityConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueDeboxerClarityConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-dialogue-deboxer-clarity-status"
              className="text-3xs font-mono"
            >
              {audioDialogueDeboxerClaritySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 107: Audio Cinematic Doppler Shift, Distance Air-Absorption & Stereo Pan-Trajectory (100% Astryx UI) */}
      <VStack
        data-testid="audio-doppler-distance-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-doppler-distance-toggle"
              aria-expanded={audioDopplerDistanceExpanded}
              onClick={() => setAudioDopplerDistanceExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioDopplerDistanceExpanded ? '▾' : '▸'} Doppler Shift & Distance Air-Absorption
            </Button>
            <Badge
              variant={
                audioDopplerDistanceConfig.enabled && audioDopplerDistanceConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioDopplerDistanceConfig.enabled && audioDopplerDistanceConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-doppler-distance-reset"
            onClick={handleResetAudioDopplerDistanceConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioDopplerDistanceExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Doppler & Distance presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DOPPLER_DISTANCE_PRESETS.map((preset) => {
                const active = audioDopplerDistancePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-doppler-distance-preset-${preset.id}`}
                    onClick={() => handleSelectAudioDopplerDistancePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Doppler & Distance modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DOPPLER_DISTANCE_MODES.map((mode) => {
                const active =
                  audioDopplerDistanceConfig.enabled &&
                  audioDopplerDistanceConfig.mix > 0 &&
                  audioDopplerDistanceConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-doppler-distance-mode-${mode}`}
                    onClick={() => handleSelectAudioDopplerDistanceMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioDopplerDistanceModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Source Speed (m/s)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDopplerDistanceConfig.speedMps.toFixed(1)} m/s
                  </Text>
                </HStack>
                <Slider
                  aria-label="Doppler Source Speed (m/s)"
                  data-testid="audio-doppler-distance-speed-slider"
                  min={0}
                  max={120}
                  step={1}
                  value={[audioDopplerDistanceConfig.speedMps]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDopplerDistanceConfig({ speedMps: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Closest Distance (m)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDopplerDistanceConfig.closestDistanceM.toFixed(1)} m
                  </Text>
                </HStack>
                <Slider
                  aria-label="Doppler Closest Distance (m)"
                  data-testid="audio-doppler-distance-closest-slider"
                  min={1}
                  max={50}
                  step={0.5}
                  value={[audioDopplerDistanceConfig.closestDistanceM]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDopplerDistanceConfig({ closestDistanceM: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Air Absorption (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDopplerDistanceConfig.airAbsorption)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Doppler Air Absorption (%)"
                  data-testid="audio-doppler-distance-air-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDopplerDistanceConfig.airAbsorption]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDopplerDistanceConfig({ airAbsorption: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Pan Span (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDopplerDistanceConfig.panSpan)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Doppler Stereo Pan Span (%)"
                  data-testid="audio-doppler-distance-pan-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDopplerDistanceConfig.panSpan]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDopplerDistanceConfig({ panSpan: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Pass-By Sweep Position (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDopplerDistanceConfig.sweepPosition)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Doppler Pass-By Sweep Position (%)"
                  data-testid="audio-doppler-distance-sweep-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDopplerDistanceConfig.sweepPosition]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDopplerDistanceConfig({ sweepPosition: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDopplerDistanceConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Doppler Shift Mix (%)"
                  data-testid="audio-doppler-distance-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDopplerDistanceConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDopplerDistanceConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-doppler-distance-status"
              className="text-3xs font-mono"
            >
              {audioDopplerDistanceSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 109: Audio Vinyl/Tape Pitch Wow, Flutter & Warm Lo-Fi Character (100% Astryx UI) */}
      <VStack
        data-testid="audio-tape-wow-flutter-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-tape-wow-flutter-toggle"
              aria-expanded={audioTapeWowFlutterExpanded}
              onClick={() => setAudioTapeWowFlutterExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioTapeWowFlutterExpanded ? '▾' : '▸'} Tape Wow, Flutter & Lo-Fi Character
            </Button>
            <Badge
              variant={
                audioTapeWowFlutterConfig.enabled && audioTapeWowFlutterConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioTapeWowFlutterConfig.enabled && audioTapeWowFlutterConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-tape-wow-flutter-reset"
            onClick={handleResetAudioTapeWowFlutterConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioTapeWowFlutterExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Tape Wow & Flutter presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TAPE_WOW_FLUTTER_PRESETS.map((preset) => {
                const active = audioTapeWowFlutterPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-tape-wow-flutter-preset-${preset.id}`}
                    onClick={() => handleSelectAudioTapeWowFlutterPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Tape Wow & Flutter modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TAPE_WOW_FLUTTER_MODES.map((mode) => {
                const active =
                  audioTapeWowFlutterConfig.enabled &&
                  audioTapeWowFlutterConfig.mix > 0 &&
                  audioTapeWowFlutterConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-tape-wow-flutter-mode-${mode}`}
                    onClick={() => handleSelectAudioTapeWowFlutterMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioTapeWowFlutterModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Wow Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTapeWowFlutterConfig.wowDepthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Wow Depth (%)"
                  data-testid="audio-tape-wow-flutter-wow-depth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTapeWowFlutterConfig.wowDepthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ wowDepthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Wow Rate (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTapeWowFlutterConfig.wowRateHz.toFixed(2)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Wow Rate (Hz)"
                  data-testid="audio-tape-wow-flutter-wow-rate-slider"
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  value={[audioTapeWowFlutterConfig.wowRateHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ wowRateHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Flutter Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTapeWowFlutterConfig.flutterDepthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Flutter Depth (%)"
                  data-testid="audio-tape-wow-flutter-flutter-depth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTapeWowFlutterConfig.flutterDepthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ flutterDepthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Flutter Rate (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTapeWowFlutterConfig.flutterRateHz.toFixed(1)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Flutter Rate (Hz)"
                  data-testid="audio-tape-wow-flutter-flutter-rate-slider"
                  min={2.0}
                  max={15.0}
                  step={0.1}
                  value={[audioTapeWowFlutterConfig.flutterRateHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ flutterRateHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tape Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTapeWowFlutterConfig.tapeWarmthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Warmth (%)"
                  data-testid="audio-tape-wow-flutter-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTapeWowFlutterConfig.tapeWarmthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ tapeWarmthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tape Hiss (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTapeWowFlutterConfig.hissLevelPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Hiss Level (%)"
                  data-testid="audio-tape-wow-flutter-hiss-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTapeWowFlutterConfig.hissLevelPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ hissLevelPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTapeWowFlutterConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Tape Wow & Flutter Mix (%)"
                  data-testid="audio-tape-wow-flutter-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTapeWowFlutterConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTapeWowFlutterConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-tape-wow-flutter-status"
              className="text-3xs font-mono"
            >
              {audioTapeWowFlutterSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 111 — Audio Stereo Spectral De-Reverb, Room Tail Suppressor & Dialogue Dryness */}
      <VStack
        data-testid="audio-spectral-dereverb-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-spectral-dereverb-toggle"
              aria-expanded={audioSpectralDereverbExpanded}
              onClick={() => setAudioSpectralDereverbExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioSpectralDereverbExpanded ? '▾' : '▸'} Spectral De-Reverb & Dialogue Dryness
            </Button>
            <Badge
              variant={
                audioSpectralDereverbConfig.enabled &&
                audioSpectralDereverbConfig.dryWetMix > 0 &&
                audioSpectralDereverbConfig.reductionDepth > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioSpectralDereverbConfig.enabled &&
                audioSpectralDereverbConfig.dryWetMix > 0 &&
                audioSpectralDereverbConfig.reductionDepth > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-spectral-dereverb-reset"
            onClick={handleResetAudioSpectralDereverbConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioSpectralDereverbExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Audio Spectral De-Reverb presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SPECTRAL_DEREVERB_PRESETS.map((preset) => {
                const active = audioSpectralDereverbPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-spectral-dereverb-preset-${preset.id}`}
                    onClick={() => handleSelectAudioSpectralDereverbPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Audio Spectral De-Reverb modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_SPECTRAL_DEREVERB_MODES.map((mode) => {
                const active =
                  audioSpectralDereverbConfig.enabled &&
                  audioSpectralDereverbConfig.dryWetMix > 0 &&
                  audioSpectralDereverbConfig.reductionDepth > 0 &&
                  audioSpectralDereverbConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-spectral-dereverb-mode-${mode}`}
                    onClick={() => handleSelectAudioSpectralDereverbMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioSpectralDereverbModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Reduction Depth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioSpectralDereverbConfig.reductionDepth * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="De-Reverb Reduction Depth (%)"
                  data-testid="audio-spectral-dereverb-reduction-depth-slider"
                  min={0}
                  max={1}
                  step={0.01}
                  value={[audioSpectralDereverbConfig.reductionDepth]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ reductionDepth: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tail Decay Window (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioSpectralDereverbConfig.tailDecayMs)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Room Tail Decay Window (ms)"
                  data-testid="audio-spectral-dereverb-tail-decay-slider"
                  min={40}
                  max={1200}
                  step={10}
                  value={[audioSpectralDereverbConfig.tailDecayMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ tailDecayMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    High-Freq Damping (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioSpectralDereverbConfig.highFreqDamping * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="High-Frequency Tail Damping (%)"
                  data-testid="audio-spectral-dereverb-hf-damping-slider"
                  min={0}
                  max={1}
                  step={0.01}
                  value={[audioSpectralDereverbConfig.highFreqDamping]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ highFreqDamping: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Low-Cut Rumble Filter (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioSpectralDereverbConfig.lowCutHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Low-Cut Rumble Filter (Hz)"
                  data-testid="audio-spectral-dereverb-low-cut-slider"
                  min={20}
                  max={250}
                  step={5}
                  value={[audioSpectralDereverbConfig.lowCutHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ lowCutHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Presence Recovery (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioSpectralDereverbConfig.presenceRecovery * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue Presence Recovery (%)"
                  data-testid="audio-spectral-dereverb-presence-slider"
                  min={0}
                  max={1}
                  step={0.01}
                  value={[audioSpectralDereverbConfig.presenceRecovery]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ presenceRecovery: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioSpectralDereverbConfig.dryWetMix * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Spectral De-Reverb Dry/Wet Mix (%)"
                  data-testid="audio-spectral-dereverb-mix-slider"
                  min={0}
                  max={1}
                  step={0.01}
                  value={[audioSpectralDereverbConfig.dryWetMix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ dryWetMix: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Output Trim (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioSpectralDereverbConfig.outputTrimDb >= 0 ? '+' : ''}
                    {audioSpectralDereverbConfig.outputTrimDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Spectral De-Reverb Output Trim (dB)"
                  data-testid="audio-spectral-dereverb-trim-slider"
                  min={-12}
                  max={6}
                  step={0.5}
                  value={[audioSpectralDereverbConfig.outputTrimDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioSpectralDereverbConfig({ outputTrimDb: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-spectral-dereverb-status"
              className="text-3xs font-mono"
            >
              {audioSpectralDereverbSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 113 — Audio Stereo Harmonic Sub-Bass Tightener, Phase-Aligned Low-End Sculptor & Club Mono-Sub */}
      <VStack
        data-testid="audio-phase-aligned-sub-sculptor-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-phase-aligned-sub-sculptor-toggle"
              aria-expanded={audioPhaseAlignedSubSculptorExpanded}
              onClick={() => setAudioPhaseAlignedSubSculptorExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioPhaseAlignedSubSculptorExpanded ? '▾' : '▸'} Phase-Aligned Sub-Bass &amp; Club
              Mono-Sub
            </Button>
            <Badge
              variant={
                audioPhaseAlignedSubSculptorConfig.enabled &&
                audioPhaseAlignedSubSculptorConfig.mix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioPhaseAlignedSubSculptorConfig.enabled &&
                audioPhaseAlignedSubSculptorConfig.mix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-phase-aligned-sub-sculptor-reset"
            onClick={handleResetAudioPhaseAlignedSubSculptorConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioPhaseAlignedSubSculptorExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Phase-Aligned Sub-Bass Sculptor presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS.map((preset) => {
                const active = audioPhaseAlignedSubSculptorPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-phase-aligned-sub-sculptor-preset-${preset.id}`}
                    onClick={() => handleSelectAudioPhaseAlignedSubSculptorPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Phase-Aligned Sub-Bass Sculptor modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES.map((mode) => {
                const active =
                  audioPhaseAlignedSubSculptorConfig.enabled &&
                  audioPhaseAlignedSubSculptorConfig.mix > 0 &&
                  audioPhaseAlignedSubSculptorConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-phase-aligned-sub-sculptor-mode-${mode}`}
                    onClick={() => handleSelectAudioPhaseAlignedSubSculptorMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioPhaseAlignedSubSculptorModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Crossover (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioPhaseAlignedSubSculptorConfig.crossoverHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Sub-Bass Crossover Frequency (Hz)"
                  data-testid="audio-phase-aligned-sub-sculptor-crossover-slider"
                  min={40}
                  max={250}
                  step={5}
                  value={[audioPhaseAlignedSubSculptorConfig.crossoverHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ crossoverHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sub Rumble HPF (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioPhaseAlignedSubSculptorConfig.subRumbleHpfHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Subsonic Rumble High-Pass Frequency (Hz)"
                  data-testid="audio-phase-aligned-sub-sculptor-hpf-slider"
                  min={15}
                  max={60}
                  step={1}
                  value={[audioPhaseAlignedSubSculptorConfig.subRumbleHpfHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ subRumbleHpfHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mono-Sub Width (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioPhaseAlignedSubSculptorConfig.monoSubWidthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Mono-Sub Width (%)"
                  data-testid="audio-phase-aligned-sub-sculptor-width-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioPhaseAlignedSubSculptorConfig.monoSubWidthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ monoSubWidthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sub Gain (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPhaseAlignedSubSculptorConfig.subGainDb >= 0 ? '+' : ''}
                    {audioPhaseAlignedSubSculptorConfig.subGainDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Sub-Bass Gain (dB)"
                  data-testid="audio-phase-aligned-sub-sculptor-gain-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioPhaseAlignedSubSculptorConfig.subGainDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ subGainDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Harmonic Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioPhaseAlignedSubSculptorConfig.harmonicWarmthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Harmonic Low-End Warmth (%)"
                  data-testid="audio-phase-aligned-sub-sculptor-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioPhaseAlignedSubSculptorConfig.harmonicWarmthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ harmonicWarmthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Phase Alignment (°)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPhaseAlignedSubSculptorConfig.phaseShiftDeg > 0 ? '+' : ''}
                    {Math.round(audioPhaseAlignedSubSculptorConfig.phaseShiftDeg)}°
                  </Text>
                </HStack>
                <Slider
                  aria-label="Low-End Phase Alignment Rotation (deg)"
                  data-testid="audio-phase-aligned-sub-sculptor-phase-slider"
                  min={-180}
                  max={180}
                  step={5}
                  value={[audioPhaseAlignedSubSculptorConfig.phaseShiftDeg]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ phaseShiftDeg: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioPhaseAlignedSubSculptorConfig.mix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Phase-Aligned Sub Sculptor Dry/Wet Mix (%)"
                  data-testid="audio-phase-aligned-sub-sculptor-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioPhaseAlignedSubSculptorConfig.mix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPhaseAlignedSubSculptorConfig({ mix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-phase-aligned-sub-sculptor-status"
              className="text-3xs font-mono"
            >
              {audioPhaseAlignedSubSculptorSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 115 — Audio Broadcast Dialogue Intelligibility Enhancer, Spectral Formant Presence & Consonant Clarity */}
      <VStack
        data-testid="audio-dialogue-intelligibility-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-dialogue-intelligibility-toggle"
              aria-expanded={audioDialogueIntelligibilityExpanded}
              onClick={() => setAudioDialogueIntelligibilityExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioDialogueIntelligibilityExpanded ? '▾' : '▸'} Broadcast Dialogue Intelligibility
              &amp; Formant Clarity
            </Button>
            <Badge
              variant={
                audioDialogueIntelligibilityConfig.enabled &&
                audioDialogueIntelligibilityConfig.dryWetMix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioDialogueIntelligibilityConfig.enabled &&
                audioDialogueIntelligibilityConfig.dryWetMix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-dialogue-intelligibility-reset"
            onClick={handleResetAudioDialogueIntelligibilityConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioDialogueIntelligibilityExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Broadcast Dialogue Intelligibility presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS.map((preset) => {
                const active = audioDialogueIntelligibilityPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-dialogue-intelligibility-preset-${preset.id}`}
                    onClick={() => handleSelectAudioDialogueIntelligibilityPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Broadcast Dialogue Intelligibility modes"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DIALOGUE_INTELLIGIBILITY_MODES.map((mode) => {
                const active =
                  audioDialogueIntelligibilityConfig.enabled &&
                  audioDialogueIntelligibilityConfig.dryWetMix > 0 &&
                  audioDialogueIntelligibilityConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-dialogue-intelligibility-mode-${mode}`}
                    onClick={() => handleSelectAudioDialogueIntelligibilityMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioDialogueIntelligibilityModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Rumble / Proximity HPF (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueIntelligibilityConfig.lowCutHz)} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue Rumble Low-Cut HPF (Hz)"
                  data-testid="audio-dialogue-intelligibility-lowcut-slider"
                  min={40}
                  max={200}
                  step={5}
                  value={[audioDialogueIntelligibilityConfig.lowCutHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({ lowCutHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Chest / Mud Notch Cut (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDialogueIntelligibilityConfig.mudCutDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue Chest Mud Notch Cut (dB)"
                  data-testid="audio-dialogue-intelligibility-mud-slider"
                  min={-12}
                  max={0}
                  step={0.5}
                  value={[audioDialogueIntelligibilityConfig.mudCutDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({ mudCutDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Vocal Formant Presence (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{audioDialogueIntelligibilityConfig.formantBoostDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Formant Presence Boost (dB)"
                  data-testid="audio-dialogue-intelligibility-formant-slider"
                  min={0}
                  max={10}
                  step={0.5}
                  value={[audioDialogueIntelligibilityConfig.formantBoostDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({ formantBoostDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Consonant Articulation Clarity (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueIntelligibilityConfig.consonantClarityPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Consonant Articulation Clarity (%)"
                  data-testid="audio-dialogue-intelligibility-consonant-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDialogueIntelligibilityConfig.consonantClarityPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({
                        consonantClarityPct: value,
                      });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Fricative Sibilance Guard (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueIntelligibilityConfig.sibilanceGuardPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Fricative Sibilance Guard (%)"
                  data-testid="audio-dialogue-intelligibility-sibilance-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDialogueIntelligibilityConfig.sibilanceGuardPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({ sibilanceGuardPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Output Trim (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDialogueIntelligibilityConfig.outputTrimDb >= 0 ? '+' : ''}
                    {audioDialogueIntelligibilityConfig.outputTrimDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue Intelligibility Output Trim (dB)"
                  data-testid="audio-dialogue-intelligibility-trim-slider"
                  min={-12}
                  max={6}
                  step={0.5}
                  value={[audioDialogueIntelligibilityConfig.outputTrimDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({ outputTrimDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDialogueIntelligibilityConfig.dryWetMix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dialogue Intelligibility Dry/Wet Mix (%)"
                  data-testid="audio-dialogue-intelligibility-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDialogueIntelligibilityConfig.dryWetMix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDialogueIntelligibilityConfig({ dryWetMix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-dialogue-intelligibility-status"
              className="text-3xs font-mono"
            >
              {audioDialogueIntelligibilitySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 117 — Audio Stereo Vintage Plate & Spring Reverb Damping, Pre-Delay & Tail Ducking */}
      <VStack
        data-testid="audio-plate-spring-reverb-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-plate-spring-reverb-toggle"
              aria-expanded={audioPlateSpringReverbExpanded}
              onClick={() => setAudioPlateSpringReverbExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioPlateSpringReverbExpanded ? '▾' : '▸'} Vintage Plate &amp; Spring Reverb
              Damping &amp; Tail Ducking
            </Button>
            <Badge
              variant={
                audioPlateSpringReverbConfig.enabled &&
                audioPlateSpringReverbConfig.wetDryMixPct > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioPlateSpringReverbConfig.enabled &&
                audioPlateSpringReverbConfig.wetDryMixPct > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-plate-spring-reverb-reset"
            onClick={handleResetAudioPlateSpringReverbConfig}
            className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
          >
            Bypass
          </Button>
        </HStack>

        {audioPlateSpringReverbExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Vintage Plate and Spring Reverb presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PLATE_SPRING_REVERB_PRESETS.map((preset) => {
                const active = audioPlateSpringReverbPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-plate-spring-reverb-preset-${preset.id}`}
                    onClick={() => handleSelectAudioPlateSpringReverbPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Vintage Plate and Spring Reverb topologies"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES.map((topology) => {
                const active =
                  audioPlateSpringReverbConfig.enabled &&
                  audioPlateSpringReverbConfig.topology === topology;
                return (
                  <Button
                    key={topology}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-plate-spring-reverb-topology-${topology}`}
                    onClick={() => handleSelectAudioPlateSpringReverbTopology(topology)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioPlateSpringReverbTopologyLabel(topology)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Pre-Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPlateSpringReverbConfig.preDelayMs.toFixed(0)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Pre-Delay (ms)"
                  data-testid="audio-plate-spring-reverb-predelay-slider"
                  min={0}
                  max={250}
                  step={1}
                  value={[audioPlateSpringReverbConfig.preDelayMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ preDelayMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Decay Time (s)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPlateSpringReverbConfig.decaySeconds.toFixed(1)} s
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Decay Time (s)"
                  data-testid="audio-plate-spring-reverb-decay-slider"
                  min={0.2}
                  max={6}
                  step={0.1}
                  value={[audioPlateSpringReverbConfig.decaySeconds]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ decaySeconds: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    HF Damping (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {(audioPlateSpringReverbConfig.hfDampingHz / 1000).toFixed(1)} kHz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb HF Damping (Hz)"
                  data-testid="audio-plate-spring-reverb-damping-slider"
                  min={1500}
                  max={16000}
                  step={100}
                  value={[audioPlateSpringReverbConfig.hfDampingHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ hfDampingHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Low-Cut Mud Filter (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPlateSpringReverbConfig.lowCutHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Low-Cut Mud Filter (Hz)"
                  data-testid="audio-plate-spring-reverb-lowcut-slider"
                  min={40}
                  max={600}
                  step={10}
                  value={[audioPlateSpringReverbConfig.lowCutHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ lowCutHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Diffusion Width (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPlateSpringReverbConfig.stereoWidthPct}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Stereo Diffusion Width (%)"
                  data-testid="audio-plate-spring-reverb-width-slider"
                  min={0}
                  max={200}
                  step={5}
                  value={[audioPlateSpringReverbConfig.stereoWidthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ stereoWidthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dialogue Tail Ducking (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    -{audioPlateSpringReverbConfig.tailDuckingDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Dialogue Tail Ducking (dB)"
                  data-testid="audio-plate-spring-reverb-ducking-slider"
                  min={0}
                  max={24}
                  step={0.5}
                  value={[audioPlateSpringReverbConfig.tailDuckingDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ tailDuckingDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Ducking Release (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPlateSpringReverbConfig.duckingReleaseMs} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Ducking Release (ms)"
                  data-testid="audio-plate-spring-reverb-release-slider"
                  min={40}
                  max={800}
                  step={10}
                  value={[audioPlateSpringReverbConfig.duckingReleaseMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ duckingReleaseMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Wet/Dry Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioPlateSpringReverbConfig.wetDryMixPct}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Plate and Spring Reverb Wet/Dry Mix (%)"
                  data-testid="audio-plate-spring-reverb-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioPlateSpringReverbConfig.wetDryMixPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioPlateSpringReverbConfig({ wetDryMixPct: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-plate-spring-reverb-status"
              className="text-3xs font-mono"
            >
              {audioPlateSpringReverbSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 119 — Audio Multiband Stereo Dynamic De-Harsher, Resonance Suppressor & Smoothness Sculptor */}
      <VStack
        data-testid="audio-dynamic-resonance-suppressor-panel"
        gap={1.5}
        className="rounded border border-border/60 bg-background/60 p-2"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-dynamic-resonance-toggle"
              aria-expanded={audioDynamicResonanceExpanded}
              onClick={() => setAudioDynamicResonanceExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioDynamicResonanceExpanded ? '▾' : '▸'} Dynamic De-Harsher &amp; Resonance
              Suppressor
            </Button>
            <Badge
              variant={
                audioDynamicResonanceConfig.enabled &&
                (audioDynamicResonanceConfig.mixPct > 0 ||
                  audioDynamicResonanceConfig.deltaAudition)
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioDynamicResonanceConfig.enabled &&
                (audioDynamicResonanceConfig.mixPct > 0 ||
                  audioDynamicResonanceConfig.deltaAudition)
                  ? audioDynamicResonanceConfig.deltaAudition
                    ? 'Delta'
                    : 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant={audioDynamicResonanceConfig.deltaAudition ? 'secondary' : 'ghost'}
              size="sm"
              aria-pressed={audioDynamicResonanceConfig.deltaAudition}
              data-testid="audio-dynamic-resonance-delta-toggle"
              onClick={handleToggleAudioDynamicResonanceDeltaAudition}
              className="h-6 px-2 text-3xs"
            >
              Delta
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-dynamic-resonance-reset"
              onClick={handleResetAudioDynamicResonanceConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioDynamicResonanceExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Dynamic Resonance Suppressor studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_DYNAMIC_RESONANCE_PRESETS.map((preset) => {
                const active = audioDynamicResonancePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-dynamic-resonance-preset-${preset.id}`}
                    onClick={() => handleSelectAudioDynamicResonancePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
              <HStack
                role="group"
                aria-label="Dynamic Resonance Suppressor processing mode"
                align="center"
                gap={1}
              >
                {AUDIO_DYNAMIC_RESONANCE_PROCESSING_MODES.map((mode) => {
                  const active =
                    audioDynamicResonanceConfig.enabled &&
                    audioDynamicResonanceConfig.processingMode === mode;
                  return (
                    <Button
                      key={mode}
                      type="button"
                      variant={active ? 'secondary' : 'ghost'}
                      size="sm"
                      aria-pressed={active}
                      data-testid={`audio-dynamic-resonance-mode-${mode}`}
                      onClick={() => handleSelectAudioDynamicResonanceProcessingMode(mode)}
                      className="h-6 px-2 text-3xs"
                    >
                      {getAudioDynamicResonanceModeLabel(mode)}
                    </Button>
                  );
                })}
              </HStack>

              <HStack
                role="group"
                aria-label="Dynamic Resonance Suppressor stereo link mode"
                align="center"
                gap={1}
              >
                {AUDIO_DYNAMIC_RESONANCE_STEREO_LINK_MODES.map((linkMode) => {
                  const active =
                    audioDynamicResonanceConfig.enabled &&
                    audioDynamicResonanceConfig.stereoLinkMode === linkMode;
                  return (
                    <Button
                      key={linkMode}
                      type="button"
                      variant={active ? 'secondary' : 'ghost'}
                      size="sm"
                      aria-pressed={active}
                      data-testid={`audio-dynamic-resonance-link-${linkMode}`}
                      onClick={() => handleSelectAudioDynamicResonanceStereoLinkMode(linkMode)}
                      className="h-6 px-2 text-3xs"
                    >
                      {getAudioDynamicResonanceStereoLinkLabel(linkMode)}
                    </Button>
                  );
                })}
              </HStack>
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Boxiness / Nasal 0.7–2.2 kHz (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    -{audioDynamicResonanceConfig.boxinessSuppressionDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Boxiness Suppression (dB)"
                  data-testid="audio-dynamic-resonance-boxiness-slider"
                  min={0}
                  max={18}
                  step={0.5}
                  value={[audioDynamicResonanceConfig.boxinessSuppressionDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ boxinessSuppressionDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Harshness / Presence 2.5–6.5 kHz (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    -{audioDynamicResonanceConfig.harshnessSuppressionDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Harshness Suppression (dB)"
                  data-testid="audio-dynamic-resonance-harshness-slider"
                  min={0}
                  max={18}
                  step={0.5}
                  value={[audioDynamicResonanceConfig.harshnessSuppressionDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ harshnessSuppressionDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sibilance / Air 6.5–12 kHz (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    -{audioDynamicResonanceConfig.sibilanceAirSuppressionDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Sibilance and Air Suppression (dB)"
                  data-testid="audio-dynamic-resonance-sibilance-slider"
                  min={0}
                  max={18}
                  step={0.5}
                  value={[audioDynamicResonanceConfig.sibilanceAirSuppressionDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({
                        sibilanceAirSuppressionDb: value,
                      });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Depth / Sensitivity (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDynamicResonanceConfig.depthDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Depth and Sensitivity (dB)"
                  data-testid="audio-dynamic-resonance-depth-slider"
                  min={0}
                  max={24}
                  step={0.5}
                  value={[audioDynamicResonanceConfig.depthDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ depthDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sharpness / Q Factor
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    Q {audioDynamicResonanceConfig.sharpnessQ.toFixed(1)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Sharpness Q Factor"
                  data-testid="audio-dynamic-resonance-sharpness-slider"
                  min={1}
                  max={12}
                  step={0.1}
                  value={[audioDynamicResonanceConfig.sharpnessQ]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ sharpnessQ: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Link (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDynamicResonanceConfig.stereoLinkPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Stereo Link (%)"
                  data-testid="audio-dynamic-resonance-stereolink-slider"
                  min={0}
                  max={100}
                  step={5}
                  value={[audioDynamicResonanceConfig.stereoLinkPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ stereoLinkPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Attack Ballistics (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioDynamicResonanceConfig.attackMs.toFixed(1)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Attack Ballistics (ms)"
                  data-testid="audio-dynamic-resonance-attack-slider"
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={[audioDynamicResonanceConfig.attackMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ attackMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Release Ballistics (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDynamicResonanceConfig.releaseMs)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Release Ballistics (ms)"
                  data-testid="audio-dynamic-resonance-release-slider"
                  min={15}
                  max={400}
                  step={5}
                  value={[audioDynamicResonanceConfig.releaseMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ releaseMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioDynamicResonanceConfig.mixPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Dynamic Resonance Dry/Wet Mix (%)"
                  data-testid="audio-dynamic-resonance-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioDynamicResonanceConfig.mixPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioDynamicResonanceConfig({ mixPct: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-dynamic-resonance-suppressor-status"
              className="text-3xs font-mono"
            >
              {audioDynamicResonanceSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 121: Audio Stereo Harmonic Exciter, Analog Console Transformer & Bus Tape Glue */}
      <VStack
        gap={1.5}
        data-testid="audio-analog-console-glue-panel"
        aria-label="Analog Console Transformer & Bus Tape Glue"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={audioAnalogConsoleGlueExpanded}
              data-testid="audio-analog-console-glue-toggle"
              onClick={() => setAudioAnalogConsoleGlueExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioAnalogConsoleGlueExpanded ? '▾' : '▸'} Analog Console Transformer &amp; Bus Tape
              Glue
            </Button>
            <Badge
              variant={
                audioAnalogConsoleGlueConfig.enabled && audioAnalogConsoleGlueConfig.mixPct > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioAnalogConsoleGlueConfig.enabled && audioAnalogConsoleGlueConfig.mixPct > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-analog-console-glue-reset"
              onClick={handleResetAudioAnalogConsoleGlueConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioAnalogConsoleGlueExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Analog Console Glue studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ANALOG_CONSOLE_GLUE_PRESETS.map((preset) => {
                const active = audioAnalogConsoleGluePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-analog-console-glue-preset-${preset.id}`}
                    onClick={() => handleSelectAudioAnalogConsoleGluePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Analog Console Glue operating mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ANALOG_CONSOLE_GLUE_MODES.map((mode) => {
                const active =
                  audioAnalogConsoleGlueConfig.enabled &&
                  audioAnalogConsoleGlueConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-analog-console-glue-mode-${mode}`}
                    onClick={() => handleSelectAudioAnalogConsoleGlueMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioAnalogConsoleGlueModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Transformer Drive (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioAnalogConsoleGlueConfig.transformerDriveDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Transformer Drive (dB)"
                  data-testid="audio-analog-console-glue-drive-slider"
                  min={0}
                  max={18}
                  step={0.5}
                  value={[audioAnalogConsoleGlueConfig.transformerDriveDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ transformerDriveDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Even Harmonics 2nd Order (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAnalogConsoleGlueConfig.evenHarmonicsPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Even Harmonics (%)"
                  data-testid="audio-analog-console-glue-even-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAnalogConsoleGlueConfig.evenHarmonicsPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ evenHarmonicsPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Odd Harmonics 3rd Order (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAnalogConsoleGlueConfig.oddHarmonicsPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Odd Harmonics (%)"
                  data-testid="audio-analog-console-glue-odd-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAnalogConsoleGlueConfig.oddHarmonicsPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ oddHarmonicsPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Bus Tape Glue Compression (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAnalogConsoleGlueConfig.tapeGlueCompPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Bus Tape Glue Compression (%)"
                  data-testid="audio-analog-console-glue-comp-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAnalogConsoleGlueConfig.tapeGlueCompPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ tapeGlueCompPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    High Air Sheen (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{audioAnalogConsoleGlueConfig.highAirSheenDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console High Air Sheen (dB)"
                  data-testid="audio-analog-console-glue-air-slider"
                  min={0}
                  max={9}
                  step={0.5}
                  value={[audioAnalogConsoleGlueConfig.highAirSheenDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ highAirSheenDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Console Crosstalk (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAnalogConsoleGlueConfig.stereoCrosstalkPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Stereo Crosstalk (%)"
                  data-testid="audio-analog-console-glue-crosstalk-slider"
                  min={0}
                  max={30}
                  step={1}
                  value={[audioAnalogConsoleGlueConfig.stereoCrosstalkPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ stereoCrosstalkPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Output Trim (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioAnalogConsoleGlueConfig.outputTrimDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Output Trim (dB)"
                  data-testid="audio-analog-console-glue-trim-slider"
                  min={-12}
                  max={6}
                  step={0.5}
                  value={[audioAnalogConsoleGlueConfig.outputTrimDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ outputTrimDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Parallel Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAnalogConsoleGlueConfig.mixPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Analog Console Parallel Dry/Wet Mix (%)"
                  data-testid="audio-analog-console-glue-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAnalogConsoleGlueConfig.mixPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAnalogConsoleGlueConfig({ mixPct: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-analog-console-glue-status"
              className="text-3xs font-mono"
            >
              {audioAnalogConsoleGlueSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 123: Audio Multiband Transient Envelope Shaper, Sub-Harmonic Punch & Room Decay Controller */}
      <VStack
        gap={1.5}
        data-testid="audio-transient-envelope-shaper-panel"
        aria-label="Multiband Transient Envelope Shaper & Room Decay Controller"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={audioTransientEnvelopeShaperExpanded}
              data-testid="audio-transient-envelope-shaper-toggle"
              onClick={() => setAudioTransientEnvelopeShaperExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioTransientEnvelopeShaperExpanded ? '▾' : '▸'} Multiband Transient Shaper &amp;
              Room Decay
            </Button>
            <Badge
              variant={
                audioTransientEnvelopeShaperConfig.enabled &&
                audioTransientEnvelopeShaperConfig.dryWetMix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioTransientEnvelopeShaperConfig.enabled &&
                audioTransientEnvelopeShaperConfig.dryWetMix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-transient-envelope-shaper-reset"
              onClick={handleResetAudioTransientEnvelopeShaperConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioTransientEnvelopeShaperExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Transient Envelope Shaper studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS.map((preset) => {
                const active = audioTransientEnvelopeShaperPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-transient-envelope-shaper-preset-${preset.id}`}
                    onClick={() => handleSelectAudioTransientEnvelopeShaperPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Transient Envelope Shaper operating mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES.map((mode) => {
                const active =
                  audioTransientEnvelopeShaperConfig.enabled &&
                  audioTransientEnvelopeShaperConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-transient-envelope-shaper-mode-${mode}`}
                    onClick={() => handleSelectAudioTransientEnvelopeShaperMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioTransientEnvelopeShaperModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Low Crossover (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTransientEnvelopeShaperConfig.lowCrossoverHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Low Crossover (Hz)"
                  data-testid="audio-transient-envelope-shaper-low-xover-slider"
                  min={60}
                  max={350}
                  step={5}
                  value={[audioTransientEnvelopeShaperConfig.lowCrossoverHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ lowCrossoverHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    High Crossover (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioTransientEnvelopeShaperConfig.highCrossoverHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper High Crossover (Hz)"
                  data-testid="audio-transient-envelope-shaper-high-xover-slider"
                  min={1800}
                  max={8000}
                  step={100}
                  value={[audioTransientEnvelopeShaperConfig.highCrossoverHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ highCrossoverHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Low Band Attack (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioTransientEnvelopeShaperConfig.lowAttackDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Low Band Attack (dB)"
                  data-testid="audio-transient-envelope-shaper-low-attack-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioTransientEnvelopeShaperConfig.lowAttackDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ lowAttackDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Mid Band Attack (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioTransientEnvelopeShaperConfig.midAttackDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Mid Band Attack (dB)"
                  data-testid="audio-transient-envelope-shaper-mid-attack-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioTransientEnvelopeShaperConfig.midAttackDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ midAttackDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    High Band Attack (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioTransientEnvelopeShaperConfig.highAttackDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper High Band Attack (dB)"
                  data-testid="audio-transient-envelope-shaper-high-attack-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioTransientEnvelopeShaperConfig.highAttackDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ highAttackDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Room Decay Control (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioTransientEnvelopeShaperConfig.roomDecayDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Room Decay Control (dB)"
                  data-testid="audio-transient-envelope-shaper-room-decay-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioTransientEnvelopeShaperConfig.roomDecayDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ roomDecayDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Sub-Harmonic Punch (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTransientEnvelopeShaperConfig.subPunch)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Sub-Harmonic Punch (%)"
                  data-testid="audio-transient-envelope-shaper-sub-punch-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTransientEnvelopeShaperConfig.subPunch]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ subPunch: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Output Trim (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioTransientEnvelopeShaperConfig.outputTrimDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Output Trim (dB)"
                  data-testid="audio-transient-envelope-shaper-trim-slider"
                  min={-12}
                  max={6}
                  step={0.5}
                  value={[audioTransientEnvelopeShaperConfig.outputTrimDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ outputTrimDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Parallel Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioTransientEnvelopeShaperConfig.dryWetMix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Transient Shaper Parallel Dry/Wet Mix (%)"
                  data-testid="audio-transient-envelope-shaper-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioTransientEnvelopeShaperConfig.dryWetMix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioTransientEnvelopeShaperConfig({ dryWetMix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-transient-envelope-shaper-status"
              className="text-3xs font-mono"
            >
              {audioTransientEnvelopeShaperSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 125: Audio Acoustic Worldizer, Speaker Impulse & Environmental Distance Simulator */}
      <VStack
        gap={1.5}
        data-testid="audio-acoustic-worldizer-panel"
        aria-label="Audio Acoustic Worldizer & Speaker Distance Simulator"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={audioAcousticWorldizerExpanded}
              data-testid="audio-acoustic-worldizer-toggle"
              onClick={() => setAudioAcousticWorldizerExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioAcousticWorldizerExpanded ? '▾' : '▸'} Acoustic Worldizer &amp; Speaker Distance
            </Button>
            <Badge
              variant={
                audioAcousticWorldizerConfig.enabled &&
                audioAcousticWorldizerConfig.dryWetMix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioAcousticWorldizerConfig.enabled &&
                audioAcousticWorldizerConfig.dryWetMix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-acoustic-worldizer-reset"
              onClick={handleResetAudioAcousticWorldizerConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioAcousticWorldizerExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Acoustic Worldizer studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ACOUSTIC_WORLDIZER_PRESETS.map((preset) => {
                const active = audioAcousticWorldizerPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-acoustic-worldizer-preset-${preset.id}`}
                    onClick={() => handleSelectAudioAcousticWorldizerPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Acoustic Worldizer speaker environment mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_ACOUSTIC_WORLDIZER_MODES.map((mode) => {
                const active =
                  audioAcousticWorldizerConfig.enabled &&
                  audioAcousticWorldizerConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-acoustic-worldizer-mode-${mode}`}
                    onClick={() => handleSelectAudioAcousticWorldizerMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioAcousticWorldizerModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Speaker Low Cutoff (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioAcousticWorldizerConfig.speakerCutoffLowHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Speaker Low Cutoff (Hz)"
                  data-testid="audio-acoustic-worldizer-low-cutoff-slider"
                  min={40}
                  max={1200}
                  step={5}
                  value={[audioAcousticWorldizerConfig.speakerCutoffLowHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ speakerCutoffLowHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Speaker High Cutoff (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioAcousticWorldizerConfig.speakerCutoffHighHz} Hz
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Speaker High Cutoff (Hz)"
                  data-testid="audio-acoustic-worldizer-high-cutoff-slider"
                  min={800}
                  max={18000}
                  step={50}
                  value={[audioAcousticWorldizerConfig.speakerCutoffHighHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ speakerCutoffHighHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Enclosure Resonance (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    +{audioAcousticWorldizerConfig.enclosureResonanceDb.toFixed(1)} dB
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Enclosure Resonance (dB)"
                  data-testid="audio-acoustic-worldizer-resonance-slider"
                  min={0}
                  max={15}
                  step={0.5}
                  value={[audioAcousticWorldizerConfig.enclosureResonanceDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ enclosureResonanceDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Listener Distance (m)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioAcousticWorldizerConfig.distanceMeters.toFixed(1)} m
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Listener Distance (m)"
                  data-testid="audio-acoustic-worldizer-distance-slider"
                  min={0.2}
                  max={80}
                  step={0.2}
                  value={[audioAcousticWorldizerConfig.distanceMeters]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ distanceMeters: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Wall Occlusion (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAcousticWorldizerConfig.wallOcclusionPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Wall Occlusion (%)"
                  data-testid="audio-acoustic-worldizer-wall-occlusion-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAcousticWorldizerConfig.wallOcclusionPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ wallOcclusionPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Early Reflections (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAcousticWorldizerConfig.earlyReflectionMix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Early Reflections (%)"
                  data-testid="audio-acoustic-worldizer-reflection-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAcousticWorldizerConfig.earlyReflectionMix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ earlyReflectionMix: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Slapback Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAcousticWorldizerConfig.slapbackMs)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Slapback Delay (ms)"
                  data-testid="audio-acoustic-worldizer-slapback-slider"
                  min={5}
                  max={140}
                  step={1}
                  value={[audioAcousticWorldizerConfig.slapbackMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ slapbackMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Cone Breakup Drive (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAcousticWorldizerConfig.coneDrivePct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Cone Breakup Drive (%)"
                  data-testid="audio-acoustic-worldizer-cone-drive-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAcousticWorldizerConfig.coneDrivePct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ coneDrivePct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Parallel Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioAcousticWorldizerConfig.dryWetMix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Acoustic Worldizer Parallel Dry/Wet Mix (%)"
                  data-testid="audio-acoustic-worldizer-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioAcousticWorldizerConfig.dryWetMix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioAcousticWorldizerConfig({ dryWetMix: value });
                  }}
                />
              </VStack>
            </VStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-acoustic-worldizer-status"
              className="text-3xs font-mono"
            >
              {audioAcousticWorldizerSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 127: Audio Psychoacoustic Vocal Formant Shifter, Timbre Morpher & Harmony Doubler */}
      <VStack
        gap={1.5}
        data-testid="audio-formant-timbre-morpher-panel"
        aria-label="Audio Vocal Formant Shifter, Timbre Morpher & Harmony Doubler"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={audioFormantTimbreExpanded}
              data-testid="audio-formant-timbre-morpher-toggle"
              onClick={() => setAudioFormantTimbreExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioFormantTimbreExpanded ? '▾' : '▸'} Vocal Formant, Timbre &amp; Harmony Doubler
            </Button>
            <Badge
              variant={
                audioFormantTimbreConfig.enabled && audioFormantTimbreConfig.dryWetMix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioFormantTimbreConfig.enabled && audioFormantTimbreConfig.dryWetMix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-formant-timbre-morpher-reset"
              onClick={handleResetAudioFormantTimbreConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioFormantTimbreExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Vocal Formant & Harmony studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS.map((preset) => {
                const active = audioFormantTimbrePresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-formant-timbre-morpher-preset-${preset.id}`}
                    onClick={() => handleSelectAudioFormantTimbrePreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Harmony doubler voicing"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_HARMONY_VOICINGS.map((voicing) => {
                const active =
                  audioFormantTimbreConfig.enabled &&
                  audioFormantTimbreConfig.harmonyVoicing === voicing;
                return (
                  <Button
                    key={voicing}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-formant-timbre-morpher-voicing-${voicing}`}
                    onClick={() => handleSelectAudioFormantHarmonyVoicing(voicing)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioHarmonyVoicingLabel(voicing)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Formant Shift (st)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioFormantTimbreConfig.formantShiftSemitones >= 0 ? '+' : ''}
                    {audioFormantTimbreConfig.formantShiftSemitones.toFixed(1)} st
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Formant Shift (st)"
                  data-testid="audio-formant-timbre-morpher-formant-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioFormantTimbreConfig.formantShiftSemitones]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ formantShiftSemitones: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Gender / Character Morph (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioFormantTimbreConfig.genderMorphPct >= 0 ? '+' : ''}
                    {Math.round(audioFormantTimbreConfig.genderMorphPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Gender / Character Morph (%)"
                  data-testid="audio-formant-timbre-morpher-gender-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={[audioFormantTimbreConfig.genderMorphPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ genderMorphPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Chest / Warmth (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioFormantTimbreConfig.chestWarmthDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Chest / Warmth (dB)"
                  data-testid="audio-formant-timbre-morpher-chest-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioFormantTimbreConfig.chestWarmthDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ chestWarmthDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Nasal / Presence (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioFormantTimbreConfig.nasalPresenceDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Nasal / Presence (dB)"
                  data-testid="audio-formant-timbre-morpher-nasal-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioFormantTimbreConfig.nasalPresenceDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ nasalPresenceDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Air / Brilliance (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioFormantTimbreConfig.airBrillianceDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Air / Brilliance (dB)"
                  data-testid="audio-formant-timbre-morpher-air-slider"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={[audioFormantTimbreConfig.airBrillianceDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ airBrillianceDb: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Breathiness Blend (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioFormantTimbreConfig.breathinessPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Breathiness Blend (%)"
                  data-testid="audio-formant-timbre-morpher-breathiness-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioFormantTimbreConfig.breathinessPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ breathinessPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Harmonic Saturation (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioFormantTimbreConfig.harmonicSaturationPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Harmonic Saturation (%)"
                  data-testid="audio-formant-timbre-morpher-saturation-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioFormantTimbreConfig.harmonicSaturationPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ harmonicSaturationPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Harmony Voices
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioFormantTimbreConfig.voiceCount}v
                  </Text>
                </HStack>
                <Slider
                  aria-label="Harmony Doubler Voice Count"
                  data-testid="audio-formant-timbre-morpher-voices-slider"
                  min={1}
                  max={4}
                  step={1}
                  value={[audioFormantTimbreConfig.voiceCount]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ voiceCount: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Detune Spread (cents)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioFormantTimbreConfig.detuneCents)} ct
                  </Text>
                </HStack>
                <Slider
                  aria-label="Harmony Doubler Detune Spread (cents)"
                  data-testid="audio-formant-timbre-morpher-detune-slider"
                  min={0}
                  max={50}
                  step={1}
                  value={[audioFormantTimbreConfig.detuneCents]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ detuneCents: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Haas Micro-Delay (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioFormantTimbreConfig.haasDelayMs)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Harmony Doubler Haas Micro-Delay (ms)"
                  data-testid="audio-formant-timbre-morpher-haas-slider"
                  min={0}
                  max={35}
                  step={1}
                  value={[audioFormantTimbreConfig.haasDelayMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ haasDelayMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Width (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioFormantTimbreConfig.stereoWidthPct)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Harmony Doubler Stereo Width (%)"
                  data-testid="audio-formant-timbre-morpher-width-slider"
                  min={0}
                  max={150}
                  step={1}
                  value={[audioFormantTimbreConfig.stereoWidthPct]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ stereoWidthPct: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Parallel Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioFormantTimbreConfig.dryWetMix)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Vocal Formant Parallel Dry/Wet Mix (%)"
                  data-testid="audio-formant-timbre-morpher-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[audioFormantTimbreConfig.dryWetMix]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioFormantTimbreConfig({ dryWetMix: value });
                  }}
                />
              </VStack>
            </VStack>

            <HStack align="center" wrap="wrap" gap={1.5}>
              <Badge
                variant="neutral"
                label={`VTL ${audioFormantTimbreMetrics.vocalTractLengthCm.toFixed(1)} cm`}
              />
              <Badge
                variant="neutral"
                label={`Coherence ${Math.round(audioFormantTimbreMetrics.phaseCoherenceScore)}%`}
              />
              <Badge
                variant={
                  audioFormantTimbreMetrics.peakRiskLevel === 'high' ? 'warning' : 'neutral'
                }
                label={`Peak Risk +${audioFormantTimbreMetrics.headroomPeakRiskDb.toFixed(1)} dB`}
              />
            </HStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-formant-timbre-morpher-status"
              className="text-3xs font-mono"
            >
              {audioFormantTimbreSummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      {/* Pro-NLE Phase 129: Audio Broadcast Multi-Tap Rhythmic Stereo Ping-Pong Delay, Ducking Echo & Tape Feedback */}
      <VStack
        gap={1.5}
        data-testid="audio-rhythmic-ducking-delay-panel"
        aria-label="Audio Broadcast Multi-Tap Rhythmic Stereo Ping-Pong Delay, Ducking Echo & Tape Feedback"
      >
        <HStack align="center" justify="between" wrap="wrap" gap={1.5}>
          <HStack align="center" gap={1.5}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={audioRhythmicDelayExpanded}
              data-testid="audio-rhythmic-ducking-delay-toggle"
              onClick={() => setAudioRhythmicDelayExpanded((prev) => !prev)}
              className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            >
              {audioRhythmicDelayExpanded ? '▾' : '▸'} Rhythmic Ping-Pong Delay &amp; Ducking Echo
            </Button>
            <Badge
              variant={
                audioRhythmicDelayConfig.enabled && audioRhythmicDelayConfig.dryWetMix > 0
                  ? 'success'
                  : 'neutral'
              }
              label={
                audioRhythmicDelayConfig.enabled && audioRhythmicDelayConfig.dryWetMix > 0
                  ? 'Active'
                  : 'Bypass'
              }
            />
          </HStack>
          <HStack align="center" gap={1}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="audio-rhythmic-ducking-delay-reset"
              onClick={handleResetAudioRhythmicDelayConfig}
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Bypass
            </Button>
          </HStack>
        </HStack>

        {audioRhythmicDelayExpanded && (
          <VStack gap={1.5}>
            <HStack
              role="group"
              aria-label="Rhythmic Ducking Delay studio presets"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS.map((preset) => {
                const active = audioRhythmicDelayPresetId === preset.id;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-rhythmic-ducking-delay-preset-${preset.id}`}
                    onClick={() => handleSelectAudioRhythmicDelayPreset(preset.id)}
                    className="h-6 px-2 text-3xs"
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </HStack>

            <HStack
              role="group"
              aria-label="Rhythmic delay operating mode"
              align="center"
              wrap="wrap"
              gap={1}
            >
              {AUDIO_RHYTHMIC_DUCKING_DELAY_MODES.map((mode) => {
                const active =
                  audioRhythmicDelayConfig.enabled && audioRhythmicDelayConfig.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`audio-rhythmic-ducking-delay-mode-${mode}`}
                    onClick={() => handleSelectAudioRhythmicDelayMode(mode)}
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioRhythmicDuckingDelayModeLabel(mode)}
                  </Button>
                );
              })}
            </HStack>

            <VStack gap={1.5}>
              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tempo (BPM)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.tempoBpm)} BPM
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Tempo (BPM)"
                  data-testid="audio-rhythmic-ducking-delay-tempo-slider"
                  min={40}
                  max={240}
                  step={1}
                  value={[audioRhythmicDelayConfig.tempoBpm]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ tempoBpm: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Delay Time (ms)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.delayTimeMs)} ms
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Time (ms)"
                  data-testid="audio-rhythmic-ducking-delay-time-slider"
                  min={20}
                  max={1200}
                  step={5}
                  value={[audioRhythmicDelayConfig.delayTimeMs]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ delayTimeMs: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Feedback (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.feedback * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Feedback (%)"
                  data-testid="audio-rhythmic-ducking-delay-feedback-slider"
                  min={0}
                  max={88}
                  step={1}
                  value={[Math.round(audioRhythmicDelayConfig.feedback * 100)]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ feedback: value / 100 });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Ducking Amount (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.duckingAmount * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Sidechain Ducking Amount (%)"
                  data-testid="audio-rhythmic-ducking-delay-ducking-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[Math.round(audioRhythmicDelayConfig.duckingAmount * 100)]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ duckingAmount: value / 100 });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    High-Cut Damping (Hz)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {audioRhythmicDelayConfig.highCutHz >= 1000
                      ? `${(audioRhythmicDelayConfig.highCutHz / 1000).toFixed(1)} kHz`
                      : `${audioRhythmicDelayConfig.highCutHz} Hz`}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay High-Cut Damping (Hz)"
                  data-testid="audio-rhythmic-ducking-delay-highcut-slider"
                  min={800}
                  max={16000}
                  step={100}
                  value={[audioRhythmicDelayConfig.highCutHz]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ highCutHz: value });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Stereo Spread (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.stereoSpread * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Stereo Spread (%)"
                  data-testid="audio-rhythmic-ducking-delay-spread-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[Math.round(audioRhythmicDelayConfig.stereoSpread * 100)]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ stereoSpread: value / 100 });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Tape Warmth (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.tapeWarmth * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Tape Warmth (%)"
                  data-testid="audio-rhythmic-ducking-delay-warmth-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[Math.round(audioRhythmicDelayConfig.tapeWarmth * 100)]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ tapeWarmth: value / 100 });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Parallel Dry/Wet Mix (%)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {Math.round(audioRhythmicDelayConfig.dryWetMix * 100)}%
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Parallel Dry/Wet Mix (%)"
                  data-testid="audio-rhythmic-ducking-delay-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={[Math.round(audioRhythmicDelayConfig.dryWetMix * 100)]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ dryWetMix: value / 100 });
                  }}
                />
              </VStack>

              <VStack gap={0.5}>
                <HStack align="center" justify="between" gap={1}>
                  <Text as="span" className="text-3xs text-muted-foreground">
                    Output Trim (dB)
                  </Text>
                  <Text as="span" className="text-3xs font-mono text-muted-foreground">
                    {formatDb(audioRhythmicDelayConfig.outputTrimDb)}
                  </Text>
                </HStack>
                <Slider
                  aria-label="Rhythmic Delay Output Trim (dB)"
                  data-testid="audio-rhythmic-ducking-delay-trim-slider"
                  min={-12}
                  max={6}
                  step={0.5}
                  value={[audioRhythmicDelayConfig.outputTrimDb]}
                  onValueChange={([value]) => {
                    if (value !== undefined)
                      handleUpdateAudioRhythmicDelayConfig({ outputTrimDb: value });
                  }}
                />
              </VStack>
            </VStack>

            <HStack align="center" wrap="wrap" gap={1.5}>
              <Badge
                variant="neutral"
                label={`Tap ${Math.round(audioRhythmicDelayTelemetry.effectivePrimaryDelayMs)} ms`}
              />
              <Badge
                variant="neutral"
                label={`Tail ${audioRhythmicDelayTelemetry.estimatedTailSeconds.toFixed(1)} s`}
              />
              <Badge
                variant="neutral"
                label={`Duck ${audioRhythmicDelayTelemetry.maxDuckingDepthDb.toFixed(1)} dB`}
              />
            </HStack>

            <Text
              as="p"
              color="secondary"
              aria-live="polite"
              data-testid="audio-rhythmic-ducking-delay-status"
              className="text-3xs font-mono"
            >
              {audioRhythmicDelaySummary}
            </Text>
          </VStack>
        )}
      </VStack>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioVinylRiaaMasteringPanel
          onAudioVinylRiaaMasteringChange={onAudioVinylRiaaMasteringChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioRotarySpeakerCabinetPanel
          onAudioRotarySpeakerCabinetChange={onAudioRotarySpeakerCabinetChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioAnalogVocoderBankPanel
          onAudioAnalogVocoderBankChange={onAudioAnalogVocoderBankChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioTapeDelaySpringMatrixPanel
          onAudioTapeDelaySpringMatrixChange={onAudioTapeDelaySpringMatrixChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioMasteringSoftClipperPanel
          onAudioMasteringSoftClipperChange={onAudioMasteringSoftClipperChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioDeclipperRestorerPanel
          onAudioDeclipperRestorerChange={onAudioDeclipperRestorerChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioImpulseDeclickRestorerPanel
          onAudioImpulseDeclickRestorerChange={onAudioImpulseDeclickRestorerChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioAzimuthPhaseAlignPanel
          onAudioAzimuthPhaseAlignChange={onAudioAzimuthPhaseAlignChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioFletcherMunsonContourPanel
          onAudioFletcherMunsonContourChange={onAudioFletcherMunsonContourChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioOptoLevelingAmpPanel
          onAudioOptoLevelingAmpChange={onAudioOptoLevelingAmpChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioPultecProgramEqPanel
          onAudioPultecProgramEqChange={onAudioPultecProgramEqChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioVariMuBusCompressorPanel
          onAudioVariMuBusCompressorChange={onAudioVariMuBusCompressorChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      <Suspense fallback={null}>
        <LazyAudioBbdDimensionChorusPanel
          onAudioBbdDimensionChorusChange={onAudioBbdDimensionChorusChange}
        />
      </Suspense>

      <Divider variant="subtle" />

      {/* Footer: 1-Click Auto-Duck Music + Polite Live Status Readout */}
      <HStack align="center" justify="between" wrap="wrap" gap={2}>
        <button
          type="button"
          data-testid="mixer-auto-duck-button"
          disabled={!activeTrack || !duckDialogueTrack || isLocked}
          onClick={handleAutoDuck}
          className={cn(
            'h-6 px-2.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40',
            activeConfig.autoDuckEnabled
              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
              : 'border-primary/50 bg-primary/15 text-foreground hover:bg-primary/25',
          )}
        >
          Auto-Duck Music
        </button>

        <div
          role="status"
          aria-live="polite"
          data-testid="audio-mixer-status"
          className="text-3xs font-mono text-muted-foreground"
        >
          {activeTrack ? `${activeTrack.label}` : 'No Track'} · {activePresetLabel}
          {activeConfig.bypass ? ' (Bypass)' : ''} · EQ {formatDb(activeConfig.lowGainDb)} /{' '}
          {formatDb(activeConfig.midGainDb)} / {formatDb(activeConfig.highGainDb)} · Comp{' '}
          {activeConfig.compressorThresholdDb.toFixed(0)} dBFS ({activeConfig.compressorRatio}:1) ·
          Gate {activeConfig.noiseGateThresholdDb.toFixed(0)} dBFS
          {activeConfig.autoDuckEnabled
            ? ` · Duck ${activeConfig.autoDuckDepthDb.toFixed(0)} dB`
            : ''}
          {' · '}
          <span
            data-testid="loudness-compliance-badge"
            className={cn(
              'font-semibold',
              loudnessCompliance.compliant ? 'text-emerald-400' : 'text-amber-400',
            )}
          >
            {loudnessCompliance.summary}
          </span>
          {' · '}
          <span data-testid="audio-submix-status">{stemExportSummary}</span>
          {' · '}
          <span>Silence: {silenceStatusText}</span>
        </div>
      </HStack>
    </VStack>
  );
}
