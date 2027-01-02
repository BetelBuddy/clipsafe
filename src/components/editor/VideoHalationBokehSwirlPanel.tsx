import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_HALATION_BOKEH_SWIRL_MODES,
  VIDEO_HALATION_BOKEH_SWIRL_PRESETS,
  analyzeVideoHalationBokehSwirlTelemetry,
  createBypassVideoHalationBokehSwirlConfig,
  getVideoHalationBokehSwirlModeLabel,
  getVideoHalationBokehSwirlPresetById,
  isVideoHalationBokehSwirlBypassed,
  sanitizeVideoHalationBokehSwirlConfig,
  summarizeVideoHalationBokehSwirlConfig,
  type VideoHalationBokehSwirlConfig,
  type VideoHalationBokehSwirlMode,
  type VideoHalationBokehSwirlPresetId,
} from '@/lib/videoHalationBokehSwirlEngine';

export interface VideoHalationBokehSwirlPanelProps {
  onVideoHalationBokehSwirlChange?: (
    config: VideoHalationBokehSwirlConfig,
    summary: string,
  ) => void;
}

export function VideoHalationBokehSwirlPanel({
  onVideoHalationBokehSwirlChange,
}: VideoHalationBokehSwirlPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoHalationBokehSwirlPresetId | null>(null);
  const [config, setConfig] = useState<VideoHalationBokehSwirlConfig>(() =>
    createBypassVideoHalationBokehSwirlConfig(),
  );

  const summary = useMemo(() => summarizeVideoHalationBokehSwirlConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoHalationBokehSwirlTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoHalationBokehSwirlConfig>,
    presetId: VideoHalationBokehSwirlPresetId | null,
  ) => {
    const sanitized = sanitizeVideoHalationBokehSwirlConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoHalationBokehSwirlChange?.(
      sanitized,
      summarizeVideoHalationBokehSwirlConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoHalationBokehSwirlPresetId) => {
    const preset = getVideoHalationBokehSwirlPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoHalationBokehSwirlConfig(), null);
  };

  const isActive = !isVideoHalationBokehSwirlBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-halation-bokeh-swirl-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-halation-bokeh-swirl-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Cinema Halation, Cat-Eye Bokeh &amp; Swirl Vignette
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-halation-bokeh-swirl-reset"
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
            aria-label="Cinema Halation & Swirl Bokeh studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_HALATION_BOKEH_SWIRL_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-halation-bokeh-swirl-preset-${preset.id}`}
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
            aria-label="Cinema Halation & Swirl Bokeh operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_HALATION_BOKEH_SWIRL_MODES.map((mode: VideoHalationBokehSwirlMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-halation-bokeh-swirl-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        halationStrength:
                          config.halationStrength <= 0 ? 45 : config.halationStrength,
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoHalationBokehSwirlModeLabel(mode)}
                </Button>
              );
            })}
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Glow ${telemetry.halationGlowEnergyPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Cat-Eye ${telemetry.catEyeSqueezeFactor.toFixed(2)}x`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Swirl ${telemetry.petzvalSwirlEccentricity.toFixed(2)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Bloom ${telemetry.highlightBloomCoveragePct.toFixed(0)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Red-Layer Halation Streak (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.halationStrength)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Cinema Red-Layer Halation Streak (%)"
                data-testid="video-halation-bokeh-swirl-halation-slider"
                min={0}
                max={100}
                step={1}
                value={[config.halationStrength]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0 || config.swirlIntensity > 0 || config.catEyeSqueeze > 0,
                      halationStrength: value,
                      mix: value > 0 ? Math.max(85, config.mix) : config.mix,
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
                aria-label="Halation Highlight Threshold (%)"
                data-testid="video-halation-bokeh-swirl-threshold-slider"
                min={40}
                max={98}
                step={1}
                value={[config.highlightThreshold]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      highlightThreshold: value,
                      halationStrength:
                        config.halationStrength <= 0 ? 45 : config.halationStrength,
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
                  Streak Radius (px)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.streakRadiusPx.toFixed(1)} px
                </Text>
              </HStack>
              <Slider
                aria-label="Halation Streak Radius (px)"
                data-testid="video-halation-bokeh-swirl-radius-slider"
                min={1}
                max={16}
                step={0.5}
                value={[config.streakRadiusPx]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      streakRadiusPx: value,
                      halationStrength:
                        config.halationStrength <= 0 ? 45 : config.halationStrength,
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
                  Anamorphic Cat-Eye Squeeze (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.catEyeSqueeze)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Anamorphic Cat-Eye Squeeze (%)"
                data-testid="video-halation-bokeh-swirl-cateye-slider"
                min={0}
                max={100}
                step={1}
                value={[config.catEyeSqueeze]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      catEyeSqueeze: value,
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
                  Petzval Swirl Bokeh (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.swirlIntensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Petzval Swirl Bokeh (%)"
                data-testid="video-halation-bokeh-swirl-swirl-slider"
                min={0}
                max={100}
                step={1}
                value={[config.swirlIntensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      swirlIntensity: value,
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
                  Optical Edge Vignette (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.edgeVignette)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Optical Edge Vignette (%)"
                data-testid="video-halation-bokeh-swirl-vignette-slider"
                min={0}
                max={100}
                step={1}
                value={[config.edgeVignette]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      edgeVignette: value,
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
                  Emulsion Warmth Shift (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.warmthShift)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Halation Emulsion Warmth Shift (%)"
                data-testid="video-halation-bokeh-swirl-warmth-slider"
                min={0}
                max={100}
                step={1}
                value={[config.warmthShift]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      warmthShift: value,
                      halationStrength:
                        config.halationStrength <= 0 ? 45 : config.halationStrength,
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
                aria-label="Cinema Halation & Swirl Bokeh Dry/Wet Mix (%)"
                data-testid="video-halation-bokeh-swirl-mix-slider"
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
                      halationStrength:
                        value > 0 && config.halationStrength <= 0 ? 45 : config.halationStrength,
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
            data-testid="video-halation-bokeh-swirl-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
