/**
 * High-performance playhead engine using refs and requestAnimationFrame.
 * Updates DOM directly without triggering React re-renders.
 * This gives ~100x performance boost during playback.
 */

import { useRef, useEffect, useCallback } from 'react';
import { useEditorStore } from '@/stores/editorStore';
import { getTimelineDuration } from '@/lib/previewEngine';

interface PlayheadEngineOptions {
  cursorSelector?: string;
  timecodeSelector?: string;
  frameSelector?: string;
  fps?: number;
  onFrame?: (playhead: number, timestamp: number, playbackRate: number) => void;
}

export function usePlayheadEngine(options: PlayheadEngineOptions = {}) {
  const {
    cursorSelector = '#playhead-cursor',
    timecodeSelector = '#timecode-display',
    frameSelector = '#timecode-frame',
    fps = 30,
    onFrame,
  } = options;

  // Internal refs that bypass React state for 60fps cursor updates
  const initial = useEditorStore.getState();
  const playheadRef = useRef(initial.playhead);
  const isPlayingRef = useRef(initial.isPlaying);
  const playbackRateRef = useRef(initial.playbackRate);
  const durationRef = useRef(getTimelineDuration(initial.clips, initial.duration));
  const zoomRef = useRef(initial.zoom);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const lastStoreSyncRef = useRef<number>(0);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  // Format timecode without React re-renders
  const formatTimecode = useCallback((seconds: number): string => {
    const safe = Math.max(0, seconds);
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const frames = Math.floor((safe % 1) * fps);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
  }, [fps]);

  // Direct DOM update - no React involved
  const updateDOM = useCallback(() => {
    const cursor = document.querySelector(cursorSelector) as HTMLElement | null;
    const timecode = document.querySelector(timecodeSelector) as HTMLElement | null;
    const frame = document.querySelector(frameSelector) as HTMLElement | null;

    if (cursor) {
      cursor.style.transform = `translateX(${playheadRef.current * zoomRef.current}px)`;
    }
    if (timecode) {
      timecode.textContent = formatTimecode(playheadRef.current);
    }
    if (frame) {
      frame.textContent = `F${Math.floor(playheadRef.current * fps)}`;
    }
  }, [cursorSelector, timecodeSelector, frameSelector, formatTimecode, fps]);

  // Animation loop - drives both forward playback and reverse shuttle
  const tick = useCallback((timestamp: number) => {
    if (!isPlayingRef.current) {
      rafRef.current = null;
      return;
    }

    if (lastTimeRef.current === 0) {
      lastTimeRef.current = timestamp;
    }

    // Cap delta to prevent large jumps if the tab was backgrounded
    const delta = Math.min(Math.max((timestamp - lastTimeRef.current) / 1000, 0), 0.1);
    lastTimeRef.current = timestamp;

    const rate = playbackRateRef.current;
    const nextPlayhead = playheadRef.current + delta * rate;

    if (rate < 0) {
      // Reverse shuttle: step backward and stop cleanly at 00:00:00
      if (nextPlayhead <= 0) {
        playheadRef.current = 0;
        isPlayingRef.current = false;
        playbackRateRef.current = 1;
        updateDOM();
        onFrameRef.current?.(0, timestamp, 1);
        useEditorStore.setState({ playhead: 0, isPlaying: false, playbackRate: 1 });
        rafRef.current = null;
        return;
      }
      playheadRef.current = nextPlayhead;
    } else if (rate > 0) {
      // Forward playback: advance and stop cleanly at timeline end
      const maxDur = durationRef.current;
      if (maxDur > 0 && nextPlayhead >= maxDur) {
        playheadRef.current = maxDur;
        isPlayingRef.current = false;
        updateDOM();
        onFrameRef.current?.(maxDur, timestamp, rate);
        useEditorStore.setState({ playhead: maxDur, isPlaying: false });
        rafRef.current = null;
        return;
      }
      playheadRef.current = Math.max(0, nextPlayhead);
    }

    updateDOM();
    onFrameRef.current?.(playheadRef.current, timestamp, rate);

    // Sync back to store at ~30fps so PreviewPlayer clip transitions, keyframes,
    // scrubber, and timecode remain responsive without excessive re-renders.
    if (timestamp - lastStoreSyncRef.current >= 33) {
      lastStoreSyncRef.current = timestamp;
      useEditorStore.setState({ playhead: playheadRef.current });
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [updateDOM]);

  // Start/stop the animation loop
  const startPlayback = useCallback(() => {
    if (rafRef.current !== null) return;
    lastTimeRef.current = 0;
    lastStoreSyncRef.current = 0;
    isPlayingRef.current = true;
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const stopPlayback = useCallback(() => {
    isPlayingRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    // Sync final position to store
    useEditorStore.setState({ playhead: playheadRef.current });
  }, []);

  // Seek to specific time (imperatively)
  const seek = useCallback((time: number) => {
    const maxDur = durationRef.current;
    const clamped = maxDur > 0 ? Math.max(0, Math.min(time, maxDur)) : Math.max(0, time);
    playheadRef.current = clamped;
    updateDOM();
    useEditorStore.setState({ playhead: clamped });
  }, [updateDOM]);

  // Scrub by delta
  const scrubBy = useCallback((delta: number) => {
    seek(playheadRef.current + delta);
  }, [seek]);

  // Connect to store changes
  useEffect(() => {
    const syncFromState = (state: ReturnType<typeof useEditorStore.getState>) => {
      if (Math.abs(state.playhead - playheadRef.current) > 0.02) {
        playheadRef.current = state.playhead;
        updateDOM();
      }

      playbackRateRef.current = state.playbackRate;
      durationRef.current = getTimelineDuration(state.clips, state.duration);
      zoomRef.current = state.zoom;

      if (state.isPlaying && !isPlayingRef.current) {
        startPlayback();
      } else if (!state.isPlaying && isPlayingRef.current) {
        stopPlayback();
      }
    };

    syncFromState(useEditorStore.getState());
    const unsub = useEditorStore.subscribe(syncFromState);

    return () => {
      unsub();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [startPlayback, stopPlayback, updateDOM]);

  // Initial DOM update
  useEffect(() => {
    updateDOM();
  }, [updateDOM]);

  return {
    playheadRef,
    seek,
    scrubBy,
    startPlayback,
    stopPlayback,
    getCurrentTime: () => playheadRef.current,
  };
}
