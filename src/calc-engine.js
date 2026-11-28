/**
 * Pure GATE TCS iON–authentic Scientific Calculator Engine.
 * Supports:
 * - Postfix unary scientific functions on the current entry (e.g., 30 [sin] => 0.5, 2 + 30 [sin] = => 2.5)
 * - Full operator precedence (+, -, *, /, mod, ^, yroot, logy) and nested parentheses
 * - Deg / Rad angle mode, Memory (MC, MR, MS, M+, M-), Exp scientific entry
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
  if (Object.is(num, -0) || Math.abs(num) < 1e-13) return "0";
  const abs = Math.abs(num);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-9)) {
    return Number(num.toPrecision(10)).toExponential().replace(/\.?0+e/, "e");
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

function applyBinary(a, op, b) {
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
  // Shunting-yard algorithm -> RPN -> evaluate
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
    if (top.type === "lparen") continue; // auto-close unclosed parens like TCS iON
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
      stack.push(applyBinary(a, item.value, b));
    }
  }
  if (stack.length !== 1) throw new Error("Syntax Error");
  return stack[0];
}

export class GateCalculatorEngine {
  constructor() {
    this.angleMode = "DEG"; // "DEG" | "RAD"
    this.memory = 0;
    this.hasMemory = false;
    this.clearAll();
  }

  clearAll() {
    this.tokens = [];
    this.tapeParts = [];
    this.entry = "0";
    this.entryFresh = true; // true = next digit replaces entry
    this.hasEntry = true;
    this.error = null;
    this.justEvaluated = false;
    this.lastUnaryLabel = null;
  }

  clearEntry() {
    if (this.error) {
      this.clearAll();
      return;
    }
    this.entry = "0";
    this.entryFresh = true;
    this.lastUnaryLabel = null;
  }

  setAngleMode(mode) {
    this.angleMode = mode === "RAD" ? "RAD" : "DEG";
  }

  getState() {
    let tape = this.tapeParts.join("");
    if (this.lastUnaryLabel) {
      tape += this.lastUnaryLabel;
    }
    return {
      display: this.error || this.entry,
      tape,
      angleMode: this.angleMode,
      memory: this.memory,
      hasMemory: this.hasMemory,
      hasError: Boolean(this.error),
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
    if (this.lastUnaryLabel) {
      this.lastUnaryLabel = null;
      this.entryFresh = true;
    }
    if (this.entryFresh) {
      this.entry = d === "." ? "0." : d;
      this.entryFresh = false;
      this.hasEntry = true;
      return;
    }
    if (d === ".") {
      if (this.entry.includes(".") || this.entry.includes("e")) return;
      this.entry += ".";
      return;
    }
    if (this.entry === "0") {
      this.entry = d;
    } else if (this.entry === "-0") {
      this.entry = "-" + d;
    } else if (this.entry.length < 18) {
      this.entry += d;
    }
  }

  inputExp() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      const val = this.entry;
      this.clearAll();
      this.entry = val;
      this.entryFresh = false;
    }
    if (this.entry.includes("e")) return;
    if (this.entryFresh) {
      this.entry = "1e+";
      this.entryFresh = false;
    } else {
      this.entry += "e+";
    }
    this.lastUnaryLabel = null;
  }

  backspace() {
    if (this.error) {
      this.clearAll();
      return;
    }
    if (this.entryFresh || this.justEvaluated || this.lastUnaryLabel) return;
    if (this.entry.endsWith("e+") || this.entry.endsWith("e-")) {
      this.entry = this.entry.slice(0, -2);
    } else {
      this.entry = this.entry.slice(0, -1);
    }
    if (!this.entry || this.entry === "-") {
      this.entry = "0";
      this.entryFresh = true;
    }
  }

  toggleSign() {
    this._clearErrorIfNeeded();
    // If entering scientific exponent e+ / e-, toggle exponent sign
    if (this.entry.includes("e+") && !this.entryFresh) {
      this.entry = this.entry.replace("e+", "e-");
      return;
    }
    if (this.entry.includes("e-") && !this.entryFresh) {
      this.entry = this.entry.replace("e-", "e+");
      return;
    }
    if (this.entry === "0") return;
    this.entry = this.entry.startsWith("-") ? this.entry.slice(1) : "-" + this.entry;
    if (this.lastUnaryLabel) {
      this.lastUnaryLabel = `negate(${this.lastUnaryLabel})`;
    }
  }

  inputConstant(name) {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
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
  }

  inputOpenParen() {
    this._clearErrorIfNeeded();
    if (this.justEvaluated) {
      this.clearAll();
    }
    // Implicit multiplication if immediately after a closed paren
    if (this.tokens.length && this.tokens[this.tokens.length - 1].type === "rparen") {
      this.tokens.push({ type: "op", value: "*" });
      this.tapeParts.push(OP_SYMBOLS["*"]);
    }
    this.tokens.push({ type: "lparen" });
    this.tapeParts.push("(");
    this.entry = "0";
    this.entryFresh = true;
    this.hasEntry = false;
    this.lastUnaryLabel = null;
  }

  inputCloseParen() {
    this._clearErrorIfNeeded();
    const openCount = this.tokens.filter((t) => t.type === "lparen").length;
    const closeCount = this.tokens.filter((t) => t.type === "rparen").length;
    if (openCount <= closeCount) return;

    const lastTok = this.tokens[this.tokens.length - 1];
    if (!lastTok || lastTok.type !== "rparen") {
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

    // Preview inner sub-expression value
    try {
      let depth = 0;
      let startIdx = this.tokens.length - 1;
      for (let i = this.tokens.length - 1; i >= 0; i--) {
        if (this.tokens[i].type === "rparen") depth++;
        else if (this.tokens[i].type === "lparen") {
          depth--;
          if (depth === 0) {
            startIdx = i;
            break;
          }
        }
      }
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
      this.justEvaluated = false;
      this.lastUnaryLabel = null;
    }

    const lastTok = this.tokens[this.tokens.length - 1];
    // Replace trailing operator if user pressed two operators in a row without entering a new number
    if (lastTok && lastTok.type === "op" && this.entryFresh && !this.lastUnaryLabel) {
      this.tokens[this.tokens.length - 1] = { type: "op", value: op };
      this.tapeParts[this.tapeParts.length - 1] = OP_SYMBOLS[op];
      return;
    }

    if (!lastTok || lastTok.type !== "rparen") {
      const val = Number(this.entry);
      if (Number.isNaN(val)) {
        this.error = "Syntax Error";
        return;
      }
      this.tokens.push({ type: "num", value: val });
      this.tapeParts.push(this.lastUnaryLabel || this.entry);
    }

    this.tokens.push({ type: "op", value: op });
    this.tapeParts.push(OP_SYMBOLS[op]);
    this.lastUnaryLabel = null;
    this.entryFresh = true;
    this.hasEntry = false;
  }

  applyUnary(fn) {
    this._clearErrorIfNeeded();
    try {
      const x = Number(this.entry);
      if (Number.isNaN(x)) throw new Error("Syntax Error");
      const toRad = (v) => (this.angleMode === "DEG" ? (v * Math.PI) / 180 : v);
      const fromRad = (v) => (this.angleMode === "DEG" ? (v * 180) / Math.PI : v);

      let res;
      let labelFn = fn;

      switch (fn) {
        case "sin":
          res = Math.sin(toRad(x));
          break;
        case "cos":
          res = Math.cos(toRad(x));
          break;
        case "tan": {
          if (this.angleMode === "DEG" && Math.abs(((x - 90) % 180 + 180) % 180) < 1e-12) {
            throw new Error("Undefined");
          }
          res = Math.tan(toRad(x));
          break;
        }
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

      const prevLabel = this.lastUnaryLabel || this.entry;
      if (this.justEvaluated) {
        this.tokens = [];
        this.tapeParts = [];
        this.justEvaluated = false;
      }
      // If immediately after ')', replace the closed-paren group with the unary result
      if (this.tokens.length && this.tokens[this.tokens.length - 1].type === "rparen") {
        let depth = 0;
        let startIdx = this.tokens.length - 1;
        for (let i = this.tokens.length - 1; i >= 0; i--) {
          if (this.tokens[i].type === "rparen") depth++;
          else if (this.tokens[i].type === "lparen") {
            depth--;
            if (depth === 0) {
              startIdx = i;
              break;
            }
          }
        }
        const subTape = this.tapeParts.slice(startIdx).join("");
        this.tokens = this.tokens.slice(0, startIdx);
        this.tapeParts = this.tapeParts.slice(0, startIdx);
        this.lastUnaryLabel = `${labelFn}(${subTape})`;
      } else {
        this.lastUnaryLabel = `${labelFn}(${prevLabel})`;
      }

      this.entry = formatCalcNumber(res);
      this.entryFresh = true;
      this.hasEntry = true;
    } catch (err) {
      this.error = err.message || "Error";
    }
  }

  evaluate() {
    if (this.error) return;
    try {
      const tokensCopy = [...this.tokens];
      const tapeCopy = [...this.tapeParts];
      const lastTok = tokensCopy[tokensCopy.length - 1];

      if (!lastTok || lastTok.type !== "rparen") {
        const val = Number(this.entry);
        if (Number.isNaN(val)) throw new Error("Syntax Error");
        tokensCopy.push({ type: "num", value: val });
        tapeCopy.push(this.lastUnaryLabel || this.entry);
      }

      const res = evaluateTokens(tokensCopy);
      this.entry = formatCalcNumber(res);
      this.tapeParts = [tapeCopy.join("") + " ="];
      this.tokens = [];
      this.lastUnaryLabel = null;
      this.entryFresh = true;
      this.justEvaluated = true;
    } catch (err) {
      this.error = err.message || "Error";
    }
  }

  memoryOp(op) {
    if (this.error && op !== "MC") return;
    const x = Number(this.entry);
    if (op === "MC") {
      this.memory = 0;
      this.hasMemory = false;
    } else if (op === "MR") {
      if (this.justEvaluated) this.clearAll();
      this.entry = formatCalcNumber(this.memory);
      this.entryFresh = true;
      this.lastUnaryLabel = null;
    } else if (op === "MS") {
      if (!Number.isNaN(x)) {
        this.memory = x;
        this.hasMemory = true;
        this.entryFresh = true;
      }
    } else if (op === "M+") {
      if (!Number.isNaN(x)) {
        this.memory += x;
        this.hasMemory = true;
        this.entryFresh = true;
      }
    } else if (op === "M-") {
      if (!Number.isNaN(x)) {
        this.memory -= x;
        this.hasMemory = true;
        this.entryFresh = true;
      }
    }
  }
}
