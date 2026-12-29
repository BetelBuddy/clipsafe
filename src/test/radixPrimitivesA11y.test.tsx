import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { CaptionPropertiesPanel } from "@/components/editor/CaptionPropertiesPanel";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { BatchExportModal } from "@/components/editor/BatchExportModal";
import { Timeline } from "@/components/editor/Timeline";
import { CaptionsPanel } from "@/components/editor/CaptionsPanel";
import { AiChat } from "@/components/ai/AiChat";
import ToolsBrowserPage from "@/pages/ToolsBrowserPage";
import SplitTool from "@/pages/SplitTool";
import ConvertTool from "@/pages/ConvertTool";
import CompressTool from "@/pages/CompressTool";
import ResizeTool from "@/pages/ResizeTool";
import LoopTool from "@/pages/LoopTool";
import GifMakerTool from "@/pages/GifMakerTool";
import FrameRateTool from "@/pages/FrameRateTool";
import ColorTool from "@/pages/ColorTool";
import AudioTool from "@/pages/AudioTool";
import UtilitiesTool from "@/pages/UtilitiesTool";
import { DEFAULT_CAPTION_STYLE } from "@/lib/captionStyles";
import { useVideoStore } from "@/stores/videoStore";
import { useEditorStore } from "@/stores/editorStore";
import { useCaptionsStore } from "@/stores/captionsStore";
import { useAiStore } from "@/stores/aiStore";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof Element.prototype.scrollTo !== "function") {
    Element.prototype.scrollTo = () => {};
  }
});

function seedVideoStore() {
  const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
  useVideoStore.setState({
    file,
    fileUrl: "blob:sample",
    fileName: "sample.mp4",
    fileDuration: 60,
    fileWidth: 1920,
    fileHeight: 1080,
    fileSize: 1024 * 1024,
    isProcessing: false,
    outputUrl: null,
  });
}

describe("Radix Tabs adoption (SC 4.1.2 / SC 1.3.1 / SC 2.1.1)", () => {
  it("renders CaptionPropertiesPanel section tabs with tablist/tab/tabpanel roles and arrow-key navigation", async () => {
    render(
      <CaptionPropertiesPanel
        style={DEFAULT_CAPTION_STYLE}
        onChange={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.getByRole("tablist")).toBeInTheDocument();
    const typeTab = screen.getByRole("tab", { name: /Type/i });
    const colorsTab = screen.getByRole("tab", { name: /Colors/i });
    expect(typeTab).toHaveAttribute("aria-selected", "true");
    expect(colorsTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();

    // ArrowRight moves focus and activates Colors tab in Radix Tabs automatic mode
    typeTab.focus();
    fireEvent.keyDown(typeTab, { key: "ArrowRight" });
    await waitFor(() => {
      expect(colorsTab).toHaveAttribute("aria-selected", "true");
    });
    expect(typeTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("textbox", { name: /Active Word Color/i })).toBeInTheDocument();
  });

  it("renders SplitTool mode switcher with Radix Tabs and parts with ToggleGroup", async () => {
    seedVideoStore();
    render(
      <MemoryRouter>
        <SplitTool />
      </MemoryRouter>,
    );

    expect(screen.getByRole("tablist")).toBeInTheDocument();
    const equalTab = screen.getByRole("tab", { name: "Equal Parts" });
    const durationTab = screen.getByRole("tab", { name: "By Duration" });
    expect(equalTab).toHaveAttribute("aria-selected", "true");
    expect(durationTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();

    // Parts ToggleGroup
    const part2 = screen.getByRole("radio", { name: "2" });
    const part4 = screen.getByRole("radio", { name: "4" });
    expect(part2).toHaveAttribute("aria-checked", "true");
    expect(part4).toHaveAttribute("aria-checked", "false");

    // Clicking active required option does not clear selection
    fireEvent.click(part2);
    expect(part2).toHaveAttribute("aria-checked", "true");

    fireEvent.click(part4);
    expect(part4).toHaveAttribute("aria-checked", "true");
    expect(part2).toHaveAttribute("aria-checked", "false");

    // Arrow key switches tab to By Duration
    equalTab.focus();
    fireEvent.keyDown(equalTab, { key: "ArrowRight" });
    await waitFor(() => {
      expect(durationTab).toHaveAttribute("aria-selected", "true");
    });
    expect(screen.getByText(/Segment duration/i)).toBeInTheDocument();
  });
});

describe("Radix ToggleGroup adoption across tools and editor panels", () => {
  beforeEach(() => {
    seedVideoStore();
  });

  it("guards single-select category pills in ToolsBrowserPage", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <ToolsBrowserPage />
      </MemoryRouter>,
    );

    const allOption = screen.getByRole("radio", { name: /^All/i });
    expect(allOption).toHaveAttribute("aria-checked", "true");

    // Clicking active option does not deselect
    fireEvent.click(allOption);
    expect(allOption).toHaveAttribute("aria-checked", "true");

    const recentOption = screen.getByRole("radio", { name: /Recent/i });
    fireEvent.click(recentOption);
    expect(recentOption).toHaveAttribute("aria-checked", "true");
    expect(allOption).toHaveAttribute("aria-checked", "false");
  });

  it("exposes multi-select aria-pressed on BatchExportModal platform targets", () => {
    useEditorStore.setState({ clips: {}, mediaFiles: [] });
    useCaptionsStore.setState({ segments: [] });

    render(<BatchExportModal onClose={() => {}} />);

    const youtubeBtn = screen.getByRole("button", { name: /YouTube/i });
    const tiktokBtn = screen.getByRole("button", { name: /TikTok/i });
    expect(youtubeBtn).toHaveAttribute("aria-pressed", "true");
    expect(tiktokBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(tiktokBtn);
    expect(youtubeBtn).toHaveAttribute("aria-pressed", "true");
    expect(tiktokBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(youtubeBtn);
    expect(youtubeBtn).toHaveAttribute("aria-pressed", "false");
    expect(tiktokBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("exposes aria-checked and guards deselection in ConvertTool and CompressTool", () => {
    const { unmount } = render(<MemoryRouter><ConvertTool /></MemoryRouter>);
    const mp4 = screen.getByRole("radio", { name: /MP4/i });
    const webm = screen.getByRole("radio", { name: /WebM/i });
    expect(mp4).toHaveAttribute("aria-checked", "true");
    fireEvent.click(mp4);
    expect(mp4).toHaveAttribute("aria-checked", "true");
    fireEvent.click(webm);
    expect(webm).toHaveAttribute("aria-checked", "true");
    expect(mp4).toHaveAttribute("aria-checked", "false");
    unmount();

    render(<MemoryRouter><CompressTool /></MemoryRouter>);
    const balanced = screen.getByRole("radio", { name: /Balanced/i });
    const tiny = screen.getByRole("radio", { name: /Max Compression/i });
    expect(balanced).toHaveAttribute("aria-checked", "true");
    fireEvent.click(balanced);
    expect(balanced).toHaveAttribute("aria-checked", "true");
    fireEvent.click(tiny);
    expect(tiny).toHaveAttribute("aria-checked", "true");
  });

  it("exposes aria-checked on ResizeTool presets and aria-pressed on aspect-ratio lock Toggle", () => {
    render(<MemoryRouter><ResizeTool /></MemoryRouter>);

    const p720 = screen.getByRole("radio", { name: /720p/i });
    const p1080 = screen.getByRole("radio", { name: /1080p/i });
    const reels = screen.getByRole("radio", { name: /9:16 Reels/i });
    expect(p1080).toHaveAttribute("aria-checked", "true");
    expect(p720).toHaveAttribute("aria-checked", "false");

    fireEvent.click(reels);
    expect(reels).toHaveAttribute("aria-checked", "true");
    expect(p1080).toHaveAttribute("aria-checked", "false");

    fireEvent.click(p720);
    expect(p720).toHaveAttribute("aria-checked", "true");

    const aspectLock = screen.getByRole("button", { name: /Unlock aspect ratio/i });
    expect(aspectLock).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(aspectLock);
    expect(screen.getByRole("button", { name: /Lock aspect ratio/i })).toHaveAttribute("aria-pressed", "false");
  });

  it("exposes aria-checked across sibling tool pages (Loop, GifMaker, FrameRate, Color, Audio, Utilities)", () => {
    const r1 = render(<MemoryRouter><LoopTool /></MemoryRouter>);
    expect(screen.getByRole("radio", { name: "3×" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "5×" }));
    expect(screen.getByRole("radio", { name: "5×" })).toHaveAttribute("aria-checked", "true");
    r1.unmount();

    const r2 = render(<MemoryRouter><GifMakerTool /></MemoryRouter>);
    expect(screen.getByRole("radio", { name: "480px" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "360px" }));
    expect(screen.getByRole("radio", { name: "360px" })).toHaveAttribute("aria-checked", "true");
    r2.unmount();

    const r3 = render(<MemoryRouter><FrameRateTool /></MemoryRouter>);
    expect(screen.getByRole("radio", { name: /30 FPS/i })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: /60 FPS/i }));
    expect(screen.getByRole("radio", { name: /60 FPS/i })).toHaveAttribute("aria-checked", "true");
    r3.unmount();

    const r4 = render(<MemoryRouter><ColorTool /></MemoryRouter>);
    expect(screen.getByRole("radio", { name: "Original" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Vintage" }));
    expect(screen.getByRole("radio", { name: "Vintage" })).toHaveAttribute("aria-checked", "true");
    r4.unmount();

    const r5 = render(<MemoryRouter><AudioTool /></MemoryRouter>);
    const extractTab = screen.getByRole("tab", { name: "Extract Audio" });
    fireEvent.mouseDown(extractTab);
    fireEvent.click(extractTab);
    expect(screen.getByRole("radio", { name: /mp3/i })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: /wav/i }));
    expect(screen.getByRole("radio", { name: /wav/i })).toHaveAttribute("aria-checked", "true");
    r5.unmount();

    const r6 = render(<MemoryRouter><UtilitiesTool /></MemoryRouter>);
    expect(screen.getByRole("radio", { name: "1x" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "2x" }));
    expect(screen.getByRole("radio", { name: "2x" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Bottom right" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Top left" }));
    expect(screen.getByRole("radio", { name: "Top left" })).toHaveAttribute("aria-checked", "true");
    r6.unmount();
  });
});

describe("Binary Toggle & transcript word aria-pressed", () => {
  it("toggles aria-pressed on Timeline mute and lock controls via Radix Toggle", () => {
    useEditorStore.setState({
      tracks: [{ id: "v1", type: "video", label: "V1", muted: false, locked: false, height: 64 }],
      clips: {},
      selection: [],
    });

    render(<Timeline />);

    const muteBtn = screen.getByRole("button", { name: "Mute track V1" });
    const lockBtn = screen.getByRole("button", { name: "Lock track V1" });
    expect(muteBtn).toHaveAttribute("aria-pressed", "false");
    expect(lockBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(muteBtn);
    expect(screen.getByRole("button", { name: "Unmute track V1" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(lockBtn);
    expect(screen.getByRole("button", { name: "Unlock track V1" })).toHaveAttribute("aria-pressed", "true");
  });

  it("exposes accurate aria-pressed on CaptionsPanel transcript word buttons", () => {
    useEditorStore.setState({ playhead: 0, clips: {}, mediaFiles: [] });
    useCaptionsStore.setState({
      loading: false,
      error: null,
      segments: [
        {
          id: "seg-1",
          speaker: "Speaker 1",
          start: 0,
          end: 2,
          words: [
            { id: "w1", text: "Hello", start: 0, end: 1, confidence: 0.99, type: "word", deleted: false },
            { id: "w2", text: "world", start: 1, end: 2, confidence: 0.99, type: "word", deleted: false },
          ],
        },
      ],
    });

    render(<CaptionsPanel />);

    const helloBtn = screen.getByRole("button", { name: "Hello" });
    const worldBtn = screen.getByRole("button", { name: "world" });
    expect(helloBtn).toHaveAttribute("aria-pressed", "false");
    expect(worldBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(helloBtn, { shiftKey: true });
    expect(helloBtn).toHaveAttribute("aria-pressed", "true");
    expect(worldBtn).toHaveAttribute("aria-pressed", "false");

    // Plain click seeks and clears word selection
    fireEvent.click(worldBtn);
    expect(helloBtn).toHaveAttribute("aria-pressed", "false");
    expect(worldBtn).toHaveAttribute("aria-pressed", "false");
  });
});

describe("Radix Collapsible disclosures (AiChat & PropertiesPanel)", () => {
  it("exposes aria-expanded and aria-controls on AiToolCallCard and AiChat settings drawer", () => {
    useAiStore.setState({
      messages: [
        {
          id: "msg-1",
          role: "assistant",
          content: "Applied filter.",
          timestamp: Date.now(),
          toolCalls: [
            {
              id: "tc-1",
              name: "add_filter",
              args: { type: "blur" },
              status: "done",
              result: "ok",
            },
          ],
        },
      ],
      isStreaming: false,
      activeToolCalls: [],
    });

    render(<AiChat />);

    const toolTrigger = screen.getByRole("button", { name: /add_filter/i });
    expect(toolTrigger).toHaveAttribute("aria-expanded", "false");
    const toolControlsId = toolTrigger.getAttribute("aria-controls");
    expect(toolControlsId).toBeTruthy();

    fireEvent.click(toolTrigger);
    expect(toolTrigger).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(toolControlsId!)).toBeInTheDocument();

    const settingsBtn = screen.getByRole("button", { name: "AI Provider Settings" });
    expect(settingsBtn).toHaveAttribute("aria-expanded", "false");
    const settingsControlsId = settingsBtn.getAttribute("aria-controls");
    expect(settingsControlsId).toBeTruthy();

    fireEvent.click(settingsBtn);
    expect(settingsBtn).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(settingsControlsId!)).toBeInTheDocument();
  });

  it("exposes aria-expanded and aria-controls on PropertiesPanel filter picker", () => {
    useEditorStore.setState({
      selection: ["clip-1"],
      clips: {
        "clip-1": {
          id: "clip-1",
          trackId: "track-1",
          sourceFileId: "media-1",
          sourceFileName: "intro.mp4",
          label: "Intro Clip",
          startOnTimeline: 0,
          duration: 5,
          trimStart: 0,
          trimEnd: 5,
          opacity: 1,
          volume: 1,
          speed: 1,
          color: "hsl(217 91% 60%)",
          filters: [],
        },
      },
    });

    render(<PropertiesPanel />);

    const addFilterBtn = screen.getByRole("button", { name: "Add filter" });
    expect(addFilterBtn).toHaveAttribute("aria-expanded", "false");
    const controlsId = addFilterBtn.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();

    fireEvent.click(addFilterBtn);
    expect(addFilterBtn).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(controlsId!)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Blur" })).toBeInTheDocument();
  });
});

describe("SidebarMenuButton aria-current='page'", () => {
  it("sets aria-current='page' on the active route link in AppSidebar", () => {
    render(
      <MemoryRouter initialEntries={["/app/compress"]}>
        <SidebarProvider defaultOpen={true}>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>,
    );

    const activeLink = screen.getByRole("link", { name: /Compress/i });
    expect(activeLink).toHaveAttribute("aria-current", "page");

    const otherLinks = screen.getAllByRole("link").filter((el) => el !== activeLink);
    for (const link of otherLinks) {
      expect(link).not.toHaveAttribute("aria-current", "page");
    }
  });
});
