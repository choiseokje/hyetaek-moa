"""Consistency of the Codex-facing documents with tools/hmrules.py (plan Task A4)."""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import hmrules  # noqa: E402

DAILY = ROOT / "DAILY_COLLECT.md"
SEED = ROOT / "work" / "global-seed" / "TASK.md"
CLAUDE = ROOT / "CLAUDE.md"


def text(p):
    return p.read_text(encoding="utf-8")


class Docs(unittest.TestCase):
    def test_categories_listed(self):
        for doc in (DAILY, SEED):
            body = text(doc)
            for cat in hmrules.CATS:
                with self.subTest(doc=doc.name, cat=cat):
                    self.assertIn(f"`{cat}`", body)

    def test_old_caps_gone(self):
        self.assertNotIn("나라당 최대 5건", text(DAILY))

    def test_tile_names(self):
        body = text(DAILY)
        for name in hmrules.TILE_NAMES_KO.values():
            with self.subTest(name=name):
                self.assertIn(name, body)

    def test_headers(self):
        for doc in (DAILY, SEED, CLAUDE):
            with self.subTest(doc=doc.name):
                body = text(doc)
                head = re.search(r"\*\*최종 버전\*\* (v[\d.]+)", body)
                self.assertIsNotNone(head)
                rows = re.findall(r"^\| (v[\d.]+) \|", body, re.M)
                self.assertTrue(rows)
                self.assertEqual(head.group(1), rows[-1])

    def test_gate_and_evidence_named(self):
        body = text(DAILY)
        for needle in ("RESULT: PASS", "work/evidence/", "tools/aggregators.txt", "git pull --rebase origin main"):
            with self.subTest(needle=needle):
                self.assertIn(needle, body)
        seed = text(SEED)
        for needle in ("--gate", "work/evidence/seed.jsonl", "candidates.json", "Global seed:"):
            with self.subTest(needle=needle):
                self.assertIn(needle, seed)


if __name__ == "__main__":
    unittest.main()
