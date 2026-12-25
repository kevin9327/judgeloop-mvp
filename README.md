# DAKER JudgeLoop — Zero-Key Interactive Web Prototype (3-Gate HITL MVP)

> **Zero-Dependency Static HTML/CSS/JS** — API 키 입력·로그인·외부 CDN 없이 브라우저에서 즉시 100% 동작하며, 3차 URL 평가 시 **500바이트 빈 화면(Blank SPA Shell)** 장애가 원천 불가능한 정적 번들입니다.

## 핵심 구현 범위 (기획서 4대 화면 + 3-Gate HITL 100% 인터랙션)
1. **역할 전환 바 & 5대 장애 프리셋:** `[참가자]` · `[DACON 운영진]` · `[인간 심사위원]` 1-클릭 전환 + `[5대 장애 시나리오 프리셋 로드]`
2. **Gate 1 — Pre-Flight & Integrity Gate:**
   - **실제 로컬 `.pdf` 드래그&드롭 클라이언트 스캐너** (≤20MB 용량, `%PDF-` 매직 헤더, `/Encrypt` 암호화, `/Page` 대략 페이지 수, 텍스트 레이어 밀도, 비가시 흰색 텍스트·프롬프트 인젝션 패턴 실시간 바이트 스캔)
   - 30건 현실적 제출물 프리셋 (정상 22건 + 5대 장애: 500B 빈화면 SPA, 비가시 인젝션 의심, 스캔 PDF, 임시저장 방치, 동시편집 덮어쓰기)
   - `v1 → v2 → v3` 버전 Diff & 1-클릭 롤백 + `팀장 최종제출` 2단계 확인 모달
   - 운영진 X-Ray Pending 트리아지 큐 (자동 실격 금지 Fail-Safe 원칙 + 필수 사유 감사로그)
3. **Gate 2 — Hybrid Calibration Workbench:**
   - 30건 인터랙티브 SVG 산점도 (`LLM 패널 평균` vs `인간/ELO`, 커트라인 `25~35위` 밴드, `|Δ|≥15` 경계선, 장문 편향 상관계수 `r` 실시간 계산)
   - `Priority(i) = 0.40·I(25~35위) + 0.30·min(σ/15, 1) + 0.30·min(|Δ|/20, 1)` 실시간 우선순위 큐 (`σ≥10`, `|Δ|≥15`, `25~35위` 자동 배정)
   - **블라인드 모드 (`AI 점수 숨김`)** 토글 + 원문 근거 클릭 시 좌측 문서 하이라이트 자동 점프
   - 5대 공식 루브릭(25/25/20/15/15) 보정 슬라이더 + 필수 사유 태그 → 실시간 랭킹 재계산 & SHA-256 체인 Immutable Audit Log 기록
4. **Gate 3 — ELO Arena Integrity & Feedback Loop:**
   - 좌/우 10초 5슬롯 비교 카드 + `[원문 대조]` 모달 + A/B 셔플
   - **실제 밀리초 체류시간 타이머** (`<5초` 초고속 클릭 시 즉시 `0.25x` 가중치 감쇠 경고, 3회 연속 시 **10초 쿨다운 잠금** 실시간 데모)
   - `No Vote, No Gain` 유효 투표 진행률 트래커 (스킵 미인정) + 미달 팀 D-6h 경고 발송
   - 운영진 `[최종 승인 일괄 발행]` 잠금 해제 → 탈락자 포함 30건 전원 1페이지 근거형 피드백 리포트 생성 + 감사로그 JSON/CSV & 발주처 요약 리포트 다운로드

## 로컬 실행 및 자동 검증
```powershell
# 1. 자동 검증 (JS 문법 + DOM 무결성 + 로직 + 정적 HTTP 서빙 >30KB 확인)
C:\submissions_2026_12\.venv\Scripts\python.exe verify_mvp.py

# 2. 로컬 정적 서버 실행 (브라우저에서 http://localhost:8080 열기)
C:\submissions_2026_12\.venv\Scripts\python.exe -m http.server 8080
```

## Vercel / Cloudflare Pages 즉시 배포
- **Vercel:** `judgeloop_mvp` 디렉터리를 그대로 연결(`vercel.json` 포함, 빌드 단계 불필요 — Output Directory: `.`).
- **Cloudflare Pages:** 프레임워크 프리셋 `None`, 빌드 명령 없음, 출력 디렉터리 `.`으로 즉시 배포.
