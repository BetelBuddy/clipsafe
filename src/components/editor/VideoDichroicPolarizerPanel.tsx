import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_DICHROIC_POLARIZER_MODES,
  VIDEO_DICHROIC_POLARIZER_PRESETS,
  analyzeVideoDichroicPolarizerTelemetry,
  createBypassVideoDichroicPolarizerConfig,
  getVideoDichroicPolarizerModeLabel,
  getVideoDichroicPolarizerPresetById,
  isVideoDichroicPolarizerBypassed,
  sanitizeVideoDichroicPolarizerConfig,
  summarizeVideoDichroicPolarizerConfig,
  type VideoDichroicPolarizerConfig,
  type VideoDichroicPolarizerMode,
  type VideoDichroicPolarizerPresetId,
} from '@/lib/videoDichroicPolarizerEngine';

export interface VideoDichroicPolarizerPanelProps {
  onVideoDichroicPolarizerChange?: (
    config: VideoDichroicPolarizerConfig,
    summary: string,
  ) => void;
}

export function VideoDichroicPolarizerPanel({
  onVideoDichroicPolarizerChange,
}: VideoDichroicPolarizerPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<VideoDichroicPolarizerPresetId | null>(null);
  const [config, setConfig] = useState<VideoDichroicPolarizerConfig>(() =>
    createBypassVideoDichroicPolarizerConfig(),
  );

  const summary = useMemo(() => summarizeVideoDichroicPolarizerConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoDichroicPolarizerTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoDichroicPolarizerConfig>,
    presetId: VideoDichroicPolarizerPresetId | null,
  ) => {
    const sanitized = sanitizeVideoDichroicPolarizerConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoDichroicPolarizerChange?.(
      sanitized,
      summarizeVideoDichroicPolarizerConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoDichroicPolarizerPresetId) => {
    const preset = getVideoDichroicPolarizerPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoDichroicPolarizerConfig(), null);
  };

  const isActive = !isVideoDichroicPolarizerBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-dichroic-polarizer-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-dichroic-polarizer-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Optical Dichroic Polarizer, Glare Cut &amp; Sky-Foliage Contrast
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-dichroic-polarizer-reset"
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
            aria-label="Optical Dichroic Polarizer studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_DICHROIC_POLARIZER_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-dichroic-polarizer-preset-${preset.id}`}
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
            aria-label="Dichroic polarizer filter modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_DICHROIC_POLARIZER_MODES.map((mode: VideoDichroicPolarizerMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-dichroic-polarizer-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        rotationDeg: config.rotationDeg === 0 ? 80 : config.rotationDeg,
                        glareCut: Math.max(50, config.glareCut),
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoDichroicPolarizerModeLabel(mode)}
                </Button>
              );
            })}
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Malus ${telemetry.polarizationEfficiencyPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Glare -${telemetry.glareSuppressionDb.toFixed(2)} dB`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Sky -${telemetry.skyDepthEv.toFixed(2)} EV`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Foliage ${telemetry.foliageSeparationPct.toFixed(1)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Polarizer Rotation (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.rotationDeg)}°
                </Text>
              </HStack>
              <Slider
                aria-label="Dichroic Polarizer Rotation (°)"
                data-testid="video-dichroic-polarizer-rotation-slider"
                min={0}
                max={180}
                step={1}
                value={[config.rotationDeg]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      rotationDeg: value,
                      mix: Math.max(85, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Specular Glare Cut (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.glareCut)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Dichroic Specular Glare Cut (%)"
                data-testid="video-dichroic-polarizer-glare-slider"
                min={0}
                max={100}
                step={1}
                value={[config.glareCut]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      glareCut: value,
                      mix: Math.max(85, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Rayleigh Sky Deepening (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.skyDeepening)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Dichroic Rayleigh Sky Deepening (%)"
                data-testid="video-dichroic-polarizer-sky-slider"
                min={0}
                max={100}
                step={1}
                value={[config.skyDeepening]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      skyDeepening: value,
                      mix: Math.max(85, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Foliage Chlorophyll Contrast (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.foliageContrast)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Dichroic Foliage Chlorophyll Contrast (%)"
                data-testid="video-dichroic-polarizer-foliage-slider"
                min={0}
                max={100}
                step={1}
                value={[config.foliageContrast]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      foliageContrast: value,
                      mix: Math.max(85, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Optical Density Compensation (EV)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.opticalDensityEv >= 0 ? '+' : ''}
                  {config.opticalDensityEv.toFixed(2)} EV
                </Text>
              </HStack>
              <Slider
                aria-label="Dichroic Optical Density Compensation (EV)"
                data-testid="video-dichroic-polarizer-exposure-slider"
                min={-2.5}
                max={1.0}
                step={0.05}
                value={[config.opticalDensityEv]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      opticalDensityEv: value,
                      mix: Math.max(85, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Highlight Rolloff (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.highlightRolloff)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Dichroic Highlight Rolloff (%)"
                data-testid="video-dichroic-polarizer-rolloff-slider"
                min={0}
                max={100}
                step={1}
                value={[config.highlightRolloff]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      highlightRolloff: value,
                      mix: Math.max(85, config.mix),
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
                aria-label="Dichroic Dry / Wet Mix (%)"
                data-testid="video-dichroic-polarizer-mix-slider"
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
            color="secondary"
            aria-live="polite"
            data-testid="video-dichroic-polarizer-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
