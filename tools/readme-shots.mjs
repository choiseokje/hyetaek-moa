// README screenshots of the site with the current deals.js (home desktop, home mobile, one opened row).
// Usage: node tools/readme-shots.mjs   -> docs/readme/*.png   (needs Chrome or Edge; loads web fonts from the CDN)
import path from 'node:path';
import { serve } from '../tests/e2e/serve.mjs';
import { launch, seedStorageScript } from '../tests/e2e/cdp.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'docs', 'readme');

const site = await serve(root);
const browser = await launch({ profileRoot: path.join(root, 'tests', 'e2e', '.profiles') });
const storage = { 'hm.ctry': 'KR', 'hm.v': '2', 'hm.lang': 'ko' };

async function shot(name, viewport, hash, after) {
  const page = await browser.newPage({ viewport, timezone: 'Asia/Seoul', colorScheme: 'light' });
  await page.addInitScript(seedStorageScript(site.origin, storage));
  await page.goto(site.url + hash);
  await page.waitFor('document.documentElement.dataset.boot === "done"', 15000);
  await page.evaluate('document.fonts.ready.then(() => true)');
  if (after) await after(page);
  await new Promise((r) => setTimeout(r, 400));
  const r = await page.screenshot(path.join(out, name));
  console.log(name, r.width, r.height, page.errors);
  await page.close();
}

try {
  await shot('home-desktop.png', { width: 1280, height: 860, deviceScaleFactor: 1 }, '#all');
  await shot('home-mobile.png', { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 }, '#all');
  await shot("detail-mobile.png", { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 }, "#c-job", async (page) => {
    await page.click('#list .rw2-tgl[data-toggle="w20261210-19"]');
    await page.waitFor('document.querySelector("#list .rw2-tgl[aria-expanded=true]")');
    await page.evaluate('document.querySelector("#list [data-id=\\"w20261210-19\\"]").scrollIntoView({block:"start"}); window.scrollBy(0,-12)');
  });
} finally {
  await browser.close();
  await site.close();
}
