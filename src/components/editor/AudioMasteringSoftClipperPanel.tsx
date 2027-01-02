import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_MASTERING_SOFT_CLIPPER_MODES,
  AUDIO_MASTERING_SOFT_CLIPPER_OVERSAMPLE_FACTORS,
  AUDIO_MASTERING_SOFT_CLIPPER_PRESETS,
  analyzeAudioMasteringSoftClipperTelemetry,
  createBypassAudioMasteringSoftClipperConfig,
  getAudioMasteringSoftClipperModeLabel,
  getAudioMasteringSoftClipperPresetById,
  isAudioMasteringSoftClipperBypassed,
  sanitizeAudioMasteringSoftClipperConfig,
  summarizeAudioMasteringSoftClipperConfig,
  type AudioMasteringSoftClipperConfig,
  type AudioMasteringSoftClipperMode,
  type AudioMasteringSoftClipperOversampleFactor,
  type AudioMasteringSoftClipperPresetId,
} from '@/lib/audioMasteringSoftClipperEngine';

export interface AudioMasteringSoftClipperPanelProps {
  onAudioMasteringSoftClipperChange?: (
    config: Readonly<AudioMasteringSoftClipperConfig>,
    summary: string,
  ) => void;
}

export function AudioMasteringSoftClipperPanel({
  onAudioMasteringSoftClipperChange,
}: AudioMasteringSoftClipperPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioMasteringSoftClipperPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioMasteringSoftClipperConfig>>(() =>
    createBypassAudioMasteringSoftClipperConfig(),
  );

  const summary = useMemo(() => summarizeAudioMasteringSoftClipperConfig(config), [config]);
  const telemetry = useMemo(
    () => analyzeAudioMasteringSoftClipperTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioMasteringSoftClipperConfig>,
    presetId: AudioMasteringSoftClipperPresetId | null,
  ) => {
    const sanitized = sanitizeAudioMasteringSoftClipperConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioMasteringSoftClipperChange?.(
      sanitized,
      summarizeAudioMasteringSoftClipperConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioMasteringSoftClipperPresetId) => {
    const preset = getAudioMasteringSoftClipperPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioMasteringSoftClipperConfig(), null);
  };

  const isActive = !isAudioMasteringSoftClipperBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-mastering-soft-clipper-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-mastering-soft-clipper-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Mastering Soft-Clipper &amp; Crest Sculptor
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-mastering-soft-clipper-reset"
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
            aria-label="Mastering Soft-Clipper studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_MASTERING_SOFT_CLIPPER_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-mastering-soft-clipper-preset-${preset.id}`}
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
            aria-label="Mastering Soft-Clipper transfer modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_MASTERING_SOFT_CLIPPER_MODES.map(
              (clipMode: AudioMasteringSoftClipperMode) => {
                const pressed = isActive && config.mode === clipMode;
                return (
                  <Button
                    key={clipMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-mastering-soft-clipper-mode-${clipMode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode: clipMode,
                          dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioMasteringSoftClipperModeLabel(clipMode)}
                  </Button>
                );
              },
            )}
          </HStack>

          <HStack
            role="group"
            aria-label="Mastering Soft-Clipper oversampling factor"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_MASTERING_SOFT_CLIPPER_OVERSAMPLE_FACTORS.map(
              (factor: AudioMasteringSoftClipperOversampleFactor) => {
                const pressed = config.oversampleFactor === factor;
                return (
                  <Button
                    key={factor}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-mastering-soft-clipper-oversample-${factor}x`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          oversampleFactor: factor,
                          dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {factor}× Oversample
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
                  Input Drive (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  +{config.inputDriveDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Input Drive (dB)"
                data-testid="audio-mastering-soft-clipper-drive-slider"
                min={0}
                max={18}
                step={0.5}
                value={[config.inputDriveDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      inputDriveDb: value,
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
                  Output Ceiling (dBTP)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.ceilingDb.toFixed(1)} dBTP
                </Text>
              </HStack>
              <Slider
                aria-label="Output Ceiling (dBTP)"
                data-testid="audio-mastering-soft-clipper-ceiling-slider"
                min={-6}
                max={0}
                step={0.1}
                value={[config.ceilingDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      ceilingDb: value,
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
                  Knee Softness (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.kneeSoftness)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Knee Softness (%)"
                data-testid="audio-mastering-soft-clipper-knee-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.kneeSoftness)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      kneeSoftness: value,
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
                  Asymmetry Bias (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.asymmetryBias)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Asymmetry Bias (%)"
                data-testid="audio-mastering-soft-clipper-bias-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.asymmetryBias)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      asymmetryBias: value,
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
                  Stereo Link (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.stereoLink)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Link (%)"
                data-testid="audio-mastering-soft-clipper-stereo-link-slider"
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
                  Output Trim (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.outputTrimDb > 0 ? '+' : ''}
                  {config.outputTrimDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Output Trim (dB)"
                data-testid="audio-mastering-soft-clipper-trim-slider"
                min={-12}
                max={6}
                step={0.5}
                value={[config.outputTrimDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      outputTrimDb: value,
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
                aria-label="Mastering Soft-Clipper Dry/Wet Mix (%)"
                data-testid="audio-mastering-soft-clipper-mix-slider"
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
            <Badge variant="neutral" label={`Out ${telemetry.outputPeakDb.toFixed(1)} dBTP`} />
            <Badge variant="neutral" label={`Crest -${telemetry.crestReductionDb.toFixed(1)} dB`} />
            <Badge variant="neutral" label={`Clip ${telemetry.clippedSamplePercent.toFixed(1)}%`} />
            <Badge variant="neutral" label={`Warmth ${telemetry.harmonicWarmthIndex.toFixed(0)}`} />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-mastering-soft-clipper-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
