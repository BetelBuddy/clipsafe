import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES,
  VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS,
  analyzeVideoDaguerreotypeSilverPlateTelemetry,
  createBypassVideoDaguerreotypeSilverPlateConfig,
  getVideoDaguerreotypeSilverPlateModeLabel,
  getVideoDaguerreotypeSilverPlatePresetById,
  isVideoDaguerreotypeSilverPlateBypassed,
  sanitizeVideoDaguerreotypeSilverPlateConfig,
  summarizeVideoDaguerreotypeSilverPlateConfig,
  type VideoDaguerreotypeSilverPlateConfig,
  type VideoDaguerreotypeSilverPlateMode,
  type VideoDaguerreotypeSilverPlatePresetId,
} from '@/lib/videoDaguerreotypeSilverPlateEngine';

export interface VideoDaguerreotypeSilverPlatePanelProps {
  onVideoDaguerreotypeSilverPlateChange?: (
    config: VideoDaguerreotypeSilverPlateConfig,
    summary: string,
  ) => void;
}

export function VideoDaguerreotypeSilverPlatePanel({
  onVideoDaguerreotypeSilverPlateChange,
}: VideoDaguerreotypeSilverPlatePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoDaguerreotypeSilverPlatePresetId | null>(null);
  const [config, setConfig] = useState<VideoDaguerreotypeSilverPlateConfig>(() =>
    createBypassVideoDaguerreotypeSilverPlateConfig(),
  );

  const summary = useMemo(
    () => summarizeVideoDaguerreotypeSilverPlateConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeVideoDaguerreotypeSilverPlateTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<VideoDaguerreotypeSilverPlateConfig>,
    presetId: VideoDaguerreotypeSilverPlatePresetId | null,
  ) => {
    const sanitized = sanitizeVideoDaguerreotypeSilverPlateConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoDaguerreotypeSilverPlateChange?.(
      sanitized,
      summarizeVideoDaguerreotypeSilverPlateConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoDaguerreotypeSilverPlatePresetId) => {
    const preset = getVideoDaguerreotypeSilverPlatePresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoDaguerreotypeSilverPlateConfig(), null);
  };

  const isActive = !isVideoDaguerreotypeSilverPlateBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-daguerreotype-silver-plate-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-daguerreotype-silver-plate-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Daguerreotype Silvered Copper Plate &amp; Specular Shift
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-daguerreotype-silver-plate-reset"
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
            aria-label="Daguerreotype Silver Plate studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-daguerreotype-silver-plate-preset-${preset.id}`}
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
            aria-label="Daguerreotype Silver Plate optical modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES.map(
              (mode: VideoDaguerreotypeSilverPlateMode) => {
                const pressed = config.mode === mode;
                return (
                  <Button
                    key={mode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'outline'}
                    data-testid={`video-daguerreotype-silver-plate-mode-${mode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode,
                          silverReflectivity: Math.max(60, config.silverReflectivity),
                          orthoBlueWeight: Math.max(55, config.orthoBlueWeight),
                          mix: Math.max(90, config.mix),
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getVideoDaguerreotypeSilverPlateModeLabel(mode)}
                  </Button>
                );
              },
            )}
            <Button
              type="button"
              size="sm"
              variant={config.showSpecularMap ? 'secondary' : 'outline'}
              data-testid="video-daguerreotype-silver-plate-map-toggle"
              aria-pressed={config.showSpecularMap}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showSpecularMap: !config.showSpecularMap,
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Specular Map
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Silver ${telemetry.silverReflectivityIndex.toFixed(1)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Inv ${telemetry.specularInversionPct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Ortho -${telemetry.orthoBlueShiftNm.toFixed(0)} nm`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Buff ${telemetry.buffingDensityLpm.toFixed(0)} lpm`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Copper -${telemetry.copperTarnishStops.toFixed(2)} EV`}
            />
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Silver Mercury Reflectivity
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.silverReflectivity)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Daguerreotype Silver Mercury Reflectivity"
              min={0}
              max={100}
              step={1}
              value={[config.silverReflectivity]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    silverReflectivity: val,
                    mix: Math.max(90, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Specular Angle-Shift Inversion
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {config.specularAngleShift > 0 ? '+' : ''}
                {Math.round(config.specularAngleShift)}°
              </Text>
            </HStack>
            <Slider
              aria-label="Daguerreotype Specular Angle-Shift Inversion"
              min={-100}
              max={100}
              step={1}
              value={[config.specularAngleShift]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    specularAngleShift: val,
                    mix: Math.max(90, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Orthochromatic Blue Weight
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.orthoBlueWeight)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Daguerreotype Orthochromatic Blue Weight"
              min={0}
              max={100}
              step={1}
              value={[config.orthoBlueWeight]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    orthoBlueWeight: val,
                    mix: Math.max(90, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Fine Buffing Micro-Striations
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.buffingStriations)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Daguerreotype Fine Buffing Micro-Striations"
              min={0}
              max={100}
              step={1}
              value={[config.buffingStriations]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    buffingStriations: val,
                    mix: Math.max(90, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Copper-Plate Edge Tarnish
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.copperEdgeTarnish)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Daguerreotype Copper-Plate Edge Tarnish"
              min={0}
              max={100}
              step={1}
              value={[config.copperEdgeTarnish]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    copperEdgeTarnish: val,
                    mix: Math.max(90, config.mix),
                  },
                  null,
                )
              }
            />
          </VStack>

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Highlight Amalgam Halation
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.highlightHalation)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Daguerreotype Highlight Amalgam Halation"
              min={0}
              max={100}
              step={1}
              value={[config.highlightHalation]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    highlightHalation: val,
                    mix: Math.max(90, config.mix),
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
              aria-label="Daguerreotype Silver Plate Mix"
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
            data-testid="video-daguerreotype-silver-plate-status"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
