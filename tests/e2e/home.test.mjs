// home.test.mjs - header, home-country picker with one-time reset, two tabs, no sources tab (plan Task D2).
//   node --test tests/e2e/home.test.mjs
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, skip, startApp, T } from './app.mjs';

let ctx;
const storageOf = (page) => page.evaluate(() => ({ ctry: localStorage.getItem('hm.ctry'), v: localStorage.getItem('hm.v') }));

describe('new header and home country', { skip }, () => {
  before(async () => { ctx = await startApp('deals.ui.js'); });
  after(async () => { await ctx?.close(); });

  test('first visit in Seoul gets 한국', T, async (t) => {
    const page = await openApp(ctx, t);
    assert.equal(await page.evaluate(() => document.querySelector('#home').value), 'KR');
    assert.deepEqual(await storageOf(page), { ctry: 'KR', v: '2' });
    assert.deepEqual(page.errors, []);
  });

  for (const old of ['all', 'GL', 'US', 'constructor']) {
    test(`old hm.ctry=${old} resets once to 한국`, T, async (t) => {
      const page = await openApp(ctx, t, { storage: { 'hm.ctry': old } });
      assert.equal(await page.evaluate(() => document.querySelector('#home').value), 'KR');
      assert.deepEqual(await storageOf(page), { ctry: 'KR', v: '2' });
      assert.deepEqual(page.errors, []);
    });
  }

  test('a choice made in the new screen survives a reload', T, async (t) => {
    const page = await openApp(ctx, t);
    await page.evaluate(() => { const s = document.querySelector('#home'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.deepEqual(await storageOf(page), { ctry: 'all', v: '2' });
    await page.goto(ctx.site.url + '#all');
    await page.waitFor('document.documentElement.dataset.boot === "done"');
    assert.equal(await page.evaluate(() => document.querySelector('#home').value), 'all');
  });

  test('picker lists 8 countries then 거르지 않고 모두 보기, and no GL', T, async (t) => {
    const page = await openApp(ctx, t);
    const opts = await page.evaluate(() => [...document.querySelectorAll('#home option')].map((o) => [o.value, o.textContent]));
    assert.deepEqual(opts.map((o) => o[0]), ['KR', 'US', 'JP', 'CN', 'TW', 'GB', 'DE', 'AU', 'all']);
    assert.equal(opts.at(-1)[1], '거르지 않고 모두 보기');
  });

  test('#sources lands on #all without a new history entry', T, async (t) => {
    // history.length when the document starts, before any page script (a fresh tab already holds about:blank)
    const page = await openApp(ctx, t, { hash: '#sources', init: ['window.__h0 = history.length'] });
    const r = await page.evaluate(() => ({ hash: location.hash, grew: history.length - window.__h0, srcs: !!document.querySelector('#v-sources, #srcs') }));
    assert.deepEqual(r, { hash: '#all', grew: 0, srcs: false });
    assert.deepEqual(page.errors, []);
  });

  for (const hash of ['#constructor', '#__proto__', '#mine/', '#foo']) {
    test(`odd hash ${hash} shows the main view without errors`, T, async (t) => {
      const page = await openApp(ctx, t, { hash });
      assert.equal(await page.evaluate(() => document.querySelector('#v-all').classList.contains('on')), true);
      assert.deepEqual(page.errors, []);
    });
  }

  test('two tabs only, two columns on mobile', T, async (t) => {
    const page = await openApp(ctx, t);
    const r = await page.evaluate(() => ({
      hrefs: [...document.querySelectorAll('.navl a.t')].map((a) => a.getAttribute('href')),
      cols: getComputedStyle(document.querySelector('.navl')).gridTemplateColumns.split(' ').length,
    }));
    assert.deepEqual(r, { hrefs: ['#all', '#mine'], cols: 2 });
  });

  test('hero copy is the approved headline and intro', T, async (t) => {
    const page = await openApp(ctx, t);
    const r = await page.evaluate(() => ({ h1: document.querySelector('h1').textContent, lead: document.querySelector('.hero p').textContent }));
    // nbsp keeps "참여할 수 있는", "전 세계" and "한 곳에" together, so narrow phones break only after "한국에서"
    assert.equal(r.h1, '한국에서 참여할\u00a0수\u00a0있는\n전\u00a0세계 기회, 한\u00a0곳에');
    assert.equal(r.lead, '경품·공모전부터 장학금·교육·해외 인턴까지, 무료로 도전할 수 있는 것만 모았어요.');
  });

  test('the list shows only what the home country can join', T, async (t) => {
    const page = await openApp(ctx, t);
    const ids = await page.evaluate(() => [...document.querySelectorAll('#list [data-id]')].map((e) => e.dataset.id));
    const shown = new Set(ids);
    for (const id of ['k1', 'g1', 'f1', 'd1']) assert.ok(shown.has(id), `${id} missing: ${ids}`);
    for (const id of ['u1', 'j1', 'x1', 'e1']) assert.ok(!shown.has(id), `${id} should be hidden`);
  });
});
