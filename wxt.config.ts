import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { findFirefoxBinary } from './scripts/firefox-binary';

const firefoxBinary = findFirefoxBinary();
const icons = {
  16: 'icons/blob-16.png',
  32: 'icons/blob-32.png',
  48: 'icons/blob-48.png',
  128: 'icons/blob-128.png',
};

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: ({ browser, command, manifestVersion, mode }) => ({
    plugins: [
      // Tailwind 4.3 reads the old resolved CSS flag even on Vite 8.
      command === 'serve' && {
        name: 'opentabs:tailwind-dev-maps',
        configResolved(config) { config.css.devSourcemap = true; },
      },
      tailwindcss(),
    ],
    dev: { sourcemap: { css: true } },
    // The standalone fixture server uses Vite's default dependency cache.
    ...(command === 'serve' && { cacheDir: `.wxt/vite-cache/${browser}-mv${manifestVersion}/${mode}` }),
  }),
  webExt: { binaries: firefoxBinary ? { firefox: firefoxBinary } : {} },
  manifest: ({ browser }) => ({
    name: 'OpenTabs',
    description: 'A local-first browser assistant.',
    icons,
    action: { default_icon: icons },
    permissions: ['activeTab', 'scripting', 'contextMenus', 'storage', 'alarms'],
    optional_permissions: ['tabs'],
    optional_host_permissions: ['https://*/*', 'http://*/*', '<all_urls>'],
    commands: {
      _execute_action: { suggested_key: { default: 'Alt+Shift+O' } },
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          // Permanent. Firefox ties saved data, signing and updates to this ID.
          id: 'opentabs@shauryakesarwani.github.io',
          update_url: 'https://github.com/ShauryaKesarwani/OpenTabs/releases/latest/download/updates.json',
          data_collection_permissions: {
            required: ['authenticationInfo', 'personalCommunications'],
            optional: ['websiteContent', 'browsingActivity'],
          },
        },
      },
    }),
  }),
});
