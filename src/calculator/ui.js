/**
 * Authentic GATE Virtual Scientific Calculator UI (floating, draggable, keyboard-friendly).
 * Supports both Standard (natural infix) and GATE (TCS iON postfix) input modes.
 */

import { formatCalcNumber, GateCalculatorEngine } from "./engine.js";
import { attachSheetDrag } from "../ui/sheet-drag.js";

const CALC_MODE_KEY = "gate_ga_calc_mode_v1";

function loadCalcMode() {
  try {
    const saved = localStorage.getItem(CALC_MODE_KEY);
    if (saved === "GATE" || saved === "STANDARD") return saved;
  } catch {
    // ignore
  }
  return "STANDARD";
}

export function initCalculator() {
  const modal = document.getElementById("calc-modal");
  const header = document.getElementById("calc-header");
  const closeBtn = document.getElementById("calc-close");
  const body = document.getElementById("calc-body");

  attachSheetDrag({
    sheetEl: modal,
    handleSelector: ".calc-sheet-grabber, .calc-header",
    maxWidth: 620,
    threshold: 68,
    onDismiss: () => modal.classList.add("hidden"),
  });

  const engine = new GateCalculatorEngine();
  engine.setInputMode(loadCalcMode());
  let showHelp = false;

  body.innerHTML = `
    <div class="calc-lcd">
      <div class="calc-lcd-top">
        <span id="calc-status-meta" class="calc-status-meta">STANDARD · DEG</span>
        <span id="calc-mem-badge" class="calc-mem-badge hidden">M</span>
        <div id="calc-tape" class="calc-tape" title="Expression"></div>
      </div>
      <div class="calc-lcd-main-row">
        <input id="calc-disp" class="calc-display" type="text" value="0" readonly aria-label="Calculator display" />
        <button id="calc-nat" class="calc-nat-btn hidden" type="button" title="Insert result into Numerical Answer box">→ NAT</button>
        <button id="calc-copy" class="calc-copy-btn" type="button" title="Copy value">Copy</button>
      </div>
      <div id="calc-hint" class="calc-hint hidden"></div>
    </div>

    <div class="calc-controls-bar">
      <div class="calc-controls-left">
        <div class="calc-angle-group" role="radiogroup" aria-label="Angle unit">
          <label class="calc-radio active"><input type="radio" name="calc-angle" value="DEG" checked /> Deg</label>
          <label class="calc-radio"><input type="radio" name="calc-angle" value="RAD" /> Rad</label>
        </div>
        <div class="calc-mode-toggle" role="group" aria-label="Calculator input mode">
          <button type="button" class="calc-mode-btn" data-mode="STANDARD" title="Natural infix entry: sin(30), √(16), 2(3+4)">Standard</button>
          <button type="button" class="calc-mode-btn" data-mode="GATE" title="TCS iON GATE postfix entry: 30 → sin, 16 → √x">GATE</button>
        </div>
      </div>
      <div class="calc-bar-right">
        <span id="calc-mem-val" class="calc-mem-val"></span>
        <button id="calc-help-btn" class="calc-help-btn" type="button" title="Calculator Usage">? Guide</button>
      </div>
    </div>

    <div id="calc-help-wrap" class="calc-help-wrap" aria-hidden="true">
      <div id="calc-help-tip" class="calc-help-tip">
        <div><strong>Standard mode (Infix):</strong> Type expressions naturally — e.g. <code>sin(30)</code>, <code>√(16)</code>, <code>2(3+4)</code>.</div>
        <div style="margin-top:0.25rem;"><strong>GATE mode (TCS iON Postfix):</strong> Enter a number <em>first</em>, then press a unary key — e.g. <code>30 → sin</code> = <code>0.5</code>, <code>2 + 30 sin =</code> → <code>2.5</code>.</div>
        <div style="margin-top:0.25rem;"><strong>Binary keys:</strong> <code>x logᵧx y</code> = log<sub>y</sub>(x), <code>x ʸ√x y</code> = x<sup>1/y</sup>, <code>Exp</code> = ×10<sup>n</sup>, <code>mod</code> = remainder. Keyboard input works when open.</div>
      </div>
    </div>

    <div class="calc-pad">
      <!-- Left: Scientific Panel (6 rows x 5 cols) -->
      <div class="calc-sci-grid">
        <button type="button" class="ckey sci" data-act="unary" data-val="sinh" title="Hyperbolic sine">sinh</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cosh" title="Hyperbolic cosine">cosh</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="tanh" title="Hyperbolic tangent">tanh</button>
        <button type="button" class="ckey sci" data-act="op" data-val="mod" title="Remainder (a mod b)">mod</button>
        <button type="button" class="ckey sci" data-act="exp" title="Scientific notation (×10^n)">Exp</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="asinh" title="Inverse hyperbolic sine">sinh⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="acosh" title="Inverse hyperbolic cosine">cosh⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="atanh" title="Inverse hyperbolic tangent">tanh⁻¹</button>
        <button type="button" class="ckey sci" data-act="op" data-val="logy" title="Log base y of x: enter x, logᵧx, then base y">log<sub>y</sub>x</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="log2" title="Log base 2">log₂</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="sin">sin</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cos">cos</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="tan">tan</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="ln" title="Natural logarithm (base e)">ln</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="log" title="Common logarithm (base 10)">log</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="asin">sin⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="acos">cos⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="atan">tan⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="exp">eˣ</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="pow10">10ˣ</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="sq">x²</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cube">x³</button>
        <button type="button" class="ckey sci" data-act="op" data-val="^" title="Power (x^y)">xʸ</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="pow2">2ˣ</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="fact" title="Factorial (n!)">n!</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="sqrt">√x</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cbrt">³√x</button>
        <button type="button" class="ckey sci" data-act="op" data-val="yroot" title="y-th root of x: enter x, ʸ√x, then y">ʸ√x</button>
        <button type="button" class="ckey const" data-act="const" data-val="pi">π</button>
        <button type="button" class="ckey const" data-act="const" data-val="e">e</button>
      </div>

      <!-- Right: Memory + Standard Keypad (6 rows x 5 cols) -->
      <div class="calc-std-grid">
        <button type="button" class="ckey mem" data-act="mem" data-val="MC" title="Memory Clear">MC</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="MR" title="Memory Recall">MR</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="MS" title="Memory Store">MS</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="M+" title="Add to Memory">M+</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="M-" title="Subtract from Memory">M−</button>

        <button type="button" class="ckey paren" data-act="lparen">(</button>
        <button type="button" class="ckey paren" data-act="rparen">)</button>
        <button type="button" class="ckey clr" data-act="bs" title="Backspace">⌫</button>
        <button type="button" class="ckey clr" data-act="ce" title="Clear Entry">CE</button>
        <button type="button" class="ckey clr" data-act="c" title="Clear All (Delete)">C</button>

        <button type="button" class="ckey num" data-act="digit" data-val="7">7</button>
        <button type="button" class="ckey num" data-act="digit" data-val="8">8</button>
        <button type="button" class="ckey num" data-act="digit" data-val="9">9</button>
        <button type="button" class="ckey op" data-act="op" data-val="/">÷</button>
        <button type="button" class="ckey sci" data-act="sign" title="Negate (±)">±</button>

        <button type="button" class="ckey num" data-act="digit" data-val="4">4</button>
        <button type="button" class="ckey num" data-act="digit" data-val="5">5</button>
        <button type="button" class="ckey num" data-act="digit" data-val="6">6</button>
        <button type="button" class="ckey op" data-act="op" data-val="*">×</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="pct" title="Percent (÷100)">%</button>

        <button type="button" class="ckey num" data-act="digit" data-val="1">1</button>
        <button type="button" class="ckey num" data-act="digit" data-val="2">2</button>
        <button type="button" class="ckey num" data-act="digit" data-val="3">3</button>
        <button type="button" class="ckey op" data-act="op" data-val="-">−</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="inv" title="Reciprocal (1/x)">1/x</button>

        <button type="button" class="ckey num" data-act="digit" data-val="0">0</button>
        <button type="button" class="ckey num" data-act="digit" data-val=".">.</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="abs" title="Absolute value">|x|</button>
        <button type="button" class="ckey op" data-act="op" data-val="+">+</button>
        <button type="button" class="ckey eq" data-act="eq">=</button>
      </div>
    </div>
  `;

  const tapeEl = body.querySelector("#calc-tape");
  const statusMetaEl = body.querySelector("#calc-status-meta");
  const dispEl = body.querySelector("#calc-disp");
  const hintEl = body.querySelector("#calc-hint");
  const memBadge = body.querySelector("#calc-mem-badge");
  const memVal = body.querySelector("#calc-mem-val");
  const copyBtn = body.querySelector("#calc-copy");
  const natBtn = body.querySelector("#calc-nat");
  const helpBtn = body.querySelector("#calc-help-btn");
  const helpWrap = body.querySelector("#calc-help-wrap");
  const modeBtns = body.querySelectorAll(".calc-mode-btn");

  function getActiveNatInput() {
    const inp = document.getElementById("nat-input");
    if (!inp || inp.readOnly) return null;
    return inp;
  }

  function syncUi() {
    const st = engine.getState();
    if (statusMetaEl) {
      statusMetaEl.textContent = `${st.inputMode} · ${st.angleMode}`;
    }
    tapeEl.textContent = st.tape;
    dispEl.value = st.display;
    dispEl.classList.toggle("error", st.hasError);
    memBadge.classList.toggle("hidden", !st.hasMemory);
    memVal.textContent = st.hasMemory ? `M = ${formatCalcNumber(st.memory)}` : "";
    if (st.hint) {
      hintEl.textContent = st.hint;
      hintEl.classList.remove("hidden");
    } else {
      hintEl.textContent = "";
      hintEl.classList.add("hidden");
    }
    modeBtns.forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === st.inputMode);
    });
    body.querySelectorAll(".calc-radio").forEach((lbl) => {
      const inp = lbl.querySelector("input");
      lbl.classList.toggle("active", Boolean(inp?.checked));
    });
    const canExport = !st.hasError && st.numericValue !== null;
    copyBtn.disabled = !canExport;
    const natInp = getActiveNatInput();
    natBtn.classList.toggle("hidden", !natInp);
    natBtn.disabled = !canExport;
  }

  body.querySelectorAll('input[name="calc-angle"]').forEach((rad) => {
    rad.addEventListener("change", () => {
      if (rad.checked) {
        engine.setAngleMode(rad.value);
        syncUi();
      }
    });
  });

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      engine.setInputMode(mode);
      try {
        localStorage.setItem(CALC_MODE_KEY, mode);
      } catch {
        // ignore
      }
      btn.blur();
      syncUi();
    });
  });

  helpBtn.addEventListener("click", () => {
    showHelp = !showHelp;
    helpWrap?.classList.toggle("open", showHelp);
    helpWrap?.setAttribute("aria-hidden", String(!showHelp));
    helpBtn.classList.toggle("active", showHelp);
    helpBtn.blur();
  });

  copyBtn.addEventListener("click", async () => {
    const st = engine.getState();
    if (st.hasError || st.numericValue === null) return;
    try {
      await navigator.clipboard.writeText(st.numericValue);
      copyBtn.textContent = "Copied!";
      setTimeout(() => {
        copyBtn.textContent = "Copy";
      }, 1100);
    } catch {
      dispEl.select();
    }
    copyBtn.blur();
  });

  natBtn.addEventListener("click", () => {
    const st = engine.getState();
    const natInp = getActiveNatInput();
    if (!natInp || st.hasError || st.numericValue === null) return;
    natInp.value = st.numericValue;
    natInp.dispatchEvent(new Event("input", { bubbles: true }));
    natBtn.textContent = "Sent ✓";
    setTimeout(() => {
      natBtn.textContent = "→ NAT";
    }, 900);
    natBtn.blur();
  });

  body.querySelector(".calc-pad").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const val = btn.dataset.val;
    if (act === "digit") engine.inputDigit(val);
    else if (act === "op") engine.inputOperator(val);
    else if (act === "unary") engine.applyUnary(val);
    else if (act === "const") engine.inputConstant(val);
    else if (act === "mem") engine.memoryOp(val);
    else if (act === "lparen") engine.inputOpenParen();
    else if (act === "rparen") engine.inputCloseParen();
    else if (act === "exp") engine.inputExp();
    else if (act === "bs") engine.backspace();
    else if (act === "ce") engine.clearEntry();
    else if (act === "c") engine.clearAll();
    else if (act === "sign") engine.toggleSign();
    else if (act === "eq") engine.evaluate();
    btn.blur();
    syncUi();
  });

  // Keyboard support when calculator is open (and user is not typing into NAT input)
  window.addEventListener("keydown", (e) => {
    if (modal.classList.contains("hidden")) return;
    const active = document.activeElement;
    if (active && active.id === "nat-input") return;
    if (
      active &&
      (active.tagName === "INPUT" || active.tagName === "SELECT" || active.tagName === "TEXTAREA") &&
      !modal.contains(active)
    ) {
      return;
    }

    if (/^[0-9.]$/.test(e.key)) {
      e.preventDefault();
      engine.inputDigit(e.key);
      syncUi();
    } else if (["+", "-", "*", "/"].includes(e.key)) {
      e.preventDefault();
      engine.inputOperator(e.key);
      syncUi();
    } else if (e.key === "^") {
      e.preventDefault();
      engine.inputOperator("^");
      syncUi();
    } else if (e.key === "%") {
      e.preventDefault();
      engine.applyUnary("pct");
      syncUi();
    } else if (e.key === "!") {
      e.preventDefault();
      engine.applyUnary("fact");
      syncUi();
    } else if (e.key === "(") {
      e.preventDefault();
      engine.inputOpenParen();
      syncUi();
    } else if (e.key === ")") {
      e.preventDefault();
      engine.inputCloseParen();
      syncUi();
    } else if (e.key === "Enter" || e.key === "=") {
      e.preventDefault();
      engine.evaluate();
      syncUi();
    } else if (e.key === "Backspace") {
      e.preventDefault();
      engine.backspace();
      syncUi();
    } else if (e.key === "Delete") {
      e.preventDefault();
      engine.clearAll();
      syncUi();
    } else if (e.key === "Escape") {
      e.preventDefault();
      modal.classList.add("hidden");
    }
  });

  // Smooth pointer-based dragging with viewport clamping (mouse + touch)
  let dragging = false;
  let offX = 0;
  let offY = 0;
  header.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    dragging = true;
    const rect = modal.getBoundingClientRect();
    offX = e.clientX - rect.left;
    offY = e.clientY - rect.top;
    modal.style.right = "auto";
    modal.style.left = `${rect.left}px`;
    modal.style.top = `${rect.top}px`;
    header.setPointerCapture?.(e.pointerId);
  });
  window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const maxX = Math.max(0, window.innerWidth - modal.offsetWidth);
    const maxY = Math.max(0, window.innerHeight - 48);
    const nx = Math.min(maxX, Math.max(0, e.clientX - offX));
    const ny = Math.min(maxY, Math.max(0, e.clientY - offY));
    modal.style.left = `${nx}px`;
    modal.style.top = `${ny}px`;
  });
  window.addEventListener("pointerup", () => {
    dragging = false;
  });

  closeBtn.addEventListener("click", () => modal.classList.add("hidden"));
  syncUi();

  return {
    toggle: () => {
      modal.classList.toggle("hidden");
      syncUi();
    },
    hide: () => modal.classList.add("hidden"),
    isOpen: () => !modal.classList.contains("hidden"),
    sync: syncUi,
  };
}
