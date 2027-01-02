import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_DECLIPPER_RESTORER_MODES,
  AUDIO_DECLIPPER_RESTORER_PRESETS,
  analyzeAudioDeclipperRestorerTelemetry,
  createBypassAudioDeclipperRestorerConfig,
  getAudioDeclipperRestorerModeLabel,
  getAudioDeclipperRestorerPresetById,
  isAudioDeclipperRestorerBypassed,
  sanitizeAudioDeclipperRestorerConfig,
  summarizeAudioDeclipperRestorerConfig,
  type AudioDeclipperRestorerConfig,
  type AudioDeclipperRestorerMode,
  type AudioDeclipperRestorerPresetId,
} from '@/lib/audioDeclipperRestorerEngine';

export interface AudioDeclipperRestorerPanelProps {
  onAudioDeclipperRestorerChange?: (
    config: Readonly<AudioDeclipperRestorerConfig>,
    summary: string,
  ) => void;
}

export function AudioDeclipperRestorerPanel({
  onAudioDeclipperRestorerChange,
}: AudioDeclipperRestorerPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioDeclipperRestorerPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioDeclipperRestorerConfig>>(() =>
    createBypassAudioDeclipperRestorerConfig(),
  );

  const summary = useMemo(() => summarizeAudioDeclipperRestorerConfig(config), [config]);
  const telemetry = useMemo(
    () => analyzeAudioDeclipperRestorerTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioDeclipperRestorerConfig>,
    presetId: AudioDeclipperRestorerPresetId | null,
  ) => {
    const sanitized = sanitizeAudioDeclipperRestorerConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioDeclipperRestorerChange?.(
      sanitized,
      summarizeAudioDeclipperRestorerConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioDeclipperRestorerPresetId) => {
    const preset = getAudioDeclipperRestorerPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioDeclipperRestorerConfig(), null);
  };

  const isActive = !isAudioDeclipperRestorerBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-declipper-restorer-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-declipper-restorer-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} De-Clipper &amp; Peak Restorer
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-declipper-restorer-reset"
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
            aria-label="Audio De-Clipper studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_DECLIPPER_RESTORER_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-declipper-restorer-preset-${preset.id}`}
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
            aria-label="Audio De-Clipper restoration modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_DECLIPPER_RESTORER_MODES.map((restoreMode: AudioDeclipperRestorerMode) => {
              const pressed = isActive && config.mode === restoreMode;
              return (
                <Button
                  key={restoreMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-declipper-restorer-mode-${restoreMode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode: restoreMode,
                        dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioDeclipperRestorerModeLabel(restoreMode)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Clip Detection Threshold (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.thresholdDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Clip Detection Threshold (dB)"
                data-testid="audio-declipper-restorer-threshold-slider"
                min={-6}
                max={0}
                step={0.1}
                value={[config.thresholdDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      thresholdDb: value,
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
                  Peak Interpolation Strength (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.interpolationStrength)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Peak Interpolation Strength (%)"
                data-testid="audio-declipper-restorer-interp-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.interpolationStrength)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      interpolationStrength: value,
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
                  Harmonic De-Harsh Filter (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.deHarshFilter)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Harmonic De-Harsh Filter (%)"
                data-testid="audio-declipper-restorer-deharsh-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.deHarshFilter)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      deHarshFilter: value,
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
                  Makeup Headroom Attenuation (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.headroomAttenuationDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Makeup Headroom Attenuation (dB)"
                data-testid="audio-declipper-restorer-headroom-slider"
                min={-12}
                max={0}
                step={0.5}
                value={[config.headroomAttenuationDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      headroomAttenuationDb: value,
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
                aria-label="Audio De-Clipper Stereo Link (%)"
                data-testid="audio-declipper-restorer-stereo-link-slider"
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
                  Parallel Dry/Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.dryWetMix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Audio De-Clipper Dry/Wet Mix (%)"
                data-testid="audio-declipper-restorer-mix-slider"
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
            <Badge variant="neutral" label={`Runs ${telemetry.detectedClippedRuns}`} />
            <Badge variant="neutral" label={`Clipped ${telemetry.detectedClippedSamples} smpl`} />
            <Badge
              variant="neutral"
              label={`Recovered +${telemetry.peakHeadroomRecoveredDb.toFixed(1)} dB`}
            />
            <Badge variant="neutral" label={`Out ${telemetry.outputPeakDb.toFixed(1)} dBFS`} />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-declipper-restorer-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
