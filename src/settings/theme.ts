import { browser } from 'wxt/browser';

// Colours live in src/ui/theme.css.
export const themes = {
  Dark: { obsidian: 'Obsidian', charcoal: 'Charcoal', gunmetal: 'Gunmetal', jet: 'Jet black' },
  Light: { pearl: 'Pearl', marble: 'Marble', lavender: 'Lavender', parchment: 'Parchment' },
};
const names: string[] = Object.values(themes).flatMap(group => Object.keys(group));

export const defaultTheme = 'obsidian';
const readTheme = (value: unknown) => typeof value === 'string' && names.includes(value) ? value : defaultTheme;

// Follow the saved theme, so open pages change with it. Returns a function that stops.
export function watchTheme(apply: (theme: string) => void) {
  let changed = false;
  const update = (changes: Record<string, { newValue?: unknown }>) => {
    if (!changes.theme) return;
    changed = true;
    apply(readTheme(changes.theme.newValue));
  };
  browser.storage.local.onChanged.addListener(update);
  void browser.storage.local.get('theme').then(({ theme }) => { if (!changed) apply(readTheme(theme)); }).catch(() => {});
  return () => browser.storage.local.onChanged.removeListener(update);
}

// Settings and popup. The local copy avoids a flash of the default colours while storage loads.
export function themePage() {
  const { dataset } = document.documentElement;
  dataset.theme = readTheme(localStorage.getItem('theme'));
  watchTheme(theme => {
    dataset.theme = theme;
    localStorage.setItem('theme', theme);
  });
}
