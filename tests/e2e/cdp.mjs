// cdp.mjs - minimal Chrome DevTools Protocol driver for tests. Node >= 22 built-ins only (global WebSocket).
//   const browser = await launch({ profileRoot: '.profiles' });       // headless Chrome, Edge as fallback
//   const page = await browser.newPage({ viewport: { width: 390, height: 844, mobile: true }, timezone: 'Asia/Seoul' });
//   await page.addInitScript(freezeDateScript(Date.parse('2030-01-15T09:00:00+09:00')));
//   await page.goto(url);
//   await page.waitFor('document.querySelectorAll("article.tk").length === 4');
//   await page.click('#chips button[data-c="event"]');
//   await page.screenshot('out/mobile.png', { fullPage: true });
//   await browser.close();                                           // ends the process tree, deletes the profile
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const WIN = process.platform === 'win32';
const PREFIX = 'hm-e2e-';
export const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);
const FLAGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--disable-default-apps', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows', '--hide-scrollbars', '--force-color-profile=srgb', '--mute-audio',
  '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', // nothing but loopback resolves
  // headless=new is the full browser: without these, 3 component-extension service workers (again per browser
  // context) and an omnibox-popup WebUI start; measured on Chrome 158, one page = 9 renderers instead of 2.
  '--disable-component-extensions-with-background-pages',
  '--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication,WebUIOmniboxPopup,SpareRendererForSitePerProcess',
];

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const exitWithin = (proc, ms) => proc.exitCode !== null || proc.signalCode !== null ? Promise.resolve(true)
  : new Promise((resolve) => { const t = setTimeout(resolve, ms, false); proc.once('exit', () => { clearTimeout(t); resolve(true); }); });
const withTimeout = (p, ms) => Promise.race([p, sleep(ms, null, { ref: false }).then(() => { throw new Error(`timed out after ${ms} ms`); })]);
const killTree = (proc) => WIN ? spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }) : proc.kill('SIGKILL');

async function removeDir(dir, budgetMs = 10000) { // Windows keeps files locked until the last handle closes
  for (let attempt = 1, end = performance.now() + budgetMs; ; attempt++) {
    try { await rm(dir, { recursive: true, force: true }); return attempt; }
    catch (e) { if (performance.now() > end) throw e; await sleep(50); }
  }
}

/** CHROME_PATH, else the first installed Chrome, else Edge; null if none. */
export function findBrowser(candidates = CANDIDATES) {
  return process.env.CHROME_PATH || candidates.find((p) => existsSync(p)) || null;
}

/** Windows: browser processes whose command line contains `token` (use the profile dir's basename: it is ASCII). */
export function listProfileProcesses(token, { kill = false } = {}) {
  if (!WIN) return [];
  const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${token.replace(/'/g, "''")}*' } | ForEach-Object { ${kill ? 'Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; ' : ''}'{0} {1}' -f $_.ProcessId, $_.Name }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true });
  return (r.stdout || '').split(/\r?\n/).filter(Boolean).map((l) => ({ pid: Number(l.split(' ')[0]), name: l.split(' ')[1] }));
}

/** Delete profile dirs left by runs whose Node process is gone (the owner pid is part of the dir name). */
export async function sweepProfiles(profileRoot) {
  const removed = [];
  for (const name of existsSync(profileRoot) ? readdirSync(profileRoot) : []) {
    const owner = Number(new RegExp(`^${PREFIX}(\\d+)-`).exec(name)?.[1]);
    if (!owner || alive(owner)) continue;
    try { await rm(path.join(profileRoot, name), { recursive: true, force: true }); removed.push(name); } catch {}
  }
  return removed;
}

/** Init script: Date is frozen at epochMs (Date.now(), new Date()); page timers keep running. */
export const freezeDateScript = (epochMs) => `(() => { const R = Date, T = ${Number(epochMs)};
  function D(...a) { return new.target ? (a.length ? new R(...a) : new R(T)) : new R(T).toString(); }
  D.prototype = R.prototype; D.now = () => T; D.parse = R.parse; D.UTC = R.UTC; globalThis.Date = D; })();`;

/** Init script: write localStorage entries for `origin` before any page script runs (objects are JSON-encoded). */
export const seedStorageScript = (origin, entries) => `(() => { if (location.origin !== ${JSON.stringify(origin)}) return;
  for (const [k, v] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); })();`;

class Conn {
  #id = 0; #pending = new Map(); #listeners = new Set();
  constructor(ws) {
    this.ws = ws;
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.id === undefined) { for (const fn of this.#listeners) fn(msg); return; }
      const p = this.#pending.get(msg.id);
      this.#pending.delete(msg.id);
      if (msg.error) p?.reject(new Error(`${p.method}: ${msg.error.message}${msg.error.data ? ` (${msg.error.data})` : ''}`));
      else p?.resolve(msg.result);
    };
    ws.onclose = () => {
      this.closed = true;
      for (const p of this.#pending.values()) p.reject(new Error(`${p.method}: CDP connection closed`));
      this.#pending.clear();
    };
    ws.onerror = () => {};
  }
  send(method, params = {}, sessionId) {
    if (this.closed) return Promise.reject(new Error(`${method}: CDP connection closed`));
    const id = ++this.#id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.#pending.set(id, { resolve, reject, method }));
  }
  on(fn) { this.#listeners.add(fn); return () => this.#listeners.delete(fn); }
  waitForEvent(method, sessionId, { predicate = () => true, timeoutMs = 10000 } = {}) {
    let off, timer;
    const promise = new Promise((resolve, reject) => {
      off = this.on((m) => {
        if (m.method === method && m.sessionId === sessionId && predicate(m.params)) { off(); clearTimeout(timer); resolve(m.params); }
      });
      timer = setTimeout(() => { off(); reject(new Error(`timed out after ${timeoutMs} ms waiting for ${method}`)); }, timeoutMs);
    });
    promise.cancel = () => { off(); clearTimeout(timer); };
    return promise;
  }
}

class Page {
  constructor(conn, { targetId, sessionId, browserContextId }) {
    Object.assign(this, { conn, targetId, sessionId, browserContextId, errors: [] });
    this.offErrors = conn.on(({ method, params, sessionId: s }) => {
      if (s !== sessionId) return;
      if (method === 'Runtime.exceptionThrown') this.errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled' && params.type === 'error') this.errors.push(params.args.map((a) => a.value ?? a.description).join(' '));
    });
  }
  send(method, params) { return this.conn.send(method, params, this.sessionId); }
  on(method, fn) { return this.conn.on((m) => m.sessionId === this.sessionId && m.method === method && fn(m.params)); }
  waitForEvent(method, opts) { return this.conn.waitForEvent(method, this.sessionId, opts); }
  async addInitScript(source) { return (await this.send('Page.addScriptToEvaluateOnNewDocument', { source })).identifier; }
  removeInitScript(identifier) { return this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
  setMedia({ colorScheme = 'light', reducedMotion = true } = {}) {
    const features = [{ name: 'prefers-color-scheme', value: colorScheme }];
    if (reducedMotion) features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
    return this.send('Emulation.setEmulatedMedia', { media: '', features });
  }

  /** Navigate and wait for the load event. Same-document (hash) navigations return at once: they fire no load event. */
  async goto(url, { timeoutMs = 10000 } = {}) {
    const load = this.waitForEvent('Page.loadEventFired', { timeoutMs });
    load.catch(() => {});
    const r = await this.send('Page.navigate', { url });
    if (r.errorText || !r.loaderId) load.cancel();
    if (r.errorText) throw new Error(`goto ${url}: ${r.errorText}`);
    if (r.loaderId) await load;
  }

  /** Evaluate an expression (or a function, called with no arguments) in the page; returns a JSON value. */
  /** Evaluate an expression, or call a function with one optional JSON-serialisable argument. */
  async evaluate(expression, arg) {
    const src = typeof expression === 'function'
      ? `(${expression})(${arg === undefined ? '' : JSON.stringify(arg)})` : expression;
    const r = await this.send('Runtime.evaluate', { expression: src, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }

  /** Wait until the predicate (expression or function) is truthy. Re-checked in the page on every DOM mutation,
   *  and at least every 50 ms; survives navigations. Returns the truthy value. */
  async waitFor(predicate, timeoutMs = 5000) {
    const expr = typeof predicate === 'function' ? `(${predicate})()` : `(${predicate})`;
    const end = performance.now() + timeoutMs;
    for (;;) {
      const left = Math.max(0, Math.round(end - performance.now()));
      try {
        const r = await this.evaluate(`(async () => { const end = performance.now() + ${left};
          for (;;) { let v; try { v = ${expr}; } catch {} if (v) return { v }; if (performance.now() >= end) return null;
            await new Promise((r) => { const done = () => { mo.disconnect(); clearTimeout(t); r(); };
              const mo = new MutationObserver(done), t = setTimeout(done, 50);
              mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); }); } })()`);
        if (r) return r.v;
        throw new Error(`waitFor timed out after ${timeoutMs} ms: ${predicate}`);
      } catch (e) { // the page navigated while we waited: try again in the new document
        if (!/context was destroyed|navigated or closed|Cannot find context/i.test(e.message) || performance.now() >= end) throw e;
      }
    }
  }

  /** Real mouse click at the element's centre, after scrolling it into view; fails if something covers it. */
  async click(selector) {
    const box = await this.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      return { x, y, ok: !!hit && (hit === el || el.contains(hit)), hit: hit ? hit.outerHTML.slice(0, 120) : 'nothing' }; })()`);
    if (!box) throw new Error(`click: no element matches ${selector}`);
    if (!box.ok) throw new Error(`click: ${selector} is covered by ${box.hit}`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
    }
  }

  /** PNG of the viewport, or of the whole page at viewport width. Returns { buffer, width, height } (from IHDR). */
  async screenshot(file, { fullPage = false } = {}) {
    const params = { format: 'png' };
    if (fullPage) {
      const { cssLayoutViewport: vp, cssContentSize: size } = await this.send('Page.getLayoutMetrics');
      Object.assign(params, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: vp.clientWidth, height: Math.ceil(size.height), scale: 1 } });
    }
    const buffer = Buffer.from((await this.send('Page.captureScreenshot', params)).data, 'base64');
    if (file) { await mkdir(path.dirname(path.resolve(file)), { recursive: true }); await writeFile(file, buffer); }
    return { buffer, width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }

  async close() {
    this.offErrors();
    await this.conn.send('Target.disposeBrowserContext', { browserContextId: this.browserContextId }).catch(() => {});
  }
}

const live = new Set();
process.once('exit', () => { for (const b of live) b.proc.kill(); }); // last resort; Windows also ends it via libuv's job object

class Browser {
  constructor(conn, proc, profileDir, executablePath, stats) { Object.assign(this, { conn, proc, profileDir, executablePath, stats, pid: proc.pid }); }
  send(method, params) { return this.conn.send(method, params); }
  waitForEvent(method, opts) { return this.conn.waitForEvent(method, undefined, opts); }

  /** New tab in a fresh browser context (own localStorage/cookies). Everything is applied before the first navigation. */
  /** A new tab in a new browser context (own localStorage), or in the same context as `shareWith` (a second tab). */
  async newPage({ viewport = { width: 1280, height: 800 }, timezone, colorScheme = 'light', reducedMotion = true, blockUrls = [],
    shareWith } = {}) {
    const browserContextId = shareWith ? shareWith.browserContextId
      : (await this.send('Target.createBrowserContext', { disposeOnDetach: true })).browserContextId;
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this.conn, { targetId, sessionId, browserContextId });
    await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable'].map((m) => page.send(m)));
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width, height: viewport.height, deviceScaleFactor: viewport.deviceScaleFactor ?? 1, mobile: !!viewport.mobile });
    if (timezone) await page.send('Emulation.setTimezoneOverride', { timezoneId: timezone });
    await page.setMedia({ colorScheme, reducedMotion });
    if (blockUrls.length) await page.send('Network.setBlockedURLs', { urls: blockUrls });
    return page;
  }

  /** Ask Chrome to quit; if it has not exited after graceMs, kill the whole tree (taskkill /T /F). Then wait for every
   *  child process to be gone and delete the profile dir (retrying while Windows releases file locks). Idempotent. */
  close({ graceMs = 5000 } = {}) {
    return (this.closing ??= (async () => {
      const t0 = performance.now(), { proc } = this;
      const pids = await withTimeout(this.send('SystemInfo.getProcessInfo'), 2000)
        .then((r) => r.processInfo.map((p) => p.id).filter((id) => id !== proc.pid), () => []);
      let graceful = false;
      if (proc.exitCode === null) {
        this.send('Browser.close').catch(() => {});
        graceful = await exitWithin(proc, graceMs);
        if (!graceful) { killTree(proc); await exitWithin(proc, 5000); }
      }
      this.conn.ws.close();
      live.delete(this);
      for (const end = performance.now() + 5000; pids.some(alive) && performance.now() < end;) await sleep(20);
      const exitedMs = Math.round(performance.now() - t0);
      let swept = 0;
      if (pids.some(alive)) swept = listProfileProcesses(path.basename(this.profileDir), { kill: true }).length;
      const rmAttempts = await removeDir(this.profileDir);
      return { graceful, children: pids.length, swept, exitedMs, rmAttempts, ms: Math.round(performance.now() - t0) };
    })());
  }
}

const openSocket = (url, ms) => Promise.race([sleep(ms, null, { ref: false }), new Promise((resolve) => {
  const sock = new WebSocket(url);
  sock.onopen = () => resolve(sock);
  sock.onerror = () => resolve(null);
})]);

/**
 * Start headless Chrome (or Edge) with a fresh --user-data-dir under profileRoot and connect over CDP.
 * Endpoint discovery: Chrome prints "DevTools listening on ws://..." to stderr as soon as it listens; the
 * DevToolsActivePort file in the profile dir is written later (0.2-6 s later on a loaded machine). Whichever is
 * there first wins; the dir is always fresh, so a stale file from an earlier run can never be read.
 */
export async function launch({ profileRoot, executablePath = findBrowser(), args = [], timeoutMs = 30000 } = {}) {
  if (!profileRoot) throw new Error('launch: profileRoot is required');
  if (!executablePath || !existsSync(executablePath)) {
    throw new Error(`launch: no browser at ${executablePath || CANDIDATES.join(' | ')}. Install Chrome or Edge, or set CHROME_PATH.`);
  }
  const t0 = performance.now();
  const stats = { swept: await sweepProfiles(profileRoot), polls: 0, partialReads: 0, connectRetries: 0 };
  stats.sweepMs = Math.round(performance.now() - t0);
  await mkdir(profileRoot, { recursive: true });
  const profileDir = await mkdtemp(path.join(path.resolve(profileRoot), `${PREFIX}${process.pid}-`));
  const proc = spawn(executablePath, [...FLAGS, `--user-data-dir=${profileDir}`, ...args, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '', spawnError, wake = () => {};
  proc.once('error', (e) => { spawnError = e; wake(); });
  proc.once('exit', () => wake());
  proc.stderr.setEncoding('utf8').on('data', (d) => {
    stderr = (stderr + d).slice(-4000);
    stats.stderrMs ??= stderr.includes('DevTools listening on') ? Math.round(performance.now() - t0) : undefined;
    wake();
  });
  try {
    const portFile = path.join(profileDir, 'DevToolsActivePort');
    for (const end = performance.now() + timeoutMs; ;) {
      if (spawnError || proc.exitCode !== null) {
        throw new Error(`launch: browser exited before DevTools was ready (exit code ${proc.exitCode}${spawnError ? `, ${spawnError.message}` : ''}) ${stderr.trim()}`);
      }
      if (performance.now() > end) throw new Error(`launch: no DevTools endpoint after ${timeoutMs} ms ${stderr.trim()}`);
      stats.polls++;
      let url = /DevTools listening on (ws:\/\/\S+)/.exec(stderr)?.[1];
      stats.via = 'stderr';
      if (!url) {
        const text = await readFile(portFile, 'utf8').catch(() => null);
        const [port, wsPath] = (text ?? '').split('\n');
        if (Number(port) > 0 && wsPath?.startsWith('/devtools/browser/')) [url, stats.via] = [`ws://127.0.0.1:${Number(port)}${wsPath.trim()}`, 'file'];
        else if (text !== null) stats.partialReads++;
      }
      if (url) {
        const ws = await openSocket(url, Math.max(1000, end - performance.now()));
        if (ws) {
          stats.launchMs = Math.round(performance.now() - t0);
          const browser = new Browser(new Conn(ws), proc, profileDir, executablePath, stats);
          live.add(browser);
          return browser;
        }
        stats.connectRetries++;
      }
      await new Promise((resolve) => { wake = resolve; setTimeout(resolve, 25); }); // stderr data, exit, or 25 ms
    }
  } catch (e) {
    if (proc.exitCode === null && !spawnError) { killTree(proc); await exitWithin(proc, 5000); }
    await removeDir(profileDir, 5000).catch(() => {});
    throw e;
  }
}
