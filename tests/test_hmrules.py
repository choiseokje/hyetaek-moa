"""Tests for tools/hmrules.py: eligibility, tiles and per-item validation (plan Task A1)."""
import json
import sys
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import hmrules  # noqa: E402
from hmrules import Ctx, can_join, kr_tile_counts, tile_of, validate_item, is_aggregator  # noqa: E402

FIXTURE = json.loads((ROOT / "tests" / "fixtures" / "eligibility.json").read_text(encoding="utf-8"))
V2 = 1_800_000_000_000  # rules_v2_ms used by these tests
TODAY = date(2026, 12, 10)


def ctx(**kw):
    base = dict(today=TODAY, rules_v2_ms=V2, quality_cutoff_ms=V2, now_ms=V2 + 10_000,
                evidence_ids=set(), aggregators=[])
    base.update(kw)
    return Ctx(**base)


def item(**kw):
    """A valid pre-v2 item shaped like today's deals.js entries."""
    d = {"id": "u001", "country": "US", "cat": "event", "title": "T", "org": "O", "reward": "R",
         "end": "2026-12-31", "how": "H", "url": "https://example.com/rules", "created": V2 - 1}
    d.update(kw)
    return d


def new_item(**kw):
    """A post-v2 foreign item that satisfies every rule."""
    d = item(id="w20261211-01", cat="hackathon", country="US", open=["*"], mode="online",
             end="2027-01-20", created=V2 + 1, ko={"title": "제목", "how": "방법"})
    d.update(kw)
    return d


def fields(issues):
    return {i.field for i in issues}


class Eligibility(unittest.TestCase):
    def test_join_fixture(self):
        for case in FIXTURE["join"]:
            with self.subTest(case=case):
                self.assertEqual(can_join(case["item"], case["home"]), case["expect"])

    def test_tile_fixture(self):
        for case in FIXTURE["tile"]:
            with self.subTest(case=case):
                self.assertEqual(tile_of(case["cat"]), case["tile"])

    def test_iso_codes(self):
        self.assertEqual(len(hmrules.ISO_CODES), 249)
        self.assertTrue({"KR", "FR", "SS", "GL"} <= hmrules.ISO_CODES)
        self.assertFalse({"UK", "EU", "KO", "XK"} & hmrules.ISO_CODES)

    def test_constants(self):
        self.assertEqual(len(hmrules.CATS), 12)
        self.assertEqual([t for t, _ in hmrules.TILES],
                         ["event", "contest", "hackathon", "scholar", "edu", "conf", "exchange", "job", "life"])
        self.assertEqual(hmrules.TILE_NAMES_KO["life"], "생활 혜택")
        self.assertEqual(hmrules.TILE_NAMES_KO["exchange"], "교류·레지던시·봉사")


class Validation(unittest.TestCase):
    def test_old_item_has_no_errors(self):
        errors, _ = validate_item(item(), ctx())
        self.assertEqual(errors, [])

    def test_new_cat_needs_open_and_mode(self):
        errors, _ = validate_item(item(cat="hackathon"), ctx())
        self.assertIn("open", fields(errors))
        self.assertIn("mode", fields(errors))

    def test_valid_new_item_passes(self):
        errors, _ = validate_item(new_item(), ctx(evidence_ids={"w20261211-01"}))
        self.assertEqual(errors, [])

    def test_after_cutoff_rules(self):
        ev = {"w20261211-01"}
        cases = [
            ("open", new_item(open=None)),
            ("open", {k: v for k, v in new_item().items() if k != "open"}),
            ("open", new_item(open=[])),
            ("open", new_item(open="KR")),
            ("open", new_item(open=["kr"])),
            ("open", new_item(open=["GL"])),
            ("open", new_item(open=["*", "KR"])),
            ("except", new_item(open=["US", "KR"], **{"except": ["JP"]})),
            ("except", new_item(**{"except": ["*"]})),
            ("submit", new_item(submit=[])),
            ("submit", new_item(submit=["none", "photo"])),
            ("submit", new_item(submit=["Photo"])),
            ("mode", new_item(mode="Online")),
            ("apply_lang", new_item(apply_lang=["en"])),
            ("open", new_item(open=["US"])),
            ("ko", new_item(ko={"title": "제목"})),
            ("end", new_item(cat="job", end="")),
        ]
        for field, d in cases:
            with self.subTest(field=field, item={k: d.get(k) for k in ("open", "except", "submit", "mode", "apply_lang", "cat", "end", "ko")}):
                errors, _ = validate_item(d, ctx(evidence_ids=ev))
                self.assertIn(field, fields(errors))
        errors, _ = validate_item(new_item(open=["US"]), ctx(evidence_ids=ev))
        self.assertTrue(any("한국에서 참여할 수 없는" in e.msg for e in errors))
        errors, _ = validate_item(new_item(), ctx(evidence_ids=set()))
        self.assertIn("evidence", fields(errors))

    def test_open_end_allowed_for_edu_and_life(self):
        ev = {"w20261211-01"}
        for cat in ("edu", "free", "point", "coupon", "public"):
            with self.subTest(cat=cat):
                errors, _ = validate_item(new_item(cat=cat, end=""), ctx(evidence_ids=ev))
                self.assertNotIn("end", fields(errors))

    def test_korean_item_after_cutoff_needs_no_evidence(self):
        d = item(id="a20261211-01", country="KR", created=V2 + 1)
        errors, _ = validate_item(d, ctx())
        self.assertEqual(errors, [])

    def test_end_date_valid_everywhere(self):
        errors, _ = validate_item(item(end="2027-02-30"), ctx())
        self.assertIn("end", fields(errors))

    def test_id_must_be_a_nonempty_string(self):
        for bad in (123, "", None, "a b"):
            with self.subTest(id=bad):
                self.assertIn("id", fields(validate_item(item(id=bad), ctx())[0]))
        self.assertEqual(validate_item(item(id="w20261211-01"), ctx())[0], [])

    def test_country_must_be_iso_or_gl(self):
        self.assertEqual(validate_item(item(country="FR"), ctx())[0], [])
        self.assertIn("country", fields(validate_item(item(country="UK"), ctx())[0]))

    def test_never_raises(self):
        bad = {"id": "x1", "open": {}, "end": None, "created": "x", "ko": "문자", "country": 3,
               "title": None, "cat": "event"}
        errors, warnings = validate_item(bad, ctx())
        self.assertTrue(errors)
        self.assertIsInstance(warnings, list)
        for e in errors:
            self.assertIsInstance(e, hmrules.Issue)


class TileCounts(unittest.TestCase):
    def test_kr_tile_counts(self):
        deals = [
            item(id="k1", country="KR", cat="event", end="2026-12-20"),
            item(id="k2", country="KR", cat="free", end=""),
            item(id="u1", country="US", cat="event", end="2026-12-20"),                  # not KR-eligible
            item(id="g1", country="GL", cat="hackathon", open=["*"], end="2026-12-12"),   # ends in 2 days
            item(id="g2", country="US", cat="hackathon", open=["*"], end="2027-01-20"),
            item(id="k3", country="KR", cat="contest", end="2026-12-01"),                # expired
            item(id="k4", country="KR", cat="contest", end="2026-12-20", hidden=True),   # hidden
            item(id="k5", country="KR", cat="foo", end="2026-12-20"),                    # unknown cat
        ]
        c = kr_tile_counts(deals, TODAY)
        self.assertEqual(set(c), {t for t, _ in hmrules.TILES})
        self.assertEqual(c["event"], {"total": 1, "overseas": 0, "always": 0, "ending7": 0})
        self.assertEqual(c["life"], {"total": 1, "overseas": 0, "always": 1, "ending7": 0})
        self.assertEqual(c["hackathon"], {"total": 2, "overseas": 2, "always": 0, "ending7": 1})
        self.assertEqual(c["contest"]["total"], 0)


class Aggregators(unittest.TestCase):
    def test_aggregator_matching(self):
        entries = ["eventhouse.kr", "devpost.com/hackathons"]
        self.assertTrue(is_aggregator("https://www.eventhouse.kr/x", entries))
        self.assertTrue(is_aggregator("https://devpost.com/hackathons", entries))
        self.assertTrue(is_aggregator("https://devpost.com/hackathons?x=1", entries))
        self.assertTrue(is_aggregator("https://www.devpost.com/hackathons/", entries))
        self.assertFalse(is_aggregator("https://foo.devpost.com/", entries))
        self.assertFalse(is_aggregator("https://devpost.com/hackathons/foo", entries))
        self.assertFalse(is_aggregator("https://example.com/eventhouse.kr", entries))

    def test_aggregator_issue_in_validation(self):
        errors, _ = validate_item(item(url="https://www.eventhouse.kr/x"), ctx(aggregators=["eventhouse.kr"]))
        self.assertIn("url", fields(errors))


if __name__ == "__main__":
    unittest.main()
