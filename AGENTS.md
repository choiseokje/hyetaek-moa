# 혜택모아 — Codex 안내

이 프로젝트는 **사용자 · Claude Code · Codex**가 같은 저장소와 같은 로컬 폴더를 함께 쓴다.

- 프로젝트 배경, 파일 구조, `deals.js` 형식, 수집 규칙, 역할 분담은 [CLAUDE.md](CLAUDE.md)를 먼저 읽는다. 특히 9번 "공동 작업 규칙"을 지킨다.
- 작업을 시작할 때 [work/collab-memo.md](work/collab-memo.md)(협업메모)에서 Codex가 다음 담당인 안건을 확인한다. 메모에는 안건을 열거나 의견·반영 결과를 덧붙일 수 있다. 남의 글은 고치지 않고, 고친 직후 이 파일만 따로 커밋·푸시한다. 07:30~08:30에는 푸시하지 않는다.
- "매일 자동 수집", "오늘 혜택 갱신" 같은 요청은 [DAILY_COLLECT.md](DAILY_COLLECT.md)의 순서를 그대로 따른다. 예약 실행에서는 협업메모를 읽지 않아도 된다(결정은 이 지침에 반영된 것만 따른다).
- "새 6칸 첫 채우기" 요청은 [work/global-seed/TASK.md](work/global-seed/TASK.md)를 따른다(협업메모 안건 3).
- 모음·경쟁 사이트 목록은 [tools/aggregators.txt](tools/aggregators.txt)에 있고, `tools/check.py`가 이 목록과 맞는 링크를 막는다. 새 모음 사이트는 이 파일에 한 줄 더해도 된다(바로가기 링크 정리는 2026-12-10에 끝났다).
- Codex가 주로 맡는 일은 `deals.js` 갱신이다. 화면 코드(`index.html`)와 문서(`CLAUDE.md`, `DAILY_COLLECT.md`, 이 파일)는 사용자가 요청할 때만 고친다. 이 문서들에 대한 의견은 협업메모에 남긴다.
- 시작 전 `git status`를 보고, 내가 만들지 않은 변경은 건드리거나 커밋하지 않는다. `git add -A`, 강제 푸시, `git reset --hard`는 쓰지 않는다.
- `deals.js`를 바꾼 뒤에는 `python tools/check.py`의 첫 줄이 `RESULT: PASS`일 때만 올린다. 해외 항목은 참여 자격 근거를 `work/evidence/`에 남긴다([형식](work/evidence/README.md)).
- 지어낸 혜택을 넣지 않는다. 확인 못 한 항목은 넣지 않는다.
