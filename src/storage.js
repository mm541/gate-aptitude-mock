/**
 * LocalStorage persistence, theme helpers, streak calculation, and JSON backup helpers.
 */

const STORAGE_KEY = "gate_ga_non_cse_v1";
const THEME_KEY = "gate_ga_theme_v1";
const DARK_PAPER_KEY = "gate_ga_dark_paper_v1";

export function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computeStreak(dates, todayStr = todayIso()) {
  const uniq = [...new Set(dates)].sort().reverse();
  if (!uniq.length) return 0;
  const todayMs = new Date(todayStr + "T00:00:00Z").getTime();
  const yestStr = new Date(todayMs - 86400000).toISOString().slice(0, 10);
  if (uniq[0] !== todayStr && uniq[0] !== yestStr) return 0;
  let streak = 1;
  for (let i = 1; i < uniq.length; i++) {
    const prev = new Date(uniq[i - 1] + "T00:00:00Z").getTime();
    const cur = new Date(uniq[i] + "T00:00:00Z").getTime();
    if (Math.round((prev - cur) / 86400000) === 1) streak += 1;
    else break;
  }
  return streak;
}

export function normalizeBranchGroup(branch) {
  return String(branch || "").replace(/[- ]?\d+$/, "");
}

const BRANCH_FULL_NAMES = {
  AE: "Aerospace Engineering",
  CE: "Civil Engineering",
  CH: "Chemical Engineering",
  CS: "Computer Science & IT",
  DA: "Data Science & AI",
  EC: "Electronics & Communication",
  EE: "Electrical Engineering",
  IN: "Instrumentation Engineering",
  ME: "Mechanical Engineering",
  PE: "Petroleum Engineering",
  PH: "Physics",
  PI: "Production & Industrial",
  XE: "Engineering Sciences",
};

export function formatBranchName(branch, branchName = "") {
  const raw = String(branchName || "").trim();
  const group = normalizeBranchGroup(branch);
  if (raw && raw.toUpperCase() !== String(branch || "").toUpperCase() && raw.toUpperCase() !== group.toUpperCase()) {
    return raw;
  }
  return BRANCH_FULL_NAMES[group] || raw || group || "Mixed";
}

/**
 * Collect unique drill question references ({ paperId, qno }) from saved progress
 * without modifying any stored attempt records.
 */
export function collectDrillRefs(
  progress,
  { wrong = true, unattempted = true, bookmarked = true } = {}
) {
  const refs = new Map();
  const attempts = progress?.attempts || {};
  const bookmarks = progress?.bookmarks || {};

  if (bookmarked) {
    for (const key of Object.keys(bookmarks)) {
      if (!bookmarks[key]) continue;
      const [paperId, qnoStr] = key.split(":");
      if (paperId && Number.isFinite(Number(qnoStr))) {
        refs.set(key, { paperId, qno: Number(qnoStr) });
      }
    }
  }

  if (wrong || unattempted) {
    for (const [paperId, att] of Object.entries(attempts)) {
      for (const d of att?.details || []) {
        const matchWrong = wrong && d.status === "wrong";
        const matchSkip = unattempted && d.status === "unattempted";
        if (matchWrong || matchSkip) {
          const key = `${paperId}:${d.qno}`;
          if (!refs.has(key)) refs.set(key, { paperId, qno: Number(d.qno) });
        }
      }
    }
  }

  return [...refs.values()];
}

export function getDrillCounts(progress) {
  const wrong = collectDrillRefs(progress, { wrong: true, unattempted: false, bookmarked: false }).length;
  const unattempted = collectDrillRefs(progress, { wrong: false, unattempted: true, bookmarked: false }).length;
  const bookmarked = collectDrillRefs(progress, { wrong: false, unattempted: false, bookmarked: true }).length;
  const total = collectDrillRefs(progress, { wrong: true, unattempted: true, bookmarked: true }).length;
  return { wrong, unattempted, bookmarked, total };
}

export function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore
  }
  return "dark";
}

export function saveTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadDarkPaper() {
  try {
    const saved = localStorage.getItem(DARK_PAPER_KEY);
    if (saved === "false") return false;
  } catch {
    // ignore
  }
  return true;
}

export function saveDarkPaper(enabled) {
  try {
    localStorage.setItem(DARK_PAPER_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

export function loadProgress() {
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

export function saveProgress(progress) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}

export function exportProgressFile(progress) {
  const blob = new Blob([JSON.stringify(progress, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gate-aptitude-progress-${todayIso()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function readProgressFile(file, onSuccess, onError) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (data && typeof data === "object" && data.attempts) {
        onSuccess({
          attempts: data.attempts || {},
          bookmarks: data.bookmarks || {},
          solvedDates: data.solvedDates || [],
        });
      } else {
        onError();
      }
    } catch {
      onError();
    }
  };
  reader.readAsText(file);
}
