import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { findFirefoxBinary } from './scripts/firefox-binary';

const firefoxBinary = findFirefoxBinary();

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: ({ browser, command, manifestVersion, mode }) => ({
    plugins: [tailwindcss()],
    // The standalone fixture server uses Vite's default dependency cache.
    ...(command === 'serve' && { cacheDir: `.wxt/vite-cache/${browser}-mv${manifestVersion}/${mode}` }),
  }),
  webExt: { binaries: firefoxBinary ? { firefox: firefoxBinary } : {} },
  manifest: ({ browser }) => ({
    name: 'OpenTabs',
    description: 'A local-first browser assistant.',
    permissions: ['activeTab', 'scripting', 'contextMenus', 'storage'],
    optional_host_permissions: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
    commands: {
      _execute_action: { suggested_key: { default: 'Alt+Shift+O' } },
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'opentabs@local.invalid',
          data_collection_permissions: {
            required: ['authenticationInfo', 'personalCommunications'],
          },
        },
      },
    }),
  }),
});
