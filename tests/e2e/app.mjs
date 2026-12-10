// app.mjs - shared setup for the new-screen browser tests (plan Tasks D2-D7).
//   const ctx = await startApp('deals.ui.js');   // in before()
//   const page = await openApp(ctx, t, { storage: { 'hm.ctry': 'US', 'hm.v': '2' } });
//   await ctx.close();                            // in after()
import path from 'node:path';
import { findBrowser, freezeDateScript, launch, seedStorageScript } from './cdp.mjs';
import { serve } from './serve.mjs';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const NOW = Date.parse('2026-12-10T09:00:00+09:00'); // fixtures are written relative to this day
export const CDN = ['*://cdn.jsdelivr.net/*', '*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'];
export const MOBILE = { width: 390, height: 844, mobile: true };
export const DESKTOP = { width: 1280, height: 800 };
export const T = { timeout: 60000 };
export const skip = findBrowser() ? false : 'no Chrome or Edge installed';

/** Serve the repository root with tests/fixtures/<fixture> in place of deals.js and launch a headless browser. */
export async function startApp(fixture, { delayMs = 0, status } = {}) {
  const override = { file: path.join(ROOT, 'tests', 'fixtures', fixture) };
  if (status) override.status = status;
  if (delayMs) override.delayMs = delayMs;
  const site = await serve(ROOT, { overrides: { '/deals.js': override } });
  const browser = await launch({ profileRoot: path.join(ROOT, 'tests', 'e2e', '.profiles') });
  return { site, browser, close: async () => { await browser?.close(); await site?.close(); } };
}

/** Open the app in a fresh context with a frozen clock and Asia/Seoul time zone, then wait until deals.js has rendered. */
export async function openApp({ site, browser }, t, { viewport = MOBILE, now = NOW, storage, hash = '#all', colorScheme = 'light',
  timezone = 'Asia/Seoul', waitBoot = true, init = [], shareWith } = {}) {
  const page = await browser.newPage({ viewport, timezone, colorScheme, blockUrls: CDN, shareWith });
  t.after(() => page.close());
  await page.addInitScript(freezeDateScript(now));
  if (storage) await page.addInitScript(seedStorageScript(site.origin, storage));
  for (const src of init) await page.addInitScript(src);
  await page.goto(site.url + hash);
  if (waitBoot) await page.waitFor('document.documentElement.dataset.boot === "done"', 10000);
  return page;
}
