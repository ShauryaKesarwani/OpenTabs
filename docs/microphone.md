# Experiment: ask for the microphone once

Status: not built. `src/ui/useRecorder.ts` opens the microphone inside the web page, so the browser asks again on every new site. Recording under the extension's own origin could reduce this to one request.

## Findings

Tested in January 2027 with a small separate extension in headless Firefox 162.0.2 on Linux, a fake microphone and a microphone permission saved for the extension.

| Where it records | Result |
|---|---|
| Content script in the page (current) | Asks on each site |
| Extension frame in the page with `allow="microphone"` | Still asks |
| Background script | Blocked with `NotAllowedError` |
| Extension tab in the background | Did not record |
| Extension tab or window in front | Records without asking |
| Toolbar popup opened with `action.openPopup()` | Records without asking, on two pages |

Without a saved permission the popup fails with `NotAllowedError` and shows no prompt. The permission has to be granted first in an extension tab such as Settings.

## To try

1. Add a one-time **Allow microphone** step to Settings.
2. Open a small listening popup from the shortcut, record there and send the result to the assistant on the page.
3. Fall back to the current in-page recording when the permission is missing or the popup cannot open.

## Check before shipping

- Zen with a physical microphone, and the real permission prompt with **Remember this decision**.
- End-of-speech detection. `AudioContext` stayed `suspended` in the test, and the pause detection depends on it.
- The popup closing when the user clicks elsewhere, and reopening on each turn of a voice conversation.
- Private windows, and the shortcut on pages OpenTabs cannot access.
- Chromium separately. [Developers report](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/V09VMCLzvWM) that an [offscreen document](https://developer.chrome.com/docs/extensions/reference/api/offscreen) can record after the permission is granted in an extension page. This is untested here.

Background: [bug 1408033](https://bugzilla.mozilla.org/show_bug.cgi?id=1408033), [bug 1402295](https://bugzilla.mozilla.org/show_bug.cgi?id=1402295).
