import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_BBD_DIMENSION_MODES,
  AUDIO_BBD_DIMENSION_PRESETS,
  AUDIO_BBD_STAGE_COUNTS,
  analyzeAudioBbdDimensionChorusTelemetry,
  createBypassAudioBbdDimensionChorusConfig,
  getAudioBbdDimensionChorusModeLabel,
  getAudioBbdDimensionChorusPresetById,
  isAudioBbdDimensionChorusBypassed,
  sanitizeAudioBbdDimensionChorusConfig,
  summarizeAudioBbdDimensionChorusConfig,
  type AudioBbdDimensionChorusConfig,
  type AudioBbdDimensionChorusMode,
  type AudioBbdDimensionChorusPresetId,
  type AudioBbdStageCount,
} from '@/lib/audioBbdDimensionChorusEngine';

export interface AudioBbdDimensionChorusPanelProps {
  onAudioBbdDimensionChorusChange?: (
    config: Readonly<AudioBbdDimensionChorusConfig>,
    summary: string,
  ) => void;
}

export function AudioBbdDimensionChorusPanel({
  onAudioBbdDimensionChorusChange,
}: AudioBbdDimensionChorusPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioBbdDimensionChorusPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioBbdDimensionChorusConfig>>(
    () => createBypassAudioBbdDimensionChorusConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioBbdDimensionChorusConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioBbdDimensionChorusTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioBbdDimensionChorusConfig>,
    presetId: AudioBbdDimensionChorusPresetId | null,
  ) => {
    const sanitized = sanitizeAudioBbdDimensionChorusConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioBbdDimensionChorusChange?.(
      sanitized,
      summarizeAudioBbdDimensionChorusConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioBbdDimensionChorusPresetId) => {
    const preset = getAudioBbdDimensionChorusPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioBbdDimensionChorusConfig(), null);
  };

  const isActive = !isAudioBbdDimensionChorusBypassed(config);

  const updateActive = (patch: Partial<AudioBbdDimensionChorusConfig>) => {
    commitConfig(
      {
        ...config,
        enabled: true,
        mix: config.mix > 0 ? config.mix : 45,
        ...patch,
      },
      null,
    );
  };

  const combBadgeVariant =
    telemetry.combFilterRisk === 'low'
      ? 'success'
      : telemetry.combFilterRisk === 'moderate'
        ? 'warning'
        : 'error';

  return (
    <VStack gap={1.5} data-testid="audio-bbd-dimension-chorus-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-bbd-dimension-chorus-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Analog BBD Ensemble Dimension Chorus
          </Button>
          <Badge
            variant={isActive ? 'success' : 'neutral'}
            label={isActive ? 'Active' : 'Bypass'}
          />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-bbd-dimension-chorus-reset"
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
            aria-label="Analog BBD ensemble dimension chorus presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_BBD_DIMENSION_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-bbd-preset-${preset.id}`}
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
            aria-label="Analog BBD dimension chorus operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_BBD_DIMENSION_MODES.map((bbdMode: AudioBbdDimensionChorusMode) => {
              const pressed = isActive && config.mode === bbdMode;
              return (
                <Button
                  key={bbdMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-bbd-mode-${bbdMode}`}
                  aria-pressed={pressed}
                  onClick={() => updateActive({ mode: bbdMode })}
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioBbdDimensionChorusModeLabel(bbdMode)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <HStack
            role="group"
            aria-label="BBD bucket stage count selector"
            align="center"
            wrap="wrap"
            gap={1}
          >
            <Text as="span" className="text-3xs text-muted-foreground">
              BBD Stages:
            </Text>
            {AUDIO_BBD_STAGE_COUNTS.map((stages: AudioBbdStageCount) => (
              <Button
                key={stages}
                type="button"
                size="sm"
                variant={config.bbdStages === stages ? 'secondary' : 'ghost'}
                data-testid={`audio-bbd-stages-${stages}`}
                aria-pressed={config.bbdStages === stages}
                onClick={() => updateActive({ bbdStages: stages })}
                className="h-5 px-1.5 text-3xs"
              >
                {stages}
              </Button>
            ))}
          </HStack>

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Clock Rate (kHz) / LFO Rate (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.clockRateKhz.toFixed(0)} kHz · {config.lfoRateHz.toFixed(2)} Hz
                </Text>
              </HStack>
              <Slider
                aria-label="BBD Clock Rate (kHz)"
                data-testid="audio-bbd-clock-slider"
                min={20}
                max={120}
                step={2}
                value={[config.clockRateKhz]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ clockRateKhz: value });
                }}
              />
              <Slider
                aria-label="LFO Modulation Rate (Hz)"
                data-testid="audio-bbd-lfo-rate-slider"
                min={0.1}
                max={6}
                step={0.05}
                value={[config.lfoRateHz]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ lfoRateHz: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  LFO Depth (%) / Stereo Spread (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.lfoDepthPct)}% · {Math.round(config.stereoSpreadPct)}%
                </Text>
              </HStack>
              <Slider
                aria-label="LFO Modulation Depth (%)"
                data-testid="audio-bbd-lfo-depth-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.lfoDepthPct)]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ lfoDepthPct: value });
                }}
              />
              <Slider
                aria-label="Stereo Dimension Spread (%)"
                data-testid="audio-bbd-spread-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.stereoSpreadPct)]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ stereoSpreadPct: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Compander Emphasis (%) / Clock-Noise Floor (dBFS)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.companderEmphasisPct)}% · {config.clockNoiseFloorDb.toFixed(0)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Compander Pre/De-Emphasis (%)"
                data-testid="audio-bbd-compander-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.companderEmphasisPct)]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ companderEmphasisPct: value });
                }}
              />
              <Slider
                aria-label="BBD Clock-Noise Floor (dBFS)"
                data-testid="audio-bbd-noise-slider"
                min={-96}
                max={-48}
                step={2}
                value={[config.clockNoiseFloorDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ clockNoiseFloorDb: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Mono Low-Cut (Hz) / Dry-Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.monoLowCutHz} Hz · {Math.round(config.mix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Mono-Safe Low-Cut Crossover (Hz)"
                data-testid="audio-bbd-lowcut-slider"
                min={40}
                max={500}
                step={10}
                value={[config.monoLowCutHz]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ monoLowCutHz: value });
                }}
              />
              <Slider
                aria-label="Dry/Wet Mix (%)"
                data-testid="audio-bbd-mix-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.mix)]}
                onValueChange={([value]) => {
                  if (value !== undefined) {
                    commitConfig({ ...config, enabled: value > 0, mix: value }, null);
                  }
                }}
              />
            </VStack>
          </VStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`BBD ${telemetry.delayWindowMs.toFixed(1)} ms`}
            />
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`Nyquist ${(telemetry.nyquistCutoffHz / 1000).toFixed(1)} kHz`}
            />
            <Badge
              variant={telemetry.phaseCorrelation >= 0.72 ? 'success' : 'warning'}
              label={`Corr ${telemetry.phaseCorrelation.toFixed(2)}`}
            />
            <Badge
              variant={combBadgeVariant}
              label={`Comb ${telemetry.combFilterRisk}`}
            />
          </HStack>

          <Text
            as="p"
            aria-live="polite"
            data-testid="audio-bbd-dimension-chorus-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
