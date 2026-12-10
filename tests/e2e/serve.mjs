// serve.mjs - static file server for tests. Node built-ins only.
//   const site = await serve('site', { overrides: { '/deals.js': { file: 'fixtures/deals.fixture.js' } } });
//   site.url -> 'http://127.0.0.1:<ephemeral>/'   site.requests -> ['/', '/deals.js?t=...']   await site.close();
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const typeOf = (p) => TYPES[path.extname(p).toLowerCase()] ?? 'application/octet-stream';

/**
 * @param {string} root  directory to serve ('/' -> index.html)
 * @param {{overrides?: Record<string, string|Buffer|{file?:string, body?:string|Buffer, status?:number, type?:string}>,
 *          host?: string, port?: number}} [opts]  overrides are keyed by pathname; the query string is ignored
 * @returns {Promise<{url:string, origin:string, requests:string[], close:()=>Promise<void>}>}
 */
export async function serve(root, { overrides = {}, host = '127.0.0.1', port = 0 } = {}) {
  root = path.resolve(root);
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const send = (status, body, type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); // fixtures change per test
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    requests.push(req.url);
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let o = Object.hasOwn(overrides, pathname) ? overrides[pathname] : undefined;
      if (o !== undefined) {
        if (typeof o === 'string' || Buffer.isBuffer(o)) o = { body: o };
        if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs)); // slow-network tests
        return send(o.status ?? 200, o.file ? await readFile(o.file) : o.body, o.type ?? typeOf(o.file ?? pathname));
      }
      const file = path.join(root, pathname.endsWith('/') ? pathname + 'index.html' : pathname);
      if (!file.startsWith(root + path.sep)) return send(403, 'forbidden');
      send(200, await readFile(file), typeOf(file));
    } catch (e) {
      send(['ENOENT', 'EISDIR'].includes(e.code) ? 404 : e instanceof URIError ? 400 : 500, String(e.message));
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
  const origin = `http://${host}:${server.address().port}`;
  return {
    url: origin + '/',
    origin,
    requests,
    close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }),
  };
}
