import { useEffect, useCallback, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { findAdjacentChapterTime } from '@/lib/chapters';
import { findAdjacentClipBoundaryTime } from '@/lib/timelineNavigation';
import { useSingleCharShortcutsPreference } from '@/lib/shortcutPreferences';

const toolPaths = [
  '/app/trim', '/app/compress', '/app/convert', '/app/merge',
  '/app/audio', '/app/resize', '/app/subtitles', '/tools',
];

export const SHORTCUTS = [
  { keys: ['Space'], action: 'Play / Pause' },
  { keys: ['J'], action: 'Shuttle reverse (-1x / -2x / -4x)' },
  { keys: ['K'], action: 'Shuttle pause & reset speed (1x)' },
  { keys: ['L'], action: 'Shuttle forward (1x / 2x / 4x)' },
  { keys: ['S'], action: 'Split clip at playhead' },
  { keys: ['Shift', 'S'], action: 'Toggle hover skimmer' },
  { keys: ['V / B / R / N / Y / U / G'], action: 'Switch edit tool (Select, Blade, Ripple, Roll, Slip, Slide, Range)' },
  { keys: ['Ctrl/Cmd', 'Shift', 'K'], action: 'Split all unlocked tracks at playhead' },
  { keys: ['Q'], action: 'Ripple trim clip start to playhead' },
  { keys: ['W'], action: 'Ripple trim clip end to playhead' },
  { keys: ['['], action: 'Trim clip start to playhead' },
  { keys: [']'], action: 'Trim clip end to playhead' },
  { keys: ['I'], action: 'Set In point at playhead (Editor)' },
  { keys: ['O'], action: 'Set Out point at playhead (Editor) / Open file' },
  { keys: ['Alt', 'X'], action: 'Clear In/Out export range' },
  { keys: [';'], action: 'Lift In/Out range (leave gap)' },
  { keys: ["'"], action: 'Extract In/Out range (ripple close gap)' },
  { keys: ['M'], action: 'Add chapter marker at playhead' },
  { keys: ['Del'], action: 'Delete selected clips' },
  { keys: ['Shift', 'Del'], action: 'Ripple delete selected clip' },
  { keys: ['Shift', 'E'], action: 'Disable / enable selected clip(s)' },
  { keys: ['Ctrl/Cmd', 'Shift', 'F'], action: 'Find clip or chapter on timeline' },
  { keys: ['Ctrl/Cmd', 'Shift', 'C'], action: 'Copy clip attributes' },
  { keys: ['Ctrl/Cmd', 'Shift', 'V'], action: 'Paste clip attributes' },
  { keys: ['Ctrl/Cmd', 'D'], action: 'Duplicate selected clip' },
  { keys: ['Ctrl', 'Z'], action: 'Undo' },
  { keys: ['Ctrl', 'Y'], action: 'Redo' },
  { keys: ['Ctrl/Cmd', 'A'], action: 'Select all unlocked clips' },
  { keys: ['Alt', 'A'], action: 'Select clips forward from playhead' },
  { keys: ['1–8'], action: 'Switch to tool 1–8' },
  { keys: [',', '.'], action: 'Step backward / forward 1 frame' },
  { keys: ['Shift', ', / .'], action: 'Nudge selected clips -/+ 1 frame' },
  { keys: ['Alt', ', / .'], action: 'Nudge selected clips -/+ 1 second' },
  { keys: ['←'], action: 'Seek back 5s / 1 frame (Shift)' },
  { keys: ['→'], action: 'Seek forward 5s / 1 frame (Shift)' },
  { keys: ['↑'], action: 'Jump to previous clip edit boundary' },
  { keys: ['↓'], action: 'Jump to next clip edit boundary' },
  { keys: ['Alt', '← / →'], action: 'Jump to prev / next chapter (or nudge clip)' },
  { keys: ['Alt', '↑ / ↓'], action: 'Move focused clip across tracks' },
  { keys: ['+'], action: 'Zoom in timeline' },
  { keys: ['-'], action: 'Zoom out timeline' },
  { keys: ['Shift', 'Z'], action: 'Zoom timeline to fit project' },
  { keys: ['Home'], action: 'Go to start' },
  { keys: ['End'], action: 'Go to end' },
  { keys: ['Ctrl', 'Enter'], action: 'Start processing' },
  { keys: ['Esc'], action: 'Clear selection / close modals' },
  { keys: ['?'], action: 'Show keyboard shortcuts' },
];

export function useKeyboardShortcuts() {
  const [showHelp, setShowHelp] = useState(false);
  const [showTimelineSearch, setShowTimelineSearch] = useState(false);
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
    const isDialogMenuOrListbox = Boolean(
      elTarget?.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="menubar"], [role="combobox"]'),
    );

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
      setShowTimelineSearch(false);
      if (isEditor) {
        useEditorStore.getState().clearSelection();
      }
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
        return;
      }

      // J — reverse playback (NLE shuttle: -1x -> -2x -> -4x)
      if (singleCharShortcutsEnabled && key === 'j' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.shuttleBackward();
        return;
      }

      // K — stop/pause (NLE shuttle: pause & reset rate to 1x)
      if (singleCharShortcutsEnabled && key === 'k' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.shuttlePause();
        return;
      }

      // L — forward playback (NLE shuttle: 1x -> 2x -> 4x)
      if (singleCharShortcutsEnabled && key === 'l' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.shuttleForward();
        return;
      }

      // Shift+S — toggle FCP-style hover skimmer (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && e.shiftKey && !ctrl && !e.altKey && key === 's') {
        e.preventDefault();
        store.toggleSkimmer();
        return;
      }

      // S — split
      if (singleCharShortcutsEnabled && key === 's' && !ctrl && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        store.splitClipAtPlayhead();
        return;
      }

      // Pro NLE Edit Tool Modes: V (Select), B (Blade), R (Ripple), N (Roll), Y (Slip), U (Slide), G (Range)
      if (singleCharShortcutsEnabled && !ctrl && !e.altKey && !e.shiftKey) {
        if (key === 'v') {
          e.preventDefault();
          store.setActiveTool('select');
          return;
        }
        if (key === 'b') {
          e.preventDefault();
          store.setActiveTool('blade');
          return;
        }
        if (key === 'r') {
          e.preventDefault();
          store.setActiveTool('ripple');
          return;
        }
        if (key === 'n') {
          e.preventDefault();
          store.setActiveTool('roll');
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          store.setActiveTool('slip');
          return;
        }
        if (key === 'u') {
          e.preventDefault();
          store.setActiveTool('slide');
          return;
        }
        if (key === 'g') {
          e.preventDefault();
          store.setActiveTool('range');
          return;
        }
      }

      // Q / W — ripple trim clip start / end to playhead (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && key === 'q' && !ctrl && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        store.trimClipStartToPlayhead(undefined, true);
        return;
      }
      if (singleCharShortcutsEnabled && key === 'w' && !ctrl && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        store.trimClipEndToPlayhead(undefined, true);
        return;
      }

      // [ / ] — trim clip start / end to playhead without ripple (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && e.key === '[' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.trimClipStartToPlayhead(undefined, false);
        return;
      }
      if (singleCharShortcutsEnabled && e.key === ']' && !ctrl && !e.altKey) {
        e.preventDefault();
        store.trimClipEndToPlayhead(undefined, false);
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
        store.clearInOutPoints();
        return;
      }

      // ; — Pro NLE Lift In/Out range (leaves gap; WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && e.key === ';' && !ctrl && !e.altKey && !e.shiftKey) {
        if (store.inPoint !== null && store.outPoint !== null && store.outPoint > store.inPoint) {
          e.preventDefault();
          store.liftRange(store.inPoint, store.outPoint);
          return;
        }
      }

      // ' — Pro NLE Extract In/Out range (closes gap via ripple; WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && e.key === "'" && !ctrl && !e.altKey && !e.shiftKey) {
        if (store.inPoint !== null && store.outPoint !== null && store.outPoint > store.inPoint) {
          e.preventDefault();
          store.extractRange(store.inPoint, store.outPoint);
          return;
        }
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

      // Alt+, and Alt+. — nudge selected unlocked clip(s) -/+ 1 second
      if (e.altKey && !ctrl && !e.shiftKey && (e.key === ',' || e.code === 'Comma')) {
        e.preventDefault();
        store.nudgeSelectedClips(-1);
        return;
      }
      if (e.altKey && !ctrl && !e.shiftKey && (e.key === '.' || e.code === 'Period')) {
        e.preventDefault();
        store.nudgeSelectedClips(1);
        return;
      }

      // Shift+, (<) and Shift+. (>) — nudge selected unlocked clip(s) -/+ 1 frame (WCAG 2.1.4 gated)
      if (
        singleCharShortcutsEnabled &&
        e.shiftKey &&
        !ctrl &&
        !e.altKey &&
        (e.key === '<' || e.key === ',' || e.code === 'Comma')
      ) {
        e.preventDefault();
        const frameDuration = 1 / (store.fps > 0 ? store.fps : 30);
        store.nudgeSelectedClips(-frameDuration);
        return;
      }
      if (
        singleCharShortcutsEnabled &&
        e.shiftKey &&
        !ctrl &&
        !e.altKey &&
        (e.key === '>' || e.key === '.' || e.code === 'Period')
      ) {
        e.preventDefault();
        const frameDuration = 1 / (store.fps > 0 ? store.fps : 30);
        store.nudgeSelectedClips(frameDuration);
        return;
      }

      // , and . — step backward / forward by exactly 1 frame (WCAG 2.1.4 gated)
      if (singleCharShortcutsEnabled && !ctrl && !e.altKey && !e.shiftKey && e.key === ',') {
        e.preventDefault();
        store.stepFrame(-1);
        return;
      }
      if (singleCharShortcutsEnabled && !ctrl && !e.altKey && !e.shiftKey && e.key === '.') {
        e.preventDefault();
        store.stepFrame(1);
        return;
      }

      // Shift+E — toggle disabled/bypass state on selected unlocked clip(s)
      if (e.shiftKey && !ctrl && !e.altKey && key === 'e') {
        e.preventDefault();
        store.toggleSelectedClipsDisabled();
        return;
      }

      // Shift+Z — zoom timeline to fit full project duration
      if (e.shiftKey && !ctrl && !e.altKey && key === 'z') {
        e.preventDefault();
        store.zoomToFit();
        return;
      }

      // Ctrl+Shift+K / Cmd+Shift+K — split all unlocked tracks at playhead
      if (ctrl && e.shiftKey && !e.altKey && key === 'k') {
        e.preventDefault();
        store.splitAllAtPlayhead();
        return;
      }

      // Ctrl+Shift+F / Cmd+Shift+F — find clip or chapter on timeline
      if (ctrl && e.shiftKey && !e.altKey && key === 'f') {
        e.preventDefault();
        setShowTimelineSearch((v) => !v);
        return;
      }

      // Ctrl+Shift+C / Cmd+Shift+C — copy clip attributes
      if (ctrl && e.shiftKey && !e.altKey && key === 'c') {
        e.preventDefault();
        store.copyClipAttributes();
        return;
      }

      // Ctrl+Shift+V / Cmd+Shift+V — paste clip attributes
      if (ctrl && e.shiftKey && !e.altKey && key === 'v') {
        e.preventDefault();
        store.pasteClipAttributes();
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

      // Alt+A — select clips forward from playhead on unlocked tracks
      if (e.altKey && !ctrl && !e.shiftKey && key === 'a') {
        e.preventDefault();
        store.selectClipsFromPlayhead();
        return;
      }

      // Ctrl+A / Cmd+A — select all unlocked clips
      if (ctrl && !e.altKey && key === 'a') {
        e.preventDefault();
        store.selectAllUnlockedClips();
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

      // Home/End (skip when a slider, overlay, dialog, menu, or listbox handles its own navigation)
      if (e.key === 'Home') {
        if (isSliderOrOverlay || isDialogMenuOrListbox) return;
        e.preventDefault();
        store.setPlayhead(0);
        return;
      }
      if (e.key === 'End') {
        if (isSliderOrOverlay || isDialogMenuOrListbox) return;
        e.preventDefault();
        store.setPlayhead(store.duration);
        return;
      }

      // ArrowUp / ArrowDown — jump playhead to previous / next clip edit boundary
      // (Skip modified keys such as Alt+ArrowUp/Down for track movement, sliders, overlays, dialogs/menus/listboxes.)
      if (
        !e.altKey &&
        !ctrl &&
        !e.shiftKey &&
        !isSliderOrOverlay &&
        !isDialogMenuOrListbox &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        const direction = e.key === 'ArrowUp' ? 'prev' : 'next';
        const targetTime = findAdjacentClipBoundaryTime(
          store.clips,
          store.playhead,
          direction,
          store.duration,
        );
        if (targetTime !== null) {
          e.preventDefault();
          store.setPlayhead(targetTime);
        }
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
  }, [navigate, fileUrl, isEditor, singleCharShortcutsEnabled]);

  useEffect(() => {
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [handleKey]);

  return {
    showHelp,
    setShowHelp,
    showTimelineSearch,
    setShowTimelineSearch,
    singleCharShortcutsEnabled,
    setSingleCharShortcutsEnabled,
  };
}
