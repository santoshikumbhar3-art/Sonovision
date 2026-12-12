import assert from "node:assert/strict";

// Lightweight inline import via tsx-free ESM? We'll test the compiled or regex-equivalent,
// or better: run with node --experimental-strip-types (Node 22+)!
import { mathToSpeech } from "../src/lib/mathToSpeech.ts";

const CASES = [
  ["x^2", "x squared"],
  ["y^3", "y cubed"],
  ["2^n", "2 to the power of n"],
  ["x^{10}", "x to the power of 10"],
  ["x² + y² = r²", "x squared + y squared = r squared"],
  ["\\sqrt{x}", "square root of x"],
  ["sqrt(b^2 - 4ac)", "square root of b squared - four a c"],
  ["√9", "square root of 9"],
  ["\\frac{a}{b}", "a over b"],
  ["x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}", "x = -b plus or minus square root of b squared - four a c over two a"],
  ["a ± b", "a plus or minus b"],
  ["x ≤ 5", "x less than or equal to 5"],
  ["x \\geq 10", "x greater than or equal to 10"],
  ["a ≠ b", "a not equal to b"],
  ["π ≈ 3.14", "pi approximately equal to 3.14"],
  ["\\pi r^2", "pi r squared"],
  ["Σ x_i", "sum of x sub i"],
  ["∫ f(x) dx", "integral of f(x) dx"],
  ["θ = 90°", "theta = 90 degrees"],
  ["\\alpha + \\beta = \\gamma", "alpha + beta = gamma"],
  ["Δx", "Deltax"],
  ["10 Ω", "10 Omega"],
  ["x_1 + x_{2}", "x sub 1 + x sub 2"],
  ["dy/dx = 2x", "d y over d x = two x"],
  ["f'(x) = 3x^2", "f prime of x = three x squared"],
  ["9.8 m/s^2", "9.8 meters per second squared"],
  ["5 m/s", "5 meters per second"],
  ["60 km/h", "60 kilometers per hour"],
  ["$x^2 + 1$", "x squared + 1"],
  ["4ac", "four a c"],
  ["4 ac", "four a c"],
  ["2a", "two a"],
  ["3xy", "three x y"],
  ["2x + 5y", "two x + five y"],
];

let passed = 0;
for (const [input, expected] of CASES) {
  const actual = mathToSpeech(input);
  assert.equal(actual, expected, `Failed on "${input}": got "${actual}", expected "${expected}"`);
  passed++;
}

// Standalone digits 0-20 in math tree descriptions
const MATH_CASES = [
  ["0 + 1 = 2", "zero + one = two"],
  ["x equals 10", "x equals ten"],
  ["root is 20", "root is twenty"],
];
for (const [input, expected] of MATH_CASES) {
  const actual = mathToSpeech(input, true);
  assert.equal(actual, expected, `Failed math-digit on "${input}": got "${actual}", expected "${expected}"`);
  passed++;
}

console.log(`PASS: ${passed}/${CASES.length + MATH_CASES.length} mathToSpeech unit tests passed.`);
