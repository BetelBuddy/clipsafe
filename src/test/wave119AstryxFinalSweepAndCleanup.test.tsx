import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import NotFound from "@/pages/NotFound";
import PrivacyPage from "@/pages/PrivacyPage";
import ComparePage from "@/pages/seo/ComparePage";
import IsItSafePage from "@/pages/seo/IsItSafePage";
import NoUploadPage from "@/pages/seo/NoUploadPage";
import OfflinePage from "@/pages/seo/OfflinePage";
import FormatsPage from "@/pages/seo/FormatsPage";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { MediaGuardBanner } from "@/components/MediaGuardBanner";
import { HistoryModal } from "@/components/editor/HistoryModal";
import { ProjectSettingsModal } from "@/components/editor/ProjectSettingsModal";
import { TimelineSearchModal } from "@/components/editor/TimelineSearchModal";
import { useEditorStore } from "@/stores/editorStore";

const ROOT_DIR = path.resolve(__dirname, "../..");

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter(([msg, err]) => {
    if (err instanceof Error && err.message.includes("Boom test crash")) return false;
    if (typeof msg !== "string") return true;
    return (
      !msg.includes("Encountered a script tag while rendering React component") &&
      !msg.includes("Not implemented: HTMLMediaElement") &&
      !msg.includes("Not implemented: HTMLCanvasElement.prototype.getContext") &&
      !msg.includes("404 Error: User attempted to access non-existent route:") &&
      !msg.includes("[RouteErrorBoundary] Uncaught route error:") &&
      !msg.includes("Error: Uncaught [Error: Boom")
    );
  });
}

function walkTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes("wave119AstryxFinalSweepAndCleanup")) {
      results.push(full);
    }
  }
  return results;
}

describe("Wave 119 — Final 100% Astryx Sweep, Dead UI & Unused Radix Cleanup", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    useEditorStore.getState().resetProject();
  });

  it("renders migrated NotFound and PrivacyPage cleanly inside <Theme>", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { unmount } = render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter initialEntries={["/does-not-exist"]}>
          <NotFound />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "404" })).toBeInTheDocument();
    expect(screen.getByText(/oops! page not found/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /return to home/i })).toBeInTheDocument();
    unmount();

    render(
      <ThemeProvider defaultTheme="light">
        <MemoryRouter initialEntries={["/privacy"]}>
          <PrivacyPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: /local-first privacy architecture/i })).toBeInTheDocument();
    expect(screen.getByTestId("architecture-path-local")).toBeInTheDocument();
    expect(screen.getByTestId("architecture-path-cloud-ai")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /faq/i })).toBeInTheDocument();

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated Trust & SEO pages (Compare, IsItSafe, NoUpload, Offline, Formats) inside <Theme> with zero console errors", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const pages = [
      { route: "/compare", element: <ComparePage />, heading: /side-by-side feature matrix/i },
      { route: "/is-it-safe", element: <IsItSafePage />, heading: /security comparison/i },
      { route: "/no-upload", element: <NoUploadPage />, heading: /local webassembly vs/i },
      { route: "/offline", element: <OfflinePage />, heading: /flights & commutes/i },
      { route: "/formats", element: <FormatsPage />, heading: /format conversion guides/i },
    ];

    for (const page of pages) {
      const { unmount } = render(
        <ThemeProvider defaultTheme="dark">
          <MemoryRouter initialEntries={[page.route]}>
            {page.element}
          </MemoryRouter>
        </ThemeProvider>,
      );
      expect(screen.getByRole("heading", { name: page.heading })).toBeInTheDocument();
      unmount();
    }

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated RouteErrorBoundary fallback and MediaGuardBanner inside <Theme>", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onReload = vi.fn();

    function Boom(): never {
      throw new Error("Boom test crash");
    }

    const { unmount } = render(
      <ThemeProvider defaultTheme="dark">
        <RouteErrorBoundary onReload={onReload}>
          <Boom />
        </RouteErrorBoundary>
      </ThemeProvider>,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /something went wrong/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /reload page/i }));
    expect(onReload).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <ThemeProvider defaultTheme="light">
        <MemoryRouter>
          <MediaGuardBanner
            file={{ name: "archive.mkv", size: 650 * 1024 * 1024, type: "video/x-matroska" }}
            decodeFailed
          />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("large-file-guard-banner")).toBeInTheDocument();
    expect(screen.getByTestId("format-guidance-banner")).toBeInTheDocument();

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("renders migrated HistoryModal, ProjectSettingsModal, and TimelineSearchModal inside <Theme> with zero console errors", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { unmount: unmountHistory } = render(
      <ThemeProvider defaultTheme="dark">
        <HistoryModal open onOpenChange={vi.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByText("Edit History")).toBeInTheDocument();
    expect(screen.getByText(/no edit history yet/i)).toBeInTheDocument();
    unmountHistory();

    const { unmount: unmountSettings } = render(
      <ThemeProvider defaultTheme="dark">
        <ProjectSettingsModal open onOpenChange={vi.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByText("Project Settings")).toBeInTheDocument();
    expect(screen.getByLabelText(/project name/i)).toBeInTheDocument();
    unmountSettings();

    const { unmount: unmountSearch } = render(
      <ThemeProvider defaultTheme="dark">
        <TimelineSearchModal open onOpenChange={vi.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("timeline-search-modal")).toBeInTheDocument();
    expect(screen.getByText(/no matching clips or chapters found/i)).toBeInTheDocument();
    unmountSearch();

    expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  it("verifies pruned unused @radix-ui/* packages are absent from package.json and src/ has zero stale imports", () => {
    const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    const prunedPackages = [
      "@radix-ui/react-label",
      "@radix-ui/react-progress",
      "@radix-ui/react-separator",
    ];

    for (const pkg of prunedPackages) {
      expect(pkgJson.dependencies?.[pkg]).toBeUndefined();
      expect(pkgJson.devDependencies?.[pkg]).toBeUndefined();
    }

    const srcFiles = walkTsFiles(path.join(ROOT_DIR, "src"));
    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, "utf8");
      for (const pkg of prunedPackages) {
        expect(content, `Stale import of ${pkg} found in ${filePath}`).not.toContain(pkg);
      }
    }
  });

  it("preserves core Astryx invariants: src/layers.css, <Theme> root, and react-resizable-panels v4", () => {
    const layersCss = fs.readFileSync(path.join(ROOT_DIR, "src/layers.css"), "utf8");
    expect(layersCss).toContain("@layer reset, tw-preflight, astryx-base, astryx-theme;");

    const themeProvider = fs.readFileSync(path.join(ROOT_DIR, "src/components/theme-provider.tsx"), "utf8");
    expect(themeProvider).toContain("@astryxdesign/core/theme");

    const resizable = fs.readFileSync(path.join(ROOT_DIR, "src/components/ui/resizable.tsx"), "utf8");
    expect(resizable).toContain("react-resizable-panels");
  });
});
