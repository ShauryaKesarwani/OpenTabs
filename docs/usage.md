# Using OpenTabs in detail

The [README](../README.md) covers installation and first steps. This page describes each setting and its limits.

## Opening the assistant

- Hold **right Ctrl** for half a second on any site OpenTabs can access. Change this under **Settings → Assistant**: record a combination such as Alt + J, or tap one modifier to use it as a hold key.
- Press **Alt+Shift+O**, or click the toolbar icon and choose **Open assistant**. This works on the current page without cross-site access. In Firefox and Zen, change a conflicting shortcut with **Manage Extension Shortcuts** in the Add-ons Manager.
- After cross-site setup, the toolbar icon opens the assistant directly on supported pages.

**Enter** sends and **Shift+Enter** inserts a line break. Drag the character anywhere or throw it; it stays where it stops. Right-click it for New chat, History, Model, Settings and Hide. **Hide** removes it from the page until you use the shortcut or toolbar again. Hover the working card to read text that was shortened.

**Individual permissions** in the popup provides per-site shortcuts and separate tab controls. Firefox may ask for its own data consent.

## Chat providers

**Settings → Providers** offers OpenAI, OpenCode Console, Groq, Gemini, OpenRouter, FreeInference, Ollama and a custom OpenAI-compatible endpoint. Use a model that supports function calls through Chat Completions.

- **Load models** lists the model IDs the endpoint returns, with Vision, STT and TTS support: ✓ supported, × not supported, ? unknown. If a provider doesn't list models, enter an ID by hand.
- **Check connection** tests `/models` without running the model.
- **Save providers** keeps the settings and the selected model's reported capabilities. Changing the URL clears the key field.
- API keys are stored in this browser profile without additional encryption. See [provider access](provider-access.md).

The chat meter uses the token count of the latest call, including its reply. Estimates are labeled. Remaining tokens appear only when the context window is known; you can enter it by hand.

## Voice

Set a transcription model under **Settings → Voice**. On a secure (https) page, opening the assistant starts a conversation: pause to send, hear the reply, and it listens again. Questions can be answered by voice. Approvals always need a click. **Stop** ends the conversation, **Type** (or just typing) switches to chat, and the microphone icon switches back. Tap the bubble to interrupt a reply.

**Read aloud** offers the voices of this device (free, no key), ElevenLabs, Gemini, Grok, Groq, Mistral, MiniMax, OpenAI and any server with an OpenAI-compatible `/audio/speech`, including local engines. Choose the voice, speed and when replies are spoken, and try it with **Hear it**. Switching to another service requires that service's key.

- OpenAI [retires its current speech models](https://developers.openai.com/api/docs/deprecations) on 6 January 2027.
- [Groq Whisper](https://console.groq.com/docs/speech-to-text) and [Orpheus](https://console.groq.com/docs/text-to-speech) use the Groq endpoint. Orpheus generates WAV and accepts up to 200 characters.
- [Google transcription](https://ai.google.dev/gemini-api/docs/audio) and [speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) use Gemini Interactions with `store: false`.

## Browser tasks

**Page on** is the default. It shares filtered page text, field labels and selected link destinations with your provider. With tab permission, it includes titles and sites of up to nine other recently used, loaded tabs in the current window. Switch to **Page off** before sending to exclude page and tab tools; this choice is remembered.

OpenTabs opens sites, searches, follows links, types, picks options and presses keys, across page loads and new tabs. A pointer marks each target first. It asks before paying, ordering, sending, posting, deleting, accepting terms, submitting other forms, attaching files, or sharing personal details you did not type in the chat. Sign-in, CAPTCHA and payment details stay with you. **Stop** cancels remaining steps and keeps completed edits. A task can take up to 120 steps or ten minutes; send “continue” to go on.

With a supported vision model, the assistant can request a screenshot. Inspect the masked preview, then choose **Share for this task** or **Share once**.

**Settings → Assistant → Page detail** sets how much of the page goes to the model at each step: Light, Balanced or Full. It drops by itself when the context window is small or nearly full.

More: [what runs without asking](agent.md#what-runs-without-asking) · [context size](agent.md#context-size) · [tabs](tabs.md) · [screenshots](screen.md)

## Memories and learning

- Send `/remember I prefer morning flights` or `Remember that I prefer morning flights` to save a note locally without calling a model. Edit, delete, export or share notes under **Settings → Memories**.
- **Learn preferences from chat** is on by default. Every four completed turns, local rules look for preferences such as concise replies, units and travel choices, and save a private note. No extra model call is made, and a note is unused until you turn on **Use in chats** for it. Private tabs and page content are excluded.
- Set a **Reply personality**, change the review frequency, pause learning, limit sites or search your **Local journal** in the same place.
- **Import from ChatGPT** and **Import from Claude** open that site in a new tab and send one visible prompt asking for browser-related preferences. You need to be signed in there. OpenTabs reads only the marked answer, removes contact details and instructions, and shows the list for editing before saving. It waits up to ten minutes and **Cancel** stops it. For any other assistant, choose **Copy prompt**, send it there and paste the answer.
- Right-click the toolbar icon and choose **Learning controls and commands** to change these settings without opening chat. Use `block` for the displayed site or `block example.org` for another one.

[How learning and deletion work](learning.md)

## Documents and résumés

Choose **Add files / Documents** in the assistant or open **Settings → Documents**. Supported formats: PDF, PNG, JPEG, WebP, UTF-8 TXT and Markdown, up to 20 MiB each. Review each file before saving.

- **A copy** keeps the file in this browser profile. Enable text extraction to make a résumé searchable.
- **Extracted text only** saves searchable passages without an attachable original. Extraction supports up to 100 PDF pages and 200,000 characters. Images and scans have no OCR.
- **A reference** stores identifying metadata and a fingerprint. If access expires or the file was dropped, reselect the original. Changed files must be imported again.

**Strict filling from labeled lines.** Tick **This is my resume** when saving, then enable sharing for it. OpenTabs reads labeled lines such as `Employer: …`. Fills use one shared résumé, match exact field labels and ask before each edit. Missing or conflicting values are left for you. A résumé fill works on the page that is already open, so open the form first. [Details](resume-workflow.md) · [Tested forms](form-workflows.md)

**Résumés without labeled lines.** This covers most PDFs. Turn on **Share relevant text** and ask “fill this form from my resume”. OpenTabs sends the whole résumé text (up to 20 passages of about 600 characters) when you mention your résumé, and again on short follow-ups such as “go ahead”. It asks before typing or selecting each value you did not write in the chat, and says when typed text is not in the résumé word for word. Share only one résumé at a time.

**Share relevant text** lets your chat provider receive up to three matching passages with source names per question, or the full text of a résumé when you mention it. Leave it off to keep the document out of chat.

**Attaching.** Ask “Attach my saved résumé”, choose a saved copy, check the site and field, then choose **Attach once**. To choose the field yourself, open **Add files / Documents** from the destination page. The request expires after five minutes. The site can upload a file as soon as it is selected. OpenTabs never submits the form.

[Storage, backup and recovery](documents.md). Documents are unavailable in private tabs.

## Skills and instructions

**Settings → Skills** holds your custom instructions and skills. A skill is a short Markdown file (`SKILL.md`) with a name, a description, matching sites and instructions. It joins a request when you are on its site or ask for what it does. Two examples are included. You can write, import, export, switch off and delete them. Instructions and matching skills go to your chat provider. They cannot approve actions.

## History and reminders

**New chat** and **History** are in both the toolbar and the assistant. The last 12 chats (up to 16 messages each) stay in browser session storage, excluding private tabs. Restarting the browser clears them. Reopening a chat restores messages only; sending another message shares the restored context with that provider. Each chat gets a short title, written by the chat model in one extra request after the first reply.

**Settings → General** contains access controls, a one-time or repeating local reminder and optional unfinished-chat nudges. Reminders show an icon badge and a message in the assistant. They don't run browser tasks.
