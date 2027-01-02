import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_VINYL_RIAA_MODES,
  AUDIO_VINYL_RIAA_PRESETS,
  AUDIO_VINYL_RPM_SPEEDS,
  analyzeAudioVinylRiaaTelemetry,
  createBypassAudioVinylRiaaConfig,
  getAudioVinylRiaaModeLabel,
  getAudioVinylRiaaPresetById,
  isAudioVinylRiaaBypassed,
  sanitizeAudioVinylRiaaConfig,
  summarizeAudioVinylRiaaConfig,
  type AudioVinylRiaaMasteringConfig,
  type AudioVinylRiaaMode,
  type AudioVinylRiaaPresetId,
  type AudioVinylRpmSpeed,
} from '@/lib/audioVinylRiaaMasteringEngine';

export interface AudioVinylRiaaMasteringPanelProps {
  onAudioVinylRiaaMasteringChange?: (
    config: Readonly<AudioVinylRiaaMasteringConfig>,
    summary: string,
  ) => void;
}

export function AudioVinylRiaaMasteringPanel({
  onAudioVinylRiaaMasteringChange,
}: AudioVinylRiaaMasteringPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<AudioVinylRiaaPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioVinylRiaaMasteringConfig>>(() =>
    createBypassAudioVinylRiaaConfig(),
  );

  const summary = useMemo(() => summarizeAudioVinylRiaaConfig(config), [config]);
  const telemetry = useMemo(() => analyzeAudioVinylRiaaTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<AudioVinylRiaaMasteringConfig>,
    presetId: AudioVinylRiaaPresetId | null,
  ) => {
    const sanitized = sanitizeAudioVinylRiaaConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioVinylRiaaMasteringChange?.(sanitized, summarizeAudioVinylRiaaConfig(sanitized));
  };

  const handleSelectPreset = (presetId: AudioVinylRiaaPresetId) => {
    const preset = getAudioVinylRiaaPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioVinylRiaaConfig(), null);
  };

  const isActive = !isAudioVinylRiaaBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-vinyl-riaa-mastering-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-vinyl-riaa-mastering-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Vinyl Mastering RIAA &amp; Groove Limiter
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-vinyl-riaa-mastering-reset"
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
            aria-label="Vinyl Mastering RIAA studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_VINYL_RIAA_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-vinyl-riaa-mastering-preset-${preset.id}`}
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
            aria-label="Vinyl Mastering RIAA curve modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_VINYL_RIAA_MODES.map((riaaMode: AudioVinylRiaaMode) => {
              const pressed = isActive && config.mode === riaaMode;
              return (
                <Button
                  key={riaaMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-vinyl-riaa-mastering-mode-${riaaMode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode: riaaMode,
                        curveIntensity: config.curveIntensity > 0 ? config.curveIntensity : 100,
                        dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioVinylRiaaModeLabel(riaaMode)}
                </Button>
              );
            })}
          </HStack>

          <HStack
            role="group"
            aria-label="Vinyl platter RPM speed"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_VINYL_RPM_SPEEDS.map((rpm: AudioVinylRpmSpeed) => {
              const pressed = config.rpmSpeed === rpm;
              return (
                <Button
                  key={rpm}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-vinyl-riaa-mastering-rpm-${rpm}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        rpmSpeed: rpm,
                        curveIntensity: config.curveIntensity > 0 ? config.curveIntensity : 100,
                        dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {rpm === 33 ? '33⅓ RPM LP' : '45 RPM 12"'}
                </Button>
              );
            })}
          </HStack>

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  RIAA Curve Intensity (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.curveIntensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="RIAA Curve Intensity (%)"
                data-testid="audio-vinyl-riaa-mastering-curve-slider"
                min={0}
                max={100}
                step={1}
                value={[config.curveIntensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      curveIntensity: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Elliptical Low-End Mono Cutoff (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.monoCutoffHz)} Hz
                </Text>
              </HStack>
              <Slider
                aria-label="Elliptical Low-End Mono Cutoff (Hz)"
                data-testid="audio-vinyl-riaa-mastering-mono-slider"
                min={20}
                max={400}
                step={5}
                value={[config.monoCutoffHz]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      monoCutoffHz: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Groove Sibilance Threshold (dBFS)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.sibilanceThresholdDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Groove Sibilance Threshold (dBFS)"
                data-testid="audio-vinyl-riaa-mastering-sib-threshold-slider"
                min={-30}
                max={-2}
                step={0.5}
                value={[config.sibilanceThresholdDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      sibilanceThresholdDb: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Groove Sibilance Ceiling (dBFS)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.sibilanceCeilingDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Groove Sibilance Ceiling (dBFS)"
                data-testid="audio-vinyl-riaa-mastering-sib-ceiling-slider"
                min={-18}
                max={0}
                step={0.5}
                value={[config.sibilanceCeilingDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      sibilanceCeilingDb: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Inner-Groove Velocity Loss Comp (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.innerGrooveRatio * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Inner-Groove Velocity Loss Comp (%)"
                data-testid="audio-vinyl-riaa-mastering-inner-groove-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.innerGrooveRatio * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      innerGrooveRatio: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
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
                  {Math.round(config.dryWetMix * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Vinyl Mastering Dry/Wet Mix (%)"
                data-testid="audio-vinyl-riaa-mastering-mix-slider"
                min={0}
                max={100}
                step={1}
                value={[Math.round(config.dryWetMix * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0,
                      dryWetMix: value / 100,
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
                aria-label="Vinyl Mastering Output Trim (dB)"
                data-testid="audio-vinyl-riaa-mastering-trim-slider"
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
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 1,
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
              label={`100Hz ${telemetry.riaaGain100HzDb >= 0 ? '+' : ''}${telemetry.riaaGain100HzDb.toFixed(1)} dB`}
            />
            <Badge
              variant="neutral"
              label={`10kHz ${telemetry.riaaGain10kHzDb >= 0 ? '+' : ''}${telemetry.riaaGain10kHzDb.toFixed(1)} dB`}
            />
            <Badge
              variant="neutral"
              label={`Headroom ${telemetry.grooveWidthHeadroomDb.toFixed(1)} dB`}
            />
            <Badge
              variant="neutral"
              label={`Side ~${telemetry.estimatedSideDurationMin.toFixed(1)}m`}
            />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-vinyl-riaa-mastering-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
