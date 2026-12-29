import type { ClipTransform, TextClipConfig } from '@/stores/editorStore';

export type TextPresetId =
  | 'title-card'
  | 'lower-third'
  | 'subtle-caption'
  | 'callout-badge'
  | 'end-screen-cta';

export interface TextPreset {
  id: TextPresetId;
  label: string;
  description: string;
  defaultDuration: number;
  textContent: TextClipConfig;
  transform: Pick<ClipTransform, 'x' | 'y'>;
}

export const TEXT_PRESETS: readonly TextPreset[] = [
  {
    id: 'title-card',
    label: 'Title Card',
    description: 'Centered bold large title',
    defaultDuration: 4,
    textContent: {
      text: 'Title Card',
      fontSize: 56,
      fontFamily: 'Poppins, system-ui, sans-serif',
      color: '#ffffff',
      backgroundColor: 'transparent',
      align: 'center',
      bold: true,
      preset: 'title',
    },
    transform: { x: 0, y: 0 },
  },
  {
    id: 'lower-third',
    label: 'Lower Third',
    description: 'Bottom-left speaker/topic bar',
    defaultDuration: 4,
    textContent: {
      text: 'Speaker Name — Topic',
      fontSize: 28,
      fontFamily: 'Inter, system-ui, sans-serif',
      color: '#ffffff',
      backgroundColor: 'rgba(15, 23, 42, 0.78)',
      align: 'left',
      bold: true,
      preset: 'lower-third',
    },
    transform: { x: -24, y: 34 },
  },
  {
    id: 'subtle-caption',
    label: 'Subtle Caption',
    description: 'Bottom-center clean subtitle',
    defaultDuration: 4,
    textContent: {
      text: 'Add your caption here',
      fontSize: 26,
      fontFamily: 'Inter, system-ui, sans-serif',
      color: '#f8fafc',
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
      align: 'center',
      bold: false,
      preset: 'subtitle',
    },
    transform: { x: 0, y: 38 },
  },
  {
    id: 'callout-badge',
    label: 'Callout Badge',
    description: 'Top-right pill highlight',
    defaultDuration: 4,
    textContent: {
      text: 'NEW TIP',
      fontSize: 24,
      fontFamily: 'Poppins, system-ui, sans-serif',
      color: '#0f172a',
      backgroundColor: '#facc15',
      align: 'center',
      bold: true,
      preset: 'callout',
    },
    transform: { x: 30, y: -36 },
  },
  {
    id: 'end-screen-cta',
    label: 'End Screen CTA',
    description: 'Centered high-contrast call-to-action',
    defaultDuration: 4,
    textContent: {
      text: 'Subscribe & Watch Next',
      fontSize: 42,
      fontFamily: 'Poppins, system-ui, sans-serif',
      color: '#ffffff',
      backgroundColor: 'rgba(37, 99, 235, 0.92)',
      align: 'center',
      bold: true,
      preset: 'callout',
    },
    transform: { x: 0, y: 0 },
  },
] as const;

const TEXT_PRESET_MAP = new Map<string, TextPreset>(
  TEXT_PRESETS.map((preset) => [preset.id, preset]),
);

export function getTextPresetById(presetId: string): TextPreset | undefined {
  return TEXT_PRESET_MAP.get(presetId);
}

export function buildTextConfigFromPreset(
  preset: TextPreset,
  existingText?: string,
): TextClipConfig {
  return {
    ...preset.textContent,
    text: existingText !== undefined ? existingText : preset.textContent.text,
  };
}
