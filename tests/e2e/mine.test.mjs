// mine.test.mjs - 내 응모함 keeps records of removed deals, saves snapshots, merges saves across tabs (plan Task D5).
//   node --test --test-concurrency=1 tests/e2e/mine.test.mjs
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, skip, startApp, T } from './app.mjs';

// deals.ui.js holds k1 (KR event, open to Korea); the other ids are not in it.
const mineOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hm.mine') || '{}'));
const tabCounts = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#mtabs .chip')]
  .map((b) => [b.dataset.m, b.querySelector('i')?.textContent])));
const ids = (page) => page.evaluate(() => [...document.querySelectorAll('#mlist > article')].map((a) => a.dataset.id));
const NOW_ISO = '2026-12-10T09:00:00+09:00';

let ctx;
describe('내 응모함', { skip }, () => {
  before(async () => { ctx = await startApp('deals.ui.js'); });
  after(async () => { await ctx?.close(); });

  test('records of removed deals stay in 응모 완료, and the tab number matches', T, async (t) => {
    const mine = {
      'gone-a': { done: true, at: 1, s: { t: '지워진 경품', o: '옛 주최', u: 'https://example.com/a', e: '2026-12-01' } },
      'gone-b': { done: true, at: 2 },
      k1: { done: true, at: 3 },
    };
    const page = await openApp(ctx, t, { hash: '#mine', storage: { 'hm.mine': mine, 'hm.ctry': 'KR', 'hm.v': '2' } });
    await page.click('#mtabs .chip[data-m="done"]');
    await page.waitFor('document.querySelector(\'#mtabs .chip[data-m="done"]\').getAttribute("aria-pressed") === "true"');
    assert.equal((await tabCounts(page)).done, '3');
    const shown = await ids(page);
    assert.deepEqual([...shown].sort(), ['gone-a', 'gone-b', 'k1']);
    assert.equal(await page.evaluate(() => document.querySelector('#mlist > article[data-id="gone-a"]').textContent.includes('지워진 경품')), true);
    assert.equal(await page.evaluate(() => document.querySelector('#mlist > article[data-id="gone-b"]').textContent.includes('지금은 목록에 없는 혜택')), true);
    assert.deepEqual(page.errors, []);
  });

  test('a snapshot is written on toggle and backfilled on load', T, async (t) => {
    const page = await openApp(ctx, t, { storage: { 'hm.mine': { 'gone-c': { saved: true, at: 1 } }, 'hm.ctry': 'KR', 'hm.v': '2' } });
    assert.equal((await mineOf(page))['gone-c'].s, undefined, 'a removed deal has nothing to backfill from');
    await page.click('button[data-a="saved"][data-id="k1"]');
    await page.waitFor('JSON.parse(localStorage.getItem("hm.mine")).k1 !== undefined');
    const m = await mineOf(page);
    assert.equal(m.k1.s.t, '제목 k1');
    assert.ok(m.k1.s && m.k1.s.t && m.k1.s.u.startsWith('https://'), JSON.stringify(m.k1.s));
    // backfill: a saved k1 record without a snapshot gets one on the next load
    const again = await openApp(ctx, t, { storage: { 'hm.mine': { k1: { saved: true, at: 1 } }, 'hm.ctry': 'KR', 'hm.v': '2' } });
    await again.waitFor('JSON.parse(localStorage.getItem("hm.mine")).k1.s !== undefined');
    assert.ok((await mineOf(again)).k1.s.t);
  });

  test('two tabs keep both: saves from each survive, and a reload shows all four', T, async (t) => {
    const b = await openApp(ctx, t);
    const a = await openApp(ctx, t, { shareWith: b });
    for (const id of ['k1', 'k2', 'k3']) await b.click(`button[data-a="saved"][data-id="${id}"]`);
    await a.click('button[data-a="saved"][data-id="k4"]');
    assert.deepEqual(Object.keys(await mineOf(a)).sort(), ['k1', 'k2', 'k3', 'k4']);
    await b.goto(ctx.site.url + '#all');
    await b.waitFor('document.documentElement.dataset.boot === "done"');
    assert.deepEqual(Object.keys(await mineOf(b)).sort(), ['k1', 'k2', 'k3', 'k4']);
    assert.deepEqual(b.errors, []);
  });

  test('a save in one tab shows up in the other without a reload', T, async (t) => {
    const b = await openApp(ctx, t, { hash: '#mine' });
    const a = await openApp(ctx, t, { shareWith: b });
    await a.click('button[data-a="saved"][data-id="k2"]');
    await b.waitFor('document.querySelector(\'#mtabs .chip[data-m="saved"] i\').textContent === "1"');
    assert.equal((await tabCounts(b)).saved, '1');
  });

  test('storage blocked says so and shows no success message', T, async (t) => {
    const blocked = 'Storage.prototype.setItem=function(){throw new Error("blocked")};';
    const page = await openApp(ctx, t, { init: [blocked] });
    await page.click('button[data-a="saved"][data-id="k1"]');
    await page.waitFor('document.querySelector("#toast").classList.contains("on")');
    const msg = await page.evaluate(() => document.querySelector('#toast').textContent);
    assert.equal(msg, '이 브라우저에서는 저장되지 않아요');
    assert.equal(await page.evaluate(() => document.querySelector('#toast').textContent.includes('저장했어요')), false);
    assert.deepEqual(page.errors, []);
  });

  test('a saved deal that left the list can still be unsaved', T, async (t) => {
    const mine = { 'gone-s': { saved: true, at: 1, s: { t: '지워진 찜', o: '주최', u: 'https://example.com/s', e: '2026-12-01' } } };
    const page = await openApp(ctx, t, { hash: '#mine', storage: { 'hm.mine': mine, 'hm.ctry': 'KR', 'hm.v': '2' } });
    assert.equal((await tabCounts(page)).saved, '1');
    await page.click('#mlist button[data-a="saved"][data-id="gone-s"]');
    await page.waitFor('document.querySelector(\'#mtabs .chip[data-m="saved"] i\').textContent === "0"');
    assert.equal((await mineOf(page))['gone-s'].saved, false);
  });

  test('live saved deals come first, then ended ones, newest end first', T, async (t) => {
    const mine = {
      'gone-old': { saved: true, at: 1, s: { t: '오래전 끝남', e: '2026-11-01' } },
      'gone-new': { saved: true, at: 2, s: { t: '최근 끝남', e: '2026-12-05' } },
      k1: { saved: true, at: 3 },
    };
    const page = await openApp(ctx, t, { hash: '#mine', storage: { 'hm.mine': mine, 'hm.ctry': 'KR', 'hm.v': '2' } });
    assert.deepEqual(await ids(page), ['k1', 'gone-new', 'gone-old']);
  });

  test('a stored value that is not an object is ignored, not fatal', T, async (t) => {
    const page = await openApp(ctx, t, { storage: { 'hm.mine': '5', 'hm.ctry': 'KR', 'hm.v': '2' } });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.boot), 'done');
    assert.deepEqual(await tabCounts(page), { saved: '0', done: '0', won: '0' });
  });
});
