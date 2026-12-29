import { useEffect, useCallback, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { findAdjacentChapterTime } from '@/lib/chapters';
import { useSingleCharShortcutsPreference } from '@/lib/shortcutPreferences';

const toolPaths = [
  '/app/trim', '/app/compress', '/app/convert', '/app/merge',
  '/app/audio', '/app/resize', '/app/subtitles', '/tools',
];

export const SHORTCUTS = [
  { keys: ['Space'], action: 'Play / Pause' },
  { keys: ['J'], action: 'Play reverse (tap for speed)' },
  { keys: ['K'], action: 'Pause / Stop' },
  { keys: ['L'], action: 'Play forward (tap for speed)' },
  { keys: ['S'], action: 'Split clip at playhead' },
  { keys: ['I'], action: 'Set In point at playhead (Editor)' },
  { keys: ['O'], action: 'Set Out point at playhead (Editor) / Open file' },
  { keys: ['Alt', 'X'], action: 'Clear In/Out export range' },
  { keys: ['M'], action: 'Add chapter marker at playhead' },
  { keys: ['Del'], action: 'Delete selected clips' },
  { keys: ['Shift', 'Del'], action: 'Ripple delete selected clip' },
  { keys: ['Ctrl/Cmd', 'D'], action: 'Duplicate selected clip' },
  { keys: ['Ctrl', 'Z'], action: 'Undo' },
  { keys: ['Ctrl', 'Y'], action: 'Redo' },
  { keys: ['Ctrl', 'A'], action: 'Select all clips' },
  { keys: ['1–8'], action: 'Switch to tool 1–8' },
  { keys: [',', '.'], action: 'Step backward / forward 1 frame' },
  { keys: ['←'], action: 'Seek back 5s / 1 frame (Shift)' },
  { keys: ['→'], action: 'Seek forward 5s / 1 frame (Shift)' },
  { keys: ['Alt', '← / →'], action: 'Jump to prev / next chapter (or nudge clip)' },
  { keys: ['Alt', '↑ / ↓'], action: 'Move focused clip across tracks' },
  { keys: ['+'], action: 'Zoom in timeline' },
  { keys: ['-'], action: 'Zoom out timeline' },
  { keys: ['Shift', 'Z'], action: 'Zoom timeline to fit project' },
  { keys: ['Home'], action: 'Go to start' },
  { keys: ['End'], action: 'Go to end' },
  { keys: ['Ctrl', 'Enter'], action: 'Start processing' },
  { keys: ['Esc'], action: 'Cancel / close modals' },
  { keys: ['?'], action: 'Show keyboard shortcuts' },
];

// JKL shuttle speeds
const JKL_SPEEDS = [0, 0.5, 1, 2, 4, 8];

export function useKeyboardShortcuts() {
  const [showHelp, setShowHelp] = useState(false);
  const [jklDirection, setJklDirection] = useState<'forward' | 'reverse' | 'stopped'>('stopped');
  const [jklSpeedIndex, setJklSpeedIndex] = useState(0);
  const [singleCharShortcutsEnabled, setSingleCharShortcutsEnabled] = useSingleCharShortcutsPreference();
  const navigate = useNavigate();
  const location = useLocation();
  const fileUrl = useVideoStore((s) => s.fileUrl);
  const isEditor = location.pathname === '/editor';

  const handleKey = useCallback((e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const elTarget = e.target instanceof Element ? e.target : null;
    const tag = elTarget?.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target?.isContentEditable ||
      elTarget?.getAttribute('contenteditable') === 'true' ||
      elTarget?.getAttribute('contenteditable') === '' ||
      Boolean(elTarget?.closest('[contenteditable="true"], [contenteditable=""]'))
    ) {
      return;
    }
    if (elTarget?.closest('button, a, [role="button"]') && (e.code === 'Space' || e.key === 'Enter')) return;

    const isInteractiveButton = tag === 'BUTTON' || elTarget?.getAttribute('role') === 'button';
    const isSliderOrOverlay =
      elTarget?.getAttribute('role') === 'slider' ||
      Boolean(elTarget?.closest('[role="slider"], [data-caption-overlay="true"]'));

    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    // ? — help (single-character shortcut; disabled when WCAG 2.1.4 toggle is off)
    if (singleCharShortcutsEnabled && (e.key === '?' || (e.shiftKey && e.key === '/'))) {
      e.preventDefault();
      setShowHelp(v => !v);
      return;
    }

    // Escape
    if (e.key === 'Escape') {
      setShowHelp(false);
      return;
    }

    // Editor-specific shortcuts
    if (isEditor) {
      const store = useEditorStore.getState();

      // Space — play/pause (do not hijack native/ARIA button activation)
      if (singleCharShortcutsEnabled && (e.code === 'Space' || e.key === ' ')) {
        if (isInteractiveButton) return;
        e.preventDefault();
        if (store.playbackRate < 0) {
          store.setPlaybackRate(1);
        }
        store.setPlaying(!store.isPlaying);
        setJklDirection('stopped');
        setJklSpeedIndex(0);
        return;
      }

      // J — reverse playback (NLE shuttle)
      if (singleCharShortcutsEnabled && key === 'j' && !ctrl) {
        e.preventDefault();
        if (jklDirection === 'reverse' && store.isPlaying && store.playbackRate < 0) {
          const newIndex = Math.min(jklSpeedIndex + 1, JKL_SPEEDS.length - 1);
          setJklSpeedIndex(newIndex);
          store.setPlaybackRate(-JKL_SPEEDS[newIndex]);
        } else {
          setJklDirection('reverse');
          setJklSpeedIndex(2);
          store.setPlaybackRate(-1);
          store.setPlaying(true);
        }
        return;
      }

      // K — stop/pause (NLE shuttle)
      if (singleCharShortcutsEnabled && key === 'k' && !ctrl) {
        e.preventDefault();
        store.setPlaying(false);
        store.setPlaybackRate(1);
        setJklDirection('stopped');
        setJklSpeedIndex(0);
        return;
      }

      // L — forward playback (NLE shuttle)
      if (singleCharShortcutsEnabled && key === 'l' && !ctrl) {
        e.preventDefault();
        if (jklDirection === 'forward' && store.isPlaying && store.playbackRate > 0) {
          const newIndex = Math.min(jklSpeedIndex + 1, JKL_SPEEDS.length - 1);
          setJklSpeedIndex(newIndex);
          store.setPlaybackRate(JKL_SPEEDS[newIndex]);
        } else {
          setJklDirection('forward');
          setJklSpeedIndex(2);
          store.setPlaybackRate(1);
          store.setPlaying(true);
        }
        return;
      }

      // S — split
      if (singleCharShortcutsEnabled && key === 's' && !ctrl) {
        e.preventDefault();
        store.splitClipAtPlayhead();
        return;
      }

      // M — add chapter marker at playhead (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && key === 'm' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.addChapter(store.playhead);
        return;
      }

      // I — set In point at playhead (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && key === 'i' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.setInPoint(store.playhead);
        return;
      }

      // O — set Out point at playhead (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && key === 'o' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.setOutPoint(store.playhead);
        return;
      }

      // Alt+X — clear In/Out export range
      if (e.altKey && !ctrl && key === 'x') {
        e.preventDefault();
        store.clearInOutRange();
        return;
      }

      // Shift+Delete/Backspace — ripple delete selected clip(s)
      if (e.shiftKey && !ctrl && !e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        store.rippleDeleteSelected();
        return;
      }

      // Delete/Backspace — delete selected
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        store.deleteSelected();
        return;
      }

      // , and . — step backward / forward by exactly 1 frame (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && !ctrl && !e.altKey && e.key === ',') {
        e.preventDefault();
        store.stepFrame(-1);
        return;
      }
      if (singleCharShortcutsEnabled && !ctrl && !e.altKey && e.key === '.') {
        e.preventDefault();
        store.stepFrame(1);
        return;
      }

      // Shift+Z — zoom timeline to fit full project duration
      if (e.shiftKey && !ctrl && !e.altKey && key === 'z') {
        e.preventDefault();
        store.zoomToFit();
        return;
      }

      // Ctrl+D / Cmd+D — duplicate selected clip(s)
      if (ctrl && key === 'd') {
        e.preventDefault();
        if (store.selection.length === 1) {
          store.duplicateClip(store.selection[0]);
        } else {
          store.duplicateSelected();
        }
        return;
      }

      // Ctrl+Z — undo
      if (ctrl && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
        return;
      }

      // Ctrl+Y or Ctrl+Shift+Z — redo
      if ((ctrl && key === 'y') || (ctrl && e.shiftKey && key === 'z')) {
        e.preventDefault();
        store.redo();
        return;
      }

      // Ctrl+A — select all
      if (ctrl && key === 'a') {
        e.preventDefault();
        store.selectAll();
        return;
      }

      // +/- — zoom
      if (singleCharShortcutsEnabled && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        store.setZoom(store.zoom * 1.2);
        return;
      }
      if (singleCharShortcutsEnabled && e.key === '-') {
        e.preventDefault();
        store.setZoom(store.zoom * 0.8);
        return;
      }

      // Home/End (skip when a slider or overlay handles its own navigation)
      if (e.key === 'Home') {
        if (isSliderOrOverlay) return;
        e.preventDefault();
        store.setPlayhead(0);
        return;
      }
      if (e.key === 'End') {
        if (isSliderOrOverlay) return;
        e.preventDefault();
        store.setPlayhead(store.duration);
        return;
      }

      // Alt+ArrowLeft / Alt+ArrowRight — jump to previous / next chapter marker
      // (Focused clips handle Alt+Arrow first via e.preventDefault() for clip nudging.)
      if (e.altKey && !ctrl && !isSliderOrOverlay && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const direction = e.key === 'ArrowLeft' ? 'prev' : 'next';
        const targetTime = findAdjacentChapterTime(store.chapters, store.playhead, direction);
        if (targetTime !== null) {
          e.preventDefault();
          store.setPlayhead(targetTime);
          return;
        }
      }

      // Arrow keys — seek (preserve Alt+Arrow for clip nudging and arrows for sliders/overlays)
      if (e.key === 'ArrowLeft') {
        if (e.altKey || isSliderOrOverlay) return;
        e.preventDefault();
        store.setPlayhead(store.playhead - (e.shiftKey ? 1 / 30 : 5));
        return;
      }
      if (e.key === 'ArrowRight') {
        if (e.altKey || isSliderOrOverlay) return;
        e.preventDefault();
        store.setPlayhead(store.playhead + (e.shiftKey ? 1 / 30 : 5));
        return;
      }
    }

    // O or I — open file picker on non-editor routes
    if (!isEditor && singleCharShortcutsEnabled && (key === 'o' || key === 'i')) {
      if (ctrl || e.altKey) return; // don't intercept Ctrl+I / Alt+O
      e.preventDefault();
      const input = document.querySelector<HTMLInputElement>('input[type="file"]');
      input?.click();
      return;
    }

    // 1-8 — tool switch (non-editor)
    if (!isEditor) {
      // Ctrl+Enter / Cmd+Enter — trigger primary tool processing button
      if (ctrl && e.key === 'Enter') {
        const primaryBtn =
          document.querySelector<HTMLButtonElement>('button[data-testid="tool-primary-action"]:not(:disabled)') ||
          document.querySelector<HTMLButtonElement>('main button[type="submit"]:not(:disabled)');
        if (primaryBtn) {
          e.preventDefault();
          primaryBtn.click();
          return;
        }
      }

      if (singleCharShortcutsEnabled) {
        const num = parseInt(e.key, 10);
        if (num >= 1 && num <= 8) {
          e.preventDefault();
          navigate(toolPaths[num - 1]);
          return;
        }

        // Space — play/pause video element (do not hijack button activation)
        if (e.code === 'Space') {
          if (isInteractiveButton) return;
          e.preventDefault();
          const video = document.querySelector<HTMLVideoElement>('video');
          if (video) {
            if (video.paused) {
              video.play().catch(e => console.error("Auto-play failed:", e));
            } else {
              video.pause();
            }
          }
          return;
        }
      }

      // Arrow keys — seek
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const video = document.querySelector<HTMLVideoElement>('video');
        if (video && fileUrl) {
          e.preventDefault();
          video.currentTime += e.key === 'ArrowLeft' ? -5 : 5;
        }
        return;
      }
    }
  }, [navigate, fileUrl, isEditor, jklDirection, jklSpeedIndex, singleCharShortcutsEnabled]);

  useEffect(() => {
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [handleKey]);

  return { showHelp, setShowHelp, singleCharShortcutsEnabled, setSingleCharShortcutsEnabled };
}
