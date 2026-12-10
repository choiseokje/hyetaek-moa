// visual.test.mjs - layout audit at five widths, light and dark (plan Task D7).
//   node --test --test-concurrency=1 tests/e2e/visual.test.mjs
// Set SHOTS=<dir> to also save a PNG of every audited view (screenshots are not kept in the repository).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, skip, startApp, T } from './app.mjs';

const WIDTHS = [320, 360, 390, 768, 1280];
const VIEWS = ['#all', '#c-contest', '#c-life', '#mine'];
const SHOTS = process.env.SHOTS;

// Runs in the page; returns a list of human-readable problems for the current view.
const AUDIT = () => {
  const out = [];
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw) out.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${vw}`);
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')) +
    ' "' + (el.textContent || '').trim().slice(0, 24) + '"';
  for (const el of document.querySelectorAll('button, a[href], select')) {
    if (!visible(el) || el.closest('.foot')) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 40) out.push(`tap target ${Math.round(r.height)}px: ${name(el)}`);
    if (r.right > vw + 1 || r.left < -1) out.push(`outside viewport: ${name(el)}`);
  }
  for (const el of document.querySelectorAll('.tile-n, .tile-z, .tile-c, .rw2-t, .rw2-m, .rw, .okb, .tg2, .ab, .chip, h1, .hero p, .kv span, #lh, .tk h3')) {
    if (!visible(el)) continue;
    if (el.scrollWidth > el.clientWidth + 1) out.push(`text overflows its box: ${name(el)} (${el.scrollWidth} > ${el.clientWidth})`);
    const box = el.closest('.tile, .rw2, .tk, .chip, .ab');
    if (box && box !== el) {
      const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (a.right > b.right + 1 || a.left < b.left - 1) out.push(`text sticks out of its card: ${name(el)}`);
    }
  }
  const nav = document.querySelector('.navl');
  if (nav && getComputedStyle(nav).position === 'fixed') {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const top = nav.getBoundingClientRect().top;
    const foot = document.querySelector('.foot').getBoundingClientRect();
    if (foot.bottom > top + 1) out.push(`bottom nav covers the footer: footer ends ${Math.round(foot.bottom)}, nav starts ${Math.round(top)}`);
    window.scrollTo(0, 0);
  }
  return out;
};

let snap, rows;
describe('layout audit', { skip }, () => {
  before(async () => { [snap, rows] = await Promise.all([startApp('deals.2026-12-10.js'), startApp('deals.rows.js')]); });
  after(async () => { await Promise.all([snap?.close(), rows?.close()]); });

  for (const scheme of ['light', 'dark']) {
    test(`views at five widths, ${scheme}`, { timeout: 180000 }, async (t) => {
      const problems = [];
      for (const w of WIDTHS) {
        const viewport = { width: w, height: w >= 768 ? 900 : 780, mobile: w < 768 };
        const mine = { k079: { saved: true, done: true, at: 2 }, 'gone-x': { saved: true, done: true, at: 1, s: { t: '지워진 혜택의 아주 긴 제목이 여기에 들어가도 줄바꿈이 잘 되는지 확인', o: '주최', u: 'https://example.com', e: '2026-12-01' } } };
        const page = await openApp(snap, t, { viewport, colorScheme: scheme, storage: { 'hm.mine': mine, 'hm.ctry': 'KR', 'hm.v': '2' } });
        for (const h of VIEWS) {
          await page.evaluate((v) => { location.hash = v; }, h);
          await page.waitFor(`location.hash === ${JSON.stringify(h)}`);
          await new Promise((r) => setTimeout(r, 60));
          for (const p of await page.evaluate(AUDIT)) problems.push(`${w}px ${scheme} ${h}: ${p}`);
          if (SHOTS) await page.screenshot(path.join(SHOTS, `${scheme}-${w}-${h.slice(1) || 'all'}.png`), { fullPage: true });
        }
        const rp = await openApp(rows, t, { viewport, colorScheme: scheme, storage: { 'hm.ctry': 'KR', 'hm.v': '2' } });
        await rp.click('[data-toggle="l-glob"]');
        await rp.waitFor('!document.querySelector(\'article[data-id="l-glob"] .rw2-body\').hidden');
        for (const p of await rp.evaluate(AUDIT)) problems.push(`${w}px ${scheme} expanded row: ${p}`);
        if (SHOTS) await rp.screenshot(path.join(SHOTS, `${scheme}-${w}-row-open.png`), { fullPage: true });
        assert.deepEqual(page.errors.concat(rp.errors), []);
      }
      assert.deepEqual(problems, [], problems.join('\n'));
    });
  }
});
