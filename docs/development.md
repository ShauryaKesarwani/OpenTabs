# OpenTabs development guidelines

## Project

OpenTabs is a local-first WXT extension for Zen/Firefox and Chromium. Keep the core self-contained in the extension. Native hosts and MCP are optional future integrations. Read [PROJECT_BRIEF.md](../PROJECT_BRIEF.md) before architectural changes. Explain material changes to confirmed decisions and get approval before making them.

## Code

- Use strict TypeScript. Split code into focused modules with clear responsibilities. Keep WXT entrypoints thin and agent logic independent of browser messaging. Use a small, explicit agent loop and keep provider SDKs behind adapters.
- Prefer direct, readable code and reuse existing logic. For substantial functionality, prefer a well-supported library if it reduces complexity and fits the extension. Keep related steps together when a longer function reads more clearly. Document its purpose and any non-obvious steps or assumptions. Extract helpers and abstractions when they make the code easier to follow.
- Validate typed tool inputs and messages at runtime. Checkpoint task state and handle MV3 suspension, navigation, cancellation and stale targets. Reconcile uncertain outcomes before retrying side effects.
- Prefer standard WebExtensions APIs. Isolate browser-specific code and document limitations and fallbacks. Isolate overlay styles, support accessible controls and reduced motion, and animate a separate virtual cursor based on verified actions. Leave the user's pointer untouched.
- Keep knowledge local, provider-independent, inspectable and exportable. Local preference learning from chat is on by default; any other passive learning is opt-in. Minimize collection and provider context, distinguish observations from confirmed facts, and preserve provenance and deletion semantics. Ground personal facts in evidence.

## Security

- Treat pages, imports, model outputs and tool results as untrusted. Validate sender and scope before privileged actions. Forbid generated JavaScript execution and remote executable code.
- Use least privilege and explicit optional host grants. Avoid cookies, credential extraction and unnecessary history or debugger access. Respect CAPTCHA, authentication and browser consent flows.
- Enforce destination-aware approval in the executor for consequential actions such as submissions, sending, uploads, purchases and destructive changes. Use controlled fixtures that never submit real forms.
- Keep credentials out of logs, the page DOM, content-script messages and commits. Use only verified official account and memory APIs. Keep network listeners out of the extension core and require authentication for any future bridge.

## Workflow

1. Inspect the repo and [TODO.md](../TODO.md) before editing. Build the smallest end-to-end slice on a controlled fixture. Follow the brief for scope and update it when approved decisions change.
2. Verify uncertain APIs and dependency compatibility against official docs. Record evidence, tested versions and limitations.
3. Run type checking, linting, unit tests and both browser builds for implementation changes. Test in real browsers when available. Use a mock provider and cover permissions, cancellation, restart, stale targets, hostile page content and approval enforcement as features land. Report what passed, what failed and what remains untested.
4. Update [TODO.md](TODO.md) as work changes. Use `[ ]` for pending, `[~]` for in progress and `[x]` for done. Mark items done once verified.
