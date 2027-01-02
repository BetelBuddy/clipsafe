import { useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES,
  AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS,
  AUDIO_TAPE_DELAY_SYNC_DIVISIONS,
  analyzeAudioTapeDelaySpringMatrixTelemetry,
  createBypassAudioTapeDelaySpringMatrixConfig,
  getAudioTapeDelaySpringMatrixModeLabel,
  getAudioTapeDelaySpringMatrixPresetById,
  getAudioTapeDelaySyncDivisionLabel,
  isAudioTapeDelaySpringMatrixBypassed,
  sanitizeAudioTapeDelaySpringMatrixConfig,
  summarizeAudioTapeDelaySpringMatrixConfig,
  type AudioTapeDelaySpringMatrixConfig,
  type AudioTapeDelaySpringMatrixMode,
  type AudioTapeDelaySpringMatrixPresetId,
  type AudioTapeDelaySyncDivision,
} from '@/lib/audioTapeDelaySpringMatrixEngine';

export interface AudioTapeDelaySpringMatrixPanelProps {
  onAudioTapeDelaySpringMatrixChange?: (
    config: Readonly<AudioTapeDelaySpringMatrixConfig>,
    summary: string,
  ) => void;
}

export function AudioTapeDelaySpringMatrixPanel({
  onAudioTapeDelaySpringMatrixChange,
}: AudioTapeDelaySpringMatrixPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activePresetId, setActivePresetId] =
    useState<AudioTapeDelaySpringMatrixPresetId | null>(null);
  const [config, setConfig] = useState<Readonly<AudioTapeDelaySpringMatrixConfig>>(() =>
    createBypassAudioTapeDelaySpringMatrixConfig(),
  );

  const summary = useMemo(() => summarizeAudioTapeDelaySpringMatrixConfig(config), [config]);
  const telemetry = useMemo(
    () => analyzeAudioTapeDelaySpringMatrixTelemetry(config),
    [config],
  );

  const commitConfig = (
    nextConfig: Partial<AudioTapeDelaySpringMatrixConfig>,
    presetId: AudioTapeDelaySpringMatrixPresetId | null,
  ) => {
    const sanitized = sanitizeAudioTapeDelaySpringMatrixConfig(nextConfig);
    setConfig(sanitized);
    setActivePresetId(presetId);
    onAudioTapeDelaySpringMatrixChange?.(
      sanitized,
      summarizeAudioTapeDelaySpringMatrixConfig(sanitized),
    );
  };

  const handleSelectPreset = (presetId: AudioTapeDelaySpringMatrixPresetId) => {
    const preset = getAudioTapeDelaySpringMatrixPresetById(presetId);
    if (!preset) return;
    commitConfig(preset.config, preset.id);
  };

  const handleReset = () => {
    commitConfig(createBypassAudioTapeDelaySpringMatrixConfig(), null);
  };

  const isActive = !isAudioTapeDelaySpringMatrixBypassed(config);

  return (
    <VStack gap={1.5} data-testid="audio-tape-delay-spring-matrix-panel">
      <HStack align="center" justify="between" gap={1.5}>
        <HStack align="center" gap={1.5}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="audio-tape-delay-spring-matrix-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-6 px-1.5 text-3xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {expanded ? '▾' : '▸'} Tape Delay Matrix, Spring Tank &amp; M/S Ducking
          </Button>
          <Badge variant={isActive ? 'success' : 'neutral'} label={isActive ? 'Active' : 'Bypass'} />
        </HStack>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="audio-tape-delay-spring-matrix-reset"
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
            aria-label="Tape Delay & Spring Matrix studio presets"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS.map((preset) => {
              const pressed = activePresetId === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'outline'}
                  data-testid={`audio-tape-delay-spring-matrix-preset-${preset.id}`}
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
            aria-label="Tape Delay & Spring Matrix operating modes"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES.map(
              (matrixMode: AudioTapeDelaySpringMatrixMode) => {
                const pressed = isActive && config.mode === matrixMode;
                return (
                  <Button
                    key={matrixMode}
                    type="button"
                    size="sm"
                    variant={pressed ? 'secondary' : 'ghost'}
                    data-testid={`audio-tape-delay-spring-matrix-mode-${matrixMode}`}
                    aria-pressed={pressed}
                    onClick={() =>
                      commitConfig(
                        {
                          ...config,
                          enabled: true,
                          mode: matrixMode,
                          dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                        },
                        null,
                      )
                    }
                    className="h-6 px-2 text-3xs"
                  >
                    {getAudioTapeDelaySpringMatrixModeLabel(matrixMode)}
                  </Button>
                );
              },
            )}
          </HStack>

          <HStack
            role="group"
            aria-label="Tape Delay tempo sync divisions"
            align="center"
            wrap="wrap"
            gap={1}
          >
            {AUDIO_TAPE_DELAY_SYNC_DIVISIONS.map((division: AudioTapeDelaySyncDivision) => {
              const pressed = config.syncDivision === division;
              return (
                <Button
                  key={division}
                  type="button"
                  size="sm"
                  variant={pressed ? 'secondary' : 'ghost'}
                  data-testid={`audio-tape-delay-spring-matrix-sync-${division}`}
                  aria-pressed={pressed}
                  onClick={() =>
                    commitConfig(
                      {
                        ...config,
                        enabled: true,
                        syncDivision: division,
                        dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                      },
                      null,
                    )
                  }
                  className="h-6 px-2 text-3xs"
                >
                  {getAudioTapeDelaySyncDivisionLabel(division)}
                </Button>
              );
            })}
          </HStack>

          <Divider variant="subtle" />

          <VStack gap={1.5}>
            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tempo Sync (BPM)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.tempoBpm.toFixed(0)} BPM ({telemetry.effectiveDelayMs.toFixed(1)} ms)
                </Text>
              </HStack>
              <Slider
                aria-label="Tempo Sync (BPM)"
                data-testid="audio-tape-delay-spring-matrix-tempo-slider"
                min={40}
                max={220}
                step={2}
                value={[config.tempoBpm]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      tempoBpm: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tape Feedback (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.feedback * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Tape Feedback (%)"
                data-testid="audio-tape-delay-spring-matrix-feedback-slider"
                min={0}
                max={92}
                step={2}
                value={[Math.round(config.feedback * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      feedback: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Wow &amp; Flutter Pitch Drift (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.wowFlutterDepth * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Wow & Flutter Pitch Drift (%)"
                data-testid="audio-tape-delay-spring-matrix-wow-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.wowFlutterDepth * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      wowFlutterDepth: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tape Head Saturation (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.tapeSaturation * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Tape Head Saturation (%)"
                data-testid="audio-tape-delay-spring-matrix-sat-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.tapeSaturation * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      tapeSaturation: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Tape HF Roll-Off (Hz)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {(config.hfRolloffHz / 1000).toFixed(1)} kHz
                </Text>
              </HStack>
              <Slider
                aria-label="Tape HF Roll-Off (Hz)"
                data-testid="audio-tape-delay-spring-matrix-hf-slider"
                min={1500}
                max={16000}
                step={250}
                value={[config.hfRolloffHz]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      hfRolloffHz: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  3-Spring Tank Mix (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.springMix * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="3-Spring Tank Mix (%)"
                data-testid="audio-tape-delay-spring-matrix-spring-mix-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.springMix * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      springMix: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Spring Drip &amp; Dwell (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.springDwell * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Spring Drip & Dwell (%)"
                data-testid="audio-tape-delay-spring-matrix-dwell-slider"
                min={0}
                max={100}
                step={2}
                value={[Math.round(config.springDwell * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      springDwell: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  M/S Echo Ducking Threshold (dBFS)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {config.duckingThresholdDb.toFixed(0)} dBFS
                </Text>
              </HStack>
              <Slider
                aria-label="M/S Echo Ducking Threshold (dBFS)"
                data-testid="audio-tape-delay-spring-matrix-duck-slider"
                min={-48}
                max={0}
                step={1}
                value={[config.duckingThresholdDb]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      duckingThresholdDb: value,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
                    },
                    null,
                  );
                }}
              />
            </VStack>

            <VStack gap={0.5}>
              <HStack align="center" justify="between" gap={1}>
                <Text as="span" className="text-3xs text-muted-foreground">
                  Stereo Ping-Pong Width (%)
                </Text>
                <Text as="span" className="text-3xs font-mono text-muted-foreground">
                  {Math.round(config.stereoPingPongWidth * 100)}%
                </Text>
              </HStack>
              <Slider
                aria-label="Stereo Ping-Pong Width (%)"
                data-testid="audio-tape-delay-spring-matrix-width-slider"
                min={0}
                max={200}
                step={5}
                value={[Math.round(config.stereoPingPongWidth * 100)]}
                onValueChange={([value]) => {
                  if (value === undefined) return;
                  commitConfig(
                    {
                      ...config,
                      enabled: true,
                      stereoPingPongWidth: value / 100,
                      dryWetMix: config.dryWetMix > 0 ? config.dryWetMix : 0.38,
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
                aria-label="Tape Delay & Spring Matrix Dry/Wet Mix (%)"
                data-testid="audio-tape-delay-spring-matrix-mix-slider"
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
          </VStack>

          <HStack align="center" wrap="wrap" gap={1.5}>
            <Badge variant="neutral" label={`Delay ${telemetry.effectiveDelayMs.toFixed(1)} ms`} />
            <Badge variant="neutral" label={`Heads ${telemetry.activeHeadCount} · Tank ${telemetry.springDecaySeconds.toFixed(2)}s`} />
            <Badge variant="neutral" label={`Duck -${telemetry.estimatedDuckingDb.toFixed(1)} dB`} />
            <Badge variant="neutral" label={`Width ${telemetry.stereoWidthPct}%`} />
          </HStack>

          <Text
            as="p"
            color="secondary"
            aria-live="polite"
            data-testid="audio-tape-delay-spring-matrix-status"
            className="text-3xs font-mono"
          >
            {summary}
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
