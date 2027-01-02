import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_ANALOG_VOCODER_BANK_MODES,
  AUDIO_ANALOG_VOCODER_BANK_PRESETS,
  analyzeAudioAnalogVocoderBankTelemetry,
  createBypassAudioAnalogVocoderBankConfig,
  getAudioAnalogVocoderBankModeLabel,
  getAudioAnalogVocoderBankPresetById,
  isAudioAnalogVocoderBankBypassed,
  sanitizeAudioAnalogVocoderBankConfig,
  summarizeAudioAnalogVocoderBankConfig,
  type AudioAnalogVocoderBankConfig,
  type AudioAnalogVocoderBankMode,
  type AudioAnalogVocoderBankPresetId,
} from '@/lib/audioAnalogVocoderBankEngine';

export interface AudioAnalogVocoderBankPanelProps {
  onAudioAnalogVocoderBankChange?: (
    config: Readonly<AudioAnalogVocoderBankConfig>,
    summary: string,
  ) => void;
}

export function AudioAnalogVocoderBankPanel({
  onAudioAnalogVocoderBankChange,
}: AudioAnalogVocoderBankPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<AudioAnalogVocoderBankPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioAnalogVocoderBankConfig>>(() =>
    createBypassAudioAnalogVocoderBankConfig(),
  );

  const summary = useMemo(() => summarizeAudioAnalogVocoderBankConfig(config), [config]);
  const telemetry = useMemo(() => analyzeAudioAnalogVocoderBankTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<AudioAnalogVocoderBankConfig>,
    presetId: AudioAnalogVocoderBankPresetId | null,
  ) => {
    const sanitized = sanitizeAudioAnalogVocoderBankConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioAnalogVocoderBankChange?.(sanitized, summarizeAudioAnalogVocoderBankConfig(sanitized));
  };

  const handleSelectPreset = (presetId: AudioAnalogVocoderBankPresetId) => {
    const preset = getAudioAnalogVocoderBankPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioAnalogVocoderBankConfig(), null);
  };

  const isActive = !isAudioAnalogVocoderBankBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-analog-vocoder-bank-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-analog-vocoder-bank-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} 16-Band Analog Vocoder &amp; Formant Bank
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-analog-vocoder-bank-reset"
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
            aria-label="16-Band Analog Vocoder studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_ANALOG_VOCODER_BANK_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-analog-vocoder-bank-preset-${preset.id}`}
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
            aria-label="16-Band Analog Vocoder operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_ANALOG_VOCODER_BANK_MODES.map((vocoderMode: AudioAnalogVocoderBankMode) => {
              const pressed = isActive && config.mode === vocoderMode;
              return (
                <Button
                  key={vocoderMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-analog-vocoder-bank-mode-${vocoderMode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode: vocoderMode,
                        dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioAnalogVocoderBankModeLabel(vocoderMode)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Carrier Pitch (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.carrierPitchHz.toFixed(1)} Hz
                </Text>
              </HStack>
              <Slider
                aria-label="Carrier Pitch (Hz)"
                data-testid="audio-analog-vocoder-bank-pitch-slider"
                min={55}
                max={440}
                step={1}
                value={[config.carrierPitchHz]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      carrierPitchHz: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Carrier Detune Spread (cents)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  ±{config.carrierDetuneCents.toFixed(0)} c
                </Text>
              </HStack>
              <Slider
                aria-label="Carrier Detune Spread (cents)"
                data-testid="audio-analog-vocoder-bank-detune-slider"
                min={0}
                max={50}
                step={1}
                value={[config.carrierDetuneCents]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      carrierDetuneCents: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Formant Shift (semitones)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.formantShiftSemitones > 0 ? '+' : ''}
                  {config.formantShiftSemitones.toFixed(1)} st
                </Text>
              </HStack>
              <Slider
                aria-label="Formant Shift (semitones)"
                data-testid="audio-analog-vocoder-bank-formant-slider"
                min={-12}
                max={12}
                step={0.5}
                value={[config.formantShiftSemitones]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      formantShiftSemitones: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  16-Band Filter Q
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  Q {config.bandQ.toFixed(1)}
                </Text>
              </HStack>
              <Slider
                aria-label="16-Band Filter Q"
                data-testid="audio-analog-vocoder-bank-q-slider"
                min={1.5}
                max={12}
                step={0.5}
                value={[config.bandQ]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      bandQ: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Envelope Release (ms)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.envelopeReleaseMs.toFixed(0)} ms
                </Text>
              </HStack>
              <Slider
                aria-label="Envelope Release (ms)"
                data-testid="audio-analog-vocoder-bank-release-slider"
                min={5}
                max={250}
                step={5}
                value={[config.envelopeReleaseMs]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      envelopeReleaseMs: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Sibilance Bypass Threshold
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.sibilanceBypassThreshold * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Sibilance Bypass Threshold"
                data-testid="audio-analog-vocoder-bank-sib-thresh-slider"
                min={2}
                max={60}
                step={2}
                value={[Math.round(config.sibilanceBypassThreshold * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      sibilanceBypassThreshold: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Unvoiced Sibilance Bypass Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.sibilanceBypassMix * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Unvoiced Sibilance Bypass Mix (%)"
                data-testid="audio-analog-vocoder-bank-sib-mix-slider"
                min={0}
                max={100}
                step={5}
                value={[Math.round(config.sibilanceBypassMix * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      sibilanceBypassMix: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Parallel Dry/Wet Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.dryWetMix * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Analog Vocoder Dry/Wet Mix (%)"
                data-testid="audio-analog-vocoder-bank-mix-slider"
                min={0}
                max={100}
                step={1}
                value={[Math.round(config.dryWetMix * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: value > 0,
                      dryWetMix: value / 100,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Output Trim (dB)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.outputTrimDb > 0 ? '+' : ''}
                  {config.outputTrimDb.toFixed(1)} dB
                </Text>
              </HStack>
              <Slider
                aria-label="Analog Vocoder Output Trim (dB)"
                data-testid="audio-analog-vocoder-bank-trim-slider"
                min={-12}
                max={6}
                step={0.5}
                value={[config.outputTrimDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      outputTrimDb: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                    },
                    null,
                  );
                }}
              />
            </VStack>
          </VStack>

          <HStack align="center" wrap="wrap" gap={1.5}>
            <Badge variant="neutral" label={`${telemetry.bandCount}-Band Bank`} />
            <Badge variant="neutral" label={`Carrier ${telemetry.carrierPitchHz.toFixed(1)} Hz`} />
            <Badge variant="neutral" label={`Formant ×${telemetry.formantShiftRatio.toFixed(2)}`} />
            <Badge variant="neutral" label={`Sibilance ${telemetry.sibilanceBypassPct}%`} />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-analog-vocoder-bank-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
