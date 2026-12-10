"""Tests for the tools/check.py command line (plan Task A2). Runs the script as Codex does."""
import contextlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHECK = ROOT / "tools" / "check.py"
SNAPSHOT = ROOT / "tests" / "fixtures" / "deals.2026-12-10.js"
TODAY = date(2026, 12, 10)
sys.path.insert(0, str(ROOT / "tools"))

with contextlib.redirect_stdout(io.StringIO()) as _import_out:
    import check  # noqa: E402  (must not run anything on import)
IMPORT_OUTPUT = _import_out.getvalue()


def day(n):
    return (TODAY + timedelta(days=n)).isoformat()


def old_item(i, **kw):
    """A valid item created before every cutoff, shaped like today's deals.js."""
    d = {"id": i, "country": "KR", "cat": "event", "title": f"제목 {i}", "org": f"주최 {i}", "reward": f"경품 {i}",
         "end": day(20), "how": f"방법 {i}", "url": f"https://example.com/{i}", "created": 1796813000000}
    d.update(kw)
    return d


def write_deals(folder, items, *, header=None, raw=None):
    p = Path(folder) / "deals.js"
    if raw is not None:
        p.write_text(raw, encoding="utf-8")
        return p
    body = ",\n".join(json.dumps(d, ensure_ascii=False, indent=0) for d in items)
    head = header if header is not None else '// 혜택모아 데이터.\nwindow.DEALS_UPDATED="2026-12-10";\n'
    p.write_text(head + "window.DEALS=[\n" + body + "\n];\n", encoding="utf-8")
    return p


class Run:
    def __init__(self, cp):
        self.code = cp.returncode
        self.out = cp.stdout
        self.err = cp.stderr
        self.lines = cp.stdout.splitlines()


def run(path, *flags, evidence=None, now=None):
    with tempfile.TemporaryDirectory() as empty:
        args = [sys.executable, "-X", "utf8", str(CHECK), "--file", str(path), "--today", TODAY.isoformat(),
                "--evidence", str(evidence or empty)]
        if now is not None:
            args += ["--now", str(now)]
        cp = subprocess.run(args + list(flags), capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
    return Run(cp)


class CheckCli(unittest.TestCase):
    def assertClean(self, r):
        self.assertEqual(r.err, "")
        self.assertNotIn("Traceback", r.out)

    def test_import_has_no_side_effects(self):
        self.assertEqual(IMPORT_OUTPUT, "")
        self.assertTrue(callable(check.main))

    def test_current_data_passes(self):
        r = run(SNAPSHOT)
        self.assertEqual(r.code, 0, r.out[-2000:])
        self.assertEqual(r.lines[0], "RESULT: PASS")
        self.assertEqual(r.lines[-1], "검증 통과")
        self.assertClean(r)
        tiles = json.loads(next(l for l in r.lines if l.startswith("KR_TILES ")).split(" ", 1)[1])
        self.assertEqual((tiles["event"], tiles["contest"], tiles["life"]), (57, 21, 13))
        for t in ("hackathon", "scholar", "edu", "conf", "exchange", "job"):
            self.assertEqual(tiles[t], 0)

    def test_malformed_items_named(self):
        with tempfile.TemporaryDirectory() as tmp:
            a = old_item("m1")
            del a["country"]
            p = write_deals(tmp, [a, old_item("m2", end=None), old_item("m3", open=[])])
            r = run(p)
        self.assertEqual(r.code, 1)
        self.assertTrue(r.lines[0].startswith("RESULT: FAIL"))
        for needle in ("ERROR m1 country", "ERROR m2 end", "ERROR m3 open"):
            self.assertTrue(any(l.startswith(needle) for l in r.lines), needle)
        self.assertClean(r)

    def test_warning_keeps_exit_zero(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = write_deals(tmp, [old_item("u1", how="같은 문장"),
                                  old_item("n1", how="같은 문장", created=check.QUALITY_CUTOFF_MS + 1000)])
            r = run(p)
        self.assertEqual(r.code, 0, r.out)
        self.assertEqual(len([l for l in r.lines if l.startswith("WARN n1 how")]), 1)
        self.assertFalse(any(l.startswith("WARN u1") for l in r.lines))

    def test_tile_warning(self):
        r = run(SNAPSHOT)
        self.assertEqual(r.code, 0)
        warn = [l for l in r.lines if l.startswith("WARN - tiles:")]
        self.assertEqual(len(warn), 1)
        for t in ("hackathon", "scholar", "edu", "conf", "exchange", "job"):
            self.assertIn(t, warn[0])
        self.assertNotIn("event", warn[0])

    def test_flags_dont_change_exit(self):
        base = run(SNAPSHOT).code
        self.assertEqual(run(SNAPSHOT, "--agg").code, base)
        self.assertEqual(run(SNAPSHOT, "--xyz").code, base)

    def _gate_items(self, full_tiles, short_tile=None):
        items = []
        for t in full_tiles:
            for k in range(3):
                items.append(old_item(f"{t}{k}", country="GL", cat=t, open=["*"], mode="online", end=day(10)))
        if short_tile:
            items += [old_item(f"{short_tile}{k}", country="GL", cat=short_tile, open=["*"], mode="online",
                               end=day(10 if k < 2 else 5)) for k in range(3)]
        return items

    def test_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = run(write_deals(tmp, self._gate_items(["hackathon", "scholar", "edu", "conf"])), "--gate")
        self.assertEqual(r.code, 0, r.out)
        self.assertIn("GATE result ok (4/6)", r.lines)
        self.assertTrue(any(l.startswith("GATE job short") for l in r.lines))
        with tempfile.TemporaryDirectory() as tmp:
            r = run(write_deals(tmp, self._gate_items(["hackathon", "scholar", "edu"], short_tile="conf")), "--gate")
        self.assertEqual(r.code, 1)
        self.assertIn("GATE result short (3/6)", r.lines)
        self.assertClean(r)

    def test_envelope(self):
        good_head = '// 혜택모아 데이터.\nwindow.DEALS_UPDATED="2026-12-10";\n'
        item = json.dumps(old_item("e1"), ensure_ascii=False)
        with tempfile.TemporaryDirectory() as tmp:
            raws = {
                "stray line": "여기에 잘못 들어간 문장\n" + good_head + "window.DEALS=[\n" + item + "\n];\n",
                "nan": good_head + "window.DEALS=[\n" + item.replace('"created": 1796813000000', '"created": NaN') + "\n];\n",
                "no DEALS": good_head + "var X=[\n" + item + "\n];\n",
            }
            for name in raws:
                with self.subTest(name=name):
                    r = run(write_deals(tmp, [], raw=raws[name]))
                    self.assertEqual(r.code, 1)
                    self.assertTrue(any(l.startswith("ERROR - envelope") for l in r.lines), r.out)
                    self.assertClean(r)

    def test_aggregator_entry_blocks(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = run(write_deals(tmp, [old_item("g1", url="https://www.eventhouse.kr/x")]))
        self.assertEqual(r.code, 1)
        self.assertTrue(any(l.startswith("ERROR g1 url") for l in r.lines), r.out)

    def test_evidence_required_after_v2(self):
        v2 = check.RULES_V2_MS
        it = old_item("w20261211-01", country="US", cat="contest", open=["*"], mode="online",
                      ko={"title": "국제 공모전", "how": "작품을 내요."}, created=v2 + 1)
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ev:
            p = write_deals(tmp, [it])
            r = run(p, evidence=ev, now=v2 + 10_000)
            self.assertEqual(r.code, 1)
            self.assertTrue(any(l.startswith("ERROR w20261211-01 evidence") for l in r.lines), r.out)
            row = {"id": "w20261211-01", "url": "https://example.com/rules", "quote": "Open to all residents.",
                   "checked": "2026-12-11", "by": "Codex"}
            (Path(ev) / "x.jsonl").write_text(json.dumps(row) + "\n", encoding="utf-8")
            r = run(p, evidence=ev, now=v2 + 10_000)
            self.assertEqual(r.code, 0, r.out)
            (Path(ev) / "bad.jsonl").write_text('{"id": "w1"}\nnot json\n', encoding="utf-8")
            r = run(p, evidence=ev, now=v2 + 10_000)
            self.assertEqual(r.code, 1)
            self.assertTrue(any(l.startswith("ERROR - evidence") for l in r.lines), r.out)

    def test_duplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = run(write_deals(tmp, [old_item("d1"), old_item("d1", title="다른 제목"),
                                      old_item("d2", title="같은", org="같은", reward="같은"),
                                      old_item("d3", title="같은", org="같은", reward="같은")]))
        self.assertEqual(r.code, 1)
        self.assertTrue(any(l.startswith("ERROR d1 id") for l in r.lines), r.out)
        self.assertTrue(any(l.startswith("ERROR d3 dup") for l in r.lines), r.out)


if __name__ == "__main__":
    unittest.main()
