# How OpenTabs learns

## Controls

Open **Settings → Memories** for personality, learning, site rules, the journal and saved notes. For the same controls without opening chat or the full Settings page, right-click the OpenTabs toolbar icon and choose **Learning controls and commands**. The browser opens an extension page. Enter a command and press **Run command**.

| Command | Effect |
| --- | --- |
| `block` | Add the hostname shown beside the command to the blocklist. If it is unavailable, specify a hostname. |
| `block example.org` | Block this hostname and its subdomains. |
| `pause` or `resume` | Suspend all new learning or restore the individual switches. |
| `cadence 6` | Review preference signals every 6 completed turns in one conversation. Supported intervals are 2, 4, 6, 8 and 10. |

The browser's [toolbar menu event](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/menus/onClicked) supplies a tab ID. The page looks up its hostname once with existing access, including [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab). It cannot grant site access. Commands run only on explicit submission inside the extension. There is no web message, URL command, chat tool or native server. Removing an exclusion requires editing and saving the lists. Hostnames omit ports, paths and wildcards.

Private, unknown and non-web sources are excluded. Pause overrides all learning options. Blocks take priority over allows, including more specific allows. An empty allow list leaves all otherwise eligible sites available. Adding a site never enables an opt-in. These are **learning** controls. Page sharing, site access, document imports, explicitly shared context and session History have separate controls. A blocked site can still participate in chat. Disable page sharing or revoke access separately if needed.

## What runs

| Source | Loading and use |
| --- | --- |
| Repository `AGENTS.md` and `docs/development.md` | Development instructions for contributors. The extension never loads them. |
| `src/agent/loop.ts` | Builds the default identity, browser guidance or chat-only guidance, and date for each provider decision. Tools and approvals remain enforced separately in code. |
| Reply personality | Up to 600 characters in local extension storage under `personality`. The default leads with a short spoken answer. Save a different style or clear it. The agent sends it as settings guidance, including in private requests. |
| Settings → Skills | `src/skills/index.ts` reads local `customInstructions` and `skills`. The starter skills in `format.ts` apply until a list is saved. Only matching enabled skills join the instructions. |
| USERINFO | Explicit /remember notes, opt-in suggestions from narrow first-person chat statements, and separately reviewed fields kept with their source document. A learned fact alone cannot authorize a resume edit. |
| PREFERENCES | Local rules recognize a small fixed set of chat preferences. Learning is on by default every four completed turns. A repeated signal or explicit preference can produce a suggestion. Requested new-tab suggestions and profile statements are separately opt-in and do not wait for that review. |
| Local journal | Dated work notes and optional coarse activity recorded on completed turns. Search in Memories by date or literal text, five results per page. Up to 100 notes of 500 characters each. Recording stops at capacity. Delete entries to free space. No model recall or conversion to facts or instructions. |

The worker in `src/agent/controller.ts` refreshes relevant evidence for model decisions. `src/providers/agent.ts` separates settings guidance from untrusted pages, facts and preferences. Reviewed preferences can accompany every agent request. Keyword recall selects up to three shared notes. [Resume recall](resume-workflow.md) and document excerpts are separately bounded. Learning never mines web text, provider answers, old chats, form values or journal prose. Review personal data before sharing with a configured provider.

## Persistence and deletion

- Existing `learningEpoch: null` stays disabled. A missing preference setting uses the default. Existing profile and navigation consent remains independent. Journal activity starts off. Settings changes restart the review window. Session cues use fixed signal names and an epoch, and expire with History. Paused, excluded, reconnected or resumed turns do not supply new evidence. The source and destination are checked again before storage. Settings and learning writes share an extension-origin [Web Lock](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API).
- The extension upgrades IndexedDB `opentabs-memory` in place. `memories` stores notes and revision numbers. `journal` holds local notes with dates. `muted` keeps only fixed rule or field identifiers when a suggestion is corrected or deleted, so later signals cannot restore it. Use /remember for a new explicit note. Editing disables sharing. Deletion removes the record. No secondary journal search index survives deletion.
- Manual entry from Settings has no website source. Pause also blocks new journal notes, /remember and preference imports. Importing an answer directly from ChatGPT or Claude requires an eligible source site, a user action and review. Imported text is data.
- Already delivered requests, downloaded backups, previously typed page values and existing conversation messages have their own lifetimes. Deleting a memory does not retract those copies. Start a new chat and delete old History entries to avoid quoting an earlier answer.

See the [Hermes Agent source review](hermes-reference.md) for why review is turn-based and history is separate. Run `node tests/learning.chromium.mjs` after building with Playwright on NODE_PATH. The test uses only loopback, synthetic data and a disposable persistent profile.
