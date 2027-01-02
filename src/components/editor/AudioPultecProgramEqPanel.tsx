import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_PULTEC_HF_ATTEN_FREQS,
  AUDIO_PULTEC_HF_BOOST_FREQS,
  AUDIO_PULTEC_LF_FREQS,
  AUDIO_PULTEC_PROGRAM_EQ_MODES,
  AUDIO_PULTEC_PROGRAM_EQ_PRESETS,
  analyzeAudioPultecProgramEqTelemetry,
  createBypassAudioPultecProgramEqConfig,
  getAudioPultecProgramEqModeLabel,
  getAudioPultecProgramEqPresetById,
  isAudioPultecProgramEqBypassed,
  sanitizeAudioPultecProgramEqConfig,
  summarizeAudioPultecProgramEqConfig,
  type AudioPultecHfAttenFreqHz,
  type AudioPultecHfBoostFreqHz,
  type AudioPultecLfFreqHz,
  type AudioPultecProgramEqConfig,
  type AudioPultecProgramEqMode,
  type AudioPultecProgramEqPresetId,
} from '@/lib/audioPultecProgramEqEngine';

export interface AudioPultecProgramEqPanelProps {
  onAudioPultecProgramEqChange?: (
    config: Readonly<AudioPultecProgramEqConfig>,
    summary: string,
  ) => void;
}

export function AudioPultecProgramEqPanel({
  onAudioPultecProgramEqChange,
}: AudioPultecProgramEqPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioPultecProgramEqPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioPultecProgramEqConfig>>(
    () => createBypassAudioPultecProgramEqConfig(),
  );

  const summary = useMemo(
    () => summarizeAudioPultecProgramEqConfig(config),
    [config],
  );
  const telemetry = useMemo(
    () => analyzeAudioPultecProgramEqTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioPultecProgramEqConfig>,
    presetId: AudioPultecProgramEqPresetId | null,
  ) => {
    const sanitized = sanitizeAudioPultecProgramEqConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioPultecProgramEqChange?.(
      sanitized,
      summarizeAudioPultecProgramEqConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioPultecProgramEqPresetId) => {
    const preset = getAudioPultecProgramEqPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioPultecProgramEqConfig(), null);
  };

  const isActive = !isAudioPultecProgramEqBypassed(config);

  const updateActive = (patch: Partial<AudioPultecProgramEqConfig>) => {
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
    <VStack gap={1.5} data-testid="audio-pultec-program-eq-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-pultec-program-eq-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Passive Pultec Program EQ & Iron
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
          data-testid="audio-pultec-program-eq-reset"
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
            aria-label="Passive Pultec program EQ studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_PULTEC_PROGRAM_EQ_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-pultec-program-eq-preset-${preset.id}`}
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
            aria-label="Passive Pultec program EQ operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_PULTEC_PROGRAM_EQ_MODES.map((eqMode: AudioPultecProgramEqMode) => {
              const pressed = isActive && config.mode === eqMode;
              return (
                <Button
                  key={eqMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-pultec-program-eq-mode-${eqMode}`}
                  aria-pressed={pressed}
                  onClick={() => updateActive({ mode: eqMode })}
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioPultecProgramEqModeLabel(eqMode)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <HStack
            role="group"
            aria-label="Low-frequency corner selector"
            align="center"
            wrap="wrap"
            gap={1}
          >
            <Text as="span" className="text-3xs text-muted-foreground">
              LF Corner:
            </Text>
            {AUDIO_PULTEC_LF_FREQS.map((freq: AudioPultecLfFreqHz) => (
              <Button
                key={freq}
                type="button"
                size="sm"
                variant={config.lfFreqHz === freq ? 'secondary' : 'ghost'}
                data-testid={`audio-pultec-lf-freq-${freq}`}
                aria-pressed={config.lfFreqHz === freq}
                onClick={() => updateActive({ lfFreqHz: freq })}
                className="h-5 px-1.5 text-3xs"
              >
                {freq} Hz
              </Button>
            ))}
          </HStack>

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  LF Boost / Attenuate (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  +{config.lfBoostDb.toFixed(1)} / -{config.lfAttenDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="LF Boost (dB)"
                data-testid="audio-pultec-lf-boost-slider"
                min={0}
                max={10}
                step={0.5}
                value={[config.lfBoostDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ lfBoostDb: value });
                }}
              />
              <Slider
                aria-label="LF Attenuate (dB)"
                data-testid="audio-pultec-lf-atten-slider"
                min={0}
                max={10}
                step={0.5}
                value={[config.lfAttenDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ lfAttenDb: value });
                }}
              />
            </VStack>

            <HStack
              role="group"
              aria-label="High-frequency boost frequency selector"
              align="center"
              wrap="wrap"
              gap={1}
            >
              <Text as="span" className="text-3xs text-muted-foreground">
                HF Boost:
              </Text>
              {AUDIO_PULTEC_HF_BOOST_FREQS.map((freq: AudioPultecHfBoostFreqHz) => (
                <Button
                  key={freq}
                  type="button"
                  size="sm"
                  variant={config.hfBoostFreqHz === freq ? 'secondary' : 'ghost'}
                  data-testid={`audio-pultec-hf-boost-freq-${freq}`}
                  aria-pressed={config.hfBoostFreqHz === freq}
                  onClick={() => updateActive({ hfBoostFreqHz: freq })}
                  className="h-5 px-1.5 text-3xs"
                >
                  {freq / 1000}k
                </Button>
              ))}
            </HStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  HF Bell Boost / Bandwidth Q
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  +{config.hfBoostDb.toFixed(1)} dB · Q {config.hfBandwidthQ.toFixed(2)}
                </Text>
              </HStack>
              <Slider
                aria-label="HF Boost (dB)"
                data-testid="audio-pultec-hf-boost-slider"
                min={0}
                max={10}
                step={0.5}
                value={[config.hfBoostDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ hfBoostDb: value });
                }}
              />
              <Slider
                aria-label="HF Bandwidth Q"
                data-testid="audio-pultec-hf-q-slider"
                min={0.3}
                max={2.5}
                step={0.05}
                value={[config.hfBandwidthQ]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ hfBandwidthQ: value });
                }}
              />
            </VStack>

            <HStack
              role="group"
              aria-label="High-frequency attenuation corner selector"
              align="center"
              wrap="wrap"
              gap={1}
            >
              <Text as="span" className="text-3xs text-muted-foreground">
                HF Atten:
              </Text>
              {AUDIO_PULTEC_HF_ATTEN_FREQS.map((freq: AudioPultecHfAttenFreqHz) => (
                <Button
                  key={freq}
                  type="button"
                  size="sm"
                  variant={config.hfAttenFreqHz === freq ? 'secondary' : 'ghost'}
                  data-testid={`audio-pultec-hf-atten-freq-${freq}`}
                  aria-pressed={config.hfAttenFreqHz === freq}
                  onClick={() => updateActive({ hfAttenFreqHz: freq })}
                  className="h-5 px-1.5 text-3xs"
                >
                  {freq / 1000}k
                </Button>
              ))}
            </HStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  HF Shelf Attenuate (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  -{config.hfAttenDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="HF Attenuate (dB)"
                data-testid="audio-pultec-hf-atten-slider"
                min={0}
                max={10}
                step={0.5}
                value={[config.hfAttenDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ hfAttenDb: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Transformer Iron Saturation (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.transformerIron)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Transformer Iron Saturation (%)"
                data-testid="audio-pultec-iron-slider"
                min={0}
                max={100}
                step={4}
                value={[Math.round(config.transformerIron)]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ transformerIron: value });
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Output Trim (dB) / Dry-Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.outputTrimDb >= 0 ? '+' : ''}
                  {config.outputTrimDb.toFixed(1)} dB · {Math.round(config.mix)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Output Trim (dB)"
                data-testid="audio-pultec-trim-slider"
                min={-12}
                max={6}
                step={0.5}
                value={[config.outputTrimDb]}
                onValueChange={([value]) => {
                  if (value !== undefined) updateActive({ outputTrimDb: value });
                }}
              />
              <Slider
                aria-label="Parallel Dry/Wet Mix (%)"
                data-testid="audio-pultec-mix-slider"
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
              variant={telemetry.lowTrickActive ? 'success' : 'neutral'}
              label={
                telemetry.lowTrickActive
                  ? `Low-Trick Dip ${telemetry.lowDipFreqHz} Hz`
                  : `LF ${config.lfFreqHz} Hz`
              }
            />
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`Net LF ${telemetry.netLowContourDb >= 0 ? '+' : ''}${telemetry.netLowContourDb.toFixed(1)} dB`}
            />
            <Badge
              variant={isActive ? 'info' : 'neutral'}
              label={`Net HF ${telemetry.netHighContourDb >= 0 ? '+' : ''}${telemetry.netHighContourDb.toFixed(1)} dB`}
            />
            <Badge
              variant={telemetry.transformerHarmonicPct >= 20 ? 'success' : 'neutral'}
              label={`Iron ${Math.round(telemetry.transformerHarmonicPct)}%`}
            />
          </HStack>

          <Text
            as="p"
            aria-live="polite"
            data-testid="audio-pultec-program-eq-status"
            className="text-3xs font-mono text-muted-foreground"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
