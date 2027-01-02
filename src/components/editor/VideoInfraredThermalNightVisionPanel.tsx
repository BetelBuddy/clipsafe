import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES,
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS,
  analyzeVideoInfraredThermalNightVisionTelemetry,
  createBypassVideoInfraredThermalNightVisionConfig,
  getVideoInfraredThermalNightVisionModeLabel,
  getVideoInfraredThermalNightVisionPresetById,
  isVideoInfraredThermalNightVisionBypassed,
  sanitizeVideoInfraredThermalNightVisionConfig,
  summarizeVideoInfraredThermalNightVisionConfig,
  type VideoInfraredThermalNightVisionConfig,
  type VideoInfraredThermalNightVisionMode,
  type VideoInfraredThermalNightVisionPresetId,
} from '@/lib/videoInfraredThermalNightVisionEngine';

export interface VideoInfraredThermalNightVisionPanelProps {
  onVideoInfraredThermalNightVisionChange?: (
    config: VideoInfraredThermalNightVisionConfig,
    summary: string,
  ) => void;
}

export function VideoInfraredThermalNightVisionPanel({
  onVideoInfraredThermalNightVisionChange,
}: VideoInfraredThermalNightVisionPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoInfraredThermalNightVisionPresetId | null>(null);
  const [config, setConfig] = useState<VideoInfraredThermalNightVisionConfig>(() =>
    createBypassVideoInfraredThermalNightVisionConfig(),
  );

  const summary = useMemo(
    () => summarizeVideoInfraredThermalNightVisionConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeVideoInfraredThermalNightVisionTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<VideoInfraredThermalNightVisionConfig>,
    presetId: VideoInfraredThermalNightVisionPresetId | null,
  ) => {
    const sanitized = sanitizeVideoInfraredThermalNightVisionConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoInfraredThermalNightVisionChange?.(
      sanitized,
      summarizeVideoInfraredThermalNightVisionConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoInfraredThermalNightVisionPresetId) => {
    const preset = getVideoInfraredThermalNightVisionPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoInfraredThermalNightVisionConfig(), null);
  };

  const isActive = !isVideoInfraredThermalNightVisionBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-infrared-thermal-night-vision-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-infrared-thermal-night-vision-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Infrared Thermal, P43 Night-Vision &amp; Dual-Band Matte
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-infrared-thermal-night-vision-reset"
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
            aria-label="Infrared Thermal & Night-Vision studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-infrared-thermal-night-vision-preset-${preset.id}`}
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
            aria-label="Infrared Thermal & Night-Vision operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES.map(
              (mode: VideoInfraredThermalNightVisionMode) => {
                const pressed = config.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'outline'}
                    data-testid={`video-infrared-thermal-night-vision-mode-${mode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode,
                          mix: Math.max(90, config.mix),
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoInfraredThermalNightVisionModeLabel(mode)}
                  </Button>
                );
              },
            )}
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Hotspot ${telemetry.hotspotPixelPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Thermal ${telemetry.averageThermalIndex.toFixed(1)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Phosphor ${telemetry.phosphorGlowEnergyPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Matte ${telemetry.matteCoveragePct.toFixed(1)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Thermal Gain (x)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.thermalGain.toFixed(2)}x
                </Text>
              </HStack>
              <Slider
                aria-label="Infrared Thermal Gain (x)"
                data-testid="video-infrared-thermal-night-vision-gain-slider"
                min={0.4}
                max={3.0}
                step={0.05}
                value={[config.thermalGain]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      thermalGain: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Temperature Offset (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.temperatureOffset >= 0 ? '+' : ''}
                  {Math.round(config.temperatureOffset)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Infrared Temperature Offset (%)"
                data-testid="video-infrared-thermal-night-vision-offset-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.temperatureOffset]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      temperatureOffset: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Phosphor Bloom (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.phosphorBloom)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Night-Vision Phosphor Bloom (%)"
                data-testid="video-infrared-thermal-night-vision-bloom-slider"
                min={0}
                max={100}
                step={1}
                value={[config.phosphorBloom]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      phosphorBloom: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Intensifier Tube Vignette (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.tubeVignette)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Night-Vision Tube Vignette (%)"
                data-testid="video-infrared-thermal-night-vision-vignette-slider"
                min={0}
                max={100}
                step={1}
                value={[config.tubeVignette]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      tubeVignette: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Scanline &amp; Phosphor Noise (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.scanlineNoise)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Scanline and Phosphor Noise (%)"
                data-testid="video-infrared-thermal-night-vision-noise-slider"
                min={0}
                max={100}
                step={1}
                value={[config.scanlineNoise]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      scanlineNoise: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Dual-Band Matte Threshold (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.matteThreshold)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Dual-Band Matte Threshold (%)"
                data-testid="video-infrared-thermal-night-vision-threshold-slider"
                min={10}
                max={95}
                step={1}
                value={[config.matteThreshold]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      matteThreshold: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Dual-Band Contrast (x)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.dualBandContrast.toFixed(2)}x
                </Text>
              </HStack>
              <Slider
                aria-label="Dual-Band Contrast (x)"
                data-testid="video-infrared-thermal-night-vision-contrast-slider"
                min={0.5}
                max={2.5}
                step={0.05}
                value={[config.dualBandContrast]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      dualBandContrast: value,
                      mix: Math.max(90, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Dry / Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.mix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Infrared Thermal & Night-Vision Dry/Wet Mix (%)"
                data-testid="video-infrared-thermal-night-vision-mix-slider"
                min={0}
                max={100}
                step={1}
                value={[config.mix]}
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

          <Text
            as="p"
            aria-live="polite"
            data-testid="video-infrared-thermal-night-vision-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
