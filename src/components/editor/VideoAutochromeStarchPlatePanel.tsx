import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_AUTOCHROME_STARCH_PLATE_MODES,
  VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS,
  analyzeVideoAutochromeStarchPlateTelemetry,
  createBypassVideoAutochromeStarchPlateConfig,
  getVideoAutochromeStarchPlateModeLabel,
  getVideoAutochromeStarchPlatePresetById,
  isVideoAutochromeStarchPlateBypassed,
  sanitizeVideoAutochromeStarchPlateConfig,
  summarizeVideoAutochromeStarchPlateConfig,
  type VideoAutochromeStarchPlateConfig,
  type VideoAutochromeStarchPlateMode,
  type VideoAutochromeStarchPlatePresetId,
} from '@/lib/videoAutochromeStarchPlateEngine';

export interface VideoAutochromeStarchPlatePanelProps {
  onVideoAutochromeStarchPlateChange?: (
    config: VideoAutochromeStarchPlateConfig,
    summary: string,
  ) => void;
}

export function VideoAutochromeStarchPlatePanel({
  onVideoAutochromeStarchPlateChange,
}: VideoAutochromeStarchPlatePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoAutochromeStarchPlatePresetId | null>(null);
  const [config, setConfig] = useState<VideoAutochromeStarchPlateConfig>(() =>
    createBypassVideoAutochromeStarchPlateConfig(),
  );

  const summary = useMemo(() => summarizeVideoAutochromeStarchPlateConfig(config), [config]);
  const telemetry = useMemo(
    () => analyzeVideoAutochromeStarchPlateTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<VideoAutochromeStarchPlateConfig>,
    presetId: VideoAutochromeStarchPlatePresetId | null,
  ) => {
    const sanitized = sanitizeVideoAutochromeStarchPlateConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoAutochromeStarchPlateChange?.(
      sanitized,
      summarizeVideoAutochromeStarchPlateConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoAutochromeStarchPlatePresetId) => {
    const preset = getVideoAutochromeStarchPlatePresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoAutochromeStarchPlateConfig(), null);
  };

  const isActive = !isVideoAutochromeStarchPlateBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-autochrome-starch-plate-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-autochrome-starch-plate-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Autochrome Lumière Starch-Grain &amp; Orthochromatic Plate
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-autochrome-starch-plate-reset"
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
            aria-label="Autochrome Lumière studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-autochrome-starch-plate-preset-${preset.id}`}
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
            aria-label="Autochrome Lumière optical modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_AUTOCHROME_STARCH_PLATE_MODES.map((mode: VideoAutochromeStarchPlateMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-autochrome-starch-plate-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        starchMosaicDensity: Math.max(55, config.starchMosaicDensity),
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoAutochromeStarchPlateModeLabel(mode)}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant={config.showMosaicSplit ? 'secondary' : 'outline'}
              data-testid="video-autochrome-starch-plate-split-toggle"
              aria-pressed={config.showMosaicSplit}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showMosaicSplit: !config.showMosaicSplit,
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Mosaic Split
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Mosaic ${telemetry.starchMosaicContrastIndex.toFixed(1)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Purity ${telemetry.chromaticPurity.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Ortho ${telemetry.orthochromaticLumaBalance.toFixed(2)}×`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`D-Max ${telemetry.effectiveOpticalDensity.toFixed(2)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Plate -${telemetry.plateVignetteStops.toFixed(2)} EV`}
            />
          </HStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Starch Mosaic Density
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.starchMosaicDensity)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Starch Mosaic Density"
              min={0}
              max={100}
              step={1}
              value={[config.starchMosaicDensity]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    starchMosaicDensity: val,
                    mix: Math.max(85, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Grain Clumping Scale
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {config.grainClumpScale.toFixed(2)} px
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Grain Clumping Scale"
              min={0.5}
              max={4.0}
              step={0.05}
              value={[config.grainClumpScale]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    grainClumpScale: val,
                    mix: Math.max(85, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Orthochromatic Red Rolloff
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.orthoRedRolloff)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Orthochromatic Red Rolloff"
              min={0}
              max={100}
              step={1}
              value={[config.orthoRedRolloff]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    orthoRedRolloff: val,
                    mix: Math.max(85, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Emulsion Silver-Density Curve
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.silverDensityCurve)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Emulsion Silver-Density Curve"
              min={0}
              max={100}
              step={1}
              value={[config.silverDensityCurve]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    silverDensityCurve: val,
                    mix: Math.max(85, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Glass-Plate Halation &amp; Vignette
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.plateHalationVignette)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Glass-Plate Halation Vignette"
              min={0}
              max={100}
              step={1}
              value={[config.plateHalationVignette]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    plateHalationVignette: val,
                    mix: Math.max(85, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Highlight Blooming
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.highlightBloom)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Highlight Blooming"
              min={0}
              max={100}
              step={1}
              value={[config.highlightBloom]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    highlightBloom: val,
                    mix: Math.max(85, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Dry / Wet Mix
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.mix)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Autochrome Plate Mix"
              min={0}
              max={100}
              step={1}
              value={[config.mix]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: val > 0,
                    mix: val,
                  },
                  null,
                )
              }
            />
          </VStack>

          <Text
            as="p"
            className="text-3xs font-mono text-muted-foreground"
            data-testid="video-autochrome-starch-plate-status"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
