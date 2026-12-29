/**
 * Pure, zero-dependency Audio Stem & Dialogue/Music/SFX Submix Bus Routing Engine.
 *
 * Provides immutable, deeply frozen submix bus configurations (`dialogue`, `music`,
 * `sfx`, `master`), track-to-bus routing assignments, Solo/Mute precedence,
 * finite-safe dB gain clamping (`[-24, +12]` dB), effective linear gain calculation,
 * and deterministic stem export plan generation.
 */

export type AudioBusRole = 'dialogue' | 'music' | 'sfx' | 'master';

export interface AudioSubmixBusConfig {
  readonly role: AudioBusRole;
  readonly label: string;
  readonly shortLabel: string;
  readonly filenameSlug: string;
  readonly description: string;
  readonly defaultGainDb: number;
}

export interface AudioBusChannelState {
  readonly role: AudioBusRole;
  readonly muted: boolean;
  readonly soloed: boolean;
  readonly gainDb: number;
}

export type AudioBusAssignmentMap = ReadonlyMap<string, AudioBusRole>;

export type AudioBusMixState = ReadonlyMap<AudioBusRole, AudioBusChannelState>;

export interface StemTrackDescriptor {
  readonly id: string;
  readonly label?: string;
  readonly type?: string;
  readonly muted?: boolean;
}

export interface StemExportPlanItem {
  readonly role: AudioBusRole;
  readonly label: string;
  readonly trackIds: readonly string[];
  readonly trackCount: number;
  readonly gainDb: number;
  readonly filenameSlug: string;
}

export const MIN_BUS_GAIN_DB = -24;
export const MAX_BUS_GAIN_DB = 12;

const DIALOGUE_BUS: AudioSubmixBusConfig = Object.freeze({
  role: 'dialogue',
  label: 'Dialogue',
  shortLabel: 'DX',
  filenameSlug: 'stem-dialogue',
  description: 'Primary speech, voiceover, narration, and interview dialogue bus.',
  defaultGainDb: 0,
});

const MUSIC_BUS: AudioSubmixBusConfig = Object.freeze({
  role: 'music',
  label: 'Music',
  shortLabel: 'MX',
  filenameSlug: 'stem-music',
  description: 'Background score, music beds, and soundtrack bus.',
  defaultGainDb: 0,
});

const SFX_BUS: AudioSubmixBusConfig = Object.freeze({
  role: 'sfx',
  label: 'SFX',
  shortLabel: 'FX',
  filenameSlug: 'stem-sfx',
  description: 'Sound effects, foley, transitions, and ambience bus.',
  defaultGainDb: 0,
});

const MASTER_BUS: AudioSubmixBusConfig = Object.freeze({
  role: 'master',
  label: 'Master',
  shortLabel: 'MST',
  filenameSlug: 'stem-master',
  description: 'Final summed stereo master output bus.',
  defaultGainDb: 0,
});

/** Frozen list of all 4 Pro-NLE audio submix buses. */
export const AUDIO_SUBMIX_BUSES: readonly AudioSubmixBusConfig[] = Object.freeze([
  DIALOGUE_BUS,
  MUSIC_BUS,
  SFX_BUS,
  MASTER_BUS,
]);

/** Frozen list of the 3 stem submix buses (Dialogue, Music, SFX) for mixer UI controls. */
export const AUDIO_STEM_BUSES: readonly AudioSubmixBusConfig[] = Object.freeze([
  DIALOGUE_BUS,
  MUSIC_BUS,
  SFX_BUS,
]);

/** CodeQL-clean ReadonlyMap lookup by bus role (zero dynamic bracket indexing). */
export const AUDIO_SUBMIX_BUS_MAP: ReadonlyMap<AudioBusRole, AudioSubmixBusConfig> = new Map(
  AUDIO_SUBMIX_BUSES.map((bus) => [bus.role, bus]),
);

function clampBusGainDb(gainDb: number): number {
  if (typeof gainDb !== 'number' || !Number.isFinite(gainDb)) {
    return 0;
  }
  const clamped = Math.max(MIN_BUS_GAIN_DB, Math.min(MAX_BUS_GAIN_DB, gainDb));
  const rounded = Math.round(clamped * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function normalizeBusRole(role: string): AudioBusRole {
  return AUDIO_SUBMIX_BUS_MAP.has(role as AudioBusRole) ? (role as AudioBusRole) : 'master';
}

function createDefaultChannelState(role: AudioBusRole): AudioBusChannelState {
  const config = AUDIO_SUBMIX_BUS_MAP.get(role) ?? MASTER_BUS;
  return Object.freeze({
    role: config.role,
    muted: false,
    soloed: false,
    gainDb: config.defaultGainDb,
  });
}

/**
 * Creates a fresh default mix state for all 4 submix buses (`dialogue`, `music`,
 * `sfx`, `master`) at `0 dB`, unmuted, and unsoloed.
 */
export function createDefaultBusMixState(): AudioBusMixState {
  const next = new Map<AudioBusRole, AudioBusChannelState>();
  for (const bus of AUDIO_SUBMIX_BUSES) {
    next.set(bus.role, createDefaultChannelState(bus.role));
  }
  return next;
}

/**
 * Infers a sensible default submix bus role from a track's label and type.
 */
export function inferDefaultBusRole(track: StemTrackDescriptor): AudioBusRole {
  const label = (track.label ?? '').toLowerCase();
  if (
    label.includes('sfx') ||
    label.includes('effect') ||
    label.includes('foley') ||
    label.includes('ambien') ||
    label.includes('fx')
  ) {
    return 'sfx';
  }
  if (
    label.includes('music') ||
    label.includes('bgm') ||
    label.includes('score') ||
    label.includes('song') ||
    label.includes('bed')
  ) {
    return 'music';
  }
  if (
    label.includes('dialog') ||
    label.includes('voice') ||
    label.includes('vocal') ||
    label.includes('narrat') ||
    label.includes('mic') ||
    label.includes('speech')
  ) {
    return 'dialogue';
  }
  if (track.type === 'audio') {
    return 'music';
  }
  return 'dialogue';
}

/**
 * Returns a new assignment Map routing `trackId` to `role` without mutating
 * the input `assignments` map. Empty/whitespace track IDs are ignored safely.
 */
export function assignTrackToBus(
  assignments: AudioBusAssignmentMap,
  trackId: string,
  role: AudioBusRole,
): AudioBusAssignmentMap {
  const next = new Map<string, AudioBusRole>(assignments);
  const trimmedId = typeof trackId === 'string' ? trackId.trim() : '';
  if (trimmedId.length === 0) {
    return next;
  }
  next.set(trimmedId, normalizeBusRole(role));
  return next;
}

function updateBusChannel(
  state: AudioBusMixState,
  role: AudioBusRole,
  updater: (current: AudioBusChannelState) => AudioBusChannelState,
): AudioBusMixState {
  const safeRole = normalizeBusRole(role);
  const next = new Map<AudioBusRole, AudioBusChannelState>();
  for (const bus of AUDIO_SUBMIX_BUSES) {
    const existing = state.get(bus.role) ?? createDefaultChannelState(bus.role);
    next.set(bus.role, bus.role === safeRole ? updater(existing) : existing);
  }
  return next;
}

/**
 * Returns a new bus mix state with `role` mute updated (immutable).
 */
export function setBusMute(
  state: AudioBusMixState,
  role: AudioBusRole,
  muted: boolean,
): AudioBusMixState {
  return updateBusChannel(state, role, (current) =>
    Object.freeze({
      role: current.role,
      muted: Boolean(muted),
      soloed: current.soloed,
      gainDb: current.gainDb,
    }),
  );
}

/**
 * Returns a new bus mix state with `role` solo updated (immutable).
 */
export function setBusSolo(
  state: AudioBusMixState,
  role: AudioBusRole,
  soloed: boolean,
): AudioBusMixState {
  return updateBusChannel(state, role, (current) =>
    Object.freeze({
      role: current.role,
      muted: current.muted,
      soloed: Boolean(soloed),
      gainDb: current.gainDb,
    }),
  );
}

/**
 * Returns a new bus mix state with `role` gain clamped to `[-24, +12]` dB
 * (finite-safe, immutable).
 */
export function setBusGainDb(
  state: AudioBusMixState,
  role: AudioBusRole,
  gainDb: number,
): AudioBusMixState {
  const safeGain = clampBusGainDb(gainDb);
  return updateBusChannel(state, role, (current) =>
    Object.freeze({
      role: current.role,
      muted: current.muted,
      soloed: current.soloed,
      gainDb: safeGain,
    }),
  );
}

function hasAnySoloedBus(busState: AudioBusMixState): boolean {
  for (const bus of AUDIO_SUBMIX_BUSES) {
    if (busState.get(bus.role)?.soloed) {
      return true;
    }
  }
  return false;
}

/**
 * Computes the effective linear amplitude multiplier for a track based on its
 * assigned submix bus and the current `busState`:
 * - If the `master` bus or the track's assigned bus is muted -> `0`.
 * - If any bus is soloed and the track's assigned bus is not soloed -> `0`.
 * - Otherwise returns `10^(effectiveGainDb / 20)` combining the bus gain (and
 *   master bus gain when routed through a stem bus).
 */
export function computeEffectiveTrackBusGain(
  trackId: string,
  assignments: AudioBusAssignmentMap,
  busState: AudioBusMixState,
): number {
  const trimmedId = typeof trackId === 'string' ? trackId.trim() : '';
  const role: AudioBusRole =
    trimmedId.length > 0 ? normalizeBusRole(assignments.get(trimmedId) ?? 'master') : 'master';

  const masterState = busState.get('master') ?? createDefaultChannelState('master');
  if (masterState.muted) {
    return 0;
  }

  const busChannel = busState.get(role) ?? createDefaultChannelState(role);
  if (busChannel.muted) {
    return 0;
  }

  const anySoloed = hasAnySoloedBus(busState);
  if (anySoloed && !busChannel.soloed) {
    return 0;
  }

  const busGainDb = clampBusGainDb(busChannel.gainDb);
  const masterGainDb = clampBusGainDb(masterState.gainDb);
  const combinedDb = role === 'master' ? masterGainDb : busGainDb + masterGainDb;
  const linear = Math.pow(10, combinedDb / 20);
  return Number.isFinite(linear) ? linear : 1;
}

/**
 * Builds an immutable list of active (non-muted, solo-respecting, non-empty)
 * stem export descriptors ordered by `AUDIO_SUBMIX_BUSES`.
 */
export function buildStemExportPlan(
  tracks: readonly StemTrackDescriptor[],
  assignments: AudioBusAssignmentMap,
  busState: AudioBusMixState,
): readonly StemExportPlanItem[] {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return Object.freeze([]);
  }

  const masterState = busState.get('master') ?? createDefaultChannelState('master');
  if (masterState.muted) {
    return Object.freeze([]);
  }

  const anySoloed = hasAnySoloedBus(busState);
  const grouped = new Map<AudioBusRole, string[]>();
  for (const bus of AUDIO_SUBMIX_BUSES) {
    grouped.set(bus.role, []);
  }

  for (const track of tracks) {
    if (!track || typeof track.id !== 'string') continue;
    const trimmedId = track.id.trim();
    if (trimmedId.length === 0 || track.muted === true) continue;
    const role = normalizeBusRole(assignments.get(trimmedId) ?? 'master');
    grouped.get(role)?.push(trimmedId);
  }

  const plan: StemExportPlanItem[] = [];
  for (const bus of AUDIO_SUBMIX_BUSES) {
    const channel = busState.get(bus.role) ?? createDefaultChannelState(bus.role);
    if (channel.muted) continue;
    if (anySoloed && !channel.soloed) continue;

    const trackIds = grouped.get(bus.role) ?? [];
    if (trackIds.length === 0) continue;

    plan.push(
      Object.freeze({
        role: bus.role,
        label: bus.label,
        trackIds: Object.freeze([...trackIds]),
        trackCount: trackIds.length,
        gainDb: clampBusGainDb(channel.gainDb),
        filenameSlug: bus.filenameSlug,
      }),
    );
  }

  return Object.freeze(plan);
}
