import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { createElement, type ReactNode } from 'react';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { useEditorStore } from '@/stores/editorStore';

function createWrapper(initialPath = '/editor') {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(MemoryRouter, { initialEntries: [initialPath] }, children);
  };
}

function fireKey(
  key: string,
  options: KeyboardEventInit & { target?: EventTarget } = {},
) {
  const { target = window, ...init } = options;
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe('useKeyboardShortcuts', () => {
  const originalState = useEditorStore.getState();

  beforeEach(() => {
    useEditorStore.setState(
      {
        ...originalState,
        isPlaying: false,
        playbackRate: 1,
        playhead: 5,
        duration: 20,
        zoom: 50,
        selection: [],
      },
      true,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useEditorStore.setState(originalState, true);
  });

  it('dispatches Space, J, K, L shuttle shortcuts and resets negative rate on Space', () => {
    renderHook(() => useKeyboardShortcuts(), { wrapper: createWrapper('/editor') });

    // Space toggles play
    act(() => {
      fireKey(' ', { code: 'Space' });
    });
    expect(useEditorStore.getState().isPlaying).toBe(true);
    expect(useEditorStore.getState().playbackRate).toBe(1);

    // Space pauses
    act(() => {
      fireKey(' ', { code: 'Space' });
    });
    expect(useEditorStore.getState().isPlaying).toBe(false);

    // J starts reverse playback at -1
    act(() => {
      fireKey('j');
    });
    expect(useEditorStore.getState().isPlaying).toBe(true);
    expect(useEditorStore.getState().playbackRate).toBe(-1);

    // Second J (even uppercase) increases reverse speed to -2
    act(() => {
      fireKey('J');
    });
    expect(useEditorStore.getState().playbackRate).toBe(-2);

    // Space pauses and resets negative playbackRate to 1
    act(() => {
      fireKey(' ', { code: 'Space' });
    });
    expect(useEditorStore.getState().isPlaying).toBe(false);
    expect(useEditorStore.getState().playbackRate).toBe(1);

    // L starts forward playback at 1, second L increases to 2
    act(() => {
      fireKey('l');
    });
    expect(useEditorStore.getState().isPlaying).toBe(true);
    expect(useEditorStore.getState().playbackRate).toBe(1);

    act(() => {
      fireKey('L');
    });
    expect(useEditorStore.getState().playbackRate).toBe(2);

    // K pauses and resets playbackRate to 1
    act(() => {
      fireKey('k');
    });
    expect(useEditorStore.getState().isPlaying).toBe(false);
    expect(useEditorStore.getState().playbackRate).toBe(1);
  });

  it('dispatches S, I, O, Alt+X, Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, Ctrl+D, Delete, and ? on /editor', () => {
    const splitClipAtPlayhead = vi.fn();
    const setInPoint = vi.fn();
    const setOutPoint = vi.fn();
    const clearInOutRange = vi.fn();
    const undo = vi.fn();
    const redo = vi.fn();
    const duplicateSelected = vi.fn();
    const deleteSelected = vi.fn();

    useEditorStore.setState({
      playhead: 2.5,
      splitClipAtPlayhead,
      setInPoint,
      setOutPoint,
      clearInOutRange,
      undo,
      redo,
      duplicateSelected,
      deleteSelected,
    });

    const { result } = renderHook(() => useKeyboardShortcuts(), {
      wrapper: createWrapper('/editor'),
    });

    act(() => {
      fireKey('s');
      fireKey('S');
    });
    expect(splitClipAtPlayhead).toHaveBeenCalledTimes(2);

    act(() => {
      fireKey('i');
      fireKey('I', { ctrlKey: true }); // Ctrl+I should not set In point
      fireKey('o');
      fireKey('x', { altKey: true });
    });
    expect(setInPoint).toHaveBeenCalledTimes(1);
    expect(setInPoint).toHaveBeenCalledWith(2.5);
    expect(setOutPoint).toHaveBeenCalledTimes(1);
    expect(setOutPoint).toHaveBeenCalledWith(2.5);
    expect(clearInOutRange).toHaveBeenCalledTimes(1);

    act(() => {
      fireKey('z', { ctrlKey: true });
    });
    expect(undo).toHaveBeenCalledTimes(1);

    act(() => {
      fireKey('Z', { ctrlKey: true, shiftKey: true });
      fireKey('y', { ctrlKey: true });
    });
    expect(redo).toHaveBeenCalledTimes(2);

    act(() => {
      fireKey('d', { ctrlKey: true });
      fireKey('D', { ctrlKey: true });
    });
    expect(duplicateSelected).toHaveBeenCalledTimes(2);

    act(() => {
      fireKey('Delete');
      fireKey('Backspace');
    });
    expect(deleteSelected).toHaveBeenCalledTimes(2);

    expect(result.current.showHelp).toBe(false);
    act(() => {
      fireKey('?', { shiftKey: true });
    });
    expect(result.current.showHelp).toBe(true);

    act(() => {
      fireKey('Escape');
    });
    expect(result.current.showHelp).toBe(false);
  });

  it('ignores shortcuts when focus is in input, textarea, select, or contentEditable', () => {
    const splitClipAtPlayhead = vi.fn();
    const deleteSelected = vi.fn();
    useEditorStore.setState({ splitClipAtPlayhead, deleteSelected });

    const { result } = renderHook(() => useKeyboardShortcuts(), {
      wrapper: createWrapper('/editor'),
    });

    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const editableChild = document.createElement('span');
    editable.appendChild(editableChild);

    document.body.append(input, textarea, select, editable);

    try {
      for (const el of [input, textarea, select, editable, editableChild]) {
        act(() => {
          fireKey(' ', { code: 'Space', target: el });
          fireKey('s', { target: el });
          fireKey('Delete', { target: el });
          fireKey('?', { shiftKey: true, target: el });
        });
      }

      expect(useEditorStore.getState().isPlaying).toBe(false);
      expect(splitClipAtPlayhead).not.toHaveBeenCalled();
      expect(deleteSelected).not.toHaveBeenCalled();
      expect(result.current.showHelp).toBe(false);
    } finally {
      input.remove();
      textarea.remove();
      select.remove();
      editable.remove();
    }
  });

  it('keeps 1-8 tool navigation working on /app/:toolId routes without firing editor shortcuts', () => {
    const splitClipAtPlayhead = vi.fn();
    useEditorStore.setState({ splitClipAtPlayhead });

    const { result } = renderHook(
      () => {
        const shortcuts = useKeyboardShortcuts();
        const location = useLocation();
        return { shortcuts, pathname: location.pathname };
      },
      { wrapper: createWrapper('/app/trim') },
    );

    act(() => {
      fireKey('s');
    });
    expect(splitClipAtPlayhead).not.toHaveBeenCalled();

    act(() => {
      fireKey('2');
    });
    expect(result.current.pathname).toBe('/app/compress');
  });
});
