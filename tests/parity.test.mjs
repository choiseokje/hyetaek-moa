// parity.test.mjs - the page's eligibility rules give the same answers as tools/hmrules.py (plan Task D1).
//   node --test tests/parity.test.mjs
// Both sides read tests/fixtures/eligibility.json; tests/test_hmrules.py checks the Python side.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPure } from "./harness.mjs";

const HM = loadPure(new URL("../index.html", import.meta.url));
const FIX = JSON.parse(readFileSync(new URL("./fixtures/eligibility.json", import.meta.url), "utf8"));

test("canJoin matches every join case in the shared fixture", () => {
  for (const c of FIX.join) assert.equal(HM.canJoin(c.item, c.home), c.expect, JSON.stringify(c));
});

test("tileOf matches every tile case in the shared fixture", () => {
  for (const c of FIX.tile) assert.equal(HM.tileOf(c.cat), c.tile, JSON.stringify(c));
});

test("TILES has the nine tiles in the spec order", () => {
  assert.deepStrictEqual(HM.TILES.map((t) => t[0]),
    ["event", "contest", "hackathon", "scholar", "edu", "conf", "exchange", "job", "life"]);
  assert.deepStrictEqual(HM.TILES.at(-1)[1], ["free", "point", "coupon", "public"]);
});
