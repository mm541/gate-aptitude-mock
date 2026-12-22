/**
 * Exam and Review view: question stage, MCQ/NAT input, action dock, palette sheet, and SVG scorecard.
 */

import { escapeHtml, formatTime, gradeQuestion, isMtaAnswer, renderRichText, scorePaper } from "../grader.js";
import { formatBranchName } from "../storage.js";
import {
  arrowLeftIconSvg,
  arrowRightIconSvg,
  bookmarkIconSvg,
  calcIconSvg,
  checkIconSvg,
  closeIconSvg,
  eraserIconSvg,
  externalLinkIconSvg,
  flagIconSvg,
  gridIconSvg,
  pauseIconSvg,
  playIconSvg,
  themeIconSvg,
  xIconSvg,
  zoomInIconSvg,
} from "../ui/icons.js";
import { attachSheetDrag } from "../ui/sheet-drag.js";

let lastRenderedPaperId = null;
let lastRenderedView = null;
let lastRenderedIdx = null;

function getPaletteStatusClass(state, q) {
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

function renderQuestionInput(state, q, isReview, grade, useDarkPaper) {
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
        <div class="nat-head">
          <label for="nat-input" class="kicker">Numerical Answer (NAT)</label>
          <span class="nat-hint">Decimals &amp; negatives OK</span>
        </div>
        <input id="nat-input" class="nat-input" type="text" value="${escapeHtml(userAns)}"
          placeholder="0.00" ${isReview ? "readonly" : ""} />
        ${
          isReview
            ? ""
            : `<div class="nat-keypad">
                ${["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ".", "-", "⌫", "Clear"]
                  .map((k) => {
                    const cls = k === "Clear" ? "nat-key nat-clear" : k === "⌫" ? "nat-key nat-bs" : "nat-key";
                    return `<button type="button" class="${cls}" data-nat="${k}">${k}</button>`;
                  })
                  .join("")}
              </div>`
        }
      </div>
    `;
  }

  const letters = ["A", "B", "C", "D"];
  if (!hasRichOptions) {
    return `
      <div class="kicker" style="margin-top:0.5rem;">${isReview ? "Answer Review" : "Select Option"}</div>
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
          let statusTag = "";
          if (isReview) {
            if (acceptedList.includes(L) || isMtaAnswer(q.answer)) {
              cls = "correct";
              statusTag = `<span class="opt-status-tag correct">${checkIconSvg()} Correct</span>`;
            } else if (isSel && grade.status === "wrong") {
              cls = "wrong";
              statusTag = `<span class="opt-status-tag wrong">${xIconSvg()} Your Pick</span>`;
            }
          } else if (isSel) {
            statusTag = `<span class="opt-status-tag selected">${checkIconSvg()}</span>`;
          }
          return `
            <button type="button" class="opt-btn ${cls}" data-opt="${L}" ${isReview ? "disabled" : ""}>
              <span class="opt-letter">${L}</span>
              <div class="opt-content">
                ${renderRichText(optText)}
                ${optImgs
                  .map(
                    (src) =>
                      `<img class="${useDarkPaper ? "dark-paper" : ""}" src="./data/${escapeHtml(src)}" alt="Option ${L}" />`
                  )
                  .join("")}
              </div>
              ${statusTag}
            </button>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderPaperImage(src, alt, useDarkPaper, isDarkTheme) {
  return `
    <div class="q-image-wrap ${useDarkPaper ? "dark-paper" : ""}">
      <div class="q-image-bar">
        <span class="zoom-hint">${zoomInIconSvg()} Click image to enlarge</span>
        ${
          isDarkTheme
            ? `<button type="button" class="paper-toggle-btn" data-toggle-dark-paper title="Toggle low-glare dark paper for scanned PDFs" aria-pressed="${useDarkPaper ? "true" : "false"}">
                <span>Dark Paper</span>
                <span class="switch-pill ${useDarkPaper ? "on" : ""}"><span class="switch-thumb"></span></span>
              </button>`
            : ""
        }
      </div>
      <img class="q-image" src="./data/${escapeHtml(src)}" alt="${escapeHtml(alt)}" data-zoom="./data/${escapeHtml(src)}" />
    </div>
  `;
}

export function renderExamOrReview(appEl, state, actions) {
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
  const nextUnsolved = isReview ? actions.getNextRecommendedPaper(paper.id) : null;
  const useDarkPaper = state.theme === "dark" && state.darkPaper;

  const isViewEnter = appEl.dataset.view !== state.view || paper.id !== lastRenderedPaperId;
  appEl.dataset.view = state.view;

  let stageAnimClass = "";
  if (isViewEnter || lastRenderedView !== state.view) {
    stageAnimClass = "q-enter-fade";
  } else if (state.currentIdx > lastRenderedIdx) {
    stageAnimClass = "q-enter-next";
  } else if (state.currentIdx < lastRenderedIdx) {
    stageAnimClass = "q-enter-prev";
  }
  lastRenderedPaperId = paper.id;
  lastRenderedView = state.view;
  lastRenderedIdx = state.currentIdx;

  const isTimed = state.timerMinutes > 0 && !state.isMistakeDrill;
  const timerText = formatTime(isReview ? state.elapsedSec : isTimed ? state.timeLeftSec : state.elapsedSec);
  const hudPct = questions.length ? ((state.currentIdx + 1) / questions.length) * 100 : 0;

  const searchQuery = encodeURIComponent(
    `site:gateoverflow.in GATE ${q.origYear || paper.year} ${q.origBranch || paper.branch} General Aptitude Q${origQno}`
  );

  let cntAns = 0, cntNotAns = 0, cntMarked = 0, cntNotVis = 0;
  let cntRevCorr = 0, cntRevWrong = 0, cntRevSkip = 0;
  for (const item of questions) {
    const cls = getPaletteStatusClass(state, item);
    if (isReview) {
      if (cls === "rev-correct") cntRevCorr++;
      else if (cls === "rev-wrong") cntRevWrong++;
      else cntRevSkip++;
    } else {
      if (cls === "answered" || cls === "answered-marked") cntAns++;
      else if (cls === "not-answered") cntNotAns++;
      if (cls === "marked" || cls === "answered-marked") cntMarked++;
      else if (cls === "") cntNotVis++;
    }
  }

  const palettePct = questions.length
    ? Math.round(((isReview ? cntRevCorr : cntAns) / questions.length) * 100)
    : 0;

  const scorePct = summary ? Math.max(0, Math.min(100, Math.round((summary.totalScore / summary.maxMarks) * 100))) : 0;
  const ringColor = scorePct >= 60 ? "var(--lg-ok)" : scorePct >= 35 ? "var(--lg-warn)" : "var(--lg-err)";
  const ringCircumference = 169.646; // 2 * pi * 27
  const ringOffset = ringCircumference * (1 - scorePct / 100);
  const avgPerQ = questions.length ? Math.round(state.elapsedSec / questions.length) : 0;
  const revAttempted = summary ? summary.correct + summary.wrong : 0;
  const revAccuracy = revAttempted ? `${Math.round((summary.correct / revAttempted) * 100)}%` : "—";

  const curAnswered = String(state.responses[q.qno] ?? "").trim() !== "";
  const curMarked = state.marked.has(q.qno);

  appEl.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <button id="btn-back" class="btn btn-ghost btn-sm" type="button" aria-label="Back to Papers">${arrowLeftIconSvg()} <span class="hide-xs">Papers</span></button>
          <span class="paper-pill mono">${escapeHtml(paper.id)} <span class="hide-sm">· ${questions.length} Qs</span></span>
        </div>

        <div class="topbar-center">
          <span class="paper-pill mono">
            ${isReview ? `Review · ${summary.totalScore} / ${summary.maxMarks}` : `Q ${state.currentIdx + 1} / ${questions.length} · ${cntAns} Answered`}
          </span>
        </div>

        <div class="topbar-right">
          <div id="exam-timer-wrap" class="timer-wrap ${!isReview && isTimed && state.timeLeftSec <= 60 ? "danger" : !isReview && isTimed && state.timeLeftSec <= 180 ? "warning" : ""}">
            <span class="timer-label hide-xs">${isReview ? "TIME" : isTimed ? "LEFT" : "ELAPSED"}</span>
            <span id="exam-timer" class="timer-badge">${timerText}</span>
          </div>
          <div class="topbar-cluster">
            <button id="btn-mobile-palette" class="btn btn-sm mobile-only-btn" type="button" aria-label="Toggle question palette">
              ${gridIconSvg()} <span class="mono">${isReview ? `${cntRevCorr}/${questions.length}` : `${cntAns}/${questions.length}`}</span>
            </button>
            ${
              !isReview
                ? `<button id="btn-pause" class="btn btn-sm hide-sm" type="button">${state.paused ? `${playIconSvg()} Resume` : `${pauseIconSvg()} Pause`}</button>`
                : ""
            }
            <button id="btn-calc" class="btn btn-sm" type="button" aria-label="Calculator">${calcIconSvg()} <span class="hide-xs">Calc</span></button>
            <button id="btn-theme" class="btn btn-icon" type="button" title="Toggle light/dark theme" aria-label="Toggle light/dark theme">${themeIconSvg(state.theme)}</button>
          </div>
          ${
            isReview
              ? `<button id="btn-retake" class="btn btn-sm" type="button">Retake</button>`
              : `<button id="btn-submit" class="btn btn-success btn-sm" type="button">Submit</button>`
          }
        </div>
      </div>
      <div class="hud-progress"><div class="hud-progress-fill" style="width:${hudPct}%"></div></div>
    </header>

    ${
      isReview && summary
        ? `
      <div class="score-banner ${isViewEnter ? "view-enter" : ""}">
        <div class="score-top">
          <div class="score-ring-wrap">
            <div class="score-svg-wrap">
              <svg class="score-svg" viewBox="0 0 68 68" aria-hidden="true">
                <circle class="score-svg-track" cx="34" cy="34" r="27"></circle>
                <circle class="score-svg-fill" cx="34" cy="34" r="27"
                  stroke-dasharray="${ringCircumference}"
                  style="--ring-offset:${ringOffset.toFixed(2)};--ring-color:${ringColor};"></circle>
              </svg>
              <div class="score-svg-label">${scorePct}%</div>
            </div>
            <div>
              <div class="kicker">Review Summary</div>
              <div class="score-paper-title">${escapeHtml(paper.id)} — ${escapeHtml(formatBranchName(paper.branch, paper.branch_name))}</div>
            </div>
          </div>
          <div class="score-metrics">
            <div class="score-metric"><strong>${summary.totalScore} / ${summary.maxMarks}</strong><span>Score</span></div>
            <div class="score-metric"><strong style="color:var(--lg-ok)">${summary.correct}</strong><span>Correct</span></div>
            <div class="score-metric"><strong style="color:var(--lg-err)">${summary.wrong}</strong><span>Wrong</span></div>
            <div class="score-metric"><strong>${summary.unattempted}</strong><span>Skipped</span></div>
            <div class="score-metric"><strong>${revAccuracy}</strong><span>Accuracy</span></div>
            <div class="score-metric"><strong>${formatTime(avgPerQ)}</strong><span>Avg / Q</span></div>
          </div>
          ${
            nextUnsolved
              ? `<button id="btn-next-paper" class="btn btn-primary btn-sm" type="button">Next: ${escapeHtml(nextUnsolved.id)} ${arrowRightIconSvg()}</button>`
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
                <span class="mono" style="color:var(--lg-muted)">${formatTime(t)}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>
    `
        : ""
    }

    <div class="exam-layout ${isReview ? "is-review" : ""}">
      <section class="q-panel">
        <div class="q-header">
          <div class="q-header-left">
            <span class="q-number-title">Question ${state.currentIdx + 1} <span class="mono" style="color:var(--lg-muted);font-weight:500;">of ${questions.length}</span></span>
            <span class="badge badge-neutral mono q-header-paper-mob">${escapeHtml(paper.id)}</span>
            <span class="badge badge-primary">${escapeHtml(q.type || "MCQ")}</span>
            <span class="badge badge-neutral mono">+${q.marks} / ${negMark}</span>
            ${q.topic ? `<span class="badge badge-warn">${escapeHtml(q.topic)}</span>` : ""}
            ${q.origPaperId ? `<span class="badge badge-neutral mono">${escapeHtml(q.origPaperId)} Q${origQno}</span>` : ""}
          </div>
          <div class="q-header-right">
            <div class="q-header-status-group">
              ${!isReview && curMarked ? `<span class="badge badge-warn">Marked</span>` : !isReview && curAnswered ? `<span class="badge badge-success">Answered</span>` : ""}
              <span class="q-time-chip" title="Time spent on this question">
                Q time: <span id="q-time-live">${formatTime(state.qTimes[q.qno] || 0)}</span>
              </span>
            </div>
            <button id="btn-bookmark" class="bm-btn ${isBookmarked ? "active" : ""}" type="button">
              ${bookmarkIconSvg(isBookmarked)} ${isBookmarked ? "Bookmarked" : "Bookmark"}
            </button>
          </div>
        </div>

        <div class="q-body ${stageAnimClass}">
          ${
            !isReview
              ? `
            <div id="pause-overlay" class="pause-overlay ${state.paused ? "open" : ""}" aria-hidden="${!state.paused}">
              <div class="pause-card rim-box">
                <span class="pause-icon-well">${pauseIconSvg()}</span>
                <div class="pause-title">Test Paused</div>
                <div id="pause-time-badge" class="badge badge-neutral mono">${isTimed ? `Paused at ${timerText}` : `Elapsed ${timerText}`}</div>
                <p class="pause-sub">Your timer is stopped and the question is hidden until you resume.</p>
                <button id="btn-resume-curtain" class="btn btn-primary btn-lg" type="button">${playIconSvg()} Resume Test</button>
              </div>
            </div>
          `
              : ""
          }

          ${
            q.image && (!q.options || q.options.length === 0)
              ? renderPaperImage(q.image, `Question ${q.qno}`, useDarkPaper, state.theme === "dark")
              : `
                <div class="q-text">${renderRichText(q.text)}</div>
                ${(q.images || [])
                  .map((src) => renderPaperImage(src, "Question diagram", useDarkPaper, state.theme === "dark"))
                  .join("")}
              `
          }

          ${renderQuestionInput(state, q, isReview, grade, useDarkPaper)}

          ${
            isReview && grade
              ? `
            <div class="review-box ${grade.status === "correct" ? "correct" : grade.status === "wrong" ? "wrong" : ""}">
              <div class="review-head">
                <div class="review-verdict-group">
                  <span class="badge ${grade.status === "correct" ? "badge-success" : grade.status === "wrong" ? "badge-danger" : "badge-neutral"}">
                    ${
                      grade.mta
                        ? "Marks To All"
                        : grade.status === "correct"
                          ? "Correct ✓"
                          : grade.status === "wrong"
                            ? "Incorrect ✕"
                            : "Skipped"
                    }
                  </span>
                  <div class="review-chips">
                    <span class="review-chip"><span>Key</span><strong class="mono">${escapeHtml(q.answer)}</strong></span>
                    ${state.responses[q.qno] ? `<span class="review-chip"><span>Yours</span><strong class="mono">${escapeHtml(state.responses[q.qno])}</strong></span>` : ""}
                    <span class="review-chip"><span>Marks</span><strong class="mono">${grade.score > 0 ? `+${grade.score.toFixed(2).replace(/\.00$/, "")}` : grade.score.toFixed(2).replace(/\.00$/, "")}</strong></span>
                  </div>
                </div>
                <a class="btn btn-sm review-link-btn" href="https://www.google.com/search?q=${searchQuery}" target="_blank" rel="noopener noreferrer">
                  GATE Overflow ${externalLinkIconSvg()}
                </a>
              </div>
              ${
                q.solution
                  ? `<div class="solution-text"><div class="kicker" style="display:flex;margin-bottom:6px;">Solution</div>${renderRichText(q.solution)}</div>`
                  : ""
              }
            </div>
          `
              : ""
          }
        </div>

        <div class="q-footer">
          <div class="dock-tiles">
            ${
              isReview
                ? `<button id="btn-bookmark-dock" class="dock-tile ${isBookmarked ? "active" : ""}" type="button">
                    <span class="dock-icon">${bookmarkIconSvg(isBookmarked)}</span>
                    <span>${isBookmarked ? "Saved" : "Bookmark"}</span>
                  </button>
                  <a class="dock-tile" href="https://www.google.com/search?q=${searchQuery}" target="_blank" rel="noopener noreferrer">
                    <span class="dock-icon">${externalLinkIconSvg()}</span>
                    <span>Discuss</span>
                  </a>`
                : `<button id="btn-clear" class="dock-tile" type="button">
                    <span class="dock-icon">${eraserIconSvg()}</span>
                    <span>Clear</span>
                  </button>
                  <button id="btn-mark-next" class="dock-tile mark" type="button">
                    <span class="dock-icon">${flagIconSvg()}</span>
                    <span>Mark & Next</span>
                  </button>
                  <button id="btn-pause-dock" class="dock-tile" type="button">
                    <span class="dock-icon">${state.paused ? playIconSvg() : pauseIconSvg()}</span>
                    <span>${state.paused ? "Resume" : "Pause"}</span>
                  </button>`
            }
          </div>

          <div class="q-nav-group">
            <button id="btn-prev" class="btn" type="button" ${state.currentIdx === 0 ? "disabled" : ""}>
              ${arrowLeftIconSvg()} Previous
            </button>
            <button id="btn-next" class="btn btn-primary" type="button">
              ${state.currentIdx === questions.length - 1 ? (isReview ? "Back to Dashboard" : "Save") : isReview ? "Next" : "Save & Next"} ${arrowRightIconSvg()}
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

      <div id="palette-backdrop" class="palette-backdrop ${state.mobilePaletteOpen ? "open" : ""}"></div>
      <aside class="palette-card rim-box ${state.mobilePaletteOpen ? "open" : ""}">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="palette-header">
          <div class="kicker">${gridIconSvg()} Question Palette</div>
          <div class="palette-header-right">
            <span class="badge badge-neutral mono">${state.currentIdx + 1}/${questions.length}</span>
            <button id="btn-close-palette" class="btn btn-circle palette-close-btn" type="button" aria-label="Close question palette">${closeIconSvg()}</button>
          </div>
        </div>
        <div class="palette-progress" title="${palettePct}% ${isReview ? "correct" : "answered"}">
          <div class="palette-progress-fill" style="width:${palettePct}%"></div>
        </div>

        <div class="palette-grid">
          ${questions
            .map(
              (item, idx) => `
            <button type="button" class="pal-btn ${getPaletteStatusClass(state, item)} ${idx === state.currentIdx ? "current" : ""}" data-jump="${idx}">
              ${idx + 1}
            </button>`
            )
            .join("")}
        </div>

        <div class="legend">
          ${
            isReview
              ? `
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-ok-soft);border-color:var(--lg-ok-border);"></span>Correct</span><span class="legend-count">${cntRevCorr}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-err-soft);border-color:var(--lg-err-border);"></span>Wrong</span><span class="legend-count">${cntRevWrong}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-well);border-color:var(--lg-hairline);"></span>Skipped</span><span class="legend-count">${cntRevSkip}</span></div>
          `
              : `
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-ok-soft);border-color:var(--lg-ok-border);"></span>Answered</span><span class="legend-count">${cntAns}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-err-soft);border-color:var(--lg-err-border);"></span>Unanswered</span><span class="legend-count">${cntNotAns}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-warn-soft);border-color:var(--lg-warn-border);"></span>Marked</span><span class="legend-count">${cntMarked}</span></div>
            <div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:var(--lg-control);border-color:var(--lg-hairline);"></span>Not Visited</span><span class="legend-count">${cntNotVis}</span></div>
          `
          }
        </div>

        <div class="palette-meta-footer">
          <span>${escapeHtml(formatBranchName(paper.branch, paper.branch_name))}</span>
          <span class="mono">${palettePct}% ${isReview ? "correct" : "answered"}</span>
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
      actions.promptLeaveExam();
      return;
    }
    actions.exitReview();
  });

  appEl.querySelector("#btn-theme")?.addEventListener("click", actions.toggleTheme);
  appEl.querySelector("#btn-calc")?.addEventListener("click", actions.toggleCalc);
  appEl.querySelector("#btn-submit")?.addEventListener("click", actions.promptSubmitExam);
  appEl.querySelector("#btn-submit-side")?.addEventListener("click", () => {
    state.mobilePaletteOpen = false;
    actions.promptSubmitExam();
  });

  const pauseOverlayEl = appEl.querySelector("#pause-overlay");
  const pauseTimeBadgeEl = appEl.querySelector("#pause-time-badge");
  const pauseTopBtn = appEl.querySelector("#btn-pause");
  const pauseDockBtn = appEl.querySelector("#btn-pause-dock");
  const setPaused = (next) => {
    state.paused = Boolean(next);
    pauseOverlayEl?.classList.toggle("open", state.paused);
    pauseOverlayEl?.setAttribute("aria-hidden", String(!state.paused));
    if (state.paused && pauseTimeBadgeEl) {
      const liveText = formatTime(isTimed ? state.timeLeftSec : state.elapsedSec);
      pauseTimeBadgeEl.textContent = isTimed ? `Paused at ${liveText}` : `Elapsed ${liveText}`;
    }
    if (pauseTopBtn) {
      pauseTopBtn.innerHTML = state.paused ? `${playIconSvg()} Resume` : `${pauseIconSvg()} Pause`;
    }
    if (pauseDockBtn) {
      pauseDockBtn.innerHTML = `<span class="dock-icon">${state.paused ? playIconSvg() : pauseIconSvg()}</span><span>${state.paused ? "Resume" : "Pause"}</span>`;
    }
  };
  const togglePause = () => setPaused(!state.paused);
  pauseTopBtn?.addEventListener("click", togglePause);
  pauseDockBtn?.addEventListener("click", togglePause);
  appEl.querySelector("#btn-resume-curtain")?.addEventListener("click", () => setPaused(false));

  const paletteCardEl = appEl.querySelector(".palette-card");
  const paletteBackdropEl = appEl.querySelector("#palette-backdrop");
  const setMobilePaletteOpen = (open) => {
    state.mobilePaletteOpen = Boolean(open);
    paletteCardEl?.classList.toggle("open", state.mobilePaletteOpen);
    paletteBackdropEl?.classList.toggle("open", state.mobilePaletteOpen);
    appEl.querySelector("#btn-mobile-palette")?.setAttribute("aria-expanded", String(state.mobilePaletteOpen));
  };
  appEl.querySelector("#btn-mobile-palette")?.addEventListener("click", () => {
    setMobilePaletteOpen(!state.mobilePaletteOpen);
  });
  appEl.querySelector("#btn-close-palette")?.addEventListener("click", () => {
    setMobilePaletteOpen(false);
  });
  paletteBackdropEl?.addEventListener("click", () => {
    setMobilePaletteOpen(false);
  });
  if (paletteCardEl) {
    attachSheetDrag({
      sheetEl: paletteCardEl,
      handleSelector: ".sheet-handle, .palette-header",
      maxWidth: 960,
      threshold: 68,
      onDismiss: () => setMobilePaletteOpen(false),
    });
  }

  appEl.querySelectorAll("[data-toggle-dark-paper]").forEach((btn) =>
    btn.addEventListener("click", actions.toggleDarkPaper)
  );

  appEl.querySelector("#btn-retake")?.addEventListener("click", () => {
    if (state.isMistakeDrill) actions.startMistakeDrill();
    else actions.startPaper(paper, "exam");
  });
  appEl.querySelector("#btn-next-paper")?.addEventListener("click", () => {
    if (nextUnsolved) actions.startPaper(nextUnsolved, "exam");
  });
  appEl.querySelector("#btn-bookmark")?.addEventListener("click", () => actions.toggleBookmark(origPaperId, origQno));
  appEl.querySelector("#btn-bookmark-dock")?.addEventListener("click", () => actions.toggleBookmark(origPaperId, origQno));

  appEl.querySelectorAll("[data-zoom]").forEach((img) =>
    img.addEventListener("click", () => actions.openZoom(img.dataset.zoom))
  );

  appEl.querySelectorAll("[data-opt]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.responses[q.qno] = btn.dataset.opt;
      actions.render();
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
    actions.render();
  });

  appEl.querySelector("#btn-mark-next")?.addEventListener("click", () => {
    state.marked.add(q.qno);
    if (state.currentIdx < questions.length - 1) {
      state.currentIdx += 1;
      state.visited.add(questions[state.currentIdx].qno);
    }
    actions.render();
  });

  appEl.querySelector("#btn-prev")?.addEventListener("click", () => {
    if (state.currentIdx > 0) {
      state.currentIdx -= 1;
      state.visited.add(questions[state.currentIdx].qno);
      actions.render();
    }
  });

  appEl.querySelector("#btn-next")?.addEventListener("click", () => {
    if (state.currentIdx < questions.length - 1) {
      state.currentIdx += 1;
      state.visited.add(questions[state.currentIdx].qno);
      actions.render();
    } else if (isReview) {
      actions.exitReview();
    } else {
      actions.render();
    }
  });

  appEl.querySelectorAll("[data-jump]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.currentIdx = Number(btn.dataset.jump);
      state.visited.add(questions[state.currentIdx].qno);
      state.mobilePaletteOpen = false;
      actions.render();
    })
  );
}
