import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useTheme } from "next-themes";
import { Theme, useTheme as useAstryxTheme } from "@astryxdesign/core/theme";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { defaultThemeSlug, themes } from "@/astryx-themes";
import { ThemeProvider } from "@/components/theme-provider";

const ROOT_DIR = path.resolve(__dirname, "../..");

function ThemeModeProbe() {
  const { resolvedTheme, setTheme } = useTheme();
  const astryxTheme = useAstryxTheme();
  return (
    <VStack gap={3} data-testid="astryx-probe-stack">
      <HStack gap={2} align="center">
        <span data-testid="astryx-theme-name">{astryxTheme.name}</span>
        <span data-testid="astryx-theme-mode">{astryxTheme.mode}</span>
        <span data-testid="astryx-mode-label">{resolvedTheme ?? "light"}</span>
        <Button
          label="Switch Mode"
          variant="primary"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        />
      </HStack>
    </VStack>
  );
}

describe("Wave 115 — Astryx Design System Foundation & <Theme> Root", () => {
  it("runs on React 19+", () => {
    const major = Number.parseInt(React.version.split(".")[0] ?? "0", 10);
    expect(major).toBeGreaterThanOrEqual(19);
  });

  it("wires generated neutral theme and renders ThemeProvider with Astryx <Theme> context", () => {
    expect(defaultThemeSlug).toBe("neutral");
    expect(themes[defaultThemeSlug]).toBeDefined();
    expect(themes[defaultThemeSlug].name).toBe("neutral");

    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("astryx-theme-name")).toHaveTextContent("neutral");
    expect(screen.getByTestId("astryx-theme-mode")).toHaveTextContent("light");
    expect(screen.getByTestId("astryx-mode-label")).toHaveTextContent("light");

    const toggleButton = screen.getByRole("button", { name: "Switch Mode" });
    fireEvent.click(toggleButton);
    expect(screen.getByTestId("astryx-mode-label")).toHaveTextContent("dark");
    expect(screen.getByTestId("astryx-theme-mode")).toHaveTextContent("dark");
  });

  it("renders verified @astryxdesign/core primitives (Button, VStack, HStack) with click & accessibility support", () => {
    const onPrimaryClick = vi.fn();
    const onDisabledClick = vi.fn();

    render(
      <Theme theme={themes[defaultThemeSlug]} mode="light">
        <VStack gap={4} data-testid="foundation-vstack">
          <HStack gap={2} data-testid="foundation-hstack">
            <Button label="Export Video" variant="primary" onClick={onPrimaryClick} />
            <Button
              label="Locked Action"
              variant="secondary"
              isDisabled
              onClick={onDisabledClick}
            />
          </HStack>
        </VStack>
      </Theme>,
    );

    expect(screen.getByTestId("foundation-vstack")).toBeInTheDocument();
    expect(screen.getByTestId("foundation-hstack")).toBeInTheDocument();

    const primaryBtn = screen.getByRole("button", { name: "Export Video" });
    expect(primaryBtn).toBeEnabled();
    fireEvent.click(primaryBtn);
    expect(onPrimaryClick).toHaveBeenCalledTimes(1);

    const disabledBtn = screen.getByRole("button", { name: "Locked Action" });
    expect(disabledBtn).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(disabledBtn);
    expect(onDisabledClick).not.toHaveBeenCalled();
  });

  it("declares canonical CSS cascade layer ordering before Tailwind and Astryx imports", () => {
    const layersCss = fs.readFileSync(path.join(ROOT_DIR, "src/layers.css"), "utf-8");
    const indexCss = fs.readFileSync(path.join(ROOT_DIR, "src/index.css"), "utf-8");
    const mainTsx = fs.readFileSync(path.join(ROOT_DIR, "src/main.tsx"), "utf-8");

    expect(layersCss).toContain("@layer reset, tw-preflight, astryx-base, astryx-theme;");
    expect(indexCss).toContain('@import "@astryxdesign/core/reset.css";');
    expect(indexCss).toContain('@import "@astryxdesign/core/astryx.css";');
    expect(indexCss).toContain('@import "@astryxdesign/theme-neutral/theme.css";');
    expect(indexCss).toMatch(/@layer\s+tw-preflight\s*\{[\s\S]*@tailwind\s+base;/);

    const layersIdx = mainTsx.indexOf('import "./layers.css";');
    const indexIdx = mainTsx.indexOf('import "./index.css";');
    const appIdx = mainTsx.indexOf('import App from "./App.tsx";');
    expect(layersIdx).toBeGreaterThanOrEqual(0);
    expect(indexIdx).toBeGreaterThan(layersIdx);
    expect(appIdx).toBeGreaterThan(indexIdx);
  });
});
