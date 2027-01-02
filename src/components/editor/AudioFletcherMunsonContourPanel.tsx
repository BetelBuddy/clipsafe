import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_FLETCHER_MUNSON_CONTOUR_MODES,
  AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS,
  analyzeAudioFletcherMunsonContourTelemetry,
  createBypassAudioFletcherMunsonContourConfig,
  getAudioFletcherMunsonContourModeLabel,
  getAudioFletcherMunsonContourPresetById,
  isAudioFletcherMunsonContourBypassed,
  sanitizeAudioFletcherMunsonContourConfig,
  summarizeAudioFletcherMunsonContourConfig,
  type AudioFletcherMunsonContourConfig,
  type AudioFletcherMunsonContourMode,
  type AudioFletcherMunsonContourPresetId,
} from '@/lib/audioFletcherMunsonContourEngine';

export interface AudioFletcherMunsonContourPanelProps {
  onAudioFletcherMunsonContourChange?: (
    config: Readonly<AudioFletcherMunsonContourConfig>,
    summary: string,
  ) => void;
}

export function AudioFletcherMunsonContourPanel({
  onAudioFletcherMunsonContourChange,
}: AudioFletcherMunsonContourPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioFletcherMunsonContourPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioFletcherMunsonContourConfig>>(
    () => createBypassAudioFletcherMunsonContourConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioFletcherMunsonContourConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioFletcherMunsonContourTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioFletcherMunsonContourConfig>,
    presetId: AudioFletcherMunsonContourPresetId | null,
  ) => {
    const sanitized = sanitizeAudioFletcherMunsonContourConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioFletcherMunsonContourChange?.(
      sanitized,
      summarizeAudioFletcherMunsonContourConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioFletcherMunsonContourPresetId) => {
    const preset = getAudioFletcherMunsonContourPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioFletcherMunsonContourConfig(), null);
  };

  const isActive = !isAudioFletcherMunsonContourBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-fletcher-munson-contour-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-fletcher-munson-contour-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Fletcher-Munson Contour &amp; Monitor Cal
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
          data-testid="audio-fletcher-munson-contour-reset"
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
            aria-label="Fletcher-Munson contour and monitor calibration studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-fletcher-munson-contour-preset-${preset.id}`}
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
            aria-label="Equal-loudness contour and reference calibration modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_FLETCHER_MUNSON_CONTOUR_MODES.map(
              (contourMode: AudioFletcherMunsonContourMode) => {
                const pressed = isActive && config.mode === contourMode;
                return (
                  <Button
                    key={contourMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-fletcher-munson-contour-mode-${contourMode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode: contourMode,
                          mix: config.mix > 0 ? config.mix : 100,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioFletcherMunsonContourModeLabel(contourMode)}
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
                  Reference SPL (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.referenceSplDb)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Reference SPL (dB)"
                data-testid="audio-fletcher-munson-contour-ref-spl-slider"
                min={60}
                max={100}
                step={1}
                value={[Math.round(config.referenceSplDb)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      referenceSplDb: value,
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
                  Listening SPL (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.listeningSplDb)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Listening SPL (dB)"
                data-testid="audio-fletcher-munson-contour-listen-spl-slider"
                min={45}
                max={95}
                step={1}
                value={[Math.round(config.listeningSplDb)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      listeningSplDb: value,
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
                  Contour Strength (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.contourStrength)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Contour Strength (%)"
                data-testid="audio-fletcher-munson-contour-strength-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.contourStrength)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      contourStrength: value,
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
                  Room Boundary Bass Trim (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.roomBoundaryTrimDb >= 0 ? '+' : ''}
                  {config.roomBoundaryTrimDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Room Boundary Bass Trim (dB)"
                data-testid="audio-fletcher-munson-contour-boundary-slider"
                min={-12}
                max={6}
                step={0.5}
                value={[config.roomBoundaryTrimDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      roomBoundaryTrimDb: value,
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
                  Tweeter Axis Tilt (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.tweeterTiltDb >= 0 ? '+' : ''}
                  {config.tweeterTiltDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Tweeter Axis Tilt (dB)"
                data-testid="audio-fletcher-munson-contour-tweeter-slider"
                min={-6}
                max={6}
                step={0.5}
                value={[config.tweeterTiltDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      tweeterTiltDb: value,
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
                  3 kHz Ear Presence (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.midPresenceDb >= 0 ? '+' : ''}
                  {config.midPresenceDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="3 kHz Ear Presence (dB)"
                data-testid="audio-fletcher-munson-contour-mid-slider"
                min={-4}
                max={4}
                step={0.5}
                value={[config.midPresenceDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      midPresenceDb: value,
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
                data-testid="audio-fletcher-munson-contour-mix-slider"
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
              label={`ΔSPL ${telemetry.splDeltaDb > 0 ? '-' : '+'}${Math.abs(telemetry.splDeltaDb).toFixed(0)} dB`}
            />
            <Badge
              variant={Math.abs(telemetry.lowContourGainDb) >= 0.5 ? 'info' : 'neutral'}
              label={`Low ${telemetry.lowContourGainDb >= 0 ? '+' : ''}${telemetry.lowContourGainDb.toFixed(1)} dB`}
            />
            <Badge
              variant={Math.abs(telemetry.highContourGainDb) >= 0.5 ? 'info' : 'neutral'}
              label={`High ${telemetry.highContourGainDb >= 0 ? '+' : ''}${telemetry.highContourGainDb.toFixed(1)} dB`}
            />
            <Badge
              variant={isActive ? 'success' : 'neutral'}
              label={`Headroom ${telemetry.estimatedHeadroomDb.toFixed(1)} dB`}
            />
          </HStack>

          <Text
            as="p"
            aria-live="polite"
            data-testid="audio-fletcher-munson-contour-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
