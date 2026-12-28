import { browser } from 'wxt/browser';
import { nextReminder, reminderSettings } from '../settings/reminders';
import { trace } from './diagnostics';

const alarm = 'local-reminder';
const nudge = 'unfinished-chat';

export function installReminders() {
  let queue = Promise.resolve();
  function sync() {
    queue = queue.then(async () => {
      const { reminder, suggestUnfinished } = await browser.storage.local.get(['reminder', 'suggestUnfinished']);
      const timer = reminderSettings.safeParse(reminder).data;
      const now = Date.now();
      if (timer && timer.due <= now) {
        await browser.storage.local.set({ reminderNotice: timer.label, reminder: nextReminder(timer, now) });
        return;
      }
      if (timer) await browser.alarms.create(alarm, { when: timer.due });
      else await browser.alarms.clear(alarm);
      if (suggestUnfinished === true) {
        if (!await browser.alarms.get(nudge)) await browser.alarms.create(nudge, { periodInMinutes: 15 });
      } else {
        await browser.alarms.clear(nudge);
        await browser.storage.session.remove('chatNudge');
      }
      const { reminderNotice } = await browser.storage.local.get('reminderNotice');
      const { chatNudge } = await browser.storage.session.get('chatNudge');
      await browser.action.setBadgeText({ text: reminderNotice ? '1' : chatNudge ? '•' : '' });
    }).catch(() => trace('reminders', { reason: 'schedule-failed' }));
  }
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === alarm) sync();
    if (name === nudge) void suggest().then(sync);
  });
  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || !sender.tab?.id || sender.tab.incognito ||
        sender.frameId !== 0 || !sender.url || !/^https?:\/\//.test(sender.url) ||
        message?.type !== 'reminder-notice' || typeof message.dismiss !== 'boolean') return;
    void (async () => {
      if (message.dismiss) {
        await browser.storage.local.remove('reminderNotice');
        await browser.storage.session.set({ chatNudge: false });
        sync();
        return null;
      }
      const { reminderNotice } = await browser.storage.local.get('reminderNotice');
      if (typeof reminderNotice === 'string') return reminderNotice.slice(0, 120);
      const { chatNudge } = await browser.storage.session.get('chatNudge');
      return chatNudge ? 'Your last request was unfinished. Review it in History.' : null;
    })().then(respond, () => respond(null));
    return true;
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.reminder || changes.suggestUnfinished || changes.reminderNotice)) sync();
    if (area === 'session' && changes.recentChats) void browser.storage.session.remove('chatNudge').then(sync);
  });
  sync();
}

async function suggest() {
  if ((await browser.storage.local.get('suggestUnfinished')).suggestUnfinished !== true) return;
  const { recentChats, chatNudge } = await browser.storage.session.get(['recentChats', 'chatNudge']);
  if (chatNudge === false) return;
  const last = Array.isArray(recentChats) ? recentChats[0] : null;
  if (last?.messages?.at(-1)?.role === 'user' && Date.now() - last.updated >= 900000) {
    await browser.storage.session.set({ chatNudge: true });
  }
}
