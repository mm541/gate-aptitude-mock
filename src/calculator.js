/**
 * Authentic GATE TCS iON–style Scientific Calculator UI (floating, draggable, keyboard-friendly).
 */

import { GateCalculatorEngine } from "./calc-engine.js";

export function initCalculator() {
  const modal = document.getElementById("calc-modal");
  const header = document.getElementById("calc-header");
  const closeBtn = document.getElementById("calc-close");
  const body = document.getElementById("calc-body");

  const engine = new GateCalculatorEngine();
  let showHelp = false;

  body.innerHTML = `
    <div class="calc-lcd">
      <div class="calc-lcd-top">
        <span id="calc-mem-badge" class="calc-mem-badge hidden">M</span>
        <div id="calc-tape" class="calc-tape" title="Expression"></div>
      </div>
      <div class="calc-lcd-main-row">
        <input id="calc-disp" class="calc-display" type="text" value="0" readonly aria-label="Calculator display" />
        <button id="calc-copy" class="calc-copy-btn" type="button" title="Copy value">Copy</button>
      </div>
    </div>

    <div class="calc-controls-bar">
      <div class="calc-angle-group" role="radiogroup" aria-label="Angle unit">
        <label class="calc-radio"><input type="radio" name="calc-angle" value="DEG" checked /> Deg</label>
        <label class="calc-radio"><input type="radio" name="calc-angle" value="RAD" /> Rad</label>
      </div>
      <div class="calc-bar-right">
        <span id="calc-mem-val" class="calc-mem-val"></span>
        <button id="calc-help-btn" class="calc-help-btn" type="button" title="GATE Calculator Usage">? Guide</button>
      </div>
    </div>

    <div id="calc-help-tip" class="calc-help-tip hidden">
      Matches the official GATE TCS iON calculator: enter a number <strong>first</strong>, then press a unary key
      (e.g., <code>30</code> → <code>sin</code> = <code>0.5</code>, or <code>2 + 30 sin =</code> → <code>2.5</code>).
      Keyboard input works when open.
    </div>

    <div class="calc-pad">
      <!-- Left: Scientific Panel -->
      <div class="calc-sci-grid">
        <button type="button" class="ckey sci" data-act="unary" data-val="sinh">sinh</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cosh">cosh</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="tanh">tanh</button>
        <button type="button" class="ckey sci" data-act="op" data-val="mod">mod</button>
        <button type="button" class="ckey sci" data-act="exp">Exp</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="asinh">sinh⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="acosh">cosh⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="atanh">tanh⁻¹</button>
        <button type="button" class="ckey sci" data-act="op" data-val="logy">log<sub>y</sub>x</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="log2">log₂</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="sin">sin</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cos">cos</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="tan">tan</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="ln">ln</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="log">log</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="asin">sin⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="acos">cos⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="atan">tan⁻¹</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="exp">eˣ</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="pow10">10ˣ</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="sq">x²</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cube">x³</button>
        <button type="button" class="ckey sci" data-act="op" data-val="^">xʸ</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="pow2">2ˣ</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="fact">n!</button>

        <button type="button" class="ckey sci" data-act="unary" data-val="sqrt">√x</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="cbrt">³√x</button>
        <button type="button" class="ckey sci" data-act="op" data-val="yroot">ʸ√x</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="inv">1/x</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="abs">|x|</button>

        <button type="button" class="ckey const" data-act="const" data-val="pi">π</button>
        <button type="button" class="ckey const" data-act="const" data-val="e">e</button>
        <button type="button" class="ckey paren" data-act="lparen">(</button>
        <button type="button" class="ckey paren" data-act="rparen">)</button>
        <button type="button" class="ckey sci" data-act="unary" data-val="pct">%</button>
      </div>

      <!-- Right: Memory + Standard Keypad -->
      <div class="calc-std-grid">
        <button type="button" class="ckey mem" data-act="mem" data-val="MC">MC</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="MR">MR</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="MS">MS</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="M+">M+</button>
        <button type="button" class="ckey mem" data-act="mem" data-val="M-">M−</button>

        <button type="button" class="ckey clr span2" data-act="bs">⌫</button>
        <button type="button" class="ckey clr" data-act="ce">CE</button>
        <button type="button" class="ckey clr" data-act="c">C</button>
        <button type="button" class="ckey op" data-act="sign">±</button>

        <button type="button" class="ckey num" data-act="digit" data-val="7">7</button>
        <button type="button" class="ckey num" data-act="digit" data-val="8">8</button>
        <button type="button" class="ckey num" data-act="digit" data-val="9">9</button>
        <button type="button" class="ckey op span2" data-act="op" data-val="/">÷</button>

        <button type="button" class="ckey num" data-act="digit" data-val="4">4</button>
        <button type="button" class="ckey num" data-act="digit" data-val="5">5</button>
        <button type="button" class="ckey num" data-act="digit" data-val="6">6</button>
        <button type="button" class="ckey op span2" data-act="op" data-val="*">×</button>

        <button type="button" class="ckey num" data-act="digit" data-val="1">1</button>
        <button type="button" class="ckey num" data-act="digit" data-val="2">2</button>
        <button type="button" class="ckey num" data-act="digit" data-val="3">3</button>
        <button type="button" class="ckey op span2" data-act="op" data-val="-">−</button>

        <button type="button" class="ckey num span2" data-act="digit" data-val="0">0</button>
        <button type="button" class="ckey num" data-act="digit" data-val=".">.</button>
        <button type="button" class="ckey op" data-act="op" data-val="+">+</button>
        <button type="button" class="ckey eq" data-act="eq">=</button>
      </div>
    </div>
  `;

  const tapeEl = body.querySelector("#calc-tape");
  const dispEl = body.querySelector("#calc-disp");
  const memBadge = body.querySelector("#calc-mem-badge");
  const memVal = body.querySelector("#calc-mem-val");
  const copyBtn = body.querySelector("#calc-copy");
  const helpBtn = body.querySelector("#calc-help-btn");
  const helpTip = body.querySelector("#calc-help-tip");

  function syncUi() {
    const st = engine.getState();
    tapeEl.textContent = st.tape;
    dispEl.value = st.display;
    dispEl.classList.toggle("error", st.hasError);
    memBadge.classList.toggle("hidden", !st.hasMemory);
    memVal.textContent = st.hasMemory ? `M = ${Number(st.memory.toPrecision(6))}` : "";
  }

  body.querySelectorAll('input[name="calc-angle"]').forEach((rad) => {
    rad.addEventListener("change", () => {
      if (rad.checked) {
        engine.setAngleMode(rad.value);
        syncUi();
      }
    });
  });

  helpBtn.addEventListener("click", () => {
    showHelp = !showHelp;
    helpTip.classList.toggle("hidden", !showHelp);
  });

  copyBtn.addEventListener("click", async () => {
    const val = engine.getState().display;
    try {
      await navigator.clipboard.writeText(val);
      copyBtn.textContent = "Copied!";
      setTimeout(() => {
        copyBtn.textContent = "Copy";
      }, 1100);
    } catch {
      dispEl.select();
    }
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
    syncUi();
  });

  // Keyboard support when calculator is open (and user is not typing into NAT input)
  window.addEventListener("keydown", (e) => {
    if (modal.classList.contains("hidden")) return;
    const active = document.activeElement;
    if (active && active.id === "nat-input") return;
    if (active && (active.tagName === "INPUT" || active.tagName === "SELECT" || active.tagName === "TEXTAREA") && !modal.contains(active)) {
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
    toggle: () => modal.classList.toggle("hidden"),
    hide: () => modal.classList.add("hidden"),
    isOpen: () => !modal.classList.contains("hidden"),
  };
}
