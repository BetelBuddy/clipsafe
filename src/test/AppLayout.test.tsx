import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppLayout from "@/pages/AppLayout";

vi.mock("@/components/FFmpegLoader", () => ({
  FFmpegLoader: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function renderAppLayout(initialEntry = "/app/trim") {
  return render(
    <ThemeProvider>
      <TooltipProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/app" element={<AppLayout />}>
              <Route path=":toolId" element={<div data-testid="tool-outlet">Tool Content</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </TooltipProvider>
    </ThemeProvider>
  );
}

describe("AppLayout", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
  });

  it("renders navigation shell, active tool content, and opens Cmd+K search palette", () => {
    renderAppLayout("/app/trim");

    expect(screen.getByTestId("tool-outlet")).toBeInTheDocument();

    // Trigger Cmd+K / Ctrl+K shortcut
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    const commandInput = screen.getByPlaceholderText(/search tools, editor, or pages/i);
    expect(commandInput).toBeInTheDocument();

    // Close with Ctrl+K again
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByPlaceholderText(/search tools, editor, or pages/i)).not.toBeInTheDocument();
  });

  it("toggles theme from header action", () => {
    renderAppLayout("/app/trim");

    const toggleButtons = screen.getAllByRole("button", { name: /toggle theme/i });
    expect(toggleButtons.length).toBeGreaterThan(0);

    fireEvent.click(toggleButtons[0]);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("applies scroll-padding-top offset to main so keyboard-focused controls clear sticky headers", () => {
    renderAppLayout("/app/trim");

    const main = screen.getByRole("main");
    expect(main.className).toContain("scroll-pt-[calc(var(--app-header-height)+1rem)]");
  });
});
