// pure.test.mjs - the pure HM section of index.html (plan Task D1).
//   node --test tests/pure.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadPure } from "./harness.mjs";

const HM = loadPure(new URL("../index.html", import.meta.url));
const TODAY = new Date(2026, 11, 10); // local midnight, as today() builds it

test("HM exposes exactly the documented names", () => {
  assert.deepStrictEqual(Object.keys(HM).sort(), ["HOMES", "TILES", "byDue", "canJoin", "dleft", "dueText", "homeFrom",
    "mergeMine", "openOf", "pd", "snap", "tileOf"].sort());
  assert.deepStrictEqual(HM.HOMES, ["KR", "US", "JP", "CN", "TW", "GB", "DE", "AU"]);
});

test("pd parses YYYY-MM-DD as local midnight and rejects anything else", () => {
  assert.deepStrictEqual(HM.pd("2026-12-31"), new Date(2026, 11, 31));
  for (const bad of ["", null, undefined, "2026-1-5", "2027-02-30", "20261231", 5]) assert.equal(HM.pd(bad), null, String(bad));
});

test("dleft counts days from a fixed today and is null without an end date", () => {
  assert.equal(HM.dleft({ end: "2026-12-13" }, TODAY), 3);
  assert.equal(HM.dleft({ end: "2026-12-10" }, TODAY), 0);
  assert.equal(HM.dleft({ end: "2026-12-09" }, TODAY), -1);
  assert.equal(HM.dleft({ end: "" }, TODAY), null);
  assert.equal(HM.dleft(null, TODAY), null);
});

test("openOf: explicit list, else worldwide for GL, else the host country; malformed is null", () => {
  assert.deepStrictEqual(HM.openOf({ country: "US", open: ["KR", "JP"] }), ["KR", "JP"]);
  assert.deepStrictEqual(HM.openOf({ country: "GL" }), ["*"]);
  assert.deepStrictEqual(HM.openOf({ country: "US" }), ["US"]);
  assert.equal(HM.openOf({ country: "US", open: [] }), null);
  assert.equal(HM.openOf({ country: "US", open: "KR" }), null);
  assert.equal(HM.openOf(null), null);
});

test("homeFrom resets old or broken stored values once", () => {
  const cases = [
    [{ stored: null, v: null, guess: "KR", lang: "ko-KR" }, { home: "KR", reset: true }],
    [{ stored: "all", v: null, guess: "KR" }, { home: "KR", reset: true }],
    [{ stored: "GL", v: "2", guess: "KR" }, { home: "KR", reset: true }],
    [{ stored: "constructor", v: "2", guess: "all", lang: "ko" }, { home: "KR", reset: true }],
    [{ stored: "all", v: "2", guess: "KR" }, { home: "all", reset: false }],
    [{ stored: "JP", v: "2", guess: "KR" }, { home: "JP", reset: false }],
    [{ stored: null, v: null, guess: "all", lang: "en-US" }, { home: "all", reset: true }],
  ];
  for (const [input, want] of cases) assert.deepStrictEqual(HM.homeFrom(input), want, JSON.stringify(input));
});

test("mergeMine keeps the newer entry per id and drops non-objects", () => {
  assert.deepStrictEqual(
    HM.mergeMine({ a: { saved: true, at: 1 } }, { a: { done: true, at: 2 }, b: { saved: true, at: 1 }, c: null }),
    { a: { done: true, at: 2 }, b: { saved: true, at: 1 } });
  assert.deepStrictEqual(HM.mergeMine({ a: { saved: true, at: 5 } }, { a: { done: true, at: 2 } }), { a: { saved: true, at: 5 } });
  assert.deepStrictEqual(HM.mergeMine(null, "x"), {});
  assert.deepStrictEqual(HM.mergeMine({ a: [1], b: 3 }, {}), {});
});

test("byDue: closest deadline first, always-open last, ties newest first", () => {
  const items = [{ id: "x", end: "", created: 1 }, { id: "y", end: "2026-12-20", created: 1 },
    { id: "z", end: "2026-12-12", created: 1 }, { id: "w", end: "2026-12-12", created: 9 }];
  assert.deepStrictEqual(items.slice().sort(HM.byDue(TODAY)).map((d) => d.id), ["w", "z", "y", "x"]);
});

test("snap keeps title (Korean first), host, link and end", () => {
  assert.deepStrictEqual(HM.snap({ title: "T", org: "O", url: "https://e.com", end: "2026-12-20", ko: { title: "한" } }),
    { t: "한", o: "O", u: "https://e.com", e: "2026-12-20" });
  assert.deepStrictEqual(HM.snap({}), { t: "", o: "", u: "", e: "" });
});

test("dueText adds the year only when it is not this year", () => {
  assert.equal(HM.dueText("2027-01-15", TODAY, "ko"), "2027년 1월 15일까지");
  assert.equal(HM.dueText("2026-12-31", TODAY, "ko"), "12월 31일까지");
  assert.equal(HM.dueText("2026-12-31", TODAY, "en"), "Until Dec 31");
  assert.equal(HM.dueText("2027-01-15", TODAY, "en"), "Until Jan 15, 2027");
  assert.equal(HM.dueText("", TODAY, "ko"), "");
});
