import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: ({ browser }) => ({
    name: 'OpenTabs',
    description: 'A local-first browser assistant.',
    permissions: ['contextMenus', 'storage'],
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'opentabs@local.invalid',
          data_collection_permissions: {
            required: ['none'],
          },
        },
      },
    }),
  }),
});
