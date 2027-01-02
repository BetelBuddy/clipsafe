import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES,
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS,
  analyzeVideoPetzvalSwirlAstigmatismTelemetry,
  createBypassVideoPetzvalSwirlAstigmatismConfig,
  getVideoPetzvalSwirlAstigmatismModeLabel,
  getVideoPetzvalSwirlAstigmatismPresetById,
  isVideoPetzvalSwirlAstigmatismBypassed,
  sanitizeVideoPetzvalSwirlAstigmatismConfig,
  summarizeVideoPetzvalSwirlAstigmatismConfig,
  type VideoPetzvalSwirlAstigmatismConfig,
  type VideoPetzvalSwirlAstigmatismMode,
  type VideoPetzvalSwirlAstigmatismPresetId,
} from '@/lib/videoPetzvalSwirlAstigmatismEngine';

export interface VideoPetzvalSwirlAstigmatismPanelProps {
  onVideoPetzvalSwirlAstigmatismChange?: (
    config: VideoPetzvalSwirlAstigmatismConfig,
    summary: string,
  ) => void;
}

export function VideoPetzvalSwirlAstigmatismPanel({
  onVideoPetzvalSwirlAstigmatismChange,
}: VideoPetzvalSwirlAstigmatismPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoPetzvalSwirlAstigmatismPresetId | null>(null);
  const [config, setConfig] = useState<VideoPetzvalSwirlAstigmatismConfig>(() =>
    createBypassVideoPetzvalSwirlAstigmatismConfig(),
  );

  const summary = useMemo(() => summarizeVideoPetzvalSwirlAstigmatismConfig(config), [config]);
  const telemetry = useMemo(
    () => analyzeVideoPetzvalSwirlAstigmatismTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<VideoPetzvalSwirlAstigmatismConfig>,
    presetId: VideoPetzvalSwirlAstigmatismPresetId | null,
  ) => {
    const sanitized = sanitizeVideoPetzvalSwirlAstigmatismConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoPetzvalSwirlAstigmatismChange?.(
      sanitized,
      summarizeVideoPetzvalSwirlAstigmatismConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoPetzvalSwirlAstigmatismPresetId) => {
    const preset = getVideoPetzvalSwirlAstigmatismPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoPetzvalSwirlAstigmatismConfig(), null);
  };

  const isActive = !isVideoPetzvalSwirlAstigmatismBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-petzval-swirl-astigmatism-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-petzval-swirl-astigmatism-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Petzval Swirl Field-Curvature &amp; Brass Astigmatism
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-petzval-swirl-astigmatism-reset"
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
            aria-label="Petzval Swirl studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-petzval-swirl-astigmatism-preset-${preset.id}`}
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
            aria-label="Petzval Swirl optical modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES.map((mode: VideoPetzvalSwirlAstigmatismMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-petzval-swirl-astigmatism-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        swirlStrength: Math.max(55, config.swirlStrength),
                        fieldCurvature: Math.max(45, config.fieldCurvature),
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoPetzvalSwirlAstigmatismModeLabel(mode)}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant={config.showSweetSpotMask ? 'secondary' : 'outline'}
              data-testid="video-petzval-swirl-astigmatism-mask-toggle"
              aria-pressed={config.showSweetSpotMask}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showSweetSpotMask: !config.showSweetSpotMask,
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Sweet-Spot Mask
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Swirl ${telemetry.tangentialSwirlIndex.toFixed(1)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Curv ${telemetry.fieldCurvatureDiopters.toFixed(2)} D`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Sweet ${telemetry.sweetSpotCoveragePct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Chroma ${telemetry.chromaticDispersionPx.toFixed(2)} px`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Vig -${telemetry.opticalVignetteStops.toFixed(2)} EV`}
            />
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1}>
            <HStack align="center" justify="between" gap={2}>
              <Text as="span" className="text-3xs text-muted-foreground">
                Tangential Swirl Strength
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.swirlStrength)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Petzval Tangential Swirl Strength"
              min={0}
              max={100}
              step={1}
              value={[config.swirlStrength]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    swirlStrength: val,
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
                Petzval Field Curvature
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.fieldCurvature)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Petzval Field Curvature"
              min={0}
              max={100}
              step={1}
              value={[config.fieldCurvature]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    fieldCurvature: val,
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
                Sweet-Spot Radius
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.sweetSpotRadius)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Petzval Sweet-Spot Radius"
              min={15}
              max={75}
              step={1}
              value={[config.sweetSpotRadius]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    sweetSpotRadius: val,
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
                Brass Chromatic Fringing
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.chromaticFringing)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Brass Lens Chromatic Fringing"
              min={0}
              max={100}
              step={1}
              value={[config.chromaticFringing]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    chromaticFringing: val,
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
                Uncoated Brass Flare Tint
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.brassFlareTint)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Uncoated Brass Flare Tint"
              min={0}
              max={100}
              step={1}
              value={[config.brassFlareTint]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    brassFlareTint: val,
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
                Optical Barrel Vignette
              </Text>
              <Text as="span" className="text-3xs font-mono text-muted-foreground">
                {Math.round(config.opticalVignette)}%
              </Text>
            </HStack>
            <Slider
              aria-label="Petzval Optical Barrel Vignette"
              min={0}
              max={100}
              step={1}
              value={[config.opticalVignette]}
              onValueChange={([val]) =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    opticalVignette: val,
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
              aria-label="Petzval Swirl Astigmatism Mix"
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
            data-testid="video-petzval-swirl-astigmatism-status"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
