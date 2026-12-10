// list.test.mjs - row list with expandable details, eligibility badge, tags, paging and search (plan Task D4).
//   node --test tests/e2e/list.test.mjs
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MOBILE, openApp, skip, startApp, T } from './app.mjs';

const ERR_HOOK = "window.__errs=[];window.addEventListener('error',e=>window.__errs.push(String(e.message)))";
const ids = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('#list article.rw2')].map((a) => a.dataset.id))]);
const rowOf = (page, id) => page.evaluate((i) => document.querySelector(`#list article.rw2[data-id="${i}"]`)?.textContent ?? null, id);
const setSearch = (page, q) => page.evaluate((v) => {
  const el = document.querySelector('#q'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
}, q);

let rows, lst;

describe('row list', { skip }, () => {
  before(async () => { [rows, lst] = await Promise.all([startApp('deals.rows.js'), startApp('deals.list.js')]); });
  after(async () => { await Promise.all([rows?.close(), lst?.close()]); });

  test('row shows the essentials', T, async (t) => {
    const page = await openApp(rows, t);
    const r = await page.evaluate(() => {
      const a = document.querySelector('article.rw2[data-id="l-glob"]');
      return {
        stamp: a.querySelector('.dd')?.textContent, title: a.querySelector('.rw2-t')?.textContent,
        org: a.querySelector('.rw2-m')?.textContent, prize: a.querySelector('.rw')?.textContent,
        heart: !!a.querySelector('button[data-a="saved"][data-id="l-glob"]'),
      };
    });
    assert.deepEqual(r, { stamp: 'D-24', title: '글로벌 해커톤', org: '기관 A', prize: '$5,000 (약 700만 원)', heart: true });
  });

  test('expanded row shows labeled fields; opening another row closes the first', T, async (t) => {
    const page = await openApp(rows, t);
    await page.click('[data-toggle="l-glob"]');
    await page.waitFor('!document.querySelector(\'article[data-id="l-glob"] .rw2-body\').hidden');
    const kv = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('article[data-id="l-glob"] .kv b')]
      .map((b) => [b.textContent, b.nextElementSibling.textContent])));
    for (const k of ['주최', '상금·혜택', '참여 나라', '제출물', '신청 언어', '대상', '참여 방식', '마감']) {
      assert.ok(k in kv, `${k} missing in ${Object.keys(kv)}`);
    }
    assert.equal(kv['참여 나라'], '전 세계 (제외: 북한, 이란)');
    assert.equal(kv['참여 방식'], '현지 참석');
    assert.match(kv['주최'], /^국제 /, 'a GL host is shown as 국제, not the code');
    const acts = await page.evaluate(() => [...document.querySelectorAll('article[data-id="l-glob"] .acts > *')]
      .filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()));
    for (const b of ['응모 완료', '당첨', '바로가기']) assert.ok(acts.some((x) => x.includes(b)), `${b} in ${acts}`);
    await page.click('[data-toggle="l-kr"]');
    await page.waitFor('!document.querySelector(\'article[data-id="l-kr"] .rw2-body\').hidden');
    assert.equal(await page.evaluate(() => document.querySelector('article[data-id="l-glob"] .rw2-body').hidden), true);
    assert.deepEqual(page.errors, []);
  });

  test('badge rule: names the home country, none for all', T, async (t) => {
    const badges = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list article.rw2')]
      .map((a) => [a.dataset.id, [...a.querySelectorAll('.okb')].map((b) => b.textContent)])));
    const kr = await openApp(rows, t);
    let b = await badges(kr);
    assert.deepEqual(b['l-glob'], ['한국에서 참여 가능']);
    assert.deepEqual(b['l-kr'], []);
    const us = await openApp(rows, t, { storage: { 'hm.ctry': 'US', 'hm.v': '2' } });
    b = await badges(us);
    assert.deepEqual(b['l-glob'], ['미국에서 참여 가능']);
    assert.ok(!('l-kr' in b), 'a Korea-only item must not show for US');
    assert.deepEqual(b['l-search'], ['미국에서 참여 가능']);
    const all = await openApp(rows, t, { storage: { 'hm.ctry': 'all', 'hm.v': '2' } });
    b = await badges(all);
    assert.ok(Object.values(b).every((v) => v.length === 0), JSON.stringify(b));
  });

  test('onsite tag appears only for on-site items', T, async (t) => {
    const page = await openApp(rows, t);
    const head = (id) => page.evaluate((i) => document.querySelector(`article.rw2[data-id="${i}"] .rw2-tgl`)?.textContent ?? null, id);
    assert.ok((await head('l-glob')).includes('현지 참석'));
    for (const id of ['l-both', 'l-search', 'l-kr']) assert.ok(!(await head(id)).includes('현지 참석'), id);
    assert.ok(!(await rowOf(page, 'l-both')).includes('현지 참석'));
  });

  test('a broken item does not blank the list', T, async (t) => {
    const page = await openApp(rows, t, { init: [ERR_HOOK] });
    const shown = await ids(page);
    for (const id of ['l-glob', 'l-kr', 'l-always', 'l-search', 'l-both']) assert.ok(shown.includes(id), `${id} in ${shown}`);
    assert.ok(!shown.includes('l-broken'));
    assert.deepEqual(await page.evaluate(() => window.__errs), []);
    const all = await openApp(rows, t, { storage: { 'hm.ctry': 'all', 'hm.v': '2' }, init: [ERR_HOOK] });
    const row = await rowOf(all, 'l-broken');
    assert.ok(row && row.includes('확인 필요'), row);
    assert.deepEqual(await all.evaluate(() => window.__errs), []);
  });

  test('deadline order, then 더 보기 shows the rest', T, async (t) => {
    const page = await openApp(lst, t);
    const first = await ids(page);
    assert.equal(first.length, 12);
    assert.equal(first[0], 'l-n21', 'nearest deadline first (2026-12-11)');
    assert.equal(await page.evaluate(() => document.querySelector('#morew').hidden), false);
    await page.click('#more');
    await page.waitFor('document.querySelector("#morew").hidden === true');
    const all = await ids(page);
    assert.equal(all.length, 29);
    assert.equal(all.at(-1), 'l-always', 'always-open items last');
    assert.ok(!all.includes('l-expired') && !all.includes('l-broken'));
  });

  test('a tile view lists the whole category, with no 더 보기', T, async (t) => {
    const page = await openApp(lst, t, { hash: '#c-event' });
    assert.equal((await ids(page)).length, 26);
    assert.equal(await page.evaluate(() => document.querySelector('#morew').hidden), true);
  });

  test('search runs over eligible items only', T, async (t) => {
    const page = await openApp(rows, t);
    await setSearch(page, '추천서');
    await page.waitFor('document.querySelector("#lh").textContent === "검색 결과"');
    assert.deepEqual(await ids(page), ['l-search']);
    await setSearch(page, '지난');
    await page.waitFor('document.querySelectorAll("#list article.rw2").length === 0');
    assert.match(await page.evaluate(() => document.querySelector('#list').textContent), /없어요/);
  });

  test('bottom nav never covers the last row', T, async (t) => {
    const page = await openApp(lst, t, { viewport: MOBILE });
    await page.click('#more');
    await page.waitFor('document.querySelector("#morew").hidden === true');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const r = await page.evaluate(() => {
      const list = [...document.querySelectorAll('#list article.rw2')];
      return { last: list.at(-1).getBoundingClientRect().bottom, navTop: document.querySelector('.navl').getBoundingClientRect().top };
    });
    assert.ok(r.last <= r.navTop, JSON.stringify(r));
  });
});
