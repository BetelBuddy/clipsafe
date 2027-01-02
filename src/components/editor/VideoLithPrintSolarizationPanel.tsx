import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_LITH_PRINT_SOLARIZATION_MODES,
  VIDEO_LITH_PRINT_SOLARIZATION_PRESETS,
  analyzeVideoLithPrintSolarizationTelemetry,
  createBypassVideoLithPrintSolarizationConfig,
  getVideoLithPrintSolarizationModeLabel,
  getVideoLithPrintSolarizationPresetById,
  isVideoLithPrintSolarizationBypassed,
  sanitizeVideoLithPrintSolarizationConfig,
  summarizeVideoLithPrintSolarizationConfig,
  type VideoLithPrintSolarizationConfig,
  type VideoLithPrintSolarizationMode,
  type VideoLithPrintSolarizationPresetId,
} from '@/lib/videoLithPrintSolarizationEngine';

export interface VideoLithPrintSolarizationPanelProps {
  onVideoLithPrintSolarizationChange?: (
    config: VideoLithPrintSolarizationConfig,
    summary: string,
  ) => void;
}

export function VideoLithPrintSolarizationPanel({
  onVideoLithPrintSolarizationChange,
}: VideoLithPrintSolarizationPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<VideoLithPrintSolarizationPresetId | null>(null);
  const [config, setConfig] = useState<VideoLithPrintSolarizationConfig>(() =>
    createBypassVideoLithPrintSolarizationConfig(),
  );

  const summary = useMemo(() => summarizeVideoLithPrintSolarizationConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoLithPrintSolarizationTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoLithPrintSolarizationConfig>,
    presetId: VideoLithPrintSolarizationPresetId | null,
  ) => {
    const sanitized = sanitizeVideoLithPrintSolarizationConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoLithPrintSolarizationChange?.(
      sanitized,
      summarizeVideoLithPrintSolarizationConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoLithPrintSolarizationPresetId) => {
    const preset = getVideoLithPrintSolarizationPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoLithPrintSolarizationConfig(), null);
  };

  const isActive = !isVideoLithPrintSolarizationBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-lith-print-solarization-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-lith-print-solarization-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Lith-Print, Sabattier Solarization &amp; Split-Grade Darkroom
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-lith-print-solarization-reset"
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
            aria-label="Lith-Print and Sabattier studio darkroom presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_LITH_PRINT_SOLARIZATION_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-lith-print-solarization-preset-${preset.id}`}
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
            aria-label="Lith-Print and Sabattier darkroom modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_LITH_PRINT_SOLARIZATION_MODES.map((mode: VideoLithPrintSolarizationMode) => {
              const pressed = config.mode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-lith-print-solarization-mode-${mode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode,
                        infectiousBloom: Math.max(35, config.infectiousBloom),
                        mix: Math.max(85, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoLithPrintSolarizationModeLabel(mode)}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant={config.showToneMap ? 'secondary' : 'outline'}
              data-testid="video-lith-print-solarization-tonemap-toggle"
              aria-pressed={config.showToneMap}
              onClick={() =>
                commitConfig(
                  {
                    ...config,
                    enabled: true,
                    showToneMap: !config.showToneMap,
                    mix: Math.max(100, config.mix),
                  },
                  null,
                )
              }
              className="h-6 px-2 text-3xs"
            >
              Tone Map
            </Button>
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Toe Bloom ${telemetry.shadowToeBloomIndex.toFixed(1)}`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Sabattier ${telemetry.sabattierReversalThresholdPct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Snatch ${telemetry.highlightSnatchPointPct.toFixed(0)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Grade ${telemetry.splitGradeContrastRatio.toFixed(2)}:1`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Tint ${telemetry.warmthTintShiftK >= 0 ? '+' : ''}${telemetry.warmthTintShiftK}K`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Infectious Shadow Bloom (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.infectiousBloom)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Infectious Shadow Bloom (%)"
                data-testid="video-lith-print-solarization-bloom-slider"
                min={0}
                max={100}
                step={1}
                value={[config.infectiousBloom]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      infectiousBloom: value,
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
                  Sabattier Reversal Amount (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.sabattierAmount)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Sabattier Reversal Amount (%)"
                data-testid="video-lith-print-solarization-sabattier-amount-slider"
                min={0}
                max={100}
                step={1}
                value={[config.sabattierAmount]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      sabattierAmount: value,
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
                  Sabattier Threshold (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.sabattierThreshold)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Sabattier Threshold (%)"
                data-testid="video-lith-print-solarization-sabattier-threshold-slider"
                min={20}
                max={90}
                step={1}
                value={[config.sabattierThreshold]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      sabattierThreshold: value,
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
                  Highlight Snatch Point (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.snatchPoint)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Highlight Snatch Point (%)"
                data-testid="video-lith-print-solarization-snatch-slider"
                min={15}
                max={85}
                step={1}
                value={[config.snatchPoint]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      snatchPoint: value,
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
                  Split-Grade Balance (G00–G5)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.splitGradeBalance > 0
                    ? `+${Math.round(config.splitGradeBalance)}`
                    : Math.round(config.splitGradeBalance)}
                </Text>
              </HStack>
              <Slider
                aria-label="Split-Grade Balance (G00–G5)"
                data-testid="video-lith-print-solarization-grade-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.splitGradeBalance]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      splitGradeBalance: value,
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
                  Darkroom Warmth / Selenium Tint
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.warmthTint > 0
                    ? `+${Math.round(config.warmthTint)}`
                    : Math.round(config.warmthTint)}
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Warmth / Selenium Tint"
                data-testid="video-lith-print-solarization-tint-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.warmthTint]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      warmthTint: value,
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
                  Silver-Halide Paper Grain (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.grainAmount)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Silver-Halide Paper Grain (%)"
                data-testid="video-lith-print-solarization-grain-slider"
                min={0}
                max={100}
                step={1}
                value={[config.grainAmount]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      grainAmount: value,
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
                aria-label="Lith-Print Dry / Wet Mix (%)"
                data-testid="video-lith-print-solarization-mix-slider"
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
            data-testid="video-lith-print-solarization-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
