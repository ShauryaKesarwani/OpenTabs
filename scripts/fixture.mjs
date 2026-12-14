import { createServer } from 'vite';

const server = await createServer({
  root: 'tests/fixtures',
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
});
await server.listen();
const url = new URL('/opentabs-fixture.html', server.resolvedUrls.local[0]);
console.log(`OpenTabs fixture: ${url.href}`);
