import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES,
  VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS,
  analyzeVideoAnaglyphDepthParallaxTelemetry,
  createBypassVideoAnaglyphDepthParallaxConfig,
  getVideoAnaglyphDepthParallaxModeLabel,
  getVideoAnaglyphDepthParallaxPresetById,
  isVideoAnaglyphDepthParallaxBypassed,
  sanitizeVideoAnaglyphDepthParallaxConfig,
  summarizeVideoAnaglyphDepthParallaxConfig,
  type VideoAnaglyphDepthParallaxConfig,
  type VideoAnaglyphDepthParallaxMode,
  type VideoAnaglyphDepthParallaxPresetId,
} from '@/lib/videoAnaglyphDepthParallaxEngine';

export interface VideoAnaglyphDepthParallaxPanelProps {
  onVideoAnaglyphDepthParallaxChange?: (
    config: VideoAnaglyphDepthParallaxConfig,
    summary: string,
  ) => void;
}

export function VideoAnaglyphDepthParallaxPanel({
  onVideoAnaglyphDepthParallaxChange,
}: VideoAnaglyphDepthParallaxPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<VideoAnaglyphDepthParallaxPresetId | null>(
    null,
  );
  const [config, setConfig] = useState<VideoAnaglyphDepthParallaxConfig>(() =>
    createBypassVideoAnaglyphDepthParallaxConfig(),
  );

  const summary = useMemo(() => summarizeVideoAnaglyphDepthParallaxConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoAnaglyphDepthParallaxTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoAnaglyphDepthParallaxConfig>,
    presetId: VideoAnaglyphDepthParallaxPresetId | null,
  ) => {
    const sanitized = sanitizeVideoAnaglyphDepthParallaxConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoAnaglyphDepthParallaxChange?.(
      sanitized,
      summarizeVideoAnaglyphDepthParallaxConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoAnaglyphDepthParallaxPresetId) => {
    const preset = getVideoAnaglyphDepthParallaxPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoAnaglyphDepthParallaxConfig(), null);
  };

  const isActive = !isVideoAnaglyphDepthParallaxBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-anaglyph-depth-parallax-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-anaglyph-depth-parallax-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Optical Stereo Anaglyph 3D Depth &amp; Lenticular Parallax
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-anaglyph-depth-parallax-reset"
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
            aria-label="Stereo Anaglyph 3D studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-anaglyph-depth-parallax-preset-${preset.id}`}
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
            aria-label="Stereo Anaglyph 3D projection modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES.map((mode: VideoAnaglyphDepthParallaxMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-anaglyph-depth-parallax-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        parallaxPx: Math.max(6, config.parallaxPx),
                        mix: Math.max(90, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoAnaglyphDepthParallaxModeLabel(mode)}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant={config.showDepthMap ? 'secondary' : 'outline'}
              data-testid="video-anaglyph-depth-parallax-depth-map-toggle"
              aria-pressed={config.showDepthMap}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showDepthMap: !config.showDepthMap,
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Depth Map
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Disparity ${telemetry.maxDisparityPx.toFixed(1)} px`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Plane ${telemetry.zeroParallaxPlanePct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Ghost -${telemetry.ghostMarginDb.toFixed(1)} dB`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Window ${telemetry.stereoWindowPct.toFixed(0)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Stereo Parallax (px)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.parallaxPx.toFixed(0)} px
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Parallax (px)"
                data-testid="video-anaglyph-depth-parallax-px-slider"
                min={0}
                max={24}
                step={1}
                value={[config.parallaxPx]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      parallaxPx: value,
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
                  Convergence Plane (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.convergencePlane)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Convergence Plane (%)"
                data-testid="video-anaglyph-depth-parallax-convergence-slider"
                min={0}
                max={100}
                step={1}
                value={[config.convergencePlane]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      convergencePlane: value,
                      parallaxPx: Math.max(6, config.parallaxPx),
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
                  Depth Contrast (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.depthContrast)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Depth Contrast (%)"
                data-testid="video-anaglyph-depth-parallax-contrast-slider"
                min={0}
                max={100}
                step={1}
                value={[config.depthContrast]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      depthContrast: value,
                      parallaxPx: Math.max(6, config.parallaxPx),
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
                  Ghost Suppression (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.ghostSuppression)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Anaglyph Ghost Suppression (%)"
                data-testid="video-anaglyph-depth-parallax-ghost-slider"
                min={0}
                max={100}
                step={1}
                value={[config.ghostSuppression]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      ghostSuppression: value,
                      parallaxPx: Math.max(6, config.parallaxPx),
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
                  Chromatic Balance
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.chromaticBalance > 0 ? `+${Math.round(config.chromaticBalance)}` : Math.round(config.chromaticBalance)}
                </Text>
              </HStack>
              <Slider
                aria-label="Anaglyph Chromatic Balance"
                data-testid="video-anaglyph-depth-parallax-chroma-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.chromaticBalance]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      chromaticBalance: value,
                      parallaxPx: Math.max(6, config.parallaxPx),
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
                  Edge Safety Crop (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.edgeSafetyCrop)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Edge Safety Crop (%)"
                data-testid="video-anaglyph-depth-parallax-edge-slider"
                min={0}
                max={100}
                step={1}
                value={[config.edgeSafetyCrop]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      edgeSafetyCrop: value,
                      parallaxPx: Math.max(6, config.parallaxPx),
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
                aria-label="Anaglyph Dry / Wet Mix (%)"
                data-testid="video-anaglyph-depth-parallax-mix-slider"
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
            data-testid="video-anaglyph-depth-parallax-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
