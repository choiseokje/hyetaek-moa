#!/usr/bin/env python3
"""deals.js 검증·집계. 저장소 루트에서 `python tools/check.py` 로 실행한다 (구현 계획 Task A2).

종료 코드가 전부다: 0이면 올려도 되고, 1이면 올리면 안 된다. 경고(WARN)는 종료 코드를 바꾸지 않는다.
출력(모두 표준 출력):
  첫 줄        RESULT: PASS | RESULT: FAIL (N errors) | RESULT: FAIL (gate)
  요약         기준일, 건수, 나라별, 분류별
  KR_TILES     한국 기준 9칸의 진행 중 항목 수 (JSON)
  GATE ...     --gate 일 때만
  WARN <id> <field>: ...
  ERROR <id> <field>: ...
  마지막 줄    검증 통과 | 오류 N건 | 공개 조건 미달 (n/6)
플래그: --file PATH, --today YYYY-MM-DD, --evidence DIR, --agg, --gate (모르는 플래그는 무시)
이 파일은 import해도 아무것도 실행하지 않는다.
"""
import json
import re
import sys
import time
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hmrules as R  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
# 이 시각 이후에 넣은 항목에 설계 v1.3 규칙(한국 참여 가능, 해외 항목의 open·ko·근거, 마감일)을 적용한다.
RULES_V2_MS = 1796990400000  # 2026-12-11 21:00 KST (자리값. 계획 A5에서 푸시 직전 시각으로 바꾼다)
# 이 시각 이후에 넣은 항목의 응모 안내(how, ko.how)가 다른 항목과 같으면 경고한다(협업메모 안건 1).
QUALITY_CUTOFF_MS = 1796904000000  # 2026-12-10 21:00 KST
NEW_TILES = R.CATS_NEW  # 새 6칸의 칸 키는 cat 값과 같다
GATE_MIN_ITEMS, GATE_MIN_TILES = 3, 4  # 사용자 결정 "가": 새 6칸 중 4칸 이상이 3건 이상

_ENVELOPE = re.compile(
    r'\A﻿?(?://[^\n]*\n)?window\.DEALS_UPDATED="([^"\n]*)";[ \t]*\nwindow\.DEALS=(\[.*\]);\s*\Z', re.S)
Issue = R.Issue


def parse_args(argv):
    o = {"file": ROOT / "deals.js", "today": None, "evidence": ROOT / "work" / "evidence",
         "now": None, "agg": False, "gate": False}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--file", "--today", "--evidence", "--now") and i + 1 < len(argv):
            o[a[2:]] = argv[i + 1]
            i += 2
            continue
        if a == "--agg":
            o["agg"] = True
        elif a == "--gate":
            o["gate"] = True
        i += 1
    return o


def _is_ms(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def load_deals(path):
    """(DEALS_UPDATED, 항목 목록, 오류)."""
    try:
        text = Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as e:
        return None, [], [Issue("-", "envelope", f"파일을 읽지 못함: {e}")]
    m = _ENVELOPE.match(text.replace("\r\n", "\n"))
    if not m:
        return None, [], [Issue("-", "envelope",
                                "파일 모양이 다름. 주석 한 줄, window.DEALS_UPDATED=\"YYYY-MM-DD\";, "
                                "window.DEALS=[ ... ]; 외의 내용이 있으면 안 됨")]
    errors = []
    updated = m.group(1)
    try:
        date.fromisoformat(updated)
    except ValueError:
        errors.append(Issue("-", "envelope", f"DEALS_UPDATED 날짜 이상 {updated!r}"))

    def reject(c):
        raise ValueError(f"{c} 값은 쓸 수 없음")

    try:
        deals = json.loads(m.group(2), parse_constant=reject)
    except ValueError as e:
        return updated, [], errors + [Issue("-", "envelope", f"JSON을 읽지 못함: {e}")]
    if not isinstance(deals, list):
        return updated, [], errors + [Issue("-", "envelope", "window.DEALS가 배열이 아님")]
    return updated, deals, errors


def load_evidence(folder):
    """(근거가 있는 id 집합, 오류). 폴더가 없으면 비어 있는 것으로 본다."""
    ids, errors = set(), []
    p = Path(folder)
    if not p.is_dir():
        return ids, errors
    for f in sorted(p.glob("*.jsonl")):
        try:
            lines = f.read_text(encoding="utf-8").splitlines()
        except (OSError, UnicodeDecodeError) as e:
            errors.append(Issue("-", "evidence", f"{f.name}을 읽지 못함: {e}"))
            continue
        for n, line in enumerate(lines, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except ValueError:
                errors.append(Issue("-", "evidence", f"{f.name}:{n} JSON이 아님"))
                continue
            ok = (isinstance(row, dict)
                  and all(isinstance(row.get(k), str) and row[k].strip() for k in ("id", "url", "quote", "checked", "by"))
                  and row["url"].startswith("https://")
                  and re.fullmatch(r"\d{4}-\d\d-\d\d", row["checked"]) is not None)
            if not ok:
                errors.append(Issue("-", "evidence", f"{f.name}:{n} 필드 이상 (id, url, quote, checked, by)"))
                continue
            ids.add(row["id"])
    return ids, errors


def load_aggregators(path):
    try:
        lines = Path(path).read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError) as e:
        return [], [Issue("-", "aggregators", f"{path}을 읽지 못함: {e}")]
    return [s.strip() for s in lines if s.strip() and not s.strip().startswith("#")], []


def repeated_how(deals):
    """기준 시각 이후 넣은 항목의 응모 안내가 다른 항목과 글자까지 같으면 경고."""
    def norm(s):
        return re.sub(r"\s+", " ", s).strip() if isinstance(s, str) else ""

    def hows(d):
        ko = d.get("ko") if isinstance(d.get("ko"), dict) else {}
        return {t for t in (norm(d.get("how")), norm(ko.get("how"))) if t}

    by_text = {}
    for d in deals:
        if isinstance(d, dict):
            for t in hows(d):
                by_text.setdefault(t, []).append(str(d.get("id", "?")))
    out = []
    for d in deals:
        if not (isinstance(d, dict) and _is_ms(d.get("created")) and d["created"] >= QUALITY_CUTOFF_MS):
            continue
        did = str(d.get("id", "?"))
        others = sorted({i for t in hows(d) for i in by_text[t] if i != did})
        if others:
            more = " 외" if len(others) > 3 else ""
            out.append(Issue(did, "how", f"응모 안내가 다른 항목({', '.join(others[:3])}{more})과 같음. "
                                         "이 혜택의 대상·방법·횟수를 공식 규정대로 적어 주세요"))
    return out


def cross_item(deals):
    """id 중복, 주최+제목+경품 중복."""
    errors, seen_ids, seen_keys = [], set(), set()
    for d in deals:
        if not isinstance(d, dict):
            continue
        did = d.get("id")
        if isinstance(did, str):
            if did in seen_ids:
                errors.append(Issue(did, "id", "id 중복"))
            seen_ids.add(did)
        key = (d.get("org"), d.get("title"), d.get("reward"))
        if all(isinstance(k, str) for k in key):
            if key in seen_keys:
                errors.append(Issue(did if isinstance(did, str) else "?", "dup", "주최+제목+경품이 같은 항목이 이미 있음"))
            seen_keys.add(key)
    return errors


def summary(deals, updated, today):
    items = [d for d in deals if isinstance(d, dict)]
    ends = [R._parse_end(d.get("end", "")) for d in items]
    active = [(d, e) for d, (ok, e) in zip(items, ends) if ok and (e is None or e >= today)]
    soon = sum(1 for _, e in active if e is not None and e <= today + timedelta(days=3))
    by_country = Counter(str(d.get("country")) for d, _ in active)
    by_cat = Counter(str(d.get("cat")) for d, _ in active)
    return [
        f"기준일 {updated or '?'} · 오늘(서울) {today.isoformat()}",
        f"전체 {len(deals)}건 · 진행 중 {len(active)}건 · 마감 지남 {len(items) - len(active)}건",
        "나라별: " + json.dumps(dict(by_country.most_common()), ensure_ascii=False),
        "분류별: " + json.dumps(dict(by_cat.most_common()), ensure_ascii=False),
        f"3일 내 마감 {soon}건 · 링크 없는 항목 {sum(1 for d, _ in active if not d.get('url'))}건"
        f" · 경품 미기재 {sum(1 for d, _ in active if not d.get('reward'))}건",
    ]


def main(argv):
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(errors="replace")  # Windows 콘솔(cp949)에 없는 문자가 있어도 멈추지 않게
        except (ValueError, OSError):
            pass
    o = parse_args(argv)
    try:
        today = date.fromisoformat(o["today"]) if o["today"] else R.kst_today()
    except ValueError:
        today = R.kst_today()
    now_ms = int(o["now"]) if o["now"] and str(o["now"]).isdigit() else int(time.time() * 1000)

    errors, warnings = [], []
    updated, deals, e = load_deals(o["file"])
    errors += e
    evidence_ids, e = load_evidence(o["evidence"])
    errors += e
    aggregators, e = load_aggregators(ROOT / "tools" / "aggregators.txt")
    errors += e
    ctx = R.Ctx(today=today, rules_v2_ms=RULES_V2_MS, quality_cutoff_ms=QUALITY_CUTOFF_MS, now_ms=now_ms,
                evidence_ids=evidence_ids, aggregators=aggregators)
    for d in deals:
        e, w = R.validate_item(d, ctx)
        errors += e
        warnings += w
    errors += cross_item(deals)
    warnings += repeated_how(deals)
    tiles = R.kr_tile_counts(deals, today)
    low = [f"{t} {c['total']}" for t, c in tiles.items() if c["total"] < GATE_MIN_ITEMS]
    if low:
        warnings.append(Issue("-", "tiles", ", ".join(low)))

    gate_lines, gate_ok, gate_n = [], True, 0
    if o["gate"]:
        for t in NEW_TILES:
            c = tiles[t]
            ok = c["total"] - c["ending7"] >= GATE_MIN_ITEMS
            gate_n += ok
            gate_lines.append(f"GATE {t} {'ok' if ok else 'short'} total={c['total']} overseas={c['overseas']} "
                              f"always={c['always']} ending7={c['ending7']}")
        gate_ok = gate_n >= GATE_MIN_TILES
        gate_lines.append(f"GATE result {'ok' if gate_ok else 'short'} ({gate_n}/{len(NEW_TILES)})")

    out = [f"RESULT: FAIL ({len(errors)} errors)" if errors else ("RESULT: PASS" if gate_ok else "RESULT: FAIL (gate)")]
    out += summary(deals, updated, today)
    out.append("KR_TILES " + json.dumps({t: c["total"] for t, c in tiles.items()}, separators=(",", ":")))
    out += gate_lines
    if o["agg"]:
        agg = [d for d in deals if isinstance(d, dict) and R.is_aggregator(d.get("url"), aggregators)]
        out.append(f"모음·경쟁 사이트로 연결되는 항목 {len(agg)}건")
        out += [f"AGG {d.get('id')}\t{d.get('end')}\t{d.get('country')}\t{d.get('org')}\t{str(d.get('title'))[:40]}"
                for d in agg]
    out += [f"WARN {w.id} {w.field}: {w.msg}" for w in warnings]
    out += [f"ERROR {x.id} {x.field}: {x.msg}" for x in errors[:200]]
    if len(errors) > 200:
        out.append(f"ERROR - more: 오류 {len(errors) - 200}건 더")
    if errors:
        out.append(f"오류 {len(errors)}건")
    elif not gate_ok:
        out.append(f"공개 조건 미달 ({gate_n}/{len(NEW_TILES)})")
    else:
        out.append("검증 통과")
    print("\n".join(out))
    return 0 if not errors and gate_ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
