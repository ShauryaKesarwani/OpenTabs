import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { capturedAnswer } from '../src/memory/import-prompt';
import { clickElement, enterText, focusOn, pressKey, valueOf } from '../src/browser/input';
import { watchTheme } from '../src/settings/theme';
import themeStyles from '../src/ui/theme.css?inline';

declare global { var openTabsCapture: boolean | undefined; }

const words = (text: string) => text.replace(/\s+/g, ' ').trim();
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function composer() {
  return [...document.querySelectorAll<HTMLElement>('#prompt-textarea,[contenteditable="true"][role=textbox],div.ProseMirror[contenteditable="true"],form textarea,main textarea')]
    .find(e => e.getClientRects().length && e.checkVisibility());
}

// Runs only in the tab opened by the import button: ask once, wait for the marked answer, hand it over.
export default defineContentScript({
  registration: 'runtime',
  async main(ctx) {
    if (globalThis.openTabsCapture) return;
    globalThis.openTabsCapture = true;
    const task = await browser.runtime.sendMessage({ type: 'import-task' }).catch(() => null);
    if (!task || typeof task.prompt !== 'string' || typeof task.code !== 'string') { globalThis.openTabsCapture = false; return; }

    const host = document.createElement('opentabs-capture');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `${themeStyles.replaceAll(':root', ':host')}:host{all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;font:14px/1.45 system-ui,sans-serif}
      div{display:flex;gap:14px;align-items:center;max-width:340px;padding:12px 12px 12px 18px;border-radius:22px;background:var(--bg);color:var(--ink);box-shadow:0 12px 40px #0007}
      button{flex:none;font:inherit;font-weight:600;color:var(--ink);background:var(--hover);border:0;border-radius:14px;padding:7px 13px;cursor:pointer}`;
    const card = document.createElement('div');
    ctx.onInvalidated(watchTheme(theme => { card.dataset.theme = theme; }));
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    card.append(status, cancel);
    root.append(style, card);
    document.documentElement.append(host);
    let live = true;
    const stop = () => { live = false; host.remove(); globalThis.openTabsCapture = false; };
    cancel.addEventListener('click', () => {
      void browser.runtime.sendMessage({ type: 'import-cancel' }).catch(() => {});
      stop();
    });
    ctx.onInvalidated(stop);

    let sent = document.body.innerText.includes(task.code);
    for (const end = Date.now() + 600_000; live && Date.now() < end; await sleep(700)) {
      const answer = capturedAnswer(document.body.innerText, task.code);
      if (answer !== undefined) {
        status.textContent = 'Got it. Opening your review…';
        await browser.runtime.sendMessage({ type: 'import-captured', text: answer }).catch(() => {});
        await sleep(1200);
        return stop();
      }
      if (sent) { status.textContent = 'Waiting for the answer. You review it before anything is saved.'; continue; }
      const field = composer();
      if (!field) { status.textContent = 'Sign in or open a new chat. OpenTabs continues from there.'; continue; }
      // Never touch a draft the user is writing.
      if (valueOf(field).trim() && words(valueOf(field)) !== words(task.prompt)) { status.textContent = 'Clear the message box to continue.'; continue; }
      status.textContent = 'Asking about your preferences…';
      if (!valueOf(field).trim()) { focusOn(field); enterText(field, task.prompt); }
      await sleep(900);
      const current = composer();
      if (!live || !current || words(valueOf(current)) !== words(task.prompt)) continue;
      sent = true;
      const send = [...document.querySelectorAll<HTMLButtonElement>('button')].find(b => !b.disabled && b.getClientRects().length &&
        /^send\b/i.test(b.ariaLabel ?? b.innerText.trim()));
      if (send) clickElement(send);
      else pressKey(current, 'Enter');
    }
    stop();
  },
});
