"""혜택모아 데이터 규칙 (설계 v1.3 6.1~6.3, 구현 계획 Task A1).

tools/check.py와 시험이 함께 쓴다. 화면(index.html의 HM 구역)도 같은 규칙을 따르며,
tests/fixtures/eligibility.json으로 두 쪽이 같은 답을 내는지 시험한다.
이 모듈은 import해도 아무것도 실행하지 않는다.
"""
from __future__ import annotations

import math
import re
from collections import namedtuple
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone

# ---- 분류와 칸 (설계 6.1) ----------------------------------------------------------------
CATS_OLD = ("event", "point", "free", "coupon", "contest", "public")
CATS_NEW = ("hackathon", "scholar", "edu", "conf", "exchange", "job")
CATS = ("event", "contest", "hackathon", "scholar", "edu", "conf", "exchange", "job",
        "free", "point", "coupon", "public")
TILES = (
    ("event", ("event",)),
    ("contest", ("contest",)),
    ("hackathon", ("hackathon",)),
    ("scholar", ("scholar",)),
    ("edu", ("edu",)),
    ("conf", ("conf",)),
    ("exchange", ("exchange",)),
    ("job", ("job",)),
    ("life", ("free", "point", "coupon", "public")),
)
TILE_NAMES_KO = {
    "event": "경품·응모", "contest": "공모전", "hackathon": "해커톤·챌린지", "scholar": "장학금·펠로십",
    "edu": "무료 교육·자격증", "conf": "행사·컨퍼런스", "exchange": "교류·레지던시·봉사", "job": "채용·인턴",
    "life": "생활 혜택",
}
_TILE_OF = {cat: tile for tile, cats in TILES for cat in cats}

# ---- 새 필드 값 (설계 6.2) ----------------------------------------------------------------
SUBMIT = ("photo", "writing", "video", "design", "idea", "code", "form", "survey", "sns", "none")
MODES = ("online", "onsite", "both")
HOMES = ("KR", "US", "JP", "CN", "TW", "GB", "DE", "AU")
LANGS = ("ko", "en", "ja", "de", "zh-CN", "zh-TW")
REQUIRED = ("id", "country", "cat", "title", "org", "reward", "end", "how", "url", "created")
# 마감일 없이("") 넣을 수 있는 분류. 새 분류 중에는 edu만 상시를 허용한다.
OPEN_END_CATS = ("edu", "free", "point", "coupon", "public")

# ISO 3166-1 alpha-2, 249개. Node Intl.DisplayNames(region)로 이름이 있는 코드에서
# 비국가 코드 15개와 폐지 코드 16개를 뺐다(계획 A1 Step 4).
ISO_CODES = frozenset((
    "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ "
    "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO "
    "FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE "
    "JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO "
    "MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW "
    "PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM "
    "TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split())

KST = timezone(timedelta(hours=9))
_CODE = re.compile(r"[A-Z]{2}")
_LANG = re.compile(r"[a-z]{2}")
_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
_ID = re.compile(r"[A-Za-z0-9_-]+")

Issue = namedtuple("Issue", "id field msg")


@dataclass
class Ctx:
    today: date
    rules_v2_ms: int
    quality_cutoff_ms: int
    now_ms: int
    evidence_ids: set = field(default_factory=set)
    aggregators: list = field(default_factory=list)


# ---- 참여 가능 (설계 6.3) -------------------------------------------------------------------
def _codes(v, allow_star):
    """형식이 맞는 나라 코드 목록이면 그 목록, 아니면 None. 비어 있는 목록도 None."""
    if not isinstance(v, list) or not v:
        return None
    for x in v:
        if not isinstance(x, str):
            return None
        if x == "*" and allow_star:
            continue
        if not _CODE.fullmatch(x):
            return None
    return list(v)


def open_of(d):
    """참여할 수 있는 거주 나라 목록. 형식이 틀리면 None."""
    if not isinstance(d, dict):
        return None
    v = d.get("open")
    if v is None:
        c = d.get("country")
        if c == "GL":
            return ["*"]
        return [c] if isinstance(c, str) and _CODE.fullmatch(c) else None
    return _codes(v, allow_star=True)


def _except_of(d):
    v = d.get("except")
    if v is None:
        return []
    return _codes(v, allow_star=False)


def can_join(d, home):
    """home(사는 나라 코드 또는 "all")에서 참여할 수 있는가. 예외를 던지지 않는다."""
    try:
        if home == "all":
            return True
        o = open_of(d)
        ex = _except_of(d) if isinstance(d, dict) else None
        if o is None or ex is None:
            return False
        if home in ex:
            return False
        return "*" in o or home in o
    except Exception:  # noqa: BLE001 - 규칙상 어떤 입력에도 예외를 내지 않는다
        return False


def tile_of(cat):
    return _TILE_OF.get(cat, "") if isinstance(cat, str) else ""


def kst_today(now: datetime | None = None) -> date:
    return (now or datetime.now(KST)).astimezone(KST).date()


def _parse_end(v):
    """(형식이 맞는가, 날짜 또는 None)."""
    if v == "":
        return True, None
    if not isinstance(v, str) or not _DATE.fullmatch(v):
        return False, None
    try:
        return True, date.fromisoformat(v)
    except ValueError:
        return False, None


# ---- 모음·경쟁 사이트 -----------------------------------------------------------------------
_URL = re.compile(r"^https?://([^/?#]+)([^?#]*)", re.I)


def _bare(host):
    return host[4:] if host.startswith("www.") else host


def is_aggregator(url, entries):
    """entries의 한 줄: 'host'는 그 호스트와 하위 도메인 전체, 'host/path'는 그 목록 페이지만 막는다."""
    m = _URL.match(url or "") if isinstance(url, str) else None
    if not m:
        return False
    host = m.group(1).lower().rsplit("@", 1)[-1].split(":")[0]
    path = (m.group(2) or "/").rstrip("/")
    for raw in entries:
        e = raw.strip().lower()
        if not e or e.startswith("#"):
            continue
        if "/" in e:
            eh, _, ep = e.partition("/")
            if _bare(host) == _bare(eh) and path == "/" + ep.rstrip("/"):
                return True
        elif host == e or host.endswith("." + e):
            return True
    return False


# ---- 항목 검사 -----------------------------------------------------------------------------
def _is_ms(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def validate_item(d, ctx: Ctx):
    """항목 하나를 검사해 (오류, 경고)를 돌려준다. 항목 사이의 비교(id 중복 등)는 check.py가 한다."""
    errors, warnings = [], []
    if not isinstance(d, dict):
        return [Issue("?", "item", "항목이 객체가 아님")], warnings
    did = d.get("id") if isinstance(d.get("id"), str) and d.get("id") else "?"

    def err(f, m):
        errors.append(Issue(did, f, m))

    for k in REQUIRED:
        if k not in d:
            err(k, "필드가 없음")
    if "id" in d and not (isinstance(d["id"], str) and _ID.fullmatch(d["id"])):
        err("id", f"값 이상 {d['id']!r} (영문·숫자·_·- 로 된 문자열)")
    for k in ("title", "org"):
        if k in d and not (isinstance(d[k], str) and d[k].strip()):
            err(k, "비어 있거나 문자열이 아님")
    for k in ("reward", "how", "url"):
        if k in d and not isinstance(d[k], str):
            err(k, "문자열이 아님")

    cat = d.get("cat")
    if "cat" in d and cat not in CATS:
        err("cat", f"값 이상 {cat!r}")
    country = d.get("country")
    if "country" in d and not (isinstance(country, str) and (country == "GL" or country in ISO_CODES)):
        err("country", f"값 이상 {country!r} (ISO 두 글자 대문자 또는 GL)")
    if "end" in d and not _parse_end(d["end"])[0]:
        err("end", f"날짜 형식 이상 {d['end']!r} (YYYY-MM-DD, 상시는 빈 문자열)")
    created = d.get("created")
    if "created" in d:
        if not _is_ms(created):
            err("created", "숫자가 아님")
        elif created < 1e12:
            err("created", "ms 단위가 아님")
        elif created > ctx.now_ms + 86_400_000:
            err("created", "미래 시각")
    url = d.get("url")
    if isinstance(url, str) and url:
        if not url.startswith("https://"):
            err("url", "https:// 로 시작해야 함")
        elif is_aggregator(url, ctx.aggregators):
            err("url", "모음·경쟁 사이트 주소임. 주최측 공식 페이지를 넣거나 항목을 빼야 함")
    for lang in LANGS:
        if lang in d and not isinstance(d[lang], dict):
            err(lang, "객체가 아님")

    # 새 필드 형식 (있으면 검사)
    has_open = d.get("open") is not None
    if has_open:
        o = _codes(d["open"], allow_star=True)
        if o is None or any(x != "*" and x not in ISO_CODES for x in o) or ("*" in o and len(o) > 1):
            err("open", f"형식 이상 {d['open']!r} (['*'] 또는 ISO 코드 목록, GL 불가)")
    if d.get("except") is not None:
        ex = _codes(d["except"], allow_star=False)
        if ex is None or any(x not in ISO_CODES for x in ex):
            err("except", f"형식 이상 {d['except']!r} (ISO 코드 목록)")
        elif open_of(d) != ["*"]:
            err("except", "except는 open이 ['*']일 때만 쓴다")
    if "submit" in d:
        s = d["submit"]
        if not (isinstance(s, list) and s and all(x in SUBMIT for x in s)) or ("none" in s and len(s) > 1):
            err("submit", f"형식 이상 {s!r}")
    if "mode" in d and d["mode"] not in MODES:
        err("mode", f"값 이상 {d['mode']!r} ({', '.join(MODES)})")
    if "apply_lang" in d:
        a = d["apply_lang"]
        if not (isinstance(a, str) and (a == "any" or _LANG.fullmatch(a))):
            err("apply_lang", f"값 이상 {a!r} (any 또는 두 글자 소문자)")
    if "who" in d and not (isinstance(d["who"], str) and d["who"].strip()):
        err("who", "비어 있거나 문자열이 아님")
    ko = d.get("ko")
    if isinstance(ko, dict) and "who" in ko and not isinstance(ko["who"], str):
        err("ko", "ko.who가 문자열이 아님")

    # 새 6칸은 open과 mode가 필수 (설계 6.2)
    if cat in CATS_NEW:
        if not has_open:
            err("open", "새 카테고리는 open을 직접 적어야 함")
        if "mode" not in d:
            err("mode", "새 카테고리는 mode를 적어야 함")

    # 설계 적용 이후 넣은 항목
    if _is_ms(created) and created >= ctx.rules_v2_ms:
        foreign = country != "KR"
        if foreign and not has_open:
            err("open", "해외 항목은 open을 직접 적어야 함")
        if not can_join(d, "KR"):
            err("open", "한국에서 참여할 수 없는 항목은 넣지 않음")
        if foreign:
            if not (isinstance(ko, dict) and isinstance(ko.get("title"), str) and ko["title"].strip()
                    and isinstance(ko.get("how"), str) and ko["how"].strip()):
                err("ko", "해외 항목은 ko.title과 ko.how가 필요함")
            if did not in ctx.evidence_ids:
                err("evidence", "참여 자격 근거(work/evidence)가 없음")
        if cat in CATS_NEW and cat not in OPEN_END_CATS and d.get("end") == "":
            err("end", "이 카테고리는 마감일이 필요함")
    return errors, warnings


def kr_tile_counts(deals, today: date):
    """칸마다 한국에서 참여할 수 있는 진행 중 항목 수. ending7은 마감까지 7일이 안 남은 것."""
    out = {t: {"total": 0, "overseas": 0, "always": 0, "ending7": 0} for t, _ in TILES}
    for d in deals:
        if not isinstance(d, dict) or d.get("hidden"):
            continue
        t = tile_of(d.get("cat"))
        if not t:
            continue
        ok, end = _parse_end(d.get("end", ""))
        if not ok or (end is not None and end < today):
            continue
        if not can_join(d, "KR"):
            continue
        c = out[t]
        c["total"] += 1
        if d.get("country") != "KR":
            c["overseas"] += 1
        if end is None:
            c["always"] += 1
        elif (end - today).days < 7:
            c["ending7"] += 1
    return out
