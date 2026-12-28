## PR Checklist 💎🚀

Please ensure your PR meets the following requirements:

- [ ] My code follows the coding standards in [CONTRIBUTING.md](CONTRIBUTING.md).
- [ ] I have performed a self-review of my own code.
- [ ] I have commented my code, particularly in hard-to-understand areas.
- [ ] I ran `npm run typecheck` and `npm run check:scripts` locally with no errors.
- [ ] I ran `npm run lint` (`--max-warnings=0`), `NODE_ENV=production npm run build`, `npm test`, and `npm run audit:prod` locally (Node 22, matching `.nvmrc`) with no warnings or errors.
- [ ] If `package.json` dependencies changed, all three lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `bun.lock`) are synchronized.
- [ ] I have tested my changes in at least one modern browser.
- [ ] My PR has a descriptive title and clearly explains "Why" and "How".

---
*Thank you for contributing to ClipSafe!*
