import { initCalculator } from "./calculator.js";
import { escapeHtml, formatTime, gradeQuestion, isMtaAnswer, renderRichText, scorePaper } from "./grader.js";

const STORAGE_KEY = "gate_ga_non_cse_v1";

const state = {
  catalog: [],
  paperCache: new Map(),
  progress: loadProgress(),
  view: "dashboard", // "dashboard" | "exam" | "review"
  filterStatus: "all", // "all" | "unsolved" | "solved"
  filterYear: "all",
  timerMinutes: 15,
  activePaper: null,
  isMistakeDrill: false,
  currentIdx: 0,
  responses: {},
  visited: new Set(),
  marked: new Set(),
  timeLeftSec: 0,
  elapsedSec: 0,
  timerHandle: null,
};

let calcCtrl = null;
const appEl = document.getElementById("app");
const zoomModal = document.getElementById("zoom-modal");
const zoomImg = document.getElementById("zoom-img");

zoomModal.addEventListener("click", () => zoomModal.classList.add("hidden"));

function openZoom(src) {
  zoomImg.src = src;
  zoomModal.classList.remove("hidden");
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
    // ignore corrupted storage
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

function getNextRecommendedPaper() {
  return state.catalog.find((p) => !state.progress.attempts[p.id]) || state.catalog[0] || null;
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
    state.elapsedSec += 1;
    if (isTimed) {
      state.timeLeftSec -= 1;
      const timerEl = document.getElementById("exam-timer");
      if (timerEl) {
        timerEl.textContent = formatTime(state.timeLeftSec);
        timerEl.classList.toggle("warning", state.timeLeftSec <= 180 && state.timeLeftSec > 60);
        timerEl.classList.toggle("danger", state.timeLeftSec <= 60);
      }
      if (state.timeLeftSec <= 0) {
        submitExam(true);
      }
    } else {
      const timerEl = document.getElementById("exam-timer");
      if (timerEl) timerEl.textContent = `Elapsed ${formatTime(state.elapsedSec)}`;
    }
  }, 1000);
}

async function startPaper(entry, mode = "exam") {
  const paper = await fetchPaper(entry);
  state.activePaper = paper;
  state.isMistakeDrill = false;
  state.currentIdx = 0;

  if (mode === "review" && state.progress.attempts[paper.id]) {
    const att = state.progress.attempts[paper.id];
    state.responses = { ...(att.responses || {}) };
    state.elapsedSec = att.timeSpentSec || 0;
    state.view = "review";
    stopTimer();
    render();
    return;
  }

  state.responses = {};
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
  state.responses = {};
  state.visited = new Set([1]);
  state.marked = new Set();
  state.elapsedSec = 0;
  state.timeLeftSec = 0;
  state.view = "exam";
  render();
  startTimer();
}

function submitExam(autoSubmitted = false) {
  if (!autoSubmitted) {
    const answeredCount = Object.values(state.responses).filter((v) => String(v ?? "").trim() !== "").length;
    const total = state.activePaper.questions.length;
    if (answeredCount < total) {
      const ok = window.confirm(`You have answered ${answeredCount} of ${total} questions. Submit now?`);
      if (!ok) return;
    }
  }
  stopTimer();
  const result = scorePaper(state.activePaper, state.responses);
  if (!state.isMistakeDrill) {
    state.progress.attempts[state.activePaper.id] = {
      ...result,
      timeSpentSec: state.elapsedSec,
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
      alert("Invalid progress JSON file.");
    }
  };
  reader.readAsText(file);
}

function renderDashboard() {
  const attempts = Object.values(state.progress.attempts);
  const solvedCount = attempts.length;
  const totalPapers = state.catalog.length;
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

  const filtered = state.catalog.filter((p) => {
    const isSolved = Boolean(state.progress.attempts[p.id]);
    if (state.filterStatus === "solved" && !isSolved) return false;
    if (state.filterStatus === "unsolved" && isSolved) return false;
    if (state.filterYear !== "all" && String(p.year) !== state.filterYear) return false;
    return true;
  });

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <span class="brand">GATE General Aptitude • Non-CSE Archive</span>
        <span class="paper-pill">${totalPapers} Unique Sets • ${totalPapers * 10} Questions</span>
      </div>
      <div class="topbar-right">
        <button id="btn-calc-dash" class="btn btn-ghost-dark btn-sm" type="button">🧮 Calculator</button>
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
          <div>
            <div class="hero-eyebrow">Recommended Daily Set (10 Questions • 15 Marks)</div>
            <h1 class="hero-title">${escapeHtml(nextPaper.id)} — ${escapeHtml(nextPaper.branch_name)}</h1>
            <p class="hero-sub">Unspoiled non-CSE General Aptitude paper (${nextPaper.year}). Solve daily to stay sharp for GATE.</p>
          </div>
          <div class="hero-actions">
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
            <button id="btn-start-next" class="btn btn-success" type="button">Start Today's Paper →</button>
          </div>
        </section>
      `
          : ""
      }

      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">Papers Solved</div>
          <div class="stat-value">${solvedCount} / ${totalPapers}</div>
          <div class="stat-sub">${totalPapers - solvedCount} remaining</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Average Score</div>
          <div class="stat-value">${avgScore} <span style="font-size:0.9rem;color:var(--muted)">/ 15</span></div>
          <div class="stat-sub">Official GATE marking (+1/-0.33, +2/-0.67)</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Accuracy</div>
          <div class="stat-value">${accuracy}</div>
          <div class="stat-sub">${totalCorrect} correct of ${totalAttempted} attempted</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Daily Streak & Review</div>
          <div class="stat-value">${streak} day${streak === 1 ? "" : "s"}</div>
          <div class="stat-sub">
            ${
              drillCount > 0
                ? `<button id="btn-drill" class="btn btn-sm btn-primary" type="button">Drill ${drillCount} Mistakes/Stars</button>`
                : "No mistakes or bookmarks yet"
            }
          </div>
        </div>
      </section>

      <div class="toolbar">
        <div class="filter-pills">
          <button class="pill ${state.filterStatus === "all" ? "active" : ""}" data-status="all">All (${totalPapers})</button>
          <button class="pill ${state.filterStatus === "unsolved" ? "active" : ""}" data-status="unsolved">Unsolved (${totalPapers - solvedCount})</button>
          <button class="pill ${state.filterStatus === "solved" ? "active" : ""}" data-status="solved">Solved (${solvedCount})</button>
        </div>
        <div class="filter-pills">
          <label style="font-size:0.86rem;color:var(--muted);font-weight:600;">Year:</label>
          <select id="sel-year" class="btn btn-sm">
            <option value="all" ${state.filterYear === "all" ? "selected" : ""}>All Years (2013–2026)</option>
            ${years.map((y) => `<option value="${y}" ${state.filterYear === String(y) ? "selected" : ""}>${y}</option>`).join("")}
          </select>
        </div>
      </div>

      <section class="papers-grid">
        ${filtered
          .map((p) => {
            const att = state.progress.attempts[p.id];
            const sourceTag = p.source === "official_pdf" ? "Official PDF" : "Archive";
            return `
            <article class="paper-card ${att ? "solved" : ""}">
              <div>
                <div class="paper-top">
                  <div>
                    <div class="paper-id">${escapeHtml(p.id)}</div>
                    <div class="paper-meta">${escapeHtml(p.branch_name)} • ${sourceTag}</div>
                  </div>
                  ${
                    att
                      ? `<span class="badge badge-success">${att.totalScore} / ${att.maxMarks}</span>`
                      : `<span class="badge badge-neutral">10 Qs</span>`
                  }
                </div>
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
          .join("")}
      </section>
    </main>
  `;

  appEl.querySelector("#btn-calc-dash")?.addEventListener("click", () => calcCtrl.toggle());
  appEl.querySelector("#btn-export")?.addEventListener("click", exportProgress);
  appEl.querySelector("#inp-import")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importProgress(file);
  });
  appEl.querySelector("#sel-timer")?.addEventListener("change", (e) => {
    if (e.target.value === "custom") {
      const raw = window.prompt("Enter timer duration in minutes (e.g. 12):", String(state.timerMinutes || 15));
      const mins = Number(raw);
      if (Number.isFinite(mins) && mins > 0 && mins <= 180) {
        state.timerMinutes = Math.round(mins);
      }
      render();
      return;
    }
    state.timerMinutes = Number(e.target.value);
  });
  appEl.querySelector("#btn-start-next")?.addEventListener("click", () => {
    if (nextPaper) startPaper(nextPaper, "exam");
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
        <label style="display:block;font-size:0.82rem;color:var(--muted);font-weight:600;margin-bottom:0.35rem;">
          Numerical Answer (NAT)
        </label>
        <input id="nat-input" class="nat-input" type="text" value="${escapeHtml(userAns)}"
          placeholder="Enter number…" ${isReview ? "readonly" : ""} />
        ${
          isReview
            ? ""
            : `<div class="nat-keypad">
                ${["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ".", "-", "⌫", "Clear"].map(
                  (k) => `<button type="button" class="nat-key" data-nat="${k}">${k}</button>`
                ).join("")}
              </div>`
        }
      </div>
    `;
  }

  const letters = ["A", "B", "C", "D"];
  if (!hasRichOptions) {
    // Official PDF cropped PNG already shows options; show compact A/B/C/D buttons
    return `
      <div style="font-size:0.84rem;color:var(--muted);font-weight:600;margin-top:0.4rem;">Select Option:</div>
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
  const negMark = q.type === "NAT" ? "0" : q.marks === 2 ? "-0.67" : "-0.33";
  const grade = isReview ? gradeQuestion(q, state.responses[q.qno]) : null;
  const origPaperId = q.origPaperId || paper.id;
  const origQno = q.origQno || q.qno;
  const isBookmarked = Boolean(state.progress.bookmarks[`${origPaperId}:${origQno}`]);
  const summary = isReview ? scorePaper(paper, state.responses) : null;

  const isTimed = state.timerMinutes > 0 && !state.isMistakeDrill;
  const timerText = isReview
    ? `Time: ${formatTime(state.elapsedSec)}`
    : isTimed
      ? formatTime(state.timeLeftSec)
      : `Elapsed ${formatTime(state.elapsedSec)}`;

  const searchQuery = encodeURIComponent(
    `site:gateoverflow.in GATE ${q.origYear || paper.year} ${q.origBranch || paper.branch} General Aptitude Q${origQno}`
  );

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <button id="btn-back" class="btn btn-ghost-dark btn-sm" type="button">← Papers</button>
        <span class="paper-pill">${escapeHtml(paper.id)} (${questions.length} Qs)</span>
      </div>
      <div class="topbar-right">
        <span id="exam-timer" class="timer-badge ${!isReview && isTimed && state.timeLeftSec <= 60 ? "danger" : ""}">${timerText}</span>
        <button id="btn-calc" class="btn btn-ghost-dark btn-sm" type="button">🧮 Calculator</button>
        ${
          isReview
            ? `<button id="btn-retake" class="btn btn-primary btn-sm" type="button">Retake</button>`
            : `<button id="btn-submit" class="btn btn-success btn-sm" type="button">Submit Test</button>`
        }
      </div>
    </header>

    ${
      isReview && summary
        ? `
      <div class="score-banner">
        <div class="score-metrics">
          <div class="score-metric"><strong>${summary.totalScore} / ${summary.maxMarks}</strong><span>Total Score</span></div>
          <div class="score-metric"><strong style="color:var(--success)">${summary.correct}</strong><span>Correct</span></div>
          <div class="score-metric"><strong style="color:var(--danger)">${summary.wrong}</strong><span>Incorrect</span></div>
          <div class="score-metric"><strong>${summary.unattempted}</strong><span>Unattempted</span></div>
          <div class="score-metric"><strong>${formatTime(state.elapsedSec)}</strong><span>Time Taken</span></div>
        </div>
        <div style="font-size:0.86rem;color:var(--muted);">
          Reviewing <strong>${escapeHtml(paper.id)}</strong> — click any question in the palette to inspect solutions.
        </div>
      </div>
    `
        : ""
    }

    <div class="exam-layout">
      <section class="q-panel">
        <div class="q-header">
          <div class="q-header-left">
            <strong>Question ${state.currentIdx + 1} of ${questions.length}</strong>
            <span class="badge badge-primary">${escapeHtml(q.type || "MCQ")}</span>
            <span class="badge badge-neutral">+${q.marks} / ${negMark}</span>
            ${q.topic ? `<span class="badge badge-warn">${escapeHtml(q.topic)}</span>` : ""}
            ${q.origPaperId ? `<span class="badge badge-neutral">${escapeHtml(q.origPaperId)} Q${origQno}</span>` : ""}
          </div>
          <button id="btn-bookmark" class="bm-btn ${isBookmarked ? "active" : ""}" type="button">
            ${isBookmarked ? "★ Bookmarked" : "☆ Bookmark"}
          </button>
        </div>

        <div class="q-body">
          ${
            q.image && (!q.options || q.options.length === 0)
              ? `<div class="q-image-wrap">
                  <img class="q-image" src="./data/${escapeHtml(q.image)}" alt="Question ${q.qno}" data-zoom="./data/${escapeHtml(q.image)}" />
                  <div style="font-size:0.75rem;color:var(--muted);margin-top:0.25rem;">Click image to zoom</div>
                </div>`
              : `
                <div class="q-text">${renderRichText(q.text)}</div>
                ${(q.images || [])
                  .map(
                    (src) => `
                  <div class="q-image-wrap">
                    <img class="q-image" src="./data/${escapeHtml(src)}" alt="Question diagram" data-zoom="./data/${escapeHtml(src)}" />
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
              <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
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
                  • Official Key: <strong>${escapeHtml(q.answer)}</strong>
                  ${state.responses[q.qno] ? ` • Your Answer: <strong>${escapeHtml(state.responses[q.qno])}</strong>` : ""}
                  • Marks: <strong>${grade.score > 0 ? `+${grade.score.toFixed(2).replace(/\.00$/, "")}` : grade.score.toFixed(2).replace(/\.00$/, "")}</strong>
                </div>
                <a href="https://www.google.com/search?q=${searchQuery}" target="_blank" rel="noopener noreferrer" style="font-size:0.84rem;font-weight:600;">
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
                   <button id="btn-clear" class="btn" type="button">Clear Response</button>`
            }
          </div>
          <div class="q-footer-group">
            <button id="btn-prev" class="btn" type="button" ${state.currentIdx === 0 ? "disabled" : ""}>← Previous</button>
            <button id="btn-next" class="btn btn-primary" type="button">
              ${state.currentIdx === questions.length - 1 ? (isReview ? "Back to Dashboard" : "Save") : isReview ? "Next →" : "Save & Next →"}
            </button>
          </div>
        </div>
      </section>

      <aside class="palette-card">
        <h2 class="palette-title">Question Palette</h2>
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
            <div class="legend-item"><span class="legend-dot" style="background:#dcfce7;border-color:#16a34a;"></span> Correct</div>
            <div class="legend-item"><span class="legend-dot" style="background:#fee2e2;border-color:#dc2626;"></span> Wrong</div>
            <div class="legend-item"><span class="legend-dot" style="background:#f1f5f9;"></span> Skipped</div>
          `
              : `
            <div class="legend-item"><span class="legend-dot" style="background:#dcfce7;border-color:#22c55e;"></span> Answered</div>
            <div class="legend-item"><span class="legend-dot" style="background:#fee2e2;border-color:#f87171;"></span> Not Answered</div>
            <div class="legend-item"><span class="legend-dot" style="background:#ede9fe;border-color:#8b5cf6;"></span> Marked</div>
            <div class="legend-item"><span class="legend-dot" style="background:#f1f5f9;"></span> Not Visited</div>
          `
          }
        </div>
      </aside>
    </div>
  `;

  appEl.querySelector("#btn-back")?.addEventListener("click", () => {
    if (!isReview) {
      const ok = window.confirm("Leave current mock test? Unsubmitted answers will be lost.");
      if (!ok) return;
    }
    stopTimer();
    calcCtrl.hide();
    state.view = "dashboard";
    render();
  });

  appEl.querySelector("#btn-calc")?.addEventListener("click", () => calcCtrl.toggle());
  appEl.querySelector("#btn-submit")?.addEventListener("click", () => submitExam(false));
  appEl.querySelector("#btn-retake")?.addEventListener("click", () => {
    if (state.isMistakeDrill) startMistakeDrill();
    else startPaper(paper, "exam");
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

function render() {
  if (state.view === "dashboard") {
    renderDashboard();
  } else {
    renderExamOrReview();
  }
}

async function boot() {
  calcCtrl = initCalculator();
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
