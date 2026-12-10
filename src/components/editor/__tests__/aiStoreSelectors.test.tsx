import { Profiler, type ReactNode } from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAiStore } from '@/stores/aiStore';

const desktopChildRenders = {
  preview: 0,
  timeline: 0,
  mediaBin: 0,
};

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('@/components/ui/resizable', () => ({
  ResizablePanelGroup: ({ children }: { children: ReactNode }) => <div data-testid="panel-group">{children}</div>,
  ResizablePanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ResizableHandle: () => <div />,
}));

vi.mock('@/components/editor/MediaBin', () => ({
  MediaBin: () => {
    desktopChildRenders.mediaBin += 1;
    return <div data-testid="media-bin" />;
  },
}));

vi.mock('@/components/editor/PreviewPlayer', () => ({
  PreviewPlayer: () => {
    desktopChildRenders.preview += 1;
    return <div data-testid="preview-player" />;
  },
}));

vi.mock('@/components/editor/PropertiesPanel', () => ({
  PropertiesPanel: () => <div data-testid="properties-panel" />,
}));

vi.mock('@/components/editor/Timeline', () => ({
  Timeline: () => {
    desktopChildRenders.timeline += 1;
    return <div data-testid="timeline" />;
  },
}));

vi.mock('@/components/editor/CaptionsPanel', () => ({
  CaptionsPanel: () => <div data-testid="captions-panel" />,
}));

vi.mock('@/components/ai/AiChat', () => ({
  AiChat: () => <div data-testid="ai-chat" />,
}));

vi.mock('@/components/editor/ExportModal', () => ({
  ExportModal: () => null,
}));

import EditorLayout from '@/components/editor/EditorLayout';
import { ToolBar } from '@/components/editor/ToolBar';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('Zustand selector isolation for useAiStore', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    desktopChildRenders.preview = 0;
    desktopChildRenders.timeline = 0;
    desktopChildRenders.mediaBin = 0;

    useAiStore.setState({
      messages: [],
      isStreaming: false,
      streamingContent: '',
      activeToolCalls: [],
      isPanelOpen: true,
    });
  });

  it('DesktopLayout records 0 re-renders across 100 updateLastAssistant calls when isPanelOpen is unchanged', () => {
    let layoutCommits = 0;
    const onRender = () => {
      layoutCommits += 1;
    };

    render(
      <TooltipProvider>
        <Profiler id="DesktopLayout" onRender={onRender}>
          <EditorLayout />
        </Profiler>
      </TooltipProvider>,
    );

    const initialLayoutCommits = layoutCommits;
    const initialPreviewRenders = desktopChildRenders.preview;
    const initialTimelineRenders = desktopChildRenders.timeline;
    const initialMediaBinRenders = desktopChildRenders.mediaBin;

    act(() => {
      useAiStore.getState().setStreaming(true);
      for (let i = 1; i <= 100; i += 1) {
        useAiStore.getState().updateLastAssistant(`streamed token ${i}`);
      }
      useAiStore.getState().setStreaming(false);
    });

    expect(layoutCommits).toBe(initialLayoutCommits);
    expect(desktopChildRenders.preview).toBe(initialPreviewRenders);
    expect(desktopChildRenders.timeline).toBe(initialTimelineRenders);
    expect(desktopChildRenders.mediaBin).toBe(initialMediaBinRenders);

    // Confirm DesktopLayout still reacts when isPanelOpen actually changes
    act(() => {
      useAiStore.getState().togglePanel();
    });
    expect(layoutCommits).toBeGreaterThan(initialLayoutCommits);
  });

  it('ToolBar records 0 re-renders across 100 updateLastAssistant calls when isPanelOpen is unchanged', () => {
    let toolbarCommits = 0;
    const onRender = () => {
      toolbarCommits += 1;
    };

    render(
      <TooltipProvider>
        <Profiler id="ToolBar" onRender={onRender}>
          <ToolBar />
        </Profiler>
      </TooltipProvider>,
    );

    const initialCommits = toolbarCommits;

    act(() => {
      useAiStore.getState().setStreaming(true);
      for (let i = 1; i <= 100; i += 1) {
        useAiStore.getState().updateLastAssistant(`streamed token ${i}`);
      }
      useAiStore.getState().addToolCall({
        id: 'tc-1',
        name: 'trim_clip',
        args: {},
        status: 'calling',
      });
      useAiStore.getState().setStreaming(false);
    });

    expect(toolbarCommits).toBe(initialCommits);

    // Confirm ToolBar still reacts when isPanelOpen changes
    act(() => {
      useAiStore.getState().togglePanel();
    });
    expect(toolbarCommits).toBeGreaterThan(initialCommits);
  });

  it('regression: EditorLayout, ToolBar, and AiChat do not contain unselected useAiStore() calls', () => {
    const filesToCheck = [
      path.resolve(__dirname, '../EditorLayout.tsx'),
      path.resolve(__dirname, '../ToolBar.tsx'),
      path.resolve(__dirname, '../../ai/AiChat.tsx'),
    ];

    for (const filePath of filesToCheck) {
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source, `${path.basename(filePath)} must not call unselected useAiStore()`).not.toMatch(
        /\buseAiStore\s*\(\s*\)/,
      );
    }
  });
});
