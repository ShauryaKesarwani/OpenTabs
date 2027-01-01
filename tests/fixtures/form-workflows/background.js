// Loaded only in a temporary test build. The real document library and agent own storage and actions.
const fixtureBrowser = globalThis.browser ?? chrome;
fixtureBrowser.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.frameId !== 0 || !sender.tab?.id || new URL(sender.url).origin !== formFixture.origin) return;
  if (message?.kind === 'form-fixture-ping') {
    fixtureBrowser.tabs.sendMessage(sender.tab.id, { type: 'agent-ping' }, { frameId: 0 }).then(respond);
    return true;
  }
  if (message?.kind === 'form-fixture-share-archive') {
    (async () => {
      const archive = (await fixtureLibrary.listDocuments()).find(item => item.name === formFixture.archived.name);
      await fixtureLibrary.setDocumentSharing(archive.id, true);
      respond(true);
    })().catch(error => respond({ error: String(error) }));
    return true;
  }
});

(async () => {
  if ((await fixtureBrowser.storage.local.get('formFixtureReady')).formFixtureReady) return;
  const { origin, current, archived } = formFixture;
  await fixtureBrowser.storage.local.set({ openAiCompatibleProvider: {
    baseUrl: origin + '/v1', apiKey: '', model: 'local-fixture',
  } });
  for (const { text, name } of [archived, current]) {
    await fixtureLibrary.saveDocument(new File([text], name, { type: 'text/plain' }), { mode: 'copy', text, resume: true });
  }
  const selected = (await fixtureLibrary.listDocuments()).find(item => item.name === current.name);
  await fixtureLibrary.setDocumentSharing(selected.id, true);
  await fixtureBrowser.storage.local.set({ formFixtureReady: true });
  await fixtureBrowser.tabs.create({ url: origin + '/college' });
})().catch(error => fetch(formFixture.origin + '/report/startup', {
  method: 'POST', body: JSON.stringify({ error: String(error), stack: error.stack }),
}));
