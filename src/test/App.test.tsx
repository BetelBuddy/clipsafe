import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "@/App";

describe("App root render", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    window.history.pushState({}, "", "/");
  });

  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it("mounts the root application tree and landing route without React Query context", async () => {
    render(<App />);

    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/private video editing & tools/i);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("renders the NotFound page for unknown routes", async () => {
    window.history.pushState({}, "", "/non-existent-route-check");
    render(<App />);

    expect(await screen.findByText("404")).toBeInTheDocument();
  });
});
