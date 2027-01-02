import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_STARBURST_APERTURE_GLARE_MODES,
  VIDEO_STARBURST_APERTURE_GLARE_PRESETS,
  VIDEO_STARBURST_BLADE_COUNTS,
  createBypassVideoStarburstApertureGlareConfig,
  getVideoStarburstApertureGlareModeLabel,
  getVideoStarburstApertureGlarePresetById,
  isVideoStarburstApertureGlareBypassed,
  sanitizeVideoStarburstApertureGlareConfig,
  summarizeVideoStarburstApertureGlareConfig,
  type VideoStarburstApertureGlareConfig,
  type VideoStarburstApertureGlareMode,
  type VideoStarburstApertureGlarePresetId,
  type VideoStarburstBladeCount,
} from '@/lib/videoStarburstApertureGlareEngine';

export interface VideoStarburstApertureGlarePanelProps {
  onVideoStarburstApertureGlareChange?: (
    config: VideoStarburstApertureGlareConfig,
    summary: string,
  ) => void;
}

export function VideoStarburstApertureGlarePanel({
  onVideoStarburstApertureGlareChange,
}: VideoStarburstApertureGlarePanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [activePresetId, setActivePresetId] = useState<VideoStarburstApertureGlarePresetId | null>(
    null,
  );
  const [config, setConfig] = useState<VideoStarburstApertureGlareConfig>(() =>
    createBypassVideoStarburstApertureGlareConfig(),
  );

  const summary = useMemo(() => summarizeVideoStarburstApertureGlareConfig(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoStarburstApertureGlareConfig>,
    presetId: VideoStarburstApertureGlarePresetId | null,
  ) => {
    const sanitized = sanitizeVideoStarburstApertureGlareConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoStarburstApertureGlareChange?.(
      sanitized,
      summarizeVideoStarburstApertureGlareConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoStarburstApertureGlarePresetId) => {
    const preset = getVideoStarburstApertureGlarePresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoStarburstApertureGlareConfig(), null);
  };

  const isActive = !isVideoStarburstApertureGlareBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-starburst-aperture-glare-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-starburst-aperture-glare-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Cinema Starburst &amp; Aperture Glare
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-starburst-aperture-glare-reset"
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
            aria-label="Cinema Starburst Aperture Glare studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_STARBURST_APERTURE_GLARE_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-starburst-aperture-glare-preset-${preset.id}`}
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
            aria-label="Cinema Starburst Aperture Glare operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_STARBURST_APERTURE_GLARE_MODES.map(
              (starMode: VideoStarburstApertureGlareMode) => {
                const pressed = config.mode === starMode;
                return (
                  <Button
                    key={starMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`video-starburst-aperture-glare-mode-${starMode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode: starMode,
                          intensity: config.intensity > 0 ? config.intensity : 65,
                          mix: config.mix > 0 ? config.mix : 85,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoStarburstApertureGlareModeLabel(starMode)}
                  </Button>
                );
              },
            )}
          </HStack>

          <HStack
            role="group"
            aria-label="Aperture iris blade count"
            align="center"
            wrap="wrap"
            gap={1}
          >
            <Text as="span" className="text-3xs text-muted-foreground">
              Blades:
            </Text>
            {VIDEO_STARBURST_BLADE_COUNTS.map((blades: VideoStarburstBladeCount) => {
              const pressed = config.bladeCount === blades;
              return (
                <Button
                  key={blades}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-starburst-aperture-glare-blades-${blades}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        bladeCount: blades,
                        intensity: config.intensity > 0 ? config.intensity : 65,
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {blades}-Blade
                </Button>
              );
            })}
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Highlight Threshold
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.threshold * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Starburst Highlight Threshold (%)"
                data-testid="video-starburst-aperture-glare-threshold-slider"
                min={40}
                max={98}
                step={1}
                value={[Math.round(config.threshold * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      threshold: value / 100,
                      intensity: config.intensity > 0 ? config.intensity : 65,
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
                  Glare Intensity (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.intensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Starburst Glare Intensity (%)"
                data-testid="video-starburst-aperture-glare-intensity-slider"
                min={0}
                max={100}
                step={1}
                value={[config.intensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0,
                      intensity: value,
                      mix: value > 0 && config.mix <= 0 ? 85 : config.mix,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Ray Length (px)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.rayLength}px
                </Text>
              </HStack>
              <Slider
                aria-label="Diffraction Ray Length (px)"
                data-testid="video-starburst-aperture-glare-raylength-slider"
                min={4}
                max={48}
                step={1}
                value={[config.rayLength]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      rayLength: value,
                      intensity: config.intensity > 0 ? config.intensity : 65,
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
                  Aperture Rotation (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.rotationDeg.toFixed(1)}°
                </Text>
              </HStack>
              <Slider
                aria-label="Aperture Rotation Angle (degrees)"
                data-testid="video-starburst-aperture-glare-rotation-slider"
                min={0}
                max={90}
                step={1}
                value={[config.rotationDeg]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      rotationDeg: value,
                      intensity: config.intensity > 0 ? config.intensity : 65,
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
                  Chromatic Spread (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.chromaticSpread)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Spectral Chromatic Spread (%)"
                data-testid="video-starburst-aperture-glare-chromatic-slider"
                min={0}
                max={100}
                step={1}
                value={[config.chromaticSpread]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      chromaticSpread: value,
                      intensity: config.intensity > 0 ? config.intensity : 65,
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
                  Optical Warmth
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.warmth > 0 ? '+' : ''}
                  {Math.round(config.warmth)}
                </Text>
              </HStack>
              <Slider
                aria-label="Optical Tint Warmth"
                data-testid="video-starburst-aperture-glare-warmth-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.warmth]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      warmth: value,
                      intensity: config.intensity > 0 ? config.intensity : 65,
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
                  Dry/Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.mix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Starburst Glare Dry/Wet Mix (%)"
                data-testid="video-starburst-aperture-glare-mix-slider"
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
                      intensity: value > 0 && config.intensity <= 0 ? 65 : config.intensity,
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
            data-testid="video-starburst-aperture-glare-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
