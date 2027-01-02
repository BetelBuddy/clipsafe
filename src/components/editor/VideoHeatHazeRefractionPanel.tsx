import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_HEAT_HAZE_REFRACTION_MODES,
  VIDEO_HEAT_HAZE_REFRACTION_PRESETS,
  analyzeVideoHeatHazeRefractionTelemetry,
  createBypassVideoHeatHazeRefractionConfig,
  getVideoHeatHazeRefractionModeLabel,
  getVideoHeatHazeRefractionPresetById,
  isVideoHeatHazeRefractionBypassed,
  sanitizeVideoHeatHazeRefractionConfig,
  summarizeVideoHeatHazeRefractionConfig,
  type VideoHeatHazeRefractionConfig,
  type VideoHeatHazeRefractionMode,
  type VideoHeatHazeRefractionPresetId,
} from '@/lib/videoHeatHazeRefractionEngine';

export interface VideoHeatHazeRefractionPanelProps {
  onVideoHeatHazeRefractionChange?: (
    config: VideoHeatHazeRefractionConfig,
    summary: string,
  ) => void;
}

export function VideoHeatHazeRefractionPanel({
  onVideoHeatHazeRefractionChange,
}: VideoHeatHazeRefractionPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoHeatHazeRefractionPresetId | null>(null);
  const [config, setConfig] = useState<VideoHeatHazeRefractionConfig>(() =>
    createBypassVideoHeatHazeRefractionConfig(),
  );

  const summary = useMemo(() => summarizeVideoHeatHazeRefractionConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoHeatHazeRefractionTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoHeatHazeRefractionConfig>,
    presetId: VideoHeatHazeRefractionPresetId | null,
  ) => {
    const sanitized = sanitizeVideoHeatHazeRefractionConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoHeatHazeRefractionChange?.(
      sanitized,
      summarizeVideoHeatHazeRefractionConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoHeatHazeRefractionPresetId) => {
    const preset = getVideoHeatHazeRefractionPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoHeatHazeRefractionConfig(), null);
  };

  const isActive = !isVideoHeatHazeRefractionBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-heat-haze-refraction-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-heat-haze-refraction-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Optical Heat-Haze &amp; Mirage Refraction
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-heat-haze-refraction-reset"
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
            aria-label="Optical Heat-Haze Refraction studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_HEAT_HAZE_REFRACTION_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-heat-haze-refraction-preset-${preset.id}`}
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
            aria-label="Optical Heat-Haze Refraction operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_HEAT_HAZE_REFRACTION_MODES.map((mode: VideoHeatHazeRefractionMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-heat-haze-refraction-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        displacementPx:
                          config.displacementPx <= 0 ? 8 : config.displacementPx,
                        mix: Math.max(80, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoHeatHazeRefractionModeLabel(mode)}
                </Button>
              );
            })}
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Eff Disp ${telemetry.effectiveDisplacementPx.toFixed(1)}px`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Chroma ${telemetry.chromaticSpreadPx.toFixed(2)}px`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Zone ${telemetry.horizonCoveragePct.toFixed(0)}%`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Refractive Displacement (px)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.displacementPx.toFixed(1)} px
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Refractive Displacement (px)"
                data-testid="video-heat-haze-refraction-displacement-slider"
                min={0}
                max={24}
                step={0.5}
                value={[config.displacementPx]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0,
                      displacementPx: value,
                      mix: value > 0 ? Math.max(80, config.mix) : config.mix,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Wave Frequency (cycles)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.waveFrequency.toFixed(1)}
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Wave Frequency (cycles)"
                data-testid="video-heat-haze-refraction-frequency-slider"
                min={0.5}
                max={12}
                step={0.1}
                value={[config.waveFrequency]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      waveFrequency: value,
                      displacementPx:
                        config.displacementPx <= 0 ? 8 : config.displacementPx,
                      mix: Math.max(80, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Convection Turbulence (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.turbulence)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Convection Turbulence (%)"
                data-testid="video-heat-haze-refraction-turbulence-slider"
                min={0}
                max={100}
                step={1}
                value={[config.turbulence]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      turbulence: value,
                      displacementPx:
                        config.displacementPx <= 0 ? 8 : config.displacementPx,
                      mix: Math.max(80, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Horizon Band Weighting (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.horizonBand)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Horizon Band Weighting (%)"
                data-testid="video-heat-haze-refraction-horizon-slider"
                min={0}
                max={100}
                step={1}
                value={[config.horizonBand]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      horizonBand: value,
                      displacementPx:
                        config.displacementPx <= 0 ? 8 : config.displacementPx,
                      mix: Math.max(80, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Chromatic Dispersion (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.chromaticSplit)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Chromatic Dispersion (%)"
                data-testid="video-heat-haze-refraction-chromatic-slider"
                min={0}
                max={100}
                step={1}
                value={[config.chromaticSplit]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      chromaticSplit: value,
                      displacementPx:
                        config.displacementPx <= 0 ? 8 : config.displacementPx,
                      mix: Math.max(80, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Thermal Soft Blur (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.softBlur)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Thermal Soft Blur (%)"
                data-testid="video-heat-haze-refraction-blur-slider"
                min={0}
                max={100}
                step={1}
                value={[config.softBlur]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      softBlur: value,
                      displacementPx:
                        config.displacementPx <= 0 ? 8 : config.displacementPx,
                      mix: Math.max(80, config.mix),
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Temporal Convection Phase
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.framePhase.toFixed(0)}
                </Text>
              </HStack>
              <Slider
                aria-label="Heat-Haze Temporal Convection Phase"
                data-testid="video-heat-haze-refraction-phase-slider"
                min={0}
                max={1000}
                step={1}
                value={[config.framePhase]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      framePhase: value,
                      displacementPx:
                        config.displacementPx <= 0 ? 8 : config.displacementPx,
                      mix: Math.max(80, config.mix),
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
                aria-label="Heat-Haze Dry/Wet Mix (%)"
                data-testid="video-heat-haze-refraction-mix-slider"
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
                      displacementPx:
                        value > 0 && config.displacementPx <= 0 ? 8 : config.displacementPx,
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
            data-testid="video-heat-haze-refraction-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
