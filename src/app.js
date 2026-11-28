import { initCalculator } from "./calculator.js";
import { escapeHtml, formatTime, gradeQuestion, isMtaAnswer, renderRichText, scorePaper } from "./grader.js";

const STORAGE_KEY = "gate_ga_non_cse_v1";
const THEME_KEY = "gate_ga_theme_v1";

const state = {
  catalog: [],
  paperCache: new Map(),
  progress: loadProgress(),
  theme: loadTheme(),
  view: "dashboard", // "dashboard" | "exam" | "review"
  filterStatus: "all", // "all" | "unsolved" | "solved"
  filterYear: "all",
  filterBranch: "all",
  searchQuery: "",
  timerMinutes: 15,
  activePaper: null,
  isMistakeDrill: false,
  currentIdx: 0,
  responses: {},
  qTimes: {},
  visited: new Set(),
  marked: new Set(),
  paused: false,
  timeLeftSec: 0,
  elapsedSec: 0,
  timerHandle: null,
};

let calcCtrl = null;
const appEl = document.getElementById("app");
const zoomModal = document.getElementById("zoom-modal");
const zoomImg = document.getElementById("zoom-img");
const zoomClose = document.getElementById("zoom-close");
const dialogOverlay = document.getElementById("dialog-overlay");
const dialogCard = document.getElementById("dialog-card");

function closeZoom() {
  zoomModal.classList.add("hidden");
}

function openZoom(src) {
  zoomImg.src = src;
  zoomModal.classList.remove("hidden");
}

zoomModal.addEventListener("click", closeZoom);
zoomClose?.addEventListener("click", closeZoom);

function closeDialog() {
  dialogOverlay.classList.add("hidden");
  dialogCard.innerHTML = "";
}

dialogOverlay.addEventListener("click", (e) => {
  if (e.target === dialogOverlay) closeDialog();
});

function showDialog({ title, bodyHtml, actions }) {
  dialogCard.innerHTML = `
    <h3 class="dialog-title">${title}</h3>
    <div class="dialog-body">${bodyHtml}</div>
    <div class="dialog-actions">
      ${actions
        .map(
          (a, i) =>
            `<button type="button" class="btn ${a.cls || ""}" data-dlg-act="${i}">${a.label}</button>`
        )
        .join("")}
    </div>
  `;
  dialogCard.querySelectorAll("[data-dlg-act]").forEach((btn) => {
    const act = actions[Number(btn.dataset.dlgAct)];
    btn.addEventListener("click", () => act.onClick());
  });
  dialogOverlay.classList.remove("hidden");
}

function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

function toggleTheme() {
  applyTheme(state.theme === "dark" ? "light" : "dark");
  render();
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        attempts: parsed.attempts || {},
        bookmarks: parsed.bookmarks || {},
        solvedDates: parsed.solvedDates || [],
      };
    }
  } catch {
    // ignore
  }
  return { attempts: {}, bookmarks: {}, solvedDates: [] };
}

function saveProgress() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function computeStreak(dates) {
  const uniq = [...new Set(dates)].sort().reverse();
  if (!uniq.length) return 0;
  const today = todayIso();
  const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (uniq[0] !== today && uniq[0] !== yest) return 0;
  let streak = 1;
  for (let i = 1; i < uniq.length; i++) {
    const prev = new Date(uniq[i - 1] + "T00:00:00Z").getTime();
    const cur = new Date(uniq[i] + "T00:00:00Z").getTime();
    if (Math.round((prev - cur) / 86400000) === 1) streak += 1;
    else break;
  }
  return streak;
}

function normalizeBranchGroup(branch) {
  return String(branch || "").replace(/[- ]?\d+$/, "");
}

async function fetchPaper(entry) {
  if (state.paperCache.has(entry.id)) {
    return state.paperCache.get(entry.id);
  }
  const res = await fetch(`./data/${entry.file}`);
  if (!res.ok) throw new Error(`Failed to load ${entry.file}`);
  const data = await res.json();
  state.paperCache.set(entry.id, data);
  return data;
}

function getNextRecommendedPaper(excludeId = null) {
  return (
    state.catalog.find((p) => p.id !== excludeId && !state.progress.attempts[p.id]) ||
    state.catalog.find((p) => p.id !== excludeId) ||
    state.catalog[0] ||
    null
  );
}

function getBookmarkedAndMistakeRefs() {
  const refs = new Map();
  for (const key of Object.keys(state.progress.bookmarks)) {
    if (!state.progress.bookmarks[key]) continue;
    const [paperId, qnoStr] = key.split(":");
    refs.set(key, { paperId, qno: Number(qnoStr) });
  }
  for (const [paperId, att] of Object.entries(state.progress.attempts)) {
    for (const d of att.details || []) {
      if (d.status === "wrong") {
        const key = `${paperId}:${d.qno}`;
        if (!refs.has(key)) refs.set(key, { paperId, qno: d.qno });
      }
    }
  }
  return [...refs.values()];
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function startTimer() {
  stopTimer();
  const isTimed = state.timerMinutes > 0 && !state.isMistakeDrill;
  state.timerHandle = setInterval(() => {
    if (state.paused) return;
    state.elapsedSec += 1;
    const curQ = state.activePaper?.questions?.[state.currentIdx];
    if (curQ) {
      state.qTimes[curQ.qno] = (state.qTimes[curQ.qno] || 0) + 1;
      const qTimeEl = document.getElementById("q-time-live");
      if (qTimeEl) qTimeEl.textContent = formatTime(state.qTimes[curQ.qno]);
    }
    const timerEl = document.getElementById("exam-timer");
    const timerWrap = document.getElementById("exam-timer-wrap");
    if (isTimed) {
      state.timeLeftSec -= 1;
      if (timerEl) timerEl.textContent = formatTime(state.timeLeftSec);
      if (timerWrap) {
        timerWrap.classList.toggle("warning", state.timeLeftSec <= 180 && state.timeLeftSec > 60);
        timerWrap.classList.toggle("danger", state.timeLeftSec <= 60);
      }
      if (state.timeLeftSec <= 0) {
        finalizeSubmit();
      }
    } else if (timerEl) {
      timerEl.textContent = formatTime(state.elapsedSec);
    }
  }, 1000);
}

async function startPaper(entry, mode = "exam") {
  const paper = await fetchPaper(entry);
  state.activePaper = paper;
  state.isMistakeDrill = false;
  state.currentIdx = 0;
  state.paused = false;

  if (mode === "review" && state.progress.attempts[paper.id]) {
    const att = state.progress.attempts[paper.id];
    state.responses = { ...(att.responses || {}) };
    state.qTimes = { ...(att.qTimes || {}) };
    state.elapsedSec = att.timeSpentSec || 0;
    state.view = "review";
    stopTimer();
    render();
    return;
  }

  state.responses = {};
  state.qTimes = {};
  state.visited = new Set([1]);
  state.marked = new Set();
  state.elapsedSec = 0;
  state.timeLeftSec = state.timerMinutes * 60;
  state.view = "exam";
  render();
  startTimer();
}

async function startMistakeDrill() {
  const refs = getBookmarkedAndMistakeRefs();
  if (!refs.length) return;
  const byPaper = new Map();
  for (const r of refs) {
    if (!byPaper.has(r.paperId)) byPaper.set(r.paperId, []);
    byPaper.get(r.paperId).push(r.qno);
  }
  const drillQuestions = [];
  for (const [paperId, qnos] of byPaper.entries()) {
    const entry = state.catalog.find((p) => p.id === paperId);
    if (!entry) continue;
    const paper = await fetchPaper(entry);
    for (const qno of qnos) {
      const q = paper.questions.find((item) => item.qno === qno);
      if (q) {
        drillQuestions.push({
          ...q,
          origPaperId: paper.id,
          origQno: q.qno,
          origYear: paper.year,
          origBranch: paper.branch,
          origSource: paper.source,
          qno: drillQuestions.length + 1,
        });
      }
    }
  }
  if (!drillQuestions.length) return;
  state.activePaper = {
    id: "DRILL-REVIEW",
    year: "Mixed",
    branch: "Mistakes & Bookmarks",
    session: "",
    questions: drillQuestions,
  };
  state.isMistakeDrill = true;
  state.currentIdx = 0;
  state.paused = false;
  state.responses = {};
  state.qTimes = {};
  state.visited = new Set([1]);
  state.marked = new Set();
  state.elapsedSec = 0;
  state.timeLeftSec = 0;
  state.view = "exam";
  render();
  startTimer();
}

function finalizeSubmit() {
  closeDialog();
  stopTimer();
  state.paused = false;
  const result = scorePaper(state.activePaper, state.responses);
  if (!state.isMistakeDrill) {
    state.progress.attempts[state.activePaper.id] = {
      ...result,
      timeSpentSec: state.elapsedSec,
      qTimes: { ...state.qTimes },
      date: todayIso(),
      responses: { ...state.responses },
    };
    if (!state.progress.solvedDates.includes(todayIso())) {
      state.progress.solvedDates.push(todayIso());
    }
    saveProgress();
  }
  state.view = "review";
  state.currentIdx = 0;
  render();
}

function promptSubmitExam() {
  const total = state.activePaper.questions.length;
  const answered = state.activePaper.questions.filter(
    (q) => String(state.responses[q.qno] ?? "").trim() !== ""
  ).length;
  const marked = state.marked.size;
  const unattempted = total - answered;

  showDialog({
    title: "Submit Mock Test?",
    bodyHtml: `
      <p style="margin:0 0 0.5rem;">Review your attempt counts before locking in your answers:</p>
      <div class="dialog-summary-grid">
        <div class="dialog-stat"><strong style="color:var(--success)">${answered}</strong><span>Answered</span></div>
        <div class="dialog-stat"><strong style="color:var(--review)">${marked}</strong><span>Marked</span></div>
        <div class="dialog-stat"><strong style="color:var(--muted)">${unattempted}</strong><span>Unattempted</span></div>
      </div>
    `,
    actions: [
      { label: "Keep Solving", onClick: closeDialog },
      { label: "Submit Test", cls: "btn-success", onClick: finalizeSubmit },
    ],
  });
}

function promptLeaveExam() {
  showDialog({
    title: "Leave Current Test?",
    bodyHtml: `<p style="margin:0;">Your unsubmitted responses for <strong>${escapeHtml(state.activePaper.id)}</strong> will be discarded.</p>`,
    actions: [
      { label: "Stay in Test", onClick: closeDialog },
      {
        label: "Leave Test",
        cls: "btn-danger",
        onClick: () => {
          closeDialog();
          stopTimer();
          state.paused = false;
          calcCtrl.hide();
          state.view = "dashboard";
          render();
        },
      },
    ],
  });
}

function promptCustomTimer() {
  showDialog({
    title: "Set Custom Timer",
    bodyHtml: `
      <p style="margin:0 0 0.7rem;">Enter duration in minutes (1–180) for each 10-question mock set:</p>
      <input id="dlg-timer-input" class="nat-input" type="number" min="1" max="180" value="${state.timerMinutes || 15}" />
      <div class="filter-group" style="margin-top:0.4rem;">
        ${[12, 18, 22, 35, 45]
          .map((m) => `<button type="button" class="pill" data-quick-min="${m}">${m} min</button>`)
          .join("")}
      </div>
    `,
    actions: [
      { label: "Cancel", onClick: () => { closeDialog(); render(); } },
      {
        label: "Apply Timer",
        cls: "btn-primary",
        onClick: () => {
          const val = Number(document.getElementById("dlg-timer-input")?.value);
          if (Number.isFinite(val) && val >= 1 && val <= 180) {
            state.timerMinutes = Math.round(val);
          }
          closeDialog();
          render();
        },
      },
    ],
  });
  dialogCard.querySelectorAll("[data-quick-min]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const inp = document.getElementById("dlg-timer-input");
      if (inp) inp.value = btn.dataset.quickMin;
    })
  );
  document.getElementById("dlg-timer-input")?.focus();
}

function getPaletteStatusClass(q) {
  const qno = q.qno;
  if (state.view === "review") {
    const g = gradeQuestion(q, state.responses[qno]);
    if (g.status === "correct") return "rev-correct";
    if (g.status === "wrong") return "rev-wrong";
    return "rev-skip";
  }
  const hasAns = String(state.responses[qno] ?? "").trim() !== "";
  const isMarked = state.marked.has(qno);
  const isVisited = state.visited.has(qno);
  if (hasAns && isMarked) return "answered-marked";
  if (isMarked) return "marked";
  if (hasAns) return "answered";
  if (isVisited) return "not-answered";
  return "";
}

function toggleBookmark(paperId, qno) {
  const key = `${paperId}:${qno}`;
  if (state.progress.bookmarks[key]) {
    delete state.progress.bookmarks[key];
  } else {
    state.progress.bookmarks[key] = true;
  }
  saveProgress();
  render();
}

function exportProgress() {
  const blob = new Blob([JSON.stringify(state.progress, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gate-aptitude-progress-${todayIso()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importProgress(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (data && typeof data === "object" && data.attempts) {
        state.progress = {
          attempts: data.attempts || {},
          bookmarks: data.bookmarks || {},
          solvedDates: data.solvedDates || [],
        };
        saveProgress();
        render();
      }
    } catch {
      showDialog({
        title: "Import Failed",
        bodyHtml: "<p style='margin:0;'>Selected file is not a valid progress JSON backup.</p>",
        actions: [{ label: "OK", cls: "btn-primary", onClick: closeDialog }],
      });
    }
  };
  reader.readAsText(file);
}

function themeIconSvg() {
  return state.theme === "dark"
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
}

function calcIconSvg() {
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8.01" y2="11"/><line x1="12" y1="11" x2="12.01" y2="11"/><line x1="16" y1="11" x2="16.01" y2="11"/><line x1="8" y1="15" x2="8.01" y2="15"/><line x1="12" y1="15" x2="12.01" y2="15"/><line x1="16" y1="15" x2="16.01" y2="15"/><line x1="8" y1="19" x2="8.01" y2="19"/><line x1="12" y1="19" x2="16" y2="19"/></svg>`;
}

function renderDashboard() {
  const attempts = Object.values(state.progress.attempts);
  const solvedCount = attempts.length;
  const totalPapers = state.catalog.length;
  const pctDone = totalPapers ? Math.round((solvedCount / totalPapers) * 100) : 0;
  const avgScore = solvedCount
    ? (attempts.reduce((acc, a) => acc + a.totalScore, 0) / solvedCount).toFixed(2)
    : "—";
  const totalCorrect = attempts.reduce((acc, a) => acc + a.correct, 0);
  const totalAttempted = attempts.reduce((acc, a) => acc + a.correct + a.wrong, 0);
  const accuracy = totalAttempted ? `${Math.round((totalCorrect / totalAttempted) * 100)}%` : "—";
  const streak = computeStreak(state.progress.solvedDates);
  const drillCount = getBookmarkedAndMistakeRefs().length;
  const nextPaper = getNextRecommendedPaper();
  const years = [...new Set(state.catalog.map((p) => p.year))].sort((a, b) => b - a);
  const branches = [...new Set(state.catalog.map((p) => normalizeBranchGroup(p.branch)))].sort();

  const qLower = state.searchQuery.trim().toLowerCase();
  const filtered = state.catalog.filter((p) => {
    const isSolved = Boolean(state.progress.attempts[p.id]);
    if (state.filterStatus === "solved" && !isSolved) return false;
    if (state.filterStatus === "unsolved" && isSolved) return false;
    if (state.filterYear !== "all" && String(p.year) !== state.filterYear) return false;
    if (state.filterBranch !== "all" && normalizeBranchGroup(p.branch) !== state.filterBranch) return false;
    if (qLower) {
      const hay = `${p.id} ${p.branch} ${p.branch_name} ${p.year}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const unsolvedPool = state.catalog.filter((p) => !state.progress.attempts[p.id]);

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <span class="brand-wrap">
          <span class="brand-mark">GA</span>
          <span>GATE Aptitude</span>
        </span>
        <span class="paper-pill">${totalPapers} Non-CSE Sets • ${totalPapers * 10} Qs</span>
      </div>
      <div class="topbar-right">
        <button id="btn-calc-dash" class="btn btn-ghost-dark btn-sm" type="button">${calcIconSvg()} Calculator</button>
        <button id="btn-theme" class="btn btn-ghost-dark btn-sm btn-icon" type="button" title="Toggle light/dark theme">${themeIconSvg()}</button>
        <button id="btn-export" class="btn btn-ghost-dark btn-sm" type="button">Export</button>
        <label class="btn btn-ghost-dark btn-sm" style="margin:0;">
          Import <input id="inp-import" type="file" accept="application/json" class="hidden" />
        </label>
      </div>
    </header>

    <main class="container">
      ${
        nextPaper
          ? `
        <section class="hero-card">
          <div class="hero-left">
            <div class="hero-eyebrow">Today's Recommended Set • 10 Qs • 15 Marks</div>
            <h1 class="hero-title">${escapeHtml(nextPaper.id)} — ${escapeHtml(nextPaper.branch_name)}</h1>
            <p class="hero-sub">Zero CSE overlap. Official GATE marking (+1/−0.33 and +2/−0.67) with authentic TCS iON calculator.</p>
            <div class="hero-progress-wrap">
              <div class="hero-progress-meta">
                <span>Archive Progress</span>
                <span class="mono">${solvedCount} / ${totalPapers} (${pctDone}%)</span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pctDone}%"></div></div>
            </div>
          </div>
          <div class="hero-actions">
            <div class="hero-action-row">
              <select id="sel-timer" class="select-dark" aria-label="Mock timer duration">
                ${[10, 15, 20, 25, 30]
                  .map((m) => `<option value="${m}" ${state.timerMinutes === m ? "selected" : ""}>${m} min timer</option>`)
                  .join("")}
                ${
                  ![0, 10, 15, 20, 25, 30].includes(state.timerMinutes)
                    ? `<option value="${state.timerMinutes}" selected>${state.timerMinutes} min (custom)</option>`
                    : ""
                }
                <option value="0" ${state.timerMinutes === 0 ? "selected" : ""}>Untimed</option>
                <option value="custom">Custom minutes…</option>
              </select>
              <button id="btn-start-next" class="btn btn-success btn-lg" type="button">Start Today's Paper →</button>
            </div>
            ${
              unsolvedPool.length > 1
                ? `<button id="btn-random" class="btn btn-ghost-dark btn-sm" type="button">Pick Random Unsolved Set</button>`
                : ""
            }
          </div>
        </section>
      `
          : ""
      }

      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-head"><span class="stat-label">Papers Solved</span></div>
          <div class="stat-value mono">${solvedCount} <span style="font-size:0.95rem;color:var(--muted)">/ ${totalPapers}</span></div>
          <div class="stat-sub">${totalPapers - solvedCount} unspoiled papers left</div>
        </div>
        <div class="stat-card">
          <div class="stat-head"><span class="stat-label">Average Score</span></div>
          <div class="stat-value mono">${avgScore} <span style="font-size:0.95rem;color:var(--muted)">/ 15</span></div>
          <div class="stat-sub">Official GATE negative marking</div>
        </div>
        <div class="stat-card">
          <div class="stat-head"><span class="stat-label">Overall Accuracy</span></div>
          <div class="stat-value mono">${accuracy}</div>
          <div class="stat-sub">${totalCorrect} correct of ${totalAttempted} attempted</div>
        </div>
        <div class="stat-card">
          <div class="stat-head"><span class="stat-label">Streak & Mistake Drill</span></div>
          <div class="stat-value mono">${streak} day${streak === 1 ? "" : "s"}</div>
          <div class="stat-sub">
            ${
              drillCount > 0
                ? `<button id="btn-drill" class="btn btn-sm btn-primary" type="button">Drill ${drillCount} Mistakes / Stars</button>`
                : "Bookmark or finish a test to unlock drills"
            }
          </div>
        </div>
      </section>

      <div class="toolbar">
        <div class="filter-group">
          <button class="pill ${state.filterStatus === "all" ? "active" : ""}" data-status="all">All (${totalPapers})</button>
          <button class="pill ${state.filterStatus === "unsolved" ? "active" : ""}" data-status="unsolved">Unsolved (${totalPapers - solvedCount})</button>
          <button class="pill ${state.filterStatus === "solved" ? "active" : ""}" data-status="solved">Solved (${solvedCount})</button>
        </div>
        <div class="filter-group">
          <input id="inp-search" class="search-input" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="Search paper / branch…" />
          <select id="sel-branch" class="filter-select" aria-label="Filter by branch">
            <option value="all" ${state.filterBranch === "all" ? "selected" : ""}>All Branches</option>
            ${branches
              .map((b) => `<option value="${b}" ${state.filterBranch === b ? "selected" : ""}>${b}</option>`)
              .join("")}
          </select>
          <select id="sel-year" class="filter-select" aria-label="Filter by year">
            <option value="all" ${state.filterYear === "all" ? "selected" : ""}>All Years</option>
            ${years
              .map((y) => `<option value="${y}" ${state.filterYear === String(y) ? "selected" : ""}>${y}</option>`)
              .join("")}
          </select>
        </div>
      </div>

      <section class="papers-grid">
        ${
          filtered.length === 0
            ? `<div class="empty-state">No papers match your current filters. Try clearing your search or selecting "All".</div>`
            : filtered
                .map((p) => {
                  const att = state.progress.attempts[p.id];
                  const sourceTag = p.source === "official_pdf" ? "Official PDF" : "Practice Archive";
                  const scorePct = att ? Math.max(0, Math.min(100, (att.totalScore / att.maxMarks) * 100)) : 0;
                  return `
                  <article class="paper-card ${att ? "solved" : ""}">
                    <div>
                      <div class="paper-top">
                        <div>
                          <div class="paper-id">${escapeHtml(p.id)}</div>
                          <div class="paper-meta">${escapeHtml(p.branch_name)}</div>
                          <div class="paper-meta">${p.year} • ${sourceTag}${att ? ` • ${formatTime(att.timeSpentSec || 0)}` : ""}</div>
                        </div>
                        ${
                          att
                            ? `<span class="badge badge-success mono">${att.totalScore} / ${att.maxMarks}</span>`
                            : `<span class="badge badge-neutral">10 Qs</span>`
                        }
                      </div>
                      ${
                        att
                          ? `<div class="paper-score-bar"><div class="paper-score-fill" style="width:${scorePct}%"></div></div>`
                          : ""
                      }
                    </div>
                    <div class="paper-actions">
                      <button class="btn btn-sm ${att ? "" : "btn-primary"}" data-start="${escapeHtml(p.id)}" type="button">
                        ${att ? "Retake" : "Start Mock"}
                      </button>
                      ${
                        att
                          ? `<button class="btn btn-sm btn-primary" data-review="${escapeHtml(p.id)}" type="button">Review (${att.correct}/${p.question_count})</button>`
                          : ""
                      }
                    </div>
                  </article>`;
                })
                .join("")
        }
      </section>
    </main>
  `;

  appEl.querySelector("#btn-calc-dash")?.addEventListener("click", () => calcCtrl.toggle());
  appEl.querySelector("#btn-theme")?.addEventListener("click", toggleTheme);
  appEl.querySelector("#btn-export")?.addEventListener("click", exportProgress);
  appEl.querySelector("#inp-import")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importProgress(file);
  });
  appEl.querySelector("#sel-timer")?.addEventListener("change", (e) => {
    if (e.target.value === "custom") {
      promptCustomTimer();
      return;
    }
    state.timerMinutes = Number(e.target.value);
  });
  appEl.querySelector("#btn-start-next")?.addEventListener("click", () => {
    if (nextPaper) startPaper(nextPaper, "exam");
  });
  appEl.querySelector("#btn-random")?.addEventListener("click", () => {
    if (!unsolvedPool.length) return;
    const pick = unsolvedPool[Math.floor(Math.random() * unsolvedPool.length)];
    startPaper(pick, "exam");
  });
  appEl.querySelector("#btn-drill")?.addEventListener("click", startMistakeDrill);
  appEl.querySelectorAll("[data-status]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.filterStatus = btn.dataset.status;
      render();
    })
  );
  appEl.querySelector("#sel-year")?.addEventListener("change", (e) => {
    state.filterYear = e.target.value;
    render();
  });
  appEl.querySelector("#sel-branch")?.addEventListener("change", (e) => {
    state.filterBranch = e.target.value;
    render();
  });
  appEl.querySelector("#inp-search")?.addEventListener("input", (e) => {
    const pos = e.target.selectionStart;
    state.searchQuery = e.target.value;
    render();
    const inp = document.getElementById("inp-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(pos, pos);
    }
  });
  appEl.querySelectorAll("[data-start]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const entry = state.catalog.find((p) => p.id === btn.dataset.start);
      if (entry) startPaper(entry, "exam");
    })
  );
  appEl.querySelectorAll("[data-review]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const entry = state.catalog.find((p) => p.id === btn.dataset.review);
      if (entry) startPaper(entry, "review");
    })
  );
}

function renderQuestionInput(q, isReview, grade) {
  const qno = q.qno;
  const userAns = state.responses[qno] ?? "";
  const qtype = (q.type || "MCQ").toUpperCase();
  const hasRichOptions = Array.isArray(q.options) && q.options.length > 0;
  const acceptedList = String(q.answer || "")
    .toUpperCase()
    .split(/\s*(?:OR|;|,|\/)\s*/)
    .filter(Boolean);

  if (qtype === "NAT") {
    return `
      <div class="nat-box">
        <label for="nat-input" style="display:block;font-size:0.8rem;color:var(--muted);font-weight:700;margin-bottom:0.4rem;">
          NUMERICAL ANSWER (NAT)
        </label>
        <input id="nat-input" class="nat-input" type="text" value="${escapeHtml(userAns)}"
          placeholder="Type or use keypad…" ${isReview ? "readonly" : ""} />
        ${
          isReview
            ? ""
            : `<div class="nat-keypad">
                ${["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ".", "-", "⌫", "Clear"]
                  .map((k) => `<button type="button" class="nat-key" data-nat="${k}">${k}</button>`)
                  .join("")}
              </div>`
        }
      </div>
    `;
  }

  const letters = ["A", "B", "C", "D"];
  if (!hasRichOptions) {
    return `
      <div style="font-size:0.8rem;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:0.04em;margin-top:0.45rem;">
        Select Option
      </div>
      <div class="options-grid-compact">
        ${letters
          .map((L) => {
            const isSel = String(userAns).toUpperCase() === L;
            let cls = isSel ? "selected" : "";
            if (isReview) {
              if (acceptedList.includes(L) || isMtaAnswer(q.answer)) cls = "correct";
              else if (isSel && grade.status === "wrong") cls = "wrong";
            }
            return `<button type="button" class="opt-btn compact ${cls}" data-opt="${L}" ${isReview ? "disabled" : ""}>
              <span class="opt-letter">${L}</span> Option ${L}
            </button>`;
          })
          .join("")}
      </div>
    `;
  }

  return `
    <div class="options-list">
      ${letters
        .map((L, idx) => {
          const optText = q.options[idx] ?? "";
          const optImgs = (q.option_images && q.option_images[idx]) || [];
          const isSel = String(userAns).toUpperCase() === L;
          let cls = isSel ? "selected" : "";
          if (isReview) {
            if (acceptedList.includes(L) || isMtaAnswer(q.answer)) cls = "correct";
            else if (isSel && grade.status === "wrong") cls = "wrong";
          }
          return `
            <button type="button" class="opt-btn ${cls}" data-opt="${L}" ${isReview ? "disabled" : ""}>
              <span class="opt-letter">${L}</span>
              <div class="opt-content">
                ${renderRichText(optText)}
                ${optImgs.map((src) => `<img src="./data/${escapeHtml(src)}" alt="Option ${L}" />`).join("")}
              </div>
            </button>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderExamOrReview() {
  const paper = state.activePaper;
  const questions = paper.questions;
  const q = questions[state.currentIdx];
  const isReview = state.view === "review";
  const negMark = q.type === "NAT" ? "0" : q.marks === 2 ? "−0.67" : "−0.33";
  const grade = isReview ? gradeQuestion(q, state.responses[q.qno]) : null;
  const origPaperId = q.origPaperId || paper.id;
  const origQno = q.origQno || q.qno;
  const isBookmarked = Boolean(state.progress.bookmarks[`${origPaperId}:${origQno}`]);
  const summary = isReview ? scorePaper(paper, state.responses) : null;
  const nextUnsolved = isReview ? getNextRecommendedPaper(paper.id) : null;

  const isTimed = state.timerMinutes > 0 && !state.isMistakeDrill;
  const timerText = isReview
    ? formatTime(state.elapsedSec)
    : isTimed
      ? formatTime(state.timeLeftSec)
      : formatTime(state.elapsedSec);

  const searchQuery = encodeURIComponent(
    `site:gateoverflow.in GATE ${q.origYear || paper.year} ${q.origBranch || paper.branch} General Aptitude Q${origQno}`
  );

  // Palette legend counts
  let cntAns = 0, cntNotAns = 0, cntMarked = 0, cntNotVis = 0;
  let cntRevCorr = 0, cntRevWrong = 0, cntRevSkip = 0;
  for (const item of questions) {
    const cls = getPaletteStatusClass(item);
    if (isReview) {
      if (cls === "rev-correct") cntRevCorr++;
      else if (cls === "rev-wrong") cntRevWrong++;
      else cntRevSkip++;
    } else {
      if (cls === "answered") cntAns++;
      else if (cls === "not-answered") cntNotAns++;
      else if (cls === "marked" || cls === "answered-marked") cntMarked++;
      else cntNotVis++;
    }
  }

  const scorePct = summary ? Math.max(0, Math.min(100, Math.round((summary.totalScore / summary.maxMarks) * 100))) : 0;
  const avgPerQ = questions.length ? Math.round(state.elapsedSec / questions.length) : 0;

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <button id="btn-back" class="btn btn-ghost-dark btn-sm" type="button">← Papers</button>
        <span class="paper-pill">${escapeHtml(paper.id)} • ${questions.length} Qs</span>
      </div>
      <div class="topbar-right">
        <div id="exam-timer-wrap" class="timer-wrap ${!isReview && isTimed && state.timeLeftSec <= 60 ? "danger" : !isReview && isTimed && state.timeLeftSec <= 180 ? "warning" : ""}">
          <span style="font-size:0.72rem;color:#94a3b8;font-weight:700;">${isReview ? "TIME" : isTimed ? "LEFT" : "ELAPSED"}</span>
          <span id="exam-timer" class="timer-badge">${timerText}</span>
        </div>
        ${
          !isReview
            ? `<button id="btn-pause" class="btn btn-ghost-dark btn-sm" type="button">${state.paused ? "Resume" : "Pause"}</button>`
            : ""
        }
        <button id="btn-calc" class="btn btn-ghost-dark btn-sm" type="button">${calcIconSvg()} Calculator</button>
        <button id="btn-theme" class="btn btn-ghost-dark btn-sm btn-icon" type="button" title="Toggle theme">${themeIconSvg()}</button>
        ${
          isReview
            ? `<button id="btn-retake" class="btn btn-primary btn-sm" type="button">Retake</button>`
            : `<button id="btn-submit" class="btn btn-success btn-sm" type="button">Submit</button>`
        }
      </div>
    </header>

    ${
      isReview && summary
        ? `
      <div class="score-banner">
        <div class="score-top">
          <div class="score-ring-wrap">
            <div class="score-ring" style="--pct:${scorePct}">
              <div class="score-ring-inner">${scorePct}%</div>
            </div>
            <div>
              <div style="font-size:0.76rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--muted);font-weight:700;">Review Summary</div>
              <div style="font-size:1.15rem;font-weight:800;">${escapeHtml(paper.id)} — ${escapeHtml(paper.branch_name || paper.branch)}</div>
            </div>
          </div>
          <div class="score-metrics">
            <div class="score-metric"><strong>${summary.totalScore} / ${summary.maxMarks}</strong><span>Score</span></div>
            <div class="score-metric"><strong style="color:var(--success)">${summary.correct}</strong><span>Correct</span></div>
            <div class="score-metric"><strong style="color:var(--danger)">${summary.wrong}</strong><span>Wrong</span></div>
            <div class="score-metric"><strong>${summary.unattempted}</strong><span>Skipped</span></div>
            <div class="score-metric"><strong>${formatTime(avgPerQ)}</strong><span>Avg / Q</span></div>
          </div>
          ${
            nextUnsolved
              ? `<button id="btn-next-paper" class="btn btn-success btn-sm" type="button">Next: ${escapeHtml(nextUnsolved.id)} →</button>`
              : ""
          }
        </div>
        <div class="breakdown-strip">
          ${questions
            .map((item, idx) => {
              const g = gradeQuestion(item, state.responses[item.qno]);
              const icon = g.status === "correct" ? "✓" : g.status === "wrong" ? "✕" : "–";
              const t = state.qTimes[item.qno] || 0;
              return `
              <button type="button" class="bd-chip ${g.status} ${idx === state.currentIdx ? "active" : ""}" data-jump="${idx}">
                <strong class="mono">Q${idx + 1}</strong>
                <span>${icon}</span>
                <span class="mono" style="color:var(--muted)">${formatTime(t)}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>
    `
        : ""
    }

    <div class="exam-layout">
      <section class="q-panel">
        <div class="q-progress-strip">
          <div style="width:${((state.currentIdx + 1) / questions.length) * 100}%"></div>
        </div>

        <div class="q-header">
          <div class="q-header-left">
            <strong>Question ${state.currentIdx + 1} of ${questions.length}</strong>
            <span class="badge badge-primary">${escapeHtml(q.type || "MCQ")}</span>
            <span class="badge badge-neutral mono">+${q.marks} / ${negMark}</span>
            ${q.topic ? `<span class="badge badge-warn">${escapeHtml(q.topic)}</span>` : ""}
            ${q.origPaperId ? `<span class="badge badge-neutral">${escapeHtml(q.origPaperId)} Q${origQno}</span>` : ""}
          </div>
          <div class="q-header-right">
            <span class="q-time-chip" title="Time spent on this question">
              Q time: <span id="q-time-live">${formatTime(state.qTimes[q.qno] || 0)}</span>
            </span>
            <button id="btn-bookmark" class="bm-btn ${isBookmarked ? "active" : ""}" type="button">
              ${isBookmarked ? "★ Bookmarked" : "☆ Bookmark"}
            </button>
          </div>
        </div>

        <div class="q-body">
          ${
            !isReview && state.paused
              ? `
            <div class="pause-overlay">
              <div style="font-size:1.3rem;font-weight:800;">Test Paused</div>
              <p style="margin:0;color:#cbd5e1;max-width:340px;">The timer is paused and the question is hidden. Click below when you're ready to resume.</p>
              <button id="btn-resume-curtain" class="btn btn-success btn-lg" type="button">Resume Test</button>
            </div>
          `
              : ""
          }

          ${
            q.image && (!q.options || q.options.length === 0)
              ? `<div class="q-image-wrap">
                  <img class="q-image" src="./data/${escapeHtml(q.image)}" alt="Question ${q.qno}" data-zoom="./data/${escapeHtml(q.image)}" />
                  <div class="zoom-hint">Click image to enlarge</div>
                </div>`
              : `
                <div class="q-text">${renderRichText(q.text)}</div>
                ${(q.images || [])
                  .map(
                    (src) => `
                  <div class="q-image-wrap">
                    <img class="q-image" src="./data/${escapeHtml(src)}" alt="Question diagram" data-zoom="./data/${escapeHtml(src)}" />
                    <div class="zoom-hint">Click image to enlarge</div>
                  </div>`
                  )
                  .join("")}
              `
          }

          ${renderQuestionInput(q, isReview, grade)}

          ${
            isReview && grade
              ? `
            <div class="review-box ${grade.status === "correct" ? "correct" : grade.status === "wrong" ? "wrong" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
                <div>
                  <strong>${
                    grade.mta
                      ? "Marks To All (MTA)"
                      : grade.status === "correct"
                        ? "Correct ✓"
                        : grade.status === "wrong"
                          ? "Incorrect ✕"
                          : "Unattempted"
                  }</strong>
                  • Official Key: <strong class="mono">${escapeHtml(q.answer)}</strong>
                  ${state.responses[q.qno] ? ` • Your Answer: <strong class="mono">${escapeHtml(state.responses[q.qno])}</strong>` : ""}
                  • Marks: <strong class="mono">${grade.score > 0 ? `+${grade.score.toFixed(2).replace(/\.00$/, "")}` : grade.score.toFixed(2).replace(/\.00$/, "")}</strong>
                </div>
                <a class="review-link" href="https://www.google.com/search?q=${searchQuery}" target="_blank" rel="noopener noreferrer">
                  Discuss on GATE Overflow ↗
                </a>
              </div>
              ${
                q.solution
                  ? `<div class="solution-text"><strong>Solution:</strong><br/>${renderRichText(q.solution)}</div>`
                  : ""
              }
            </div>
          `
              : ""
          }
        </div>

        <div class="q-footer">
          <div class="q-footer-group">
            ${
              isReview
                ? ""
                : `<button id="btn-mark-next" class="btn btn-review" type="button">Mark for Review & Next</button>
                   <button id="btn-clear" class="btn" type="button">Clear</button>`
            }
          </div>
          <div class="q-footer-group">
            <button id="btn-prev" class="btn" type="button" ${state.currentIdx === 0 ? "disabled" : ""}>← Previous</button>
            <button id="btn-next" class="btn btn-primary" type="button">
              ${state.currentIdx === questions.length - 1 ? (isReview ? "Back to Dashboard" : "Save") : isReview ? "Next →" : "Save & Next →"}
            </button>
          </div>
        </div>

        <div class="shortcut-bar">
          ${
            !isReview
              ? `<span><span class="kbd">A</span>–<span class="kbd">D</span> Select</span>
                 <span><span class="kbd">M</span> Mark</span>`
              : ""
          }
          <span><span class="kbd">←</span> <span class="kbd">→</span> Navigate</span>
          <span><span class="kbd">C</span> Calculator</span>
          <span><span class="kbd">B</span> Bookmark</span>
        </div>
      </section>

      <aside class="palette-card">
        <div class="palette-header">
          <h2 class="palette-title">Question Palette</h2>
          <span class="badge badge-neutral mono">${state.currentIdx + 1}/${questions.length}</span>
        </div>
        <div class="palette-grid">
          ${questions
            .map(
              (item, idx) => `
            <button type="button" class="pal-btn ${getPaletteStatusClass(item)} ${idx === state.currentIdx ? "current" : ""}" data-jump="${idx}">
              ${idx + 1}
            </button>`
            )
            .join("")}
        </div>
        <div class="legend">
          ${
            isReview
              ? `
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--success-soft);border-color:var(--success-border);"></span>Correct</span><span class="legend-count">${cntRevCorr}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--danger-soft);border-color:var(--danger-border);"></span>Wrong</span><span class="legend-count">${cntRevWrong}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--surface-alt);border-color:var(--border);"></span>Skipped</span><span class="legend-count">${cntRevSkip}</span></div>
          `
              : `
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--success-soft);border-color:var(--success-border);"></span>Answered</span><span class="legend-count">${cntAns}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--danger-soft);border-color:var(--danger-border);"></span>Unanswered</span><span class="legend-count">${cntNotAns}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--review-soft);border-color:var(--review-border);border-radius:50%;"></span>Marked</span><span class="legend-count">${cntMarked}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--surface-alt);border-color:var(--border);"></span>Not Visited</span><span class="legend-count">${cntNotVis}</span></div>
          `
          }
        </div>
        ${
          !isReview
            ? `<div class="palette-submit-wrap">
                <button id="btn-submit-side" class="btn btn-success" style="width:100%;" type="button">Submit Test</button>
              </div>`
            : ""
        }
      </aside>
    </div>
  `;

  appEl.querySelector("#btn-back")?.addEventListener("click", () => {
    if (!isReview) {
      promptLeaveExam();
      return;
    }
    stopTimer();
    calcCtrl.hide();
    state.view = "dashboard";
    render();
  });

  appEl.querySelector("#btn-theme")?.addEventListener("click", toggleTheme);
  appEl.querySelector("#btn-calc")?.addEventListener("click", () => calcCtrl.toggle());
  appEl.querySelector("#btn-submit")?.addEventListener("click", promptSubmitExam);
  appEl.querySelector("#btn-submit-side")?.addEventListener("click", promptSubmitExam);
  appEl.querySelector("#btn-pause")?.addEventListener("click", () => {
    state.paused = !state.paused;
    render();
  });
  appEl.querySelector("#btn-resume-curtain")?.addEventListener("click", () => {
    state.paused = false;
    render();
  });
  appEl.querySelector("#btn-retake")?.addEventListener("click", () => {
    if (state.isMistakeDrill) startMistakeDrill();
    else startPaper(paper, "exam");
  });
  appEl.querySelector("#btn-next-paper")?.addEventListener("click", () => {
    if (nextUnsolved) startPaper(nextUnsolved, "exam");
  });
  appEl.querySelector("#btn-bookmark")?.addEventListener("click", () => toggleBookmark(origPaperId, origQno));

  appEl.querySelectorAll("[data-zoom]").forEach((img) =>
    img.addEventListener("click", () => openZoom(img.dataset.zoom))
  );

  appEl.querySelectorAll("[data-opt]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.responses[q.qno] = btn.dataset.opt;
      render();
    })
  );

  const natInput = appEl.querySelector("#nat-input");
  if (natInput && !isReview) {
    natInput.addEventListener("input", () => {
      state.responses[q.qno] = natInput.value;
    });
    appEl.querySelectorAll("[data-nat]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const k = btn.dataset.nat;
        let cur = String(state.responses[q.qno] ?? "");
        if (k === "Clear") cur = "";
        else if (k === "⌫") cur = cur.slice(0, -1);
        else if (k === "-") cur = cur.startsWith("-") ? cur.slice(1) : "-" + cur;
        else if (k === "." && cur.includes(".")) return;
        else cur += k;
        state.responses[q.qno] = cur;
        natInput.value = cur;
      })
    );
  }

  appEl.querySelector("#btn-clear")?.addEventListener("click", () => {
    delete state.responses[q.qno];
    state.marked.delete(q.qno);
    render();
  });

  appEl.querySelector("#btn-mark-next")?.addEventListener("click", () => {
    state.marked.add(q.qno);
    if (state.currentIdx < questions.length - 1) {
      state.currentIdx += 1;
      state.visited.add(questions[state.currentIdx].qno);
    }
    render();
  });

  appEl.querySelector("#btn-prev")?.addEventListener("click", () => {
    if (state.currentIdx > 0) {
      state.currentIdx -= 1;
      state.visited.add(questions[state.currentIdx].qno);
      render();
    }
  });

  appEl.querySelector("#btn-next")?.addEventListener("click", () => {
    if (state.currentIdx < questions.length - 1) {
      state.currentIdx += 1;
      state.visited.add(questions[state.currentIdx].qno);
      render();
    } else if (isReview) {
      state.view = "dashboard";
      render();
    } else {
      render();
    }
  });

  appEl.querySelectorAll("[data-jump]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.currentIdx = Number(btn.dataset.jump);
      state.visited.add(questions[state.currentIdx].qno);
      render();
    })
  );
}

function setupGlobalShortcuts() {
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!zoomModal.classList.contains("hidden")) {
        closeZoom();
        return;
      }
      if (!dialogOverlay.classList.contains("hidden")) {
        closeDialog();
        return;
      }
    }
    if (state.view === "dashboard") return;
    if (!dialogOverlay.classList.contains("hidden") || !zoomModal.classList.contains("hidden")) return;
    if (calcCtrl?.isOpen()) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const questions = state.activePaper?.questions || [];
    const q = questions[state.currentIdx];
    if (!q) return;
    const isReview = state.view === "review";
    const k = e.key.toLowerCase();

    if (e.key === "ArrowRight") {
      if (state.currentIdx < questions.length - 1) {
        state.currentIdx += 1;
        state.visited.add(questions[state.currentIdx].qno);
        render();
      }
    } else if (e.key === "ArrowLeft") {
      if (state.currentIdx > 0) {
        state.currentIdx -= 1;
        state.visited.add(questions[state.currentIdx].qno);
        render();
      }
    } else if (k === "c") {
      calcCtrl.toggle();
    } else if (k === "b") {
      toggleBookmark(q.origPaperId || state.activePaper.id, q.origQno || q.qno);
    } else if (!isReview && !state.paused && ["a", "b", "c", "d"].includes(k) && (q.type || "MCQ") === "MCQ") {
      state.responses[q.qno] = k.toUpperCase();
      render();
    } else if (!isReview && !state.paused && k === "m") {
      state.marked.add(q.qno);
      if (state.currentIdx < questions.length - 1) {
        state.currentIdx += 1;
        state.visited.add(questions[state.currentIdx].qno);
      }
      render();
    }
  });
}

function render() {
  if (state.view === "dashboard") {
    renderDashboard();
  } else {
    renderExamOrReview();
  }
}

async function boot() {
  applyTheme(state.theme);
  calcCtrl = initCalculator();
  setupGlobalShortcuts();
  try {
    const res = await fetch("./data/catalog.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.catalog = await res.json();
    render();
  } catch (err) {
    appEl.innerHTML = `<div class="loading-shell">Failed to load <code>data/catalog.json</code> (${escapeHtml(err.message)}). Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>).</div>`;
  }
}

boot();
