import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_IMPULSE_DECLICK_RESTORER_MODES,
  AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS,
  analyzeAudioImpulseDeclickRestorerTelemetry,
  createBypassAudioImpulseDeclickRestorerConfig,
  getAudioImpulseDeclickRestorerModeLabel,
  getAudioImpulseDeclickRestorerPresetById,
  isAudioImpulseDeclickRestorerBypassed,
  sanitizeAudioImpulseDeclickRestorerConfig,
  summarizeAudioImpulseDeclickRestorerConfig,
  type AudioImpulseDeclickRestorerConfig,
  type AudioImpulseDeclickRestorerMode,
  type AudioImpulseDeclickRestorerPresetId,
} from '@/lib/audioImpulseDeclickRestorerEngine';

export interface AudioImpulseDeclickRestorerPanelProps {
  onAudioImpulseDeclickRestorerChange?: (
    config: Readonly<AudioImpulseDeclickRestorerConfig>,
    summary: string,
  ) => void;
}

export function AudioImpulseDeclickRestorerPanel({
  onAudioImpulseDeclickRestorerChange,
}: AudioImpulseDeclickRestorerPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioImpulseDeclickRestorerPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioImpulseDeclickRestorerConfig>>(() =>
    createBypassAudioImpulseDeclickRestorerConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioImpulseDeclickRestorerConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioImpulseDeclickRestorerTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioImpulseDeclickRestorerConfig>,
    presetId: AudioImpulseDeclickRestorerPresetId | null,
  ) => {
    const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioImpulseDeclickRestorerChange?.(
      sanitized,
      summarizeAudioImpulseDeclickRestorerConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioImpulseDeclickRestorerPresetId) => {
    const preset = getAudioImpulseDeclickRestorerPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioImpulseDeclickRestorerConfig(), null);
  };

  const isActive = !isAudioImpulseDeclickRestorerBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-impulse-declick-restorer-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-impulse-declick-restorer-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Vinyl Crackle, De-Click &amp; Splice Restorer
          </Button>
          <Badge
            variant={isActive ? 'success' : 'neutral'}
            label={isActive ? (config.auditionDeltaClicks ? 'Delta' : 'Active') : 'Bypass'}
          />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-impulse-declick-restorer-reset"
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
            aria-label="Vinyl Crackle and Impulse De-Click studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-impulse-declick-restorer-preset-${preset.id}`}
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
            aria-label="Impulse De-Click restoration modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_IMPULSE_DECLICK_RESTORER_MODES.map(
              (restoreMode: AudioImpulseDeclickRestorerMode) => {
                const pressed = isActive && config.mode === restoreMode;
                return (
                  <Button
                    key={restoreMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-impulse-declick-restorer-mode-${restoreMode}`}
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
                    {getAudioImpulseDeclickRestorerModeLabel(restoreMode)}
                  </Button>
                );
              },
            )}
            <Button
              type="button"
              size="sm"
              variant={config.auditionDeltaClicks ? 'secondary' : 'outline'}
              data-testid="audio-impulse-declick-restorer-delta-toggle"
              aria-pressed={config.auditionDeltaClicks}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 100,
                    auditionDeltaClicks: !config.auditionDeltaClicks,
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Audition Delta Clicks
            </Button>
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Impulse Sensitivity (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.impulseSensitivity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Impulse Sensitivity (%)"
                data-testid="audio-impulse-declick-restorer-sensitivity-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.impulseSensitivity)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      impulseSensitivity: value,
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
                  Click Width (ms)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.clickWidthMs.toFixed(1)} ms
                </Text>
              </HStack>
              <Slider
                aria-label="Click Width (ms)"
                data-testid="audio-impulse-declick-restorer-width-slider"
                min={0.1}
                max={12}
                step={0.1}
                value={[config.clickWidthMs]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      clickWidthMs: value,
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
                  Crackle Suppression (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.crackleSuppression)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Crackle Suppression (%)"
                data-testid="audio-impulse-declick-restorer-crackle-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.crackleSuppression)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      crackleSuppression: value,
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
                  Interpolation Order
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  Order {config.interpolationOrder}
                </Text>
              </HStack>
              <Slider
                aria-label="Interpolation Order"
                data-testid="audio-impulse-declick-restorer-order-slider"
                min={1}
                max={5}
                step={1}
                value={[config.interpolationOrder]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      interpolationOrder: value,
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
                  Splice Crossfade (ms)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.spliceCrossfadeMs.toFixed(1)} ms
                </Text>
              </HStack>
              <Slider
                aria-label="Splice Crossfade (ms)"
                data-testid="audio-impulse-declick-restorer-crossfade-slider"
                min={0.5}
                max={25}
                step={0.5}
                value={[config.spliceCrossfadeMs]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      spliceCrossfadeMs: value,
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
                  HF Air Preservation (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.airPreservation)}%
                </Text>
              </HStack>
              <Slider
                aria-label="HF Air Preservation (%)"
                data-testid="audio-impulse-declick-restorer-air-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.airPreservation)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      airPreservation: value,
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
                aria-label="Impulse De-Click Dry/Wet Mix (%)"
                data-testid="audio-impulse-declick-restorer-mix-slider"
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
              label={`Rate ${telemetry.impulseDetectionRatePerSec.toFixed(0)}/s`}
            />
            <Badge
              variant="neutral"
              label={`Peak ${telemetry.restoredPeakDbtp.toFixed(1)} dBTP`}
            />
            <Badge
              variant="neutral"
              label={`Air ${telemetry.spectralPreservationScore.toFixed(0)}%`}
            />
            <Badge
              variant="neutral"
              label={`SNR +${telemetry.estimatedSnrImprovementDb.toFixed(1)} dB`}
            />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-impulse-declick-restorer-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
