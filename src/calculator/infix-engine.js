/**
 * Standard natural-infix scientific calculator engine with recursive-descent parsing,
 * implicit multiplication, unary/postfix operators, and live expression preview.
 */

import { formatCalcNumber, applyUnaryMath, applyBinaryMath } from "./math.js";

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

export class StandardInfixEngine {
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
