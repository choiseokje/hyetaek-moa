# 전 세계 기회 확장 구현 계획

> **에이전트 작업자용:** 필수 하위 스킬 superpowers:subagent-driven-development(권장) 또는 superpowers:executing-plans로 작업 단위로 구현한다. 단계는 체크박스(`- [ ]`)로 추적한다.

**목적**　승인된 설계(v1.3)를 실제로 만들기 위한 작업 순서, 파일, 함수 이름, 시험과 확인 방법을 정한다. 구현하는 에이전트는 이 문서와 설계 문서만 보고 작업할 수 있어야 한다.

**최종 버전** v1.1　·　**최종 수정 일시** 2026-12-10 22:02 (KST)　·　**작성자** Claude Code

**최신 버전 의견 반영**　사용자 결정("1. 가 2. 직접 진행")에 따라 공개 조건을 "새 6칸 중 4칸 이상이 3건 이상"으로 바꾸고(A2·D3·C1), 진행 방식을 직접 진행으로 정했다. 협업메모 안건 번호를 2(계획)·3(첫 채우기)·4(공개)로 맞췄다.

| 주체 | 이 계획에서의 권한 |
| --- | --- |
| 사용자 · 최종 결정 | 계획을 승인하고, 새 화면 공개를 허락하며, Codex에게 첫 채우기를 맡긴다. |
| Claude Code · 문서 주체·구현 | A·C·D·E 부분을 구현하고 이 계획을 고친다. |
| Codex · 수집 | B 부분(첫 채우기)과 매일 수집을 한다. 의견은 협업메모에 남긴다. |

[문서 끝의 변경이력 보기 →](#변경이력)

**Goal:** 한국에 사는 친구가 "한국에서 참여할 수 있는 전 세계 무료 기회"를 9개 카테고리로 찾게 한다.

**Architecture:** 빌드 없는 정적 사이트를 그대로 키운다. "참여 가능" 판정은 파이썬(`tools/hmrules.py`, 검사용)과 자바스크립트(`index.html`의 순수 로직 구역 `HM`, 화면용) 두 곳에 같은 규칙으로 두고, 공통 예제 파일로 두 쪽이 같은 답을 내는지 시험한다. 데이터는 Codex가 채우고, 새 화면은 새 칸이 찬 뒤에 공개한다.

**Tech Stack:** HTML·CSS·JS 한 파일, Python 3.14 표준 라이브러리(`unittest`), Node 24 내장 기능(`node --test`, 전역 `WebSocket`)과 헤드리스 Chrome(DevTools Protocol). 새 패키지는 설치하지 않는다.

**Spec:** [docs/superpowers/specs/2026-12-10-global-opportunities-design.md](../specs/2026-12-10-global-opportunities-design.md) (v1.3)

## Global Constraints

- 빌드 단계가 없다. 화면은 `index.html` 한 파일, 데이터는 `deals.js` 한 파일이다. `npm install`과 `pip install`은 쓰지 않는다.
- localStorage 키 `hm.mine`, `hm.ctry`, `hm.lang`과 기존 항목 `id`는 바꾸지 않는다. 새 키는 `hm.v` 하나다(값 `"2"`). `hm.mine` 항목에 필드를 더하는 것은 된다.
- `deals.js`는 지금처럼 `deals.js?t=<숫자>`로 동적 로딩한다. 정적 `<script src>`로 바꾸지 않는다.
- 국기는 직접 그린 SVG다. 국기 이모지를 쓰지 않는다. 한국어 단어가 중간에서 끊기지 않게 한다(`word-break:keep-all`, 필요한 곳은 U+00A0).
- 첫 화면 제목은 `"한국에서 참여할 수 있는\n전 세계 기회, 한\u00a0곳에"`, 소개는 `"경품·공모전부터 장학금·교육·해외 인턴까지, 무료로 도전할 수 있는 것만 모았어요."`로 한다.
- 9칸의 순서, 이름, `cat` 값은 아래와 같다. 칸 이름은 설계 6.1의 긴 이름을 쓴다.

  | 순서 | 칸 키 | 화면 이름 | `cat` 값 |
  | --- | --- | --- | --- |
  | 1 | `event` | 경품·응모 | `event` |
  | 2 | `contest` | 공모전 | `contest` |
  | 3 | `hackathon` | 해커톤·챌린지 | `hackathon` |
  | 4 | `scholar` | 장학금·펠로십 | `scholar` |
  | 5 | `edu` | 무료 교육·자격증 | `edu` |
  | 6 | `conf` | 행사·컨퍼런스 | `conf` |
  | 7 | `exchange` | 교류·레지던시·봉사 | `exchange` |
  | 8 | `job` | 채용·인턴 | `job` |
  | 9 | `life` | 생활 혜택 | `free` `point` `coupon` `public` |

- 참여 가능 규칙(설계 6.3)은 아래 그대로다. `open`이 목록이 아니거나 형식이 틀리면 화면과 검사 모두 "참여 불가"로 본다(예외를 던지지 않는다).

  ```
  openOf(d)  = d.open 이 null/없음이 아니면 d.open
               아니면 d.country == "GL" 이면 ["*"]
               아니면 [d.country]
  canJoin(d, home): home == "all" → 참; home ∈ d.except → 거짓; "*" ∈ openOf(d) 또는 home ∈ openOf(d) → 참; 그 밖 → 거짓
  ```

- 사는 곳 선택지는 `KR US JP CN TW GB DE AU all` 순서다. `all`의 이름은 "거르지 않고 모두 보기"이고, `GL`은 선택지에 없다.
- 07:30~08:30(KST)에는 어떤 파일도 푸시하지 않는다. `git add -A`, 강제 푸시, `git reset --hard`는 쓰지 않는다.
- Claude Code는 `deals.js`를 고치지 않는다(첫 채우기와 매일 수집은 Codex).
- 실제 사이트(choiseokje.github.io)는 사용자 허락 없이 열지 않는다. 확인은 로컬에서 한다.
- 새로 쓰거나 고치는 문서는 사용자 문서 지침(첫 화면의 목적·버전·일시·작성자·의견 반영·역할표, 끝의 변경이력)을 따른다.

## Review Focus

시험이 따로 붙지 않으면 놓치기 쉬운데, 친구들이 실제로 겪을 가능성이 큰 다섯 가지다. 각 줄의 시험은 담당 작업에 넣어 두었다.

1. **예전에 고른 나라가 남아 있는 친구**: `hm.ctry`가 `all`, `GL`, `US`이거나 손상된 값으로 남아 있어도, 새 화면을 처음 열면 한국 기준 화면이 보여야 한다. → D2 `homeFrom` 시험, E2E "old hm.ctry resets once".
2. **마감이 지나 지워진 혜택에 응모·당첨 표시를 해 둔 친구**: 매일 정리로 `deals.js`에서 빠져도 내 응모함에 기록이 남고, 탭의 숫자와 목록이 맞아야 한다. → D5 스냅숏 시험.
3. **형식이 틀린 항목 하나**: `open: []`, `open: "KR"`, `open: {}`, `end: null` 같은 항목이 있으면 `check.py`는 id와 필드를 짚어 막고(추적 정보 없이), 화면은 나머지 항목을 정상으로 보여야 한다. → A1, A2, D1, D4 시험.
4. **탭 두 개를 연 친구**: 두 탭에서 각각 찜해도 둘 다 남아야 한다. → D5 병합 시험.
5. **새 화면 공개 전과 후**: 첫 채우기 항목이 옛 화면에 "기타"로 보이거나 개수가 어긋나면 안 된다. 새 화면도 모르는 `cat`은 어디에도 보이지 않아야 한다. → A3 임시 가림 시험, D2에서 새 화면 기준으로 바꾼 같은 시험.

---

## 작업 장소와 순서

- **공유 폴더**(`g:\내 드라이브\ai\혜택모아`)는 Codex의 매일 수집이 읽는 곳이다. 구현은 별도 복제본 `C:\Users\ChoiSeokJe\dev\hyetaek-moa`에서 하고, 푸시할 때마다 공유 폴더에서 `git pull --ff-only origin main`으로 맞춘다. 반쯤 고친 지침이나 검사 스크립트를 Codex가 읽는 일을 막기 위해서다.
- 복제본에서 커밋하기 전에는 `git pull --rebase origin main`으로 Codex의 커밋을 받는다(내 커밋만 다시 쌓이므로 안전하다).

```
A 준비 (Claude Code, 한 번에 푸시)  →  B 첫 채우기 (Codex)  →  C 점검 (Claude Code)  ─┐
              └──────────→  D 새 화면 (Claude Code, 로컬에서 동시에 진행) ──────────────┴→ D8 공개 → E 마무리
```

D는 A가 끝나면 바로 시작해도 된다. 다만 D8(공개)은 C가 끝나고 `check.py --gate`가 통과한 뒤에만 한다.

## 실행 명령 (모든 작업 공통)

| 무엇 | 명령 (복제본 루트에서) | 통과 기준 |
| --- | --- | --- |
| 파이썬 시험 | `python -m unittest discover -s tests -p "test_*.py"` | `OK`, 종료 코드 0 |
| JS 단위 시험 | `node --test tests/harness.test.mjs tests/pure.test.mjs tests/parity.test.mjs` | `fail 0` |
| 브라우저 시험 | `node --test tests/e2e/guard.test.mjs` (D부터는 `tests/e2e/*.test.mjs` 각각 나열) | `fail 0` |
| 데이터 검사 | `python tools/check.py` | 첫 줄 `RESULT: PASS`, 종료 코드 0 |

- `node --test tests/`처럼 폴더를 넘기면 Node 24(Windows)에서 실패한다(사전 조사에서 확인). 파일을 하나씩 넘긴다.
- 브라우저 시험은 Chrome을 찾지 못하면 건너뛴다(`skip`). 그 경우 결과 보고에 적는다.

---

## A. 준비 — 규칙과 문서 (Claude Code)

### Task A1: 규칙 모듈 `tools/hmrules.py`

**Files:**
- Create: `tools/hmrules.py`
- Create: `tests/fixtures/eligibility.json`
- Test: `tests/test_hmrules.py`

**Interfaces:**
- Produces (A2, A3, D1이 씀):
  - 상수 `CATS_OLD`, `CATS_NEW`, `CATS`(12개, 위 표 순서), `TILES`(`(칸 키, (cat, ...))` 9개), `TILE_NAMES_KO`(칸 키 → 화면 이름), `SUBMIT = ("photo","writing","video","design","idea","code","form","survey","sns","none")`, `MODES = ("online","onsite","both")`, `HOMES = ("KR","US","JP","CN","TW","GB","DE","AU")`, `ISO_CODES`(frozenset, 249개)
  - `open_of(d: dict) -> list[str] | None` — 형식이 틀리면 `None`
  - `can_join(d: dict, home: str) -> bool` — 예외를 던지지 않는다
  - `tile_of(cat) -> str` — 모르면 `""`
  - `kst_today(now: datetime | None = None) -> date`
  - `Issue = namedtuple("Issue", "id field msg")`
  - `validate_item(d, ctx: Ctx) -> tuple[list[Issue], list[Issue]]` — (오류, 경고)
  - `Ctx`(dataclass): `today: date`, `rules_v2_ms: int`, `quality_cutoff_ms: int`, `now_ms: int`, `evidence_ids: set[str]`, `aggregators: list[str]`
  - `is_aggregator(url: str, entries: list[str]) -> bool`
  - `kr_tile_counts(deals: list, today: date) -> dict[str, dict]` — 칸 키마다 `{"total", "overseas", "always", "ending7"}`

- [ ] **Step 1: 공통 예제 파일 만들기.** `tests/fixtures/eligibility.json`은 `{"join": [...], "tile": [...]}`이다. JS 쪽(D1)도 이 파일을 읽는다. `join` 항목은 `{"item": {...}, "home": "KR", "expect": true}` 형식이고 아래를 모두 넣는다.

  | item | home → 기대값 |
  | --- | --- |
  | `{"country":"US"}` | KR→false, US→true, all→true |
  | `{"country":"GL"}` | KR→true, JP→true |
  | `{"country":"GL","open":null}` | KR→true |
  | `{"country":"US","open":["*"]}` | KR→true |
  | `{"country":"US","open":["*"],"except":["KR"]}` | KR→false, JP→true, all→true |
  | `{"country":"GL","open":["US"]}` | KR→false, US→true |
  | `{"country":"DE","open":["KR"]}` | KR→true, DE→false |
  | `{"country":"KR"}` | KR→true, US→false |
  | `{"country":"US","open":[]}` | KR→false, US→false |
  | `{"country":"US","open":"KR"}` | KR→false |
  | `{"country":"US","open":{}}` | KR→false |
  | `{"country":"US","open":["kr"]}` | KR→false |
  | `{"country":"FR","open":["*"],"except":"KR"}` | KR→false (`except`가 목록이 아니면 참여 불가) |

  `tile` 항목: `event→event`, `contest→contest`, `hackathon`·`scholar`·`edu`·`conf`·`exchange`·`job`→자기 자신, `free`·`point`·`coupon`·`public`→`life`, `"foo"→""`, `""→""`.

- [ ] **Step 2: 실패하는 시험 쓰기.** `tests/test_hmrules.py`에 아래 시험을 쓴다(`sys.path`에 `tools/`를 넣고 `import hmrules`).
  - `test_join_fixture`: 모든 `join` 항목에서 `can_join(item, home) == expect`
  - `test_tile_fixture`
  - `test_iso_codes`: `len(ISO_CODES) == 249`, `{"KR","FR","SS","GL"} <= ISO_CODES`, `{"UK","EU","KO","XK"}`는 하나도 없음
  - `test_old_item_has_no_errors`: 지금 `deals.js`의 항목 모양(`created`가 기준 시각 이전, `cat:"event"`, `country:"US"`, `open` 없음) → 오류 0
  - `test_new_cat_needs_open_and_mode`: `cat:"hackathon"`에 `open`이 없으면 `Issue.field == "open"`, `mode`가 없으면 `"mode"` (작성 시각과 관계없이)
  - `test_after_cutoff_rules`: `created = rules_v2_ms + 1`인 항목에서 각각 오류 1개 이상이고 `field`가 맞는지 확인한다.
    - 외국 항목에 `open`이 없음 → `open`
    - `open: []`, `"KR"`, `["kr"]`, `["GL"]`, `["*","KR"]` → `open`
    - `except: ["KR"]`인데 `open: ["US"]` → `except`; `except: ["*"]` → `except`
    - `submit: []`, `["none","photo"]`, `["Photo"]` → `submit`
    - `mode: "Online"` → `mode`; `apply_lang: ["en"]` → `apply_lang`
    - `open: ["US"]`(한국 참여 불가) → `open`, 메시지에 "한국에서 참여할 수 없는"
    - 외국 항목에 `ko.how`가 없음 → `ko`
    - 외국 항목인데 `evidence_ids`에 id가 없음 → `evidence`
    - `cat:"job"`에 `end:""` → `end` (`cat:"edu"`와 생활 혜택 4종은 `end:""` 허용)
  - `test_end_date_valid_everywhere`: `end: "2027-02-30"` → `end` 오류(작성 시각과 관계없이)
  - `test_never_raises`: `open: {}`, `end: None`, `created: "x"`, `ko: "문자"`, `country: 3`, `title: None`인 항목 → 예외 없이 오류 목록만 돌려준다
  - `test_kr_tile_counts`: 칸마다 KR 참여 가능 항목만 센다. 마감이 지난 항목, `hidden: true`, 모르는 `cat`은 빼고, `overseas`는 `country != "KR"`인 것만 센다
  - `test_aggregator_matching`:
    - `eventhouse.kr` 항목은 `https://www.eventhouse.kr/x`를 막는다.
    - `devpost.com/hackathons` 항목은 `https://devpost.com/hackathons`와 `https://devpost.com/hackathons?x=1`을 막고, `https://foo.devpost.com/`와 `https://devpost.com/hackathons/foo`는 막지 않는다.
    - 규칙: `/`가 없는 항목은 호스트와 하위 도메인 전체를 막는다. `/`가 있는 항목은 호스트가 같고(앞의 `www.`는 무시) 경로가 정확히 같을 때만 막는다(목록 페이지만 막기).

- [ ] **Step 3: 실패 확인.** `python -m unittest tests.test_hmrules -v` → `ModuleNotFoundError: hmrules`

- [ ] **Step 4: `tools/hmrules.py` 구현.**
  - `ISO_CODES`는 다음 방법으로 만든 249개 코드를 문자열 상수로 박아 둔다. Node에서 `new Intl.DisplayNames(['en'],{type:'region',fallback:'none'})`로 AA~ZZ 중 이름이 있는 코드(280개)를 모은다. 거기서 비국가 코드 15개(`EU EZ UN QO XA XB XK ZZ AC CP DG EA IC TA CQ`)와 폐지 코드 16개(`AN BU CS DD DY FX HV NH RH SU TP UK VD YD YU ZR`)를 뺀다. 사전 조사에서 이 방법으로 정확히 249개가 나왔다.
  - 검사 규칙:
    - 모든 항목: `cat ∈ CATS`, `country ∈ ISO_CODES ∪ {"GL"}`, `end`는 `""` 또는 `date.fromisoformat`이 받아들이는 값.
    - `open`·`except`·`submit`·`mode`·`apply_lang`(`"any"` 또는 `^[a-z]{2}$`)·`who`(빈 문자열 아님)는 있으면 형식을 검사한다.
    - 새 6칸은 `open`과 `mode`가 필수다.
    - `created ≥ rules_v2_ms`인 항목은 위 Step 2의 추가 규칙을 모두 적용한다(한국 참여 가능, 외국 항목은 `open`·`ko.title`·`ko.how`·근거 필수, 날짜가 있는 6칸 중 `edu`를 뺀 5칸은 `end` 필수).
    - 파이썬 예약어 때문에 변수 이름으로 `open`, `except`를 쓰지 않는다.

- [ ] **Step 5: 통과 확인.** `python -m unittest tests.test_hmrules -v` → 모두 OK

- [ ] **Step 6: 커밋.** `git add tools/hmrules.py tests/test_hmrules.py tests/fixtures/eligibility.json` → `git commit -m "Add hmrules: eligibility, tiles and item validation shared by check.py"`

### Task A2: 검사 스크립트 `tools/check.py` 다시 쓰기

**Files:**
- Modify: `tools/check.py` (전체를 명령줄 래퍼로 다시 쓴다)
- Create: `tools/aggregators.txt`
- Create: `work/evidence/README.md`
- Create: `tests/fixtures/deals.2026-12-10.js` (구현 시점 `deals.js`의 사본)
- Test: `tests/test_check_cli.py`

**Interfaces:**
- Consumes: A1의 모든 것
- Produces:
  - `main(argv: list[str]) -> int`. `if __name__ == "__main__": sys.exit(main(sys.argv[1:]))`이므로 import해도 검사를 실행하지 않는다.
  - 플래그:
    - `--file PATH`: 검사할 `deals.js` 경로. 기본은 저장소의 `deals.js`.
    - `--today YYYY-MM-DD`: 오늘 날짜 고정(시험용).
    - `--agg`: 모음 사이트로 연결되는 항목 목록.
    - `--gate`: 공개 조건 검사.
    - `--evidence DIR`: 근거 폴더. 기본 `work/evidence`.
    - 모르는 플래그는 무시한다(`argparse`를 쓰지 않는다).
  - 출력 순서(모두 stdout, stderr에는 아무것도 쓰지 않는다):
    1. 첫 줄 `RESULT: PASS` 또는 `RESULT: FAIL (N errors)`
    2. 한국어 요약(기준일, 건수, 나라별, 분류별)
    3. `KR_TILES {"event":57,...}` 한 줄(9칸, JSON). D3 시험이 이 줄을 읽는다.
    4. `WARN <id> <field>: <메시지>` 줄들. 한국 기준 3건 미만인 칸은 한 줄로 모아 `WARN - tiles: hackathon 0, scholar 0, …`(설계 6.6)
    5. `ERROR <id> <field>: <메시지>` 줄들
    6. 마지막 줄 `검증 통과` 또는 `오류 N건`
  - 상수 `RULES_V2_MS`: A5에서 푸시하기 직전 시각(ms)으로 정한다. A2에서는 `1796990400000`(2026-12-11 21:00 KST)을 넣어 두고, 시험은 이 상수를 읽어 상대값으로 만든다. `QUALITY_CUTOFF_MS = 1796904000000`은 그대로 둔다.
  - `tools/aggregators.txt`: 한 줄에 하나(`#` 주석 허용). 처음 내용:
    - 지금 `AGGREGATORS` 33개
    - `SOURCES`에 있던 경쟁 사이트 10개: `wevity.com`, `sweepstakesbible.com`, `sweepstakesfanatics.com`, `chance.com`, `loquax.co.uk`, `theprizefinder.com`, `mystipendium.de`, `sparwelt.de`, `schnaeppchenfuchs.com`, `compaigns.com.au`
    - Task A4 Step 3의 "해외 기회 출처" 표에서 `모음`으로 표시한 사이트
  - `work/evidence/*.jsonl`: 한 줄에 `{"id","url","quote","checked":"YYYY-MM-DD","by"}`. `quote`는 공식 규정의 참여 자격 문장 원문이다. 형식이 틀린 줄은 `ERROR evidence`로 막는다. 폴더가 없으면 빈 것으로 본다.
  - `--gate`(사용자 결정 "가"): 새 6칸마다 한국 참여 가능 항목 중 `end == ""`이거나 `end ≥ 오늘 + 7일`인 것을 센다. 3건 이상인 칸이 **4칸 이상**이면 종료 코드 0이다. 칸마다 `GATE <칸키> ok|short total=.. overseas=.. always=.. ending7=..`를, 마지막에 `GATE result ok|short (n/6)`을 출력한다.

- [ ] **Step 1: 사본과 시험 만들기.** `deals.js`를 `tests/fixtures/deals.2026-12-10.js`로 복사한다. `tests/test_check_cli.py`는 `subprocess.run([sys.executable, "-X", "utf8", "tools/check.py", "--file", ..., "--today", "2026-12-10"])`으로 돌리고, 시험용 `deals.js`는 임시 폴더에 만든다.
  - `test_current_data_passes`: 사본 → 종료 0, 첫 줄 `RESULT: PASS`, stderr 빈 문자열, `Traceback` 없음, `KR_TILES` 줄의 JSON에서 `event == 57`, `contest == 21`, `life == 13`, 새 6칸 0 (2026-12-10 사본 기준. 구현 시점 사본이 다르면 그 사본으로 다시 센 값을 쓴다)
  - `test_malformed_items_named`: `country` 없음, `end: null`, `open: []`인 항목 3개 → 종료 1, `ERROR <id> country`, `ERROR <id> end`, `ERROR <id> open`이 각각 있고 `Traceback` 없음
  - `test_warning_keeps_exit_zero`: `created`가 `QUALITY_CUTOFF_MS` 이후이고 `how`가 다른 항목과 같은 항목 → 종료 0, 그 id의 `WARN` 줄 1개
  - `test_tile_warning`: 사본(새 6칸 0건) → 종료 0, `WARN - tiles:` 줄 1개에 새 6칸 이름이 모두 있음
  - `test_flags_dont_change_exit`: `--agg`, `--xyz` → 종료 코드가 플래그 없을 때와 같음
  - `test_gate`: 새 6칸 중 4칸에 `end`가 오늘+10일인 한국 참여 가능 항목 3개씩, 나머지 2칸은 0개 → `--gate` 종료 0, `GATE result ok (4/6)`. 3칸만 3개씩 → 종료 1, `GATE result short (3/6)`. 마감이 5일 남은 항목은 세지 않는다
  - `test_envelope`: 머리줄 앞에 아무 문장 한 줄, `NaN` 값, `window.DEALS=` 없음 → 각각 종료 1, `ERROR - envelope`
  - `test_aggregator_entry_blocks`: `url`이 `aggregators.txt` 항목과 맞음 → `ERROR <id> url`
  - `test_evidence_required_after_v2`: `created = RULES_V2_MS + 1`, `country:"US"`, `open:["*"]`, `ko`·`mode` 있음, 근거 없음 → `ERROR <id> evidence`. 같은 id로 `work/evidence/x.jsonl`(임시 폴더)에 줄을 넣으면 통과. 근거 폴더 위치는 `--evidence DIR` 플래그로 바꿀 수 있게 한다(기본 `work/evidence`).

- [ ] **Step 2: 실패 확인.** `python -m unittest tests.test_check_cli -v` → 출력 형식이 달라 실패한다.

- [ ] **Step 3: 구현.** `tools/check.py`는 `hmrules`를 import하는 얇은 명령줄 래퍼로 다시 쓴다.
  - 파일 겉모양 검사: 맨 위 주석 한 줄(있어도 되고 없어도 됨), `window.DEALS_UPDATED="YYYY-MM-DD";`, `window.DEALS=[` … `];` 외의 내용이 있으면 오류로 막는다. JSON은 `parse_constant`로 `NaN`·`Infinity`를 막는다.
  - `sys.stdout.reconfigure(errors="replace")`는 `main()` 안에서만 부른다.

- [ ] **Step 4: 통과 확인.** `python -m unittest discover -s tests -p "test_*.py"` → OK. 실제 데이터도 돌린다: `python tools/check.py` → 첫 줄 `RESULT: PASS`.

- [ ] **Step 5: 커밋.** `git add tools/check.py tools/aggregators.txt work/evidence/README.md tests/test_check_cli.py tests/fixtures/deals.2026-12-10.js` → `git commit -m "Rewrite check.py: v2 item rules, evidence, aggregator file, gate, stable output"`

### Task A3: 옛 화면 임시 가림과 브라우저 시험 틀

**Files:**
- Modify: `index.html:341` (`active()`)
- Create: `tests/e2e/cdp.mjs`, `tests/e2e/serve.mjs`, `tests/e2e/png.mjs` (사전 조사에서 10개 시험을 통과한 도구를 옮긴다. 원본 위치: `C:/Users/CHOISE~1/AppData/Local/Temp/claude/s/014349287394/scratchpad/wf1/poc-e2e/`. 원본이 없으면 아래 API대로 새로 만든다)
- Create: `tests/fixtures/deals.guard.js`
- Test: `tests/e2e/guard.test.mjs`

**Interfaces:**
- Produces (D의 모든 브라우저 시험이 씀):
  - `serve(root, { overrides }) -> Promise<{ url, close }>`: 127.0.0.1의 아무 포트. `overrides`는 `{ "/deals.js": 대체파일경로 }`이고, 쿼리(`?t=`)는 무시하고 경로로 맞춘다.
  - `launch({ profileRoot }) -> Promise<Browser>`: 헤드리스 Chrome(없으면 Edge), 새 `--user-data-dir`. `browser.newPage({ width, height, mobile, tz, colorScheme, freezeAt, storage, blockUrls }) -> Page`, `browser.close()`(프로세스 트리 종료, 프로필 삭제)
  - `Page`: `goto(url)`, `evaluate(expr)`, `waitFor(predicateExpr, ms)`, `click(selector)`, `screenshot(path, { fullPage })`, `exceptions`(페이지에서 난 예외 목록)
  - `freezeAt`는 첫 스크립트보다 먼저 `Date`를 고정한다(`Page.addScriptToEvaluateOnNewDocument`). `storage`는 첫 스크립트보다 먼저 localStorage를 채운다.

- [ ] **Step 1: 시험 쓰기.** `tests/fixtures/deals.guard.js`에는 옛 분류 항목 3개(`KR`/`event`, `KR`/`contest`, `GL`/`free`)와 새 분류 항목 2개(`GL`/`hackathon`, `GL`/`scholar`, `open:["*"]`, `mode:"online"`)를 넣는다. 모든 `end`는 고정 날짜(2026-12-10) + 10일이다. `guard.test.mjs`:
  - `"new categories are hidden on the old screen"`: 사는 곳 KR, 날짜 고정 → 카드 3장. 어떤 카드의 분류 표시도 `기타`가 아님. "전체" 칩 숫자 3, `#sAll` 3.

- [ ] **Step 2: 실패 확인.** 지금 화면에서는 카드 5장, 분류에 `기타`가 보여 실패한다.

- [ ] **Step 3: 한 줄 고치기.** `active()`에 `&&CATS.some(c=>c[0]!=="all"&&c[0]===d.cat)`을 더한다.

- [ ] **Step 4: 통과 확인.** `node --test tests/e2e/guard.test.mjs` → `fail 0`

- [ ] **Step 5: 커밋.** `git add index.html tests/e2e tests/fixtures/deals.guard.js` → `git commit -m "Hide unknown categories on the current screen until the new screen ships"`

### Task A4: Codex용 문서 — 매일 수집 v2, 첫 채우기 지시서, 안내

**Files:**
- Modify: `DAILY_COLLECT.md` (v2.0)
- Create: `work/global-seed/TASK.md`
- Modify: `AGENTS.md`, `CLAUDE.md` (3·5번 머리에 "설계 적용 중" 안내, `check.py` 사용법)
- Modify: `work/collab-memo.md` (안건 2 열기)
- Test: `tests/test_docs.py`

**Interfaces:**
- Consumes: A2의 `RULES_V2_MS`, 근거 파일 형식, `--gate`, `aggregators.txt`

- [ ] **Step 1: 문서 일관성 시험 쓰기.** `tests/test_docs.py`:
  - `test_categories_listed`: `hmrules.CATS`의 12개 값이 `DAILY_COLLECT.md`와 `work/global-seed/TASK.md`에 모두 나온다.
  - `test_old_caps_gone`: `DAILY_COLLECT.md`에 "나라당 최대 5건"이 없다.
  - `test_tile_names`: `TILE_NAMES_KO`의 9개 이름이 `DAILY_COLLECT.md`에 나온다.
  - `test_headers`: 세 문서 모두 `**최종 버전**`이 있고, 마지막 표 행의 버전이 첫 화면 버전과 같다.

- [ ] **Step 2: `DAILY_COLLECT.md` v2.0으로 고치기** (설계 6.7, 협업메모 안건 1을 반영).
  - 범위:
    - 한 번에 최대 25건. 그중 한국 주최는 최대 10건이고, 나머지는 한국에서 참여할 수 있는 해외 기회로 채운다. `cat`마다 최대 5건이고, "나라당 5건"은 없앤다.
    - 한국 거주자가 참여할 수 없는 해외 항목은 종류와 관계없이 새로 모으지 않는다.
  - 필드: `open`·`except`·`submit`·`apply_lang`·`mode`·`who`·`ko.who`의 형식(설계 6.2). 새 6칸은 `open`·`mode`가 필수다. "참여 가능"의 뜻은 한국에 사는 한국 국적자가 지원할 수 있는 것이다. 그 나라 취업 자격이 이미 있어야 하는 채용은 넣지 않는다.
  - 근거: 해외 항목마다 `work/evidence/YYYY-MM.jsonl`에 한 줄을 남긴다(자격 문장 원문 인용). 근거 파일도 함께 커밋한다(`git add deals.js work/evidence/YYYY-MM.jsonl tools/aggregators.txt`).
  - 시작 점검: 아래 중 하나라도 해당하면 수집하지 말고 보고한 뒤 멈춘다.
    - `.git/index.lock` 있음
    - `deals.js`에 커밋 안 된 변경
    - `git status -sb`가 `ahead`
  - 푸시가 거절되면 `git pull --rebase origin main`을 한 번 하고 다시 푸시한다. 충돌이 나면 `git rebase --abort`를 하고 보고한다. 강제 푸시는 쓰지 않는다.
  - 검사: `check.py`의 첫 줄이 `RESULT: PASS`일 때만 올린다. `WARN` 줄은 보고에 적는다.
  - 출처 메모: Task A4 Step 3의 "해외 기회 출처" 표를 옮긴다.
  - 기존 v1.3의 기록 기준(누가·무엇을·받는 것·한국 날짜 마감·응모 페이지 링크)은 그대로 둔다.

- [ ] **Step 3: `work/global-seed/TASK.md` 쓰기** (link-fix 지시서와 같은 구성: 목적·역할·배경·항목마다 할 일·하지 말 것·기록과 커밋·완료·보고·변경이력).
  - 목표: 새 6칸마다 한국 참여 가능 항목 5건 이상, 모두 30건 이상. 모자라면 채우지 말고 적은 대로 보고한다.
  - 항목 조건:
    - `end`는 첫 채우기 날짜 + 10일 이후여야 한다. `edu`만 상시(`""`)를 허용한다.
    - 공식 페이지에서 자격·마감을 확인하고, 근거 한 줄을 `work/evidence/seed.jsonl`에 남긴다.
  - id는 `w` + YYYYMMDD + `-` + 두 자리 번호다(매일 수집의 `a…`와 겹치지 않게).
  - 진행 방식:
    - 후보는 `work/global-seed/candidates.json`에 모은다.
    - 10건 정도 모일 때마다 짧게 합친다: `deals.js`에 붙이기 → `check.py` → 커밋·푸시. `deals.js`를 오래 고친 채로 두지 않는다.
    - 07:30~08:30에는 아무것도 하지 않는다.
    - 커밋 메시지는 `Global seed: +N (hackathon a, scholar b, edu c, conf d, exchange e, job f)`
  - 해외 기회 출처(2026-12-10 조사, 공식 페이지를 직접 열어 확인한 것만):

    | 칸 | 찾는 곳 (종류) | 주의 |
    | --- | --- | --- |
    | hackathon | `drivendata.org/competitions`(주최 플랫폼, 규정이 읽힘), Devpost 목록 API(마감만 보임) | Devpost·Kaggle 규정 페이지는 자동 접속이 막혀 자격을 확인할 수 없다. 확인 못 하면 넣지 않는다. "제재 대상국이 아닌 나라의 거주자" 조항은 한국 참여 가능이다 |
    | scholar | EACEA 에라스무스 문두스 목록과 각 프로그램 공식 사이트(공식 기관), `kosaf.go.kr` | 국적 제한이 PDF에만 있는 경우가 많다. 블로그의 마감일은 틀린 경우가 있다(15 Dec vs 실제 8 Jan) |
    | edu | `kmooc.kr`, `elementsofai.com`(공식) | 강좌는 무료인데 수료증이 유료인 경우가 많다(Coursera, edX, Building AI €50). 공식 페이지에 "수료증 무료" 문구가 있어야 넣는다 |
    | conf | `fosdem.org`, `sciforum.net`(주최 플랫폼) | 무료 행사는 있지만 여비 지원은 드물다. 수상한 학회 목록 사이트가 많다 |
    | exchange | 각 레지던시 공식 페이지(찾을 때 `on-the-move.org` 같은 모음 사이트 이용), `kov.koica.go.kr`·`mofa.go.kr` 공지 | 지역 제한(스코틀랜드 거주자와 짝 등)과 참가비가 숨어 있다. 한국 정부 교류·봉사는 1~3월에 다시 확인한다 |
    | job | 국제기구 인턴 프로그램 공식 페이지(`greenclimate.fund`, `worldbank.org`, `adb.org`) | 채용 포털(Oracle·Taleo)은 자동으로 읽을 수 없다. 모집은 대부분 1~3월이다. 자격이 "한국에서 일할 법적 자격"이면 한국 참여 가능이다 |

    - 잘 된 검색어: `"<프로그램 이름> 2027 application deadline"`, `"open call 2027 deadline 31 December 2026"`, `"2027학년도 … 신청기간"`. 검색 범위는 공식 도메인으로 좁힌다.
    - 마감 시각은 공식 페이지에 적힌 시간대 그대로 근거에 남기고, `end`는 한국 날짜로 바꿔 쓴다.
    - 모음 사이트(`tools/aggregators.txt`에 더함): `opportunitiesforyouth.org`, `opportunitiescorners.com`, `opportunitiesforafricans.com`, `opportunitiesinfo.com`, `opportunityinside.com`, `opportunitiesfeed.com`, `oyaop.com`, `for9a.com`, `internshala.com`, `ilmkidunya.com`, `studyabroad.pk`, `scholarshipscentral.com`, `globalscholarships.com`, `scholarshipsads.com`, `scholarshipunion.com`, `scholarshiptab.com`, `scholarshipscorner.website`, `brightscholarship.com`, `scholyhub.com`, `icanstudent.com`, `applykite.com`, `globaladmissions.com`, `daadscholarship.com`, `erasmuscatalogue.com`, `indiascholarships.in`, `impactpool.org`, `unjobnet.org`, `untalent.org`, `inthiswork.com`, `heysuccess.com`, `unvacancies.org`, `on-the-move.org`, `artistcommunities.org`, `fundsforngos.org`, `conferencealerts.co.in`, `conferenceineurope.org`, `euagenda.eu`, `theteams.kr`, `studygov.kr`, `mlh.com/seasons/2027/events`(목록 페이지만)
  - 완료: `python tools/check.py --gate`의 결과를 보고에 붙인다. 협업메모 안건 3의 상태를 "의견 대기 · 다음 담당: Claude Code"로 바꾼다.

- [ ] **Step 4: `AGENTS.md`, `CLAUDE.md`, 협업메모.**
  - `AGENTS.md`에 "첫 채우기 요청은 `work/global-seed/TASK.md`"를 넣는다. `AGG_CUTOFF_MS` 문장은 `tools/aggregators.txt`(Codex가 줄을 더할 수 있음)로 바꾼다.
  - `CLAUDE.md` 3·5번 머리에 한 줄을 넣는다: "2026-12-11부터 설계(링크)를 적용하는 중이다. 수집 규칙은 DAILY_COLLECT.md v2가 우선한다." 전면 수정은 E에서 한다.
  - 협업메모에 안건 3 "새 6칸 첫 채우기"를 연다. 상태 "결정 대기 · 다음 담당: 사용자(Codex에게 TASK 전달)".

- [ ] **Step 5: 통과 확인.** `python -m unittest discover -s tests -p "test_*.py"` → OK

- [ ] **Step 6: 커밋.** `git add DAILY_COLLECT.md work/global-seed/TASK.md AGENTS.md CLAUDE.md work/collab-memo.md tests/test_docs.py` → `git commit -m "Daily collection v2 and global seed task for the new categories"`

### Task A5: 검증·푸시·공유 폴더 맞추기

- [ ] **Step 1:** 지금 시각이 07:30~08:30이 아닌지 확인한다. `RULES_V2_MS`를 지금 시각(ms)으로 바꾸고 `tools/check.py` 변경을 같은 커밋에 넣는다(`git commit --amend`는 쓰지 않고 새 커밋으로).
- [ ] **Step 2:** 모든 시험을 돌린다(파이썬, JS 단위, `guard.test.mjs`) → 모두 통과. `python tools/check.py` → `RESULT: PASS`.
- [ ] **Step 3:** `git pull --rebase origin main` → `git -c push.negotiate=true push origin main`
- [ ] **Step 4:** 공유 폴더에서 `git pull --ff-only origin main`을 한다. `git status -sb`가 `## main...origin/main`인지 확인한다.
- [ ] **Step 5:** 사용자에게 Codex 전달 문구를 준다("협업메모 안건 3과 `work/global-seed/TASK.md`를 읽고 첫 채우기를 해 줘"). 결정은 협업메모 안건 3에 사용자 대신 적는다.

---

## B. 첫 채우기 (Codex — 사용자가 Codex에게 맡김)

### Task B1: 새 6칸 첫 채우기

- [ ] `work/global-seed/TASK.md`대로 한다. 끝나면 `python tools/check.py --gate` 결과와 칸별 건수를 협업메모 안건 3에 남긴다.
- 확인 기준: `--gate`가 종료 0(4칸 이상 충족)이거나, 모자란 칸과 이유가 보고돼 있다.

## C. 점검 (Claude Code)

### Task C1: 첫 채우기 전수 점검

- [ ] **Step 1:** `git log`에서 첫 채우기 커밋을 찾고, 그 커밋들에서 더해진 `w…` 항목 전부(표본이 아니라 전부)를 목록으로 만든다.
- [ ] **Step 2:** 항목마다 근거(`work/evidence/seed.jsonl`)의 `url`을 열어 `quote`가 실제로 있는지 확인한다. 그다음 세 가지를 판정한다.
  - 한국에 사는 한국 국적자가 지원할 수 있는가
  - 마감일(한국 날짜)이 맞는가
  - 링크가 응모 페이지인가

  페이지 읽기는 웹 조회 에이전트에 맡겨도 된다. 사이트가 막아 둔 것은 우회하지 않고 "확인 불가"로 둔다.
- [ ] **Step 3:** 판정을 협업메모 안건 3에 표로 남긴다(id, 세 판정, 근거). 틀린 항목은 Codex에게 고치거나 빼 달라고 안건에 적는다("다음 담당: Codex").
- [ ] **Step 4:** Codex가 반영한 뒤 `python tools/check.py --gate`를 다시 돌린다. 종료 0(4칸 이상 충족)이면 안건 3을 "완료"로 옮긴다. 첫 채우기와 매일 수집을 세 번 더 거쳐도 4칸이 안 되면 사용자에게 알리고 기다린다.

## D. 새 화면 (Claude Code — A 뒤에 시작, 공개는 C 뒤)

화면 참고:
- 시안 C: `docs/superpowers/specs/2026-12-10-first-screen-mockups.html`
- 사전 조사 시제품: 줄형 `scratchpad/wf1/ui-rows/`, 티켓형 `scratchpad/wf1/ui-tickets/`

**목록 모양은 줄형으로 정한다.** 사용자가 고른 시안 C가 줄 목록이고, 휴대폰 첫 화면에 3건 이상 보이기 때문이다(티켓형은 1건). 줄을 누르면 그 자리에서 펼쳐져 칸별 정보와 버튼이 보인다.

### Task D1: 순수 로직 구역 `HM`

**Files:**
- Modify: `index.html` (인라인 스크립트 안에 `/*@pure:start*/ … /*@pure:end*/` 구역을 더한다. 기존 `pd`, `dleft`는 이 구역의 것을 쓴다)
- Create: `tests/harness.mjs`, `tests/harness.test.mjs` (사전 조사에서 28개 시험을 통과한 도구. 원본: `scratchpad/wf1/poc-unit/내 드라이브/혜택모아/tests/`)
- Test: `tests/pure.test.mjs`, `tests/parity.test.mjs`

**Interfaces:**
- Produces (D2~D6이 씀). 구역은 `const HM = { … }` 하나만 정의하고, 구역 안에서는 `Date.now()`, `new Date()`(인수 없음), `Math.random`, DOM을 쓰지 않는다.
  - `HM.pd(s) -> Date|null`
  - `HM.dleft(d, today: Date) -> number|null`
  - `HM.openOf(d) -> string[]|null`
  - `HM.canJoin(d, home) -> boolean`
  - `HM.tileOf(cat) -> string`
  - `HM.TILES`: `[[칸키, [cat...]], ...]` 9개
  - `HM.byDue(today) -> (a, b) => number`: 마감 가까운 순, 상시는 맨 뒤, 같으면 `created`가 큰 것 먼저
  - `HM.homeFrom({ stored, v, guess, lang }) -> { home, reset }`
    - `v !== "2"`이거나 `stored`가 `HOMES ∪ {"all"}`에 없으면 `reset: true`
    - `reset`일 때 `home`은 `guess`가 `HOMES`에 있으면 `guess`, 아니면 `lang`이 `ko`로 시작하면 `"KR"`, 아니면 `"all"`
    - `reset`이 아니면 `home = stored`
  - `HM.mergeMine(a, b) -> object`: id별로 합치되 `at`이 큰 쪽을 남긴다. 값이 객체가 아닌 항목은 버린다.
  - `HM.snap(d) -> { t, o, u, e }`: 제목(한국어 우선), 주최, 링크, 마감
  - `HM.dueText(end, today, lang) -> string`: 올해가 아니면 연도를 붙인다(`2027년 1월 15일까지`)

- [ ] **Step 1: 시험 쓰기.**
  - `tests/parity.test.mjs`: `tests/fixtures/eligibility.json`의 모든 `join`·`tile` 항목에서 `HM.canJoin`·`HM.tileOf`가 기대값과 같다(파이썬과 같은 파일).
  - `tests/pure.test.mjs`:
    - `homeFrom`의 다음 경우:

      | 입력 | 결과 |
      | --- | --- |
      | `{stored:null, v:null, guess:"KR", lang:"ko-KR"}` | `{home:"KR", reset:true}` |
      | `{stored:"all", v:null, guess:"KR"}` | `{home:"KR", reset:true}` |
      | `{stored:"GL", v:"2", guess:"KR"}` | `{home:"KR", reset:true}` |
      | `{stored:"constructor", v:"2", guess:"all", lang:"ko"}` | `{home:"KR", reset:true}` |
      | `{stored:"all", v:"2", guess:"KR"}` | `{home:"all", reset:false}` |
      | `{stored:"JP", v:"2", guess:"KR"}` | `{home:"JP", reset:false}` |
      | `{stored:null, v:null, guess:"all", lang:"en-US"}` | `{home:"all", reset:true}` |

    - `mergeMine({a:{saved:true,at:1}}, {a:{done:true,at:2}, b:{saved:true,at:1}, c:null})` → `{a:{done:true,at:2}, b:{saved:true,at:1}}`
    - `byDue`: `end` `["", "2026-12-20", "2026-12-12"]` → 순서 `12-12`, `12-20`, `""`
    - `dueText("2027-01-15", 2026-12-10, "ko")` → `"2027년 1월 15일까지"`, `dueText("2026-12-31", …)` → `"12월 31일까지"`

- [ ] **Step 2: 실패 확인.** `node --test tests/harness.test.mjs tests/pure.test.mjs tests/parity.test.mjs` → 구역이 없어서 실패한다.
- [ ] **Step 3: 구현.** 구역을 인라인 스크립트 맨 앞(`const I={` 앞)에 둔다. `today()`는 구역 밖에 그대로 두고 `HM.dleft(d, today())`처럼 넘긴다.
- [ ] **Step 4: 통과 확인.** 위 명령 → `fail 0`. `node --test tests/e2e/guard.test.mjs`도 통과해야 한다(옛 화면이 깨지지 않음).
- [ ] **Step 5: 커밋.** `git commit -m "Add the pure HM section and parity tests with check.py rules"`

### Task D2: 머리 부분·사는 곳·메뉴 정리

**Files:**
- Modify: `index.html`
  - 머리(로고, 언어, `select#home`), 제목·소개
  - `.navl` 2칸, 메뉴 2개
  - `route()`
  - 지울 것: `SOURCES`, `#v-sources`, `#srcs`, AI·제보 코드와 스타일(`renderAi`, `normAi`, `runAi`, `sample`, `.aibox`, `.form`, 관련 `I` 키), 통계 상자 4개, `#sort`, `#hideDone`, `#ctryChips`, `#chips`, `CATS`(D3의 `HM.TILES`로 대체)
- Test: `tests/e2e/home.test.mjs`

**Interfaces:**
- Consumes: `HM.homeFrom`
- Produces: 전역 상태 `home`(사는 곳). 바뀌면 `store.set("hm.ctry", home)` 하고 `render()`.

- [ ] **Step 1: 시험 쓰기** (`tests/e2e/home.test.mjs`, 시간대 Asia/Seoul, 날짜 고정):
  - `"first visit in Seoul gets 한국"`: 저장값 없음 → `#home`의 값 `KR`. localStorage `hm.v == "2"`, `hm.ctry == "KR"`
  - `"old hm.ctry resets once"`: `hm.ctry` `all`·`GL`·`US`·`constructor`를 각각 넣고 `hm.v` 없음 → 첫 로드에서 `KR`. 그다음 "거르지 않고 모두 보기"를 고르고 새로 고침 → `all` 유지
  - `"#sources lands on #all"`: `/#sources`로 열면 `location.hash == "#all"`, `history.length`가 늘지 않음. `/#constructor`, `/#__proto__`, `/#mine/`도 예외 0개(`page.exceptions`)
  - `"two tabs only"`: 메뉴 링크가 `#all`, `#mine` 2개. 390 너비에서 아래 메뉴의 `grid-template-columns`가 2칸
  - `"hero copy"`: 한국어 화면의 `h1` 텍스트가 Global Constraints의 제목과 같다(`\n`은 줄바꿈, U+00A0 포함)
- [ ] **Step 2: 실패 확인** → 실패
- [ ] **Step 3: 구현.**
  - 해시와 저장값은 `Object.hasOwn`이나 배열 `includes`로만 찾는다(`__proto__` 같은 값 방지).
  - `#sources`와 모르는 해시는 `history.replaceState(null, "", "#all")`로 바꾼다.
  - `guessCountry()`는 그대로 쓰고, `homeFrom`에 `guess`로 넘긴다.
- [ ] **Step 4: 통과 확인** → `fail 0`. `guard.test.mjs`는 새 화면 기준으로 고친다: 모르는 `cat` 항목은 타일 숫자와 목록 어디에도 없고, 첫 화면의 줄 수와 칸 숫자의 합이 맞는다(새 화면의 `active()`에도 같은 허용 목록을 둔다).
- [ ] **Step 5: 커밋** `git commit -m "New header: home country picker with one-time reset, two tabs, no sources tab"`

### Task D3: 9칸과 칸 화면

**Files:**
- Modify: `index.html` (타일 영역 `#tiles`, 칸 키 해시 `#c-<칸키>`, 생활 혜택 하위 칩 `#subs`, 불러오는 중 표시)
- Test: `tests/e2e/tiles.test.mjs`, `tests/fixtures/deals.tiles.js`

**Interfaces:**
- Consumes: `HM.TILES`, `HM.tileOf`, `HM.canJoin`, `home`
- Produces: 상태 `tile`(`""` 또는 칸 키, 해시에서 읽음), `sub`(`all|free|point|coupon|public`)

- [ ] **Step 1: 시험 쓰기.**
  - `"tile counts match check.py"`: 사본 `tests/fixtures/deals.2026-12-10.js`를 쓰고 날짜를 2026-12-10으로 고정, 사는 곳 KR → 9칸의 숫자가 `python tools/check.py --file 사본 --today 2026-12-10`의 `KR_TILES`와 모두 같다(시험 안에서 `child_process`로 실행).
  - `"zero tiles look empty but stay"`: 새 6칸 숫자가 0이고 `.zero` 클래스가 있다. 교류·레지던시·봉사와 채용·인턴 칸이 0이면 칸 안에 `1~3월 모집 시기에 채워요`가 보이고, 다른 칸이 0이면 `곧 채워요`가 보인다. 0인 칸을 누르면 같은 안내가 목록 자리에 나온다(사용자 결정 "가").
  - `"loading shows no numbers"`: `deals.js` 응답을 3초 늦추면, 그동안 타일 숫자가 `–`이다.
  - `"tile toggles and back returns"`: 공모전 → 해시 `#c-contest`, `aria-pressed="true"`, 목록 제목 `공모전` → `history.back()` → 해시 `#all`, 선택 없음. 같은 칸을 다시 눌러도 `#all`.
  - `"life sub-filter"`: `deals.tiles.js`(KR 기준 free 2, point 1, public 1) → 생활 혜택 4건, 포인트 칩 → 1건
  - `"US home changes counts"`: `deals.tiles.js`에 `US`/`event`(`open` 없음) 2건과 `KR`/`event` 1건을 넣는다. 사는 곳 KR → 경품·응모 1, US → 2.
- [ ] **Step 2: 실패 확인** → 실패
- [ ] **Step 3: 구현.**
  - 칸 이름의 `·` 앞에는 U+2060(단어 결합자)을, 뒤에는 `<wbr>`를 넣어 줄이 `·`로 시작하지 않게 한다(시제품에서 320 너비 확인).
  - 칸 아이콘은 시제품의 SVG를 쓴다.
- [ ] **Step 4: 통과 확인** → `fail 0`
- [ ] **Step 5: 커밋** `git commit -m "Nine category tiles with Korea-eligible counts and hash routing"`

### Task D4: 줄 목록·펼침·태그·검색

**Files:**
- Modify: `index.html` (`row(d)`가 `card(d)`를 대신한다. `#list`, `#more`, 검색)
- Test: `tests/e2e/list.test.mjs`, `tests/fixtures/deals.list.js`

**Interfaces:**
- Consumes: `HM.byDue`, `HM.canJoin`, `HM.dueText`, `L()`, `flag()`
- Produces: `row(d, { open: bool }) -> string`(HTML). D5도 쓴다.

- [ ] **Step 1: 시험 쓰기** (`deals.list.js`에 필드를 다 채운 해외 항목 1개, 새 필드가 없는 한국 항목 1개, `open:{}`인 망가진 항목 1개, 상시 항목 1개, 마감이 지난 항목 1개를 넣는다):
  - `"row shows the essentials"`: 접힌 줄 = D-day 도장, 한국어 제목, 주최, 상금(원화 포함), 찜 버튼
  - `"expanded row shows labeled fields"`: 줄을 누르면 `주최`, `상금·혜택`, `참여 나라`, `제출물`, `신청 언어`, `대상`, `참여 방식`, `마감`과 설명, 그리고 `응모 완료`·`당첨`·`바로가기` 버튼이 보인다. 다른 줄을 누르면 먼저 펼친 줄이 접힌다.
    - `참여 나라`: `open:["*"]`, `except:["KP","IR"]` → "전 세계 (제외: 북한, 이란)". 나라 이름은 `Intl.DisplayNames`로 만든다.
  - `"badge rule"`: 사는 곳 KR일 때 해외 항목에는 `한국에서 참여 가능`이 있고, 한국 항목에는 없다. 사는 곳 US → `미국에서 참여 가능`, `all` → 없음.
  - `"onsite tag"`: `mode:"onsite"`면 `현지 참석`이 있고, `online`·`both`·없음이면 없다.
  - `"broken item does not blank the list"`: `open:{}` 항목이 있어도 나머지 줄이 모두 보이고, `page.exceptions`는 0개다.
  - `"deadline order and more"`: 줄 25개짜리 사본에서 처음 12줄, `더 보기` → 25줄. 마감 가까운 순이고, 상시는 맨 뒤다.
  - `"search across eligible items"`: 해외 항목의 `ko.how`에만 있는 단어로 검색 → 그 항목 1건, 제목 `검색 결과`. 마감이 지난 항목은 나오지 않는다.
  - `"bottom nav never covers the last row"`: 390×844에서 끝까지 내렸을 때 마지막 줄의 아래 끝이 아래 메뉴의 위 끝보다 위에 있다.
- [ ] **Step 2: 실패 확인** → 실패
- [ ] **Step 3: 구현.** 줄 하나를 만드는 코드는 `try/catch`로 감싸고, 실패한 항목은 건너뛴다. 시제품(줄형)의 스타일을 따른다.
- [ ] **Step 4: 통과 확인** → `fail 0`
- [ ] **Step 5: 커밋** `git commit -m "Row list with expandable details, eligibility badge, tags and search"`

### Task D5: 내 응모함 — 지워진 혜택 기록 유지와 탭 병합

**Files:**
- Modify: `index.html` (`persist()`, 버튼 처리, `boot()`, 내 응모함 그리기, `storage` 이벤트, 저장 실패 안내)
- Test: `tests/e2e/mine.test.mjs`

**Interfaces:**
- Consumes: `HM.mergeMine`, `HM.snap`, `row()`
- Produces: `hm.mine[id]` 항목에 `s: { t, o, u, e }`를 더한다(키 이름은 그대로).

- [ ] **Step 1: 시험 쓰기.**
  - `"records of removed deals stay"`: `hm.mine`에 `deals.js`에 없는 id 2개(`s`가 있는 것, 없는 것)와 있는 id 1개를 넣는다(모두 `done:true`).
    - 응모 완료 탭에 3줄이 보인다. `s`가 없는 것은 "지금은 목록에 없는 혜택"으로 보인다.
    - 탭 숫자 `3`이 줄 수와 같다.
  - `"snapshot is written on toggle and backfilled"`: 찜을 누르면 `hm.mine[id].s.t`가 그 제목이다. 첫 로드 때 `deals.js`에 있는 id는 `s`가 채워진다.
  - `"two tabs keep both"`: 같은 브라우저에 페이지 A와 B를 연다. B에서 3개를 찜하고, A에서 다른 1개를 찜 → localStorage의 `hm.mine`에 4개가 있다. B를 새로 고쳐도 4개다.
  - `"storage blocked says so"`: localStorage를 막은 상태(`setItem`이 예외를 던짐)에서 찜 → "이 브라우저에서는 저장되지 않아요" 안내가 뜨고, 성공 알림은 뜨지 않는다.
- [ ] **Step 2: 실패 확인** → 실패
- [ ] **Step 3: 구현.**
  - `persist()`는 쓰기 직전에 저장값을 다시 읽어 `mergeMine`으로 합친다.
  - `window.addEventListener("storage", …)`가 오면 합치고 다시 그린다.
- [ ] **Step 4: 통과 확인** → `fail 0`
- [ ] **Step 5: 커밋** `git commit -m "Keep entry records of removed deals and merge saves across tabs"`

### Task D6: 여섯 언어

**Files:**
- Modify: `index.html`
  - `I.ko`·`I.en`에 새 키를 넣는다. `I.ja`·`I.de`·`I.zh-*`를 만드는 `Object.assign`보다 앞에 둔다.
  - ja·de·zh의 `head`·`lead`·`nSrc`·`hSrc`·`srcNote` 덮어쓰기를 지운다.
  - `nm()`은 빈 칸일 때 영어 열을 쓴다.
- Test: `tests/e2e/i18n.test.mjs`

- [ ] **Step 1: 시험 쓰기.** `"six languages have no holes"`: 6개 언어를 차례로 고르면서 첫 화면, 칸 화면, 내 응모함, 펼친 줄의 화면 글자에 `undefined`, `null`, `[object`가 없고, 9칸 이름이 모두 비어 있지 않다. 일본어 화면의 `h1`은 영어 제목이다.
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과(`fail 0`)
- [ ] **Step 5: 커밋** `git commit -m "Translations: ko and en for new strings, English fallback for the rest"`

### Task D7: 화면 다듬기와 로컬 미리보기

**Files:**
- Test: `tests/e2e/visual.test.mjs`
- 화면 캡처는 `scratchpad` 아래에 저장하고 저장소에 넣지 않는다.

- [ ] **Step 1: 시험 쓰기.** `"layout audit"`: 너비 320·360·390·768·1280과 밝은·어두운 모드에서 첫 화면, 공모전 칸, 생활 혜택 칸, 내 응모함을 연다. 각 화면에서 확인한다.
  - 가로 넘침 없음(`scrollWidth == clientWidth`)
  - 모든 버튼·링크의 높이 40px 이상
  - 글자가 상자 밖으로 나가지 않음
  - 아래 메뉴가 마지막 내용을 가리지 않음
- [ ] **Step 2:** 실패하는 곳을 고친다. 화면 캡처를 직접 보고 두 번 이상 손본다. 시제품에서 나온 지적도 반영한다.
  - 데스크톱에서 한 줄에 남는 카드
  - 768 너비에서 넓게 퍼지는 목록
  - 바로가기 버튼의 최대 너비
- [ ] **Step 3:** 복제본 폴더를 로컬 서버(`node tests/e2e/serve.mjs` 실행 진입점, 127.0.0.1)로 띄우고, 사용자에게 미리보기 주소와 화면 캡처(휴대폰·PC)를 보여 준다. 사용자 의견을 반영한다.
- [ ] **Step 4: 커밋** `git commit -m "Layout polish and visual audit"`

### Task D8: 공개

- [ ] **Step 1:** C1이 끝났는지 확인한다(협업메모 안건 3이 "완료").
- [ ] **Step 2:** `git pull --rebase origin main`을 하고, 받은 `main` 기준으로 `python tools/check.py --gate` → 종료 0. 모든 시험 → 통과.
- [ ] **Step 3:** 사용자에게 공개 허락을 받는다(미리보기를 본 뒤 "올려도 됩니다").
- [ ] **Step 4:** 07:30~08:30이 아닌 때에 푸시한다. 공유 폴더에서 `git pull --ff-only`를 하고, 사용자에게 "1~2분 뒤 Ctrl+F5로 확인"을 안내한다. 협업메모에 안건 4 "새 화면 공개"를 열고 결과를 적는다.

## E. 마무리 (Claude Code)

### Task E1: 문서 정리

- [ ] `CLAUDE.md`를 새 구조로 고친다.
  - 1번: 무엇·누구에게
  - 3번: `deals.js` 필드, 화면 코드 메모(`CATS`·`SOURCES`·국가 버튼 순서 대신 `HM`, 9칸, 사는 곳, `hm.v`)
  - 5번: 수집 규칙 요약 → DAILY_COLLECT v2
  - 6번: 데이터 집계, 중국·대만 10건 요청은 설계 8.3으로 대체됨을 적는다
  - 9번: 시험 명령
- [ ] 머리 안내 한 줄("설계 적용 중")을 지운다. 첫 화면 버전 정보와 변경이력을 맞춘다.
- [ ] 협업메모 안건 4를 "완료"로 옮긴다. `python -m unittest discover -s tests -p "test_*.py"`(문서 시험 포함) → OK. 커밋·푸시하고 공유 폴더를 맞춘다.

---

## 이 계획에서 새로 정한 것 (사용자 확인용)

설계에 없던 것으로, 구현하면서 생길 문제를 막으려고 정했다.

1. **근거 기록**: 해외 항목마다 참여 자격 문장의 원문을 `work/evidence/`에 남기고, 없으면 `check.py`가 막는다. "한국에서 참여 가능"이 이 서비스의 약속이라 나중에 다시 확인할 수 있게 하려는 것이다.
2. **별도 작업 복제본**: 반쯤 고친 지침을 Codex의 매일 수집이 읽지 않게, 구현은 `C:\Users\ChoiSeokJe\dev\hyetaek-moa`에서 한다.
3. **내 응모함 기록 유지**: 매일 정리로 지워진 혜택도 응모·당첨 기록이 남도록, 표시할 때 제목·주최·링크·마감을 함께 저장한다. 지금도 있는 문제인데 새 카테고리(장학금·채용 등)는 결과가 마감 몇 주 뒤에 나와서 더 중요해진다.
4. **목록 모양은 줄형**: 시안 C와 같고, 휴대폰 첫 화면에 3건 이상 보인다.
5. **매일 수집 보강**: 푸시가 거절되면 `pull --rebase`로 한 번 다시 시도한다. 잠금 파일이 있거나 `deals.js`가 고쳐진 채면 멈추고 보고한다. 지금 지침대로면 이런 일이 생겼을 때 매일 수집이 계속 멈출 수 있다(모의 실험에서 확인).

## 사용자 결정 (2026-12-10)

1. **채우기 어려운 칸의 공개 조건 → "가"**: 새 6칸 중 4칸 이상이 3건 이상이면 공개한다. 출처 조사에서 교류·봉사와 채용·인턴은 모집 시기가 대부분 1~3월이라 이번 달에 3건이 어렵다고 나왔다. 부족한 칸은 흐리게 두고 "1~3월 모집 시기에 채워요"를 안내한다. A2(`--gate`)와 D3(빈 칸 표시)에 반영했다. 설계 8.4를 이 결정이 대신한다.
2. **진행 방식 → 직접 진행**: Claude Code가 작업을 차례로 구현하고(superpowers:executing-plans), 마지막에 전체 검토를 한 번 받는다.

## 변경이력

| 버전 | 일시 (KST) | 작업자 | 변경 내용 및 의견 반영 결과 |
| --- | --- | --- | --- |
| v1.0 | 2026-12-10 21:37 | Claude Code | 최초 작성. 설계 v1.3, 협업메모 안건 1의 결정, 사전 조사 결과로 작업 A1~E1과 시험·명령을 정했다. |
| v1.1 | 2026-12-10 22:02 | Claude Code (결정: 사용자) | 사용자 결정("1. 가 2. 직접 진행")에 따라 공개 조건을 4칸 이상 충족으로 바꾸고 빈 칸 안내 문구를 정했다(A2·C1·D3). 협업메모 안건 번호를 맞췄다. |
