/**
 * Dashboard view: daily recommendation, stats, filters, and paper grid.
 */

import { escapeHtml, formatTime } from "../grader.js";
import { computeStreak, normalizeBranchGroup } from "../storage.js";
import { calcIconSvg, themeIconSvg } from "../ui/icons.js";

export function renderDashboard(appEl, state, actions) {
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
  const drillCount = actions.getBookmarkedAndMistakeRefs().length;
  const nextPaper = actions.getNextRecommendedPaper();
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
        <button id="btn-theme" class="btn btn-ghost-dark btn-sm btn-icon" type="button" title="Toggle light/dark theme">${themeIconSvg(state.theme)}</button>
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

  appEl.querySelector("#btn-calc-dash")?.addEventListener("click", actions.toggleCalc);
  appEl.querySelector("#btn-theme")?.addEventListener("click", actions.toggleTheme);
  appEl.querySelector("#btn-export")?.addEventListener("click", actions.exportProgress);
  appEl.querySelector("#inp-import")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) actions.importProgress(file);
  });
  appEl.querySelector("#sel-timer")?.addEventListener("change", (e) => {
    if (e.target.value === "custom") {
      actions.promptCustomTimer();
      return;
    }
    actions.onTimerChange(Number(e.target.value));
  });
  appEl.querySelector("#btn-start-next")?.addEventListener("click", () => {
    if (nextPaper) actions.startPaper(nextPaper, "exam");
  });
  appEl.querySelector("#btn-random")?.addEventListener("click", () => {
    if (!unsolvedPool.length) return;
    const pick = unsolvedPool[Math.floor(Math.random() * unsolvedPool.length)];
    actions.startPaper(pick, "exam");
  });
  appEl.querySelector("#btn-drill")?.addEventListener("click", actions.startMistakeDrill);
  appEl.querySelectorAll("[data-status]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.filterStatus = btn.dataset.status;
      actions.render();
    })
  );
  appEl.querySelector("#sel-year")?.addEventListener("change", (e) => {
    state.filterYear = e.target.value;
    actions.render();
  });
  appEl.querySelector("#sel-branch")?.addEventListener("change", (e) => {
    state.filterBranch = e.target.value;
    actions.render();
  });
  appEl.querySelector("#inp-search")?.addEventListener("input", (e) => {
    const pos = e.target.selectionStart;
    state.searchQuery = e.target.value;
    actions.render();
    const inp = document.getElementById("inp-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(pos, pos);
    }
  });
  appEl.querySelectorAll("[data-start]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const entry = state.catalog.find((p) => p.id === btn.dataset.start);
      if (entry) actions.startPaper(entry, "exam");
    })
  );
  appEl.querySelectorAll("[data-review]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const entry = state.catalog.find((p) => p.id === btn.dataset.review);
      if (entry) actions.startPaper(entry, "review");
    })
  );
}
