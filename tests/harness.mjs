// Zero-dependency loader for the pure-logic section of index.html (run with: node --test "tests/*.test.mjs").
// The section is the text between /*@pure:start*/ and /*@pure:end*/ inside the inline <script>
// and must define `const HM = ...`. Nothing is copied or built: tests run the page's own text.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

export const START = "/*@pure:start*/";
export const END = "/*@pure:end*/";

/** Returns { code, line } for the marked section of an HTML text. Throws when the markers are missing, duplicated,
 *  reversed or not inside an inline <script>, or when the section holds text that would break the <script> element. */
export function extractPure(html, file = "index.html") {
  const count = (mark) => html.split(mark).length - 1;
  const s = html.indexOf(START);
  const e = html.indexOf(END);
  if (count(START) !== 1 || count(END) !== 1 || e < s) {
    throw new Error(`${file}: expected exactly one ${START} followed by one ${END}, found ${count(START)} start and ${count(END)} end marker(s)`);
  }
  const code = html.slice(s + START.length, e);
  const bad = /<\/script|<!--/i.exec(code);
  if (bad) throw new Error(`${file}: the pure section contains "${bad[0]}", which ends or corrupts the inline <script> in a browser`);
  const open = [...html.slice(0, s).matchAll(/<script\b([^>]*)>/gi)].at(-1); // the last <script ...> before the start marker
  if (!open || /\bsrc\s*=/i.test(open[1]) || /<\/script/i.test(html.slice(open.index, s))) {
    throw new Error(`${file}: ${START} must sit inside an inline <script> element`);
  }
  return { code, line: html.slice(0, s).split("\n").length }; // line = 1-based line of the start marker (CRLF or LF)
}

// What pure code may see. Every other free name (document, window, localStorage, navigator, console, process,
// names from the rest of the page ...) throws when it is touched; so do the clock and Math.random.
// This is a tripwire for honest mistakes, not a security sandbox. Grow ALLOWED on purpose, one name at a time.
const deny = (what) => { throw new Error(`pure section used ${what}; pass the value in as a parameter instead`); };
const PureDate = new Proxy(Date, {
  construct: (T, args, newTarget) => (args.length ? Reflect.construct(T, args, newTarget) : deny("the clock (new Date())")),
  apply: () => deny("the clock (Date())"),
  get: (T, key) => (key === "now" ? deny("the clock (Date.now)") : Reflect.get(T, key)),
});
const PureMath = new Proxy(Math, { get: (T, key) => (key === "random" ? deny("Math.random") : Reflect.get(T, key)) });
const ALLOWED = {
  undefined, NaN, Infinity, Object, Array, String, Number, Boolean, Symbol, JSON, RegExp, Map, Set,
  Error, TypeError, RangeError, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
  Date: PureDate, Math: PureMath,
};
const scope = new Proxy(ALLOWED, {
  has: () => true, // every free identifier resolves here and never reaches Node's globals
  get(target, key) {
    if (typeof key === "symbol") return undefined; // the Symbol.unscopables lookup that `with` performs
    if (Object.hasOwn(target, key)) return target[key];
    throw new ReferenceError(`pure section used "${key}", which is neither defined inside the section nor an allowed built-in`);
  },
  set(target, key) { throw new ReferenceError(`pure section assigned to undeclared "${String(key)}"`); },
});

/** Evaluates the marked section of an HTML text and returns its HM object. `file` is only used in messages and stack traces. */
export function evalPure(html, file = "index.html") {
  const { code, line } = extractPure(html, file);
  // Compiled in this realm (so assert.deepStrictEqual and instanceof work) with stack traces mapped to the HTML's lines.
  const run = vm.compileFunction(`with(__pure){\n${code}\n;return HM;}`, ["__pure"], { filename: file, lineOffset: line - 2 });
  const HM = run.call(scope, scope);
  if (HM === null || typeof HM !== "object") throw new Error(`${file}: the pure section must define an object named HM`);
  return HM;
}

/** Compiles, without running, every inline <script> of an HTML text, cut where a browser cuts it (at the first "</script").
 *  Catches what evaluating the section alone cannot: syntax errors elsewhere in the page and names that the section
 *  and the rest of the page both declare. Returns how many inline scripts were compiled. */
export function compileInlineScripts(html, file = "index.html") {
  let n = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script/dgi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    const line = html.slice(0, m.indices[2][0]).split("\n").length;
    new vm.Script(m[2], { filename: file, lineOffset: line - 1 }); // throws SyntaxError with the HTML line
    n++;
  }
  return n;
}

const read = (htmlPath) => {
  const file = htmlPath instanceof URL ? fileURLToPath(htmlPath) : String(htmlPath);
  return { html: readFileSync(file, "utf8"), file }; // a UTF-8 BOM and CRLF line ends need no special handling
};

/** Reads an HTML file (path string or file: URL, e.g. new URL("../index.html", import.meta.url)) and returns the HM object of its pure section. */
export const loadPure = (htmlPath) => { const { html, file } = read(htmlPath); return evalPure(html, file); };

/** Reads an HTML file (path string or file: URL) and compiles its inline scripts; see compileInlineScripts. */
export const compilePage = (htmlPath) => { const { html, file } = read(htmlPath); return compileInlineScripts(html, file); };
