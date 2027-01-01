<div align="center">

<img src="assets/blob-icon.svg" width="96" alt="">

# OpenTabs

**An assistant that lives in your browser and does things on the page for you.**

Ask by typing or talking. It opens sites, searches, clicks and fills in forms, and asks before anything important.

[Install](#install) · [Set up](#set-up) · [Things to try](#things-to-try) · [Privacy](#privacy-and-control) · [More help](#more-help)

</div>

## See it work

### Fill an application and attach your résumé

> Open the Fieldwork internship page in a new tab and apply using the education and technical skills in my resume. Attach it too.

![OpenTabs opens an internship page in a new tab, fills in university, major and skills from a PDF résumé, attaches the file and stops at the draft](docs/media/fill-form.gif)

### Find a song on YouTube

> Open YouTube in a new tab and play the Hikaru Nara MV from Your Lie in April

![OpenTabs opens YouTube in a new tab, searches for Hikaru Nara and picks the video](docs/media/youtube-song.gif)

### Talk or type on any page

| It listens | It answers |
|---|---|
| ![The assistant listening in the corner of a Wikipedia page](docs/media/voice-listening.png) | ![The assistant speaking its answer on a Wikipedia page](docs/media/voice-reply.png) |

Prefer typing? Choose **Type** and carry on in the chat.

![Typing a follow-up question in the chat panel](docs/media/typing.png)

<sub>Recorded in Chromium with the real extension. The model and speech replies are scripted, and the internship page is a [local sample](tests/fixtures/fieldwork/README.md). The YouTube clip ends as the video is opened.</sub>

## Install

### Firefox or Zen

[Install the latest version](https://github.com/ShauryaKesarwani/OpenTabs/releases/latest/download/opentabs-firefox.xpi) and confirm when the browser asks. Updates arrive on their own.

### Chrome, Edge, Brave or Chromium

OpenTabs isn't in the Chrome Web Store yet, so a short command downloads it and you add the folder once.

**Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/ShauryaKesarwani/OpenTabs/main/scripts/install.ps1 | iex
```

**macOS or Linux**, in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/ShauryaKesarwani/OpenTabs/main/scripts/install.sh | sh
```

Then add it to your browser:

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `OpenTabs-extension` folder in your home folder. Keep it there.

**To update,** run the same command again, then click the reload arrow on OpenTabs in `chrome://extensions`. Your settings stay.

<details>
<summary>Build it from source instead</summary>

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.13 or later.

```sh
git clone https://github.com/ShauryaKesarwani/OpenTabs.git
cd OpenTabs
npm ci
```

| Your browser | Run |
|---|---|
| Chrome, Edge or Chromium | `npm run build` |
| Firefox or Zen | `npm run build:firefox` |


**Chrome, Edge or Chromium**

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `.output/chrome-mv3` folder.

**Firefox or Zen**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on**.
3. Choose `.output/firefox-mv3/manifest.json`.

Firefox and Zen remove temporary add-ons when they close, so load it again after a restart.

> **Can't see `.output`?** Folders starting with a dot are hidden. Press `Ctrl+H` on Linux or `Cmd+Shift+.` on a Mac in the file window.

</details>

## Set up

Click the OpenTabs toolbar icon and open the **Setup guide**. You can skip any step and come back later.

1. **Connect an AI model.** Under **Settings → Providers**, pick a service such as OpenAI, Gemini, Groq, OpenRouter or Ollama. Paste your API key if it needs one, click **Load models**, choose a model and click **Save providers**. Your provider may charge for use.
2. **Allow site access.** Choose **Enable across sites & open** in the toolbar popup, or allow sites one at a time.
3. **Open the assistant.** Hold **right Ctrl** for half a second on any normal web page, or press **Alt+Shift+O**.
4. **Add your voice (optional).** Choose a speech-to-text model under **Settings → Voice**.

## Things to try

| Say or type | What happens |
|---|---|
| “Summarize this page” | Reads the open page and answers |
| “Find flights from Mumbai to Kolkata on 1 January” | Searches and works through the results |
| “Fill this form from my resume” | Fills in what it finds and asks before sharing your details |
| “Attach my saved resume” | Lets you pick the file and confirm the site |
| “Remember that I prefer morning flights” | Saves a note on your device |

### Talk to it

Pause to send, listen to the reply, then keep talking. Choose **Type** to switch to chat.

### Teach it about you

- **Résumé:** open **Settings → Documents** and add your file. Choose **A copy in this browser**, tick **Extract and keep text for search**, save it, then turn on sharing. When you mention your résumé, your AI provider receives all of its text, including contact details. Then ask “fill this form from my resume”.
- **Stricter résumé filling:** if your résumé has labeled lines such as `Employer: Sample Lab`, you can also tick **This is my resume**. Form filling then uses only those exact details.
- **Preferences:** OpenTabs notices simple preferences as you chat. Review them under **Settings → Memories** and turn on **Use in chats** for the ones you want.
- **Other assistants:** bring your preferences over from ChatGPT or Claude in the same place.

### Make it yours

Choose from eight themes, change the shortcut, or add skills for the sites you use often.

## Privacy and control

- **You approve what matters.** OpenTabs asks before it pays, sends, posts, deletes, submits a form, attaches a file or shares personal details.
- **You can stop any time.** Press **Stop** to cancel the remaining steps. Finished edits stay.
- **Sign-ins stay with you.** You handle passwords, CAPTCHAs and payment details.
- **Your files and memories stay in your browser.** They reach your AI provider only when you turn on sharing.
- **Your provider sees what you ask.** With **Page on**, it also gets text from the current page and, if you allowed tab access, the titles and sites of some open tabs. Switch to **Page off** to send only the chat.
- **API keys are saved in your browser profile** without extra encryption. Avoid using OpenTabs on a shared computer.

## If something isn't working

| Problem | Try this |
|---|---|
| The assistant doesn't open | Use a normal website. Browser pages such as settings and new tabs are off limits. |
| Nothing happens after updating | Reload the extension, then refresh the page. |
| The model won't use the page | Check that **Page on** is selected and the model supports function calls. |
| The microphone doesn't start | Use an `https` page and set a speech-to-text model. |
| “Fill from my resume” finds nothing | Check that the résumé was saved with its text and that sharing is on in **Settings → Documents**. Share only one résumé. |
| A site asks if you're human | Complete the check yourself. OpenTabs waits for you. |

OpenTabs is an early version. Check its work before you rely on it.

## More help

| Guide | Read it for |
|---|---|
| [Using OpenTabs in detail](docs/usage.md) | Every setting, voice services, history and limits |
| [First-run setup](docs/onboarding.md) | The setup guide step by step |
| [Documents](docs/documents.md) | Storage, backup and recovery |
| [Learning](docs/learning.md) | What it learns and how to delete it |
| [Browser tasks](docs/agent.md) | What runs without asking and what is sent |
| [Tabs](docs/tabs.md) and [screenshots](docs/screen.md) | How each is shared and protected |

**For developers:** [build and test](docs/setup.md) · [development guidelines](docs/development.md) · [project brief](PROJECT_BRIEF.md) · [roadmap](TODO.md) · [test results](docs/workflow-review.md)
