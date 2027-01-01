import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const windows = process.platform === 'win32';
const build = (folder, version, name = 'OpenTabs') => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ manifest_version: 3, name, version }));
};

// Everything happens inside one new temporary folder, with downloads from this process.
test('the installer adds, updates and recovers OpenTabs and never touches other files', async t => {
  const root = mkdtempSync(join(tmpdir(), 'opentabs install-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const zips = { '/1.zip': ['0.1.0'], '/2.zip': ['0.2.0'], '/other.zip': ['9.0', 'Other'] };
  for (const [path, [version, name]] of Object.entries(zips)) {
    const folder = join(root, `build-${version}`);
    build(folder, version, name);
    const file = join(root, path.slice(1));
    if (windows) execFileSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', file, '-C', folder, 'manifest.json']);
    else execFileSync('zip', ['-q', file, 'manifest.json'], { cwd: folder });
  }
  const server = createServer((req, res) => zips[req.url] ? res.end(readFileSync(join(root, req.url.slice(1)))) : res.writeHead(404).end());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const install = (folder, zip) => new Promise(resolve => {
    const [command, args] = windows
      ? ['powershell', ['-NoProfile', '-Command', 'Get-Content scripts/install.ps1 -Raw | Invoke-Expression']]
      : ['sh', ['scripts/install.sh']];
    execFile(command, args, { env: { ...process.env, OPENTABS_DIR: folder, OPENTABS_ZIP_URL: `http://127.0.0.1:${server.address().port}${zip}` } },
      (error, stdout, stderr) => resolve({ ok: !error, output: stdout + stderr }));
  });
  const version = folder => JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')).version;
  const clean = folder => assert(!existsSync(`${folder}.new`) && !existsSync(`${folder}.old`), 'No leftovers');

  const folder = join(root, 'extension');
  for (const [zip, expected, message] of [['/1.zip', '0.1.0', /Load unpacked/], ['/1.zip', '0.1.0', /already the latest/], ['/2.zip', '0.2.0', /from 0\.1\.0 to 0\.2\.0/]]) {
    const { ok, output } = await install(folder, zip);
    assert(ok, output);
    assert.match(output, message);
    assert.equal(version(folder), expected);
    clean(folder);
  }
  for (const zip of ['/other.zip', '/missing.zip']) {
    assert.equal((await install(folder, zip)).ok, false);
    assert.equal(version(folder), '0.2.0', 'A bad download changes nothing');
    clean(folder);
  }

  const foreign = join(root, 'foreign');
  mkdirSync(foreign);
  writeFileSync(join(foreign, 'mine.txt'), 'mine');
  const refused = await install(foreign, '/1.zip');
  assert.equal(refused.ok, false);
  assert.equal(readFileSync(join(foreign, 'mine.txt'), 'utf8'), 'mine');
  assert(!existsSync(join(foreign, 'manifest.json')));

  const interrupted = join(root, 'interrupted');
  build(`${interrupted}.old`, '0.1.0');
  const recovered = await install(interrupted, '/2.zip');
  assert(recovered.ok, recovered.output);
  assert.equal(version(interrupted), '0.2.0');
  clean(interrupted);
});
