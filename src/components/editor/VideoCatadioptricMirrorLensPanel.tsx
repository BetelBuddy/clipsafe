import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES,
  VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS,
  analyzeVideoCatadioptricMirrorLensTelemetry,
  createBypassVideoCatadioptricMirrorLensConfig,
  getVideoCatadioptricMirrorLensModeLabel,
  getVideoCatadioptricMirrorLensPresetById,
  isVideoCatadioptricMirrorLensBypassed,
  sanitizeVideoCatadioptricMirrorLensConfig,
  summarizeVideoCatadioptricMirrorLensConfig,
  type VideoCatadioptricMirrorLensConfig,
  type VideoCatadioptricMirrorLensMode,
  type VideoCatadioptricMirrorLensPresetId,
} from '@/lib/videoCatadioptricMirrorLensEngine';

export interface VideoCatadioptricMirrorLensPanelProps {
  onVideoCatadioptricMirrorLensChange?: (
    config: VideoCatadioptricMirrorLensConfig,
    summary: string,
  ) => void;
}

export function VideoCatadioptricMirrorLensPanel({
  onVideoCatadioptricMirrorLensChange,
}: VideoCatadioptricMirrorLensPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoCatadioptricMirrorLensPresetId | null>(null);
  const [config, setConfig] = useState<VideoCatadioptricMirrorLensConfig>(() =>
    createBypassVideoCatadioptricMirrorLensConfig(),
  );

  const summary = useMemo(() => summarizeVideoCatadioptricMirrorLensConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoCatadioptricMirrorLensTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoCatadioptricMirrorLensConfig>,
    presetId: VideoCatadioptricMirrorLensPresetId | null,
  ) => {
    const sanitized = sanitizeVideoCatadioptricMirrorLensConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoCatadioptricMirrorLensChange?.(
      sanitized,
      summarizeVideoCatadioptricMirrorLensConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoCatadioptricMirrorLensPresetId) => {
    const preset = getVideoCatadioptricMirrorLensPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoCatadioptricMirrorLensConfig(), null);
  };

  const isActive = !isVideoCatadioptricMirrorLensBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-catadioptric-mirror-lens-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-catadioptric-mirror-lens-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Optical Catadioptric Donut Bokeh &amp; Mirror Lens
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-catadioptric-mirror-lens-reset"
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
            aria-label="Catadioptric Mirror Lens studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-catadioptric-mirror-lens-preset-${preset.id}`}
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
            aria-label="Catadioptric Mirror Lens optical modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES.map((mode: VideoCatadioptricMirrorLensMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-catadioptric-mirror-lens-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        donutRadiusPx: Math.max(5.5, config.donutRadiusPx),
                        mix: Math.max(88, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoCatadioptricMirrorLensModeLabel(mode)}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant={config.showRingKernel ? 'secondary' : 'outline'}
              data-testid="video-catadioptric-mirror-lens-kernel-toggle"
              aria-pressed={config.showRingKernel}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showRingKernel: !config.showRingKernel,
                    donutRadiusPx: Math.max(5.5, config.donutRadiusPx),
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Ring Kernel
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Ring ${telemetry.effectiveRingRadiusPx.toFixed(1)} px`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Obst ${telemetry.obstructionPct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Falloff -${telemetry.vignetteStopLossEv.toFixed(2)} EV`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Tele ${telemetry.teleCompressionPct.toFixed(0)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Donut Bokeh Radius (px)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.donutRadiusPx.toFixed(1)} px
                </Text>
              </HStack>
              <Slider
                aria-label="Donut Bokeh Radius (px)"
                data-testid="video-catadioptric-mirror-lens-radius-slider"
                min={0}
                max={16}
                step={0.5}
                value={[config.donutRadiusPx]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      donutRadiusPx: value,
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
                  Mirror Obstruction (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.obstructionRatio)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Mirror Obstruction (%)"
                data-testid="video-catadioptric-mirror-lens-obstruction-slider"
                min={20}
                max={75}
                step={1}
                value={[config.obstructionRatio]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      obstructionRatio: value,
                      donutRadiusPx: Math.max(5.5, config.donutRadiusPx),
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
                  Highlight Threshold (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.highlightThreshold)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Highlight Threshold (%)"
                data-testid="video-catadioptric-mirror-lens-threshold-slider"
                min={35}
                max={95}
                step={1}
                value={[config.highlightThreshold]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      highlightThreshold: value,
                      donutRadiusPx: Math.max(5.5, config.donutRadiusPx),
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
                  Mirror Vignette (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.vignetteStrength)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Mirror Vignette (%)"
                data-testid="video-catadioptric-mirror-lens-vignette-slider"
                min={0}
                max={100}
                step={1}
                value={[config.vignetteStrength]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      vignetteStrength: value,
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
                  Telephoto Compression (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.telephotoCompression)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Telephoto Compression (%)"
                data-testid="video-catadioptric-mirror-lens-compression-slider"
                min={0}
                max={100}
                step={1}
                value={[config.telephotoCompression]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      telephotoCompression: value,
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
                  Warm / Cool Flare Balance
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.flareBalance > 0
                    ? `+${Math.round(config.flareBalance)}`
                    : Math.round(config.flareBalance)}
                </Text>
              </HStack>
              <Slider
                aria-label="Warm / Cool Flare Balance"
                data-testid="video-catadioptric-mirror-lens-flare-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.flareBalance]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      flareBalance: value,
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
                aria-label="Catadioptric Dry / Wet Mix (%)"
                data-testid="video-catadioptric-mirror-lens-mix-slider"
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
            data-testid="video-catadioptric-mirror-lens-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
