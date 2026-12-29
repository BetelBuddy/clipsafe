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
    expect(screen.getByRole("group", { name: /filter tools by category/i })).toBeInTheDocument();

    const allOption = screen.getByRole("radio", { name: /^all/i });
    expect(allOption).toHaveAttribute("aria-checked", "true");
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

    const audioOption = screen.getByRole("radio", { name: /^audio$/i });
    fireEvent.click(audioOption);
    expect(audioOption).toHaveAttribute("aria-checked", "true");

    const searchInput = screen.getByRole("searchbox", { name: /search tools/i });
    fireEvent.change(searchInput, { target: { value: "zzzznotarealt00l" } });

    expect(screen.getByText(/no tools found for/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /show all tools/i }));
    expect(searchInput).toHaveValue("");
  });

  it("toggles tool favorites with accessible aria-pressed state", () => {
    renderToolsBrowser();

    const favButton = screen.getByRole("button", { name: /pin trim.*to favorites/i });
    expect(favButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(favButton);
    const unfavButtons = screen.getAllByRole("button", { name: /unpin trim.*from favorites/i });
    expect(unfavButtons.length).toBeGreaterThan(0);
    expect(unfavButtons[0]).toHaveAttribute("aria-pressed", "true");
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
