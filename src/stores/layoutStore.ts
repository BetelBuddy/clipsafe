import { create } from 'zustand';

export interface PanelSizes {
  mediaBin: number;
  preview: number;
  properties: number;
  timeline: number;
}

export type MobileEditorTab = 'preview' | 'timeline' | 'media' | 'tools' | 'properties' | 'captions' | 'ai';

interface LayoutState {
  panelSizes: PanelSizes;
  activeMobileTab: MobileEditorTab;
  showMediaBin: boolean;
  showProperties: boolean;
  showCaptions: boolean;
  theaterMode: boolean;

  setActiveMobileTab: (t: MobileEditorTab) => void;
  toggleShowMediaBin: () => void;
  toggleShowProperties: () => void;
  toggleShowCaptions: () => void;
  toggleTheaterMode: () => void;
}

const STORAGE_KEY = 'clipsafe_layout';

const DEFAULT_PANEL_SIZES: PanelSizes = { mediaBin: 18, preview: 52, properties: 30, timeline: 35 };

export function loadLayout(): PanelSizes {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.panelSizes && typeof parsed.panelSizes === 'object') {
        return {
          mediaBin: typeof parsed.panelSizes.mediaBin === 'number' ? parsed.panelSizes.mediaBin : DEFAULT_PANEL_SIZES.mediaBin,
          preview: typeof parsed.panelSizes.preview === 'number' ? parsed.panelSizes.preview : DEFAULT_PANEL_SIZES.preview,
          properties: typeof parsed.panelSizes.properties === 'number' ? parsed.panelSizes.properties : DEFAULT_PANEL_SIZES.properties,
          timeline: typeof parsed.panelSizes.timeline === 'number' ? parsed.panelSizes.timeline : DEFAULT_PANEL_SIZES.timeline,
        };
      }
    }
  } catch { /* Intentionally empty: localStorage might be blocked or corrupted */ }
  return { ...DEFAULT_PANEL_SIZES };
}

export const useLayoutStore = create<LayoutState>((set) => ({
  panelSizes: loadLayout(),
  activeMobileTab: 'preview',
  showMediaBin: true,
  showProperties: true,
  showCaptions: false,
  theaterMode: false,

  setActiveMobileTab: (t) => set({ activeMobileTab: t }),
  toggleShowMediaBin: () => set((s) => ({ showMediaBin: !s.showMediaBin })),
  toggleShowProperties: () => set((s) => ({ showProperties: !s.showProperties })),
  toggleShowCaptions: () => set((s) => ({ showCaptions: !s.showCaptions, showProperties: s.showCaptions ? s.showProperties : false })),
  toggleTheaterMode: () => set((s) => ({
    theaterMode: !s.theaterMode,
    showMediaBin: s.theaterMode ? true : false,
    showProperties: s.theaterMode ? true : false,
  })),
}));
