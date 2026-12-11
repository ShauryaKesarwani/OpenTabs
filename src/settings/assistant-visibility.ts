import { browser } from 'wxt/browser';

const settingKey = 'showFixtureAssistant';

export async function getAssistantVisibility(): Promise<boolean> {
  const settings = await browser.storage.local.get(settingKey);
  return settings[settingKey] !== false;
}

export function setAssistantVisibility(visible: boolean): Promise<void> {
  return browser.storage.local.set({ [settingKey]: visible });
}
