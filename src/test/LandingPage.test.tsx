import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import LandingPage from "@/pages/LandingPage";

function renderLanding() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe("LandingPage", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
  });

  it("renders the hero value proposition and quick-start action bar", () => {
    renderLanding();

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/private video editing & tools/i);
    expect(screen.getByText(/100% in your browser\. zero uploads\./i)).toBeInTheDocument();

    const editorLink = screen.getByRole("link", { name: /open video editor/i });
    expect(editorLink).toHaveAttribute("href", "/editor");

    const browseLinks = screen.getAllByRole("link", { name: /browse tools/i });
    expect(browseLinks.length).toBeGreaterThan(0);
    expect(browseLinks[0]).toHaveAttribute("href", "/tools");
  });

  it("renders the instant file dropzone and clean trust strip", () => {
    renderLanding();

    expect(
      screen.getByRole("button", { name: /choose (video|file)|drop a video file or click to browse/i })
    ).toBeInTheDocument();

    expect(screen.getAllByText("No Upload").length).toBeGreaterThan(0);
    expect(screen.getByText("No Account")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Works Offline")).toBeInTheDocument();
  });

  it("provides semantic landmarks and an accessible theme toggle", () => {
    renderLanding();

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    const themeButton = screen.getByRole("button", { name: /toggle theme/i });
    fireEvent.click(themeButton);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
