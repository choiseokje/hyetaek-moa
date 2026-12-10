// guard.test.mjs - categories the screen does not know never show up, and counts match the list (plan A3, rewritten in D2).
//   node --test tests/e2e/guard.test.mjs
// A3 checked the old screen; from D2 on the same guard lives in the new screen's active() (HM.tileOf(cat) !== "").
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, skip, startApp, T } from './app.mjs';

let ctx;

describe('unknown categories stay hidden', { skip }, () => {
  before(async () => { ctx = await startApp('deals.ui.js'); });
  after(async () => { await ctx?.close(); });

  test('an item with an unknown cat is not listed and the count matches the list', T, async (t) => {
    const page = await openApp(ctx, t, { storage: { 'hm.ctry': 'all', 'hm.v': '2' } });
    const r = await page.evaluate(() => ({
      ids: [...new Set([...document.querySelectorAll('#list [data-id]')].map((e) => e.dataset.id))],
      cnt: document.querySelector('#cnt').textContent,
    }));
    assert.ok(!r.ids.includes('x1'), r.ids.join(','));
    assert.equal(r.cnt, `${r.ids.length}건`);
    assert.deepEqual(page.errors, []);
  });
});
