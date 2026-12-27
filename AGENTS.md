# OpenTabs

Follow [the development and security guidelines](docs/development.md). Inspect the repo and [TODO.md](TODO.md) before editing. Read [the project brief](PROJECT_BRIEF.md) before architectural changes and get approval before changing confirmed decisions.

- Keep the WXT extension local-first. Use strict TypeScript, thin entrypoints and focused modules.
- Validate messages and permissions, protect credentials and require destination-aware approval for consequential actions.
- Verify uncertain APIs against official docs. Run type checks, tests, both browser builds and Firefox lint. Test on controlled fixtures in available browsers.
- Update TODO as work changes. Report results and remaining gaps.
