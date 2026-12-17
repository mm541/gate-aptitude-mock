/**
 * Authentic GATE TCS iON–style postfix scientific calculator engine.
 */

import {
  PRECEDENCE,
  RIGHT_ASSOC,
  OP_SYMBOLS,
  formatCalcNumber,
  applyUnaryMath,
  applyBinaryMath,
} from "./math.js";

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

export class GatePostfixEngine {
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
