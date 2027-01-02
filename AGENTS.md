# ClipSafe AI Agent Metadata 🤖💎🚀

> [!NOTE]
> This file helps AI coding assistants (like Cursor, Windsurf, or Gemini) understand the project architecture and design patterns.

## Project Vision
ClipSafe is a **Browser-side AI Media Platform**. It avoids server-side processing to ensure absolute user privacy.

## Architectural Patterns
- **Local-First**: All heavy lifting (AI, Video) must happen on the client.
- **Wasm-Driven**: FFmpeg.wasm is the primary video processing engine.
- **Style Consistency**: Use the **Obsidian** (Dark) and **Porcelain** (Light) design tokens.
- **Component Standard**: React + Shadcn UI + Tailwind CSS.

## Key Files for Agents
- [toolRegistry.ts](src/lib/toolRegistry.ts): Index of all micro-tools.
- [ai.ts](src/lib/ai.ts): LLM integration and tool-calling logic.
- [AppLayout.tsx](src/pages/AppLayout.tsx): The main shell of the editor platform.

## Agent Guidelines
1.  **Never add Cloud Dependencies**: All processing must remain serverless.
2.  **Maintain High Performance**: Be mindful of Wasm memory and bundle sizes.
3.  **Privacy First**: No telemetry or data collection in any generated code.

## Local Verification
- **Runtime**: Use **Node.js 22** (see `.nvmrc`) to match `.github/workflows/ci.yml`.
- **Install dependencies**: `npm install` (or `npm ci` in clean environments) — installs dependencies, initializes git hooks, and syncs FFmpeg/ONNX assets.
- **Lockfile parity**: Whenever `package.json` dependencies change, keep all three lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `bun.lock`) synchronized so Vercel `--frozen-lockfile` previews pass (`pnpm install --lockfile-only --no-frozen-lockfile && bun install --lockfile-only`).
- **Unified check**: `npm run check` — runs `npm run typecheck && npm run check:scripts && npm run lint && NODE_ENV=production npm run build && npm test` in CI order and exits non-zero on the first failure.

Run the following commands locally to mirror CI checks and dependency security audits before pushing a branch:

```bash
npm run typecheck
npm run check:scripts
npm run lint
NODE_ENV=production npm run build
npm test
npm run audit:prod
```

- **Typecheck**: `npm run typecheck` — validates TypeScript across `tsconfig.app.json` and `tsconfig.node.json`.
- **Script Syntax Check**: `npm run check:scripts` — runs `node --check` over `scripts/*.mjs` and `tools/*.mjs`.
- **Lint**: `npm run lint` — runs `eslint . --max-warnings=0` across `**/*.{ts,tsx}` plus `scripts/**/*.mjs` and `tools/**/*.mjs`, failing on any warnings or unused variables.
- **Build**: `NODE_ENV=production npm run build` — generates SEO assets, builds the Vite production bundle, and prerenders static SEO pages (run before `npm test` so `entryBundle.test.ts` validates fresh `dist/` output).
- **Tests**: `npm test` — runs the Vitest test suite once (`vitest run`).
- **Security Audit**: `npm run audit:prod` — mirrors the CI `npm-audit` job by auditing production dependencies at `--audit-level=high` (`npm run audit` checks both dev and production dependencies).

## Static Checks & Pre-Commit Hooks
Before committing changes, validate the entire repository with the strict static analysis checks above.

### Automated Pre-Commit Hook (`husky` + `lint-staged`)
- Running `npm install` automatically initializes git hooks via the `"prepare": "husky"` script in `package.json`, activating `.husky/pre-commit` on fresh clones.
- Every `git commit` runs `.husky/pre-commit`, which executes:
  1. `npx lint-staged` — runs `eslint --max-warnings=0` on staged `*.{ts,tsx,mjs}` files.
  2. `npx tsc -p tsconfig.app.json --noEmit` — runs strict TypeScript typechecking across the app.
- Commits are blocked with a non-zero exit code if any lint error, lint warning, or TypeScript error is detected.

<!-- ASTRYX:START -->
Astryx v0.7.36 · 180 components
CLI: run every command as `pnpm exec astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";
  reset.css makes the page follow the OS light/dark setting. Existing app whose own colors don't follow it (no light-dark() or prefers-color-scheme): add :where(html:not([data-theme])) { color-scheme: light } after the imports, plus .dark { color-scheme: dark } if it puts .dark on <html>. A <Theme> doesn't change the app's own colors.

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then Tailwind utilities backed by tokens. No raw hex/px.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded/arbitrary value (bg-[#fff], p-[13px]) with the component or a token-backed utility.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
