import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_BICOLOR_GEL_LIGHTING_MODES,
  VIDEO_BICOLOR_GEL_LIGHTING_PRESETS,
  analyzeVideoBiColorGelLightingTelemetry,
  createBypassVideoBiColorGelLightingConfig,
  getVideoBiColorGelLightingModeLabel,
  getVideoBiColorGelLightingPresetById,
  isVideoBiColorGelLightingBypassed,
  sanitizeVideoBiColorGelLightingConfig,
  summarizeVideoBiColorGelLightingConfig,
  type VideoBiColorGelLightingConfig,
  type VideoBiColorGelLightingMode,
  type VideoBiColorGelLightingPresetId,
} from '@/lib/videoBiColorGelLightingEngine';

export interface VideoBiColorGelLightingPanelProps {
  onVideoBiColorGelLightingChange?: (
    config: VideoBiColorGelLightingConfig,
    summary: string,
  ) => void;
}

export function VideoBiColorGelLightingPanel({
  onVideoBiColorGelLightingChange,
}: VideoBiColorGelLightingPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<VideoBiColorGelLightingPresetId | null>(
    null,
  );
  const [config, setConfig] = useState<VideoBiColorGelLightingConfig>(() =>
    createBypassVideoBiColorGelLightingConfig(),
  );

  const summary = useMemo(() => summarizeVideoBiColorGelLightingConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoBiColorGelLightingTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoBiColorGelLightingConfig>,
    presetId: VideoBiColorGelLightingPresetId | null,
  ) => {
    const sanitized = sanitizeVideoBiColorGelLightingConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoBiColorGelLightingChange?.(
      sanitized,
      summarizeVideoBiColorGelLightingConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoBiColorGelLightingPresetId) => {
    const preset = getVideoBiColorGelLightingPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoBiColorGelLightingConfig(), null);
  };

  const isActive = !isVideoBiColorGelLightingBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-bicolor-gel-lighting-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-bicolor-gel-lighting-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Optical Bi-Color Gel, Split-Key Cinema Lighting &amp; Contrast
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-bicolor-gel-lighting-reset"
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
            aria-label="Optical Bi-Color Gel studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_BICOLOR_GEL_LIGHTING_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-bicolor-gel-lighting-preset-${preset.id}`}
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
            aria-label="Bi-Color Gel lighting modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_BICOLOR_GEL_LIGHTING_MODES.map((mode: VideoBiColorGelLightingMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-bicolor-gel-lighting-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        keyIntensity: Math.max(55, config.keyIntensity),
                        fillIntensity: Math.max(48, config.fillIntensity),
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoBiColorGelLightingModeLabel(mode)}
                </Button>
              );
            })}
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Contrast ${telemetry.colorContrastDeg.toFixed(0)}°`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Key/Fill ${telemetry.keyToFillRatioDb >= 0 ? '+' : ''}${telemetry.keyToFillRatioDb.toFixed(1)} dB`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Feather ${telemetry.crossoverSoftnessPct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Guard ${telemetry.highlightGuardPct.toFixed(0)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Split Angle (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.splitAngleDeg)}°
                </Text>
              </HStack>
              <Slider
                aria-label="Bi-Color Gel Split Angle (°)"
                data-testid="video-bicolor-gel-lighting-angle-slider"
                min={0}
                max={360}
                step={1}
                value={[config.splitAngleDeg]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      splitAngleDeg: value,
                      keyIntensity: Math.max(55, config.keyIntensity),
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
                  Split Feather (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.splitFeather)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Bi-Color Gel Split Feather (%)"
                data-testid="video-bicolor-gel-lighting-feather-slider"
                min={5}
                max={100}
                step={1}
                value={[config.splitFeather]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      splitFeather: value,
                      keyIntensity: Math.max(55, config.keyIntensity),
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
                  Key Gel Hue (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.keyHueDeg)}°
                </Text>
              </HStack>
              <Slider
                aria-label="Key Gel Hue (°)"
                data-testid="video-bicolor-gel-lighting-key-hue-slider"
                min={0}
                max={360}
                step={1}
                value={[config.keyHueDeg]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      keyHueDeg: value,
                      keyIntensity: Math.max(55, config.keyIntensity),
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
                  Key Gel Intensity (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.keyIntensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Key Gel Intensity (%)"
                data-testid="video-bicolor-gel-lighting-key-intensity-slider"
                min={0}
                max={100}
                step={1}
                value={[config.keyIntensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      keyIntensity: value,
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
                  Fill Gel Hue (°)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.fillHueDeg)}°
                </Text>
              </HStack>
              <Slider
                aria-label="Fill Gel Hue (°)"
                data-testid="video-bicolor-gel-lighting-fill-hue-slider"
                min={0}
                max={360}
                step={1}
                value={[config.fillHueDeg]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      fillHueDeg: value,
                      fillIntensity: Math.max(48, config.fillIntensity),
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
                  Fill Gel Intensity (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.fillIntensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Fill Gel Intensity (%)"
                data-testid="video-bicolor-gel-lighting-fill-intensity-slider"
                min={0}
                max={100}
                step={1}
                value={[config.fillIntensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      fillIntensity: value,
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
                  Highlight &amp; Black Guard (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.highlightProtection)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Bi-Color Gel Highlight & Black Guard (%)"
                data-testid="video-bicolor-gel-lighting-protection-slider"
                min={0}
                max={100}
                step={1}
                value={[config.highlightProtection]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      highlightProtection: value,
                      keyIntensity: Math.max(55, config.keyIntensity),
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
                aria-label="Bi-Color Gel Dry / Wet Mix (%)"
                data-testid="video-bicolor-gel-lighting-mix-slider"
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
            data-testid="video-bicolor-gel-lighting-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
