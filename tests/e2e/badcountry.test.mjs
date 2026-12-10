// badcountry.test.mjs - one item with an invalid country code must not blank 내 응모함 or the list (final review fix).
//   node --test --test-concurrency=1 tests/e2e/badcountry.test.mjs
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, skip, startApp, T } from './app.mjs';

let ctx;
describe('an invalid country code', { skip }, () => {
  before(async () => { ctx = await startApp('deals.badcountry.js'); });
  after(async () => { await ctx?.close(); });

  test('내 응모함 still renders every record', T, async (t) => {
    const mine = { bad1: { saved: true, at: 2 }, good1: { saved: true, at: 1 } };
    const page = await openApp(ctx, t, { hash: '#mine', storage: { 'hm.mine': mine, 'hm.ctry': 'all', 'hm.v': '2' } });
    const shown = await page.evaluate(() => [...document.querySelectorAll('#mlist > article')].map((a) => a.dataset.id));
    assert.ok(shown.includes('good1'), shown.join(','));
    assert.deepEqual(page.errors, []);
  });

  test('the main list shows both rows and can expand the bad one', T, async (t) => {
    const page = await openApp(ctx, t, { storage: { 'hm.ctry': 'all', 'hm.v': '2' } });
    await page.click('[data-toggle="bad1"]');
    await page.waitFor('!document.querySelector(\'article[data-id="bad1"] .rw2-body\').hidden');
    const ids = await page.evaluate(() => [...document.querySelectorAll('#list article.rw2')].map((a) => a.dataset.id));
    assert.deepEqual(ids.sort(), ['bad1', 'good1']);
    assert.deepEqual(page.errors, []);
  });
});
