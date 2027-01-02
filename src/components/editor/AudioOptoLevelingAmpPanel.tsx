import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_OPTO_LEVELING_AMP_MODES,
  AUDIO_OPTO_LEVELING_AMP_PRESETS,
  analyzeAudioOptoLevelingAmpTelemetry,
  createBypassAudioOptoLevelingAmpConfig,
  getAudioOptoLevelingAmpModeLabel,
  getAudioOptoLevelingAmpPresetById,
  isAudioOptoLevelingAmpBypassed,
  sanitizeAudioOptoLevelingAmpConfig,
  summarizeAudioOptoLevelingAmpConfig,
  type AudioOptoLevelingAmpConfig,
  type AudioOptoLevelingAmpMode,
  type AudioOptoLevelingAmpPresetId,
} from '@/lib/audioOptoLevelingAmpEngine';

export interface AudioOptoLevelingAmpPanelProps {
  onAudioOptoLevelingAmpChange?: (
    config: Readonly<AudioOptoLevelingAmpConfig>,
    summary: string,
  ) => void;
}

export function AudioOptoLevelingAmpPanel({
  onAudioOptoLevelingAmpChange,
}: AudioOptoLevelingAmpPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioOptoLevelingAmpPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioOptoLevelingAmpConfig>>(
    () => createBypassAudioOptoLevelingAmpConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioOptoLevelingAmpConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioOptoLevelingAmpTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioOptoLevelingAmpConfig>,
    presetId: AudioOptoLevelingAmpPresetId | null,
  ) => {
    const sanitized = sanitizeAudioOptoLevelingAmpConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioOptoLevelingAmpChange?.(
      sanitized,
      summarizeAudioOptoLevelingAmpConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioOptoLevelingAmpPresetId) => {
    const preset = getAudioOptoLevelingAmpPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioOptoLevelingAmpConfig(), null);
  };

  const isActive = !isAudioOptoLevelingAmpBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-opto-leveling-amp-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-opto-leveling-amp-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Optical T4B Opto-Cell Leveling Amp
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
          data-testid="audio-opto-leveling-amp-reset"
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
            aria-label="Optical T4B leveling amplifier studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_OPTO_LEVELING_AMP_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-opto-leveling-amp-preset-${preset.id}`}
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
            aria-label="Optical compress and limit ratio curve modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_OPTO_LEVELING_AMP_MODES.map(
              (optoMode: AudioOptoLevelingAmpMode) => {
                const pressed = isActive && config.mode === optoMode;
                return (
                  <Button
                    key={optoMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-opto-leveling-amp-mode-${optoMode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode: optoMode,
                          mix: config.mix > 0 ? config.mix : 100,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioOptoLevelingAmpModeLabel(optoMode)}
                  </Button>
                );
              },
            )}
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Peak Reduction (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.peakReduction)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Peak Reduction (%)"
                data-testid="audio-opto-leveling-amp-pr-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.peakReduction)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      peakReduction: value,
                      mix: config.mix > 0 ? config.mix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tube Make-Up Gain (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.makeupGainDb >= 0 ? '+' : ''}
                  {config.makeupGainDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Tube Make-Up Gain (dB)"
                data-testid="audio-opto-leveling-amp-makeup-slider"
                min={-12}
                max={24}
                step={0.5}
                value={[config.makeupGainDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      makeupGainDb: value,
                      mix: config.mix > 0 ? config.mix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  R37 Sidechain Emphasis (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.r37Emphasis)}% ({telemetry.r37HighPassHz} Hz)
                </Text>
              </HStack>
              <Slider
                aria-label="R37 Sidechain Emphasis (%)"
                data-testid="audio-opto-leveling-amp-r37-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.r37Emphasis)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      r37Emphasis: value,
                      mix: config.mix > 0 ? config.mix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  T4B Memory Release Tail (s)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.releaseTailSec.toFixed(1)} s
                </Text>
              </HStack>
              <Slider
                aria-label="T4B Memory Release Tail (s)"
                data-testid="audio-opto-leveling-amp-release-slider"
                min={0.5}
                max={5.0}
                step={0.1}
                value={[config.releaseTailSec]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      releaseTailSec: value,
                      mix: config.mix > 0 ? config.mix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tube-Stage Warmth (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.tubeWarmth)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Tube-Stage Warmth (%)"
                data-testid="audio-opto-leveling-amp-warmth-slider"
                min={0}
                max={100}
                step={4}
                value={[Math.round(config.tubeWarmth)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      tubeWarmth: value,
                      mix: config.mix > 0 ? config.mix : 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Stereo Link / Dual-Mono (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.stereoLink)}% ({telemetry.stereoLinkLabel})
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Link / Dual-Mono (%)"
                data-testid="audio-opto-leveling-amp-link-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.stereoLink)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      stereoLink: value,
                      mix: config.mix > 0 ? config.mix : 100,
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
                  {Math.round(config.mix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Parallel Dry/Wet Mix (%)"
                data-testid="audio-opto-leveling-amp-mix-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.mix)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0,
                      mix: value,
                    },
                    null,
                  );
                }}
              />
            </VStack>
          </VStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`GR -${telemetry.estimatedGainReductionDb.toFixed(1)} dB`}
            />
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`Fast ${telemetry.fastReleaseMs}ms / Tail ${telemetry.slowReleaseTailSec.toFixed(1)}s`}
            />
            <Badge
              variant={telemetry.tubeHarmonicPct >= 15 ? 'success' : 'neutral'}
              label={`Tube ${Math.round(telemetry.tubeHarmonicPct)}%`}
            />
            <Badge
              variant={isActive ? 'neutral' : 'neutral'}
              label={telemetry.stereoLinkLabel}
            />
          </HStack>

          <Text
            as="p"
            aria-live="polite"
            data-testid="audio-opto-leveling-amp-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
