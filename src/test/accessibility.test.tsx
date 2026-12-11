import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Slider } from "@/components/ui/slider";
import { Button, IconButton } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider } from "@/components/ui/sidebar";
import GenericFilterTool, { type FilterToolConfig } from "@/components/tools/GenericFilterTool";
import ToolsBrowserPage from "@/pages/ToolsBrowserPage";
import { ToolBar } from "@/components/editor/ToolBar";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { CaptionPropertiesPanel } from "@/components/editor/CaptionPropertiesPanel";
import { AiChat } from "@/components/ai/AiChat";
import { AppSidebar } from "@/components/AppSidebar";
import { DEFAULT_CAPTION_STYLE } from "@/lib/captionStyles";
import { useVideoStore } from "@/stores/videoStore";
import { useEditorStore } from "@/stores/editorStore";
import { useLayoutStore } from "@/stores/layoutStore";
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

describe("Shared UI primitives accessibility", () => {
  it("forwards aria-label, aria-labelledby, and aria-valuetext to SliderPrimitive.Thumb and omits them from Root", () => {
    const { container } = render(
      <div>
        <span id="zoom-label">Zoom</span>
        <Slider
          value={[50]}
          min={0}
          max={100}
          aria-label="Timeline zoom"
          aria-labelledby="zoom-label"
          aria-valuetext="50%"
          data-testid="slider-root"
        />
      </div>,
    );

    const root = screen.getByTestId("slider-root");
    expect(root).not.toHaveAttribute("aria-label");
    expect(root).not.toHaveAttribute("aria-labelledby");
    expect(root).not.toHaveAttribute("aria-valuetext");

    const thumb = container.querySelector('[role="slider"]');
    expect(thumb).not.toBeNull();
    expect(thumb).toHaveAttribute("aria-label", "Timeline zoom");
    expect(thumb).toHaveAttribute("aria-labelledby", "zoom-label");
    expect(thumb).toHaveAttribute("aria-valuetext", "50%");
  });

  it("enforces compile-time accessible name requirement for IconButton and size='icon' Button without breaking text buttons", () => {
    render(
      <div>
        <Button>Save</Button>
        <Button size="sm">Cancel</Button>
        <Button size="icon" aria-label="Close dialog">
          <span aria-hidden="true">×</span>
        </Button>
        <IconButton aria-label="Add item">
          <span aria-hidden="true">+</span>
        </IconButton>
      </div>,
    );

    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close dialog" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add item" })).toBeInTheDocument();

    // Compile-time enforcement checks (verified by tsc --noEmit):
    const _compileCheck = () => (
      <>
        {/* @ts-expect-error IconButton requires aria-label or aria-labelledby */}
        <IconButton>
          <span>+</span>
        </IconButton>
        {/* @ts-expect-error Button with size="icon" requires aria-label or aria-labelledby */}
        <Button size="icon">
          <span>+</span>
        </Button>
      </>
    );
    expect(typeof _compileCheck).toBe("function");
  });
});

describe("GenericFilterTool label associations", () => {
  const sampleConfig: FilterToolConfig = {
    title: "Test Filter",
    description: "Test filter description",
    params: [
      { id: "intensity", label: "Intensity", type: "slider", defaultValue: 50, min: 0, max: 100, step: 1 },
      {
        id: "mode",
        label: "Blend Mode",
        type: "select",
        defaultValue: "normal",
        options: [
          { label: "Normal", value: "normal" },
          { label: "Multiply", value: "multiply" },
        ],
      },
      { id: "radius", label: "Radius (px)", type: "number", defaultValue: 4, min: 1, max: 20, step: 1 },
      { id: "watermark", label: "Watermark Text", type: "text", defaultValue: "ClipSafe" },
      { id: "invert", label: "Invert Colors", type: "toggle", defaultValue: false },
    ],
    buildArgs: () => ({ args: [], outputFileName: "out.mp4" }),
  };

  beforeEach(() => {
    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    useVideoStore.setState({
      file,
      fileUrl: "blob:sample",
      fileName: "sample.mp4",
      isProcessing: false,
      outputUrl: null,
    });
  });

  it("associates every parameter label with its Slider, SelectTrigger, Input, or Switch", () => {
    render(<GenericFilterTool config={sampleConfig} />);

    expect(screen.getByRole("slider", { name: "Intensity" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Blend Mode" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Radius (px)" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Watermark Text" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Invert Colors" })).toBeInTheDocument();
  });
});

describe("ToolsBrowserPage accessibility", () => {
  it("labels the search input and exposes accessible name and pressed state on favorite buttons", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <ToolsBrowserPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("textbox", { name: "Search tools" })).toBeInTheDocument();

    const favButtons = screen.getAllByRole("button", { name: /^Favorite / });
    expect(favButtons.length).toBeGreaterThan(0);
    expect(favButtons[0]).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(favButtons[0]);
    expect(favButtons[0]).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Editor panels and navigation accessibility", () => {
  it("labels ToolBar icon buttons, toggle states, zoom slider, and project name input", () => {
    useEditorStore.setState({ snapEnabled: true, projectName: "My Video", zoom: 100 });
    useLayoutStore.setState({
      theaterMode: false,
      showMediaBin: true,
      showProperties: true,
      showCaptions: false,
    });
    useAiStore.setState({ isPanelOpen: false });

    render(
      <TooltipProvider>
        <ToolBar />
      </TooltipProvider>,
    );

    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Redo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Snap to edges" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Split at playhead" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip back 5 seconds" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip forward 5 seconds" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Timeline zoom" })).toHaveAttribute("aria-valuetext", "100%");
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Theater Mode" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Media Bin" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Properties" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Captions" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "AI Assistant" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "My Video" }));
    expect(screen.getByRole("textbox", { name: "Project name" })).toBeInTheDocument();
  });

  it("associates labels, color swatches, and filter buttons in PropertiesPanel", () => {
    useEditorStore.setState({
      selection: ["clip-1"],
      clips: {
        "clip-1": {
          id: "clip-1",
          trackId: "track-1",
          mediaId: "media-1",
          label: "Intro Clip",
          startOnTimeline: 0,
          duration: 5,
          trimStart: 0,
          trimEnd: 5,
          opacity: 0.8,
          volume: 1,
          speed: 1,
          color: "hsl(0 100% 62%)",
          filters: [{ id: "f-1", type: "blur", params: { intensity: 5 } }],
        },
      },
    });

    render(<PropertiesPanel />);

    expect(screen.getByRole("textbox", { name: "Label" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Start (s)" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Duration (s)" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Trim In" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Trim Out" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Opacity/ })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Volume/ })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Speed/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set clip color to Red" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Set clip color to Blue" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Add filter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove blur filter" })).toBeInTheDocument();
  });

  it("labels CaptionPropertiesPanel controls and icon buttons", () => {
    render(
      <CaptionPropertiesPanel
        style={DEFAULT_CAPTION_STYLE}
        onChange={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "Reset caption style" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close caption properties" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Font Family" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Font Size/ })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Uppercase" })).toBeInTheDocument();
  });

  it("labels AiChat buttons, prompt input, and settings controls", () => {
    render(<AiChat />);

    expect(screen.getByRole("button", { name: "Clear chat messages" })).toBeInTheDocument();
    const settingsBtn = screen.getByRole("button", { name: "AI settings" });
    expect(settingsBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("textbox", { name: "Ask AI to edit your video" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();

    fireEvent.click(settingsBtn);
    expect(settingsBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Model" })).toBeInTheDocument();
    expect(screen.getByLabelText(/openai API Key/i)).toBeInTheDocument();
  });

  it("labels AppSidebar search input and avoids redundant aria-label when expanded", () => {
    render(
      <MemoryRouter>
        <SidebarProvider defaultOpen={true}>
          <AppSidebar onShortcutsClick={() => {}} />
        </SidebarProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("textbox", { name: "Search tools" })).toBeInTheDocument();
    const shortcutsBtn = screen.getByRole("button", { name: "Shortcuts" });
    expect(shortcutsBtn).not.toHaveAttribute("aria-label");
  });

  it("exposes aria-label on collapsed AppSidebar theme and shortcuts buttons", () => {
    render(
      <MemoryRouter>
        <SidebarProvider defaultOpen={false}>
          <AppSidebar onShortcutsClick={() => {}} />
        </SidebarProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Shortcuts" })).toHaveAttribute("aria-label", "Shortcuts");
    expect(screen.getByRole("button", { name: /Mode$/ })).toHaveAttribute("aria-label");
  });
});
