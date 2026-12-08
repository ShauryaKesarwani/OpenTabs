# Prompt for Codex

You are the engineering agent for a new personal AI browser assistant. Read `PROJECT_BRIEF.md` and `AGENTS.md` in full before writing code. The brief captures the decisions already made with the project owner. Use it as the source of product intent and distinguish confirmed requirements from recommendations and unresolved implementation choices.

Inspect the repository. If it is empty, initialize a minimal WXT + TypeScript project targeting Firefox/Zen and Chromium. Prefer React for the UI unless a concrete compatibility issue justifies another choice. Do not introduce a mandatory backend. Keep the agent loop, model adapters, browser tools, memory and policy modules independent of WXT entrypoints.

First, verify current official documentation for WXT, WebExtensions/MV3 and the Vercel AI SDK. Make a small compatibility spike for messaging, content-script overlay, tab/DOM tools and model calls; compare AI SDK single-step calls with a direct provider adapter. Do not assume ChatGPT subscription authentication or memory sync is available. Document unresolved issues rather than inventing APIs.

Then implement the first vertical slice: a floating transparent assistant character, a small chat/task UI, an independent virtual cursor/highlight, a background task controller, validated tab and DOM tools, and a deterministic local form fixture. Add a bounded agent loop with a mock provider initially, explicit authorization checks and persistent task checkpoints. Demonstrate inspect/fill without submitting. Add BYOK for a real provider only once the basic interfaces and credential handling are sound.

Run typecheck/tests and both browser builds, and actual runtime tests where possible. Report what was implemented, commands and outcomes, security limitations, unresolved decisions and the next smallest milestone. Do not implement every roadmap item at once. If a nonessential decision is missing, choose a simple reversible default and document it; ask only when a material decision cannot safely be made.
