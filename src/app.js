/**
 * Application entry point: state, timer, navigation, keyboard shortcuts, and view routing.
 */

import { initCalculator } from "./calculator/ui.js";
import { escapeHtml, formatTime, scorePaper } from "./grader.js";
import {
  collectDrillRefs,
  exportProgressFile,
  getDrillCounts,
  loadDarkPaper,
  loadProgress,
  loadTheme,
  readProgressFile,
  saveDarkPaper,
  saveProgress,
  saveTheme,
  todayIso,
} from "./storage.js";
import { initModals } from "./ui/modals.js";
import { renderDashboard } from "./views/dashboard.js";
import { renderExamOrReview } from "./views/exam.js";

const state = {
  catalog: [],
  paperCache: new Map(),
  paperInflight: new Map(),
  drillLoadToken: 0,
  isLoadingPaper: false,
  isLoadingDrill: false,
  progress: loadProgress(),
  theme: loadTheme(),
  darkPaper: loadDarkPaper(),
  sidebarCollapsed: (() => {
    try {
      return localStorage.getItem("gate_ga_sidebar_collapsed_v1") === "1";
    } catch {
      return false;
    }
  })(),
  mobilePaletteOpen: false,
  mobileSidebarOpen: false,
  view: "dashboard", // "dashboard" | "exam" | "review"
  filterStatus: "all", // "all" | "unsolved" | "solved"
  filterYear: "all",
  filterBranch: "all",
  filterBranchMode: "include", // "include" | "exclude"
  filterYearMode: "include", // "include" | "exclude"
  excludedBranches: [],
  excludedYears: [],
  searchQuery: "",
  timerMinutes: 15,
  activePaper: null,
  isMistakeDrill: false,
  drillSelection: { wrong: true, unattempted: true, bookmarked: true },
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
let modals = null;
const appEl = document.getElementById("app");

function toggleTheme() {
  const next = state.theme === "dark" ? "light" : "dark";
  state.theme = next;
  saveTheme(next);
  render();
}

function toggleDarkPaper() {
  state.darkPaper = !state.darkPaper;
  saveDarkPaper(state.darkPaper);
  if (modals?.isZoomOpen()) {
    modals.syncZoomPaper(
      state.theme === "dark" && state.darkPaper,
      state.theme === "dark",
      state.darkPaper
    );
  }
  render();
}

async function fetchPaper(entry) {
  if (state.paperCache.has(entry.id)) {
    return state.paperCache.get(entry.id);
  }
  if (state.paperInflight.has(entry.id)) {
    return state.paperInflight.get(entry.id);
  }
  const req = fetch(`./data/${entry.file}`)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load ${entry.file}`);
      return res.json();
    })
    .then((data) => {
      state.paperCache.set(entry.id, data);
      return data;
    })
    .finally(() => {
      state.paperInflight.delete(entry.id);
    });
  state.paperInflight.set(entry.id, req);
  return req;
}

function getEntriesForRefs(refs) {
  const seen = new Set();
  const entries = [];
  for (const r of refs) {
    if (seen.has(r.paperId)) continue;
    seen.add(r.paperId);
    const entry = state.catalog.find((p) => p.id === r.paperId);
    if (entry) entries.push(entry);
  }
  return entries;
}

async function fetchPapersParallel(entries, { onProgress = null, concurrency = 6 } = {}) {
  const unique = [];
  const seen = new Set();
  for (const e of entries) {
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    unique.push(e);
  }
  const papersMap = new Map();
  const missing = [];
  for (const entry of unique) {
    if (state.paperCache.has(entry.id)) {
      papersMap.set(entry.id, state.paperCache.get(entry.id));
    } else {
      missing.push(entry);
    }
  }
  const total = unique.length;
  let done = papersMap.size;
  let failed = 0;
  if (onProgress) onProgress(done, total);
  if (!missing.length) return { papersMap, failed };

  let cursor = 0;
  const workerCount = Math.min(concurrency, missing.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < missing.length) {
      const idx = cursor++;
      const entry = missing[idx];
      try {
        const paper = await fetchPaper(entry);
        papersMap.set(entry.id, paper);
      } catch {
        failed += 1;
      } finally {
        done += 1;
        if (onProgress) onProgress(done, total);
      }
    }
  });
  await Promise.all(workers);
  return { papersMap, failed };
}

function getNextRecommendedPaper(excludeId = null) {
  const exBranches = state.filterBranchMode === "exclude" ? state.excludedBranches : [];
  const exYears = state.filterYearMode === "exclude" ? state.excludedYears : [];
  const allowed = (p) => {
    if (p.id === excludeId) return false;
    const bg = String(p.branch || "").replace(/[- ]?\d+$/, "");
    if (exBranches.includes(bg)) return false;
    if (exYears.includes(String(p.year))) return false;
    return true;
  };
  return (
    state.catalog.find((p) => allowed(p) && !state.progress.attempts[p.id]) ||
    state.catalog.find((p) => allowed(p)) ||
    state.catalog.find((p) => p.id !== excludeId && !state.progress.attempts[p.id]) ||
    state.catalog.find((p) => p.id !== excludeId) ||
    state.catalog[0] ||
    null
  );
}

function getDrillLabel(sel) {
  const parts = [];
  if (sel.wrong) parts.push("Mistakes");
  if (sel.unattempted) parts.push("Unattempted");
  if (sel.bookmarked) parts.push("Starred");
  if (parts.length === 0) return "Custom Drill";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} & ${parts[parts.length - 1]}`;
}

function promptDrillPicker() {
  const counts = getDrillCounts(state.progress);
  if (!counts.total) return;

  const sel = { ...state.drillSelection };
  if (
    !(
      (sel.wrong && counts.wrong > 0) ||
      (sel.unattempted && counts.unattempted > 0) ||
      (sel.bookmarked && counts.bookmarked > 0)
    )
  ) {
    sel.wrong = counts.wrong > 0;
    sel.unattempted = counts.unattempted > 0;
    sel.bookmarked = counts.bookmarked > 0;
  }

  const rows = [
    {
      key: "wrong",
      title: "Wrong Answers",
      sub: "Questions you answered incorrectly",
      badgeCls: "badge-danger",
      count: counts.wrong,
    },
    {
      key: "unattempted",
      title: "Unattempted (Skipped)",
      sub: "Questions left blank in past mocks",
      badgeCls: "badge-warn",
      count: counts.unattempted,
    },
    {
      key: "bookmarked",
      title: "Starred Bookmarks",
      sub: "Questions you saved for revision",
      badgeCls: "badge-primary",
      count: counts.bookmarked,
    },
  ];

  const allDrillRefs = collectDrillRefs(state.progress, {
    wrong: true,
    unattempted: true,
    bookmarked: true,
  });
  // Quietly warm the cache in parallel while the user reviews drill options
  const warmEntries = getEntriesForRefs(allDrillRefs);
  if (warmEntries.some((e) => !state.paperCache.has(e.id))) {
    fetchPapersParallel(warmEntries, { concurrency: 6 });
  }

  let isStarting = false;
  let totalEl = null;
  let startBtn = null;
  let progressWrap = null;
  let progressLabel = null;
  let progressCount = null;
  let progressFill = null;

  const setPickerLoading = (loading, done = 0, total = 0) => {
    isStarting = loading;
    const card = modals.getDialogCard();
    card.querySelectorAll("[data-drill-key]").forEach((btn) => {
      const k = btn.dataset.drillKey;
      btn.disabled = loading || counts[k] === 0;
    });
    if (progressWrap) progressWrap.classList.toggle("visible", loading);
    if (loading) {
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      if (progressLabel) progressLabel.textContent = done >= total && total > 0 ? "Building drill…" : "Loading papers…";
      if (progressCount) progressCount.textContent = `${done} / ${total}`;
      if (progressFill) progressFill.style.width = `${pct}%`;
      if (startBtn) {
        startBtn.disabled = true;
        startBtn.classList.add("is-loading");
        startBtn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>Loading ${done}/${total}</span>`;
      }
    } else if (startBtn) {
      startBtn.classList.remove("is-loading");
      syncPicker();
    }
  };

  modals.showDialog({
    title: "Customize Revision Drill",
    bodyHtml: `
      <p style="margin:0 0 0.85rem;">Choose which saved questions to include. Duplicates are automatically merged, and your original mock scores stay untouched.</p>
      <div class="drill-picker-list">
        ${rows
          .map(
            (r) => `
          <button type="button" class="drill-row ${sel[r.key] && r.count > 0 ? "active" : ""}" data-drill-key="${r.key}" ${r.count === 0 ? "disabled" : ""} aria-pressed="${sel[r.key] && r.count > 0 ? "true" : "false"}">
            <div class="drill-row-meta">
              <span class="drill-row-title">${r.title}</span>
              <span class="drill-row-sub">${r.sub}</span>
            </div>
            <div class="drill-row-right">
              <span class="badge ${r.badgeCls} mono">${r.count}</span>
              <span class="switch-pill ${sel[r.key] && r.count > 0 ? "on" : ""}"><span class="switch-thumb"></span></span>
            </div>
          </button>`
          )
          .join("")}
      </div>
      <div class="drill-total-bar">
        <span>Unique questions selected</span>
        <strong id="drill-total-count" class="mono">0</strong>
      </div>
      <div id="drill-progress-wrap" class="drill-progress-wrap" aria-live="polite">
        <div class="drill-progress-inner">
          <div class="drill-progress-meta">
            <span id="drill-progress-label">Loading papers…</span>
            <span id="drill-progress-count" class="mono">0 / 0</span>
          </div>
          <div class="drill-progress-track">
            <div id="drill-progress-fill" class="drill-progress-fill"></div>
          </div>
        </div>
      </div>
    `,
    onDismiss: () => {
      state.drillLoadToken += 1;
    },
    actions: [
      {
        label: "Cancel",
        onClick: () => {
          state.drillLoadToken += 1;
          modals.closeDialog({ silent: true });
        },
      },
      {
        label: "Start Drill",
        cls: "btn-primary",
        onClick: async () => {
          if (isStarting) return;
          const picked = collectDrillRefs(state.progress, sel);
          if (!picked.length) return;
          state.drillSelection = { ...sel };
          const entries = getEntriesForRefs(picked);
          const uncachedCount = entries.filter((e) => !state.paperCache.has(e.id)).length;
          if (uncachedCount === 0) {
            state.drillLoadToken += 1;
            modals.closeDialog({ silent: true });
            launchDrillWithCache(sel, picked);
            return;
          }
          const myToken = ++state.drillLoadToken;
          setPickerLoading(true, entries.length - uncachedCount, entries.length);
          const { papersMap, failed } = await fetchPapersParallel(entries, {
            concurrency: 6,
            onProgress: (done, total) => {
              if (myToken !== state.drillLoadToken) return;
              setPickerLoading(true, done, total);
            },
          });
          if (myToken !== state.drillLoadToken) return;
          const questions = buildDrillQuestions(picked, papersMap);
          if (!questions.length) {
            setPickerLoading(false);
            modals.showToast(
              failed > 0 ? "Could not load drill papers. Check your connection." : "No drill questions found."
            );
            return;
          }
          if (failed > 0) {
            modals.showToast(`Loaded drill (${failed} paper${failed === 1 ? "" : "s"} skipped)`);
          }
          modals.closeDialog({ silent: true });
          enterDrillSession(sel, questions);
        },
      },
    ],
  });

  const card = modals.getDialogCard();
  totalEl = card.querySelector("#drill-total-count");
  startBtn = card.querySelector('[data-dlg-act="1"]');
  progressWrap = card.querySelector("#drill-progress-wrap");
  progressLabel = card.querySelector("#drill-progress-label");
  progressCount = card.querySelector("#drill-progress-count");
  progressFill = card.querySelector("#drill-progress-fill");

  const syncPicker = () => {
    const pickedCount = collectDrillRefs(state.progress, sel).length;
    if (totalEl) totalEl.textContent = String(pickedCount);
    if (startBtn && !isStarting) {
      startBtn.disabled = pickedCount === 0;
      startBtn.textContent = pickedCount > 0 ? `Start Drill (${pickedCount})` : "Start Drill";
    }
    card.querySelectorAll("[data-drill-key]").forEach((btn) => {
      const k = btn.dataset.drillKey;
      const on = Boolean(sel[k]) && counts[k] > 0;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.querySelector(".switch-pill")?.classList.toggle("on", on);
    });
  };

  card.querySelectorAll("[data-drill-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isStarting) return;
      const k = btn.dataset.drillKey;
      if (counts[k] === 0) return;
      sel[k] = !sel[k];
      syncPicker();
    });
  });

  syncPicker();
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
  if (state.isLoadingPaper) return;
  let paper = state.paperCache.get(entry.id) || null;
  if (!paper) {
    state.isLoadingPaper = true;
    const hintTimer = setTimeout(() => {
      modals?.showToast(`Loading ${entry.id}…`);
    }, 160);
    try {
      paper = await fetchPaper(entry);
    } catch {
      clearTimeout(hintTimer);
      state.isLoadingPaper = false;
      modals?.showToast(`Failed to load ${entry.id}. Check your connection.`);
      return;
    }
    clearTimeout(hintTimer);
    state.isLoadingPaper = false;
  }
  state.activePaper = paper;
  state.isMistakeDrill = false;
  state.currentIdx = 0;
  state.paused = false;
  state.mobilePaletteOpen = false;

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

function buildDrillQuestions(refs, papersMap = state.paperCache) {
  const drillQuestions = [];
  for (const r of refs) {
    const paper = papersMap.get(r.paperId);
    if (!paper) continue;
    const q = paper.questions.find((item) => item.qno === r.qno);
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
  return drillQuestions;
}

function enterDrillSession(sel, drillQuestions) {
  if (!drillQuestions.length) return;
  state.activePaper = {
    id: "DRILL-REVIEW",
    year: "Mixed",
    branch: getDrillLabel(sel),
    session: "",
    questions: drillQuestions,
  };
  state.isMistakeDrill = true;
  state.currentIdx = 0;
  state.paused = false;
  state.mobilePaletteOpen = false;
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

function launchDrillWithCache(sel, refs) {
  const drillQuestions = buildDrillQuestions(refs, state.paperCache);
  if (!drillQuestions.length) return;
  enterDrillSession(sel, drillQuestions);
}

async function startMistakeDrill(selection = state.drillSelection) {
  if (state.isLoadingDrill) return;
  const sel = {
    wrong: Boolean(selection?.wrong),
    unattempted: Boolean(selection?.unattempted),
    bookmarked: Boolean(selection?.bookmarked),
  };
  const refs = collectDrillRefs(state.progress, sel);
  if (!refs.length) return;
  const entries = getEntriesForRefs(refs);
  const uncachedCount = entries.filter((e) => !state.paperCache.has(e.id)).length;
  if (uncachedCount === 0) {
    launchDrillWithCache(sel, refs);
    return;
  }
  state.isLoadingDrill = true;
  const hintTimer = setTimeout(() => {
    modals?.showToast(`Loading ${uncachedCount} drill paper${uncachedCount === 1 ? "" : "s"}…`);
  }, 140);
  const { papersMap, failed } = await fetchPapersParallel(entries, { concurrency: 6 });
  clearTimeout(hintTimer);
  state.isLoadingDrill = false;
  const drillQuestions = buildDrillQuestions(refs, papersMap);
  if (!drillQuestions.length) {
    modals?.showToast(
      failed > 0 ? "Could not load drill papers. Check your connection." : "No drill questions found."
    );
    return;
  }
  if (failed > 0) {
    modals?.showToast(`Loaded drill (${failed} paper${failed === 1 ? "" : "s"} skipped)`);
  }
  enterDrillSession(sel, drillQuestions);
}

function finalizeSubmit() {
  modals.closeDialog();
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
    saveProgress(state.progress);
  }
  state.view = "review";
  state.currentIdx = 0;
  state.mobilePaletteOpen = false;
  render();
}

function exitReview() {
  stopTimer();
  calcCtrl.hide();
  state.mobilePaletteOpen = false;
  state.view = "dashboard";
  render();
}

function promptSubmitExam() {
  const total = state.activePaper.questions.length;
  const answered = state.activePaper.questions.filter(
    (q) => String(state.responses[q.qno] ?? "").trim() !== ""
  ).length;
  const marked = state.marked.size;
  const unattempted = total - answered;

  modals.showDialog({
    title: "Submit Mock Test?",
    bodyHtml: `
      <p style="margin:0 0 0.5rem;">Review your attempt counts before locking in your answers:</p>
      <div class="dialog-summary-grid">
        <div class="dialog-stat"><strong style="color:var(--lg-ok)">${answered}</strong><span>Answered</span></div>
        <div class="dialog-stat"><strong style="color:var(--lg-warn)">${marked}</strong><span>Marked</span></div>
        <div class="dialog-stat"><strong style="color:var(--lg-muted)">${unattempted}</strong><span>Unattempted</span></div>
      </div>
    `,
    actions: [
      { label: "Keep Solving", onClick: modals.closeDialog },
      { label: "Submit Test", cls: "btn-success", onClick: finalizeSubmit },
    ],
  });
}

function promptLeaveExam() {
  modals.showDialog({
    title: "Leave Current Test?",
    bodyHtml: `<p style="margin:0;">Your unsubmitted responses for <strong>${escapeHtml(state.activePaper.id)}</strong> will be discarded.</p>`,
    actions: [
      { label: "Stay in Test", onClick: modals.closeDialog },
      {
        label: "Leave Test",
        cls: "btn-danger",
        onClick: () => {
          modals.closeDialog();
          state.paused = false;
          exitReview();
        },
      },
    ],
  });
}

function promptCustomTimer() {
  const initial = state.timerMinutes || 15;
  const quickMins = [12, 18, 22, 35, 45];
  modals.showDialog({
    title: "Set Custom Timer",
    bodyHtml: `
      <p style="margin:0 0 0.85rem;">Choose a duration (1–180 min) for each 10-question mock set.</p>
      <div class="stepper-well">
        <button type="button" id="dlg-timer-dec" class="stepper-btn" aria-label="Decrease minutes">−</button>
        <div class="stepper-input-wrap">
          <input id="dlg-timer-input" class="stepper-input" type="number" min="1" max="180" value="${initial}" aria-label="Timer minutes" />
          <span class="stepper-unit">min</span>
        </div>
        <button type="button" id="dlg-timer-inc" class="stepper-btn" aria-label="Increase minutes">+</button>
      </div>
      <div class="timer-preset-row">
        ${quickMins
          .map((m) => `<button type="button" class="sb-timer-btn ${initial === m ? "active" : ""}" data-quick-min="${m}">${m}m</button>`)
          .join("")}
      </div>
    `,
    actions: [
      { label: "Cancel", onClick: () => { modals.closeDialog(); render(); } },
      {
        label: "Apply Timer",
        cls: "btn-primary",
        onClick: () => {
          const val = Number(document.getElementById("dlg-timer-input")?.value);
          if (Number.isFinite(val) && val >= 1 && val <= 180) {
            state.timerMinutes = Math.round(val);
          }
          modals.closeDialog();
          render();
        },
      },
    ],
  });
  const card = modals.getDialogCard();
  const inp = card.querySelector("#dlg-timer-input");
  const syncQuick = () => {
    const cur = Number(inp?.value);
    card.querySelectorAll("[data-quick-min]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.quickMin) === cur);
    });
  };
  const stepBy = (delta) => {
    if (!inp) return;
    const next = Math.max(1, Math.min(180, (Number(inp.value) || initial) + delta));
    inp.value = String(next);
    syncQuick();
  };
  card.querySelector("#dlg-timer-dec")?.addEventListener("click", () => stepBy(-1));
  card.querySelector("#dlg-timer-inc")?.addEventListener("click", () => stepBy(1));
  inp?.addEventListener("input", syncQuick);
  inp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      card.querySelector('[data-dlg-act="1"]')?.click();
    }
  });
  card.querySelectorAll("[data-quick-min]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (inp) inp.value = btn.dataset.quickMin;
      syncQuick();
    })
  );
  inp?.focus();
  inp?.select?.();
}

function toggleBookmark(paperId, qno) {
  const key = `${paperId}:${qno}`;
  if (state.progress.bookmarks[key]) {
    delete state.progress.bookmarks[key];
  } else {
    state.progress.bookmarks[key] = true;
  }
  saveProgress(state.progress);
  render();
}

function importProgress(file) {
  readProgressFile(
    file,
    (progress) => {
      state.progress = progress;
      saveProgress(state.progress);
      render();
      modals?.showToast("Progress backup imported");
    },
    () => {
      modals.showDialog({
        title: "Import Failed",
        bodyHtml: "<p style='margin:0;'>Selected file is not a valid progress JSON backup.</p>",
        actions: [{ label: "OK", cls: "btn-primary", onClick: modals.closeDialog }],
      });
    }
  );
}

function setupGlobalShortcuts() {
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modals.isZoomOpen()) {
        modals.closeZoom();
        return;
      }
      if (modals.isDialogOpen()) {
        modals.closeDialog();
        return;
      }
      if (state.mobilePaletteOpen) {
        state.mobilePaletteOpen = false;
        appEl.querySelector(".palette-card")?.classList.remove("open");
        appEl.querySelector("#palette-backdrop")?.classList.remove("open");
        appEl.querySelector("#btn-mobile-palette")?.setAttribute("aria-expanded", "false");
        return;
      }
      if (state.mobileSidebarOpen) {
        state.mobileSidebarOpen = false;
        appEl.querySelector(".os-sidebar")?.classList.remove("open");
        appEl.querySelector("#os-sidebar-backdrop")?.classList.remove("open");
        appEl.querySelector("#btn-tab-filters")?.classList.remove("active");
        appEl.querySelector("#btn-sidebar-toggle")?.setAttribute("aria-expanded", "false");
        return;
      }
      const activeSearch = document.activeElement;
      if (activeSearch && (activeSearch.id === "inp-search" || activeSearch.id === "inp-search-mob")) {
        activeSearch.blur();
        return;
      }
    }
    if (state.view === "dashboard") {
      if (modals.isDialogOpen() || modals.isZoomOpen() || calcCtrl?.isOpen()) return;
      const tag = document.activeElement?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const searchId = window.innerWidth <= 900 ? "inp-search-mob" : "inp-search";
        const inp = document.getElementById(searchId);
        if (inp) {
          e.preventDefault();
          inp.focus();
          inp.select?.();
        }
      }
      return;
    }
    if (modals.isDialogOpen() || modals.isZoomOpen()) return;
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
    renderDashboard(appEl, state, {
      toggleCalc: () => calcCtrl.toggle(),
      toggleTheme,
      exportProgress: () => {
        exportProgressFile(state.progress);
        modals?.showToast("Progress backup exported");
      },
      importProgress,
      onTimerChange: (mins) => {
        state.timerMinutes = mins;
      },
      promptCustomTimer,
      promptDrillPicker,
      startPaper,
      startMistakeDrill,
      render,
      getNextRecommendedPaper,
      getDrillCounts: () => getDrillCounts(state.progress),
    });
  } else {
    renderExamOrReview(appEl, state, {
      promptLeaveExam,
      exitReview,
      toggleTheme,
      toggleDarkPaper,
      toggleCalc: () => calcCtrl.toggle(),
      promptSubmitExam,
      startPaper,
      startMistakeDrill,
      toggleBookmark,
      openZoom: (src) =>
        modals.openZoom(src, {
          useDarkPaper: state.theme === "dark" && state.darkPaper,
          isDarkTheme: state.theme === "dark",
          isDarkPaperPref: state.darkPaper,
          onTogglePaper: toggleDarkPaper,
        }),
      render,
      getNextRecommendedPaper,
    });
  }
  calcCtrl?.sync?.();
}

async function boot() {
  saveTheme(state.theme);
  modals = initModals();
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
