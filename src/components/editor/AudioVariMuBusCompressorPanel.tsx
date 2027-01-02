import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_VARI_MU_MODES,
  AUDIO_VARI_MU_PRESETS,
  AUDIO_VARI_MU_TIME_CONSTANTS,
  analyzeAudioVariMuBusCompressorTelemetry,
  createBypassAudioVariMuBusCompressorConfig,
  getAudioVariMuBusCompressorModeLabel,
  getAudioVariMuBusCompressorPresetById,
  isAudioVariMuBusCompressorBypassed,
  sanitizeAudioVariMuBusCompressorConfig,
  summarizeAudioVariMuBusCompressorConfig,
  type AudioVariMuBusCompressorConfig,
  type AudioVariMuBusCompressorMode,
  type AudioVariMuBusCompressorPresetId,
  type AudioVariMuTimeConstant,
} from '@/lib/audioVariMuBusCompressorEngine';

export interface AudioVariMuBusCompressorPanelProps {
  onAudioVariMuBusCompressorChange?: (
    config: Readonly<AudioVariMuBusCompressorConfig>,
    summary: string,
  ) => void;
}

export function AudioVariMuBusCompressorPanel({
  onAudioVariMuBusCompressorChange,
}: AudioVariMuBusCompressorPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioVariMuBusCompressorPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioVariMuBusCompressorConfig>>(
    () => createBypassAudioVariMuBusCompressorConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioVariMuBusCompressorConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioVariMuBusCompressorTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioVariMuBusCompressorConfig>,
    presetId: AudioVariMuBusCompressorPresetId | null,
  ) => {
    const sanitized = sanitizeAudioVariMuBusCompressorConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioVariMuBusCompressorChange?.(
      sanitized,
      summarizeAudioVariMuBusCompressorConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioVariMuBusCompressorPresetId) => {
    const preset = getAudioVariMuBusCompressorPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioVariMuBusCompressorConfig(), null);
  };

  const isActive = !isAudioVariMuBusCompressorBypassed(config);

  const updateActive = (patch: Partial<AudioVariMuBusCompressorConfig>) => {
    commitConfig(
      {
        ...config,
        enabled: true,
        mix: config.mix > 0 ? config.mix : 100,
        ...patch,
      },
      null,
    );
  };

  return (
    <VStack gap={1.5} data-testid="audio-vari-mu-bus-compressor-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-vari-mu-bus-compressor-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Vari-Mu Tube Mastering Bus Compressor
          </Button>
          <Badge
            variant={isActive ? 'success' : 'neutral'}
            label={isActive ? 'Active' : 'Bypass'}
          />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-vari-mu-bus-compressor-reset"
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
            aria-label="Vari-Mu tube mastering bus compressor studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_VARI_MU_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-vari-mu-preset-${preset.id}`}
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
            aria-label="Vari-Mu tube compressor operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_VARI_MU_MODES.map((compMode: AudioVariMuBusCompressorMode) => {
              const pressed = isActive && config.mode === compMode;
              return (
                <Button
                  key={compMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-vari-mu-mode-${compMode}`}
                  aria-pressed={pressed}
                  onClick={() => updateActive({ mode: compMode })}
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioVariMuBusCompressorModeLabel(compMode)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <HStack
            role="group"
            aria-label="Fairchild time constant selector"
            align="center"
            wrap="wrap"
            gap={1}
          >
            <Text as="span" className="text-3xs text-muted-foreground">
              Time Constant:
            </Text>
            {AUDIO_VARI_MU_TIME_CONSTANTS.map((tc: AudioVariMuTimeConstant) => (
              <Button
                key={tc}
                type="button"
                size="sm"
                variant={config.timeConstant === tc ? 'secondary' : 'ghost'}
                data-testid={`audio-vari-mu-tc-${tc}`}
                aria-pressed={config.timeConstant === tc}
                onClick={() => updateActive({ timeConstant: tc })}
                className="h-5 px-1.5 text-3xs"
              >
                TC{tc}
              </Button>
            ))}
          </HStack>

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Input Drive / DC Threshold (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.inputDriveDb >= 0 ? '+' : ''}
                  {config.inputDriveDb.toFixed(1)} dB · {config.dcThresholdDb.toFixed(0)} dBFS
                </Text>
              </HStack>
              <Slider
                aria-label="Input Drive (dB)"
                data-testid="audio-vari-mu-drive-slider"
                min={-6}
                max={18}
                step={0.5}
                value={[config.inputDriveDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ inputDriveDb: value });
                }}
              />
              <Slider
                aria-label="DC Threshold Bias (dBFS)"
                data-testid="audio-vari-mu-threshold-slider"
                min={-30}
                max={0}
                step={1}
                value={[config.dcThresholdDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ dcThresholdDb: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tube Bias &amp; Transformer Bloom (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.tubeBiasWarmth)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Tube Bias & Transformer Bloom (%)"
                data-testid="audio-vari-mu-warmth-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.tubeBiasWarmth)]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ tubeBiasWarmth: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Sidechain HPF (Hz) / Stereo Link (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.sidechainHpfHz} Hz · {config.stereoLinkPct}%
                </Text>
              </HStack>
              <Slider
                aria-label="Sidechain HPF (Hz)"
                data-testid="audio-vari-mu-hpf-slider"
                min={20}
                max={250}
                step={5}
                value={[config.sidechainHpfHz]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ sidechainHpfHz: value });
                }}
              />
              <Slider
                aria-label="Stereo Link (%)"
                data-testid="audio-vari-mu-link-slider"
                min={0}
                max={100}
                step={5}
                value={[config.stereoLinkPct]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ stereoLinkPct: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Output Makeup (dB) / Dry-Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.outputMakeupDb >= 0 ? '+' : ''}
                  {config.outputMakeupDb.toFixed(1)} dB · {Math.round(config.mix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Output Makeup (dB)"
                data-testid="audio-vari-mu-makeup-slider"
                min={-12}
                max={12}
                step={0.5}
                value={[config.outputMakeupDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ outputMakeupDb: value });
                }}
              />
              <Slider
                aria-label="Parallel Dry/Wet Mix (%)"
                data-testid="audio-vari-mu-mix-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.mix)]}
                onValueChange={([value]) => {
                  if (value !== undefined) {
                    commitConfig({ ...config, enabled: value > 0, mix: value }, null);
                  }
                }}
              />
            </VStack>
          </VStack>

          <HStack align="center" wrap="wrap" gap={1}>
            <Badge
              variant={telemetry.peakGrDb >= 1 ? 'success' : 'neutral'}
              label={`Peak GR -${telemetry.peakGrDb.toFixed(1)} dB`}
            />
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`Ratio ${telemetry.effectiveDynamicRatio.toFixed(1)}:1`}
            />
            <Badge
              variant={telemetry.harmonicThdPct >= 0.8 ? 'success' : 'neutral'}
              label={`THD ${telemetry.harmonicThdPct.toFixed(1)}%`}
            />
            <Badge
              variant={telemetry.lateralVerticalActive ? 'info' : 'neutral'}
              label={telemetry.lateralVerticalActive ? 'Lat/Vert M/S' : `Link ${config.stereoLinkPct}%`}
            />
          </HStack>

          <Text
            as="p"
            aria-live="polite"
            data-testid="audio-vari-mu-bus-compressor-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
