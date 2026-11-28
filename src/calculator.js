/**
 * GATE-style Virtual Scientific Calculator (floating & draggable).
 */

export function initCalculator() {
  const modal = document.getElementById("calc-modal");
  const header = document.getElementById("calc-header");
  const closeBtn = document.getElementById("calc-close");
  const body = document.getElementById("calc-body");

  let expr = "";
  let memory = 0;
  let degMode = true;
  let lastWasResult = false;

  const buttons = [
    ["MC", "mem"], ["MR", "mem"], ["M+", "mem"], ["M-", "mem"], ["C", "clr"],
    ["(", "fn"], [")", "fn"], ["⌫", "clr"], ["±", "fn"], ["÷", "op"],
    ["sin", "fn"], ["7", "num"], ["8", "num"], ["9", "num"], ["×", "op"],
    ["cos", "fn"], ["4", "num"], ["5", "num"], ["6", "num"], ["−", "op"],
    ["tan", "fn"], ["1", "num"], ["2", "num"], ["3", "num"], ["+", "op"],
    ["ln", "fn"], ["log", "fn"], ["0", "num"], [".", "num"], ["=", "eq"],
    ["√", "fn"], ["x²", "fn"], ["xʸ", "op"], ["1/x", "fn"], ["n!", "fn"],
    ["π", "fn"], ["e", "fn"], ["eˣ", "fn"], ["10ˣ", "fn"], ["%", "op"],
  ];

  body.innerHTML = `
    <div id="calc-expr" class="calc-expr"></div>
    <input id="calc-disp" class="calc-display" type="text" value="0" readonly />
    <div class="calc-mode-row">
      <label><input id="calc-deg" type="checkbox" checked /> Degrees (vs Rad)</label>
      <span id="calc-mem-ind"></span>
    </div>
    <div class="calc-grid">
      ${buttons
        .map(([label, cls]) => `<button type="button" class="ckey ${cls}" data-k="${label}">${label}</button>`)
        .join("")}
    </div>
  `;

  const exprEl = body.querySelector("#calc-expr");
  const dispEl = body.querySelector("#calc-disp");
  const degCheckbox = body.querySelector("#calc-deg");
  const memInd = body.querySelector("#calc-mem-ind");

  degCheckbox.addEventListener("change", () => {
    degMode = degCheckbox.checked;
  });

  function updateDisplay(valStr) {
    exprEl.textContent = expr;
    dispEl.value = valStr ?? (expr || "0");
    memInd.textContent = memory !== 0 ? `M=${Number(memory.toPrecision(6))}` : "";
  }

  function toJsExpr(s) {
    return s
      .replace(/÷/g, "/")
      .replace(/×/g, "*")
      .replace(/−/g, "-")
      .replace(/π/g, `(${Math.PI})`)
      .replace(/\be\b/g, `(${Math.E})`)
      .replace(/\^/g, "**");
  }

  function evalCurrent() {
    if (!expr) return 0;
    const js = toJsExpr(expr);
    if (!/^[0-9+\-*/().\sE*]+$/.test(js.replace(/\*\*/g, ""))) {
      throw new Error("Invalid expression");
    }
    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return (${js});`)();
    if (!Number.isFinite(val)) throw new Error("Math error");
    return val;
  }

  function getCurrentVal() {
    try {
      return evalCurrent();
    } catch {
      const n = Number(dispEl.value);
      return Number.isNaN(n) ? 0 : n;
    }
  }

  function factorial(n) {
    if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error("Domain error");
    let res = 1;
    for (let i = 2; i <= n; i++) res *= i;
    return res;
  }

  function applyUnary(fn) {
    const x = getCurrentVal();
    const rad = degMode ? (x * Math.PI) / 180 : x;
    let res;
    if (fn === "sin") res = Math.sin(rad);
    else if (fn === "cos") res = Math.cos(rad);
    else if (fn === "tan") res = Math.tan(rad);
    else if (fn === "ln") res = Math.log(x);
    else if (fn === "log") res = Math.log10(x);
    else if (fn === "√") res = Math.sqrt(x);
    else if (fn === "x²") res = x * x;
    else if (fn === "1/x") res = 1 / x;
    else if (fn === "n!") res = factorial(x);
    else if (fn === "eˣ") res = Math.exp(x);
    else if (fn === "10ˣ") res = Math.pow(10, x);
    else if (fn === "±") res = -x;
    if (!Number.isFinite(res)) throw new Error("Math error");
    const rounded = Math.abs(res) < 1e-12 ? 0 : Number(res.toPrecision(12));
    expr = String(rounded);
    lastWasResult = true;
    updateDisplay(expr);
  }

  body.querySelector(".calc-grid").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-k]");
    if (!btn) return;
    const k = btn.dataset.k;
    try {
      if (k === "C") {
        expr = "";
        lastWasResult = false;
        updateDisplay("0");
      } else if (k === "⌫") {
        expr = expr.slice(0, -1);
        lastWasResult = false;
        updateDisplay();
      } else if (k === "=") {
        const res = Number(evalCurrent().toPrecision(12));
        expr = String(res);
        lastWasResult = true;
        updateDisplay(expr);
      } else if (["sin", "cos", "tan", "ln", "log", "√", "x²", "1/x", "n!", "eˣ", "10ˣ", "±"].includes(k)) {
        applyUnary(k);
      } else if (k === "MC") {
        memory = 0;
        updateDisplay(dispEl.value);
      } else if (k === "MR") {
        expr = (lastWasResult ? "" : expr) + String(memory);
        lastWasResult = false;
        updateDisplay();
      } else if (k === "M+") {
        memory += getCurrentVal();
        updateDisplay(dispEl.value);
      } else if (k === "M-") {
        memory -= getCurrentVal();
        updateDisplay(dispEl.value);
      } else if (k === "xʸ") {
        expr += "^";
        lastWasResult = false;
        updateDisplay();
      } else if (k === "%") {
        expr = String(getCurrentVal() / 100);
        lastWasResult = true;
        updateDisplay(expr);
      } else {
        if (lastWasResult && /^[0-9.(πe]$/.test(k)) {
          expr = "";
        }
        lastWasResult = false;
        expr += k;
        updateDisplay();
      }
    } catch {
      expr = "";
      lastWasResult = false;
      updateDisplay("Error");
    }
  });

  // Draggable header
  let dragging = false;
  let offX = 0;
  let offY = 0;
  header.addEventListener("mousedown", (e) => {
    dragging = true;
    const rect = modal.getBoundingClientRect();
    offX = e.clientX - rect.left;
    offY = e.clientY - rect.top;
    modal.style.right = "auto";
    modal.style.left = `${rect.left}px`;
    modal.style.top = `${rect.top}px`;
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    modal.style.left = `${Math.max(0, e.clientX - offX)}px`;
    modal.style.top = `${Math.max(0, e.clientY - offY)}px`;
  });
  window.addEventListener("mouseup", () => {
    dragging = false;
  });

  closeBtn.addEventListener("click", () => modal.classList.add("hidden"));

  return {
    toggle: () => modal.classList.toggle("hidden"),
    hide: () => modal.classList.add("hidden"),
  };
}
