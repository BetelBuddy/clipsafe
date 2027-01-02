import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  VIDEO_DARKROOM_COLLODION_PROCESSES,
  VIDEO_DARKROOM_COLLODION_TONING_PRESETS,
  analyzeVideoDarkroomCollodionToningTelemetry,
  createBypassVideoDarkroomCollodionToningConfig,
  getVideoDarkroomCollodionProcessLabel,
  getVideoDarkroomCollodionToningPresetById,
  isVideoDarkroomCollodionToningBypassed,
  sanitizeVideoDarkroomCollodionToningConfig,
  summarizeVideoDarkroomCollodionToningConfig,
  type VideoDarkroomCollodionPresetId,
  type VideoDarkroomCollodionProcess,
  type VideoDarkroomCollodionToningConfig,
} from '@/lib/videoDarkroomCollodionToningEngine';

export interface VideoDarkroomCollodionToningPanelProps {
  onVideoDarkroomCollodionToningChange?: (
    config: VideoDarkroomCollodionToningConfig,
    summary: string,
  ) => void;
}

export function VideoDarkroomCollodionToningPanel({
  onVideoDarkroomCollodionToningChange,
}: VideoDarkroomCollodionToningPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<VideoDarkroomCollodionPresetId | null>(null);
  const [config, setConfig] = useState<VideoDarkroomCollodionToningConfig>(() =>
    createBypassVideoDarkroomCollodionToningConfig(),
  );

  const summary = useMemo(() => summarizeVideoDarkroomCollodionToningConfig(config), [config]);
  const telemetry = useMemo(() => analyzeVideoDarkroomCollodionToningTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<VideoDarkroomCollodionToningConfig>,
    presetId: VideoDarkroomCollodionPresetId | null,
  ) => {
    const sanitized = sanitizeVideoDarkroomCollodionToningConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onVideoDarkroomCollodionToningChange?.(
      sanitized,
      summarizeVideoDarkroomCollodionToningConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: VideoDarkroomCollodionPresetId) => {
    const preset = getVideoDarkroomCollodionToningPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassVideoDarkroomCollodionToningConfig(), null);
  };

  const isActive = !isVideoDarkroomCollodionToningBypassed(config);

  return (
    <VStack gap={1.5} data-testid="video-darkroom-collodion-toning-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="video-darkroom-collodion-toning-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Wet-Plate Collodion, Cyanotype &amp; Silver-Gelatin Toning
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="video-darkroom-collodion-toning-reset"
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
            aria-label="Darkroom Collodion & Toning studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_DARKROOM_COLLODION_TONING_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-darkroom-collodion-toning-preset-${preset.id}`}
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
            aria-label="Darkroom chemical toning processes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {VIDEO_DARKROOM_COLLODION_PROCESSES.map((process: VideoDarkroomCollodionProcess) => {
              const pressed = config.process === process;
              return (
                <Button
                  key={process}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`video-darkroom-collodion-toning-process-${process}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        process,
                        toningDensity: Math.max(70, config.toningDensity),
                        mix: Math.max(90, config.mix),
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getVideoDarkroomCollodionProcessLabel(process)}
                </Button>
              );
            })}
          </HStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`D-Max ${telemetry.dMaxShadowPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Paper ${telemetry.paperHighlightPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Tone ${telemetry.toningDepthPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.bypassed ? 'neutral' : 'info'}
              label={`Pour -${telemetry.pourEdgeAttenuationDb.toFixed(2)} dB`}
            />
          </HStack>

          <VStack gap={1}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Plate Exposure (EV)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.exposureEv >= 0 ? '+' : ''}
                  {config.exposureEv.toFixed(2)} EV
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Plate Exposure (EV)"
                data-testid="video-darkroom-collodion-toning-exposure-slider"
                min={-2.0}
                max={2.0}
                step={0.05}
                value={[config.exposureEv]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      exposureEv: value,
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
                  Chemical Contrast (x)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.chemicalContrast.toFixed(2)}x
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Chemical Contrast (x)"
                data-testid="video-darkroom-collodion-toning-contrast-slider"
                min={0.5}
                max={2.2}
                step={0.02}
                value={[config.chemicalContrast]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      chemicalContrast: value,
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
                  Silver-Nitrate Shoulder (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.silverShoulder)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Silver-Nitrate Shoulder (%)"
                data-testid="video-darkroom-collodion-toning-shoulder-slider"
                min={0}
                max={100}
                step={1}
                value={[config.silverShoulder]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      silverShoulder: value,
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
                  Bath Toning Density (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.toningDensity)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Bath Toning Density (%)"
                data-testid="video-darkroom-collodion-toning-density-slider"
                min={0}
                max={100}
                step={1}
                value={[config.toningDensity]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      toningDensity: value,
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
                  Paper Base Warmth (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.paperBaseWarmth >= 0 ? '+' : ''}
                  {Math.round(config.paperBaseWarmth)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Paper Base Warmth (%)"
                data-testid="video-darkroom-collodion-toning-warmth-slider"
                min={-50}
                max={50}
                step={1}
                value={[config.paperBaseWarmth]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      paperBaseWarmth: value,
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
                  Pour-Edge Vignette (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.pourEdgeVignette)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Pour-Edge Vignette (%)"
                data-testid="video-darkroom-collodion-toning-vignette-slider"
                min={0}
                max={100}
                step={1}
                value={[config.pourEdgeVignette]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      pourEdgeVignette: value,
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
                  Emulsion Grain (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.emulsionGrain)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Darkroom Emulsion Grain (%)"
                data-testid="video-darkroom-collodion-toning-grain-slider"
                min={0}
                max={100}
                step={1}
                value={[config.emulsionGrain]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      emulsionGrain: value,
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
                aria-label="Darkroom Dry / Wet Mix (%)"
                data-testid="video-darkroom-collodion-toning-mix-slider"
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
            data-testid="video-darkroom-collodion-toning-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
