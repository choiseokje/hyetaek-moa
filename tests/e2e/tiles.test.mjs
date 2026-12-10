// tiles.test.mjs - nine category tiles with Korea-eligible counts and hash routing (plan Task D3).
//   node --test tests/e2e/tiles.test.mjs
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { openApp, ROOT, skip, startApp, T } from './app.mjs';

const KEYS = ['event', 'contest', 'hackathon', 'scholar', 'edu', 'conf', 'exchange', 'job', 'life'];
const counts = (page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll('#tiles .tile')].map((b) => [b.dataset.t, b.querySelector('.tile-c').textContent])));

describe('category tiles', { skip }, () => {
  let snap, ui, tiles;
  before(async () => {
    [snap, ui, tiles] = await Promise.all([startApp('deals.2026-12-10.js'), startApp('deals.ui.js'), startApp('deals.tiles.js')]);
  });
  after(async () => { await Promise.all([snap?.close(), ui?.close(), tiles?.close()]); });

  test('tile counts match check.py', T, async (t) => {
    const r = spawnSync('python', ['-X', 'utf8', path.join(ROOT, 'tools', 'check.py'), '--file',
      path.join(ROOT, 'tests', 'fixtures', 'deals.2026-12-10.js'), '--today', '2026-12-10'], { encoding: 'utf8', cwd: ROOT });
    const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('KR_TILES '));
    const want = Object.fromEntries(Object.entries(JSON.parse(line.slice(9))).map(([k, v]) => [k, String(v)]));
    const page = await openApp(snap, t);
    const got = await counts(page);
    assert.deepEqual(Object.keys(got), KEYS);
    assert.deepEqual(got, want);
  });

  test('zero tiles look empty but stay, with the season note', T, async (t) => {
    const page = await openApp(tiles, t);
    const r = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#tiles .tile')].map((b) =>
      [b.dataset.t, { zero: b.classList.contains('zero'), note: b.querySelector('.tile-z')?.textContent ?? '' }])));
    for (const k of ['hackathon', 'scholar', 'edu', 'conf']) assert.deepEqual(r[k], { zero: true, note: '곧 채워요' }, k);
    for (const k of ['exchange', 'job']) assert.deepEqual(r[k], { zero: true, note: '1~3월 모집 시기에 채워요' }, k);
    assert.deepEqual(r.life, { zero: false, note: '' });
    await page.click('#tiles .tile[data-t="job"]');
    await page.waitFor('location.hash === "#c-job"');
    assert.match(await page.evaluate(() => document.querySelector('#list').textContent), /1~3월 모집 시기에 채워요/);
  });

  test('loading shows no numbers', T, async (t) => {
    const slow = await startApp('deals.tiles.js', { delayMs: 3000 });
    t.after(() => slow.close());
    // record the tile numbers when the page's own script has run but deals.js (delayed 3 s) has not arrived
    const early = `document.addEventListener('DOMContentLoaded', () => { window.__early =
      [...document.querySelectorAll('#tiles .tile-c')].map((e) => e.textContent); })`;
    const page = await openApp(slow, t, { init: [early] });
    assert.deepEqual(await page.evaluate(() => window.__early), Array(9).fill('–'));
    assert.equal((await counts(page)).life, '4');
  });

  test('tile toggles and back returns', T, async (t) => {
    const page = await openApp(ui, t);
    await page.click('#tiles .tile[data-t="contest"]');
    await page.waitFor('location.hash === "#c-contest"');
    let r = await page.evaluate(() => ({
      pressed: [...document.querySelectorAll('#tiles .tile[aria-pressed="true"]')].map((b) => b.dataset.t),
      head: document.querySelector('#lh').textContent,
      ids: [...new Set([...document.querySelectorAll('#list [data-id]')].map((e) => e.dataset.id))],
    }));
    assert.deepEqual(r, { pressed: ['contest'], head: '공모전', ids: ['k2'] });
    await page.evaluate(() => history.back());
    await page.waitFor('location.hash === "#all" && document.querySelector("#lh").textContent === "마감 임박"');
    r = await page.evaluate(() => document.querySelectorAll('#tiles .tile[aria-pressed="true"]').length);
    assert.equal(r, 0);
    await page.click('#tiles .tile[data-t="contest"]');
    await page.waitFor('location.hash === "#c-contest"');
    await page.click('#tiles .tile[data-t="contest"]');
    await page.waitFor('location.hash === "#all"');
    await page.click('#tiles .tile[data-t="contest"]');
    await page.waitFor('location.hash === "#c-contest"');
    await page.click('#backAll');
    await page.waitFor('location.hash === "#all"');
    assert.deepEqual(page.errors, []);
  });

  test('the back control shows only inside a tile', T, async (t) => {
    const page = await openApp(ui, t);
    const shown = () => page.evaluate(() => getComputedStyle(document.querySelector('#backAll')).display !== 'none');
    assert.equal(await shown(), false);
    await page.click('#tiles .tile[data-t="contest"]');
    await page.waitFor('document.querySelector("#lh").textContent === "공모전"');
    assert.equal(await shown(), true);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#subs')).display), 'none');
  });

  test('a deep link opens the tile, an unknown tile falls back to #all', T, async (t) => {
    const page = await openApp(ui, t, { hash: '#c-scholar' });
    assert.equal(await page.evaluate(() => document.querySelector('#lh').textContent), '장학금·펠로십');
    const bad = await openApp(ui, t, { hash: '#c-__proto__' });
    assert.equal(await bad.evaluate(() => location.hash), '#all');
    assert.deepEqual(bad.errors, []);
  });

  test('life sub-filter', T, async (t) => {
    const page = await openApp(tiles, t);
    await page.click('#tiles .tile[data-t="life"]');
    await page.waitFor('location.hash === "#c-life"');
    const ids = () => page.evaluate(() => [...new Set([...document.querySelectorAll('#list [data-id]')].map((e) => e.dataset.id))].sort());
    assert.deepEqual(await ids(), ['f-1', 'f-2', 'p-1', 'pb-1']);
    assert.equal(await page.evaluate(() => document.querySelector('#subs').hidden), false);
    await page.click('#subs [data-s="point"]');
    await page.waitFor('document.querySelector(\'#subs [data-s="point"]\').getAttribute("aria-pressed") === "true"');
    assert.deepEqual(await ids(), ['p-1']);
  });

  test('US home changes counts', T, async (t) => {
    const kr = await openApp(tiles, t);
    assert.equal((await counts(kr)).event, '1');
    const us = await openApp(tiles, t, { storage: { 'hm.ctry': 'US', 'hm.v': '2' } });
    assert.equal((await counts(us)).event, '2');
  });
});
