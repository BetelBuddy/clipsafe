import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import LandingPage from "@/pages/LandingPage";
import ToolsBrowserPage from "@/pages/ToolsBrowserPage";
import ProgrammaticToolPage from "@/pages/seo/ProgrammaticToolPage";
import { ToolPageShell } from "@/components/tools/ToolPageShell";
import { SEOToolContent } from "@/components/seo/SEOToolContent";
import { useVideoStore } from "@/stores/videoStore";
import { TOOLS } from "@/lib/toolRegistry";

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter(
    ([msg]) => typeof msg !== "string" || !msg.includes("Encountered a script tag while rendering React component"),
  );
}

describe("Wave 117 — Astryx Public Pages, Tool Directory, Tool Chrome & /guides/* Chrome", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    useVideoStore.getState().clearFile();
    useVideoStore.setState({
      isProcessing: false,
      processingProgress: 0,
      processingLabel: "",
      processingLog: [],
      processingStage: "idle",
      processingStartedAt: null,
      jobStatus: "idle",
      jobError: null,
      outputUrl: null,
      outputFileName: "",
      outputSize: 0,
    });
  });

  it("renders migrated LandingPage Hero, Trust Strip, Popular Tools Grid, and Privacy Showcase inside <Theme> with zero console errors", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /private video editing & tools/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /popular video tools/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /your videos never leave your device/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /learn how local processing works/i })).toHaveAttribute("href", "/privacy");

    // Zero nested interactive controls (a button / button a)
    expect(container.querySelectorAll("a button, button a")).toHaveLength(0);
    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated ToolsBrowserPage with Astryx TextInput search, '/' shortcut, category filters, and pin toggle", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { container } = render(
      <ThemeProvider defaultTheme="light">
        <MemoryRouter>
          <ToolsBrowserPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: /all video tools/i })).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: /search tools/i });
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(searchInput);

    fireEvent.change(searchInput, { target: { value: "compress" } });
    expect(screen.getByText(/tool.*found/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /^compress$/i })).toBeInTheDocument();

    const clearBtn = screen.getByRole("button", { name: /clear search/i });
    fireEvent.click(clearBtn);
    expect(searchInput).toHaveValue("");

    const audioRadio = screen.getByRole("radio", { name: /^audio$/i });
    fireEvent.click(audioRadio);
    expect(audioRadio).toHaveAttribute("aria-checked", "true");

    const allRadio = screen.getByRole("radio", { name: /^all/i });
    fireEvent.click(allRadio);

    const pinBtn = screen.getByRole("button", { name: /pin trim.*to favorites/i });
    fireEvent.click(pinBtn);
    expect(screen.getByTestId("tools-browser-pinned")).toBeInTheDocument();

    expect(container.querySelectorAll("a button, button a")).toHaveLength(0);
    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated ToolPageShell, FileDropZone, ProcessingOverlay (unique role=status), DownloadOutput, and SEOToolContent inside <Theme>", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const trimTool = TOOLS.find((t) => t.id === "trim") ?? TOOLS[0];

    useVideoStore.setState({
      isProcessing: true,
      processingProgress: 55,
      processingLabel: "Trimming clip...",
      processingStage: "encoding",
      jobStatus: "running",
      fileSize: 2_000_000,
      outputUrl: "blob:http://localhost/trimmed.mp4",
      outputSize: 1_200_000,
      outputFileName: "trimmed.mp4",
    });

    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <ToolPageShell title="Trim Video" description="Cut clips accurately" badge="Fast">
            <SEOToolContent tool={trimTool} />
          </ToolPageShell>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Trim Video" })).toBeInTheDocument();
    expect(screen.getByText("Fast")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /choose video/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download trimmed\.mp4/i })).toBeInTheDocument();

    // Unique role="status" live region for ProcessingOverlay
    const statusRegions = screen.getAllByRole("status");
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveTextContent("Trimming clip...");
    expect(screen.getByRole("progressbar", { name: "Processing progress" })).toHaveAttribute("aria-valuenow", "55");

    // SEOToolContent renders Astryx headings & cards
    expect(screen.getByRole("region", { name: `About ${trimTool.title}` })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /frequently asked questions/i })).toBeInTheDocument();

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated /guides/* ProgrammaticToolPage and SEOSections inside <Theme> with breadcrumbs, comparison, pitfalls, steps, and FAQs", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { container } = render(
      <ThemeProvider defaultTheme="light">
        <MemoryRouter initialEntries={["/guides/ai-auto-captions-without-api-key"]}>
          <Routes>
            <Route path="/guides/:slug" element={<ProgrammaticToolPage routeType="guides" />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getAllByRole("banner").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 2, name: /common pitfalls & pro tips/i })).toBeInTheDocument();
    });

    expect(screen.getByRole("heading", { level: 1, name: /ai auto-captions without api key/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /step-by-step guide/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /frequently asked questions/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /related tools & guides/i })).toBeInTheDocument();

    expect(container.querySelectorAll("a button, button a")).toHaveLength(0);
    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });
});
