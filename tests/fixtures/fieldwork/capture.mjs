// Serves the fictional Fieldwork fixture on loopback and captures PNG stills.
// Add --gif to also record the interaction and convert it with ffmpeg.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = args[index + 1];
  assert.ok(value && !value.startsWith('--'), `${name} needs a directory`);
  return value;
};
const out = resolve(process.cwd(), option('--out', 'tests/fixtures/fieldwork/captures'));
const gif = args.includes('--gif');
const headed = args.includes('--headed');

if (gif && spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0)
  throw new Error('ffmpeg is required for --gif');

const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const requests = [];
const server = createServer(async (req, res) => {
  requests.push({ method: req.method, url: req.url });
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method Not Allowed');
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const target = pathname === '/' ? join(dir, 'index.html') : resolve(dir, '.' + pathname);
    if (!target.startsWith(dir + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const info = await stat(target);
    if (!info.isFile()) {
      res.writeHead(404).end('Not Found');
      return;
    }
    const body = await readFile(target);
    res.writeHead(200, {
      'Content-Type': types[extname(target)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end('Not Found');
  }
});

await mkdir(out, { recursive: true });
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const origin = `http://127.0.0.1:${server.address().port}`;
const videoDir = gif ? await mkdtemp(join(tmpdir(), 'fieldwork-video-')) : undefined;
const browser = await chromium.launch({ headless: !headed });
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    ...(gif && { recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } } }),
  });
  const page = await context.newPage();
  const shot = async (name) => {
    await page.waitForTimeout(gif ? 450 : 200);
    await page.screenshot({ path: join(out, name) });
    console.log(`Saved ${join(out, name)}`);
  };

  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  assert.equal(await page.title(), 'Product Design Intern · Fieldwork');
  await shot('01-listing.png');

  await page.locator('#open').click();
  await shot('02-application-empty.png');
  await page.getByLabel('University', { exact: true }).fill('Northlake College');
  await page.getByLabel('Major', { exact: true }).fill('Interaction Design');
  await page.getByLabel('Skills', { exact: true }).fill('Figma, prototyping, user research');
  await page.locator('#resume').setInputFiles(join(dir, 'Design-Resume.txt'));
  await shot('03-application-filled.png');

  await page.locator('#review').click();
  await page.locator('#check').waitFor({ state: 'visible' });
  const summary = await page.locator('#check dl').innerText();
  for (const value of ['Northlake College', 'Interaction Design', 'Figma, prototyping, user research', 'Design-Resume.txt'])
    assert.ok(summary.includes(value), `missing draft value: ${value}`);
  assert.ok(await page.getByText('Your application hasn’t been submitted.').isVisible());
  await shot('04-draft-review.png');

  const video = gif ? page.video() : undefined;
  await page.close();
  await context.close();
  if (video) {
    const recording = await video.path();
    const gifPath = join(out, 'fieldwork.gif');
    const converted = spawnSync('ffmpeg', [
      '-loglevel', 'error', '-y', '-i', recording,
      '-vf', 'fps=8,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
      '-loop', '0', gifPath,
    ], { stdio: 'inherit' });
    assert.equal(converted.status, 0, 'ffmpeg could not convert the recording to a GIF');
    console.log(`Saved ${gifPath}`);
  }
  assert.ok(requests.every((request) => ['GET', 'HEAD'].includes(request.method)));
  console.log(`${origin} served ${requests.length} local requests; no form submission was attempted`);
} finally {
  await browser.close();
  server.close();
  if (videoDir) await rm(videoDir, { recursive: true, force: true });
}
