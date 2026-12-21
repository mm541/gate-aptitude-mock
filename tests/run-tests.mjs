import assert from "node:assert/strict";
import { GateCalculatorEngine, formatCalcNumber } from "../src/calculator/engine.js";
import { gradeQuestion, scorePaper, formatTime, renderRichText } from "../src/grader.js";
import { collectDrillRefs, computeStreak, getDrillCounts, normalizeBranchGroup } from "../src/storage.js";

// === 1. Standard Mode (Infix) Tests ===
const s = new GateCalculatorEngine();
assert.equal(s.getState().inputMode, "STANDARD");

function stdEval(fn) {
  s.clearAll();
  fn(s);
  return s.getState();
}

assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("3");
    c.inputOperator("*");
    c.inputDigit("4");
    c.evaluate();
  }).display,
  "14"
);

assert.equal(
  stdEval((c) => {
    c.inputOpenParen();
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("3");
    c.inputCloseParen();
    c.inputOperator("*");
    c.inputDigit("4");
    c.evaluate();
  }).display,
  "20"
);

// Implicit multiplication
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputOpenParen();
    c.inputDigit("3");
    c.inputOperator("+");
    c.inputDigit("4");
    c.inputCloseParen();
    c.evaluate();
  }).display,
  "14"
);
assert.equal(
  stdEval((c) => {
    c.inputOpenParen();
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("3");
    c.inputCloseParen();
    c.inputDigit("4");
    c.evaluate();
  }).display,
  "20"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputOpenParen();
    c.inputDigit("3");
    c.inputCloseParen();
    c.inputOpenParen();
    c.inputDigit("4");
    c.inputCloseParen();
    c.evaluate();
  }).display,
  "24"
);

// Prefix trig / roots / logs
assert.equal(
  stdEval((c) => {
    c.applyUnary("sin");
    c.inputDigit("3");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "0.5"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputOperator("+");
    c.applyUnary("sin");
    c.inputDigit("3");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "2.5"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.applyUnary("sin");
    c.inputDigit("3");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "1"
);
assert.equal(
  stdEval((c) => {
    c.applyUnary("sqrt");
    c.inputDigit("1");
    c.inputDigit("6");
    c.evaluate();
  }).display,
  "4"
);
assert.equal(
  stdEval((c) => {
    c.applyUnary("log");
    c.inputDigit("1");
    c.inputDigit("0");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "2"
);
assert.equal(
  stdEval((c) => {
    c.applyUnary("ln");
    c.inputConstant("e");
    c.evaluate();
  }).display,
  "1"
);

// Small numbers, negatives, power associativity
assert.equal(
  stdEval((c) => {
    c.inputDigit("1");
    c.inputDigit("0");
    c.inputOperator("^");
    c.toggleSign();
    c.inputDigit("1");
    c.inputDigit("5");
    c.evaluate();
  }).display,
  "1e-15"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("5");
    c.inputOperator("*");
    c.toggleSign();
    c.inputDigit("3");
    c.evaluate();
  }).display,
  "-15"
);
assert.equal(
  stdEval((c) => {
    c.toggleSign();
    c.inputDigit("5");
    c.inputOperator("+");
    c.inputDigit("2");
    c.evaluate();
  }).display,
  "-3"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputOperator("^");
    c.inputDigit("3");
    c.inputOperator("^");
    c.inputDigit("2");
    c.evaluate();
  }).display,
  "512"
);

// yroot, logy, factorial, percent, Exp
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputDigit("7");
    c.inputOperator("yroot");
    c.inputDigit("3");
    c.evaluate();
  }).display,
  "3"
);
assert.equal(
  stdEval((c) => {
    c.toggleSign();
    c.inputDigit("2");
    c.inputDigit("7");
    c.inputOperator("yroot");
    c.inputDigit("3");
    c.evaluate();
  }).display,
  "-3"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("8");
    c.inputOperator("logy");
    c.inputDigit("2");
    c.evaluate();
  }).display,
  "3"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("5");
    c.applyUnary("fact");
    c.evaluate();
  }).display,
  "120"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("2");
    c.inputDigit("0");
    c.inputDigit("0");
    c.inputOperator("*");
    c.inputDigit("1");
    c.inputDigit("0");
    c.applyUnary("pct");
    c.evaluate();
  }).display,
  "20"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("1");
    c.inputExp();
    c.evaluate();
  }).display,
  "1"
);
assert.equal(
  stdEval((c) => {
    c.inputDigit("1");
    c.inputDigit(".");
    c.inputDigit("5");
    c.inputExp();
    c.toggleSign();
    c.inputDigit("2");
    c.evaluate();
  }).display,
  "0.015"
);

// Exact trig & RAD mode
assert.equal(
  stdEval((c) => {
    c.applyUnary("sin");
    c.inputDigit("1");
    c.inputDigit("8");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "0"
);
assert.equal(
  stdEval((c) => {
    c.applyUnary("cos");
    c.inputDigit("9");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "0"
);
assert.equal(
  stdEval((c) => {
    c.applyUnary("tan");
    c.inputDigit("9");
    c.inputDigit("0");
    c.evaluate();
  }).display,
  "Undefined"
);
s.setAngleMode("RAD");
assert.equal(
  stdEval((c) => {
    c.applyUnary("sin");
    c.inputConstant("pi");
    c.evaluate();
  }).display,
  "0"
);
assert.equal(formatCalcNumber(1e-16), "1e-16");
s.setAngleMode("DEG");

// Memory & error recovery
s.clearAll();
s.inputDigit("1");
s.inputDigit("0");
s.memoryOp("MS");
s.clearAll();
s.inputDigit("5");
s.memoryOp("M+");
s.clearAll();
s.inputDigit("3");
s.memoryOp("M-");
s.clearAll();
s.inputDigit("5");
s.inputOperator("+");
s.memoryOp("MR");
s.inputOperator("*");
s.inputDigit("2");
s.evaluate();
assert.equal(s.getState().display, "29");
s.memoryOp("MC");
assert.equal(s.getState().hasMemory, false);

s.clearAll();
s.inputDigit("5");
s.inputOperator("/");
s.inputDigit("0");
s.evaluate();
assert.equal(s.getState().hasError, true);
s.inputDigit("7");
assert.equal(s.getState().hasError, false);
assert.equal(s.getState().display, "7");

// === 2. GATE Mode (TCS iON Postfix) Tests ===
const g = new GateCalculatorEngine();
g.setInputMode("GATE");
assert.equal(g.getState().inputMode, "GATE");

function gateRun(fn) {
  g.clearAll();
  fn(g);
  return g.getState();
}

assert.equal(
  gateRun((c) => {
    c.inputDigit("2");
    c.inputOpenParen();
    c.inputDigit("3");
    c.inputOperator("+");
    c.inputDigit("4");
    c.inputCloseParen();
    c.evaluate();
  }).display,
  "14"
);
assert.equal(
  gateRun((c) => {
    c.inputOpenParen();
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("3");
    c.inputCloseParen();
    c.inputDigit("4");
    c.evaluate();
  }).display,
  "20"
);

g.clearAll();
g.inputDigit("1");
g.inputDigit("0");
g.memoryOp("MS");
g.clearAll();
g.inputDigit("5");
g.inputOperator("+");
g.memoryOp("MR");
g.inputOperator("*");
g.inputDigit("2");
g.evaluate();
assert.equal(g.getState().display, "25");
g.memoryOp("MC");

assert.equal(
  gateRun((c) => {
    c.toggleSign();
    c.inputDigit("5");
    c.evaluate();
  }).display,
  "-5"
);
assert.equal(
  gateRun((c) => {
    c.inputDigit("5");
    c.inputOperator("*");
    c.toggleSign();
    c.inputDigit("3");
    c.evaluate();
  }).display,
  "-15"
);
assert.equal(
  gateRun((c) => {
    c.inputOpenParen();
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("3");
    c.inputCloseParen();
    c.toggleSign();
    c.inputOperator("+");
    c.inputDigit("1");
    c.evaluate();
  }).display,
  "-4"
);
assert.equal(
  gateRun((c) => {
    c.inputDigit("1");
    c.inputDigit("0");
    c.inputOperator("^");
    c.inputDigit("1");
    c.inputDigit("5");
    c.toggleSign();
    c.evaluate();
  }).display,
  "1e-15"
);
assert.equal(
  gateRun((c) => {
    c.inputDigit("1");
    c.inputExp();
    c.evaluate();
  }).display,
  "1"
);
assert.equal(
  gateRun((c) => {
    c.inputDigit("1");
    c.inputDigit(".");
    c.inputDigit("5");
    c.inputExp();
    c.toggleSign();
    c.inputDigit("2");
    c.evaluate();
  }).display,
  "0.015"
);
assert.equal(
  gateRun((c) => {
    c.inputDigit("1");
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("8");
    c.inputOperator("+");
  }).display,
  "20"
);

const rep = gateRun((c) => {
  c.inputDigit("5");
  c.inputOperator("+");
  c.inputDigit("3");
  c.evaluate();
  c.evaluate();
});
assert.equal(rep.display, "11");
assert.equal(rep.tape, "8 + 3 =");

const ce = gateRun((c) => {
  c.inputDigit("5");
  c.inputOperator("+");
  c.inputDigit("3");
  c.evaluate();
  c.clearEntry();
});
assert.equal(ce.display, "0");
assert.equal(ce.tape, "");

const unclosed = gateRun((c) => {
  c.inputDigit("2");
  c.inputOperator("+");
  c.inputOpenParen();
  c.inputDigit("3");
  c.inputOperator("+");
  c.inputDigit("4");
  c.evaluate();
});
assert.equal(unclosed.display, "9");
assert.equal(unclosed.tape, "2 + (3 + 4) =");

const dangling = gateRun((c) => {
  c.inputOpenParen();
  c.inputDigit("5");
  c.inputOperator("+");
  c.inputCloseParen();
});
assert.equal(dangling.display, "5");

assert.equal(
  gateRun((c) => {
    c.inputDigit("2");
    c.inputOperator("+");
    c.inputDigit("3");
    c.inputDigit("0");
    c.applyUnary("sin");
    c.evaluate();
  }).display,
  "2.5"
);

const log0 = gateRun((c) => {
  c.applyUnary("log");
});
assert.equal(log0.display, "Domain Error");
assert.ok(log0.hint.includes("GATE mode is postfix"));

// === 3. Grader & Storage Tests ===
assert.deepEqual(gradeQuestion({ marks: 1, type: "MCQ", answer: "A" }, "A"), {
  status: "correct",
  score: 1,
  mta: false,
});
assert.equal(gradeQuestion({ marks: 2, type: "MCQ", answer: "B" }, "C").score, -2 / 3);
assert.equal(gradeQuestion({ marks: 2, type: "MCQ", answer: "B OR C" }, "B").score, 2);
assert.equal(gradeQuestion({ marks: 1, type: "MCQ", answer: "MTA*" }, "").score, 1);
assert.deepEqual(gradeQuestion({ marks: 2, type: "NAT", answer: "0.48 to 0.49" }, "0.485"), {
  status: "correct",
  score: 2,
  mta: false,
});
assert.equal(formatTime(65), "01:05");
assert.ok(renderRichText("Solve [latex]x^2[/latex]").includes("<code>x^2</code>"));

const res = scorePaper(
  {
    questions: [
      { qno: 1, marks: 1, type: "MCQ", answer: "A" },
      { qno: 2, marks: 2, type: "MCQ", answer: "B" },
      { qno: 3, marks: 2, type: "NAT", answer: "10" },
    ],
  },
  { 1: "A", 2: "C", 3: "10" }
);
assert.equal(res.totalScore, 2.33);

assert.equal(computeStreak(["2026-12-15", "2026-12-16", "2026-12-17"], "2026-12-17"), 3);
assert.equal(computeStreak(["2026-12-15", "2026-12-16"], "2026-12-17"), 2);
assert.equal(computeStreak(["2026-12-14"], "2026-12-17"), 0);
assert.equal(normalizeBranchGroup("CE-1"), "CE");
assert.equal(normalizeBranchGroup("CE2"), "CE");

// === 4. Drill Picker Collection & Deduplication Tests ===
const sampleProgress = {
  attempts: {
    "2025-ME1": {
      details: [
        { qno: 1, status: "correct" },
        { qno: 2, status: "wrong" },
        { qno: 3, status: "unattempted" },
        { qno: 4, status: "unattempted" },
      ],
    },
  },
  bookmarks: {
    "2025-ME1:2": true, // overlaps with wrong Q2
    "2025-CE1:5": true,
    "2025-CE1:6": false, // removed bookmark should be ignored
  },
};
assert.deepEqual(getDrillCounts(sampleProgress), {
  wrong: 1,
  unattempted: 2,
  bookmarked: 2,
  total: 4,
});
assert.equal(
  collectDrillRefs(sampleProgress, { wrong: false, unattempted: true, bookmarked: false }).length,
  2
);
assert.equal(
  collectDrillRefs(sampleProgress, { wrong: true, unattempted: false, bookmarked: true }).length,
  2
);
assert.equal(
  collectDrillRefs(sampleProgress, { wrong: false, unattempted: false, bookmarked: false }).length,
  0
);

console.log("ALL MODULAR CALCULATOR, GRADER & STORAGE TESTS PASSED");
