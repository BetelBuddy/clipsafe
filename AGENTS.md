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

