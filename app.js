/* DAKER JudgeLoop — Interactive 3-Gate HITL Engine (Zero-Dependency Vanilla JS) */
(function () {
  "use strict";

  const Data = window.JudgeLoopData;
  const SLOT_LABELS = [
    "1. 문제 정의 및 근거",
    "2. 핵심 기능 3개",
    "3. HITL 게이트",
    "4. 구현 범위 및 데모",
    "5. 기대 KPI"
  ];

  // Clean inline Lucide MIT SVG icon factory (Zero Emoji)
  const SVG_ICONS = {
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    alert: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
    target: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>'
  };

  const ROLE_COPY = {
    participant: {
      text: "현재 역할: 참가자 모드 — 로컬 PDF 바이트 스캔, 500B 빈화면 확인, 버전 Diff 롤백 및 팀장 2단계 최종제출을 실행할 수 있습니다.",
      meta: "권한: 자가검증 / 롤백 / 팀장 최종제출 / ELO 상호평가",
      defaultGate: "gate1"
    },
    operator: {
      text: "현재 역할: DACON 운영진 모드 — Gate 1 Pending X-Ray 트리아지 판정(자동 실격 금지) 및 Gate 3 피드백 일괄 승인 발행을 수행할 수 있습니다.",
      meta: "권한: Pending 트리아지 / ELO 감사 / 피드백 일괄 발행 승인",
      defaultGate: "gate1"
    },
    judge: {
      text: "현재 역할: 인간 심사위원 모드 — Gate 2 산점도, 커트라인(25~35위) 우선 큐, 블라인드 모드, 원문 근거 점프 및 점수 보정을 수행할 수 있습니다.",
      meta: "권한: Blind 심사 / 루브릭 보정 / 실시간 랭킹 재계산",
      defaultGate: "gate2"
    }
  };

  // Deterministic lightweight hash chain for Immutable Audit Log (no async crypto dependency needed for sync chain)
  function shortHash(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatNow() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  // Application State
  const state = {
    role: "participant",
    activeGate: "gate1",
    gate1Filter: "ALL",
    submissions: [],
    selectedGate1Id: "SUB-004",
    selectedGate2Id: "SUB-030",
    blindMode: false,
    selectedReasons: new Set(),
    draftRubric: null,
    // ELO Arena State
    eloPair: ["SUB-001", "SUB-030"],
    eloPairStartMs: performance.now(),
    eloValidVotes: 0,
    eloSkips: 0,
    eloLeftClicks: 0,
    eloRightClicks: 0,
    eloDampedVotes: 0,
    eloFastStreak: 0,
    eloCooldownUntilMs: 0,
    eloHistory: [],
    // Feedback Release Gate
    feedbackReleased: false,
    selectedFeedbackId: "SUB-029",
    // Immutable Audit Log
    auditLog: []
  };

  function appendAudit(gate, targetId, action, reason) {
    const prevHash = state.auditLog.length > 0 ? state.auditLog[0].chainHash : "000000000000";
    const ts = formatNow();
    const payload = `${prevHash}|${ts}|${gate}|${state.role}|${targetId}|${action}|${reason}`;
    const chainHash = shortHash(payload);
    state.auditLog.unshift({
      ts,
      gate,
      role: state.role,
      targetId,
      action,
      reason,
      prevHash,
      chainHash
    });
  }

  function initState() {
    state.submissions = Data.createInitialSubmissions();
    state.selectedGate1Id = "SUB-004";
    state.selectedGate2Id = "SUB-030";
    state.blindMode = false;
    state.selectedReasons = new Set(["장문 편향 보정"]);
    state.draftRubric = null;
    state.eloPair = ["SUB-001", "SUB-030"];
    state.eloPairStartMs = performance.now();
    state.eloValidVotes = 0;
    state.eloSkips = 0;
    state.eloLeftClicks = 0;
    state.eloRightClicks = 0;
    state.eloDampedVotes = 0;
    state.eloFastStreak = 0;
    state.eloCooldownUntilMs = 0;
    state.eloHistory = [];
    state.feedbackReleased = false;
    state.selectedFeedbackId = "SUB-029";
    state.auditLog = [];

    appendAudit("Gate 1", "SYSTEM", "30건 해커톤 프리셋 + 5대 장애 시나리오 초기화", "Zero-Key 데모 부트스트랩");
    appendAudit("Gate 1", "SUB-004", "Headless URL 실렌더링 500B 빈화면 탐지 (WARN)", "VITE_API_KEY 누락 Blank Shell");
    appendAudit("Gate 1", "SUB-011", "p.14 흰색 0.5pt 비가시 블록 142자 격리 (PENDING)", "Fail-Safe 자동 실격 금지 원칙");
    appendAudit("Gate 1", "SUB-014", "스캔 PDF 텍스트 밀도 4.2% (<10%) 격리 (PENDING)", "OCR 텍스트 레이어 부재");
    appendAudit("Gate 2", "SUB-030", "LLM 87 vs 인간 67 (|Δ|=20.0) 우선 큐 자동 배정", "Priority(i) 경계선·괴리 라우터");
  }

  function getRanked() {
    return Data.computeRankingsAndPriority(state.submissions, 25, 35);
  }

  function findSub(id) {
    return state.submissions.find((s) => s.id === id) || state.submissions[0];
  }

  function findRanked(id, rankedList) {
    const list = rankedList || getRanked();
    return list.find((s) => s.id === id) || list[0];
  }

  function showToast(message, tone) {
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const div = document.createElement("div");
    div.className = "toast-item" + (tone ? ` toast-item--${tone}` : "");
    div.textContent = message;
    stack.appendChild(div);
    setTimeout(() => {
      if (div.parentNode) div.parentNode.removeChild(div);
    }, 4200);
  }

  function statusTagHtml(status) {
    if (status === "PASS") {
      return `<span class="status-tag status-tag--pass">${SVG_ICONS.check} PASS</span>`;
    }
    if (status === "WARN") {
      return `<span class="status-tag status-tag--warn">${SVG_ICONS.alert} WARN</span>`;
    }
    return `<span class="status-tag status-tag--pending">${SVG_ICONS.shield} PENDING</span>`;
  }

  // =========================================================================
  // ROLE & TAB SWITCHING
  // =========================================================================
  function setRole(role, jumpToDefaultGate) {
    state.role = role;
    document.querySelectorAll(".role-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.role === role);
    });
    const banner = document.getElementById("roleBanner");
    banner.className = "context-strip" + (role === "operator" ? " role-operator" : role === "judge" ? " role-judge" : "");
    document.getElementById("roleBannerText").textContent = ROLE_COPY[role].text;
    document.getElementById("roleBannerMeta").textContent = ROLE_COPY[role].meta;

    if (jumpToDefaultGate) {
      setGate(ROLE_COPY[role].defaultGate);
    }
    renderAll();
  }

  function setGate(gate) {
    state.activeGate = gate;
    document.querySelectorAll(".gate-tab").forEach((tab) => {
      const isActive = tab.dataset.gate === gate;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
    });
    const map = { gate1: "panelGate1", gate2: "panelGate2", gate3: "panelGate3", audit: "panelAudit" };
    Object.keys(map).forEach((k) => {
      const el = document.getElementById(map[k]);
      if (el) el.classList.toggle("active", k === gate);
    });
    if (gate === "gate3") {
      state.eloPairStartMs = performance.now();
    }
    renderAll();
  }

  // =========================================================================
  // KPI & HEADER METRICS
  // =========================================================================
  function renderKpis(ranked) {
    const passCount = ranked.filter((s) => s.status === "PASS").length;
    const warnCount = ranked.filter((s) => s.status === "WARN").length;
    const pendingCount = ranked.filter((s) => s.status === "PENDING").length;
    const priorityCount = ranked.filter((s) => s.escalated && s.status !== "PENDING").length;

    document.getElementById("kpiTotal").textContent = `${ranked.length}건`;
    document.getElementById("kpiTotalNote").textContent = `PASS ${passCount} / WARN ${warnCount} / PENDING ${pendingCount}`;
    document.getElementById("kpiPending").textContent = `${pendingCount}건`;
    document.getElementById("kpiPriority").textContent = `${priorityCount}건`;
    document.getElementById("kpiEloVotes").textContent = `${state.eloValidVotes} / 10회`;
    document.getElementById("kpiEloNote").textContent = state.eloValidVotes >= 10
      ? "요건 충족 (본인 득표 보호됨)"
      : `미달 상태 (스킵 ${state.eloSkips}회 미인정)`;
    document.getElementById("kpiAuditCount").textContent = `${state.auditLog.length}건`;
    document.getElementById("kpiReleaseState").textContent = state.feedbackReleased
      ? "운영진 승인 완료 (30건 발행됨)"
      : "피드백 발행 잠금 상태";

    document.getElementById("tabBadgeGate1").textContent = String(ranked.length);
    document.getElementById("tabBadgeGate2").textContent = String(priorityCount);
    document.getElementById("tabBadgeGate3").textContent = state.feedbackReleased ? "OPEN" : "LOCK";
    document.getElementById("tabBadgeAudit").textContent = String(state.auditLog.length);
  }

  // =========================================================================
  // GATE 1: PDF SCANNER, URL 500B, VERSION DIFF, 30-LIST & X-RAY TRIAGE
  // =========================================================================
  function renderPdfScanResult(res) {
    const out = document.getElementById("pdfScanOutput");
    const summary = document.getElementById("pdfScanSummary");
    const cells = [
      {
        title: "파일 용량 (≤ 20 MB)",
        val: `${res.sizeMB} MB (${res.sizeBytes.toLocaleString()} bytes)`,
        state: res.sizeOk ? "pass" : "fail",
        label: res.sizeOk ? "PASS" : "초과"
      },
      {
        title: "%PDF- 매직 헤더",
        val: res.hasPdfHeader ? `유효 헤더 (%PDF-${res.pdfVersion})` : "PDF 헤더 미검출",
        state: res.hasPdfHeader ? "pass" : "fail",
        label: res.hasPdfHeader ? "PASS" : "오류"
      },
      {
        title: "/Encrypt 암호화 여부",
        val: res.isEncrypted ? "암호화 딕셔너리 검출 (복호화 불가)" : "비암호화 확인",
        state: res.isEncrypted ? "fail" : "pass",
        label: res.isEncrypted ? "PENDING" : "PASS"
      },
      {
        title: "/Page 추정 페이지 및 텍스트",
        val: `${res.approxPages}p / 텍스트 연산자 ${res.textOpCount}건 / 이미지 ${res.imageOpCount}건`,
        state: res.likelyScanned ? "fail" : res.pagesOk ? "pass" : "warn",
        label: res.likelyScanned ? "스캔 의심" : res.pagesOk ? "PASS" : "확인"
      },
      {
        title: "비가시 텍스트 및 인젝션 스캔",
        val: `흰색 ${res.whiteTextHits} / 초소형폰트 ${res.tinyFontHits} / 지시문 ${res.injectionHits}`,
        state: res.anomalyScore >= 0.70 ? "fail" : res.anomalyScore >= 0.40 ? "warn" : "pass",
        label: `스코어 ${res.anomalyScore}`
      },
      {
        title: "Gate 1 최종 라우팅 판정",
        val: res.fileName,
        state: res.routing === "PASS" ? "pass" : res.routing === "WARN" ? "warn" : "fail",
        label: res.routing
      }
    ];

    out.innerHTML = cells.map((c) => `
      <div class="check-cell check-cell--${c.state}">
        <div class="check-cell-head">
          <span>${escapeHtml(c.title)}</span>
          <span class="mono-val">${escapeHtml(c.label)}</span>
        </div>
        <div class="check-cell-detail">${escapeHtml(c.val)}</div>
      </div>
    `).join("");

    summary.className = "notice-strip " + (
      res.routing === "PASS" ? "notice-strip--safe" :
      res.routing === "WARN" ? "notice-strip--warn" : "notice-strip--danger"
    );
    summary.style.marginTop = "var(--space-sm)";
    summary.style.marginBottom = "0";
    summary.innerHTML = `<span><strong>[${escapeHtml(res.routing)}]</strong> ${res.findings.map(escapeHtml).join(" / ")}</span>`;
  }

  function handlePdfFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      const bytes = new Uint8Array(ev.target.result);
      const result = Data.scanPdfBytes(bytes, file.name);
      renderPdfScanResult(result);
      appendAudit("Gate 1", file.name, `클라이언트 PDF 실스캔 완료 (${result.routing}, ${result.approxPages}p)`, result.findings[0]);
      renderAll();
      showToast(`로컬 PDF 스캔 완료: ${file.name} (${result.routing})`, result.routing === "PASS" ? "success" : "warn");
    };
    reader.readAsArrayBuffer(file);
  }

  function runSyntheticPdfTest(mode) {
    const names = {
      normal: "clean_proposal_18p.pdf",
      injection: "hidden_white_injection_test.pdf",
      encrypted: "password_protected_draft.pdf",
      scanned: "image_only_scanned.pdf"
    };
    const bytes = Data.makeSyntheticPdfBytes(mode);
    const result = Data.scanPdfBytes(bytes, names[mode]);
    renderPdfScanResult(result);
    appendAudit("Gate 1", names[mode], `합성 PDF 바이트 스캔 실행 (${result.routing})`, result.findings[0]);
    renderAll();
    showToast(`바이트 스캔 [${names[mode]}]: ${result.routing}`, result.routing === "PASS" ? "success" : "danger");
  }

  function renderGate1(ranked) {
    const filtered = ranked.filter((s) => {
      if (state.gate1Filter === "ALL") return true;
      if (state.gate1Filter === "FAILURES") return Boolean(s.failureCode);
      return s.status === state.gate1Filter;
    });

    document.getElementById("gate1ListCount").textContent = `${filtered.length}건 표시 중 (전체 30건)`;
    const listEl = document.getElementById("gate1SubmissionList");
    listEl.innerHTML = filtered.map((s) => {
      const failureNote = s.failureCode ? ` [${s.failureCode}]` : "";
      const draftNote = s.submitState === "DRAFT" ? " / 임시저장 방치" : " / 최종제출";
      return `
        <div class="ledger-row ${s.id === state.selectedGate1Id ? "selected" : ""}" data-sub-id="${s.id}" tabindex="0" role="button">
          <div style="min-width:0;">
            <div class="ledger-row-title">${escapeHtml(s.id)} ${escapeHtml(s.title)}</div>
            <div class="ledger-row-sub">${escapeHtml(s.team)} / ${s.pages}p / ${s.sizeMB}MB / 텍스트 ${s.textDensity}%${escapeHtml(draftNote)}${escapeHtml(failureNote)}</div>
          </div>
          <div>${statusTagHtml(s.status)}</div>
        </div>
      `;
    }).join("");

    // Bind row click
    listEl.querySelectorAll(".ledger-row").forEach((row) => {
      const selectFn = () => {
        state.selectedGate1Id = row.dataset.subId;
        renderGate1(getRanked());
      };
      row.addEventListener("click", selectFn);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectFn();
        }
      });
    });

    // Selected submission details (URL 500B, Version Diff, X-Ray Inspector)
    const sub = findSub(state.selectedGate1Id);
    document.getElementById("activeSubBadge").textContent = `${sub.id} (${sub.submitState === "DRAFT" ? "임시저장" : "최종제출"} / ${sub.activeVersion})`;

    // URL Snapshot
    const urlBox = document.getElementById("urlSnapshotBox");
    const isBlank = sub.urlStatus === "BLANK_500B";
    document.getElementById("urlCheckInput").value = isBlank
      ? `https://${sub.team.toLowerCase()}-spa.vercel.app`
      : `https://${sub.team.toLowerCase()}-mvp.vercel.app`;
    urlBox.className = "snapshot-box" + (isBlank ? " snapshot-box--blank" : "");
    document.getElementById("urlSnapshotTitle").textContent = isBlank
      ? `HTTP 200 OK이나 DOM ${sub.domBytes} bytes 빈 화면 탐지 (Blank SPA Shell)`
      : `HTTP 200 OK / DOM ${sub.domBytes.toLocaleString()} bytes 실렌더링 통과`;
    document.getElementById("urlSnapshotDesc").textContent = isBlank
      ? "Console Fatal Error: ReferenceError: VITE_API_KEY is not defined — Zero-Key 폴백 수정 필요"
      : "Console Error 0건 / API 키·로그인 차단 없음 / 썸네일 캡처 완료";
    document.getElementById("urlSnapshotStatus").innerHTML = isBlank
      ? `<span class="status-tag status-tag--pending">${SVG_ICONS.alert} 500B BLANK</span>`
      : `<span class="status-tag status-tag--pass">${SVG_ICONS.check} OK</span>`;

    // Version Timeline & Diff
    document.getElementById("versionTimelineText").textContent =
      sub.versions.map((v) => `${v.ver}(${v.pages}p, ${v.hash}${v.ver === sub.activeVersion ? " 현재" : ""})`).join("  >  ");

    const diffEl = document.getElementById("versionDiffPane");
    if (sub.failureCode === "F5_CONCURRENT_OVERWRITE" && sub.activeVersion === "v3") {
      diffEl.innerHTML = [
        { cls: "diff-ctx", txt: `--- ${sub.id}_v2.pdf (hash d47e8b, 16p, 팀장 최종 검수본)` },
        { cls: "diff-ctx", txt: `+++ ${sub.id}_v3.pdf (hash c02x99-CONFLICT, 14p, 팀원 B 덮어쓰기)` },
        { cls: "diff-del", txt: "- [섹션 6] 동시편집 낙관적 잠금 및 롤백 아키텍처 (삭제됨 — 유실 위험)" },
        { cls: "diff-del", txt: "- [섹션 8] 정량 KPI 검증 계획 및 3단계 파일럿 표 (삭제됨 — 유실 위험)" },
        { cls: "diff-add", txt: "+ [초안 메모] 팀원 B 로컬 구버전 덮어쓰기 업로드" }
      ].map((l) => `<div class="diff-line ${l.cls}">${escapeHtml(l.txt)}</div>`).join("");
    } else {
      diffEl.innerHTML = [
        { cls: "diff-ctx", txt: `--- ${sub.id}_v2.pdf (hash d47e8b, ${sub.versions[1].pages}p)` },
        { cls: "diff-ctx", txt: `+++ ${sub.id}_${sub.activeVersion}.pdf (활성 스냅샷)` },
        { cls: "diff-add", txt: `+ 무결성 해시 일치 / 동시편집 덮어쓰기 충돌 0건 (현재 활성 버전: ${sub.activeVersion})` }
      ].map((l) => `<div class="diff-line ${l.cls}">${escapeHtml(l.txt)}</div>`).join("");
    }

    // X-Ray Inspector
    document.getElementById("xraySubStatus").innerHTML = statusTagHtml(sub.status);
    const xrayBox = document.getElementById("xrayDetailsBox");
    if (sub.status === "PENDING") {
      xrayBox.className = "notice-strip notice-strip--danger";
      let detail = `제출물 ${sub.id} (${sub.team}) — 이상 스코어 ${sub.anomalyScore} (임계치 0.70 초과). LLM 자동 채점 파이프라인 일시 중지됨.`;
      if (sub.failureCode === "F2_INJECTION_XRAY") {
        detail += " 검출 위치: Page 14 하단 여백 y=12pt / 배경 대비 1.0:1 흰색 0.5pt 텍스트 142자.";
      } else if (sub.failureCode === "F3_SCANNED_PDF") {
        detail += ` 텍스트 레이어 추출률 ${sub.textDensity}% (<10%) — 이미지 스캔본 PDF.`;
      } else if (sub.encrypted) {
        detail += " /Encrypt 암호화 딕셔너리 검출 — 복호화 키 없음.";
      }
      xrayBox.innerHTML = `<strong>X-Ray 탐지 근거</strong><span>${escapeHtml(detail)}</span>`;
    } else {
      xrayBox.className = "notice-strip notice-strip--safe";
      xrayBox.innerHTML = `<strong>X-Ray 정상 확인 (${escapeHtml(sub.id)})</strong><span>이상 스코어 ${sub.anomalyScore} / 텍스트 추출률 ${sub.textDensity}% / 암호화 없음 / 판정 상태: ${escapeHtml(sub.triageDecision || sub.status)}</span>`;
    }
  }

  // =========================================================================
  // GATE 2: SVG SCATTER PLOT, PRIORITY QUEUE, BLIND MODE, EVIDENCE JUMP
  // =========================================================================
  function renderScatterSvg(ranked) {
    const svg = document.getElementById("calibrationScatterSvg");
    const tooltip = document.getElementById("scatterTooltip");
    const W = 640, H = 320;
    const padL = 52, padR = 24, padT = 22, padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const minS = 55, maxS = 100;
    const mapX = (v) => padL + ((Math.max(minS, Math.min(maxS, v)) - minS) / (maxS - minS)) * plotW;
    const mapY = (v) => padT + plotH - ((Math.max(minS, Math.min(maxS, v)) - minS) / (maxS - minS)) * plotH;

    // Verbosity bias Pearson r (chars vs llmAvg)
    const activeSubs = ranked.filter((s) => s.chars > 0);
    const pearsonR = Data.computePearsonR(activeSubs.map((s) => s.chars), activeSubs.map((s) => s.llmAvg));
    const rBadge = document.getElementById("verbosityRBadge");
    rBadge.textContent = `장문 편향 r = ${pearsonR.toFixed(3)} (${Math.abs(pearsonR) > 0.35 ? "주의 >0.35" : "정상 ≤0.35"})`;
    rBadge.style.color = Math.abs(pearsonR) > 0.35 ? "var(--color-error)" : "var(--color-success)";

    // Cutoff band X range from items in ranks 25..30
    const cutoffItems = ranked.filter((s) => s.inCutoff);
    const cMinScore = cutoffItems.length ? Math.min(...cutoffItems.map((s) => s.llmAvg)) - 1.5 : 68;
    const cMaxScore = cutoffItems.length ? Math.max(...cutoffItems.map((s) => s.llmAvg)) + 1.5 : 77;
    const bandX1 = mapX(cMinScore);
    const bandX2 = mapX(cMaxScore);

    let out = "";
    // Plot frame
    out += `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="var(--color-paper)" stroke="var(--color-rule-2)" stroke-width="1"/>`;
    // Cutoff 25~35 band
    out += `<rect x="${bandX1.toFixed(1)}" y="${padT}" width="${Math.max(12, bandX2 - bandX1).toFixed(1)}" height="${plotH}" fill="var(--color-warn-wash)" stroke="var(--color-warn-rule)" stroke-dasharray="4 3" stroke-width="1"/>`;
    out += `<text x="${((bandX1 + bandX2) / 2).toFixed(1)}" y="${padT + 14}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--color-warn)">커트라인 25~35위</text>`;

    // Grid lines
    for (let v = 60; v <= 100; v += 10) {
      const gx = mapX(v);
      const gy = mapY(v);
      out += `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="var(--color-rule)" stroke-width="0.7" stroke-dasharray="2 3"/>`;
      out += `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="var(--color-rule)" stroke-width="0.7" stroke-dasharray="2 3"/>`;
      out += `<text x="${gx}" y="${padT + plotH + 16}" text-anchor="middle" font-size="10.5" fill="var(--color-muted)">${v}</text>`;
      out += `<text x="${padL - 8}" y="${gy + 3.5}" text-anchor="end" font-size="10.5" fill="var(--color-muted)">${v}</text>`;
    }

    // Diagonal y = x and |Delta| = 15 bands
    out += `<line x1="${mapX(minS)}" y1="${mapY(minS)}" x2="${mapX(maxS)}" y2="${mapY(maxS)}" stroke="var(--color-muted)" stroke-width="1.1" stroke-dasharray="4 4"/>`;
    out += `<line x1="${mapX(minS + 15)}" y1="${mapY(minS)}" x2="${mapX(maxS)}" y2="${mapY(maxS - 15)}" stroke="var(--color-error-rule)" stroke-width="1" stroke-dasharray="3 3"/>`;
    out += `<line x1="${mapX(minS)}" y1="${mapY(minS + 15)}" x2="${mapX(maxS - 15)}" y2="${mapY(maxS)}" stroke="var(--color-error-rule)" stroke-width="1" stroke-dasharray="3 3"/>`;

    // Axis titles
    out += `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--color-ink-2)">${state.blindMode ? "블라인드 모드 활성 (AI 축 마스킹)" : "LLM 패널 평균 점수 (S_LLM)"}</text>`;
    out += `<text x="16" y="${padT + plotH / 2}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--color-ink-2)" transform="rotate(-90 16 ${padT + plotH / 2})">인간 / ELO 점수</text>`;

    // 30 data points
    ranked.forEach((s) => {
      const cx = mapX(state.blindMode ? 77.5 : s.llmAvg);
      const cy = mapY(s.human);
      const isSelected = s.id === state.selectedGate2Id;
      let fill = "var(--color-accent)";
      if (s.status === "PENDING") fill = "var(--color-muted)";
      else if (s.calibrated) fill = "var(--color-success)";
      else if (s.escalated) fill = "var(--color-error)";
      const r = isSelected ? 7.5 : s.escalated ? 6 : 4.8;
      const stroke = isSelected ? "var(--color-ink)" : "var(--color-paper)";
      const sw = isSelected ? 2.4 : 1.2;

      out += `<circle class="scatter-dot" data-sub-id="${s.id}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" style="cursor:pointer;" tabindex="0" role="button" aria-label="${escapeHtml(s.id)} ${escapeHtml(s.title)}"/>`;
    });

    svg.innerHTML = out;

    svg.querySelectorAll(".scatter-dot").forEach((dot) => {
      const id = dot.dataset.subId;
      const item = findRanked(id, ranked);
      dot.addEventListener("mouseenter", (ev) => {
        const rect = document.getElementById("scatterStage").getBoundingClientRect();
        tooltip.style.display = "block";
        tooltip.style.left = `${Math.min(rect.width - 255, Math.max(8, ev.clientX - rect.left + 12))}px`;
        tooltip.style.top = `${Math.max(8, ev.clientY - rect.top - 12)}px`;
        tooltip.innerHTML = `
          <div><strong>${escapeHtml(item.id)} (${item.rank}위)</strong> ${escapeHtml(item.team)}</div>
          <div>LLM: ${state.blindMode ? "숨김(Blind)" : item.llmAvg} / 인간: ${item.human} / 종합: ${item.composite}</div>
          <div>분산 σ=${item.sigma} / 괴리 |Δ|=${item.absDelta} / Priority=${item.priority}</div>
        `;
      });
      dot.addEventListener("mouseleave", () => {
        tooltip.style.display = "none";
      });
      dot.addEventListener("click", () => selectGate2Submission(id));
      dot.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectGate2Submission(id);
        }
      });
    });
  }

  function selectGate2Submission(id) {
    state.selectedGate2Id = id;
    const sub = findSub(id);
    state.draftRubric = { ...sub.rubricHuman };
    state.selectedReasons = new Set(sub.calibratedReasons.length ? sub.calibratedReasons : []);
    document.getElementById("calibNoteInput").value = sub.calibratedNote || "";
    renderGate2(getRanked());
  }

  function renderGate2(ranked) {
    renderScatterSvg(ranked);

    // Priority Queue sorted by Priority(i) desc
    const sortedQueue = [...ranked].sort((a, b) => b.priority - a.priority || a.rank - b.rank);
    const pqEl = document.getElementById("priorityQueueList");
    pqEl.innerHTML = sortedQueue.map((s) => {
      const tags = [];
      if (s.inCutoff) tags.push("커트라인 25~35위");
      if (s.highSigma) tags.push(`σ=${s.sigma}`);
      if (s.highDelta) tags.push(`|Δ|=${s.absDelta}`);
      if (s.calibrated) tags.push("보정완료");
      if (s.status === "PENDING") tags.push("PENDING");
      const tagStr = tags.length ? tags.join(" / ") : "일반 범위";
      return `
        <div class="ledger-row ${s.id === state.selectedGate2Id ? "selected" : ""}" data-pq-id="${s.id}" tabindex="0" role="button">
          <div style="min-width:0;">
            <div class="ledger-row-title">${escapeHtml(s.id)} [${s.rank}위] ${escapeHtml(s.title)}</div>
            <div class="ledger-row-sub">${escapeHtml(tagStr)}</div>
          </div>
          <div style="text-align:right;">
            <div class="mono-val" style="font-weight:700; color:${s.escalated ? "var(--color-error)" : "var(--color-ink-2)"};">P=${s.priority.toFixed(3)}</div>
            <div class="ledger-row-sub">종합 ${s.composite}</div>
          </div>
        </div>
      `;
    }).join("");

    pqEl.querySelectorAll(".ledger-row").forEach((row) => {
      const pick = () => selectGate2Submission(row.dataset.pqId);
      row.addEventListener("click", pick);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pick();
        }
      });
    });

    // Selected Submission Document Viewer + Evidence Highlight Jump
    const sub = findRanked(state.selectedGate2Id, ranked);
    if (!state.draftRubric) {
      state.draftRubric = { ...sub.rubricHuman };
    }

    document.getElementById("docViewerTitle").textContent = `${sub.id} (${sub.team}) / ${sub.pages}p / ${sub.chars.toLocaleString()}자`;
    const jumpBar = document.getElementById("evidenceJumpBar");
    const jumps = [
      { spanId: `${sub.id}-p1-a`, label: "p.1 문제 정의 근거 점프" },
      { spanId: `${sub.id}-p7-a`, label: "p.7 해결/HITL 근거 점프" },
      { spanId: `${sub.id}-p7-b`, label: "p.7 UX 설계 근거 점프" },
      { spanId: `${sub.id}-p14-a`, label: "p.14 구현 가능성 근거 점프" },
      { spanId: `${sub.id}-p1-b`, label: "p.1 기대 KPI 근거 점프" }
    ];
    jumpBar.innerHTML = jumps.map((j) =>
      `<button type="button" class="key key--sm" data-jump-span="${j.spanId}">${escapeHtml(j.label)}</button>`
    ).join("");

    const docBody = document.getElementById("docViewerBody");
    docBody.innerHTML = sub.docPages.map((pg) => `
      <div class="doc-section">
        <div class="doc-section-head">${escapeHtml(pg.heading)}</div>
        ${pg.spans.map((sp) => `<span class="evidence-span" id="ev-${sp.id}">${escapeHtml(sp.text)}</span>`).join("")}
      </div>
    `).join("");

    jumpBar.querySelectorAll("button[data-jump-span]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(`ev-${btn.dataset.jumpSpan}`);
        if (!target) return;
        docBody.querySelectorAll(".evidence-span.highlighted").forEach((el) => el.classList.remove("highlighted"));
        target.classList.add("highlighted");
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    // AI Score Box (respects Blind Mode!)
    const aiText = document.getElementById("calibAiText");
    aiText.className = state.blindMode ? "blind-masked" : "";
    aiText.textContent = `패널 A: ${sub.panelA} / 패널 B: ${sub.panelB} / LLM 평균: ${sub.llmAvg} (분산 σ=${sub.sigma})`;
    document.getElementById("calibRankBadge").textContent = `현재 ${sub.rank}위 (종합 ${sub.composite}점)`;

    // Blind button label
    const blindBtn = document.getElementById("btnToggleBlind");
    blindBtn.setAttribute("aria-pressed", String(state.blindMode));
    blindBtn.textContent = state.blindMode ? "블라인드 모드 (AI 점수 숨김): ON" : "블라인드 모드 (AI 점수 숨김): OFF";

    // Sliders
    const slidersBox = document.getElementById("rubricSlidersBox");
    slidersBox.innerHTML = Data.RUBRIC_SPEC.map((spec) => {
      const hVal = state.draftRubric[spec.key];
      const aiVal = sub.rubricLLM[spec.key];
      return `
        <div class="rubric-item">
          <div class="rubric-head">
            <strong>${escapeHtml(spec.label)} (최대 ${spec.max})</strong>
            <span>
              <span class="${state.blindMode ? "blind-masked" : ""}" style="color:var(--color-muted); margin-right:8px;">AI ${aiVal}</span>
              <span class="mono-val" id="val-${spec.key}" style="font-weight:700; color:var(--color-accent-deep);">인간 ${hVal} / ${spec.max}</span>
            </span>
          </div>
          <input type="range" class="rubric-range" min="0" max="${spec.max}" step="1" value="${hVal}" data-rubric-key="${spec.key}" aria-label="${escapeHtml(spec.label)}">
        </div>
      `;
    }).join("");

    const updateDraftPreview = () => {
      const totalH = Data.RUBRIC_SPEC.reduce((acc, sp) => acc + Number(state.draftRubric[sp.key]), 0);
      const previewComp = Number((0.5 * sub.llmAvg + 0.5 * totalH).toFixed(2));
      document.getElementById("calibScoreSummary").textContent = `인간 합계 ${totalH} / 100`;
      document.getElementById("calibDeltaPreview").textContent = state.blindMode
        ? `보정 합계: ${totalH}점 (블라인드 모드 — 확정 시 50:50 재계산)`
        : `보정 후 예상 최종 점수(50:50): ${previewComp}점 (기존 ${sub.composite}점)`;
    };
    updateDraftPreview();

    slidersBox.querySelectorAll("input[data-rubric-key]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const k = inp.dataset.rubricKey;
        state.draftRubric[k] = Number(inp.value);
        const spec = Data.RUBRIC_SPEC.find((x) => x.key === k);
        document.getElementById(`val-${k}`).textContent = `인간 ${inp.value} / ${spec.max}`;
        updateDraftPreview();
      });
    });

    // Reason tags
    const tagGroup = document.getElementById("reasonTagGroup");
    tagGroup.innerHTML = Data.REASON_TAGS.map((tag) => `
      <button type="button" class="reason-btn ${state.selectedReasons.has(tag) ? "selected" : ""}" data-reason="${escapeHtml(tag)}">${escapeHtml(tag)}</button>
    `).join("");

    tagGroup.querySelectorAll(".reason-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const r = btn.dataset.reason;
        if (state.selectedReasons.has(r)) state.selectedReasons.delete(r);
        else state.selectedReasons.add(r);
        btn.classList.toggle("selected", state.selectedReasons.has(r));
      });
    });
  }

  function commitCalibration() {
    if (state.selectedReasons.size === 0) {
      showToast("중단 조건: 필수 보정 사유 태그를 최소 1개 이상 선택해야 저장할 수 있습니다.", "danger");
      return;
    }
    const beforeList = getRanked();
    const beforeItem = findRanked(state.selectedGate2Id, beforeList);
    const sub = findSub(state.selectedGate2Id);
    const newTotal = Data.RUBRIC_SPEC.reduce((acc, sp) => acc + Number(state.draftRubric[sp.key]), 0);
    const note = document.getElementById("calibNoteInput").value.trim();

    sub.rubricHuman = { ...state.draftRubric };
    sub.human = newTotal;
    sub.calibrated = true;
    sub.calibratedReasons = Array.from(state.selectedReasons);
    sub.calibratedNote = note;

    const afterList = getRanked();
    const afterItem = findRanked(state.selectedGate2Id, afterList);
    const rankDiff = beforeItem.rank - afterItem.rank;
    const rankArrow = rankDiff > 0 ? `+${rankDiff}계단 상승` : rankDiff < 0 ? `${rankDiff}계단 변동` : "순위 유지";

    appendAudit(
      "Gate 2",
      sub.id,
      `인간 보정 확정: 인간 ${beforeItem.human} -> ${newTotal} / 순위 ${beforeItem.rank}위 -> ${afterItem.rank}위 (${rankArrow})`,
      `${sub.calibratedReasons.join(", ")}${note ? " / " + note : ""}`
    );
    renderAll();
    showToast(`${sub.id} 보정 확정 완료: ${beforeItem.rank}위 -> ${afterItem.rank}위 (${rankArrow})`, "success");
  }

  // =========================================================================
  // GATE 3: ELO ARENA DWELL TIMER, 0.25x DAMPING, 10s COOLDOWN, FEEDBACK
  // =========================================================================
  function pickNextEloPair() {
    const eligible = state.submissions.filter((s) => s.status !== "PENDING");
    const idxA = Math.floor(Math.random() * eligible.length);
    let idxB = Math.floor(Math.random() * eligible.length);
    if (idxB === idxA) idxB = (idxA + 1) % eligible.length;
    state.eloPair = [eligible[idxA].id, eligible[idxB].id];
    state.eloPairStartMs = performance.now();
  }

  function renderEloCards() {
    const left = findSub(state.eloPair[0]);
    const right = findSub(state.eloPair[1]);

    document.getElementById("eloLeftTitle").textContent = `${left.id} ${left.title}`;
    document.getElementById("eloLeftRating").textContent = `ELO ${Math.round(left.eloRating)}`;
    document.getElementById("eloLeftSlots").innerHTML = SLOT_LABELS.map((lbl, idx) => `
      <div class="slot-row">
        <div class="slot-label">${escapeHtml(lbl)}</div>
        <div class="slot-val">${escapeHtml(left.slots[idx])}</div>
      </div>
    `).join("");

    document.getElementById("eloRightTitle").textContent = `${right.id} ${right.title}`;
    document.getElementById("eloRightRating").textContent = `ELO ${Math.round(right.eloRating)}`;
    document.getElementById("eloRightSlots").innerHTML = SLOT_LABELS.map((lbl, idx) => `
      <div class="slot-row">
        <div class="slot-label">${escapeHtml(lbl)}</div>
        <div class="slot-val">${escapeHtml(right.slots[idx])}</div>
      </div>
    `).join("");

    // Progress & Bias
    const pct = Math.min(1, state.eloValidVotes / 10);
    document.getElementById("noVoteProgressBar").style.transform = `scaleX(${pct})`;
    document.getElementById("noVoteProgressLabel").textContent =
      `본인 팀 유효 투표: ${state.eloValidVotes} / 10회 (스킵 ${state.eloSkips}회 미인정)`;
    const badge = document.getElementById("noVoteStatusBadge");
    if (state.eloValidVotes >= 10) {
      badge.className = "status-tag status-tag--pass";
      badge.innerHTML = `${SVG_ICONS.check} 요건 충족 (득표 보호)`;
    } else {
      badge.className = "status-tag status-tag--warn";
      badge.innerHTML = `${SVG_ICONS.alert} 미달 (${10 - state.eloValidVotes}회 남음)`;
    }

    const totalDir = state.eloLeftClicks + state.eloRightClicks;
    const lPct = totalDir ? Math.round((state.eloLeftClicks / totalDir) * 100) : 50;
    const rPct = totalDir ? 100 - lPct : 50;
    const biasWarn = totalDir >= 6 && (lPct >= 85 || rPct >= 85) ? " [편향 경고 >85%]" : "";
    document.getElementById("eloDirectionBias").textContent = `좌/우 비율: ${lPct}% / ${rPct}%${biasWarn}`;
    document.getElementById("eloStreakCounter").textContent = `연속 초고속 클릭: ${state.eloFastStreak} / 3회`;
    document.getElementById("eloStatsSummary").textContent =
      `감쇠 투표(0.25x): ${state.eloDampedVotes}건 / 전체 팀 완수율: ${state.eloValidVotes >= 10 ? "90.0% (27/30팀)" : "86.7% (26/30팀)"}`;
  }

  function castEloVote(side) {
    const now = performance.now();
    if (now < state.eloCooldownUntilMs) {
      showToast("10초 쿨다운 잠금 중입니다. 카운트다운 종료 후 투표하세요.", "danger");
      return;
    }

    const dwellMs = Math.round(now - state.eloPairStartMs);
    const isFast = dwellMs < 5000;
    const weight = isFast ? 0.25 : 1.0;

    const left = findSub(state.eloPair[0]);
    const right = findSub(state.eloPair[1]);
    const winner = side === "left" ? left : right;
    const loser = side === "left" ? right : left;

    // Weighted Bradley-Terry / ELO update
    const expectedW = 1 / (1 + Math.pow(10, (loser.eloRating - winner.eloRating) / 400));
    const kEff = 32 * weight;
    const delta = Number((kEff * (1 - expectedW)).toFixed(1));
    winner.eloRating = Number((winner.eloRating + delta).toFixed(1));
    loser.eloRating = Number((loser.eloRating - delta).toFixed(1));

    state.eloValidVotes += 1;
    if (side === "left") state.eloLeftClicks += 1;
    else state.eloRightClicks += 1;

    if (isFast) {
      state.eloDampedVotes += 1;
      state.eloFastStreak += 1;
      appendAudit(
        "Gate 3",
        `${winner.id} vs ${loser.id}`,
        `초고속 클릭(${dwellMs}ms < 5000ms) 감지 -> 가중치 0.25x 감쇠 (ΔELO +${delta})`,
        `연속 ${state.eloFastStreak}회 초고속 투표`
      );
      if (state.eloFastStreak >= 3) {
        state.eloCooldownUntilMs = now + 10000;
        state.eloFastStreak = 0;
        appendAudit("Gate 3", "VOTER-SESSION", "3회 연속 <5초 클릭 -> 10초 쿨다운 잠금 발동", "무지성 클릭 방어 소프트 가드");
        showToast("3회 연속 5초 미만 클릭 감지! 10초 쿨다운 잠금이 활성화되었습니다.", "danger");
      } else {
        showToast(`체류 ${ (dwellMs / 1000).toFixed(2) }초 (<5초) — 가중치 0.25x 감쇠 적용 (연속 ${state.eloFastStreak}/3회)`, "warn");
      }
    } else {
      state.eloFastStreak = 0;
      appendAudit(
        "Gate 3",
        `${winner.id} vs ${loser.id}`,
        `정상 ELO 투표 확정 (체류 ${(dwellMs / 1000).toFixed(2)}s, 가중치 1.0x, ΔELO +${delta})`,
        "5초 이상 검토 통과"
      );
      showToast(`정상 투표 반영 (체류 ${(dwellMs / 1000).toFixed(2)}s, 가중치 1.0x): ${winner.id} +${delta}`, "success");
    }

    pickNextEloPair();
    renderAll();
  }

  function tickDwellTimer() {
    const now = performance.now();
    const cooldownRem = Math.max(0, state.eloCooldownUntilMs - now);
    const cdBox = document.getElementById("eloCooldownBanner");
    const btnL = document.getElementById("btnVoteLeft");
    const btnR = document.getElementById("btnVoteRight");

    if (cooldownRem > 0) {
      cdBox.classList.add("active");
      document.getElementById("eloCooldownSec").textContent = `${(cooldownRem / 1000).toFixed(1)}s`;
      btnL.disabled = true;
      btnR.disabled = true;
    } else {
      cdBox.classList.remove("active");
      btnL.disabled = false;
      btnR.disabled = false;
    }

    const elapsedMs = Math.max(0, now - state.eloPairStartMs);
    const elapsedSec = elapsedMs / 1000;
    const clockEl = document.getElementById("eloDwellClock");
    const barEl = document.getElementById("eloDwellBar");
    const statusEl = document.getElementById("eloDwellStatus");
    if (clockEl && barEl && statusEl) {
      clockEl.textContent = `${elapsedSec.toFixed(2)}s (${Math.round(elapsedMs)}ms)`;
      const ratio = Math.min(1, elapsedMs / 5000);
      barEl.style.transform = `scaleX(${ratio})`;
      if (elapsedMs >= 5000) {
        barEl.classList.add("meter-fill--safe");
        statusEl.textContent = "5.00초 경과 확인 — 정상 가중치 1.00x 적용 가능";
      } else {
        barEl.classList.remove("meter-fill--safe");
        statusEl.textContent = `5.00초 미만 클릭 시 즉시 0.25x 감쇠 (${(5 - elapsedSec).toFixed(2)}초 남음)`;
      }
    }
  }

  function renderFeedbackSection(ranked) {
    const locked = document.getElementById("feedbackLockedView");
    const unlocked = document.getElementById("feedbackUnlockedView");
    locked.hidden = state.feedbackReleased;
    unlocked.hidden = !state.feedbackReleased;

    if (!state.feedbackReleased) return;

    const sel = document.getElementById("feedbackSelect");
    const ordered = [...ranked].sort((a, b) => a.rank - b.rank);
    sel.innerHTML = ordered.map((s) => {
      const outcome = s.rank <= 25 && s.status !== "PENDING" ? "본선 진출" : "탈락 (1p 피드백 제공)";
      return `<option value="${s.id}" ${s.id === state.selectedFeedbackId ? "selected" : ""}>${s.rank}위 ${s.id} ${s.team} [${outcome}]</option>`;
    }).join("");

    const item = findRanked(state.selectedFeedbackId, ranked);
    const isPassed = item.rank <= 25 && item.status !== "PENDING";
    const sheet = document.getElementById("feedbackReportSheet");
    sheet.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding-bottom:10px; border-bottom:var(--rule-hair) solid var(--color-rule);">
        <div>
          <strong style="font-size:var(--text-lg);">${escapeHtml(item.id)} ${escapeHtml(item.title)}</strong>
          <div class="panel-sub">팀명: ${escapeHtml(item.team)} / 분야: ${escapeHtml(item.domain)} / 최종 순위: ${item.rank}위 (${isPassed ? "상위 25위 진출" : "커트라인 미달 — 탈락자 100% 피드백 대상"})</div>
        </div>
        <div class="mono-val" style="font-weight:700; color:var(--color-accent-deep);">최종 ${item.composite}점 (LLM ${item.llmAvg} / 인간 ${item.human} / ELO ${Math.round(item.eloRating)})</div>
      </div>

      <div class="split-grid" style="margin-top:12px;">
        <div>
          <div class="kpi-label">원문 근거 인용 강점 (2건)</div>
          <p style="font-size:var(--text-sm); margin-top:4px;">1) [p.1] ${escapeHtml(item.evidence.problem)}</p>
          <p style="font-size:var(--text-sm); margin-top:4px;">2) [p.7] ${escapeHtml(item.evidence.solution)}</p>
        </div>
        <div>
          <div class="kpi-label">보완 권고 및 다음 해커톤 액션 플랜</div>
          <p style="font-size:var(--text-sm); margin-top:4px;">1) [p.14] ${escapeHtml(item.evidence.feasibility)}</p>
          <p style="font-size:var(--text-sm); margin-top:4px;">2) [검증 KPI] ${escapeHtml(item.evidence.impact)}${item.calibrated ? ` (심사위원 보정 사유: ${escapeHtml(item.calibratedReasons.join(", "))})` : ""}</p>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // AUDIT LOG & DOWNLOAD EXPORTS
  // =========================================================================
  function renderAuditTable() {
    const tbody = document.getElementById("auditTableBody");
    tbody.innerHTML = state.auditLog.map((row) => `
      <tr>
        <td class="mono-val">${escapeHtml(row.ts)}</td>
        <td><strong>${escapeHtml(row.gate)}</strong></td>
        <td>${escapeHtml(row.role)}</td>
        <td class="mono-val">${escapeHtml(row.targetId)}</td>
        <td>${escapeHtml(row.action)}</td>
        <td>${escapeHtml(row.reason)}</td>
        <td class="mono-val">${escapeHtml(row.chainHash)}</td>
      </tr>
    `).join("");
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportAuditCsv() {
    const header = ["timestamp", "gate", "role", "target_id", "action", "reason", "prev_hash", "chain_hash"];
    const lines = [header.join(",")].concat(
      state.auditLog.map((r) => [r.ts, r.gate, r.role, r.targetId, r.action, r.reason, r.prevHash, r.chainHash]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    );
    triggerDownload("judgeloop_audit_log.csv", "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
    showToast("감사로그 CSV 파일이 다운로드되었습니다.", "success");
  }

  function exportAuditJson() {
    triggerDownload("judgeloop_audit_log.json", JSON.stringify(state.auditLog, null, 2), "application/json;charset=utf-8");
    showToast("감사로그 JSON 파일이 다운로드되었습니다.", "success");
  }

  function exportRankingCsv() {
    const ranked = getRanked().sort((a, b) => a.rank - b.rank);
    const header = ["rank", "id", "team", "status", "llm_avg", "sigma", "human", "composite", "abs_delta", "priority", "elo_rating", "calibrated"];
    const lines = [header.join(",")].concat(
      ranked.map((s) => [s.rank, s.id, s.team, s.status, s.llmAvg, s.sigma, s.human, s.composite, s.absDelta, s.priority, Math.round(s.eloRating), s.calibrated]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    );
    triggerDownload("judgeloop_30_rankings.csv", "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
    showToast("실시간 30건 랭킹 CSV가 다운로드되었습니다.", "success");
  }

  function exportSponsorReportJson() {
    const ranked = getRanked().sort((a, b) => a.rank - b.rank);
    const report = {
      generatedAt: formatNow(),
      platform: "DAKER JudgeLoop Zero-Key MVP",
      feedbackReleased: state.feedbackReleased,
      summary: {
        totalSubmissions: ranked.length,
        passCount: ranked.filter((s) => s.status === "PASS").length,
        warnCount: ranked.filter((s) => s.status === "WARN").length,
        pendingCount: ranked.filter((s) => s.status === "PENDING").length,
        calibratedCount: ranked.filter((s) => s.calibrated).length,
        eloValidVotes: state.eloValidVotes,
        eloDampedVotes: state.eloDampedVotes
      },
      top10: ranked.slice(0, 10).map((s) => ({ rank: s.rank, id: s.id, team: s.team, composite: s.composite, elo: Math.round(s.eloRating) })),
      auditEntries: state.auditLog.length
    };
    triggerDownload("judgeloop_sponsor_report.json", JSON.stringify(report, null, 2), "application/json;charset=utf-8");
    showToast("발주처 요약 결과보고서 JSON이 다운로드되었습니다.", "success");
  }

  // =========================================================================
  // MODALS: 5 FAILURE PRESETS, 2-STEP FINAL SUBMIT, ELO ORIGINAL COMPARE
  // =========================================================================
  function openPresetsModal() {
    const container = document.getElementById("presetCardsContainer");
    container.innerHTML = Data.FAILURE_PRESETS.map((p) => `
      <div class="ledger-row" style="border:var(--rule-hair) solid var(--color-rule-2); border-radius:var(--radius-input);">
        <div>
          <div class="ledger-row-title">${escapeHtml(p.title)} (${escapeHtml(p.submissionId)})</div>
          <div class="ledger-row-sub">${escapeHtml(p.summary)}</div>
          <div class="ledger-row-sub" style="color:var(--color-accent-deep);">${escapeHtml(p.actionHint)}</div>
        </div>
        <button type="button" class="key key--sm key--primary" data-load-preset="${p.submissionId}" data-preset-code="${p.code}">즉시 로드</button>
      </div>
    `).join("");

    container.querySelectorAll("button[data-load-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const subId = btn.dataset.loadPreset;
        const code = btn.dataset.presetCode;
        state.selectedGate1Id = subId;
        state.gate1Filter = "FAILURES";
        document.querySelectorAll("#gate1Filters .filter-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.filter === "FAILURES");
        });
        if (code === "F2_INJECTION_XRAY" || code === "F3_SCANNED_PDF") {
          setRole("operator", false);
        } else {
          setRole("participant", false);
        }
        setGate("gate1");
        document.getElementById("modalPresets").classList.remove("open");
        showToast(`장애 시나리오 [${code}] (${subId}) 로드 완료`, "warn");
      });
    });

    document.getElementById("modalPresets").classList.add("open");
  }

  function openFinalSubmitModal() {
    const sub = findSub(state.selectedGate1Id);
    const body = document.getElementById("finalSubmitBody");
    const hasWarn = sub.urlStatus === "BLANK_500B" || sub.status === "PENDING" || (sub.failureCode === "F5_CONCURRENT_OVERWRITE" && sub.activeVersion === "v3");
    body.innerHTML = `
      <div class="notice-strip ${hasWarn ? "notice-strip--warn" : "notice-strip--safe"}">
        <span><strong>Step 1. Pre-Flight 상태 확인:</strong> ${escapeHtml(sub.id)} (${escapeHtml(sub.team)}) / 현재 ${sub.submitState === "DRAFT" ? "임시저장" : "최종제출"} / 활성 버전 ${sub.activeVersion} / 상태 ${sub.status}</span>
      </div>
      ${hasWarn ? `<div class="notice-strip notice-strip--danger"><span>주의: 미해결 경고(500B 빈화면 또는 동시편집 충돌/Pending)가 감지되었습니다. 해결 후 제출을 권고합니다.</span></div>` : ""}
      <div style="margin-top:10px; display:flex; flex-direction:column; gap:8px; font-size:var(--text-sm);">
        <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
          <input type="checkbox" id="chkLeaderRole" checked>
          [권한 확인] 팀장(Team Leader) 권한으로 본 최종 스냅샷 제출에 동의합니다.
        </label>
        <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
          <input type="checkbox" id="chkFinalLock">
          [Step 2 최종 확인] 임시저장에서 '최종제출 확정'으로 상태를 잠그며, SHA-256 스냅샷을 봉인합니다.
        </label>
      </div>
    `;
    document.getElementById("modalFinalSubmit").classList.add("open");
  }

  function openCompareModal() {
    const left = findSub(state.eloPair[0]);
    const right = findSub(state.eloPair[1]);
    const grid = document.getElementById("compareModalGrid");
    grid.innerHTML = [left, right].map((s, idx) => `
      <div class="doc-pane" style="max-height:56vh;">
        <div class="doc-section">
          <div class="doc-section-head">${idx === 0 ? "좌측 후보 원문" : "우측 후보 원문"}: ${escapeHtml(s.id)} ${escapeHtml(s.title)}</div>
          <div class="panel-sub">${escapeHtml(s.team)} / ${s.pages}p / 텍스트 밀도 ${s.textDensity}%</div>
        </div>
        ${s.docPages.map((pg) => `
          <div class="doc-section">
            <div class="doc-section-head">${escapeHtml(pg.heading)}</div>
            ${pg.spans.map((sp) => `<span class="evidence-span">${escapeHtml(sp.text)}</span>`).join("")}
          </div>
        `).join("")}
      </div>
    `).join("");
    document.getElementById("modalCompare").classList.add("open");
  }

  // =========================================================================
  // RENDER ALL & EVENT BINDING
  // =========================================================================
  function renderAll() {
    const ranked = getRanked();
    renderKpis(ranked);
    renderGate1(ranked);
    renderGate2(ranked);
    renderEloCards();
    renderFeedbackSection(ranked);
    renderAuditTable();
  }

  function bindEvents() {
    // Role buttons
    document.querySelectorAll(".role-btn").forEach((btn) => {
      btn.addEventListener("click", () => setRole(btn.dataset.role, true));
    });

    // Gate tabs
    document.querySelectorAll(".gate-tab").forEach((tab) => {
      tab.addEventListener("click", () => setGate(tab.dataset.gate));
    });

    // Failure presets modal
    document.getElementById("btnLoadFailurePresets").addEventListener("click", openPresetsModal);
    document.getElementById("btnClosePresets").addEventListener("click", () => document.getElementById("modalPresets").classList.remove("open"));
    document.getElementById("btnClosePresetsFoot").addEventListener("click", () => document.getElementById("modalPresets").classList.remove("open"));
    document.getElementById("btnResetAllDemo").addEventListener("click", () => {
      initState();
      document.getElementById("modalPresets").classList.remove("open");
      renderAll();
      runSyntheticPdfTest("normal");
      showToast("30건 프리셋과 5대 장애 시나리오가 초기 상태로 복원되었습니다.", "success");
    });

    // Gate 1 PDF Dropzone
    const dropzone = document.getElementById("pdfDropzone");
    const fileInput = document.getElementById("pdfFileInput");
    dropzone.addEventListener("click", () => fileInput.click());
    dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) handlePdfFile(e.target.files[0]);
    });
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handlePdfFile(e.dataTransfer.files[0]);
      }
    });

    // Synthetic PDF byte tests
    document.getElementById("btnSampleNormal").addEventListener("click", () => runSyntheticPdfTest("normal"));
    document.getElementById("btnSampleInjection").addEventListener("click", () => runSyntheticPdfTest("injection"));
    document.getElementById("btnSampleEncrypted").addEventListener("click", () => runSyntheticPdfTest("encrypted"));
    document.getElementById("btnSampleScanned").addEventListener("click", () => runSyntheticPdfTest("scanned"));

    // Gate 1 URL check & Zero-Key fix
    document.getElementById("btnCheckUrl").addEventListener("click", () => {
      const sub = findSub(state.selectedGate1Id);
      const urlVal = document.getElementById("urlCheckInput").value.trim();
      if (/blank|empty|500/i.test(urlVal)) {
        sub.urlStatus = "BLANK_500B";
        sub.domBytes = 500;
        sub.status = "WARN";
        appendAudit("Gate 1", sub.id, `URL 실렌더링 검증: 500B 빈화면 탐지 (${urlVal})`, "DOM 크기 ≤ 500B");
        showToast("URL 실렌더링 경고: HTTP 200 OK이나 DOM 500B 빈 화면이 감지되었습니다.", "danger");
      } else {
        sub.urlStatus = "OK";
        sub.domBytes = Math.max(48000, sub.domBytes);
        if (sub.status === "WARN" && sub.failureCode === "F1_BLANK_500B") sub.status = "PASS";
        appendAudit("Gate 1", sub.id, `URL 실렌더링 검증 통과 (${sub.domBytes} bytes)`, urlVal);
        showToast("URL 실렌더링 정상 통과 (500B 빈화면 아님 확인).", "success");
      }
      renderAll();
    });

    document.getElementById("btnFixBlankUrl").addEventListener("click", () => {
      const sub = findSub(state.selectedGate1Id);
      sub.urlStatus = "OK";
      sub.domBytes = 76400;
      if (sub.failureCode === "F1_BLANK_500B") sub.status = "PASS";
      appendAudit("Gate 1", sub.id, "Zero-Key 정적 폴백 배포 적용 -> DOM 76,400 bytes 정상 복구", "500B 빈화면 해소");
      renderAll();
      showToast(`${sub.id} Zero-Key 폴백 복구 완료 (500B -> 76,400 bytes PASS)`, "success");
    });

    // Gate 1 Version Rollback
    document.getElementById("btnRollbackV2").addEventListener("click", () => {
      const sub = findSub(state.selectedGate1Id);
      sub.activeVersion = "v2";
      if (sub.failureCode === "F5_CONCURRENT_OVERWRITE") sub.status = "PASS";
      appendAudit("Gate 1", sub.id, "v2 안전 스냅샷(hash d47e8b)으로 1-클릭 롤백 완료", "동시편집 덮어쓰기 충돌 복구");
      renderAll();
      showToast(`${sub.id} v2 안전본 롤백 완료 — 유실 섹션이 복원되었습니다.`, "success");
    });

    // Gate 1 2-Step Final Submit Modal
    document.getElementById("btnOpenFinalSubmit").addEventListener("click", openFinalSubmitModal);
    document.getElementById("btnCloseFinalSubmit").addEventListener("click", () => document.getElementById("modalFinalSubmit").classList.remove("open"));
    document.getElementById("btnFinalSubmitCancel").addEventListener("click", () => document.getElementById("modalFinalSubmit").classList.remove("open"));
    document.getElementById("btnFinalSubmitConfirm").addEventListener("click", () => {
      const leaderOk = document.getElementById("chkLeaderRole").checked;
      const finalOk = document.getElementById("chkFinalLock").checked;
      if (!leaderOk || !finalOk) {
        showToast("2단계 확인 체크박스를 모두 선택해야 최종제출이 확정됩니다.", "warn");
        return;
      }
      const sub = findSub(state.selectedGate1Id);
      sub.submitState = "FINAL";
      if (sub.failureCode === "F4_DRAFT_ABANDONED") sub.status = "PASS";
      appendAudit("Gate 1", sub.id, "팀장 2단계 최종제출 확정 및 스냅샷 봉인", "임시저장 방치 해소");
      document.getElementById("modalFinalSubmit").classList.remove("open");
      renderAll();
      showToast(`${sub.id} 팀장 최종제출 확정 완료! (Gate 2 심사 대기열 인입)`, "success");
    });

    // Gate 1 Filter Pills
    document.querySelectorAll("#gate1Filters .filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.gate1Filter = btn.dataset.filter;
        document.querySelectorAll("#gate1Filters .filter-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderGate1(getRanked());
      });
    });

    // Gate 1 Operator Triage Actions
    const runTriage = (decision, newStatus, label) => {
      const reason = document.getElementById("triageReasonInput").value.trim();
      if (!reason) {
        showToast("운영진 판정 사유를 입력해야 감사로그에 기록할 수 있습니다.", "danger");
        return;
      }
      const sub = findSub(state.selectedGate1Id);
      sub.triageDecision = decision;
      sub.triageReason = reason;
      sub.status = newStatus;
      appendAudit("Gate 1 HITL", sub.id, `운영진 X-Ray 판정: ${label} (${newStatus})`, reason);
      document.getElementById("triageReasonInput").value = "";
      renderAll();
      showToast(`${sub.id} 운영진 판정 기록 완료: ${label}`, newStatus === "PASS" ? "success" : "warn");
    };
    document.getElementById("btnTriageApprove").addEventListener("click", () => runTriage("FALSE_POSITIVE_CLEARED", "PASS", "정상 복귀 (오탐 해제)"));
    document.getElementById("btnTriageClarify").addEventListener("click", () => runTriage("CLARIFICATION_REQUESTED", "WARN", "소명 및 재제출 요청"));
    document.getElementById("btnTriageHold").addEventListener("click", () => runTriage("VIOLATION_HELD", "PENDING", "규정 위반 보류 확정"));

    // Gate 2 Blind Toggle & Commit Calibration
    document.getElementById("btnToggleBlind").addEventListener("click", () => {
      state.blindMode = !state.blindMode;
      renderGate2(getRanked());
      showToast(state.blindMode ? "블라인드 모드 ON: AI 패널 점수가 마스킹되었습니다." : "블라인드 모드 OFF: AI 패널 점수 대조가 활성화되었습니다.", "success");
    });
    document.getElementById("btnCommitCalibration").addEventListener("click", commitCalibration);

    // Gate 3 ELO Arena Actions
    document.getElementById("btnVoteLeft").addEventListener("click", () => castEloVote("left"));
    document.getElementById("btnVoteRight").addEventListener("click", () => castEloVote("right"));
    document.getElementById("btnShufflePair").addEventListener("click", () => {
      state.eloPair = [state.eloPair[1], state.eloPair[0]];
      state.eloPairStartMs = performance.now();
      renderEloCards();
      showToast("순서 편향 방지를 위해 좌/우 후보 위치를 스왑했습니다.", "success");
    });
    document.getElementById("btnOpenOriginalCompare").addEventListener("click", openCompareModal);
    document.getElementById("btnCloseCompare").addEventListener("click", () => document.getElementById("modalCompare").classList.remove("open"));
    document.getElementById("btnCloseCompareFoot").addEventListener("click", () => document.getElementById("modalCompare").classList.remove("open"));
    document.getElementById("btnSkipPair").addEventListener("click", () => {
      state.eloSkips += 1;
      appendAudit("Gate 3", state.eloPair.join(" vs "), "ELO 비교 스킵 (No Vote, No Gain 유효 카운트 미인정)", "스킵 규칙 준수");
      pickNextEloPair();
      renderAll();
      showToast("스킵은 No Vote, No Gain 유효 투표 수에 합산되지 않습니다.", "warn");
    });
    document.getElementById("btnResetDwellFast").addEventListener("click", () => {
      state.eloPairStartMs = performance.now();
      showToast("타이머를 0.00초로 리셋했습니다. 지금 바로 좌/우 버튼을 눌러 <5초 감쇠 및 3연속 10초 쿨다운을 테스트하세요.", "warn");
    });
    document.getElementById("btnSendD6Alert").addEventListener("click", () => {
      appendAudit("Gate 3", "ELO-REMINDER", "No Vote, No Gain 미달 4팀 대상 D-6h 자동 경고 발송", "본인 득표 무효화 사고 사전 예방");
      renderAll();
      showToast("미달 4팀에게 D-6h No Vote, No Gain 경고 알림을 발송했습니다.", "success");
    });

    // Gate 3 Feedback Release Lock
    document.getElementById("btnApproveBatchFeedback").addEventListener("click", () => {
      if (state.role !== "operator") {
        setRole("operator", false);
        showToast("운영진 역할로 자동 전환했습니다. 검수 체크박스 확인 후 다시 클릭하세요.", "warn");
        return;
      }
      if (!document.getElementById("chkReleaseConfirm").checked) {
        showToast("중단 조건: 환각 근거 매칭 및 샘플 검수 확인 체크박스를 먼저 선택하세요.", "danger");
        return;
      }
      state.feedbackReleased = true;
      appendAudit("Gate 3 HITL", "ALL-30-TEAMS", "운영진 최종 승인 일괄 발행 완료 (탈락자 포함 30건 1p 피드백)", "Human-Gated Release 잠금 해제");
      renderAll();
      showToast("운영진 최종 승인 완료! 탈락자 포함 30건 전원 1페이지 근거형 피드백이 발행되었습니다.", "success");
    });

    document.getElementById("feedbackSelect").addEventListener("change", (e) => {
      state.selectedFeedbackId = e.target.value;
      renderFeedbackSection(getRanked());
    });

    // Downloads
    document.getElementById("btnExportAuditJson").addEventListener("click", exportAuditJson);
    document.getElementById("btnExportAuditCsv").addEventListener("click", exportAuditCsv);
    document.getElementById("btnExportRankingCsv").addEventListener("click", exportRankingCsv);
    document.getElementById("btnDownloadFeedbackJson").addEventListener("click", exportSponsorReportJson);
  }

  document.addEventListener("DOMContentLoaded", () => {
    initState();
    bindEvents();
    renderAll();
    runSyntheticPdfTest("normal");
    setInterval(tickDwellTimer, 100);
  });
})();
