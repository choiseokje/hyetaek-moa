# 혜택모아 — Codex 안내

이 프로젝트는 **사용자 · Claude Code · Codex**가 같은 저장소와 같은 로컬 폴더를 함께 쓴다.

- 프로젝트 배경, 파일 구조, `deals.js` 형식, 수집 규칙, 역할 분담은 [CLAUDE.md](CLAUDE.md)를 먼저 읽는다. 특히 9번 "공동 작업 규칙"을 지킨다.
- "매일 자동 수집", "오늘 혜택 갱신" 같은 요청은 [DAILY_COLLECT.md](DAILY_COLLECT.md)의 순서를 그대로 따른다.
- "바로가기 링크 정리", "남은 링크 찾기" 같은 요청은 [work/link-fix/TASK.md](work/link-fix/TASK.md)를 따른다. 이 작업에서는 `deals.js` 외에 `work/link-fix/results.json`과 `tools/check.py`의 `AGGREGATORS`·`AGG_CUTOFF_MS`도 고칠 수 있다.
- Codex가 주로 맡는 일은 `deals.js` 갱신이다. 화면 코드(`index.html`)와 문서(`CLAUDE.md`, `DAILY_COLLECT.md`, 이 파일)는 사용자가 요청할 때만 고친다.
- 시작 전 `git status`를 보고, 내가 만들지 않은 변경은 건드리거나 커밋하지 않는다. `git add -A`, 강제 푸시, `git reset --hard`는 쓰지 않는다.
- `deals.js`를 바꾼 뒤에는 `python tools/check.py`를 통과시킨 다음에만 올린다.
- 지어낸 혜택을 넣지 않는다. 확인 못 한 항목은 넣지 않는다.
