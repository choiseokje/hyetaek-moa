// guard.test.mjs - the current screen must hide categories it does not know (plan Task A3, spec 8.9).
//   node --test tests/e2e/guard.test.mjs
// Serves the repository root with tests/fixtures/deals.guard.js in place of deals.js:
// 3 old-category items (KR event, KR contest, GL free) and 2 new-category items (GL hackathon, GL scholar).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { findBrowser, freezeDateScript, launch, seedStorageScript } from './cdp.mjs';
import { serve } from './serve.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const NOW = Date.parse('2026-12-10T09:00:00+09:00');
const CDN = ['*://cdn.jsdelivr.net/*', '*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'];
const MOBILE = { width: 390, height: 844, mobile: true };
const T = { timeout: 60000 };
const skip = findBrowser() ? false : 'no Chrome or Edge installed';

let browser, site;

describe('interim guard on the current screen', { skip }, () => {
  before(async () => {
    site = await serve(ROOT, { overrides: { '/deals.js': { file: path.join(ROOT, 'tests', 'fixtures', 'deals.guard.js') } } });
    browser = await launch({ profileRoot: path.join(ROOT, 'tests', 'e2e', '.profiles') });
  });
  after(async () => { await browser?.close(); await site?.close(); });

  test('new categories are hidden on the old screen', T, async (t) => {
    const page = await browser.newPage({ viewport: MOBILE, timezone: 'Asia/Seoul', blockUrls: CDN });
    t.after(() => page.close());
    await page.addInitScript(freezeDateScript(NOW));
    await page.addInitScript(seedStorageScript(site.origin, { 'hm.ctry': 'KR', 'hm.lang': 'ko' }));
    await page.goto(site.url);
    await page.waitFor('document.querySelectorAll("#list article.tk").length > 0');
    const r = await page.evaluate(() => ({
      cards: document.querySelectorAll('#list article.tk').length,
      cats: [...document.querySelectorAll('#list article.tk .cat')].map((e) => e.textContent),
      allChip: document.querySelector('#chips button[data-c="all"] i')?.textContent,
      sAll: document.querySelector('#sAll')?.textContent,
    }));
    assert.equal(r.cards, 3, JSON.stringify(r));
    assert.ok(!r.cats.includes('기타'), JSON.stringify(r.cats));
    assert.equal(r.allChip, '3');
    assert.equal(r.sAll, '3');
    assert.deepEqual(page.errors, []);
  });
});
