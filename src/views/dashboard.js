/**
 * Dashboard view: macOS Finder / System Settings split-pane OS shell.
 * Desktop: fixed source-list sidebar + dense paper grid.
 * Mobile: slide-over filter drawer + native grouped list rows.
 */

import { escapeHtml, formatTime } from "../grader.js";
import { computeStreak, formatBranchName, normalizeBranchGroup } from "../storage.js";
import {
  activityIconSvg,
  calcIconSvg,
  checkCircleIconSvg,
  circleDashedIconSvg,
  closeIconSvg,
  downloadIconSvg,
  flameIconSvg,
  layersIconSvg,
  playIconSvg,
  rotateCcwIconSvg,
  searchIconSvg,
  shuffleIconSvg,
  sidebarIconSvg,
  slidersIconSvg,
  targetIconSvg,
  themeIconSvg,
  uploadIconSvg,
} from "../ui/icons.js";
import { closeGlassPicker, enhanceSelect } from "../ui/picker.js";
import { attachSheetDrag } from "../ui/sheet-drag.js";

const PRESET_TIMERS = [10, 15, 20, 30, 0];

const BRANCH_LABELS = {
  AE: "AE — Aerospace Engg",
  CE: "CE — Civil Engg",
  CH: "CH — Chemical Engg",
  CS: "CS — Computer Science",
  DA: "DA — Data Science & AI",
  EC: "EC — Electronics & Comm",
  EE: "EE — Electrical Engg",
  IN: "IN — Instrumentation",
  ME: "ME — Mechanical Engg",
  PE: "PE — Petroleum Engg",
  PH: "PH — Physics",
  PI: "PI — Production & Ind.",
  XE: "XE — Engg Sciences",
};

let prevStatusSegIndex = 0;
let lastFilterKey = null;

export function renderDashboard(appEl, state, actions) {
  const attempts = Object.values(state.progress.attempts);
  const solvedCount = attempts.length;
  const totalPapers = state.catalog.length;
  const unsolvedCount = totalPapers - solvedCount;
  const pctDone = totalPapers ? Math.round((solvedCount / totalPapers) * 100) : 0;
  const avgScoreNum = solvedCount
    ? attempts.reduce((acc, a) => acc + a.totalScore, 0) / solvedCount
    : null;
  const avgScore = avgScoreNum !== null ? avgScoreNum.toFixed(2) : "—";
  const avgPct = avgScoreNum !== null ? Math.max(0, Math.min(100, Math.round((avgScoreNum / 15) * 100))) : 0;
  const bestScoreNum = solvedCount
    ? Math.max(...attempts.map((a) => Number(a.totalScore) || 0))
    : null;
  const bestScore = bestScoreNum !== null ? bestScoreNum.toFixed(2).replace(/\.00$/, "") : null;
  const totalCorrect = attempts.reduce((acc, a) => acc + a.correct, 0);
  const totalAttempted = attempts.reduce((acc, a) => acc + a.correct + a.wrong, 0);
  const accPct = totalAttempted ? Math.round((totalCorrect / totalAttempted) * 100) : 0;
  const accuracy = totalAttempted ? `${accPct}%` : "—";
  const accTone = !totalAttempted ? "" : accPct >= 70 ? "ok" : accPct >= 45 ? "warn" : "err";
  const streak = computeStreak(state.progress.solvedDates);
  const drillCounts = actions.getDrillCounts();
  const nextPaper = actions.getNextRecommendedPaper();
  const years = [...new Set(state.catalog.map((p) => p.year))].sort((a, b) => b - a);
  const branches = [...new Set(state.catalog.map((p) => normalizeBranchGroup(p.branch)))].sort();
  const branchCounts = {};
  const yearCounts = {};
  for (const p of state.catalog) {
    const bg = normalizeBranchGroup(p.branch);
    branchCounts[bg] = (branchCounts[bg] || 0) + 1;
    yearCounts[p.year] = (yearCounts[p.year] || 0) + 1;
  }

  const qLower = state.searchQuery.trim().toLowerCase();
  const branchExclMode = state.filterBranchMode === "exclude";
  const yearExclMode = state.filterYearMode === "exclude";
  const excludedBranches = Array.isArray(state.excludedBranches) ? state.excludedBranches : [];
  const excludedYears = Array.isArray(state.excludedYears) ? state.excludedYears : [];
  const hasBranchFilter = branchExclMode ? excludedBranches.length > 0 : state.filterBranch !== "all";
  const hasYearFilter = yearExclMode ? excludedYears.length > 0 : state.filterYear !== "all";

  const hasDrawerFilter = hasYearFilter || hasBranchFilter || state.timerMinutes !== 15;
  const hasActiveFilters =
    state.filterStatus !== "all" || hasYearFilter || hasBranchFilter || qLower.length > 0;

  const filtered = state.catalog.filter((p) => {
    const isSolved = Boolean(state.progress.attempts[p.id]);
    const bg = normalizeBranchGroup(p.branch);
    if (state.filterStatus === "solved" && !isSolved) return false;
    if (state.filterStatus === "unsolved" && isSolved) return false;
    if (yearExclMode) {
      if (excludedYears.includes(String(p.year))) return false;
    } else if (state.filterYear !== "all" && String(p.year) !== state.filterYear) {
      return false;
    }
    if (branchExclMode) {
      if (excludedBranches.includes(bg)) return false;
    } else if (state.filterBranch !== "all" && bg !== state.filterBranch) {
      return false;
    }
    if (qLower) {
      const hay = `${p.id} ${p.branch} ${p.branch_name} ${p.year}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const unsolvedPool = state.catalog.filter((p) => {
    if (state.progress.attempts[p.id]) return false;
    const bg = normalizeBranchGroup(p.branch);
    if (branchExclMode && excludedBranches.includes(bg)) return false;
    if (yearExclMode && excludedYears.includes(String(p.year))) return false;
    return true;
  });
  const isCustomTimer = !PRESET_TIMERS.includes(state.timerMinutes);
  const isViewEnter = appEl.dataset.view !== "dashboard";
  appEl.dataset.view = "dashboard";

  const statusHeading =
    state.filterStatus === "solved"
      ? "Solved Papers"
      : state.filterStatus === "unsolved"
        ? "Unsolved Papers"
        : "All Papers";
  const statusSegIndex =
    state.filterStatus === "unsolved" ? 1 : state.filterStatus === "solved" ? 2 : 0;
  const fromSegIndex = prevStatusSegIndex;
  prevStatusSegIndex = statusSegIndex;
  const filterKey = `${state.filterStatus}|${state.filterBranchMode}:${state.filterBranch}:${excludedBranches.join(",")}|${state.filterYearMode}:${state.filterYear}:${excludedYears.join(",")}`;
  const isFilterSwitch = !isViewEnter && lastFilterKey !== null && lastFilterKey !== filterKey;
  lastFilterKey = filterKey;
  const prevSidebarScroll = appEl.querySelector(".os-sidebar")?.scrollTop || 0;

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <button id="btn-sidebar-toggle" class="btn btn-ghost btn-icon ${state.sidebarCollapsed ? "is-collapsed" : ""}" type="button" title="Toggle sidebar" aria-label="Toggle sidebar and filters" aria-expanded="${!state.sidebarCollapsed}">
            ${sidebarIconSvg()}
          </button>
          <span class="brand-wrap">
            <span class="brand-mark">GA</span>
            <span>GATE Aptitude</span>
          </span>
        </div>

        <div class="topbar-center hide-sm">
          <div class="field-input-wrap toolbar-search">
            <span class="field-input-icon">${searchIconSvg()}</span>
            <input id="inp-search" class="field-input with-icon" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="Search papers, branches, or years…" aria-label="Search papers" />
            ${
              state.searchQuery
                ? `<button type="button" class="search-clear-btn" data-clear-search aria-label="Clear search">${closeIconSvg()}</button>`
                : `<span class="search-kbd" aria-hidden="true">/</span>`
            }
          </div>
        </div>

        <div class="topbar-right">
          <div class="topbar-cluster">
            <button id="btn-calc-dash" class="btn btn-sm" type="button" title="Scientific Calculator">${calcIconSvg()} <span class="hide-xs">Calc</span></button>
            <button id="btn-theme" class="btn btn-icon" type="button" title="Toggle light/dark theme" aria-label="Toggle theme">${themeIconSvg(state.theme)}</button>
            <span class="topbar-sep hide-sm" aria-hidden="true"></span>
            <button id="btn-export" class="btn btn-sm hide-sm" type="button" title="Export progress JSON">${downloadIconSvg()} Export</button>
            <label class="btn btn-sm hide-sm" style="margin:0;cursor:pointer;" title="Import progress JSON">
              ${uploadIconSvg()} Import <input id="inp-import" type="file" accept="application/json" class="hidden" />
            </label>
          </div>
        </div>
      </div>
      <div class="hud-progress"><div class="hud-progress-fill" style="width:${pctDone}%"></div></div>
    </header>

    <div class="os-shell ${state.sidebarCollapsed ? "sidebar-collapsed" : ""}">
      <div id="os-sidebar-backdrop" class="os-sidebar-backdrop ${state.mobileSidebarOpen ? "open" : ""}"></div>
      <aside class="os-sidebar rim-box ${state.mobileSidebarOpen ? "open" : ""}" aria-label="Library navigation and controls">
        <div class="os-sheet-grabber" aria-hidden="true"></div>
        <div class="os-sidebar-head-mobile">
          <span class="brand-wrap"><span class="brand-mark">GA</span><span>Library & Filters</span></span>
          <button id="btn-sidebar-close" class="btn btn-ghost btn-circle" type="button" aria-label="Close sidebar">${closeIconSvg()}</button>
        </div>

        <div class="sb-section">
          <div class="sb-label">Library</div>
          <button type="button" class="sb-item ${state.filterStatus === "all" ? "active" : ""}" data-status="all">
            <span class="sb-item-left">${layersIconSvg()} All Papers</span>
            <span class="sb-count">${totalPapers}</span>
          </button>
          <button type="button" class="sb-item ${state.filterStatus === "unsolved" ? "active" : ""}" data-status="unsolved">
            <span class="sb-item-left">${circleDashedIconSvg()} Unsolved</span>
            <span class="sb-count">${unsolvedCount}</span>
          </button>
          <button type="button" class="sb-item ${state.filterStatus === "solved" ? "active" : ""}" data-status="solved">
            <span class="sb-item-left">${checkCircleIconSvg()} Solved</span>
            <span class="sb-count">${solvedCount}</span>
          </button>
        </div>

        <div class="sb-section">
          <div class="sb-label">Practice</div>
          ${
            nextPaper
              ? `<button id="btn-sb-next" type="button" class="sb-item">
                  <span class="sb-item-left">${playIconSvg()} Start Today's Set</span>
                  <span class="sb-count">→</span>
                </button>`
              : ""
          }
          ${
            unsolvedPool.length > 1
              ? `<button id="btn-sb-random" type="button" class="sb-item">
                  <span class="sb-item-left">${shuffleIconSvg()} Random Unsolved</span>
                  <span class="sb-count">${unsolvedPool.length}</span>
                </button>`
              : ""
          }
          <button id="btn-drill" type="button" class="sb-item" ${drillCounts.total === 0 ? "disabled" : ""}>
            <span class="sb-item-left">${flameIconSvg()} Revision Drill</span>
            <span class="sb-count">${drillCounts.total}</span>
          </button>
        </div>

        <div class="sb-section">
          <div class="sb-label">Mock Timer</div>
          <div class="sb-timer-grid" role="group" aria-label="Mock timer duration">
            ${[10, 15, 20, 30]
              .map(
                (m) =>
                  `<button type="button" class="sb-timer-btn ${state.timerMinutes === m ? "active" : ""}" data-timer-min="${m}">${m}m</button>`
              )
              .join("")}
            <button type="button" class="sb-timer-btn ${state.timerMinutes === 0 ? "active" : ""}" data-timer-min="0">∞</button>
            <button type="button" class="sb-timer-btn ${isCustomTimer ? "active" : ""}" data-timer-min="custom">
              ${isCustomTimer ? `${state.timerMinutes}m` : "Set"}
            </button>
          </div>
        </div>

        <div class="sb-section">
          <div class="sb-label">Filter</div>
          <div class="sb-filter-fields">
            <div class="sb-filter-group">
              <div class="sb-filter-head">
                <span class="sb-filter-name">Branch</span>
                <div class="sb-mode-seg" role="group" aria-label="Branch filter mode">
                  <button type="button" class="sb-mode-btn ${!branchExclMode ? "active" : ""}" data-branch-mode="include">Include</button>
                  <button type="button" class="sb-mode-btn is-exclude ${branchExclMode ? "active" : ""}" data-branch-mode="exclude">Exclude</button>
                </div>
              </div>
              <div class="gpt-select-wrap">
                <select id="sel-branch" class="gpt-select-native" aria-label="${branchExclMode ? "Exclude branch" : "Include branch"}">
                  ${
                    branchExclMode
                      ? `<option value="__none__" data-sep="after" selected>${
                          excludedBranches.length
                            ? `${excludedBranches.length} excluded`
                            : "Hide branches…"
                        }</option>
                        ${
                          excludedBranches.length
                            ? `<option value="__clear__" data-meta="${excludedBranches.length}" data-sep="after">Show all branches</option>`
                            : ""
                        }
                        ${branches
                          .map((b) => {
                            const hidden = excludedBranches.includes(b);
                            return `<option value="${b}" data-meta="${hidden ? "Hidden" : branchCounts[b] || 0}">${hidden ? "✓ " : ""}${escapeHtml(BRANCH_LABELS[b] || b)}</option>`;
                          })
                          .join("")}`
                      : `<option value="all" data-meta="${totalPapers}" data-sep="after" ${state.filterBranch === "all" ? "selected" : ""}>All Branches</option>
                        ${branches
                          .map(
                            (b) =>
                              `<option value="${b}" data-meta="${branchCounts[b] || 0}" ${state.filterBranch === b ? "selected" : ""}>${escapeHtml(BRANCH_LABELS[b] || b)}</option>`
                          )
                          .join("")}`
                  }
                </select>
              </div>
              ${
                branchExclMode && excludedBranches.length
                  ? `<div class="excl-chips">${excludedBranches
                      .map(
                        (b) =>
                          `<button type="button" class="excl-chip" data-remove-ex-branch="${escapeHtml(b)}" title="Show ${escapeHtml(b)} again">− ${escapeHtml(b)} <span aria-hidden="true">×</span></button>`
                      )
                      .join("")}</div>`
                  : ""
              }
            </div>

            <div class="sb-filter-group">
              <div class="sb-filter-head">
                <span class="sb-filter-name">Year</span>
                <div class="sb-mode-seg" role="group" aria-label="Year filter mode">
                  <button type="button" class="sb-mode-btn ${!yearExclMode ? "active" : ""}" data-year-mode="include">Include</button>
                  <button type="button" class="sb-mode-btn is-exclude ${yearExclMode ? "active" : ""}" data-year-mode="exclude">Exclude</button>
                </div>
              </div>
              <div class="gpt-select-wrap">
                <select id="sel-year" class="gpt-select-native" aria-label="${yearExclMode ? "Exclude year" : "Include year"}">
                  ${
                    yearExclMode
                      ? `<option value="__none__" data-sep="after" selected>${
                          excludedYears.length
                            ? `${excludedYears.length} excluded`
                            : "Hide years…"
                        }</option>
                        ${
                          excludedYears.length
                            ? `<option value="__clear__" data-meta="${excludedYears.length}" data-sep="after">Show all years</option>`
                            : ""
                        }
                        ${years
                          .map((y) => {
                            const ys = String(y);
                            const hidden = excludedYears.includes(ys);
                            return `<option value="${ys}" data-meta="${hidden ? "Hidden" : yearCounts[y] || 0}">${hidden ? "✓ " : ""}${y}</option>`;
                          })
                          .join("")}`
                      : `<option value="all" data-meta="${totalPapers}" data-sep="after" ${state.filterYear === "all" ? "selected" : ""}>All Years</option>
                        ${years
                          .map(
                            (y) =>
                              `<option value="${y}" data-meta="${yearCounts[y] || 0}" ${state.filterYear === String(y) ? "selected" : ""}>${y}</option>`
                          )
                          .join("")}`
                  }
                </select>
              </div>
              ${
                yearExclMode && excludedYears.length
                  ? `<div class="excl-chips">${excludedYears
                      .map(
                        (y) =>
                          `<button type="button" class="excl-chip" data-remove-ex-year="${escapeHtml(y)}" title="Show ${escapeHtml(y)} again">− ${escapeHtml(y)} <span aria-hidden="true">×</span></button>`
                      )
                      .join("")}</div>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="sb-mobile-data-row">
          <button id="btn-export-mob" class="btn btn-sm" type="button">${downloadIconSvg()} Export</button>
          <label class="btn btn-sm" style="margin:0;cursor:pointer;">
            ${uploadIconSvg()} Import <input id="inp-import-mob" type="file" accept="application/json" class="hidden" />
          </label>
        </div>

        <div class="sb-footer">
          <div class="sb-progress-row">
            <span>Progress</span>
            <span class="mono">${solvedCount}/${totalPapers} (${pctDone}%)</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pctDone}%"></div></div>
          <div class="sb-progress-row" style="font-size:11px;color:var(--lg-muted);">
            <span>${drillCounts.wrong} wrong · ${drillCounts.unattempted} skip</span>
            <span>${streak}d streak</span>
          </div>
        </div>
      </aside>

      <main class="os-main ${isViewEnter ? "dash-enter" : ""}">
        <div class="mobile-controls">
          <div class="field-input-wrap">
            <span class="field-input-icon">${searchIconSvg()}</span>
            <input id="inp-search-mob" class="field-input with-icon" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="Search paper / branch / year…" aria-label="Search papers" />
            ${
              state.searchQuery
                ? `<button type="button" class="search-clear-btn" data-clear-search aria-label="Clear search">${closeIconSvg()}</button>`
                : ""
            }
          </div>
          <div class="seg-track" style="--seg-count:3;--seg-index:${statusSegIndex};" role="tablist" aria-label="Filter status">
            <div class="seg-indicator" aria-hidden="true"></div>
            <button type="button" class="seg-btn ${state.filterStatus === "all" ? "active" : ""}" data-status="all">All (${totalPapers})</button>
            <button type="button" class="seg-btn ${state.filterStatus === "unsolved" ? "active" : ""}" data-status="unsolved">Unsolved (${unsolvedCount})</button>
            <button type="button" class="seg-btn ${state.filterStatus === "solved" ? "active" : ""}" data-status="solved">Solved (${solvedCount})</button>
          </div>
        </div>

        <div class="dash-hero-grid ${nextPaper ? "" : "no-hero"}">
          ${
            nextPaper
              ? `
            <section class="upnext-bar">
              <div class="upnext-top-row">
                <div class="kicker upnext-eyebrow">
                  <span class="upnext-orb" aria-hidden="true"></span>
                  Up Next · ${state.timerMinutes > 0 ? `${state.timerMinutes} min timer` : "Untimed"}
                </div>
                <span class="upnext-pill mono">${nextPaper.source === "official_pdf" ? "Official PDF" : "Archive"} · ${nextPaper.question_count} Qs / 15</span>
              </div>
              <div class="upnext-body">
                <span class="upnext-id mono">${escapeHtml(nextPaper.id)}</span>
                <h1 class="upnext-title">${escapeHtml(formatBranchName(nextPaper.branch, nextPaper.branch_name))}</h1>
                <div class="upnext-sub">GATE ${nextPaper.year} General Aptitude · ${unsolvedCount} left in queue</div>
              </div>
              <div class="upnext-actions">
                <button id="btn-start-next" class="btn btn-primary btn-lg" type="button">
                  ${playIconSvg()} Start Mock
                </button>
                ${
                  unsolvedPool.length > 1
                    ? `<button id="btn-random" class="btn btn-lg" type="button">${shuffleIconSvg()} <span>Random</span></button>`
                    : ""
                }
              </div>
            </section>
          `
              : ""
          }

          <section class="stats-strip" aria-label="Practice summary">
            <div class="stat-cell">
              <div class="stat-head-row">
                <span class="stat-label">${checkCircleIconSvg()} Solved</span>
                <span class="stat-meta-pill mono">${pctDone}%</span>
              </div>
              <div class="stat-val-row">
                <span class="stat-value mono">${solvedCount}<span class="stat-denom">/ ${totalPapers}</span></span>
              </div>
              <div class="stat-bar"><div class="stat-bar-fill ok" style="width:${pctDone}%"></div></div>
            </div>

            <div class="stat-cell">
              <div class="stat-head-row">
                <span class="stat-label">${targetIconSvg()} Avg Score</span>
                ${bestScore !== null ? `<span class="stat-meta-pill mono">Best ${bestScore}</span>` : `<span class="stat-meta-pill mono">15 max</span>`}
              </div>
              <div class="stat-val-row">
                <span class="stat-value mono">${avgScore}<span class="stat-denom">/ 15</span></span>
              </div>
              <div class="stat-bar"><div class="stat-bar-fill" style="width:${avgPct}%"></div></div>
            </div>

            <div class="stat-cell">
              <div class="stat-head-row">
                <span class="stat-label">${activityIconSvg()} Accuracy</span>
                ${totalAttempted ? `<span class="stat-meta-pill mono">${totalCorrect}/${totalAttempted}</span>` : ""}
              </div>
              <div class="stat-val-row">
                <span class="stat-value mono">${accuracy}</span>
              </div>
              <div class="stat-bar"><div class="stat-bar-fill ${accTone}" style="width:${accPct}%"></div></div>
            </div>

            <div class="stat-cell stat-cell-drill">
              <div class="stat-head-row">
                <span class="stat-label">${flameIconSvg()} <span class="drill-label-full">Revision Queue</span><span class="drill-label-short">To Review</span></span>
                <span class="stat-meta-pill ${streak > 0 ? "ok" : ""} mono">${streak}d streak</span>
              </div>
              <div class="stat-val-row">
                <span class="stat-value mono">${drillCounts.total}<span class="stat-denom"><span class="drill-unit-full">${drillCounts.total === 1 ? "question" : "questions"}</span><span class="drill-unit-short">Qs</span></span></span>
                ${
                  drillCounts.total > 0
                    ? `<button id="btn-drill-inline" class="btn btn-sm stat-drill-btn" type="button"><span class="drill-cta-full">Start Drill →</span><span class="drill-cta-short">Drill →</span></button>`
                    : `<span class="stat-meta-pill ok">All clear</span>`
                }
              </div>
              <div class="stat-chip-row">
                <span class="stat-dot-chip${drillCounts.wrong > 0 ? " err" : ""}"><span class="stat-dot"></span>${drillCounts.wrong} wrong</span>
                <span class="stat-dot-chip${drillCounts.unattempted > 0 ? " warn" : ""}"><span class="stat-dot"></span>${drillCounts.unattempted} skipped</span>
                ${drillCounts.bookmarked ? `<span class="stat-dot-chip drill-saved-chip"><span class="stat-dot"></span>${drillCounts.bookmarked} saved</span>` : ""}
              </div>
            </div>
          </section>
        </div>

        <div class="workspace-head">
          <h2 class="workspace-title">
            ${statusHeading}
            <span class="badge badge-neutral mono">${filtered.length}</span>
          </h2>
          ${
            hasActiveFilters
              ? `<button id="btn-reset-filters" class="btn btn-ghost btn-sm" type="button">${rotateCcwIconSvg()} Clear Filters</button>`
              : ""
          }
        </div>

        <section class="papers-grid ${isFilterSwitch ? "papers-fade" : ""}" aria-label="Papers list">
          ${
            filtered.length === 0
              ? `<div class="empty-state">
                  <span class="empty-icon-well">${searchIconSvg()}</span>
                  <div class="empty-title">No matching papers</div>
                  <div class="empty-sub">Try another branch, year, or keyword — or reset your active filters.</div>
                  <button id="btn-empty-reset" class="btn btn-sm" type="button">${rotateCcwIconSvg()} Clear Filters</button>
                </div>`
              : filtered
                  .map((p) => {
                    const att = state.progress.attempts[p.id];
                    const sourceTag = p.source === "official_pdf" ? "PDF" : "Archive";
                    const branchLabel = formatBranchName(p.branch, p.branch_name);
                    const scorePct = att ? Math.max(0, Math.min(100, (att.totalScore / att.maxMarks) * 100)) : 0;
                    return `
                    <article class="paper-card ${att ? "solved" : ""}" data-card-open="${escapeHtml(p.id)}" data-card-mode="${att ? "review" : "exam"}">
                      <div class="paper-top">
                        <div class="paper-info">
                          <div class="paper-id-row">
                            <span class="paper-dot" aria-hidden="true"></span>
                            <span class="paper-id">${escapeHtml(p.id)}</span>
                            ${
                              att
                                ? `<span class="badge badge-success mono">${att.totalScore}/${att.maxMarks}</span>`
                                : `<span class="badge badge-neutral mono">${p.year}</span>`
                            }
                          </div>
                          <div class="paper-branch">${escapeHtml(branchLabel)}</div>
                        </div>
                      </div>
                      ${
                        att
                          ? `<div class="paper-score-bar"><div class="paper-score-fill" style="width:${scorePct}%"></div></div>`
                          : ""
                      }
                      <div class="paper-bottom">
                        ${
                          att
                            ? ""
                            : `<span class="paper-foot-meta mono">${sourceTag} · 10 Qs</span>`
                        }
                        <div class="paper-actions">
                          <button class="btn ${att ? "btn-outline" : "paper-start-pill"}" data-start="${escapeHtml(p.id)}" type="button">
                            ${att ? "Retake" : "Start →"}
                          </button>
                          ${
                            att
                              ? `<button class="btn btn-soft" data-review="${escapeHtml(p.id)}" type="button">Review</button>`
                              : ""
                          }
                        </div>
                      </div>
                    </article>`;
                  })
                  .join("")
          }
        </section>
      </main>
    </div>

    <div class="ios-tabbar-scrim" aria-hidden="true"></div>
    <nav class="ios-tabbar rim-box" aria-label="Quick navigation">
      <div class="ios-tab-seg" style="--tab-index:${fromSegIndex};">
        <div class="ios-tab-indicator" aria-hidden="true"></div>
        <button type="button" class="ios-tab-btn ${state.filterStatus === "all" ? "active" : ""}" data-status="all">
          ${layersIconSvg()}<span>All</span>
        </button>
        <button type="button" class="ios-tab-btn ${state.filterStatus === "unsolved" ? "active" : ""}" data-status="unsolved">
          ${circleDashedIconSvg()}<span>Unsolved</span>
        </button>
        <button type="button" class="ios-tab-btn ${state.filterStatus === "solved" ? "active" : ""}" data-status="solved">
          ${checkCircleIconSvg()}<span>Solved</span>
        </button>
      </div>
      <span class="ios-tab-divider" aria-hidden="true"></span>
      <button id="btn-tab-filters" type="button" class="ios-tab-btn ios-tab-filter ${state.mobileSidebarOpen ? "active" : ""}">
        ${slidersIconSvg()}<span>Filters</span>${hasDrawerFilter ? `<span class="tab-filter-dot" aria-hidden="true"></span>` : ""}
      </button>
    </nav>
  `;

  const sidebarEl = appEl.querySelector(".os-sidebar");
  const sidebarBackdropEl = appEl.querySelector("#os-sidebar-backdrop");
  const tabFiltersBtn = appEl.querySelector("#btn-tab-filters");
  if (sidebarEl && prevSidebarScroll > 0) sidebarEl.scrollTop = prevSidebarScroll;
  const tabSegEl = appEl.querySelector(".ios-tab-seg");
  if (tabSegEl && fromSegIndex !== statusSegIndex) {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => tabSegEl.style.setProperty("--tab-index", String(statusSegIndex)))
    );
  }

  const setMobileDrawerOpen = (open) => {
    state.mobileSidebarOpen = Boolean(open);
    if (!state.mobileSidebarOpen) closeGlassPicker();
    sidebarEl?.classList.toggle("open", state.mobileSidebarOpen);
    sidebarBackdropEl?.classList.toggle("open", state.mobileSidebarOpen);
    tabFiltersBtn?.classList.toggle("active", state.mobileSidebarOpen);
    if (window.innerWidth <= 900) {
      appEl.querySelector("#btn-sidebar-toggle")?.setAttribute("aria-expanded", String(state.mobileSidebarOpen));
    }
  };
  const closeDrawer = ({ immediatePicker = false } = {}) => {
    if (immediatePicker) closeGlassPicker({ immediate: true });
    setMobileDrawerOpen(false);
  };
  closeGlassPicker({ immediate: true });
  enhanceSelect(appEl.querySelector("#sel-branch"), {
    title: branchExclMode ? "Exclude Branches" : "Filter by Branch",
  });
  enhanceSelect(appEl.querySelector("#sel-year"), {
    title: yearExclMode ? "Exclude Years" : "Filter by Year",
  });
  if (sidebarEl) {
    attachSheetDrag({
      sheetEl: sidebarEl,
      handleSelector: ".os-sheet-grabber, .os-sidebar-head-mobile",
      maxWidth: 900,
      threshold: 68,
      onDismiss: () => setMobileDrawerOpen(false),
    });
  }

  appEl.querySelector("#btn-sidebar-toggle")?.addEventListener("click", (e) => {
    if (window.innerWidth > 900) {
      closeGlassPicker();
      state.sidebarCollapsed = !state.sidebarCollapsed;
      try {
        localStorage.setItem("gate_ga_sidebar_collapsed_v1", state.sidebarCollapsed ? "1" : "0");
      } catch {
        // ignore
      }
      const shellEl = appEl.querySelector(".os-shell");
      shellEl?.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
      e.currentTarget.classList.toggle("is-collapsed", state.sidebarCollapsed);
      e.currentTarget.setAttribute("aria-expanded", String(!state.sidebarCollapsed));
      return;
    }
    setMobileDrawerOpen(!state.mobileSidebarOpen);
  });
  appEl.querySelector("#btn-tab-filters")?.addEventListener("click", () => {
    setMobileDrawerOpen(!state.mobileSidebarOpen);
  });
  appEl.querySelector("#btn-sidebar-close")?.addEventListener("click", () => {
    setMobileDrawerOpen(false);
  });
  sidebarBackdropEl?.addEventListener("click", () => {
    setMobileDrawerOpen(false);
  });

  appEl.querySelector("#btn-calc-dash")?.addEventListener("click", actions.toggleCalc);
  appEl.querySelector("#btn-theme")?.addEventListener("click", actions.toggleTheme);
  appEl.querySelector("#btn-export")?.addEventListener("click", actions.exportProgress);
  appEl.querySelector("#btn-export-mob")?.addEventListener("click", actions.exportProgress);
  const onImport = (e) => {
    const file = e.target.files?.[0];
    if (file) actions.importProgress(file);
  };
  appEl.querySelector("#inp-import")?.addEventListener("change", onImport);
  appEl.querySelector("#inp-import-mob")?.addEventListener("change", onImport);

  appEl.querySelectorAll("[data-timer-min]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const val = btn.dataset.timerMin;
      if (val === "custom") {
        closeDrawer();
        actions.promptCustomTimer();
        return;
      }
      actions.onTimerChange(Number(val));
      actions.render();
    })
  );

  const launchNext = () => {
    if (nextPaper) {
      closeDrawer();
      actions.startPaper(nextPaper, "exam");
    }
  };
  const launchRandom = () => {
    if (!unsolvedPool.length) return;
    closeDrawer();
    const pick = unsolvedPool[Math.floor(Math.random() * unsolvedPool.length)];
    actions.startPaper(pick, "exam");
  };
  appEl.querySelector("#btn-start-next")?.addEventListener("click", launchNext);
  appEl.querySelector("#btn-sb-next")?.addEventListener("click", launchNext);
  appEl.querySelector("#btn-random")?.addEventListener("click", launchRandom);
  appEl.querySelector("#btn-sb-random")?.addEventListener("click", launchRandom);

  const openDrill = () => {
    if (drillCounts.total === 0) return;
    closeDrawer();
    actions.promptDrillPicker();
  };
  appEl.querySelector("#btn-drill")?.addEventListener("click", openDrill);
  appEl.querySelector("#btn-drill-inline")?.addEventListener("click", openDrill);

  const resetFilters = () => {
    state.filterStatus = "all";
    state.filterYear = "all";
    state.filterBranch = "all";
    state.filterBranchMode = "include";
    state.filterYearMode = "include";
    state.excludedBranches = [];
    state.excludedYears = [];
    state.searchQuery = "";
    actions.render();
  };
  appEl.querySelector("#btn-reset-filters")?.addEventListener("click", resetFilters);
  appEl.querySelector("#btn-empty-reset")?.addEventListener("click", resetFilters);
  appEl.querySelectorAll("[data-clear-search]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.searchQuery = "";
      actions.render();
      const targetId = window.innerWidth <= 900 ? "inp-search-mob" : "inp-search";
      document.getElementById(targetId)?.focus();
    })
  );

  appEl.querySelectorAll("[data-status]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.filterStatus = btn.dataset.status;
      closeDrawer();
      actions.render();
    })
  );
  appEl.querySelectorAll("[data-branch-mode]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const next = btn.dataset.branchMode;
      if (state.filterBranchMode === next) return;
      state.filterBranchMode = next;
      if (next === "exclude") state.filterBranch = "all";
      else state.excludedBranches = [];
      actions.render();
    })
  );
  appEl.querySelectorAll("[data-year-mode]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const next = btn.dataset.yearMode;
      if (state.filterYearMode === next) return;
      state.filterYearMode = next;
      if (next === "exclude") state.filterYear = "all";
      else state.excludedYears = [];
      actions.render();
    })
  );
  appEl.querySelectorAll("[data-remove-ex-branch]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const b = btn.dataset.removeExBranch;
      state.excludedBranches = state.excludedBranches.filter((x) => x !== b);
      actions.render();
    })
  );
  appEl.querySelectorAll("[data-remove-ex-year]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const y = btn.dataset.removeExYear;
      state.excludedYears = state.excludedYears.filter((x) => x !== y);
      actions.render();
    })
  );
  appEl.querySelector("#sel-year")?.addEventListener("change", (e) => {
    const val = e.target.value;
    if (state.filterYearMode === "exclude") {
      if (val === "__none__") return;
      if (val === "__clear__") state.excludedYears = [];
      else if (state.excludedYears.includes(val)) {
        state.excludedYears = state.excludedYears.filter((x) => x !== val);
      } else {
        state.excludedYears = [...state.excludedYears, val].sort((a, b) => Number(b) - Number(a));
      }
      actions.render();
      return;
    }
    state.filterYear = val;
    actions.render();
  });
  appEl.querySelector("#sel-branch")?.addEventListener("change", (e) => {
    const val = e.target.value;
    if (state.filterBranchMode === "exclude") {
      if (val === "__none__") return;
      if (val === "__clear__") state.excludedBranches = [];
      else if (state.excludedBranches.includes(val)) {
        state.excludedBranches = state.excludedBranches.filter((x) => x !== val);
      } else {
        state.excludedBranches = [...state.excludedBranches, val].sort();
      }
      actions.render();
      return;
    }
    state.filterBranch = val;
    actions.render();
  });

  const bindSearch = (id) => {
    appEl.querySelector(`#${id}`)?.addEventListener("input", (e) => {
      const pos = e.target.selectionStart;
      state.searchQuery = e.target.value;
      actions.render();
      const inp = document.getElementById(id);
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    });
  };
  bindSearch("inp-search");
  bindSearch("inp-search-mob");

  appEl.querySelectorAll("[data-start]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const entry = state.catalog.find((p) => p.id === btn.dataset.start);
      if (entry) actions.startPaper(entry, "exam");
    })
  );
  appEl.querySelectorAll("[data-review]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const entry = state.catalog.find((p) => p.id === btn.dataset.review);
      if (entry) actions.startPaper(entry, "review");
    })
  );
  appEl.querySelectorAll("[data-card-open]").forEach((card) =>
    card.addEventListener("click", () => {
      const entry = state.catalog.find((p) => p.id === card.dataset.cardOpen);
      if (entry) actions.startPaper(entry, card.dataset.cardMode);
    })
  );
}
