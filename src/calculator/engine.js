/**
 * Dual-mode calculator facade coordinating Standard (Infix) and GATE (Postfix) engines
 * plus shared memory and angle mode.
 */

import { formatCalcNumber } from "./math.js";
import { GatePostfixEngine } from "./postfix-engine.js";
import { StandardInfixEngine } from "./infix-engine.js";

export { formatCalcNumber };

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
