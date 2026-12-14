import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import ToolsBrowserPage from "@/pages/ToolsBrowserPage";

function renderToolsBrowser() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <ToolsBrowserPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("ToolsBrowserPage", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
  });

  it("renders heading, search input, and category filter pills", () => {
    renderToolsBrowser();

    expect(screen.getByRole("heading", { level: 1, name: /all video tools/i })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: /search tools/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /filter tools by category/i })).toBeInTheDocument();

    const allTab = screen.getByRole("tab", { name: /^all/i });
    expect(allTab).toHaveAttribute("aria-selected", "true");
  });

  it("filters tools by search query and supports clearing", () => {
    renderToolsBrowser();

    const searchInput = screen.getByRole("searchbox", { name: /search tools/i });
    fireEvent.change(searchInput, { target: { value: "trim" } });

    expect(screen.getByText(/tool.*found/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /trim/i })).toBeInTheDocument();

    const clearBtn = screen.getByRole("button", { name: /clear search/i });
    fireEvent.click(clearBtn);
    expect(searchInput).toHaveValue("");
  });

  it("filters by category pill and handles empty search states", () => {
    renderToolsBrowser();

    const audioTab = screen.getByRole("tab", { name: /^audio$/i });
    fireEvent.click(audioTab);
    expect(audioTab).toHaveAttribute("aria-selected", "true");

    const searchInput = screen.getByRole("searchbox", { name: /search tools/i });
    fireEvent.change(searchInput, { target: { value: "zzzznotarealt00l" } });

    expect(screen.getByText(/no tools found for/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /show all tools/i }));
    expect(searchInput).toHaveValue("");
  });

  it("toggles tool favorites with accessible aria-pressed state", () => {
    renderToolsBrowser();

    const favButton = screen.getByRole("button", { name: /add trim.*to favorites/i });
    expect(favButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(favButton);
    const unfavButton = screen.getByRole("button", { name: /remove trim.*from favorites/i });
    expect(unfavButton).toHaveAttribute("aria-pressed", "true");
  });

  it("supports multi-word search, renders capability badges, and focuses search on '/' shortcut", () => {
    renderToolsBrowser();

    const searchInput = screen.getByRole("searchbox", { name: /search tools/i });
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(searchInput);

    fireEvent.change(searchInput, { target: { value: "audio fade" } });
    expect(screen.getByRole("heading", { name: /audio fade/i })).toBeInTheDocument();
    expect(screen.getAllByText("Audio").length).toBeGreaterThan(0);
  });
});
