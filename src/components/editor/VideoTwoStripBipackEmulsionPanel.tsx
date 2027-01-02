import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_TWO_STRIP_BIPACK_MODES,
  VIDEO_TWO_STRIP_BIPACK_PRESETS,
  analyzeVideoTwoStripBipackTelemetry,
  createBypassVideoTwoStripBipackConfig,
  getVideoTwoStripBipackModeLabel,
  getVideoTwoStripBipackPresetById,
  isVideoTwoStripBipackBypassed,
  sanitizeVideoTwoStripBipackConfig,
  summarizeVideoTwoStripBipackConfig,
  type VideoTwoStripBipackConfig,
  type VideoTwoStripBipackMode,
  type VideoTwoStripBipackPresetId,
} from '@/lib/videoTwoStripBipackEmulsionEngine';

export interface VideoTwoStripBipackEmulsionPanelProps {
  onVideoTwoStripBipackChange?: (config: VideoTwoStripBipackConfig, summary: string) => void;
}

export function VideoTwoStripBipackEmulsionPanel({
  onVideoTwoStripBipackChange,
}: VideoTwoStripBipackEmulsionPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<VideoTwoStripBipackPresetId | null>(null);
  const [config, setConfig] = useState<VideoTwoStripBipackConfig>(() =>
    createBypassVideoTwoStripBipackConfig(),
  );

  const summary = useMemo(() => summarizeVideoTwoStripBipackConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoTwoStripBipackTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoTwoStripBipackConfig>,
    presetId: VideoTwoStripBipackPresetId | null,
  ) => {
    const sanitized = sanitizeVideoTwoStripBipackConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoTwoStripBipackChange?.(sanitized, summarizeVideoTwoStripBipackConfig(sanitized));
  };

  const handleSelectPreset = (presetId: VideoTwoStripBipackPresetId) => {
    const preset = getVideoTwoStripBipackPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoTwoStripBipackConfig(), null);
  };

  const isActive = !isVideoTwoStripBipackBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-two-strip-bipack-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-two-strip-bipack-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Two-Strip Bi-Pack Red-Cyan Emulsion &amp; Silver-Halide Density
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-two-strip-bipack-reset"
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
            aria-label="Two-Strip Bi-Pack studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_TWO_STRIP_BIPACK_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-two-strip-bipack-preset-${preset.id}`}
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
            aria-label="Two-Strip Bi-Pack optical modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_TWO_STRIP_BIPACK_MODES.map((mode: VideoTwoStripBipackMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-two-strip-bipack-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        dyeDensity: Math.max(55, config.dyeDensity),
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoTwoStripBipackModeLabel(mode)}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant={config.showRecordSplit ? 'secondary' : 'outline'}
              data-testid="video-two-strip-bipack-split-toggle"
              aria-pressed={config.showRecordSplit}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showRecordSplit: !config.showRecordSplit,
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Record Split
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Dye Sep ${telemetry.dyeSeparationIndex.toFixed(1)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`D-Max ${telemetry.silverHalideDMax.toFixed(2)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Balance ${telemetry.warmCoolShiftK >= 0 ? '+' : ''}${telemetry.warmCoolShiftK}K`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Bleed ${telemetry.dyeBleedRadiusPx.toFixed(2)}px`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Gate -${telemetry.gateVignetteStops.toFixed(2)} EV`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Red-Cyan Dye Density (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.dyeDensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Red-Cyan Dye Density (%)"
                data-testid="video-two-strip-bipack-dye-slider"
                min={0}
                max={100}
                step={1}
                value={[config.dyeDensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      dyeDensity: value,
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
                  Silver-Halide Density (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.silverHalideDensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Silver-Halide Density (%)"
                data-testid="video-two-strip-bipack-silver-slider"
                min={0}
                max={100}
                step={1}
                value={[config.silverHalideDensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      silverHalideDensity: value,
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
                  Warm / Cool Balance
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.warmCoolBalance >= 0 ? '+' : ''}
                  {Math.round(config.warmCoolBalance)}
                </Text>
              </HStack>
              <Slider
                aria-label="Warm / Cool Balance"
                data-testid="video-two-strip-bipack-balance-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.warmCoolBalance]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      warmCoolBalance: value,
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
                  Dye-Bleed Softness (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.dyeBleedSoftness)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Dye-Bleed Softness (%)"
                data-testid="video-two-strip-bipack-bleed-slider"
                min={0}
                max={100}
                step={1}
                value={[config.dyeBleedSoftness]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      dyeBleedSoftness: value,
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
                  Optical Gate Vignette (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.gateVignette)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Optical Gate Vignette (%)"
                data-testid="video-two-strip-bipack-vignette-slider"
                min={0}
                max={100}
                step={1}
                value={[config.gateVignette]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      gateVignette: value,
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
                  Emulsion Grain (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.emulsionGrain)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Emulsion Grain (%)"
                data-testid="video-two-strip-bipack-grain-slider"
                min={0}
                max={100}
                step={1}
                value={[config.emulsionGrain]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      emulsionGrain: value,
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
                aria-label="Dry / Wet Mix (%)"
                data-testid="video-two-strip-bipack-mix-slider"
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
            data-testid="video-two-strip-bipack-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
