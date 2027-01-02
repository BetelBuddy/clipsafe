import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import { ExportModal } from "@/components/editor/ExportModal";
import { KeyboardShortcutsModal } from "@/components/KeyboardShortcutsModal";
import { VideoScopesPanel } from "@/components/editor/VideoScopesPanel";
import { AudioMixerPanel } from "@/components/editor/AudioMixerPanel";
import { KeyframeGraphPanel } from "@/components/editor/KeyframeGraphPanel";
import { CaptionPropertiesPanel } from "@/components/editor/CaptionPropertiesPanel";
import { OfflineMediaBanner } from "@/components/editor/OfflineMediaBanner";
import { DraftRecoveryBanner } from "@/components/editor/DraftRecoveryBanner";
import { StudioWorkspace } from "@/components/editor/StudioWorkspace";
import { DEFAULT_CAPTION_STYLE } from "@/lib/captionStyles";
import { useEditorStore } from "@/stores/editorStore";

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter(
    ([msg]) =>
      typeof msg !== "string" ||
      (!msg.includes("Encountered a script tag while rendering React component") &&
        !msg.includes("Not implemented: HTMLMediaElement") &&
        !msg.includes("Not implemented: HTMLCanvasElement.prototype.getContext")),
  );
}

describe("Wave 118 — Astryx Pro Studio Editor Chrome & Lazy Panels", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    useEditorStore.getState().resetProject();
  });

  it("renders migrated StudioWorkspace inside <Theme> with workspace presets, panel toggles, and preserved testids", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <StudioWorkspace mediaBinFallback={<div>Loading Media Bin...</div>} />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("studio-workspace-bar")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /workspace presets/i })).toBeInTheDocument();
    expect(screen.getByTestId("workspace-preset-edit")).toBeInTheDocument();
    expect(screen.getByTestId("workspace-preset-color")).toBeInTheDocument();
    expect(screen.getByTestId("workspace-preset-audio")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("workspace-preset-color"));
    expect(screen.getByTestId("workspace-preset-color")).toHaveAttribute("aria-pressed", "true");

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated ExportModal inside <Theme> with Astryx Heading, Cards, Dividers, and preserved testids", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onClose = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <ExportModal onClose={onClose} />
      </ThemeProvider>,
    );

    expect(screen.getByRole("heading", { level: 2, name: /export project/i })).toBeInTheDocument();
    expect(screen.getByTestId("export-engine-badge")).toBeInTheDocument();
    expect(screen.getByTestId("render-queue-section")).toBeInTheDocument();
    expect(screen.getByTestId("timecode-cuesheet-panel")).toBeInTheDocument();
    expect(screen.getByTestId("project-backup-panel")).toBeInTheDocument();
    expect(screen.getByTestId("export-preflight-panel")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /close export modal/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated KeyboardShortcutsModal inside <Theme> with Astryx Card, Kbd badges, and NLE keymap switcher", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onOpenChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="light">
        <KeyboardShortcutsModal open onOpenChange={onOpenChange} />
      </ThemeProvider>,
    );

    expect(screen.getByText("Keyboard Shortcuts")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /nle keymap profiles/i })).toBeInTheDocument();
    expect(screen.getByTestId("nle-keymap-profile-clipsafe")).toBeInTheDocument();
    expect(screen.getByTestId("nle-keymap-status")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("nle-keymap-profile-premiere"));
    expect(screen.getByTestId("nle-keymap-profile-premiere")).toHaveAttribute("aria-pressed", "true");

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated VideoScopesPanel inside <Theme> preserving the single role=status live region invariant", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onClose = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onClose={onClose} />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("video-scopes-panel")).toBeInTheDocument();
    expect(screen.getByTestId("color-look-presets-panel")).toBeInTheDocument();

    const statusRegions = screen.getAllByRole("status");
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute("data-testid", "video-scopes-status");

    fireEvent.click(screen.getByRole("button", { name: /close video scopes/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated AudioMixerPanel inside <Theme> preserving the single role=status live region invariant", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onClose = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onClose={onClose} />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("audio-mixer-panel")).toBeInTheDocument();

    const statusRegions = screen.getAllByRole("status");
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute("data-testid", "audio-mixer-status");

    fireEvent.click(screen.getByRole("button", { name: /close audio mixer/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated KeyframeGraphPanel inside <Theme> with Astryx VStack/HStack/Divider and preserved curve editor", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onClose = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <KeyframeGraphPanel onClose={onClose} />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("keyframe-graph-panel")).toBeInTheDocument();
    expect(screen.getByTestId("keyframe-curve-svg")).toBeInTheDocument();
    expect(screen.getByTestId("keyframe-graph-status")).toBeInTheDocument();
    expect(screen.getByTestId("motion-path-presets-panel")).toBeInTheDocument();
    expect(screen.getByTestId("video-stabilizer-panel")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /close keyframe graph/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated CaptionPropertiesPanel inside <Theme> with Burn-In Style, Subtitle QC Badge, and presets", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onChange = vi.fn();
    const onClose = vi.fn();

    render(
      <ThemeProvider defaultTheme="light">
        <CaptionPropertiesPanel
          style={DEFAULT_CAPTION_STYLE}
          onChange={onChange}
          onClose={onClose}
          cues={[
            { id: "c1", startTime: 0, endTime: 2.5, text: "Hello ClipSafe" },
          ]}
        />
      </ThemeProvider>,
    );

    expect(screen.getByText("Caption Style")).toBeInTheDocument();
    expect(screen.getByTestId("caption-burnin-status")).toBeInTheDocument();
    expect(screen.getByTestId("subtitle-qc-panel")).toBeInTheDocument();
    expect(screen.getByTestId("subtitle-qc-badge")).toBeInTheDocument();
    expect(screen.getByTestId("subtitle-qc-status")).toBeInTheDocument();

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated OfflineMediaBanner and DraftRecoveryBanner inside <Theme> with single role=status each", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { rerender } = render(
      <ThemeProvider defaultTheme="dark">
        <OfflineMediaBanner offlineMediaCount={2} />
      </ThemeProvider>,
    );

    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByTestId("editor-missing-media-banner")).toHaveTextContent(/missing media \(2\)/i);

    rerender(
      <ThemeProvider defaultTheme="dark">
        <DraftRecoveryBanner
          draft={{
            projectName: "Studio Cut",
            clipCount: 3,
            trackCount: 2,
            mediaCount: 2,
            savedAt: Date.now() - 60_000,
          }}
          isRestoring={false}
          onRestore={vi.fn()}
          onDiscard={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByTestId("draft-recovery-banner")).toHaveTextContent(/local draft recovered/i);

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });
});
