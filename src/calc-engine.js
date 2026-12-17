/**
 * Dual-Mode Scientific Calculator Engine:
 * - STANDARD mode: Natural infix entry (e.g., sin(30), √(16), 2(3+4), 5 * -3, 10^-15)
 * - GATE mode: Authentic TCS iON postfix entry (e.g., 30 → sin, 2 + 30 sin = 2.5)
 * Both modes share exact trig handling, precedence, parentheses, memory, and formatting.
 */

function factorial(n) {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n) || n > 170) {
    throw new Error("Domain Error");
  }
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function formatCalcNumber(num) {
  if (!Number.isFinite(num)) throw new Error("Math Error");
  if (num === 0 || Object.is(num, -0)) return "0";
  const abs = Math.abs(num);
  if (abs >= 1e12 || abs < 1e-9) {
    return Number(num.toPrecision(10))
      .toExponential()
      .replace(/(\.\d*?[1-9])0+e/, "$1e")
      .replace(/\.0+e/, "e");
  }
  return String(Number(num.toPrecision(12)));
}

const PRECEDENCE = {
  "+": 1,
  "-": 1,
  "*": 2,
  "/": 2,
  mod: 2,
  "^": 3,
  yroot: 3,
  logy: 3,
};

const RIGHT_ASSOC = new Set(["^"]);

const OP_SYMBOLS = {
  "+": " + ",
  "-": " − ",
  "*": " × ",
  "/": " ÷ ",
  mod: " mod ",
  "^": "^",
  yroot: " yroot ",
  logy: " logBase ",
};

function calcSin(x, angleMode) {
  if (angleMode === "DEG") {
    const mod = ((x % 360) + 360) % 360;
    if (Math.abs(mod) < 1e-12 || Math.abs(mod - 360) < 1e-12 || Math.abs(mod - 180) < 1e-12) return 0;
    if (Math.abs(mod - 90) < 1e-12) return 1;
    if (Math.abs(mod - 270) < 1e-12) return -1;
    return Math.sin((x * Math.PI) / 180);
  }
  const v = Math.sin(x);
  return Math.abs(x) > 1e-12 && Math.abs(v) < 1e-15 ? 0 : v;
}

function calcCos(x, angleMode) {
  if (angleMode === "DEG") {
    const mod = ((x % 360) + 360) % 360;
    if (Math.abs(mod - 90) < 1e-12 || Math.abs(mod - 270) < 1e-12) return 0;
    if (Math.abs(mod) < 1e-12 || Math.abs(mod - 360) < 1e-12) return 1;
    if (Math.abs(mod - 180) < 1e-12) return -1;
    return Math.cos((x * Math.PI) / 180);
  }
  const v = Math.cos(x);
  return Math.abs(v) < 1e-15 ? 0 : v;
}

function calcTan(x, angleMode) {
  if (angleMode === "DEG") {
    const mod = ((x % 360) + 360) % 360;
    if (Math.abs(mod - 90) < 1e-12 || Math.abs(mod - 270) < 1e-12) {
      throw new Error("Undefined");
    }
    if (Math.abs(mod) < 1e-12 || Math.abs(mod - 180) < 1e-12 || Math.abs(mod - 360) < 1e-12) return 0;
    return Math.tan((x * Math.PI) / 180);
  }
  if (Math.abs(Math.cos(x)) < 1e-15) throw new Error("Undefined");
  const v = Math.tan(x);
  return Math.abs(x) > 1e-12 && Math.abs(v) < 1e-15 ? 0 : v;
}

function applyUnaryMath(fn, x, angleMode) {
  const fromRad = (v) => (angleMode === "DEG" ? (v * 180) / Math.PI : v);
  let res;
  let labelFn = fn;

  switch (fn) {
    case "sin":
      res = calcSin(x, angleMode);
      break;
    case "cos":
      res = calcCos(x, angleMode);
      break;
    case "tan":
      res = calcTan(x, angleMode);
      break;
    case "asin":
      if (x < -1 || x > 1) throw new Error("Domain Error");
      res = fromRad(Math.asin(x));
      labelFn = "sin⁻¹";
      break;
    case "acos":
      if (x < -1 || x > 1) throw new Error("Domain Error");
      res = fromRad(Math.acos(x));
      labelFn = "cos⁻¹";
      break;
    case "atan":
      res = fromRad(Math.atan(x));
      labelFn = "tan⁻¹";
      break;
    case "sinh":
      res = Math.sinh(x);
      break;
    case "cosh":
      res = Math.cosh(x);
      break;
    case "tanh":
      res = Math.tanh(x);
      break;
    case "asinh":
      res = Math.asinh(x);
      labelFn = "sinh⁻¹";
      break;
    case "acosh":
      if (x < 1) throw new Error("Domain Error");
      res = Math.acosh(x);
      labelFn = "cosh⁻¹";
      break;
    case "atanh":
      if (x <= -1 || x >= 1) throw new Error("Domain Error");
      res = Math.atanh(x);
      labelFn = "tanh⁻¹";
      break;
    case "ln":
      if (x <= 0) throw new Error("Domain Error");
      res = Math.log(x);
      break;
    case "log":
      if (x <= 0) throw new Error("Domain Error");
      res = Math.log10(x);
      break;
    case "log2":
      if (x <= 0) throw new Error("Domain Error");
      res = Math.log2(x);
      labelFn = "log₂";
      break;
    case "exp":
      res = Math.exp(x);
      labelFn = "e^";
      break;
    case "pow10":
      res = Math.pow(10, x);
      labelFn = "10^";
      break;
    case "pow2":
      res = Math.pow(2, x);
      labelFn = "2^";
      break;
    case "sq":
      res = x * x;
      labelFn = "sqr";
      break;
    case "cube":
      res = x * x * x;
      labelFn = "cube";
      break;
    case "sqrt":
      if (x < 0) throw new Error("Domain Error");
      res = Math.sqrt(x);
      labelFn = "√";
      break;
    case "cbrt":
      res = Math.cbrt(x);
      labelFn = "³√";
      break;
    case "inv":
      if (x === 0) throw new Error("Divide by 0");
      res = 1 / x;
      labelFn = "1/";
      break;
    case "fact":
      res = factorial(x);
      labelFn = "fact";
      break;
    case "abs":
      res = Math.abs(x);
      labelFn = "abs";
      break;
    case "pct":
      res = x / 100;
      labelFn = "%";
      break;
    default:
      throw new Error("Unknown fn");
  }

  if (!Number.isFinite(res)) throw new Error("Math Error");
  return { value: res, labelFn };
}

function applyBinaryMath(a, op, b) {
  let res;
  switch (op) {
    case "+":
      res = a + b;
      break;
    case "-":
      res = a - b;
      break;
    case "*":
      res = a * b;
      break;
    case "/":
      if (b === 0) throw new Error("Divide by 0");
      res = a / b;
      break;
    case "mod":
      if (b === 0) throw new Error("Divide by 0");
      res = a % b;
      break;
    case "^":
      res = Math.pow(a, b);
      break;
    case "yroot":
      if (b === 0) throw new Error("Domain Error");
      if (a < 0 && Number.isInteger(b) && Math.abs(b % 2) === 1) {
        res = -Math.pow(-a, 1 / b);
      } else {
        res = Math.pow(a, 1 / b);
      }
      break;
    case "logy":
      if (a <= 0 || b <= 0 || b === 1) throw new Error("Domain Error");
      res = Math.log(a) / Math.log(b);
      break;
    default:
      throw new Error("Unknown op");
  }
  if (!Number.isFinite(res)) throw new Error("Math Error");
  return res;
}

function evaluateTokens(tokens) {
  const output = [];
  const ops = [];

  for (const tok of tokens) {
    if (tok.type === "num") {
      output.push(tok.value);
    } else if (tok.type === "op") {
      while (ops.length) {
        const top = ops[ops.length - 1];
        if (top.type !== "op") break;
        const pTop = PRECEDENCE[top.value];
        const pCur = PRECEDENCE[tok.value];
        if (pTop > pCur || (pTop === pCur && !RIGHT_ASSOC.has(tok.value))) {
          output.push(ops.pop());
        } else {
          break;
        }
      }
      ops.push(tok);
    } else if (tok.type === "lparen") {
      ops.push(tok);
    } else if (tok.type === "rparen") {
      while (ops.length && ops[ops.length - 1].type !== "lparen") {
        output.push(ops.pop());
      }
      if (!ops.length) throw new Error("Syntax Error");
      ops.pop();
    }
  }
  while (ops.length) {
    const top = ops.pop();
    if (top.type === "lparen") continue;
    output.push(top);
  }

  const stack = [];
  for (const item of output) {
    if (typeof item === "number") {
      stack.push(item);
    } else {
      if (stack.length < 2) throw new Error("Syntax Error");
      const b = stack.pop();
      const a = stack.pop();
      stack.push(applyBinaryMath(a, item.value, b));
    }
  }
  if (stack.length !== 1) throw new Error("Syntax Error");
  return stack[0];
}

function findMatchingOpenParenIndex(tokens) {
  let depth = 0;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (tokens[i].type === "rparen") depth++;
    else if (tokens[i].type === "lparen") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return 0;
}

/**
 * Evaluate pending operations at the current parenthesis level that have precedence >= nextOp.
 */
function previewForNextOp(tokens, nextOp) {
  let lastOpen = -1;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (tokens[i].type === "lparen") {
      lastOpen = i;
      break;
    }
  }
  const slice = tokens.slice(lastOpen + 1);
  if (!slice.length) return null;

  const pNext = PRECEDENCE[nextOp];
  const valStack = [];
  const opStack = [];

  for (const tok of slice) {
    if (tok.type === "num") {
      valStack.push(tok.value);
    } else if (tok.type === "op") {
      while (opStack.length) {
        const top = opStack[opStack.length - 1];
        if (top.type !== "op") break;
        const pTop = PRECEDENCE[top.value];
        if (pTop > PRECEDENCE[tok.value] || (pTop === PRECEDENCE[tok.value] && !RIGHT_ASSOC.has(tok.value))) {
          const op = opStack.pop().value;
          const b = valStack.pop();
          const a = valStack.pop();
          valStack.push(applyBinaryMath(a, op, b));
        } else {
          break;
        }
      }
      opStack.push(tok);
    } else if (tok.type === "lparen") {
      opStack.push(tok);
    } else if (tok.type === "rparen") {
      while (opStack.length && opStack[opStack.length - 1].type !== "lparen") {
        const op = opStack.pop().value;
        const b = valStack.pop();
        const a = valStack.pop();
        valStack.push(applyBinaryMath(a, op, b));
      }
      if (opStack.length) opStack.pop();
    }
  }

  while (opStack.length) {
    const top = opStack[opStack.length - 1];
    if (top.type !== "op") break;
    const pTop = PRECEDENCE[top.value];
    if (pTop > pNext || (pTop === pNext && !RIGHT_ASSOC.has(nextOp))) {
      opStack.pop();
      const b = valStack.pop();
      const a = valStack.pop();
      valStack.push(applyBinaryMath(a, top.value, b));
    } else {
      break;
    }
  }

  return valStack.length ? valStack[valStack.length - 1] : null;
}

class GatePostfixEngine {
  constructor(getAngleMode) {
    this.getAngleMode = getAngleMode;
    this.clearAll();
  }

  clearAll() {
    this.tokens = [];
    this.tapeParts = [];
    this.finalTape = "";
    this.entry = "0";
    this.entryFresh = true;
    this.hasEntry = false;
    this.pendingNegate = false;
    this.lastUnaryLabel = null;
    this.lastRepeat = null;
    this.justEvaluated = false;
    this.error = null;
    this.hint = "";
  }

  clearEntry() {
    if (this.error || this.justEvaluated) {
      this.clearAll();
      return;
    }
    this.hint = "";
    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "rparen" && !this.hasEntry) {
      const startIdx = findMatchingOpenParenIndex(this.tokens);
      this.tokens = this.tokens.slice(0, startIdx);
      this.tapeParts = this.tapeParts.slice(0, startIdx);
    }
    this.entry = "0";
    this.entryFresh = true;
    this.hasEntry = false;
    this.pendingNegate = false;
    this.lastUnaryLabel = null;
  }

  getState() {
    let tape = this.finalTape;
    if (!this.justEvaluated) {
      tape = this.tapeParts.join("");
      if (this.lastUnaryLabel) {
        tape += this.lastUnaryLabel;
      } else if (this.pendingNegate && !this.hasEntry) {
        tape += "-";
      }
    }
    const numericValue = !this.error && !Number.isNaN(Number(this.entry)) ? this.entry : null;
    return {
      display: this.error || this.entry,
      tape,
      numericValue,
      hasError: Boolean(this.error),
      hint: this.hint,
    };
  }

  _clearErrorIfNeeded() {
    if (this.error) this.clearAll();
    this.hint = "";
  }

  inputDigit(d) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "rparen" && !this.hasEntry) {
      this.tokens.push({ type: "op", value: "*" });
      this.tapeParts.push(OP_SYMBOLS["*"]);
    }
    if (this.lastUnaryLabel) {
      this.lastUnaryLabel = null;
      this.entryFresh = true;
    }
    if (this.entryFresh) {
      if (this.pendingNegate) {
        this.entry = d === "." ? "-0." : "-" + d;
        this.pendingNegate = false;
      } else {
        this.entry = d === "." ? "0." : d;
      }
      this.entryFresh = false;
      this.hasEntry = true;
      return;
    }
    if (d === ".") {
      if (this.entry.includes(".") || this.entry.includes("e")) return;
      this.entry += ".";
      this.hasEntry = true;
      return;
    }
    if (this.entry.endsWith("e+0") || this.entry.endsWith("e-0")) {
      this.entry = this.entry.slice(0, -1) + d;
      this.hasEntry = true;
      return;
    }
    if (this.entry === "0") {
      this.entry = d;
    } else if (this.entry === "-0") {
      this.entry = "-" + d;
    } else if (this.entry.length < 22) {
      this.entry += d;
    }
    this.hasEntry = true;
  }

  inputExp() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const val = this.entry;
      this.clearAll();
      this.entry = val;
      this.entryFresh = false;
      this.hasEntry = true;
    }
    if (this.entry.includes("e")) return;
    if (!this.hasEntry && this.entryFresh) {
      this.entry = this.pendingNegate ? "-1e+0" : "1e+0";
      this.pendingNegate = false;
      this.entryFresh = false;
      this.hasEntry = true;
    } else {
      this.entry += "e+0";
      this.entryFresh = false;
      this.hasEntry = true;
    }
    this.lastUnaryLabel = null;
  }

  backspace() {
    if (this.error) {
      this.clearAll();
      return;
    }
    this.hint = "";
    if (this.entryFresh || this.justEvaluated || this.lastUnaryLabel) return;
    if (this.entry.endsWith("e+0") || this.entry.endsWith("e-0")) {
      this.entry = this.entry.slice(0, -3);
    } else if (this.entry.endsWith("e+") || this.entry.endsWith("e-")) {
      this.entry = this.entry.slice(0, -2);
    } else {
      this.entry = this.entry.slice(0, -1);
    }
    if (!this.entry || this.entry === "-") {
      this.entry = "0";
      this.entryFresh = true;
      this.hasEntry = false;
      this.pendingNegate = false;
    }
  }

  toggleSign() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const val = Number(this.entry);
      this.clearAll();
      if (val !== 0) {
        this.entry = formatCalcNumber(-val);
        this.hasEntry = true;
      }
      return;
    }
    if ((this.entry.includes("e+") || this.entry.includes("e-")) && !this.entryFresh) {
      this.entry = this.entry.includes("e+")
        ? this.entry.replace("e+", "e-")
        : this.entry.replace("e-", "e+");
      return;
    }
    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "rparen" && !this.hasEntry) {
      const startIdx = findMatchingOpenParenIndex(this.tokens);
      const subTokens = this.tokens.slice(startIdx);
      const subTape = this.tapeParts.slice(startIdx).join("");
      const subVal = evaluateTokens(subTokens);
      this.tokens = this.tokens.slice(0, startIdx);
      this.tapeParts = this.tapeParts.slice(0, startIdx);
      this.entry = formatCalcNumber(-subVal);
      this.lastUnaryLabel = `negate(${subTape})`;
      this.entryFresh = true;
      this.hasEntry = true;
      return;
    }
    if (!this.hasEntry) {
      this.pendingNegate = !this.pendingNegate;
      this.entry = this.pendingNegate ? "-0" : "0";
      return;
    }
    if (this.entry !== "0" && this.entry !== "-0") {
      this.entry = this.entry.startsWith("-") ? this.entry.slice(1) : "-" + this.entry;
    }
    if (this.lastUnaryLabel) {
      this.lastUnaryLabel = `negate(${this.lastUnaryLabel})`;
    }
  }

  inputConstant(name) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "rparen" && !this.hasEntry) {
      this.tokens.push({ type: "op", value: "*" });
      this.tapeParts.push(OP_SYMBOLS["*"]);
    }
    if (name === "pi") {
      this.entry = formatCalcNumber(Math.PI);
      this.lastUnaryLabel = "π";
    } else if (name === "e") {
      this.entry = formatCalcNumber(Math.E);
      this.lastUnaryLabel = "e";
    }
    this.entryFresh = true;
    this.hasEntry = true;
    this.pendingNegate = false;
  }

  inputOpenParen() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "rparen" && !this.hasEntry) {
      this.tokens.push({ type: "op", value: "*" });
      this.tapeParts.push(OP_SYMBOLS["*"]);
    } else if (this.hasEntry) {
      const val = Number(this.entry);
      if (Number.isNaN(val)) {
        this.error = "Syntax Error";
        return;
      }
      this.tokens.push({ type: "num", value: val });
      this.tapeParts.push(this.lastUnaryLabel || this.entry);
      this.tokens.push({ type: "op", value: "*" });
      this.tapeParts.push(OP_SYMBOLS["*"]);
    }
    this.tokens.push({ type: "lparen" });
    this.tapeParts.push("(");
    this.entry = "0";
    this.entryFresh = true;
    this.hasEntry = false;
    this.pendingNegate = false;
    this.lastUnaryLabel = null;
  }

  inputCloseParen() {
    this._clearErrorIfNeeded();
    const openCount = this.tokens.filter((t) => t.type === "lparen").length;
    const closeCount = this.tokens.filter((t) => t.type === "rparen").length;
    if (openCount <= closeCount) return;

    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "op" && !this.hasEntry) {
      this.tokens.pop();
      this.tapeParts.pop();
    } else if (lastTok && lastTok.type === "lparen" && !this.hasEntry) {
      this.tokens.push({ type: "num", value: 0 });
      this.tapeParts.push("0");
    } else if (!lastTok || lastTok.type !== "rparen" || this.hasEntry) {
      const val = Number(this.entry);
      if (Number.isNaN(val)) {
        this.error = "Syntax Error";
        return;
      }
      this.tokens.push({ type: "num", value: val });
      this.tapeParts.push(this.lastUnaryLabel || this.entry);
    }

    this.tokens.push({ type: "rparen" });
    this.tapeParts.push(")");
    this.lastUnaryLabel = null;
    this.entryFresh = true;
    this.hasEntry = false;
    this.pendingNegate = false;

    try {
      const startIdx = findMatchingOpenParenIndex(this.tokens);
      const subVal = evaluateTokens(this.tokens.slice(startIdx));
      this.entry = formatCalcNumber(subVal);
    } catch (err) {
      this.error = err.message || "Error";
    }
  }

  inputOperator(op) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const prevVal = Number(this.entry);
      this.tokens = [{ type: "num", value: prevVal }];
      this.tapeParts = [this.entry];
      this.finalTape = "";
      this.justEvaluated = false;
      this.lastUnaryLabel = null;
      this.hasEntry = false;
    }

    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "op" && !this.hasEntry) {
      this.tokens[this.tokens.length - 1] = { type: "op", value: op };
      this.tapeParts[this.tapeParts.length - 1] = OP_SYMBOLS[op];
      return;
    }

    if (!lastTok || lastTok.type !== "rparen" || this.hasEntry) {
      if (lastTok && lastTok.type === "lparen" && !this.hasEntry) {
        this.tokens.push({ type: "num", value: 0 });
        this.tapeParts.push("0");
      } else {
        const val = Number(this.entry);
        if (Number.isNaN(val)) {
          this.error = "Syntax Error";
          return;
        }
        this.tokens.push({ type: "num", value: val });
        this.tapeParts.push(this.lastUnaryLabel || this.entry);
      }
    }

    try {
      const preview = previewForNextOp(this.tokens, op);
      if (preview !== null) {
        this.entry = formatCalcNumber(preview);
      }
    } catch (err) {
      this.error = err.message || "Error";
      return;
    }

    this.tokens.push({ type: "op", value: op });
    this.tapeParts.push(OP_SYMBOLS[op]);
    this.lastUnaryLabel = null;
    this.entryFresh = true;
    this.hasEntry = false;
    this.pendingNegate = false;
  }

  applyUnary(fn) {
    this._clearErrorIfNeeded();
    const isFreshZero = !this.hasEntry && this.tokens.length === 0 && this.entry === "0" && !this.pendingNegate;
    try {
      const x = Number(this.entry);
      if (Number.isNaN(x)) throw new Error("Syntax Error");
      const { value: res, labelFn } = applyUnaryMath(fn, x, this.getAngleMode());

      const prevLabel = this.lastUnaryLabel || this.entry;
      if (this.justEvaluated) {
        this.tokens = [];
        this.tapeParts = [];
        this.finalTape = "";
        this.justEvaluated = false;
      }

      if (this.tokens.length && this.tokens[this.tokens.length - 1].type === "rparen" && !this.hasEntry) {
        const startIdx = findMatchingOpenParenIndex(this.tokens);
        const subTape = this.tapeParts.slice(startIdx).join("");
        this.tokens = this.tokens.slice(0, startIdx);
        this.tapeParts = this.tapeParts.slice(0, startIdx);
        this.lastUnaryLabel = labelFn === "%" ? `(${subTape})%` : `${labelFn}(${subTape})`;
      } else {
        this.lastUnaryLabel = labelFn === "%" ? `(${prevLabel})%` : `${labelFn}(${prevLabel})`;
      }

      this.entry = formatCalcNumber(res);
      this.entryFresh = true;
      this.hasEntry = true;
      this.pendingNegate = false;
    } catch (err) {
      this.error = err.message || "Error";
      if (isFreshZero && (this.error === "Domain Error" || this.error === "Divide by 0")) {
        this.hint = "GATE mode is postfix: type the number first, then press the function (or switch to Standard mode).";
      }
    }
  }

  evaluate() {
    if (this.error) return;
    this.hint = "";
    try {
      if (this.justEvaluated) {
        if (!this.lastRepeat) return;
        const { op, value, label } = this.lastRepeat;
        const res = applyBinaryMath(Number(this.entry), op, value);
        this.finalTape = `${this.entry}${OP_SYMBOLS[op]}${label} =`;
        this.entry = formatCalcNumber(res);
        return;
      }

      const tokensCopy = [...this.tokens];
      const tapeCopy = [...this.tapeParts];
      const lastTok = tokensCopy[tokensCopy.length - 1];

      if (!lastTok || lastTok.type !== "rparen" || this.hasEntry) {
        if (lastTok && lastTok.type === "op" && !this.hasEntry) {
          tokensCopy.pop();
          tapeCopy.pop();
        } else if (lastTok && lastTok.type === "lparen" && !this.hasEntry) {
          tokensCopy.push({ type: "num", value: 0 });
          tapeCopy.push("0");
        } else {
          const val = Number(this.entry);
          if (Number.isNaN(val)) throw new Error("Syntax Error");
          tokensCopy.push({ type: "num", value: val });
          tapeCopy.push(this.lastUnaryLabel || this.entry);
        }
      }

      const openCount = tokensCopy.filter((t) => t.type === "lparen").length;
      const closeCount = tokensCopy.filter((t) => t.type === "rparen").length;
      for (let i = 0; i < openCount - closeCount; i++) {
        tokensCopy.push({ type: "rparen" });
        tapeCopy.push(")");
      }

      let nextRepeat = null;
      if (
        tokensCopy.length >= 2 &&
        tokensCopy[tokensCopy.length - 1].type === "num" &&
        tokensCopy[tokensCopy.length - 2].type === "op"
      ) {
        nextRepeat = {
          op: tokensCopy[tokensCopy.length - 2].value,
          value: tokensCopy[tokensCopy.length - 1].value,
          label: tapeCopy[tapeCopy.length - 1],
        };
      }

      const res = evaluateTokens(tokensCopy);
      this.entry = formatCalcNumber(res);
      this.finalTape = tapeCopy.join("") + " =";
      this.tokens = [];
      this.tapeParts = [];
      this.lastUnaryLabel = null;
      this.lastRepeat = nextRepeat;
      this.entryFresh = true;
      this.hasEntry = true;
      this.pendingNegate = false;
      this.justEvaluated = true;
    } catch (err) {
      this.error = err.message || "Error";
    }
  }

  getNumericValueForMemory() {
    const x = Number(this.entry);
    return Number.isNaN(x) ? null : x;
  }

  acceptMemoryRecall(memStr) {
    if (this.justEvaluated) this.clearAll();
    const lastTok = this.tokens[this.tokens.length - 1];
    if (lastTok && lastTok.type === "rparen" && !this.hasEntry) {
      this.tokens.push({ type: "op", value: "*" });
      this.tapeParts.push(OP_SYMBOLS["*"]);
    }
    this.entry = memStr;
    this.entryFresh = true;
    this.hasEntry = true;
    this.pendingNegate = false;
    this.lastUnaryLabel = null;
  }
}

const PREFIX_FN_LABELS = {
  sin: "sin(",
  cos: "cos(",
  tan: "tan(",
  asin: "sin⁻¹(",
  acos: "cos⁻¹(",
  atan: "tan⁻¹(",
  sinh: "sinh(",
  cosh: "cosh(",
  tanh: "tanh(",
  asinh: "sinh⁻¹(",
  acosh: "cosh⁻¹(",
  atanh: "tanh⁻¹(",
  ln: "ln(",
  log: "log(",
  log2: "log₂(",
  sqrt: "√(",
  cbrt: "³√(",
  abs: "abs(",
};

const INFIX_OP_DISPLAY = {
  "+": " + ",
  "-": " − ",
  "*": " × ",
  "/": " ÷ ",
  mod: " mod ",
  "^": "^",
  yroot: " yroot ",
  logy: " logBase ",
};

function isValueEnd(item) {
  return item && (item.kind === "num" || item.kind === "const" || item.kind === "rparen" || item.kind === "post");
}

function isValueStart(item) {
  return item && (item.kind === "num" || item.kind === "const" || item.kind === "lparen" || item.kind === "fn");
}

function evaluateInfixItems(items, angleMode, autoClose = true) {
  if (!items.length) return 0;

  const stream = [];
  for (let i = 0; i < items.length; i++) {
    const cur = items[i];
    if (i > 0 && isValueEnd(items[i - 1]) && isValueStart(cur)) {
      stream.push({ kind: "op", op: "*" });
    }
    stream.push(cur);
  }

  if (autoClose) {
    let open = 0;
    for (const it of stream) {
      if (it.kind === "lparen" || it.kind === "fn") open++;
      else if (it.kind === "rparen") open--;
    }
    for (let i = 0; i < open; i++) {
      stream.push({ kind: "rparen" });
    }
  }

  let pos = 0;
  const peek = () => stream[pos];
  const consume = () => stream[pos++];

  function parseExpr() {
    return parseAddSub();
  }

  function parseAddSub() {
    let left = parseMulDivMod();
    while (peek()?.kind === "op" && (peek().op === "+" || peek().op === "-")) {
      const op = consume().op;
      const right = parseMulDivMod();
      left = applyBinaryMath(left, op, right);
    }
    return left;
  }

  function parseMulDivMod() {
    let left = parseUnary();
    while (peek()?.kind === "op" && (peek().op === "*" || peek().op === "/" || peek().op === "mod")) {
      const op = consume().op;
      const right = parseUnary();
      left = applyBinaryMath(left, op, right);
    }
    return left;
  }

  function parseUnary() {
    const tok = peek();
    if (
      (tok?.kind === "sign" || (tok?.kind === "op" && (tok.op === "-" || tok.op === "+"))) &&
      (tok.op === "-" || tok.op === "+")
    ) {
      consume();
      const val = parseUnary();
      return tok.op === "-" ? -val : val;
    }
    return parsePower();
  }

  function parsePower() {
    let left = parsePostfix();
    if (peek()?.kind === "op" && (peek().op === "^" || peek().op === "yroot" || peek().op === "logy")) {
      const op = consume().op;
      const right = parseUnary();
      left = applyBinaryMath(left, op, right);
    }
    return left;
  }

  function parsePostfix() {
    let val = parsePrimary();
    while (peek()?.kind === "post") {
      const op = consume().op;
      val = applyUnaryMath(op, val, angleMode).value;
    }
    return val;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error("Syntax Error");
    if (tok.kind === "num") {
      consume();
      const n = Number(tok.text);
      if (Number.isNaN(n)) throw new Error("Syntax Error");
      return n;
    }
    if (tok.kind === "const") {
      consume();
      return tok.value;
    }
    if (tok.kind === "lparen") {
      consume();
      const val = parseExpr();
      if (peek()?.kind !== "rparen") throw new Error("Syntax Error");
      consume();
      return val;
    }
    if (tok.kind === "fn") {
      consume();
      const arg = parseExpr();
      if (peek()?.kind !== "rparen") throw new Error("Syntax Error");
      consume();
      return applyUnaryMath(tok.fn, arg, angleMode).value;
    }
    throw new Error("Syntax Error");
  }

  const res = parseExpr();
  if (pos !== stream.length) throw new Error("Syntax Error");
  if (!Number.isFinite(res)) throw new Error("Math Error");
  return res;
}

class StandardInfixEngine {
  constructor(getAngleMode) {
    this.getAngleMode = getAngleMode;
    this.clearAll();
  }

  clearAll() {
    this.items = [];
    this.result = "0";
    this.finalTape = "";
    this.justEvaluated = false;
    this.error = null;
  }

  clearEntry() {
    if (this.error || this.justEvaluated) {
      this.clearAll();
      return;
    }
    if (this.items.length) {
      this.items.pop();
    }
  }

  _formatItems(items = this.items) {
    if (!items.length) return "0";
    return items.map((it) => it.text).join("");
  }

  getState() {
    if (this.error) {
      return {
        display: this.error,
        tape: this.finalTape || this._formatItems(),
        numericValue: null,
        hasError: true,
        hint: "",
      };
    }
    if (this.justEvaluated) {
      return {
        display: this.result,
        tape: this.finalTape,
        numericValue: this.result,
        hasError: false,
        hint: "",
      };
    }
    if (!this.items.length) {
      return {
        display: "0",
        tape: "",
        numericValue: "0",
        hasError: false,
        hint: "",
      };
    }

    const display = this._formatItems();
    let tape = "";
    let numericValue = null;

    if (this.items.length === 1 && this.items[0].kind === "num") {
      const n = Number(this.items[0].text);
      if (!Number.isNaN(n) && Number.isFinite(n)) {
        numericValue = formatCalcNumber(n);
      }
    } else {
      try {
        const val = evaluateInfixItems(this.items, this.getAngleMode(), true);
        numericValue = formatCalcNumber(val);
        tape = `= ${numericValue}`;
      } catch {
        tape = "";
        numericValue = null;
      }
    }

    return {
      display,
      tape,
      numericValue,
      hasError: false,
      hint: "",
    };
  }

  _clearErrorIfNeeded() {
    if (this.error) this.clearAll();
  }

  inputDigit(d) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    const last = this.items[this.items.length - 1];
    if (last && last.kind === "num") {
      if (d === ".") {
        if (last.text.includes(".") || last.text.includes("e")) return;
        last.text += ".";
        return;
      }
      if (last.text.endsWith("e+0") || last.text.endsWith("e-0")) {
        last.text = last.text.slice(0, -1) + d;
        return;
      }
      if (last.text === "0") {
        last.text = d;
      } else if (last.text.length < 22) {
        last.text += d;
      }
      return;
    }
    this.items.push({ kind: "num", text: d === "." ? "0." : d });
  }

  inputExp() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const prev = this.result;
      this.clearAll();
      this.items.push({ kind: "num", text: prev });
    }
    const last = this.items[this.items.length - 1];
    if (last && last.kind === "num") {
      if (last.text.includes("e")) return;
      last.text += "e+0";
    } else {
      this.items.push({ kind: "num", text: "1e+0" });
    }
  }

  backspace() {
    if (this.error || this.justEvaluated) {
      this.clearAll();
      return;
    }
    const last = this.items[this.items.length - 1];
    if (!last) return;
    if (last.kind === "num") {
      if (last.text.endsWith("e+0") || last.text.endsWith("e-0")) {
        last.text = last.text.slice(0, -3);
      } else if (last.text.endsWith("e+") || last.text.endsWith("e-")) {
        last.text = last.text.slice(0, -2);
      } else {
        last.text = last.text.slice(0, -1);
      }
      if (!last.text) {
        this.items.pop();
      }
    } else {
      this.items.pop();
    }
  }

  toggleSign() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const prev = Number(this.result);
      this.clearAll();
      if (prev !== 0 && !Number.isNaN(prev)) {
        const neg = formatCalcNumber(-prev);
        if (neg.startsWith("-")) {
          this.items.push({ kind: "sign", op: "-", text: "-" });
          this.items.push({ kind: "num", text: neg.slice(1) });
        } else {
          this.items.push({ kind: "num", text: neg });
        }
      } else {
        this.items.push({ kind: "sign", op: "-", text: "-" });
      }
      return;
    }

    const last = this.items[this.items.length - 1];
    if (last && last.kind === "num" && (last.text.includes("e+") || last.text.includes("e-"))) {
      last.text = last.text.includes("e+")
        ? last.text.replace("e+", "e-")
        : last.text.replace("e-", "e+");
      return;
    }

    if (last && last.kind === "num") {
      const prev = this.items[this.items.length - 2];
      if (prev && prev.kind === "sign" && prev.op === "-") {
        this.items.splice(this.items.length - 2, 1);
      } else if (!prev || prev.kind === "op" || prev.kind === "lparen" || prev.kind === "fn") {
        this.items.splice(this.items.length - 1, 0, { kind: "sign", op: "-", text: "-" });
      }
      return;
    }

    if (last && last.kind === "sign" && last.op === "-") {
      this.items.pop();
      return;
    }

    if (!last || last.kind === "op" || last.kind === "lparen" || last.kind === "fn") {
      this.items.push({ kind: "sign", op: "-", text: "-" });
    }
  }

  inputConstant(name) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    if (name === "pi") {
      this.items.push({ kind: "const", text: "π", value: Math.PI });
    } else if (name === "e") {
      this.items.push({ kind: "const", text: "e", value: Math.E });
    }
  }

  inputOpenParen() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    this.items.push({ kind: "lparen", text: "(" });
  }

  inputCloseParen() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) return;
    let open = 0;
    for (const it of this.items) {
      if (it.kind === "lparen" || it.kind === "fn") open++;
      else if (it.kind === "rparen") open--;
    }
    if (open <= 0) return;
    const last = this.items[this.items.length - 1];
    if (last && (last.kind === "lparen" || last.kind === "fn" || last.kind === "op" || last.kind === "sign")) {
      return;
    }
    this.items.push({ kind: "rparen", text: ")" });
  }

  inputOperator(op) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const prev = this.result;
      this.clearAll();
      if (prev.startsWith("-")) {
        this.items.push({ kind: "sign", op: "-", text: "-" });
        this.items.push({ kind: "num", text: prev.slice(1) });
      } else {
        this.items.push({ kind: "num", text: prev });
      }
    }

    if (!this.items.length) {
      if (op === "-") {
        this.items.push({ kind: "sign", op: "-", text: "-" });
        return;
      }
      this.items.push({ kind: "num", text: "0" });
    }

    const last = this.items[this.items.length - 1];
    if (last.kind === "op") {
      if (op === "-" && last.op !== "-" && last.op !== "+") {
        this.items.push({ kind: "sign", op: "-", text: "-" });
        return;
      }
      last.op = op;
      last.text = INFIX_OP_DISPLAY[op];
      return;
    }
    if (last.kind === "lparen" || last.kind === "fn" || last.kind === "sign") {
      if (op === "-" && last.kind !== "sign") {
        this.items.push({ kind: "sign", op: "-", text: "-" });
      }
      return;
    }

    this.items.push({ kind: "op", op, text: INFIX_OP_DISPLAY[op] });
  }

  _seedPrevResultIfEvaluated() {
    if (!this.justEvaluated) return;
    const prev = this.result;
    this.clearAll();
    if (prev.startsWith("-")) {
      this.items.push({ kind: "lparen", text: "(" });
      this.items.push({ kind: "sign", op: "-", text: "-" });
      this.items.push({ kind: "num", text: prev.slice(1) });
      this.items.push({ kind: "rparen", text: ")" });
    } else {
      this.items.push({ kind: "num", text: prev });
    }
  }

  applyUnary(fn) {
    this._clearErrorIfNeeded();

    if (PREFIX_FN_LABELS[fn]) {
      if (this.justEvaluated) this.clearAll();
      this.items.push({ kind: "fn", fn, text: PREFIX_FN_LABELS[fn] });
      return;
    }

    if (fn === "exp") {
      if (this.justEvaluated) this.clearAll();
      this.items.push({ kind: "const", text: "e", value: Math.E });
      this.items.push({ kind: "op", op: "^", text: "^" });
      this.items.push({ kind: "lparen", text: "(" });
      return;
    }
    if (fn === "pow10") {
      if (this.justEvaluated) this.clearAll();
      this.items.push({ kind: "num", text: "10" });
      this.items.push({ kind: "op", op: "^", text: "^" });
      this.items.push({ kind: "lparen", text: "(" });
      return;
    }
    if (fn === "pow2") {
      if (this.justEvaluated) this.clearAll();
      this.items.push({ kind: "num", text: "2" });
      this.items.push({ kind: "op", op: "^", text: "^" });
      this.items.push({ kind: "lparen", text: "(" });
      return;
    }
    if (fn === "sq") {
      this._seedPrevResultIfEvaluated();
      if (!isValueEnd(this.items[this.items.length - 1])) return;
      this.items.push({ kind: "op", op: "^", text: "^" });
      this.items.push({ kind: "num", text: "2" });
      return;
    }
    if (fn === "cube") {
      this._seedPrevResultIfEvaluated();
      if (!isValueEnd(this.items[this.items.length - 1])) return;
      this.items.push({ kind: "op", op: "^", text: "^" });
      this.items.push({ kind: "num", text: "3" });
      return;
    }
    if (fn === "fact") {
      this._seedPrevResultIfEvaluated();
      if (!isValueEnd(this.items[this.items.length - 1])) return;
      this.items.push({ kind: "post", op: "fact", text: "!" });
      return;
    }
    if (fn === "pct") {
      this._seedPrevResultIfEvaluated();
      if (!isValueEnd(this.items[this.items.length - 1])) return;
      this.items.push({ kind: "post", op: "pct", text: "%" });
      return;
    }
    if (fn === "inv") {
      if (this.justEvaluated) this._seedPrevResultIfEvaluated();
      const last = this.items[this.items.length - 1];
      if (!last || last.kind === "op" || last.kind === "lparen" || last.kind === "fn" || last.kind === "sign") {
        this.items.push({ kind: "num", text: "1" });
        this.items.push({ kind: "op", op: "/", text: INFIX_OP_DISPLAY["/"] });
        this.items.push({ kind: "lparen", text: "(" });
      } else if (isValueEnd(last)) {
        this.items.push({ kind: "op", op: "^", text: "^" });
        this.items.push({ kind: "lparen", text: "(" });
        this.items.push({ kind: "sign", op: "-", text: "-" });
        this.items.push({ kind: "num", text: "1" });
        this.items.push({ kind: "rparen", text: ")" });
      }
    }
  }

  evaluate() {
    if (this.error) return;
    if (this.justEvaluated) return;
    if (!this.items.length) {
      this.result = "0";
      this.finalTape = "0 =";
      this.justEvaluated = true;
      return;
    }
    try {
      const closed = [...this.items];
      let open = 0;
      for (const it of closed) {
        if (it.kind === "lparen" || it.kind === "fn") open++;
        else if (it.kind === "rparen") open--;
      }
      for (let i = 0; i < open; i++) closed.push({ kind: "rparen", text: ")" });

      const val = evaluateInfixItems(closed, this.getAngleMode(), false);
      this.finalTape = this._formatItems(closed) + " =";
      this.result = formatCalcNumber(val);
      this.items = [];
      this.justEvaluated = true;
    } catch (err) {
      this.error = err.message || "Error";
    }
  }

  getNumericValueForMemory() {
    const st = this.getState();
    if (st.hasError || st.numericValue === null) return null;
    const x = Number(st.numericValue);
    return Number.isNaN(x) ? null : x;
  }

  acceptMemoryRecall(memStr) {
    if (this.justEvaluated) this.clearAll();
    if (memStr.startsWith("-")) {
      this.items.push({ kind: "lparen", text: "(" });
      this.items.push({ kind: "sign", op: "-", text: "-" });
      this.items.push({ kind: "num", text: memStr.slice(1) });
      this.items.push({ kind: "rparen", text: ")" });
    } else {
      this.items.push({ kind: "num", text: memStr });
    }
  }
}

export class GateCalculatorEngine {
  constructor() {
    this.angleMode = "DEG"; // "DEG" | "RAD"
    this.inputMode = "STANDARD"; // "STANDARD" | "GATE"
    this.memory = 0;
    this.hasMemory = false;
    this._standard = new StandardInfixEngine(() => this.angleMode);
    this._gate = new GatePostfixEngine(() => this.angleMode);
  }

  get _active() {
    return this.inputMode === "GATE" ? this._gate : this._standard;
  }

  setInputMode(mode) {
    const next = mode === "GATE" ? "GATE" : "STANDARD";
    if (next === this.inputMode) return;
    this.inputMode = next;
    this._active.clearAll();
  }

  setAngleMode(mode) {
    this.angleMode = mode === "RAD" ? "RAD" : "DEG";
  }

  clearAll() {
    this._active.clearAll();
  }

  clearEntry() {
    this._active.clearEntry();
  }

  inputDigit(d) {
    this._active.inputDigit(d);
  }

  inputExp() {
    this._active.inputExp();
  }

  backspace() {
    this._active.backspace();
  }

  toggleSign() {
    this._active.toggleSign();
  }

  inputConstant(name) {
    this._active.inputConstant(name);
  }

  inputOpenParen() {
    this._active.inputOpenParen();
  }

  inputCloseParen() {
    this._active.inputCloseParen();
  }

  inputOperator(op) {
    this._active.inputOperator(op);
  }

  applyUnary(fn) {
    this._active.applyUnary(fn);
  }

  evaluate() {
    this._active.evaluate();
  }

  memoryOp(op) {
    const active = this._active;
    if (active.error && op !== "MC") return;
    if (op === "MC") {
      this.memory = 0;
      this.hasMemory = false;
      return;
    }
    if (op === "MR") {
      active.acceptMemoryRecall(formatCalcNumber(this.memory));
      return;
    }
    const x = active.getNumericValueForMemory();
    if (x === null) return;
    if (op === "MS") {
      this.memory = x;
      this.hasMemory = true;
      if (this.inputMode === "GATE") active.entryFresh = true;
    } else if (op === "M+") {
      this.memory += x;
      this.hasMemory = true;
      if (this.inputMode === "GATE") active.entryFresh = true;
    } else if (op === "M-") {
      this.memory -= x;
      this.hasMemory = true;
      if (this.inputMode === "GATE") active.entryFresh = true;
    }
  }

  getState() {
    const st = this._active.getState();
    return {
      ...st,
      angleMode: this.angleMode,
      inputMode: this.inputMode,
      memory: this.memory,
      hasMemory: this.hasMemory,
    };
  }
}
