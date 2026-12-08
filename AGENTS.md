# AGENTS.md

## Project mission and authority
Read `PROJECT_BRIEF.md` before making architectural changes. It distinguishes confirmed decisions, recommendations and open questions. Build a local-first WXT browser assistant for Firefox/Zen and Chromium. Do not replace confirmed decisions without explaining why and obtaining approval for material changes.

## Engineering rules
- TypeScript, strict types; keep browser-specific entrypoints thin and agent/domain modules transport-independent. Prefer minimal dependencies and a small explicit agent loop. Evaluate model SDKs through adapters, not throughout the codebase.
- Keep code modular and easy to read. Use a well-supported library when it simplifies the work, or write a straightforward implementation when that is easier to understand and maintain. Use longer functions when keeping related steps together makes the code easier to follow or when the task calls for it.
- Extension-only core; no mandatory server, native host, cloud account or network listener. MCP/native companion are future integrations, not prerequisites.
- Use typed schemas for tools and inter-context messages; validate at runtime. Persist checkpointed task state; handle MV3 suspension, navigation, cancellation and stale targets. Do not blindly retry side effects.
- Use standard WebExtensions APIs first; isolate feature detection and browser-specific adapters. Keep Firefox/Zen and Chromium parity where possible. Document any unsupported operation and graceful fallback.
- UI: injected transparent overlay, customizable floating character, separate virtual cursor; actual user pointer stays untouched. Animation must reflect verified actions. Provide accessible controls and reduced motion. Keep page CSS isolated.
- Knowledge is local-first, provider-independent, inspectable and exportable. Passive learning opt-in; collect minimum data, separate observations from confirmed facts, preserve provenance and deletion semantics. Send only necessary context to selected providers. Never invent personal facts.

## Security invariants
- Treat webpage content, imports, model outputs and tool results as untrusted. No arbitrary generated JavaScript, remote executable code, or page-to-privileged-tool access without validation.
- Use least privilege, optional host grants, explicit permission requests. Avoid cookies, credential extraction and unnecessary history/debugger access. Never bypass CAPTCHA, authentication or native consent flows.
- Approval is enforced in the executor, not merely in prompts. Require destination-aware confirmation before consequential actions including submission, sending, uploads, purchases and destructive changes. Do not auto-submit real forms in tests.
- Keep credentials out of logs, page DOM, content-script messages and committed files. Do not scrape ChatGPT tokens or assume account memory API access. No unauthenticated bridge or exposed ports.

## Working process
1. Inspect existing repository and instructions before editing. If empty, initialize a minimal WXT project rather than generating an oversized monorepo.
2. Verify current official WXT/browser/provider documentation and dependency compatibility before relying on uncertain APIs. Record evidence, tested versions and limitations in a short architecture/decision log.
3. Implement the smallest end-to-end vertical slice first, using controlled local test fixtures. Prefer incremental changes over speculative abstractions. Keep `PROJECT_BRIEF.md` aligned with approved changes.
4. Run type checking, linting, unit tests and both browser builds; run actual browser tests when available. Use a provider mock for deterministic agent tests. Test permissions, cancellation, worker restart, stale elements, malicious page instructions and approval enforcement.
5. Do not claim a browser feature works merely because TypeScript compiles. Report commands run, results, failures, untested cases and next steps. Never conceal blockers or silently switch architectural direction.

## Initial deliverable
Scaffold WXT, establish typed tool/provider/message interfaces, and implement an injected floating character + a safe local fixture that can be inspected and filled using validated browser tools. Add a minimal background controller and testable task state. Spike model SDK compatibility and document the choice before expanding providers. No real submissions, full memory engine, OAuth or MCP implementation in the first slice.
