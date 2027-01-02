import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button, IconButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SEOPageLayout } from "@/components/seo/SEOPageLayout";
import AppLayout from "@/pages/AppLayout";
import LandingPage from "@/pages/LandingPage";
import ToolsBrowserPage from "@/pages/ToolsBrowserPage";

vi.mock("@/components/FFmpegLoader", () => ({
  FFmpegLoader: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const ROOT_DIR = path.resolve(__dirname, "../..");

describe("Wave 116 — Astryx Core UI Primitives & Global App Shell", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
  });

  describe("Migrated core UI primitives inside <Theme>", () => {
    it("renders Astryx-backed Button and IconButton forwarding refs, events, disabled, and aria attributes", () => {
      const buttonRef = React.createRef<HTMLButtonElement>();
      const iconRef = React.createRef<HTMLButtonElement>();
      const onPrimaryClick = vi.fn();
      const onDisabledClick = vi.fn();
      const onToggleClick = vi.fn();

      render(
        <ThemeProvider defaultTheme="dark">
          <div>
            <Button
              ref={buttonRef}
              variant="default"
              size="sm"
              data-testid="astryx-primary-btn"
              onClick={onPrimaryClick}
            >
              Export Video
            </Button>
            <Button
              variant="destructive"
              disabled
              data-testid="astryx-disabled-btn"
              onClick={onDisabledClick}
            >
              Delete Clip
            </Button>
            <IconButton
              ref={iconRef}
              variant="ghost"
              aria-label="Toggle mute"
              aria-pressed={true}
              data-testid="astryx-icon-btn"
              onClick={onToggleClick}
            >
              <span aria-hidden="true">M</span>
            </IconButton>
          </div>
        </ThemeProvider>,
      );

      const primaryBtn = screen.getByTestId("astryx-primary-btn");
      expect(buttonRef.current).toBe(primaryBtn);
      expect(primaryBtn).toHaveAccessibleName("Export Video");
      fireEvent.click(primaryBtn);
      expect(onPrimaryClick).toHaveBeenCalledTimes(1);

      const disabledBtn = screen.getByTestId("astryx-disabled-btn");
      expect(disabledBtn).toBeDisabled();
      expect(disabledBtn).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(disabledBtn);
      expect(onDisabledClick).not.toHaveBeenCalled();

      const iconBtn = screen.getByTestId("astryx-icon-btn");
      expect(iconRef.current).toBe(iconBtn);
      expect(iconBtn).toHaveAttribute("aria-label", "Toggle mute");
      expect(iconBtn).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(iconBtn);
      expect(onToggleClick).toHaveBeenCalledTimes(1);
    });

    it("renders Astryx-backed Badge, Progress, and Label inside <Theme>", () => {
      const progressRef = React.createRef<HTMLDivElement>();
      const labelRef = React.createRef<HTMLLabelElement>();

      render(
        <ThemeProvider defaultTheme="light">
          <div>
            <Badge variant="secondary" data-testid="astryx-badge">
              100% Local
            </Badge>
            <Badge variant="destructive" data-testid="astryx-badge-error">
              Error
            </Badge>
            <Progress
              ref={progressRef}
              value={65}
              max={100}
              aria-label="Render progress"
              data-testid="astryx-progress"
            />
            <Label ref={labelRef} htmlFor="clip-name-input" data-testid="astryx-label">
              Clip Name
            </Label>
            <input id="clip-name-input" type="text" defaultValue="Intro" />
          </div>
        </ThemeProvider>,
      );

      expect(screen.getByTestId("astryx-badge")).toHaveTextContent("100% Local");
      expect(screen.getByTestId("astryx-badge-error")).toHaveTextContent("Error");

      const progressEl = screen.getByRole("progressbar", { name: "Render progress" });
      expect(progressEl).toHaveAttribute("aria-valuenow", "65");
      expect(progressRef.current).not.toBeNull();

      const labelEl = screen.getByTestId("astryx-label");
      expect(labelRef.current).toBe(labelEl);
      expect(labelEl.tagName).toBe("LABEL");
      expect(screen.getByLabelText("Clip Name")).toHaveValue("Intro");
    });
  });

  describe("Migrated Global App Shell (Headers, Footers, ThemeToggle)", () => {
    it("renders SEOPageLayout Header & Footer with semantic landmarks, links, and working ThemeToggle without console errors", () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      render(
        <ThemeProvider defaultTheme="light">
          <MemoryRouter>
            <SEOPageLayout
              breadcrumbs={[
                { name: "Home", path: "/" },
                { name: "Formats", path: "/formats" },
              ]}
            >
              <section>
                <h1>Supported Formats</h1>
              </section>
            </SEOPageLayout>
          </MemoryRouter>
        </ThemeProvider>,
      );

      expect(screen.getByRole("banner")).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
      expect(screen.getByRole("contentinfo")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
        "href",
        "#main-content",
      );
      expect(screen.getByRole("link", { name: "Open Editor" })).toHaveAttribute("href", "/editor");

      const toggleBtn = screen.getByRole("button", { name: /toggle theme/i });
      fireEvent.click(toggleBtn);
      expect(document.documentElement.classList.contains("dark")).toBe(true);

      expect(consoleErrorSpy).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it("renders LandingPage Astryx header & footer cleanly without nested interactive controls", () => {
      const { container: landingContainer } = render(
        <ThemeProvider defaultTheme="dark">
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </ThemeProvider>,
      );

      expect(landingContainer.querySelectorAll("a button, button a")).toHaveLength(0);
      expect(screen.getByRole("banner")).toBeInTheDocument();
      expect(screen.getByRole("contentinfo")).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Footer" })).toBeInTheDocument();
    });

    it("renders ToolsBrowserPage Astryx header cleanly without nested interactive controls", () => {
      const { container: toolsContainer } = render(
        <ThemeProvider defaultTheme="dark">
          <MemoryRouter>
            <ToolsBrowserPage />
          </MemoryRouter>
        </ThemeProvider>,
      );

      expect(toolsContainer.querySelectorAll("a button, button a")).toHaveLength(0);
      expect(screen.getByRole("link", { name: /open video editor/i })).toHaveAttribute("href", "/editor");
    });

    it("renders AppLayout Astryx headers, breadcrumb nav, shortcuts button, and ThemeToggle cleanly", () => {
      render(
        <ThemeProvider defaultTheme="light">
          <TooltipProvider>
            <MemoryRouter initialEntries={["/app/trim"]}>
              <Routes>
                <Route path="/app" element={<AppLayout />}>
                  <Route path=":toolId" element={<div data-testid="wave116-outlet">Trim Workspace</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </TooltipProvider>
        </ThemeProvider>,
      );

      expect(screen.getByTestId("wave116-outlet")).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Keyboard shortcuts" })).toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    });

    it("toggles dark/light mode via both ThemeToggle variants", () => {
      render(
        <ThemeProvider defaultTheme="light">
          <div>
            <ThemeToggle variant="icon" />
            <ThemeToggle variant="sidebar" />
          </div>
        </ThemeProvider>,
      );

      const toggles = screen.getAllByRole("button", { name: /toggle theme/i });
      expect(toggles).toHaveLength(2);
      expect(toggles[0]).toHaveAttribute("aria-pressed", "false");

      fireEvent.click(toggles[1]);
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(toggles[0]).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("Dead legacy UI component deletion", () => {
    it("removes dead separator.tsx and skeleton.tsx while keeping resizable.tsx intact", () => {
      expect(fs.existsSync(path.join(ROOT_DIR, "src/components/ui/separator.tsx"))).toBe(false);
      expect(fs.existsSync(path.join(ROOT_DIR, "src/components/ui/skeleton.tsx"))).toBe(false);
      expect(fs.existsSync(path.join(ROOT_DIR, "src/components/ui/resizable.tsx"))).toBe(true);

      const sidebarSrc = fs.readFileSync(
        path.join(ROOT_DIR, "src/components/ui/sidebar.tsx"),
        "utf-8",
      );
      expect(sidebarSrc).not.toContain("@/components/ui/separator");
      expect(sidebarSrc).not.toContain("@/components/ui/skeleton");
    });
  });
});
