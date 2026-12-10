#!/usr/bin/env python3
"""deals.js 검증·집계. 저장소 루트에서 `python3 tools/check.py` 로 실행한다.

오류가 있으면 종료 코드 1로 끝난다. 푸시 전에 반드시 통과시킬 것.
"""
import json
import re
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

COUNTRIES = {"KR", "US", "JP", "CN", "TW", "GB", "DE", "AU", "GL"}
CATS = {"event", "point", "free", "coupon", "contest", "public"}
LANGS = {"ko", "en", "ja", "de", "zh-CN", "zh-TW"}
REQUIRED = ("id", "country", "cat", "title", "org", "reward", "end", "how", "url", "created")

# 혜택 모음·경쟁 사이트. 후보를 찾는 데만 쓰고 url 로는 쓰지 않는다 (2026-12-10 사용자 지적).
AGGREGATORS = (
    "eventhouse.kr", "thinkyou.co.kr", "grnfutur.com", "conceptten10.github.io", "suto.co.kr",
    "yoill.com", "thinkcontest.com", "linkareer.com", "superookie.com",
    "giveowl.com", "contestbee.com", "sweepstakesradar.com", "online-sweepstakes.com",
    "ken-kaku.com", "kenshou.club", "yura2kensyou.com", "knshow.com", "koubo.jp", "note.com",
    "competitions-time.co.uk", "awesomefreebies.co.uk",
    "gewinnspiele-markt.de", "gewinnguide.de", "gewinnspiele-in-deutschland.de",
    "competitions.com.au", "ozbargain.com.au",
    "logodesign.cn", "seiguan.com", "zjmtcn.com", "meetguang.com",
    "bhuntr.com", "onelife.tw", "luckyohlulu.tw",
)
# 이 시각 이후에 넣은 항목은 모음 사이트 링크면 오류. 그 전 항목은 정리 대상으로 집계만 한다.
AGG_CUTOFF_MS = 0
# 이 시각 이후에 넣은 항목의 응모 안내(how, ko.how)가 다른 항목과 글자까지 같으면 경고한다.
# 막지는 않는다(2026-12-10 사용자 결정, work/collab-memo.md 안건 1).
QUALITY_CUTOFF_MS = 1796904000000  # 2026-12-10 21:00 KST


def is_aggregator(url):
    host = re.sub(r"^https?://", "", url).split("/")[0].lower()
    return any(host == a or host.endswith("." + a) for a in AGGREGATORS)

sys.stdout.reconfigure(errors="replace")  # Windows 콘솔(cp949)에 없는 문자가 있어도 멈추지 않게
path = Path(__file__).resolve().parent.parent / "deals.js"
src = path.read_text(encoding="utf-8")
errors = []

m = re.search(r'window\.DEALS_UPDATED="(\d{4}-\d\d-\d\d)";', src)
if not m:
    errors.append("window.DEALS_UPDATED 가 없거나 형식이 틀림 (YYYY-MM-DD)")
start = src.find("window.DEALS=")
if start < 0:
    sys.exit("window.DEALS= 를 찾지 못함")
body = src[start + len("window.DEALS="):].rstrip()
if not body.endswith(";"):
    errors.append("파일이 ';' 로 끝나지 않음")
try:
    deals = json.loads(body.rstrip(";"))
except json.JSONDecodeError as e:
    sys.exit(f"JSON 파싱 실패: {e}")

seen_ids, seen_keys = set(), set()
for d in deals:
    did = d.get("id", "?")
    for k in REQUIRED:
        if k not in d:
            errors.append(f"{did}: 필드 누락 {k}")
    if did in seen_ids:
        errors.append(f"{did}: id 중복")
    seen_ids.add(did)
    if d.get("country") not in COUNTRIES:
        errors.append(f"{did}: country 값 이상 {d.get('country')!r}")
    if d.get("cat") not in CATS:
        errors.append(f"{did}: cat 값 이상 {d.get('cat')!r}")
    if not re.fullmatch(r"(\d{4}-\d\d-\d\d)?", d.get("end", "")):
        errors.append(f"{did}: end 형식 이상 {d.get('end')!r}")
    url = d.get("url", "")
    if url and not url.startswith("https://"):
        errors.append(f"{did}: url 은 https:// 로 시작해야 링크가 걸림 ({url[:40]})")
    if url and is_aggregator(url):
        new_id = re.fullmatch(r"a(\d{8})-\d+", str(did))
        if (isinstance(d.get("created"), (int, float)) and d["created"] >= AGG_CUTOFF_MS) or (new_id and new_id.group(1) > "20261210"):
            errors.append(f"{did}: url 이 모음·경쟁 사이트임. 주최측 공식 페이지를 넣거나 항목을 빼야 함 ({url[:50]})")
    if not str(d.get("title", "")).strip() or not str(d.get("org", "")).strip():
        errors.append(f"{did}: title 또는 org 가 비어 있음")
    if not isinstance(d.get("created"), (int, float)):
        errors.append(f"{did}: created 는 숫자여야 함")
    for lang in LANGS & set(d):
        if not isinstance(d[lang], dict):
            errors.append(f"{did}: {lang} 는 객체여야 함")
    key = (d.get("org"), d.get("title"), d.get("reward"))
    if key in seen_keys:
        errors.append(f"{did}: 주최+제목+경품이 같은 항목이 이미 있음")
    seen_keys.add(key)

def _norm(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


def _hows(d):
    ko = d.get("ko") if isinstance(d.get("ko"), dict) else {}
    return {t for t in (_norm(d.get("how")), _norm(ko.get("how"))) if t}


how_ids = {}
for d in deals:
    for t in _hows(d):
        how_ids.setdefault(t, []).append(d.get("id", "?"))
warnings = []
for d in deals:
    if not (isinstance(d.get("created"), (int, float)) and d["created"] >= QUALITY_CUTOFF_MS):
        continue
    others = sorted({i for t in _hows(d) for i in how_ids[t] if i != d.get("id")})
    if others:
        warnings.append(f"{d.get('id', '?')}: 응모 안내가 다른 항목({', '.join(others[:3])}{' 외' if len(others) > 3 else ''})과 같음. 이 혜택의 대상·방법·횟수를 공식 규정대로 적어 주세요")

today = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")
active = [d for d in deals if d.get("end", "") == "" or d.get("end", "") >= today]
expired = len(deals) - len(active)
print(f"기준일 {m.group(1) if m else '?'} · 오늘(서울) {today}")
print(f"전체 {len(deals)}건 · 진행 중 {len(active)}건 · 마감 지남 {expired}건")
print("나라별:", dict(sorted(Counter(d["country"] for d in active).items(), key=lambda x: -x[1])))
print("분류별:", dict(sorted(Counter(d["cat"] for d in active).items(), key=lambda x: -x[1])))
soon = sum(1 for d in active if d["end"] and d["end"] <= (datetime.now(timezone(timedelta(hours=9))) + timedelta(days=3)).strftime("%Y-%m-%d"))
print(f"3일 내 마감 {soon}건 · 링크 없는 항목 {sum(1 for d in active if not d['url'])}건 · 경품 미기재 {sum(1 for d in active if not d['reward'])}건")
agg = [d for d in active if d["url"] and is_aggregator(d["url"])]
if agg:
    print(f"모음·경쟁 사이트로 연결되는 기존 항목 {len(agg)}건 (정리 필요):",
          dict(Counter(re.sub(r"^https://(www\.)?", "", d["url"]).split("/")[0] for d in agg).most_common()))
    if "--agg" in sys.argv:  # 남은 항목 목록: python tools/check.py --agg
        for d in sorted(agg, key=lambda d: d["end"] or "9999", reverse=True):
            print(f"  {d['id']}\t{d['end']}\t{d['country']}\t{d['org']}\t{d['title'][:40]}")
if warnings:
    print(f"\n경고 {len(warnings)}건 (올리는 것을 막지는 않음):")
    for w in warnings[:30]:
        print(" -", w)
if errors:
    print(f"\n오류 {len(errors)}건:")
    for e in errors[:50]:
        print(" -", e)
    sys.exit(1)
print("\n검증 통과")
