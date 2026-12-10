// Tests for the harness itself: how it fails, and what it lets the pure section see. No files are written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { START, END, extractPure, evalPure, loadPure, compileInlineScripts } from "./harness.mjs";

// A minimal page: the start marker sits on line 4.
const page = (section) => `<!DOCTYPE html>\n<script>\n{\n${START}\n${section}\n${END}\nconst rest=1;\n}\n</script>\n`;

test("markers missing: the error names the file and the counts", () => {
  assert.throws(() => evalPure("<script>const HM={};</script>", "x.html"),
    /^Error: x\.html: expected exactly one \/\*@pure:start\*\/ followed by one \/\*@pure:end\*\/, found 0 start and 0 end marker\(s\)$/);
});

test("markers duplicated or reversed are rejected", () => {
  assert.throws(() => evalPure(page(`const HM={}; ${START}`)), /found 2 start and 1 end/);
  assert.throws(() => evalPure(`${END}\nconst HM={};\n${START}`), /found 1 start and 1 end/);
});

test("markers outside an inline <script> are rejected", () => {
  const inside = /must sit inside an inline <script> element/;
  assert.throws(() => evalPure(`<p>${START} const HM={}; ${END}</p>`), inside);
  assert.throws(() => evalPure(`<script>go()</script>\n<div>${START} const HM={}; ${END}</div>`), inside);
  assert.throws(() => evalPure(`<script src="a.js">${START} const HM={}; ${END}</script>`), inside);
  assert.deepStrictEqual(evalPure(`<script type="text/javascript">${START} const HM={}; ${END}</script>`), {});
});

test("a section that would end the inline script in a browser is rejected", () => {
  assert.throws(() => evalPure(page('const HM={s:"</script>"};')), /contains "<\/script"/);
  assert.throws(() => evalPure(page('const HM={s:"</SCRIPT >"};')), /contains "<\/SCRIPT"/);
  assert.throws(() => evalPure(page('const HM={s:"<!-- x"};')), /contains "<!--"/);
});

test("a section that does not define HM is rejected", () => {
  assert.throws(() => evalPure(page("const NOPE={};")), /pure section used "HM"/);
  assert.throws(() => evalPure(page("const HM=42;")), /must define an object named HM/);
});

test("BOM and CRLF make no difference", () => {
  const lf = page("const HM={one:()=>1};");
  const crlfBom = "\uFEFF" + lf.replace(/\n/g, "\r\n");
  assert.equal(evalPure(lf).one(), 1);
  assert.equal(evalPure(crlfBom).one(), 1);
  assert.equal(extractPure(lf).line, 4);
  assert.equal(extractPure(crlfBom).line, 4);
});

test("browser globals and names from the rest of the page are out of reach", () => {
  const HM = evalPure(page("const HM={doc:()=>document.title,nav:()=>navigator.language,ls:()=>localStorage.x,outer:()=>lang,log:()=>console.log(1),typ:()=>typeof window};"));
  for (const [fn, name] of [["doc", "document"], ["nav", "navigator"], ["ls", "localStorage"], ["outer", "lang"], ["log", "console"], ["typ", "window"]]) {
    assert.throws(() => HM[fn](), new RegExp(`^ReferenceError: pure section used "${name}"`), fn);
  }
});

test("assigning to an undeclared name, a top-level var and `this` are rejected", () => {
  assert.throws(() => evalPure(page("const HM={f(){leak=1}};")).f(), /assigned to undeclared "leak"/);
  assert.throws(() => evalPure(page('const HM=(()=>{"use strict";return {f(){leak=1}}})();')).f(), /assigned to undeclared "leak"/);
  assert.throws(() => evalPure(page("var X=1; const HM={};")), /assigned to undeclared "X"/);
  assert.throws(() => evalPure(page("const HM={g:()=>this.process};")).g(), /pure section used "process"/);
});

test("the clock and Math.random are rejected, dates built from arguments still work", () => {
  const HM = evalPure(page("const HM={a:()=>new Date(),b:()=>Date.now(),c:()=>Date(),r:()=>Math.random(),ok:()=>new Date(2026,11,10),utc:()=>Date.UTC(2026,11,10),round:()=>Math.round(2.5)};"));
  for (const fn of ["a", "b", "c"]) assert.throws(() => HM[fn](), /^Error: pure section used the clock \(/, fn);
  assert.throws(() => HM.r(), /^Error: pure section used Math\.random; pass the value in as a parameter instead$/);
  assert.ok(HM.ok() instanceof Date);
  assert.equal(Object.getPrototypeOf(HM.ok()), Date.prototype);
  assert.equal(HM.ok().getMonth(), 11);
  assert.equal(HM.utc(), Date.UTC(2026, 11, 10));
  assert.equal(HM.round(), 3);
});

test("values come from this realm, so deepStrictEqual works on them", () => {
  const HM = evalPure(page("const HM={arr:()=>['US'],obj:()=>({a:1})};"));
  assert.deepStrictEqual(HM.arr(), ["US"]);
  assert.deepStrictEqual(HM.obj(), { a: 1 });
});

test("a runtime error's stack points at the HTML line", () => {
  // marker on line 4, so `const HM` is line 5 and the throw is line 6
  const HM = evalPure(page("const HM={boom(){\n  throw new Error('boom');\n}};"), "C:\\fake dir\\index.html");
  assert.throws(() => HM.boom(), (err) => /index\.html:6:\d+/.test(err.stack));
});

test("a syntax error in the section is reported with the HTML line", () => {
  // the stray `)` is on line 6 of the page
  assert.throws(() => evalPure(page("const HM={\n  a:1)\n};"), "C:\\fake dir\\index.html"), (err) => err instanceof SyntaxError && /index\.html:6/.test(err.stack));
});

test("compileInlineScripts catches a name the section and the rest of the page both declare", () => {
  // marker on line 4, section on lines 5-6, end marker line 7, the clashing page `const` on line 8
  const html = page("function pd(){}\nconst HM={pd};").replace("const rest=1;", "const pd=1;");
  assert.equal(typeof evalPure(html).pd, "function"); // the section alone looks fine ...
  assert.throws(() => compileInlineScripts(html, "x.html"), // ... but a browser would reject the whole script
    (err) => err instanceof SyntaxError && /'pd' has already been declared/.test(err.message) && /x\.html:8/.test(err.stack));
});

test("compileInlineScripts cuts each script where a browser would", () => {
  assert.throws(() => compileInlineScripts('<script>\nconst s="</script>";\n</script>'), SyntaxError);
  assert.equal(compileInlineScripts('<script src="a.js"></script>\n<script>\nconst s="<\\/script>";\n</script>'), 1);
});

test("loadPure accepts a file: URL and a plain path", async () => {
  const { fileURLToPath } = await import("node:url");
  const url = new URL("../index.html", import.meta.url);
  assert.deepStrictEqual(Object.keys(loadPure(url)), Object.keys(loadPure(fileURLToPath(url))));
});
