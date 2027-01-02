import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { Theme as AstryxTheme } from "@astryxdesign/core/theme";
import { defaultThemeSlug, themes } from "@/astryx-themes";

export type ThemeProviderProps = React.ComponentProps<typeof NextThemesProvider>;

function AstryxThemeBridge({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  const mode = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <AstryxTheme theme={themes[defaultThemeSlug]} mode={mode}>
      {children}
    </AstryxTheme>
  );
}

export function ThemeProvider({
  children,
  attribute = "class",
  defaultTheme = "light",
  enableSystem = false,
  disableTransitionOnChange = true,
  storageKey = "clipsafe-theme",
  ...props
}: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute={attribute}
      defaultTheme={defaultTheme}
      enableSystem={enableSystem}
      disableTransitionOnChange={disableTransitionOnChange}
      storageKey={storageKey}
      {...props}
    >
      <AstryxThemeBridge>{children}</AstryxThemeBridge>
    </NextThemesProvider>
  );
}
