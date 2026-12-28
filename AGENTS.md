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
- **Runtime**: Use **Node.js 20** to match `.github/workflows/ci.yml`.
- **Install dependencies**: `npm install` (or `npm ci` in clean environments) — installs dependencies, initializes git hooks, and syncs FFmpeg assets.
- **Unified check**: `npm run check` — runs `npm run lint && npm test && npm run build` in strict sequence and exits non-zero on the first failure.

Run the following commands locally to mirror CI checks and dependency security audits before pushing a branch:

```bash
npm run check
npm run typecheck
npm run audit:prod
```

- **Build**: `npm run build` — generates SEO assets, builds the Vite bundle, and prerenders static SEO pages (does not run unit tests).
- **Lint**: `npm run lint` — runs `eslint . --max-warnings=0` with `@typescript-eslint/no-unused-vars` enforced as an error (and fails on any warnings).
- **Tests**: `npm test` — runs the Vitest test suite once (`vitest run`).
- **Typecheck**: `npm run typecheck` — validates TypeScript across `tsconfig.app.json` and `tsconfig.node.json` (also executed in CI).
- **Security Audit**: `npm run audit:prod` — mirrors the CI `npm-audit` job by auditing production dependencies at `--audit-level=high` (`npm run audit` checks both dev and production dependencies).

## Static Checks & Pre-Commit Hooks
Before committing changes, validate the entire repository with the strict static analysis checks above.

### Automated Pre-Commit Hook (`husky` + `lint-staged`)
- Running `npm install` automatically initializes git hooks via the `"prepare": "husky"` script in `package.json`, activating `.husky/pre-commit` on fresh clones.
- Every `git commit` runs `.husky/pre-commit`, which executes:
  1. `npx lint-staged` — runs `eslint --max-warnings=0` on staged `*.{ts,tsx}` files.
  2. `npx tsc -p tsconfig.app.json --noEmit` — runs strict TypeScript typechecking across the app.
- Commits are blocked with a non-zero exit code if any lint error, lint warning, or TypeScript error is detected.

