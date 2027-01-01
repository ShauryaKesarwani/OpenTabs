// Writes the file Firefox checks for new versions. See https://extensionworkshop.com/documentation/manage/updating-your-extension/
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const [signed, output] = process.argv.slice(2);
if (!signed || !output) throw new Error('Usage: node scripts/update-manifest.mjs <signed.xpi> <updates.json>');
const { version, browser_specific_settings: { gecko } } = JSON.parse(await readFile('.output/firefox-mv3/manifest.json', 'utf8'));
const hash = createHash('sha256').update(await readFile(signed)).digest('hex');
const releases = gecko.update_url.replace(/\/latest\/download\/.*$/, '');
await writeFile(output, `${JSON.stringify({ addons: { [gecko.id]: { updates: [{
  version, update_link: `${releases}/download/v${version}/opentabs-firefox.xpi`, update_hash: `sha256:${hash}`,
}] } } }, null, 2)}\n`);
