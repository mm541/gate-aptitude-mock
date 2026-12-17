/**
 * Shared math helpers, precedence table, formatting, and exact trig functions
 * used by both Standard (Infix) and GATE (Postfix) calculator engines.
 */

export const PRECEDENCE = {
  "+": 1,
  "-": 1,
  "*": 2,
  "/": 2,
  mod: 2,
  "^": 3,
  yroot: 3,
  logy: 3,
};

export const RIGHT_ASSOC = new Set(["^"]);

export const OP_SYMBOLS = {
  "+": " + ",
  "-": " − ",
  "*": " × ",
  "/": " ÷ ",
  mod: " mod ",
  "^": "^",
  yroot: " yroot ",
  logy: " logBase ",
};

export function factorial(n) {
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

export function applyUnaryMath(fn, x, angleMode) {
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

export function applyBinaryMath(a, op, b) {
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
