// i18n.test.mjs - six UI languages render without holes; ja/de/zh fall back to English for new strings (plan Task D6).
//   node --test --test-concurrency=1 tests/e2e/i18n.test.mjs
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, skip, startApp, T } from './app.mjs';

const HOLES = /\bundefined\b|\bnull\b|\[object|NaN/;
const setLang = (page, l) => page.evaluate((v) => {
  const s = document.querySelector('#lang'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true }));
}, l);
const go = (page, h) => page.evaluate((v) => { location.hash = v; }, h);
const visibleText = (page) => page.evaluate(() => document.body.innerText);

let ctx;
describe('six languages', { skip }, () => {
  before(async () => { ctx = await startApp('deals.ui.js'); });
  after(async () => { await ctx?.close(); });

  test('six languages have no holes on any view', T, async (t) => {
    const mine = { k1: { saved: true, done: true, at: 2 }, 'gone-x': { saved: true, at: 1 } };
    const page = await openApp(ctx, t, { storage: { 'hm.mine': mine, 'hm.ctry': 'KR', 'hm.v': '2' } });
    const langs = await page.evaluate(() => [...document.querySelectorAll('#lang option')].map((o) => o.value));
    assert.deepEqual([...langs].sort(), ['de', 'en', 'ja', 'ko', 'zh-CN', 'zh-TW']);
    for (const l of langs) {
      await setLang(page, l);
      await page.waitFor(`document.documentElement.lang === ${JSON.stringify(l)}`);
      for (const h of ['#all', '#c-scholar', '#mine']) {
        await go(page, h);
        await page.waitFor(`location.hash === ${JSON.stringify(h)}`);
        await new Promise((r) => setTimeout(r, 80));
        const txt = await visibleText(page);
        assert.ok(!HOLES.test(txt), `${l} ${h}: ${txt.match(HOLES)?.[0]} in …${txt.slice(Math.max(0, txt.search(HOLES) - 60), txt.search(HOLES) + 20)}`);
      }
      await go(page, '#all');
      await page.waitFor('location.hash === "#all"');
      const names = await page.evaluate(() => [...document.querySelectorAll('#tiles .tile-n')].map((e) => e.textContent.trim()));
      assert.equal(names.length, 9, l);
      assert.ok(names.every((n) => n.length > 0), `${l}: empty tile name in ${names}`);
      await page.click('[data-toggle="g1"]');
      await page.waitFor('!document.querySelector(\'article[data-id="g1"] .rw2-body\').hidden');
      const row = await page.evaluate(() => document.querySelector('article[data-id="g1"]').innerText);
      assert.ok(!HOLES.test(row), `${l} expanded row: ${row}`);
      await page.click('[data-toggle="g1"]');
    }
    assert.deepEqual(page.errors, []);
  });

  test('Japanese shows the English headline (no old Japanese headline)', T, async (t) => {
    const page = await openApp(ctx, t, { storage: { 'hm.lang': 'ja', 'hm.ctry': 'KR', 'hm.v': '2' } });
    const r = await page.evaluate(() => ({ h1: document.querySelector('h1').textContent, lead: document.querySelector('.hero p').textContent }));
    assert.equal(r.h1, 'Free opportunities worldwide,\nopen to you in Korea');
    assert.match(r.lead, /^From giveaways and contests/);
  });

  test('home picker names fall back to English where a language has no name', T, async (t) => {
    const page = await openApp(ctx, t, { storage: { 'hm.lang': 'de', 'hm.ctry': 'KR', 'hm.v': '2' } });
    const opts = await page.evaluate(() => [...document.querySelectorAll('#home option')].map((o) => o.textContent));
    assert.equal(opts.length, 9);
    assert.ok(opts.every((x) => x && !HOLES.test(x)), opts.join('|'));
  });
});
