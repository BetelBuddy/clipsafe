import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_AZIMUTH_PHASE_ALIGN_MODES,
  AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS,
  analyzeAudioAzimuthPhaseAlignTelemetry,
  createBypassAudioAzimuthPhaseAlignConfig,
  getAudioAzimuthPhaseAlignModeLabel,
  getAudioAzimuthPhaseAlignPresetById,
  isAudioAzimuthPhaseAlignBypassed,
  sanitizeAudioAzimuthPhaseAlignConfig,
  summarizeAudioAzimuthPhaseAlignConfig,
  type AudioAzimuthPhaseAlignConfig,
  type AudioAzimuthPhaseAlignMode,
  type AudioAzimuthPhaseAlignPresetId,
} from '@/lib/audioAzimuthPhaseAlignEngine';

export interface AudioAzimuthPhaseAlignPanelProps {
  onAudioAzimuthPhaseAlignChange?: (
    config: Readonly<AudioAzimuthPhaseAlignConfig>,
    summary: string,
  ) => void;
}

export function AudioAzimuthPhaseAlignPanel({
  onAudioAzimuthPhaseAlignChange,
}: AudioAzimuthPhaseAlignPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioAzimuthPhaseAlignPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioAzimuthPhaseAlignConfig>>(() =>
    createBypassAudioAzimuthPhaseAlignConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioAzimuthPhaseAlignConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioAzimuthPhaseAlignTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioAzimuthPhaseAlignConfig>,
    presetId: AudioAzimuthPhaseAlignPresetId | null,
  ) => {
    const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioAzimuthPhaseAlignChange?.(
      sanitized,
      summarizeAudioAzimuthPhaseAlignConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioAzimuthPhaseAlignPresetId) => {
    const preset = getAudioAzimuthPhaseAlignPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioAzimuthPhaseAlignConfig(), null);
  };

  const isActive = !isAudioAzimuthPhaseAlignBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-azimuth-phase-align-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-azimuth-phase-align-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Spectral Phase Linearizer &amp; Azimuth Align
          </Button>
          <Badge
            variant={isActive ? 'success' : 'neutral'}
            label={isActive ? (config.auditionMonoSum ? 'Mono' : 'Active') : 'Bypass'}
          />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-azimuth-phase-align-reset"
          onClick={handleReset}
          className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
        >
          Bypass
        </Button>
      </HStack>

      {expanded && (
        <VStack gap={1.5}>
          <HStack
            role="group"
            aria-label="Spectral Phase Linearizer and Azimuth studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-azimuth-phase-align-preset-${preset.id}`}
                  aria-pressed={pressed}
                  title={preset.description}
                  onClick={() => handleSelectPreset(preset.id)}
                  className="h-6 px-2 text-3xs"
                >
                  {preset.label}
                </Button>
              );
            })}
          </HStack>

          <HStack
            role="group"
            aria-label="Azimuth alignment and phase linearization modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_AZIMUTH_PHASE_ALIGN_MODES.map(
              (alignMode: AudioAzimuthPhaseAlignMode) => {
                const pressed = isActive && config.mode === alignMode;
                return (
                  <Button
                    key={alignMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-azimuth-phase-align-mode-${alignMode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode: alignMode,
                          dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioAzimuthPhaseAlignModeLabel(alignMode)}
                  </Button>
                );
              },
            )}
            <Button
              type="button"
              size="sm"
              variant={config.auditionMonoSum ? 'secondary' : 'outline'}
              data-testid="audio-azimuth-phase-align-mono-toggle"
              aria-pressed={config.auditionMonoSum}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    auditionMonoSum: !config.auditionMonoSum,
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Audition Mono Sum
            </Button>
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Azimuth Phase Skew (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.azimuthSkewDeg >= 0 ? '+' : ''}
                  {Math.round(config.azimuthSkewDeg)}°
                </Text>
              </HStack>
              <Slider
                aria-label="Azimuth Phase Skew (°)"
                data-testid="audio-azimuth-phase-align-skew-slider"
                min={-180}
                max={180}
                step={2}
                value={[Math.round(config.azimuthSkewDeg)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      azimuthSkewDeg: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Channel Time Skew (µs)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.channelDelayUs >= 0 ? '+' : ''}
                  {Math.round(config.channelDelayUs)} µs
                </Text>
              </HStack>
              <Slider
                aria-label="Channel Time Skew (µs)"
                data-testid="audio-azimuth-phase-align-delay-slider"
                min={-500}
                max={500}
                step={5}
                value={[Math.round(config.channelDelayUs)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      channelDelayUs: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  All-Pass Phase Rotation (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.phaseRotationDeg >= 0 ? '+' : ''}
                  {Math.round(config.phaseRotationDeg)}°
                </Text>
              </HStack>
              <Slider
                aria-label="All-Pass Phase Rotation (°)"
                data-testid="audio-azimuth-phase-align-rotation-slider"
                min={-180}
                max={180}
                step={5}
                value={[Math.round(config.phaseRotationDeg)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      phaseRotationDeg: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Head-Gap HF Recovery (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  +{config.headGapHfCompDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Head-Gap HF Recovery (dB)"
                data-testid="audio-azimuth-phase-align-hf-slider"
                min={0}
                max={12}
                step={0.5}
                value={[config.headGapHfCompDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      headGapHfCompDb: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Mono Compatibility Lock (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.monoCompatibilityLock)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Mono Compatibility Lock (%)"
                data-testid="audio-azimuth-phase-align-lock-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.monoCompatibilityLock)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      monoCompatibilityLock: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  All-Pass Stage Order
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  Order {config.allPassOrder}
                </Text>
              </HStack>
              <Slider
                aria-label="All-Pass Stage Order"
                data-testid="audio-azimuth-phase-align-order-slider"
                min={1}
                max={4}
                step={1}
                value={[config.allPassOrder]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      allPassOrder: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Parallel Dry/Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.dryWetMix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Azimuth Phase Align Dry/Wet Mix (%)"
                data-testid="audio-azimuth-phase-align-mix-slider"
                min={0}
                max={100}
                step={1}
                value={[Math.round(config.dryWetMix)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0,
                      dryWetMix: value,
                    },
                    null,
                  );
                }}
              />
            </VStack>
          </VStack>

          <HStack align="center" wrap="wrap" gap={1.5}>
            <Badge
              variant="neutral"
              label={`Skew ${telemetry.azimuthSkewSamples.toFixed(2)} smp`}
            />
            <Badge
              variant="neutral"
              label={`HF Gap ${telemetry.hfHeadGapLossDb.toFixed(1)} dB`}
            />
            <Badge
              variant="neutral"
              label={`Corr ${telemetry.correlationAfter >= 0 ? '+' : ''}${telemetry.correlationAfter.toFixed(2)}`}
            />
            <Badge
              variant="neutral"
              label={`Delta ${telemetry.correlationDelta >= 0 ? '+' : ''}${telemetry.correlationDelta.toFixed(2)}`}
            />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-azimuth-phase-align-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
