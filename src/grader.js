/**
 * Pure grading, answer normalization, and KaTeX/HTML formatting helpers.
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Render PracticePaper text containing `[latex]...[/latex]` and newlines into safe HTML with KaTeX.
 */
export function renderRichText(raw) {
  if (!raw) return "";
  const parts = [];
  const regex = /\[latex\]([\s\S]*?)\[\/latex\]/g;
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      parts.push(formatPlainSegment(raw.slice(lastIdx, match.index)));
    }
    const tex = match[1].trim();
    const isDisplay = /\\begin\{|\\\\|\\displaystyle/.test(tex);
    parts.push(renderKatex(tex, isDisplay));
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < raw.length) {
    parts.push(formatPlainSegment(raw.slice(lastIdx)));
  }
  return parts.join("");
}

function formatPlainSegment(seg) {
  return escapeHtml(seg).replace(/\n/g, "<br>");
}

function renderKatex(tex, displayMode) {
  if (typeof window !== "undefined" && window.katex) {
    try {
      return window.katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
      });
    } catch {
      return `<code>${escapeHtml(tex)}</code>`;
    }
  }
  return `<code>${escapeHtml(tex)}</code>`;
}

export function isMtaAnswer(answerStr) {
  const norm = String(answerStr || "").trim().toUpperCase();
  return norm === "MTA" || norm === "MTA*";
}

/**
 * Evaluate a single question response according to official GATE marking rules.
 */
export function gradeQuestion(question, userResponse) {
  const marks = Number(question.marks || 1);
  const qtype = (question.type || "MCQ").toUpperCase();
  const key = String(question.answer || "").trim();

  if (isMtaAnswer(key)) {
    return { status: "correct", score: marks, mta: true };
  }

  const resp = userResponse == null ? "" : String(userResponse).trim();
  if (!resp) {
    return { status: "unattempted", score: 0, mta: false };
  }

  if (qtype === "MCQ") {
    const accepted = key
      .toUpperCase()
      .split(/\s*(?:OR|;|,|\/)\s*/)
      .filter(Boolean);
    if (accepted.includes(resp.toUpperCase())) {
      return { status: "correct", score: marks, mta: false };
    }
    return { status: "wrong", score: -(marks / 3), mta: false };
  }

  if (qtype === "MSQ") {
    const expected = key.toUpperCase().split(/[;,\s]+/).filter(Boolean).sort().join(",");
    const actual = resp.toUpperCase().split(/[;,\s]+/).filter(Boolean).sort().join(",");
    return expected === actual
      ? { status: "correct", score: marks, mta: false }
      : { status: "wrong", score: 0, mta: false };
  }

  if (qtype === "NAT") {
    const val = Number(resp);
    if (Number.isNaN(val)) {
      return { status: "wrong", score: 0, mta: false };
    }
    const rangeMatch = key.match(/^(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)$/i);
    if (rangeMatch) {
      const lo = Number(rangeMatch[1]);
      const hi = Number(rangeMatch[2]);
      const ok = val >= lo - 1e-6 && val <= hi + 1e-6;
      return { status: ok ? "correct" : "wrong", score: ok ? marks : 0, mta: false };
    }
    const target = Number(key);
    const ok = !Number.isNaN(target) && Math.abs(val - target) <= 1e-4;
    return { status: ok ? "correct" : "wrong", score: ok ? marks : 0, mta: false };
  }

  return { status: "unattempted", score: 0, mta: false };
}

export function scorePaper(paper, responses) {
  let totalScore = 0;
  let maxMarks = 0;
  let correct = 0;
  let wrong = 0;
  let unattempted = 0;

  const details = (paper.questions || []).map((q) => {
    const marks = Number(q.marks || 1);
    maxMarks += marks;
    const res = gradeQuestion(q, responses[q.qno]);
    totalScore += res.score;
    if (res.status === "correct") correct += 1;
    else if (res.status === "wrong") wrong += 1;
    else unattempted += 1;
    return { qno: q.qno, ...res };
  });

  return {
    totalScore: Math.round(totalScore * 100) / 100,
    maxMarks,
    correct,
    wrong,
    unattempted,
    details,
  };
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}
