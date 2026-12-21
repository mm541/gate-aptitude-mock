/**
 * Dashboard view: daily recommendation, bento metrics, segmented filters, and paper grid.
 */

import { escapeHtml, formatTime } from "../grader.js";
import { computeStreak, normalizeBranchGroup } from "../storage.js";
import {
  activityIconSvg,
  arrowRightIconSvg,
  calcIconSvg,
  checkCircleIconSvg,
  chevronUpDownIconSvg,
  downloadIconSvg,
  flameIconSvg,
  rotateCcwIconSvg,
  searchIconSvg,
  shuffleIconSvg,
  sparkIconSvg,
  targetIconSvg,
  themeIconSvg,
  timerIconSvg,
  uploadIconSvg,
} from "../ui/icons.js";

const PRESET_TIMERS = [10, 15, 20, 30, 0];

export function renderDashboard(appEl, state, actions) {
  const attempts = Object.values(state.progress.attempts);
  const solvedCount = attempts.length;
  const totalPapers = state.catalog.length;
  const pctDone = totalPapers ? Math.round((solvedCount / totalPapers) * 100) : 0;
  const avgScoreNum = solvedCount
    ? attempts.reduce((acc, a) => acc + a.totalScore, 0) / solvedCount
    : null;
  const avgScore = avgScoreNum !== null ? avgScoreNum.toFixed(2) : "—";
  const avgPct = avgScoreNum !== null ? Math.max(0, Math.min(100, Math.round((avgScoreNum / 15) * 100))) : 0;
  const totalCorrect = attempts.reduce((acc, a) => acc + a.correct, 0);
  const totalAttempted = attempts.reduce((acc, a) => acc + a.correct + a.wrong, 0);
  const accPct = totalAttempted ? Math.round((totalCorrect / totalAttempted) * 100) : 0;
  const accuracy = totalAttempted ? `${accPct}%` : "—";
  const streak = computeStreak(state.progress.solvedDates);
  const drillCounts = actions.getDrillCounts();
  const nextPaper = actions.getNextRecommendedPaper();
  const years = [...new Set(state.catalog.map((p) => p.year))].sort((a, b) => b - a);
  const branches = [...new Set(state.catalog.map((p) => normalizeBranchGroup(p.branch)))].sort();

  const qLower = state.searchQuery.trim().toLowerCase();
  const hasActiveFilters =
    state.filterStatus !== "all" ||
    state.filterYear !== "all" ||
    state.filterBranch !== "all" ||
    qLower.length > 0;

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
  const isCustomTimer = !PRESET_TIMERS.includes(state.timerMinutes);
  const isViewEnter = appEl.dataset.view !== "dashboard";
  appEl.dataset.view = "dashboard";

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <span class="brand-wrap">
            <span class="brand-mark">GA</span>
            <span>GATE Aptitude</span>
          </span>
          <span class="paper-pill mono hide-sm">${totalPapers} Sets · ${totalPapers * 10} Qs</span>
        </div>
        <div class="topbar-right">
          <button id="btn-calc-dash" class="btn btn-sm" type="button" aria-label="Calculator">${calcIconSvg()} <span class="hide-xs">Calculator</span></button>
          <button id="btn-theme" class="btn btn-sm btn-icon" type="button" title="Toggle light/dark theme" aria-label="Toggle light/dark theme">${themeIconSvg(state.theme)}</button>
          <button id="btn-export" class="btn btn-ghost-dark btn-sm" type="button" title="Export progress JSON" aria-label="Export progress JSON">${downloadIconSvg()} <span class="hide-xs">Export</span></button>
          <label class="btn btn-ghost-dark btn-sm" style="margin:0;cursor:pointer;" title="Import progress JSON" aria-label="Import progress JSON">
            ${uploadIconSvg()} <span class="hide-xs">Import</span> <input id="inp-import" type="file" accept="application/json" class="hidden" />
          </label>
        </div>
      </div>
      <div class="hud-progress"><div class="hud-progress-fill" style="width:${pctDone}%"></div></div>
    </header>

    <main class="container ${isViewEnter ? "dash-enter" : ""}">
      ${
        nextPaper
          ? `
        <section class="hero-card card-sheen stagger-card" style="--stagger:0;">
          <div class="hero-left">
            <div class="kicker">${sparkIconSvg()} Recommended Today</div>
            <h1 class="hero-title">${escapeHtml(nextPaper.id)} — ${escapeHtml(nextPaper.branch_name)}</h1>
            <div class="hero-meta-row">
              <span class="badge badge-neutral mono">${nextPaper.year}</span>
              <span class="badge badge-neutral mono">${nextPaper.question_count} Questions · 15 Marks</span>
              <span class="badge badge-primary">${nextPaper.source === "official_pdf" ? "Official PDF" : "Archive"}</span>
            </div>
            <p class="hero-sub">Zero CSE overlap. Authentic GATE negative marking (+1/−0.33 and +2/−0.67) with a dual-mode scientific calculator.</p>
            <div class="hero-progress-wrap">
              <div class="hero-progress-meta">
                <span>Archive Completion</span>
                <span class="mono">${solvedCount} / ${totalPapers} (${pctDone}%)</span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pctDone}%"></div></div>
            </div>
          </div>

          <div class="hero-actions">
            <div class="hero-timer-block">
              <div class="kicker">${timerIconSvg()} Mock Timer</div>
              <div class="seg-track timer-seg-track" role="group" aria-label="Mock timer duration">
                ${[10, 15, 20, 30]
                  .map(
                    (m) =>
                      `<button type="button" class="seg-btn ${state.timerMinutes === m ? "active-indigo" : ""}" data-timer-min="${m}">${m}m</button>`
                  )
                  .join("")}
                <button type="button" class="seg-btn ${state.timerMinutes === 0 ? "active-indigo" : ""}" data-timer-min="0">Untimed</button>
                <button type="button" class="seg-btn ${isCustomTimer ? "active-indigo" : ""}" data-timer-min="custom">
                  ${isCustomTimer ? `${state.timerMinutes}m` : "Custom"}
                </button>
              </div>
            </div>

            <div class="hero-action-row">
              ${
                unsolvedPool.length > 1
                  ? `<button id="btn-random" class="btn btn-lg" type="button">${shuffleIconSvg()} Random Unsolved</button>`
                  : ""
              }
              <button id="btn-start-next" class="btn btn-primary btn-lg" type="button">
                Start Today's Paper ${arrowRightIconSvg()}
              </button>
            </div>
          </div>
        </section>
      `
          : ""
      }

      <section class="stats-grid">
        <div class="stat-card stagger-card" style="--stagger:1;">
          <div class="kicker">${checkCircleIconSvg()} Papers Solved</div>
          <div class="stat-value mono">${solvedCount} <span class="stat-denom">/ ${totalPapers}</span></div>
          <div class="stat-meter"><div class="stat-meter-fill emerald" style="width:${pctDone}%"></div></div>
          <div class="stat-sub">${totalPapers - solvedCount} unspoiled sets remaining</div>
        </div>
        <div class="stat-card stagger-card" style="--stagger:2;">
          <div class="kicker">${targetIconSvg()} Average Score</div>
          <div class="stat-value mono">${avgScore} <span class="stat-denom">/ 15</span></div>
          <div class="stat-meter"><div class="stat-meter-fill" style="width:${avgPct}%"></div></div>
          <div class="stat-sub">Official GATE negative marking</div>
        </div>
        <div class="stat-card stagger-card" style="--stagger:3;">
          <div class="kicker">${activityIconSvg()} Overall Accuracy</div>
          <div class="stat-value mono">${accuracy}</div>
          <div class="stat-meter"><div class="stat-meter-fill emerald" style="width:${accPct}%"></div></div>
          <div class="stat-sub">${totalCorrect} correct of ${totalAttempted} attempted</div>
        </div>
        <div class="stat-card stagger-card" style="--stagger:4;">
          <div class="kicker">${flameIconSvg()} Streak & Drills</div>
          <div class="stat-value mono">${streak} <span class="stat-denom">day${streak === 1 ? "" : "s"}</span></div>
          <div class="stat-sub">
            ${
              drillCounts.total > 0
                ? `<button id="btn-drill" class="btn btn-sm btn-primary" type="button">Drill ${drillCounts.total} Saved Qs…</button>
                   <div class="drill-mini-breakdown mono">${drillCounts.wrong} wrong · ${drillCounts.unattempted} skipped · ${drillCounts.bookmarked} starred</div>`
                : "Bookmark or finish a test to unlock drills"
            }
          </div>
        </div>
      </section>

      <div class="toolbar stagger-card" style="--stagger:5;">
        <div class="seg-track status-seg-track" role="tablist" aria-label="Paper status filter">
          <button type="button" class="seg-btn ${state.filterStatus === "all" ? "active" : ""}" data-status="all">All (${totalPapers})</button>
          <button type="button" class="seg-btn ${state.filterStatus === "unsolved" ? "active" : ""}" data-status="unsolved">Unsolved (${totalPapers - solvedCount})</button>
          <button type="button" class="seg-btn ${state.filterStatus === "solved" ? "active" : ""}" data-status="solved">Solved (${solvedCount})</button>
        </div>

        <div class="filter-group">
          <div class="field-input-wrap search-wrap">
            <span class="field-input-icon">${searchIconSvg()}</span>
            <input id="inp-search" class="field-input with-icon search-input" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="Search paper / branch…" />
          </div>

          <div class="filter-select-row">
            <div class="select-wrap">
              <select id="sel-branch" class="field-select" aria-label="Filter by branch">
                <option value="all" ${state.filterBranch === "all" ? "selected" : ""}>All Branches</option>
                ${branches
                  .map((b) => `<option value="${b}" ${state.filterBranch === b ? "selected" : ""}>${b}</option>`)
                  .join("")}
              </select>
              <span class="select-chevron">${chevronUpDownIconSvg()}</span>
            </div>

            <div class="select-wrap">
              <select id="sel-year" class="field-select" aria-label="Filter by year">
                <option value="all" ${state.filterYear === "all" ? "selected" : ""}>All Years</option>
                ${years
                  .map((y) => `<option value="${y}" ${state.filterYear === String(y) ? "selected" : ""}>${y}</option>`)
                  .join("")}
              </select>
              <span class="select-chevron">${chevronUpDownIconSvg()}</span>
            </div>
          </div>
        </div>
      </div>

      ${
        hasActiveFilters
          ? `<div class="filter-status-bar">
              <span class="mono">Showing ${filtered.length} of ${totalPapers} sets</span>
              <button id="btn-reset-filters" class="btn btn-sm btn-ghost-dark" type="button">${rotateCcwIconSvg()} Reset Filters</button>
            </div>`
          : ""
      }

      <section class="papers-grid">
        ${
          filtered.length === 0
            ? `<div class="empty-state">No papers match your current filters. Clear search or reset filters above.</div>`
            : filtered
                .map((p, idx) => {
                  const att = state.progress.attempts[p.id];
                  const sourceTag = p.source === "official_pdf" ? "Official PDF" : "Archive";
                  const scorePct = att ? Math.max(0, Math.min(100, (att.totalScore / att.maxMarks) * 100)) : 0;
                  const staggerIdx = idx < 12 ? 6 + idx : 18;
                  return `
                  <article class="paper-card ${att ? "solved" : ""} stagger-card" style="--stagger:${staggerIdx};">
                    <div>
                      <div class="paper-top">
                        <div>
                          <div class="paper-id-row">
                            <span class="paper-status-dot" aria-hidden="true"></span>
                            <span class="paper-id">${escapeHtml(p.id)}</span>
                          </div>
                          <div class="paper-meta">${escapeHtml(p.branch_name)}</div>
                          <div class="paper-meta-muted mono">${p.year} · ${sourceTag}${att ? ` · ${formatTime(att.timeSpentSec || 0)}` : ""}</div>
                        </div>
                        ${
                          att
                            ? `<span class="badge badge-success mono">${att.totalScore} / ${att.maxMarks}</span>`
                            : `<span class="badge badge-neutral mono">10 Qs</span>`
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

  appEl.querySelectorAll("[data-timer-min]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const val = btn.dataset.timerMin;
      if (val === "custom") {
        actions.promptCustomTimer();
        return;
      }
      actions.onTimerChange(Number(val));
      actions.render();
    })
  );

  appEl.querySelector("#btn-start-next")?.addEventListener("click", () => {
    if (nextPaper) actions.startPaper(nextPaper, "exam");
  });
  appEl.querySelector("#btn-random")?.addEventListener("click", () => {
    if (!unsolvedPool.length) return;
    const pick = unsolvedPool[Math.floor(Math.random() * unsolvedPool.length)];
    actions.startPaper(pick, "exam");
  });
  appEl.querySelector("#btn-drill")?.addEventListener("click", actions.promptDrillPicker);
  appEl.querySelector("#btn-reset-filters")?.addEventListener("click", () => {
    state.filterStatus = "all";
    state.filterYear = "all";
    state.filterBranch = "all";
    state.searchQuery = "";
    actions.render();
  });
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
