import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_ROTARY_SPEAKER_CABINET_MODES,
  AUDIO_ROTARY_SPEAKER_CABINET_PRESETS,
  analyzeAudioRotarySpeakerCabinetTelemetry,
  createBypassAudioRotarySpeakerCabinetConfig,
  getAudioRotarySpeakerCabinetModeLabel,
  getAudioRotarySpeakerCabinetPresetById,
  isAudioRotarySpeakerCabinetBypassed,
  sanitizeAudioRotarySpeakerCabinetConfig,
  summarizeAudioRotarySpeakerCabinetConfig,
  type AudioRotarySpeakerCabinetConfig,
  type AudioRotarySpeakerCabinetMode,
  type AudioRotarySpeakerCabinetPresetId,
} from '@/lib/audioRotarySpeakerCabinetEngine';

export interface AudioRotarySpeakerCabinetPanelProps {
  onAudioRotarySpeakerCabinetChange?: (
    config: Readonly<AudioRotarySpeakerCabinetConfig>,
    summary: string,
  ) => void;
}

export function AudioRotarySpeakerCabinetPanel({
  onAudioRotarySpeakerCabinetChange,
}: AudioRotarySpeakerCabinetPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] = useState<AudioRotarySpeakerCabinetPresetId | null>(
    null,
  );
  const [config, setConfig] = useState<Readonly<AudioRotarySpeakerCabinetConfig>>(() =>
    createBypassAudioRotarySpeakerCabinetConfig(),
  );

  const summary = useMemo(() => summarizeAudioRotarySpeakerCabinetConfig(config), [config]);
  const telemetry = useMemo(() => analyzeAudioRotarySpeakerCabinetTelemetry(config), [config]);

  const commitConfig = (
    nextConfig: Partial<AudioRotarySpeakerCabinetConfig>,
    presetId: AudioRotarySpeakerCabinetPresetId | null,
  ) => {
    const sanitized = sanitizeAudioRotarySpeakerCabinetConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioRotarySpeakerCabinetChange?.(
      sanitized,
      summarizeAudioRotarySpeakerCabinetConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioRotarySpeakerCabinetPresetId) => {
    const preset = getAudioRotarySpeakerCabinetPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioRotarySpeakerCabinetConfig(), null);
  };

  const isActive = !isAudioRotarySpeakerCabinetBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-rotary-speaker-cabinet-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-rotary-speaker-cabinet-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Rotary Speaker Cabinet &amp; Tube Preamp
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-rotary-speaker-cabinet-reset"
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
            aria-label="Rotary Speaker Cabinet studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_ROTARY_SPEAKER_CABINET_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-rotary-speaker-cabinet-preset-${preset.id}`}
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
            aria-label="Rotary Speaker Cabinet operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_ROTARY_SPEAKER_CABINET_MODES.map((rotaryMode: AudioRotarySpeakerCabinetMode) => {
              const pressed = isActive && config.mode === rotaryMode;
              return (
                <Button
                  key={rotaryMode}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-rotary-speaker-cabinet-mode-${rotaryMode}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        mode: rotaryMode,
                        dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.85,
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioRotarySpeakerCabinetModeLabel(rotaryMode)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Horn Rotor Rate (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.hornRateHz.toFixed(2)} Hz
                </Text>
              </HStack>
              <Slider
                aria-label="Horn Rotor Rate (Hz)"
                data-testid="audio-rotary-speaker-cabinet-horn-rate-slider"
                min={0.2}
                max={9.0}
                step={0.1}
                value={[config.hornRateHz]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      hornRateHz: value,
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
                  Drum Rotor Rate (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.drumRateHz.toFixed(2)} Hz
                </Text>
              </HStack>
              <Slider
                aria-label="Drum Rotor Rate (Hz)"
                data-testid="audio-rotary-speaker-cabinet-drum-rate-slider"
                min={0.2}
                max={7.5}
                step={0.1}
                value={[config.drumRateHz]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      drumRateHz: value,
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
                  Horn/Drum Crossover (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.crossoverHz)} Hz
                </Text>
              </HStack>
              <Slider
                aria-label="Horn/Drum Crossover (Hz)"
                data-testid="audio-rotary-speaker-cabinet-crossover-slider"
                min={400}
                max={1600}
                step={20}
                value={[config.crossoverHz]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      crossoverHz: value,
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
                  Doppler Pitch Depth (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.dopplerDepth * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Doppler Pitch Depth (%)"
                data-testid="audio-rotary-speaker-cabinet-doppler-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.dopplerDepth * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      dopplerDepth: value / 100,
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
                  Tube Preamp Overdrive (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.tubeDrive * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Tube Preamp Overdrive (%)"
                data-testid="audio-rotary-speaker-cabinet-tube-drive-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.tubeDrive * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      tubeDrive: value / 100,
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
                  Stereo Mic Spread (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.stereoMicSpread * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Mic Spread (%)"
                data-testid="audio-rotary-speaker-cabinet-spread-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.stereoMicSpread * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      stereoMicSpread: value / 100,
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
                  Cabinet Resonance (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.cabinetResonance * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Cabinet Resonance (%)"
                data-testid="audio-rotary-speaker-cabinet-resonance-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.cabinetResonance * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      cabinetResonance: value / 100,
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
                aria-label="Rotary Cabinet Dry/Wet Mix (%)"
                data-testid="audio-rotary-speaker-cabinet-mix-slider"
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
                aria-label="Rotary Cabinet Output Trim (dB)"
                data-testid="audio-rotary-speaker-cabinet-trim-slider"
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
            <Badge variant="neutral" label={`Horn ${telemetry.hornRpm.toFixed(0)} RPM`} />
            <Badge variant="neutral" label={`Drum ${telemetry.drumRpm.toFixed(0)} RPM`} />
            <Badge
              variant="neutral"
              label={`Doppler ±${telemetry.dopplerCentsPeak.toFixed(1)}c`}
            />
            <Badge
              variant="neutral"
              label={`Cab +${telemetry.cabinetResonanceDb.toFixed(1)} dB`}
            />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-rotary-speaker-cabinet-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
