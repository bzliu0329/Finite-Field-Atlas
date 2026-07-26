"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

type Poly = number[];
type Matrix = number[][];
type Point = {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  pinned: boolean;
};
type FieldModel = {
  p: number;
  r: number;
  size: number;
  modulus: Poly;
  add: (a: number, b: number) => number;
  mul: (a: number, b: number) => number;
  pow: (a: number, exponent: number) => number;
  vector: (a: number) => number[];
};

const COLORS = ["#ff6b35", "#42d6b8", "#f8c74e", "#a78bfa", "#39a9ff", "#f05db1"];
const OPERAND_COLORS = ["#ff4f9a", "#39d9ff", "#b8f34a", "#ff9f43", "#ec6cff", "#55efc4"];
const RESULT_COLOR = "#fff36a";
const MAX_VISIBLE_SUBFIELDS = 6;
const MAX_FIELD_SIZE = 2 ** 30;
const MAX_RENDERED_POINTS = 2 ** 16;

const BINARY_CONWAY_EXPONENTS: Record<number, number[]> = {
  1: [1, 0],
  2: [2, 1, 0],
  3: [3, 1, 0],
  4: [4, 1, 0],
  5: [5, 2, 0],
  6: [6, 4, 3, 1, 0],
  7: [7, 1, 0],
  8: [8, 4, 3, 2, 0],
  9: [9, 4, 0],
  10: [10, 6, 5, 3, 2, 1, 0],
  11: [11, 2, 0],
  12: [12, 7, 6, 5, 3, 1, 0],
  13: [13, 4, 3, 1, 0],
  14: [14, 7, 5, 3, 0],
  15: [15, 5, 4, 2, 0],
  16: [16, 5, 3, 2, 0],
  17: [17, 3, 0],
  18: [18, 12, 10, 1, 0],
  19: [19, 5, 2, 1, 0],
  20: [20, 10, 9, 7, 6, 5, 4, 1, 0],
  21: [21, 6, 5, 2, 0],
  22: [22, 12, 11, 10, 9, 8, 6, 5, 0],
  23: [23, 5, 0],
  24: [24, 16, 15, 14, 13, 10, 9, 7, 5, 3, 0],
  25: [25, 8, 6, 2, 0],
  26: [26, 14, 10, 8, 7, 6, 4, 1, 0],
  27: [27, 12, 10, 9, 7, 5, 3, 2, 0],
  28: [28, 13, 7, 6, 5, 2, 0],
  29: [29, 2, 0],
  30: [30, 17, 16, 13, 11, 7, 5, 3, 2, 1, 0],
};

const mod = (value: number, p: number) => ((value % p) + p) % p;

function trim(poly: Poly): Poly {
  const out = [...poly];
  while (out.length > 1 && out[out.length - 1] === 0) out.pop();
  return out;
}

function polySub(a: Poly, b: Poly, p: number): Poly {
  const n = Math.max(a.length, b.length);
  return trim(
    Array.from({ length: n }, (_, i) => mod((a[i] ?? 0) - (b[i] ?? 0), p)),
  );
}

function invMod(value: number, p: number): number {
  for (let candidate = 1; candidate < p; candidate += 1) {
    if ((value * candidate) % p === 1) return candidate;
  }
  throw new Error("Noninvertible coefficient");
}

function polyDivmod(a: Poly, b: Poly, p: number): [Poly, Poly] {
  let remainder = trim(a);
  const divisor = trim(b);
  const quotient = Array(Math.max(1, remainder.length - divisor.length + 1)).fill(0);
  const inverseLead = invMod(divisor[divisor.length - 1], p);
  while (remainder.length >= divisor.length && !(remainder.length === 1 && remainder[0] === 0)) {
    const shift = remainder.length - divisor.length;
    const coefficient = mod(remainder[remainder.length - 1] * inverseLead, p);
    quotient[shift] = coefficient;
    const subtractor = Array(shift).fill(0).concat(divisor.map((v) => mod(v * coefficient, p)));
    remainder = polySub(remainder, subtractor, p);
  }
  return [trim(quotient), trim(remainder)];
}

function polyGcd(a: Poly, b: Poly, p: number): Poly {
  let left = trim(a);
  let right = trim(b);
  while (!(right.length === 1 && right[0] === 0)) {
    const remainder = polyDivmod(left, right, p)[1];
    left = right;
    right = remainder;
  }
  const inverse = invMod(left[left.length - 1], p);
  return trim(left.map((v) => mod(v * inverse, p)));
}

function polyMulMod(a: Poly, b: Poly, modulus: Poly, p: number): Poly {
  const product = Array(a.length + b.length - 1).fill(0);
  a.forEach((left, i) =>
    b.forEach((right, j) => {
      product[i + j] = mod(product[i + j] + left * right, p);
    }),
  );
  return polyDivmod(product, modulus, p)[1];
}

function polyPowMod(base: Poly, exponent: number, modulus: Poly, p: number): Poly {
  let result: Poly = [1];
  let current = polyDivmod(base, modulus, p)[1];
  let power = exponent;
  while (power > 0) {
    if (power & 1) result = polyMulMod(result, current, modulus, p);
    current = polyMulMod(current, current, modulus, p);
    power = Math.floor(power / 2);
  }
  return trim(result);
}

function primeDivisors(number: number): number[] {
  const result: number[] = [];
  let remaining = number;
  for (let candidate = 2; candidate * candidate <= remaining; candidate += 1) {
    if (remaining % candidate === 0) {
      result.push(candidate);
      while (remaining % candidate === 0) remaining /= candidate;
    }
  }
  if (remaining > 1) result.push(remaining);
  return result;
}

function isIrreducible(candidate: Poly, p: number): boolean {
  const degree = candidate.length - 1;
  const x: Poly = [0, 1];
  for (const q of primeDivisors(degree)) {
    const test = polySub(polyPowMod(x, p ** (degree / q), candidate, p), x, p);
    if (polyGcd(candidate, test, p).length > 1) return false;
  }
  return polySub(polyPowMod(x, p ** degree, candidate, p), x, p).every((v) => v === 0);
}

function factorTuples(p: number, length: number): number[][] {
  const tuples: number[][] = [];
  const visit = (prefix: number[]) => {
    if (prefix.length === length) {
      tuples.push(prefix);
      return;
    }
    for (let value = 0; value < p; value += 1) visit([...prefix, value]);
  };
  visit([]);
  return tuples;
}

function conwayKey(coefficients: number[], p: number): number[] {
  const degree = coefficients.length;
  return [...coefficients].reverse().map((value, index) => {
    const coefficientDegree = degree - 1 - index;
    const signed = (degree - coefficientDegree) % 2 === 0 ? value : -value;
    return mod(signed, p);
  });
}

function lexCompare(left: number[], right: number[]): number {
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

const conwayCache = new Map<string, Poly>();

function integerPowMod(base: number, exponent: number, modulus: number): number {
  let result = 1;
  let current = mod(base, modulus);
  let power = exponent;
  while (power > 0) {
    if (power & 1) result = (result * current) % modulus;
    current = (current * current) % modulus;
    power = Math.floor(power / 2);
  }
  return result;
}

function makeField(p: number, r: number, modulus: Poly): FieldModel {
  const size = p ** r;
  const vector = (id: number) => {
    const coefficients = Array(r).fill(0);
    let value = id;
    for (let i = 0; i < r; i += 1) {
      coefficients[i] = value % p;
      value = Math.floor(value / p);
    }
    return coefficients;
  };
  const encode = (coefficients: number[]) =>
    coefficients.reduce((sum, coefficient, i) => sum + mod(coefficient, p) * p ** i, 0);
  const add = (a: number, b: number) =>
    encode(vector(a).map((coefficient, i) => coefficient + vector(b)[i]));
  const mul = (a: number, b: number) => {
    const left = vector(a);
    const right = vector(b);
    const product = Array(2 * r - 1).fill(0);
    left.forEach((x, i) =>
      right.forEach((y, j) => {
        product[i + j] = mod(product[i + j] + x * y, p);
      }),
    );
    for (let degree = product.length - 1; degree >= r; degree -= 1) {
      const coefficient = product[degree];
      if (!coefficient) continue;
      for (let j = 0; j < r; j += 1) {
        product[degree - r + j] = mod(
          product[degree - r + j] - coefficient * modulus[j],
          p,
        );
      }
    }
    return encode(product.slice(0, r));
  };
  const pow = (a: number, exponent: number) => {
    let result = 1;
    let base = a;
    let power = exponent;
    while (power > 0) {
      if (power & 1) result = mul(result, base);
      base = mul(base, base);
      power = Math.floor(power / 2);
    }
    return result;
  };
  return { p, r, size, modulus, add, mul, pow, vector };
}

function epsilonId(field: FieldModel): number {
  return field.r === 1 ? mod(-field.modulus[0], field.p) : field.p;
}

function conwayPolynomial(p: number, r: number): Poly {
  const key = `${p}:${r}`;
  const cached = conwayCache.get(key);
  if (cached) return cached;
  if (p === 2 && BINARY_CONWAY_EXPONENTS[r]) {
    const polynomial = Array(r + 1).fill(0);
    BINARY_CONWAY_EXPONENTS[r].forEach((degree) => {
      polynomial[degree] = 1;
    });
    conwayCache.set(key, polynomial);
    return polynomial;
  }
  if (r === 1) {
    const order = p - 1;
    const gamma = Array.from({ length: p - 1 }, (_, index) => index + 1).find(
      (candidate) =>
        primeDivisors(order).every(
          (q) => integerPowMod(candidate, order / q, p) !== 1,
        ),
    );
    if (gamma === undefined) throw new Error(`Could not find C_{${p},1}`);
    const polynomial = [mod(-gamma, p), 1];
    conwayCache.set(key, polynomial);
    return polynomial;
  }
  const maximalDivisors = primeDivisors(r).map((q) => r / q);
  const lower = new Map(maximalDivisors.map((d) => [d, conwayPolynomial(p, d)]));
  const candidates = factorTuples(p, r).sort((a, b) =>
    lexCompare(conwayKey(a, p), conwayKey(b, p)),
  );
  for (const lowerCoefficients of candidates) {
    const candidate = [...lowerCoefficients, 1];
    if (!isIrreducible(candidate, p)) continue;
    const field = makeField(p, r, candidate);
    const epsilon = epsilonId(field);
    const groupOrder = field.size - 1;
    if (primeDivisors(groupOrder).some((q) => field.pow(epsilon, groupOrder / q) === 1)) continue;
    let compatible = true;
    for (const [d, lowerPolynomial] of lower) {
      const gamma = field.pow(epsilon, groupOrder / (p ** d - 1));
      let value = 0;
      for (let i = lowerPolynomial.length - 1; i >= 0; i -= 1) {
        value = field.add(field.mul(value, gamma), lowerPolynomial[i]);
      }
      if (value !== 0) compatible = false;
    }
    if (compatible) {
      conwayCache.set(key, candidate);
      return candidate;
    }
  }
  throw new Error(`Could not find C_{${p},${r}}`);
}

function divisors(number: number): number[] {
  return Array.from({ length: number }, (_, i) => i + 1).filter((d) => number % d === 0);
}

function primeFactors(number: number): number[] {
  const factors: number[] = [];
  let remaining = number;
  for (let q = 2; q * q <= remaining; q += 1) {
    while (remaining % q === 0) {
      factors.push(q);
      remaining /= q;
    }
  }
  if (remaining > 1) factors.push(remaining);
  return factors;
}

function uniqueOrders(number: number): number[][] {
  const counts = new Map<number, number>();
  primeFactors(number).forEach((q) => counts.set(q, (counts.get(q) ?? 0) + 1));
  const length = primeFactors(number).length;
  const result: number[][] = [];
  const visit = (prefix: number[]) => {
    if (prefix.length === length) {
      result.push(prefix);
      return;
    }
    [...counts.keys()].sort((a, b) => a - b).forEach((q) => {
      const count = counts.get(q) ?? 0;
      if (count > 0) {
        counts.set(q, count - 1);
        visit([...prefix, q]);
        counts.set(q, count);
      }
    });
  };
  visit([]);
  return result.length ? result : [[]];
}

function chains(r: number): number[][] {
  return uniqueOrders(r).map((order) => {
    const ascending = [1];
    order.forEach((q) => ascending.push(ascending[ascending.length - 1] * q));
    return ascending.reverse();
  });
}

function chainBasis(field: FieldModel, chain: number[]) {
  const occurrences = new Map<number, number>();
  let exponents = [0];
  const factors: { q: number; qPower: number; exponent: number }[] = [];
  const ascending = [...chain].reverse();
  for (let i = 1; i < ascending.length; i += 1) {
    const q = ascending[i] / ascending[i - 1];
    const occurrence = (occurrences.get(q) ?? 0) + 1;
    occurrences.set(q, occurrence);
    const qPower = q ** occurrence;
    const exponent = (field.size - 1) / (field.p ** qPower - 1);
    exponents = Array.from({ length: q }, (_, j) => j * exponent)
      .flatMap((factorExponent) => exponents.map((old) => (old + factorExponent) % (field.size - 1)));
    factors.push({ q, qPower, exponent });
  }
  return { exponents, factors };
}

function symbolicChainFactors(p: number, r: number, chain: number[]) {
  const occurrences = new Map<number, number>();
  const ascending = [...chain].reverse();
  return ascending.slice(1).map((degree, index) => {
    const lowerDegree = ascending[index];
    const q = degree / lowerDegree;
    const occurrence = (occurrences.get(q) ?? 0) + 1;
    occurrences.set(q, occurrence);
    const qPower = q ** occurrence;
    return {
      degree,
      lowerDegree,
      q,
      qPower,
      exponent: subfieldGeneratorExponent(p, r, qPower),
    };
  });
}

function matMul(a: Matrix, b: Matrix, p: number): Matrix {
  return a.map((row) =>
    b[0].map((_, column) =>
      mod(row.reduce((sum, value, index) => sum + value * b[index][column], 0), p),
    ),
  );
}

function matAdd(a: Matrix, b: Matrix, p: number): Matrix {
  return a.map((row, i) => row.map((value, j) => mod(value + b[i][j], p)));
}

function matInv(matrix: Matrix, p: number): Matrix {
  const n = matrix.length;
  const augmented = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let column = 0; column < n; column += 1) {
    const pivot = augmented.findIndex((row, i) => i >= column && row[column] !== 0);
    if (pivot < 0) throw new Error("Basis matrix is singular");
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const scale = invMod(augmented[column][column], p);
    augmented[column] = augmented[column].map((v) => mod(v * scale, p));
    for (let row = 0; row < n; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      augmented[row] = augmented[row].map((v, j) => mod(v - factor * augmented[column][j], p));
    }
  }
  return augmented.map((row) => row.slice(n));
}

function matPow(matrix: Matrix, exponent: number, p: number): Matrix {
  const n = matrix.length;
  let result = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  );
  let base = matrix;
  let power = exponent;
  while (power > 0) {
    if (power & 1) result = matMul(result, base, p);
    base = matMul(base, base, p);
    power = Math.floor(power / 2);
  }
  return result;
}

function generatorMatrix(field: FieldModel, basisExponents: number[]): Matrix {
  const epsilon = epsilonId(field);
  const basis = basisExponents.map((exponent) => field.vector(field.pow(epsilon, exponent)));
  const change = Array.from({ length: field.r }, (_, row) => basis.map((column) => column[row]));
  const powerMatrix = Array.from({ length: field.r }, (_, row) =>
    Array.from({ length: field.r }, (_, column) =>
      field.vector(field.mul(epsilon, field.p ** column))[row],
    ),
  );
  return matMul(matMul(matInv(change, field.p), powerMatrix, field.p), change, field.p);
}

function multiplicationMatrix(
  field: FieldModel,
  element: number,
  basisElements: number[],
): Matrix {
  const change = Array.from(
    { length: field.r },
    (_, row) => basisElements.map((basisElement) => field.vector(basisElement)[row]),
  );
  const products = Array.from(
    { length: field.r },
    (_, row) =>
      basisElements.map(
        (basisElement) => field.vector(field.mul(element, basisElement))[row],
      ),
  );
  return matMul(matInv(change, field.p), products, field.p);
}

function blockDiagonalLatex(blockName: string, repeats: number): string {
  const columns = Array(repeats).fill("c").join("|");
  return `\\left[\\begin{array}{${columns}}${Array.from(
    { length: repeats },
    (_, row) =>
      Array.from({ length: repeats }, (_, column) => (row === column ? blockName : "0")).join("&"),
  ).join("\\\\\\hline ")}\\end{array}\\right]`;
}

function partitionedMatrixLatex(matrix: Matrix, blockSize?: number): string {
  if (!blockSize || blockSize >= matrix.length) return matrixLatex(matrix);
  const columns = Array.from(
    { length: matrix.length },
    (_, column) => `${column > 0 && column % blockSize === 0 ? "|" : ""}c`,
  ).join("");
  const rows = matrix.map((row) => row.join("&"));
  const body = rows
    .map((row, index) => {
      if (index === rows.length - 1) return row;
      return `${row}\\\\${(index + 1) % blockSize === 0 ? "\\hline " : ""}`;
    })
    .join("");
  return `\\left[\\begin{array}{${columns}}${body}\\end{array}\\right]`;
}

function polyLatex(poly: Poly): string {
  const terms = poly
    .map((coefficient, degree) => ({ coefficient, degree }))
    .filter(({ coefficient }) => coefficient !== 0)
    .map(({ coefficient, degree }) => {
      const c = coefficient === 1 && degree > 0 ? "" : `${coefficient}`;
      if (degree === 0) return c;
      if (degree === 1) return `${c}x`;
      return `${c}x^{${degree}}`;
    });
  return terms.reverse().join("+") || "0";
}

function polyValueLatex(poly: Poly, variable: string): string {
  const terms = poly
    .map((coefficient, degree) => ({ coefficient, degree }))
    .filter(({ coefficient }) => coefficient !== 0)
    .map(({ coefficient, degree }) => {
      const c = coefficient === 1 && degree > 0 ? "" : `${coefficient}`;
      if (degree === 0) return c;
      if (degree === 1) return `${c}${variable}`;
      return `${c}${variable}^{${degree}}`;
    });
  return terms.reverse().join("+") || "0";
}

const discreteLogCache = new WeakMap<FieldModel, Map<number, number | null>>();

function discreteLog(field: FieldModel, element: number): number | null {
  if (element === 0) return null;
  let cache = discreteLogCache.get(field);
  if (!cache) {
    cache = new Map();
    discreteLogCache.set(field, cache);
  }
  if (cache.has(element)) return cache.get(element) ?? null;
  const epsilon = epsilonId(field);
  const order = field.size - 1;
  if (order === 1) return 0;
  const step = Math.ceil(Math.sqrt(order));
  const babySteps = new Map<number, number>();
  let baby = 1;
  for (let exponent = 0; exponent < step; exponent += 1) {
    if (!babySteps.has(baby)) babySteps.set(baby, exponent);
    baby = field.mul(baby, epsilon);
  }
  const giantFactor = field.pow(epsilon, mod(order - (step % order), order));
  let giant = element;
  for (let giantIndex = 0; giantIndex <= step; giantIndex += 1) {
    const babyIndex = babySteps.get(giant);
    if (babyIndex !== undefined) {
      const exponent = mod(giantIndex * step + babyIndex, order);
      cache.set(element, exponent);
      return exponent;
    }
    giant = field.mul(giant, giantFactor);
  }
  cache.set(element, null);
  return null;
}

function subfieldCoordinates(field: FieldModel, d: number, element: number): Poly | null {
  if (field.pow(element, field.p ** d) !== element) return null;
  if (d === field.r) return field.vector(element);
  const alpha = field.pow(epsilonId(field), (field.size - 1) / (field.p ** d - 1));
  const powers = Array.from({ length: d }, (_, degree) => field.pow(alpha, degree));
  for (let encoded = 0; encoded < field.p ** d; encoded += 1) {
    let remaining = encoded;
    let value = 0;
    const coefficients = Array(d).fill(0);
    for (let degree = 0; degree < d; degree += 1) {
      coefficients[degree] = remaining % field.p;
      remaining = Math.floor(remaining / field.p);
      if (coefficients[degree]) {
        value = field.add(
          value,
          field.mul(coefficients[degree], powers[degree]),
        );
      }
    }
    if (value === element) return coefficients;
  }
  return null;
}

function embeddedSubfieldElement(field: FieldModel, d: number, encoded: number): number {
  const alpha = field.pow(epsilonId(field), (field.size - 1) / (field.p ** d - 1));
  let remaining = encoded;
  let value = 0;
  let power = 1;
  for (let degree = 0; degree < d; degree += 1) {
    const coefficient = remaining % field.p;
    remaining = Math.floor(remaining / field.p);
    if (coefficient) value = field.add(value, field.mul(coefficient, power));
    power = field.mul(power, alpha);
  }
  return value;
}

function sampledFieldElements(field: FieldModel, active: number[]): number[] {
  if (field.size <= MAX_RENDERED_POINTS) {
    return Array.from({ length: field.size }, (_, id) => id);
  }
  const sample = new Set<number>([0, 1, epsilonId(field)]);
  const perSubfield = active.length
    ? Math.max(64, Math.floor((MAX_RENDERED_POINTS * 0.62) / active.length))
    : 0;
  active.forEach((d) => {
    const subfieldSize = field.p ** d;
    const count = Math.min(subfieldSize, perSubfield);
    for (let index = 0; index < count; index += 1) {
      const encoded = Math.floor((index * subfieldSize) / count);
      sample.add(embeddedSubfieldElement(field, d, encoded));
    }
  });
  for (let index = 0; index < MAX_RENDERED_POINTS && sample.size < MAX_RENDERED_POINTS; index += 1) {
    sample.add(Math.floor((index * field.size) / MAX_RENDERED_POINTS));
  }
  for (let index = 0; index < MAX_RENDERED_POINTS * 4 && sample.size < MAX_RENDERED_POINTS; index += 1) {
    sample.add((index * 104729) % field.size);
  }
  return [...sample].slice(0, MAX_RENDERED_POINTS);
}

function matrixLatex(matrix: Matrix): string {
  return `\\begin{bmatrix}${matrix.map((row) => row.join("&")).join("\\\\")}\\end{bmatrix}`;
}

function MathTex({ children, block = false }: { children: string; block?: boolean }) {
  return (
    <span
      className={block ? "math-block" : "math-inline"}
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(children, { displayMode: block, throwOnError: false }),
      }}
    />
  );
}

function SubfieldLattice({
  p,
  r,
  fieldChains,
  chainIndex,
  onSelectChain,
}: {
  p: number;
  r: number;
  fieldChains: number[][];
  chainIndex: number;
  onSelectChain: (index: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const degrees = useMemo(() => divisors(r), [r]);
  const maxLevel = Math.max(...degrees.map((d) => primeFactors(d).length), 1);
  const widestLevel = Math.max(
    ...Array.from({ length: maxLevel + 1 }, (_, level) =>
      degrees.filter((d) => primeFactors(d).length === level).length,
    ),
    1,
  );
  const latticeHeight = Math.max(270, 145 + maxLevel * 112 + Math.max(0, widestLevel - 3) * 18);
  const positions = useMemo(() => {
    const byLevel = new Map<number, number[]>();
    degrees.forEach((d) => {
      const level = primeFactors(d).length;
      byLevel.set(level, [...(byLevel.get(level) ?? []), d]);
    });
    const result = new Map<number, { x: number; y: number }>();
    byLevel.forEach((levelDegrees, level) => {
      levelDegrees.sort((a, b) => b - a).forEach((d, index) => {
        const x =
          levelDegrees.length === 1
            ? 0.5
            : 0.17 + (index * 0.66) / (levelDegrees.length - 1);
        const y = 0.88 - (level * 0.76) / maxLevel;
        result.set(d, { x, y });
      });
    });
    return result;
  }, [degrees, maxLevel]);
  const edges = useMemo(
    () =>
      degrees.flatMap((lower) =>
        degrees
          .filter(
            (upper) =>
              upper > lower &&
              upper % lower === 0 &&
              primeDivisors(upper / lower).includes(upper / lower),
          )
          .map((upper) => ({ lower, upper, degree: upper / lower })),
      ),
    [degrees],
  );
  const selectedChain = fieldChains[Math.min(chainIndex, fieldChains.length - 1)];
  const selectedEdges = new Set(
    selectedChain.slice(0, -1).map((upper, index) => `${upper}:${selectedChain[index + 1]}`),
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * ratio));
      canvas.height = Math.max(1, Math.floor(rect.height * ratio));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      edges.forEach(({ lower, upper }) => {
        const from = positions.get(upper)!;
        const to = positions.get(lower)!;
        const selected = selectedEdges.has(`${upper}:${lower}`);
        context.beginPath();
        context.moveTo(from.x * rect.width, from.y * rect.height);
        context.lineTo(to.x * rect.width, to.y * rect.height);
        context.strokeStyle = selected ? "#0f5f4d" : "#899891";
        context.lineWidth = selected ? 3 : 1.35;
        context.stroke();
      });
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [edges, positions, selectedEdges]);

  const selectThroughNode = (degree: number) => {
    const candidates = fieldChains
      .map((chain, index) => ({ chain, index }))
      .filter(({ chain }) => chain.includes(degree));
    if (!candidates.length) return;
    if (selectedChain.includes(degree) && candidates.length > 1) {
      const currentPosition = candidates.findIndex(({ index }) => index === chainIndex);
      onSelectChain(candidates[(currentPosition + 1) % candidates.length].index);
      return;
    }
    candidates.sort((left, right) => {
      const leftScore = left.chain.filter((d) => selectedChain.includes(d)).length;
      const rightScore = right.chain.filter((d) => selectedChain.includes(d)).length;
      return rightScore - leftScore || left.index - right.index;
    });
    onSelectChain(candidates[0].index);
  };

  return (
    <div
      className="subfield-lattice"
      role="group"
      aria-label="Clickable subfield lattice"
      style={{ height: `${latticeHeight}px` }}
    >
      <canvas ref={canvasRef} className="lattice-lines" aria-hidden="true" />
      {edges.map(({ lower, upper, degree }) => {
        if (!selectedEdges.has(`${upper}:${lower}`)) return null;
        const from = positions.get(upper)!;
        const to = positions.get(lower)!;
        return (
          <span
            className="lattice-edge-label active"
            key={`${upper}-${lower}`}
            style={{
              left: `${((from.x + to.x) / 2) * 100}%`,
              top: `${((from.y + to.y) / 2) * 100}%`,
            }}
          >
            {degree}
          </span>
        );
      })}
      {degrees.map((degree) => {
        const position = positions.get(degree)!;
        return (
          <button
            key={degree}
            className={selectedChain.includes(degree) ? "lattice-node active" : "lattice-node"}
            style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%` }}
            aria-pressed={selectedChain.includes(degree)}
            onClick={() => selectThroughNode(degree)}
          >
            <MathTex>{`\\mathbb F_{${p}^{${degree}}}`}</MathTex>
          </button>
        );
      })}
    </div>
  );
}

function parseResidueClassInput(input: string, field: FieldModel) {
  const tokens = input.trim().split(/[\s,]+/).filter(Boolean);
  if (!tokens.length) return { error: "Enter at least one coefficient." };
  if (tokens.length > field.r) {
    return { error: `Enter at most ${field.r} coefficients, from constant term upward.` };
  }
  const coefficients = tokens.map(Number);
  if (
    coefficients.some(
      (coefficient) =>
        !Number.isInteger(coefficient) || coefficient < 0 || coefficient >= field.p,
    )
  ) {
    return { error: `Every coefficient must be an integer from 0 through ${field.p - 1}.` };
  }
  const padded = [...coefficients, ...Array(field.r - coefficients.length).fill(0)];
  return {
    error: "",
    coefficients: padded,
    value: padded.reduce(
      (encoded, coefficient, degree) => encoded + coefficient * field.p ** degree,
      0,
    ),
  };
}

function ResidueClassComputation({ field }: { field: FieldModel }) {
  const [elementCount, setElementCount] = useState<1 | 2>(2);
  const [firstInput, setFirstInput] = useState("1");
  const [secondInput, setSecondInput] = useState(field.r > 1 ? "0,1" : "1");
  const [binaryOperation, setBinaryOperation] = useState<"add" | "multiply">("add");

  useEffect(() => {
    setFirstInput("1");
    setSecondInput(field.r > 1 ? "0,1" : "1");
  }, [field]);

  const computation = useMemo(() => {
    const first = parseResidueClassInput(firstInput, field);
    if (first.error) return { error: first.error };
    const second =
      elementCount === 2 ? parseResidueClassInput(secondInput, field) : null;
    if (second?.error) return { error: second.error };
    if (elementCount === 1 && first.value === 0) {
      return { error: "The zero equivalence class has no multiplicative inverse." };
    }

    const result =
      elementCount === 1
        ? field.pow(first.value!, field.size - 2)
        : binaryOperation === "add"
          ? field.add(first.value!, second!.value!)
          : field.mul(first.value!, second!.value!);
    const ambientBasis = Array.from({ length: field.r }, (_, degree) => field.p ** degree);
    const firstMatrix = multiplicationMatrix(field, first.value!, ambientBasis);
    const secondMatrix =
      elementCount === 2
        ? multiplicationMatrix(field, second!.value!, ambientBasis)
        : null;
    const resultMatrix = multiplicationMatrix(field, result, ambientBasis);
    const memberships = (value: number) =>
      divisors(field.r).filter((d) => field.pow(value, field.p ** d) === value);

    return {
      error: "",
      first,
      second,
      result,
      firstMatrix,
      secondMatrix,
      resultMatrix,
      firstMemberships: memberships(first.value!),
      secondMemberships: second ? memberships(second.value!) : [],
      resultMemberships: memberships(result),
    };
  }, [binaryOperation, elementCount, field, firstInput, secondInput]);

  const operationSymbol = binaryOperation === "add" ? "+" : "\\cdot";
  const resultLabel =
    elementCount === 1
      ? "\\alpha_1^{-1}"
      : binaryOperation === "add"
        ? "\\alpha_1+\\alpha_2"
        : "\\alpha_1\\alpha_2";
  const fieldList = (degrees: number[]) =>
    degrees.map((d) => `\\mathbb F_{${field.p}^{${d}}}`).join(",\\ ");

  return (
    <section className="residue-computation">
      <div className="explicit-heading">
        <div>
          <p className="kicker">Ambient equivalence classes</p>
          <h2>Compute using polynomial representatives</h2>
        </div>
        <p>
          Enter coefficients in ascending order:{" "}
          <MathTex>{`c_0,c_1,\\ldots,c_{${field.r - 1}}`}</MathTex> represents{" "}
          <MathTex>{`[c_0+c_1\\epsilon+\\cdots+c_{${field.r - 1}}\\epsilon^{${field.r - 1}}]`}</MathTex>.
          Coefficients lie in <MathTex>{`\\mathbb F_{${field.p}}`}</MathTex>.
        </p>
      </div>

      <div className="residue-mode-row">
        <span>Number of elements</span>
        <div className="explicit-operation" aria-label="Number of equivalence classes">
          <button className={elementCount === 1 ? "active" : ""} onClick={() => setElementCount(1)}>
            One
          </button>
          <button className={elementCount === 2 ? "active" : ""} onClick={() => setElementCount(2)}>
            Two
          </button>
        </div>
        <span className="residue-action">
          {elementCount === 1 ? "Available operation: inverse" : "Available operations: add or multiply"}
        </span>
      </div>

      <div className={`explicit-controls residue-controls ${elementCount === 1 ? "one-element" : ""}`}>
        <label>
          <MathTex>\alpha_1</MathTex> coefficients
          <input
            type="text"
            value={firstInput}
            onChange={(event) => setFirstInput(event.target.value)}
            placeholder="1,0,1"
          />
        </label>
        {elementCount === 2 && (
          <label>
            <MathTex>\alpha_2</MathTex> coefficients
            <input
              type="text"
              value={secondInput}
              onChange={(event) => setSecondInput(event.target.value)}
              placeholder="0,1"
            />
          </label>
        )}
        {elementCount === 2 && (
          <div className="explicit-operation" aria-label="Choose equivalence-class operation">
            <button
              className={binaryOperation === "add" ? "active" : ""}
              onClick={() => setBinaryOperation("add")}
            >
              Add
            </button>
            <button
              className={binaryOperation === "multiply" ? "active" : ""}
              onClick={() => setBinaryOperation("multiply")}
            >
              Multiply
            </button>
          </div>
        )}
      </div>

      {computation.error ? (
        <p className="explicit-error">{computation.error}</p>
      ) : (
        <div className="residue-results">
          <MathTex block>
            {`\\alpha_1=[${polyValueLatex(computation.first!.coefficients!, "\\epsilon")}]
            \\in\\mathbb F_{${field.p}}[\\epsilon]/(C_{${field.p},${field.r}})`}
          </MathTex>
          {elementCount === 2 && (
            <MathTex block>
              {`\\alpha_2=[${polyValueLatex(computation.second!.coefficients!, "\\epsilon")}]
              \\in\\mathbb F_{${field.p}}[\\epsilon]/(C_{${field.p},${field.r}})`}
            </MathTex>
          )}
          <MathTex block>
            {`${resultLabel}=[${polyValueLatex(field.vector(computation.result!), "\\epsilon")}]`}
          </MathTex>

          <div className="membership-grid residue-memberships">
            <div>
              <p><MathTex>\alpha_1</MathTex> lies in</p>
              <MathTex block>{fieldList(computation.firstMemberships!)}</MathTex>
            </div>
            {elementCount === 2 && (
              <div>
                <p><MathTex>\alpha_2</MathTex> lies in</p>
                <MathTex block>{fieldList(computation.secondMemberships!)}</MathTex>
              </div>
            )}
            <div>
              <p><MathTex>{resultLabel}</MathTex> lies in</p>
              <MathTex block>{fieldList(computation.resultMemberships!)}</MathTex>
            </div>
          </div>

          <p className="formula-label">The same computation as ambient multiplication matrices</p>
          <MathTex block>
            {`\\mathcal P_{${field.r}}=(${Array.from(
              { length: field.r },
              (_, power) => (power === 0 ? "1" : power === 1 ? "\\epsilon" : `\\epsilon^{${power}}`),
            ).join(",")})`}
          </MathTex>
          <div className="matrix-equation">
            {elementCount === 1 ? (
              <MathTex block>
                {`\\underbrace{${matrixLatex(computation.firstMatrix!)}}_{[\\phi_{\\alpha_1}]_{\\mathcal P_{${field.r}}}}^{-1}
                =\\underbrace{${matrixLatex(computation.resultMatrix!)}}_{[\\phi_{\\alpha_1^{-1}}]_{\\mathcal P_{${field.r}}}}`}
              </MathTex>
            ) : (
              <MathTex block>
                {`\\underbrace{${matrixLatex(computation.firstMatrix!)}}_{[\\phi_{\\alpha_1}]_{\\mathcal P_{${field.r}}}}
                ${operationSymbol}
                \\underbrace{${matrixLatex(computation.secondMatrix!)}}_{[\\phi_{\\alpha_2}]_{\\mathcal P_{${field.r}}}}
                =\\underbrace{${matrixLatex(computation.resultMatrix!)}}_{[\\phi_{${resultLabel}}]_{\\mathcal P_{${field.r}}}}`}
              </MathTex>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function ExplicitComputation({ field }: { field: FieldModel }) {
  const maximumExponent = field.size - 1;
  const [leftInput, setLeftInput] = useState("1");
  const [rightInput, setRightInput] = useState("2");
  const [operation, setOperation] = useState<"add" | "multiply">("add");

  useEffect(() => {
    setLeftInput("1");
    setRightInput("2");
  }, [field]);

  const computation = useMemo(() => {
    const rawLeft = Number(leftInput);
    const rawRight = Number(rightInput);
    if (
      !Number.isInteger(rawLeft) ||
      !Number.isInteger(rawRight) ||
      rawLeft < 0 ||
      rawRight < 0 ||
      rawLeft > maximumExponent ||
      rawRight > maximumExponent
    ) {
      return { error: `Enter integers from 0 through ${maximumExponent.toLocaleString()}.` };
    }
    const order = field.size - 1;
    const leftExponent = order === 1 ? 0 : rawLeft % order;
    const rightExponent = order === 1 ? 0 : rawRight % order;
    const epsilon = epsilonId(field);
    const left = field.pow(epsilon, leftExponent);
    const right = field.pow(epsilon, rightExponent);
    const result =
      operation === "add" ? field.add(left, right) : field.mul(left, right);
    const resultExponent = discreteLog(field, result);
    const allDegrees = divisors(field.r);
    const leftMemberships = allDegrees.filter(
      (d) => field.pow(left, field.p ** d) === left,
    );
    const rightMemberships = allDegrees.filter(
      (d) => field.pow(right, field.p ** d) === right,
    );
    const commonDegrees = leftMemberships.filter(
      (d) => d < field.r && rightMemberships.includes(d),
    );
    const ambientBasis = Array.from({ length: field.r }, (_, degree) => field.p ** degree);
    const ambientLeftMatrix = multiplicationMatrix(field, left, ambientBasis);
    const ambientRightMatrix = multiplicationMatrix(field, right, ambientBasis);
    const ambientResultMatrix =
      operation === "add"
        ? matAdd(ambientLeftMatrix, ambientRightMatrix, field.p)
        : matMul(ambientLeftMatrix, ambientRightMatrix, field.p);

    const interpretations = commonDegrees.map((d) => {
      const factor = (field.size - 1) / (field.p ** d - 1);
      const lowerField = makeField(field.p, d, conwayPolynomial(field.p, d));
      const lowerEpsilon = epsilonId(lowerField);
      const leftPower = leftExponent / factor;
      const rightPower = rightExponent / factor;
      const leftLower = lowerField.pow(lowerEpsilon, leftPower);
      const rightLower = lowerField.pow(lowerEpsilon, rightPower);
      const resultLower =
        operation === "add"
          ? lowerField.add(leftLower, rightLower)
          : lowerField.mul(leftLower, rightLower);
      const lowerBasis = Array.from({ length: d }, (_, degree) => field.p ** degree);
      const leftBlock = multiplicationMatrix(lowerField, leftLower, lowerBasis);
      const rightBlock = multiplicationMatrix(lowerField, rightLower, lowerBasis);
      const resultBlock =
        operation === "add"
          ? matAdd(leftBlock, rightBlock, field.p)
          : matMul(leftBlock, rightBlock, field.p);
      const repeats = field.r / d;
      const adaptedChain = chains(field.r).find((chain) => chain.includes(d))!;
      const adaptedChainBasis = chainBasis(field, adaptedChain);
      const outerExponents = Array.from(
        { length: repeats },
        (_, index) => adaptedChainBasis.exponents[index * d],
      );
      const bestAmbientBasisExponents = outerExponents.flatMap((outerExponent) =>
        Array.from(
          { length: d },
          (_, inner) => (outerExponent + inner * factor) % order,
        ),
      );
      const bestAmbientBasis = bestAmbientBasisExponents.map((exponent) =>
        field.pow(epsilon, exponent),
      );
      const ambientLeft = multiplicationMatrix(field, left, bestAmbientBasis);
      const ambientRight = multiplicationMatrix(field, right, bestAmbientBasis);
      const ambientResult =
        operation === "add"
          ? matAdd(ambientLeft, ambientRight, field.p)
          : matMul(ambientLeft, ambientRight, field.p);
      return {
        d,
        factor,
        leftPower,
        rightPower,
        lowerField,
        leftCoordinates: lowerField.vector(leftLower),
        rightCoordinates: lowerField.vector(rightLower),
        resultCoordinates: lowerField.vector(resultLower),
        resultPower: discreteLog(lowerField, resultLower),
        repeats,
        adaptedChain,
        outerExponents,
        bestAmbientBasisExponents,
        generatorBlock: multiplicationMatrix(lowerField, lowerEpsilon, lowerBasis),
        leftBlock,
        rightBlock,
        resultBlock,
        ambientLeft,
        ambientRight,
        ambientResult,
      };
    });

    return {
      error: "",
      leftExponent,
      rightExponent,
      left,
      right,
      result,
      resultExponent,
      leftMemberships,
      rightMemberships,
      interpretations,
      ambientLeftMatrix,
      ambientRightMatrix,
      ambientResultMatrix,
    };
  }, [field, leftInput, rightInput, operation, maximumExponent]);

  const operationSymbol = operation === "add" ? "+" : "\\cdot";
  const matrixOperationSymbol = operation === "add" ? "+" : "\\cdot";
  const operationNoun = operation === "add" ? "addition" : "multiplication";
  const resultSubscript = operation === "add" ? "\\alpha_1+\\alpha_2" : "\\alpha_1\\alpha_2";
  const fieldList = (degrees: number[]) =>
    degrees.map((d) => `\\mathbb F_{${field.p}^{${d}}}`).join(",\\ ");

  return (
    <section className="explicit-computation">
      <div className="explicit-heading">
        <div>
          <p className="kicker">Explicit computation</p>
          <h2>Add or multiply two powers of <MathTex>\epsilon</MathTex></h2>
        </div>
        <p>
          Inputs are exponents. The endpoint {maximumExponent.toLocaleString()} represents
          the same nonzero element as exponent 0; the element 0 is not a power of
          <MathTex>\epsilon</MathTex>.
        </p>
      </div>
      <div className="explicit-controls">
        <label>
          First exponent
          <span><MathTex>\alpha_1=\epsilon^a</MathTex></span>
          <input
            type="number"
            min={0}
            max={maximumExponent}
            value={leftInput}
            onChange={(event) => setLeftInput(event.target.value)}
          />
        </label>
        <label>
          Second exponent
          <span><MathTex>\alpha_2=\epsilon^b</MathTex></span>
          <input
            type="number"
            min={0}
            max={maximumExponent}
            value={rightInput}
            onChange={(event) => setRightInput(event.target.value)}
          />
        </label>
        <div className="explicit-operation" aria-label="Choose operation">
          <button
            className={operation === "add" ? "active" : ""}
            onClick={() => setOperation("add")}
          >
            Add
          </button>
          <button
            className={operation === "multiply" ? "active" : ""}
            onClick={() => setOperation("multiply")}
          >
            Multiply
          </button>
        </div>
      </div>

      {computation.error ? (
        <p className="explicit-error">{computation.error}</p>
      ) : (
        <div className="explicit-results">
          <div className="membership-grid">
            <div>
              <MathTex block>{`\\alpha_1=\\epsilon^{${computation.leftExponent}}`}</MathTex>
              <p>lies in</p>
              <MathTex block>{fieldList(computation.leftMemberships!)}</MathTex>
            </div>
            <div>
              <MathTex block>{`\\alpha_2=\\epsilon^{${computation.rightExponent}}`}</MathTex>
              <p>lies in</p>
              <MathTex block>{fieldList(computation.rightMemberships!)}</MathTex>
            </div>
          </div>

          <details open>
            <summary>Ambient-field computation</summary>
            <div className="detail-body computation-detail">
              <MathTex block>
                {`\\alpha_1${operationSymbol}\\alpha_2
                =\\epsilon^{${computation.leftExponent}}${operationSymbol}
                \\epsilon^{${computation.rightExponent}}
                =${computation.result === 0 ? "0" : `\\epsilon^{${computation.resultExponent}}`}`}
              </MathTex>
              <MathTex block>
                {`[${polyValueLatex(field.vector(computation.left!), "\\epsilon")}]
                ${operationSymbol}
                [${polyValueLatex(field.vector(computation.right!), "\\epsilon")}]
                =[${polyValueLatex(field.vector(computation.result!), "\\epsilon")}]
                \\pmod{C_{${field.p},${field.r}}}`}
              </MathTex>
              <p className="formula-label">The same operation as matrices in the ambient power basis</p>
              <p>
                This section regards elements in the finite field{" "}
                <MathTex>{`\\mathbb F_{${field.p}^{${field.r}}}`}</MathTex> as linear
                transformations defined by the map{" "}
                <MathTex>{`\\phi_\\alpha(x)=\\alpha\\cdot x`}</MathTex>, and the following
                are their matrices in the ambient power basis.
              </p>
              <MathTex block>
                {`\\mathcal P_{${field.r}}=
                (${Array.from({ length: field.r }, (_, power) =>
                  power === 0 ? "1" : power === 1 ? "\\epsilon" : `\\epsilon^{${power}}`,
                ).join(",")})`}
              </MathTex>
              <div className="matrix-equation">
                <MathTex block>
                  {`\\underbrace{${matrixLatex(computation.ambientLeftMatrix!)}}_{
                  {\\Large [\\phi_{\\alpha_1}]_{\\mathcal P_{${field.r}}}}}
                  ${matrixOperationSymbol}
                  \\underbrace{${matrixLatex(computation.ambientRightMatrix!)}}_{
                  {\\Large [\\phi_{\\alpha_2}]_{\\mathcal P_{${field.r}}}}}
                  =
                  \\underbrace{${matrixLatex(computation.ambientResultMatrix!)}}_{
                  {\\Large [\\phi_{${resultSubscript}}]_{\\mathcal P_{${field.r}}}}}`}
                </MathTex>
              </div>
            </div>
          </details>

          {computation.interpretations!.map((view) => (
            <details key={view.d}>
              <summary>
                Interpretation of the {operationNoun} as happening inside{" "}
                <MathTex>{`\\mathbb F_{${field.p}^{${view.d}}}`}</MathTex>
              </summary>
              <div className="detail-body computation-detail">
                <MathTex block>
                  {`\\omega_{${view.d}}=\\epsilon^{${view.factor}},\\qquad
                  \\alpha_1=\\epsilon^{${computation.leftExponent}}=\\omega_{${view.d}}^{${view.leftPower}},
                  \\quad
                  \\alpha_2=\\epsilon^{${computation.rightExponent}}=\\omega_{${view.d}}^{${view.rightPower}}`}
                </MathTex>
                <MathTex block>
                  {`[${polyValueLatex(view.leftCoordinates, `\\omega_{${view.d}}`)}]
                  ${operationSymbol}
                  [${polyValueLatex(view.rightCoordinates, `\\omega_{${view.d}}`)}]
                  =[${polyValueLatex(view.resultCoordinates, `\\omega_{${view.d}}`)}]
                  ${view.resultPower === null ? "" : `=\\omega_{${view.d}}^{${view.resultPower}}`}
                  \\pmod{C_{${field.p},${view.d}}}`}
                </MathTex>
                <p className="formula-label">
                  Matrix operation in the Conway power basis of the subfield
                </p>
                <MathTex block>
                  {`\\mathcal B_{${view.d}}=[${Array.from(
                    { length: view.d },
                    (_, power) =>
                      power === 0
                        ? "1"
                        : power === 1
                          ? `\\omega_{${view.d}}`
                          : `\\omega_{${view.d}}^{${power}}`,
                  ).join(",")}]`}
                </MathTex>
                <div className="matrix-equation">
                  <MathTex block>
                    {`${matrixLatex(view.leftBlock)}
                    ${matrixOperationSymbol}
                    ${matrixLatex(view.rightBlock)}
                    =${matrixLatex(view.resultBlock)}`}
                  </MathTex>
                </div>
                <details>
                  <summary>
                    Expanded block matrices in a subfield-adapted ambient basis
                  </summary>
                  <p className="formula-label">Selected subfield chain</p>
                  <MathTex block>
                    {view.adaptedChain
                      .map((degree) => `\\mathbb F_{${field.p}^{${degree}}}`)
                      .join("\\supset")}
                  </MathTex>
                  <p className="formula-label">Ambient field as copies of the subfield</p>
                  <MathTex block>
                    {`\\mathbb F_{${field.p}^{${field.r}}}
                    =${view.outerExponents
                      .map(
                        (exponent) =>
                          `${exponent === 0 ? "" : `\\epsilon^{${exponent}}`}\\mathbb F_{${field.p}^{${view.d}}}`,
                      )
                      .join("\\oplus")}`}
                  </MathTex>
                  <p className="formula-label">Subfield-adapted ambient basis</p>
                  <MathTex block>
                    {`\\mathcal E_{${view.d}}=[${view.outerExponents
                      .flatMap((outerExponent) =>
                        Array.from({ length: view.d }, (_, inner) => {
                          const outer =
                            outerExponent === 0 ? "" : `\\epsilon^{${outerExponent}}`;
                          const innerFactor =
                            inner === 0
                              ? ""
                              : inner === 1
                                ? `\\omega_{${view.d}}`
                                : `\\omega_{${view.d}}^{${inner}}`;
                          return outer || innerFactor
                            ? `${outer}${outer && innerFactor ? "" : ""}${innerFactor}`
                            : "1";
                        }),
                      )
                      .join(",")}]`}
                  </MathTex>
                  <p>
                    The first {view.d} entries are exactly the Conway power basis of the subfield;
                    every following group is another scalar multiple of that same basis.
                  </p>
                  <p className="formula-label">The smaller matrix and its repeated powers</p>
                  <MathTex block>
                    {`A_{${view.d}}=[m_{\\omega_{${view.d}}}]_{\\mathcal B_{${view.d}}}
                    =${matrixLatex(view.generatorBlock)}`}
                  </MathTex>
                  <MathTex block>
                    {`[m_{\\epsilon^{${computation.leftExponent}}}]_{\\mathcal E_{${view.d}}}
                    =\\operatorname{diag}(${Array(view.repeats)
                      .fill(`A_{${view.d}}^{${view.leftPower}}`)
                      .join(",")})`}
                  </MathTex>
                  <MathTex block>
                    {`[m_{\\epsilon^{${computation.rightExponent}}}]_{\\mathcal E_{${view.d}}}
                    =\\operatorname{diag}(${Array(view.repeats)
                      .fill(`A_{${view.d}}^{${view.rightPower}}`)
                      .join(",")})`}
                  </MathTex>
                  {view.resultPower !== null && (
                    <MathTex block>
                      {`[m_{\\epsilon^{${computation.resultExponent}}}]_{\\mathcal E_{${view.d}}}
                      =\\operatorname{diag}(${Array(view.repeats)
                        .fill(`A_{${view.d}}^{${view.resultPower}}`)
                        .join(",")})`}
                    </MathTex>
                  )}
                  <p className="formula-label">The complete matrix computation</p>
                  <div className="matrix-equation">
                    <MathTex block>
                      {`${partitionedMatrixLatex(view.ambientLeft, view.d)}
                      ${matrixOperationSymbol}
                      ${partitionedMatrixLatex(view.ambientRight, view.d)}
                      =${partitionedMatrixLatex(view.ambientResult, view.d)}`}
                    </MathTex>
                  </div>
                </details>
              </div>
            </details>
          ))}
          {!computation.interpretations!.length && (
            <p className="no-common-subfield">
              These two elements share no proper subfield, so their only simultaneous
              interpretation is the ambient-field computation above.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function PowerSubsets({ field }: { field: FieldModel }) {
  return (
    <section className="power-subsets" aria-label="Subfields as subsets of generator powers">
      <div className="power-subsets-heading">
        <div>
          <p className="kicker">Which powers lie in which subfields?</p>
          <h2>Subfields as power subsets</h2>
        </div>
        <MathTex block>
          {`s_d=\\frac{${field.p}^{${field.r}}-1}{${field.p}^{d}-1},
          \\qquad \\omega_d=\\epsilon^{s_d}`}
        </MathTex>
      </div>
      <p className="power-subsets-explanation">
        For each divisor <MathTex>{`d\\mid ${field.r}`}</MathTex>, the nonzero elements of{" "}
        <MathTex>{`\\mathbb F_{${field.p}^{d}}`}</MathTex> are exactly the ambient powers whose
        exponents are multiples of <MathTex>s_d</MathTex>.
      </p>
      <div className="power-subset-list">
        {divisors(field.r).map((d) => {
          const step = (field.size - 1) / (field.p ** d - 1);
          const nonzeroCount = field.p ** d - 1;
          return (
            <article key={d}>
              <div className="power-subset-name">
                <h3><MathTex>{`\\mathbb F_{${field.p}^{${d}}}`}</MathTex></h3>
                <span>{nonzeroCount.toLocaleString()} nonzero elements</span>
              </div>
              <div className="power-subset-formulas">
                <MathTex block>
                  {`\\omega_{${d}}=\\epsilon^{${step}},
                  \\qquad \\operatorname{ord}(\\omega_{${d}})=${nonzeroCount}`}
                </MathTex>
                <MathTex block>
                  {`\\mathbb F_{${field.p}^{${d}}}
                  =\\{0\\}\\cup
                  \\left\\{\\epsilon^{${step}k}\\;\\middle|\\;
                  0\\leq k<${nonzeroCount}\\right\\}
                  \\subseteq\\mathbb F_{${field.p}^{${field.r}}}`}
                </MathTex>
              </div>
              <p className="power-subset-note">
                Ambient exponent step: {step.toLocaleString()}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function subfieldGeneratorExponent(p: number, ambientDegree: number, subfieldDegree: number) {
  const prime = BigInt(p);
  return ((prime ** BigInt(ambientDegree)) - 1n) /
    ((prime ** BigInt(subfieldDegree)) - 1n);
}

function SymbolicPowerSubsets({ p, r }: { p: number; r: number }) {
  return (
    <section className="power-subsets" aria-label="Subfields as subsets of generator powers">
      <div className="power-subsets-heading">
        <div>
          <p className="kicker">Which powers lie in which subfields?</p>
          <h2>Subfields as power subsets</h2>
        </div>
        <MathTex>{`s_d=\\frac{p^r-1}{p^d-1}`}</MathTex>
      </div>
      <p className="power-subsets-explanation">
        These descriptions are exact for every prime and exponent. The nonzero elements of each
        subfield are precisely the ambient generator powers whose exponents are multiples of{" "}
        <MathTex>{`s_d`}</MathTex>.
      </p>
      <div className="power-subset-list">
        {divisors(r).map((d) => {
          const step = subfieldGeneratorExponent(p, r, d);
          const order = BigInt(p) ** BigInt(d) - 1n;
          return (
            <article key={d}>
              <div className="power-subset-name">
                <h3><MathTex>{`\\mathbb F_{${p}^{${d}}}`}</MathTex></h3>
                <span>{order.toString()} nonzero powers</span>
              </div>
              <div className="power-subset-formulas">
                <MathTex block>{`\\omega_{${d}}=\\epsilon^{${step.toString()}},\\qquad \\operatorname{ord}(\\omega_{${d}})=${order.toString()}`}</MathTex>
                <MathTex block>{`\\mathbb F_{${p}^{${d}}}=\\{0\\}\\cup\\{\\epsilon^{${step.toString()}k}:0\\leq k<${order.toString()}\\}\\subseteq\\mathbb F_{${p}^{${r}}}`}</MathTex>
              </div>
              <p className="power-subset-note">exponent step {step.toString()}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function radicalInverse(value: number, base: number) {
  let result = 0;
  let fraction = 1 / base;
  while (value > 0) {
    result += (value % base) * fraction;
    value = Math.floor(value / base);
    fraction /= base;
  }
  return result;
}

function FieldCanvas({
  field,
  active,
  sampleIds,
  layoutMode,
  selectedElement,
  operandElements,
  calculationResult,
  onSelectElement,
}: {
  field: FieldModel;
  active: number[];
  sampleIds: number[];
  layoutMode: "structured" | "uniform" | "ambient";
  selectedElement: number | null;
  operandElements: number[];
  calculationResult: number | null;
  onSelectElement: (id: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointsRef = useRef<Point[]>([]);
  const dragRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const highlightedMembers = useMemo(
    () =>
      active.map((d) => {
        const elementIds = sampleIds.filter((id) => field.pow(id, field.p ** d) === id);
        const set = new Set(elementIds);
        const list = sampleIds
          .map((id, pointIndex) => ({ id, pointIndex }))
          .filter(({ id }) => set.has(id))
          .map(({ pointIndex }) => pointIndex);
        return { list, set };
      }),
    [field, active, sampleIds],
  );

  useEffect(() => {
    const count = sampleIds.length;
    pointsRef.current = Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count - Math.PI / 2;
      const x = 0.5 + Math.cos(angle) * 0.275;
      const y = 0.5 + Math.sin(angle) * 0.44;
      return {
        x,
        y,
        tx: x,
        ty: y,
        vx: 0,
        vy: 0,
        pinned: false,
      };
    });
  }, [field, sampleIds]);

  useEffect(() => {
    const points = pointsRef.current;
    if (!points.length) return;

    if (layoutMode === "uniform") {
      points.forEach((point, i) => {
        const index = i + 1;
        point.x = point.tx = 0.02 + radicalInverse(index, 2) * 0.96;
        point.y = point.ty = 0.025 + radicalInverse(index, 3) * 0.95;
        point.vx = 0;
        point.vy = 0;
        point.pinned = false;
      });
      return;
    }
    if (layoutMode !== "structured") return;

    const rect = canvasRef.current?.getBoundingClientRect();
    const aspect = Math.max(1, (rect?.width ?? 800) / Math.max(rect?.height ?? 500, 1));
    const rings = active
      .map((d, activeIndex) => ({ d, set: highlightedMembers[activeIndex].set }))
      .sort((left, right) => left.d - right.d);
    const groups = new Map<number, number[]>();
    points.forEach((_, pointIndex) => {
      const elementId = sampleIds[pointIndex];
      const ringIndex = rings.findIndex(({ set }) => set.has(elementId));
      groups.set(ringIndex, [...(groups.get(ringIndex) ?? []), pointIndex]);
    });

    groups.forEach((members, ringIndex) => {
      const radius =
        ringIndex < 0
          ? 0.44
          : rings.length <= 1
            ? 0.18
            : 0.12 + (ringIndex * 0.25) / Math.max(rings.length - 1, 1);
      const phase = ringIndex < 0 ? -Math.PI / 2 : -Math.PI / 2 + ringIndex * 0.17;
      members.forEach((id, memberIndex) => {
        const angle = phase + (2 * Math.PI * memberIndex) / members.length;
        const point = points[id];
        point.tx = 0.5 + Math.cos(angle) * (radius / aspect);
        point.ty = 0.5 + Math.sin(angle) * radius;
        point.pinned = false;
      });
    });
  }, [active, highlightedMembers, layoutMode, sampleIds]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    let animation = 0;
    let time = 0;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== rect.width * ratio || canvas.height !== rect.height * ratio) {
        canvas.width = rect.width * ratio;
        canvas.height = rect.height * ratio;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      const points = pointsRef.current;
      time += 0.006;
      points.forEach((point, i) => {
        if (dragRef.current === i || point.pinned) return;
        if (layoutMode === "structured") {
          const dx = point.tx - point.x;
          const dy = point.ty - point.y;
          if (Math.abs(dx) > 0.00005 || Math.abs(dy) > 0.00005) {
            point.x += dx * 0.075;
            point.y += dy * 0.075;
          } else {
            point.x = point.tx;
            point.y = point.ty;
          }
        } else if (layoutMode === "ambient") {
          point.vx += Math.sin(time + i * 1.71) * 0.000003;
          point.vy += Math.cos(time * 0.8 + i * 1.37) * 0.000003;
          point.vx *= 0.992;
          point.vy *= 0.992;
          point.x += point.vx;
          point.y += point.vy;
          if (point.x < 0.015 || point.x > 0.985) {
            point.x = Math.max(0.015, Math.min(0.985, point.x));
            point.vx *= -0.75;
          }
          if (point.y < 0.02 || point.y > 0.98) {
            point.y = Math.max(0.02, Math.min(0.98, point.y));
            point.vy *= -0.75;
          }
        }
      });

      highlightedMembers.forEach(({ list: members }, layer) => {
        context.strokeStyle = `${COLORS[layer]}70`;
        context.lineWidth = 0.8;
        context.beginPath();
        members.forEach((id, index) => {
          const next = members[(index + 1) % members.length];
          const a = points[id];
          const b = points[next];
          context.moveTo(a.x * rect.width, a.y * rect.height);
          context.lineTo(b.x * rect.width, b.y * rect.height);
        });
        context.stroke();
      });

      const baseRadius =
        sampleIds.length > 20000
          ? 0.7
          : sampleIds.length > 5000
            ? 1.1
            : sampleIds.length > 500
              ? 2.1
              : sampleIds.length > 150
                ? 2.8
                : 4;
      points.forEach((point, pointIndex) => {
        const id = sampleIds[pointIndex];
        const memberships = highlightedMembers
          .map(({ set }, layer) => ({ set, layer }))
          .filter(({ set }) => set.has(id));
        context.beginPath();
        context.arc(point.x * rect.width, point.y * rect.height, baseRadius, 0, Math.PI * 2);
        context.fillStyle = memberships.length
          ? COLORS[memberships[memberships.length - 1].layer]
          : "#b9c3cb";
        context.fill();
        if (id === selectedElement) {
          context.beginPath();
          context.arc(point.x * rect.width, point.y * rect.height, baseRadius + 4, 0, Math.PI * 2);
          context.strokeStyle = "#ffffff";
          context.lineWidth = 2;
          context.stroke();
        }
        const operandIndex = operandElements.indexOf(id);
        if (operandIndex >= 0) {
          context.beginPath();
          context.arc(point.x * rect.width, point.y * rect.height, baseRadius + 6, 0, Math.PI * 2);
          context.strokeStyle = OPERAND_COLORS[operandIndex % OPERAND_COLORS.length];
          context.lineWidth = 2.5;
          context.stroke();
        }
        if (id === calculationResult) {
          context.save();
          context.setLineDash([4, 3]);
          context.beginPath();
          context.arc(point.x * rect.width, point.y * rect.height, baseRadius + 10, 0, Math.PI * 2);
          context.strokeStyle = RESULT_COLOR;
          context.lineWidth = 3;
          context.stroke();
          context.restore();
        }
        memberships.slice(0, -1).forEach(({ layer }, ring) => {
          context.beginPath();
          context.arc(
            point.x * rect.width,
            point.y * rect.height,
            baseRadius + 2 + ring * 1.7,
            0,
            Math.PI * 2,
          );
          context.strokeStyle = COLORS[layer];
          context.lineWidth = 1.2;
          context.stroke();
        });
      });
      animation = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(animation);
  }, [
    field,
    active,
    highlightedMembers,
    sampleIds,
    layoutMode,
    selectedElement,
    operandElements,
    calculationResult,
  ]);

  const locate = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (event.type === "pointerdown") {
      let nearest = -1;
      let distance = 0.03;
      pointsRef.current.forEach((point, i) => {
        const candidate = Math.hypot(point.x - x, point.y - y);
        if (candidate < distance) {
          nearest = i;
          distance = candidate;
        }
      });
      dragRef.current = nearest >= 0 ? nearest : null;
      if (nearest >= 0) {
        pointerStartRef.current = { id: nearest, x: event.clientX, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    } else if (event.type === "pointermove" && dragRef.current !== null) {
      if (layoutMode === "uniform") return;
      const start = pointerStartRef.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) {
        start.moved = true;
      }
      if (!start?.moved) return;
      const point = pointsRef.current[dragRef.current];
      point.x = Math.max(0.015, Math.min(0.985, x));
      point.y = Math.max(0.02, Math.min(0.98, y));
      point.vx = 0;
      point.vy = 0;
      point.pinned = true;
    } else {
      const start = pointerStartRef.current;
      if (event.type === "pointerup" && start && !start.moved) {
        onSelectElement(sampleIds[start.id]);
      }
      dragRef.current = null;
      pointerStartRef.current = null;
    }
  }, [layoutMode, onSelectElement, sampleIds]);

  return (
    <canvas
      ref={canvasRef}
      className="field-canvas"
      onPointerDown={locate}
      onPointerMove={locate}
      onPointerUp={locate}
      onPointerCancel={locate}
      aria-label={`${sampleIds.length} rendered dots representing ${field.size} elements of the finite field`}
    />
  );
}

export default function FiniteFieldLab() {
  const [pInput, setPInput] = useState("2");
  const [rInput, setRInput] = useState("6");
  const [field, setField] = useState<FieldModel>(() => {
    const modulus = conwayPolynomial(2, 6);
    return makeField(2, 6, modulus);
  });
  const [layoutMode, setLayoutMode] = useState<"structured" | "uniform" | "ambient">("structured");
  const [active, setActive] = useState<number[]>([2]);
  const [selectedElement, setSelectedElement] = useState<number | null>(null);
  const [calculationMode, setCalculationMode] = useState(false);
  const [operation, setOperation] = useState<"add" | "multiply">("add");
  const [operandElements, setOperandElements] = useState<number[]>([]);
  const [calculationResult, setCalculationResult] = useState<number | null>(null);
  const [chainIndex, setChainIndex] = useState(0);
  const [error, setError] = useState("");
  const [latticeOnly, setLatticeOnly] = useState<{ p: number; r: number } | null>(null);
  const latticeOnlyChains = useMemo(
    () => chains(latticeOnly?.r ?? field.r),
    [latticeOnly, field.r],
  );
  const latticeOnlySelectedChain =
    latticeOnlyChains[Math.min(chainIndex, latticeOnlyChains.length - 1)];
  const latticeOnlyFactors = useMemo(
    () =>
      latticeOnly
        ? symbolicChainFactors(latticeOnly.p, latticeOnly.r, latticeOnlySelectedChain)
        : [],
    [latticeOnly, latticeOnlySelectedChain],
  );
  const largeFieldMode = field.size > MAX_RENDERED_POINTS;
  const fieldChains = useMemo(() => chains(field.r), [field]);
  const selectedChain = fieldChains[Math.min(chainIndex, fieldChains.length - 1)];
  const basis = useMemo(() => chainBasis(field, selectedChain), [field, selectedChain]);
  const renderedElements = useMemo(
    () => (largeFieldMode ? [] : sampledFieldElements(field, active)),
    [field, active, largeFieldMode],
  );
  const epsilonMatrix = useMemo(
    () => generatorMatrix(field, basis.exponents),
    [field, basis.exponents],
  );
  const selectedInfo = useMemo(() => {
    if (selectedElement === null) return null;
    const ambientBasis = Array.from({ length: field.r }, (_, degree) => field.p ** degree);
    const bestSubfieldDegree = divisors(field.r).find(
      (d) => d < field.r && field.pow(selectedElement, field.p ** d) === selectedElement,
    );
    let kronecker:
      | {
        d: number;
        repeats: number;
        chainIndex: number;
        basisExponents: number[];
        subfieldBlock: Matrix;
        fullMatrix: Matrix;
        }
      | null = null;
    if (bestSubfieldDegree !== undefined) {
      const d = bestSubfieldDegree;
      const repeats = field.r / d;
      const epsilon = epsilonId(field);
      const chainIndex = Math.max(0, fieldChains.findIndex((chain) => chain.includes(d)));
      const bestChainBasis = chainBasis(field, fieldChains[chainIndex]);
      const basisElements = bestChainBasis.exponents.map((exponent) =>
        field.pow(epsilon, exponent),
      );
      const fullMatrix = multiplicationMatrix(field, selectedElement, basisElements);
      kronecker = {
        d,
        repeats,
        chainIndex,
        basisExponents: bestChainBasis.exponents,
        subfieldBlock: fullMatrix.slice(0, d).map((row) => row.slice(0, d)),
        fullMatrix,
      };
    }
    const comparisonBases = fieldChains.map((chain, index) => {
      const chainData = chainBasis(field, chain);
      const basisElements = chainData.exponents.map((exponent) =>
        field.pow(epsilonId(field), exponent),
      );
      const blockSize = [...chain]
        .filter(
          (d) =>
            d < field.r &&
            field.pow(selectedElement, field.p ** d) === selectedElement,
        )
        .sort((a, b) => a - b)[0];
      return {
        index,
        chain,
        exponents: chainData.exponents,
        matrix: multiplicationMatrix(field, selectedElement, basisElements),
        blockSize,
      };
    });
    return {
      exponent: discreteLog(field, selectedElement),
      ambientPolynomial: field.vector(selectedElement),
      ambientMatrix: multiplicationMatrix(field, selectedElement, ambientBasis),
      kronecker,
      comparisonBases,
      subfields: active
        .map((d) => ({
          d,
          polynomial: conwayPolynomial(field.p, d),
          coordinates: subfieldCoordinates(field, d, selectedElement),
        }))
        .filter((entry) => entry.coordinates !== null),
    };
  }, [field, active, selectedElement, fieldChains]);

  const construct = () => {
    const p = Number(pInput);
    const r = Number(rInput);
    if (!Number.isInteger(p) || !Number.isInteger(r) || r < 1 || !primeDivisors(p).includes(p)) {
      setError("Choose a prime p and a positive integer r.");
      return;
    }
    if (!Number.isSafeInteger(p ** r) || p ** r > MAX_FIELD_SIZE) {
      setLatticeOnly({ p, r });
      setChainIndex(0);
      setError("");
      return;
    }
    try {
      const modulus = conwayPolynomial(p, r);
      setField(makeField(p, r, modulus));
      setLatticeOnly(null);
      setActive([]);
      setSelectedElement(null);
      setOperandElements([]);
      setCalculationResult(null);
      setChainIndex(0);
      setError("");
    } catch {
      setLatticeOnly({ p, r });
      setChainIndex(0);
      setError("");
    }
  };

  const toggleSubfield = (d: number) => {
    setActive((current) => {
      if (current.includes(d)) return current.filter((value) => value !== d);
      if (current.length >= MAX_VISIBLE_SUBFIELDS) {
        setError(`Show at most ${MAX_VISIBLE_SUBFIELDS} subfields at once.`);
        return current;
      }
      setError("");
      return [...current, d];
    });
  };

  const handleElementClick = useCallback(
    (id: number) => {
      if (!calculationMode) {
        setSelectedElement(id);
        return;
      }
      setOperandElements((current) =>
        current.includes(id) ? current.filter((element) => element !== id) : [...current, id],
      );
      setCalculationResult(null);
    },
    [calculationMode],
  );

  const calculateSelection = () => {
    if (!operandElements.length) return;
    const result =
      operation === "add"
        ? operandElements.reduce((value, element) => field.add(value, element), 0)
        : operandElements.reduce((value, element) => field.mul(value, element), 1);
    setCalculationResult(result);
    setSelectedElement(result);
  };

  return (
    <main>
      <header className="masthead">
        <div>
          <p className="eyebrow">Interactive algebra laboratory</p>
          <h1>Finite Field Atlas</h1>
          <p className="lede">
            Every dot is an element. Every color is an actual subfield.
            Drag the points, compare chains, and watch compatible generators become block matrices.
          </p>
        </div>
        <div className="field-builder">
          <label>
            prime <MathTex>p</MathTex>
            <input value={pInput} onChange={(event) => setPInput(event.target.value)} inputMode="numeric" />
          </label>
          <label>
            exponent <MathTex>r</MathTex>
            <input value={rInput} onChange={(event) => setRInput(event.target.value)} inputMode="numeric" />
          </label>
          <button onClick={construct}>Build field</button>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </header>

      {latticeOnly && (
        <section className="workspace">
          <aside className="inspector lattice-only-inspector">
            <div className="inspector-intro">
              <p className="kicker">Field information</p>
              <MathTex block>{`\\mathbb F_{${latticeOnly.p}^{${latticeOnly.r}}}`}</MathTex>
              <p className="large-field-notice">
                The element canvas is omitted for this field, but the exact lattice, generator-power
                descriptions, chain bases, and embedding formulas remain available below.
              </p>
            </div>
            <div className="chain-picker">
              <span>Choose a subfield chain from the lattice</span>
              <p className="lattice-guidance">
                Click any node to choose a saturated chain through that subfield. At a branching
                node, click again to cycle through the other possible chains.
              </p>
              <SubfieldLattice
                p={latticeOnly.p}
                r={latticeOnly.r}
                fieldChains={latticeOnlyChains}
                chainIndex={chainIndex}
                onSelectChain={setChainIndex}
              />
            </div>
            <details className="power-subsets-collapse">
              <summary>Subfields as power subsets</summary>
              <SymbolicPowerSubsets p={latticeOnly.p} r={latticeOnly.r} />
            </details>
            <details open>
              <summary>Selected saturated chain</summary>
              <div className="detail-body">
                <MathTex block>
                  {latticeOnlySelectedChain
                    .map((d) => `\\mathbb F_{${latticeOnly.p}^{${d}}}`)
                    .join("\\supset")}
                </MathTex>
                <p className="muted">
                  Prime extension degrees:{" "}
                  {latticeOnlySelectedChain
                    .slice(0, -1)
                    .map((degree, index) => degree / latticeOnlySelectedChain[index + 1])
                    .join(" → ")}
                </p>
              </div>
            </details>
            <details open>
              <summary className="summary-stack">
                <span>Chain &amp; Kronecker Basis</span>
                <small>
                  Corresponding subfield chain using the selected lattice path from{" "}
                  <MathTex>{`\\mathbb F_{${latticeOnly.p}}`}</MathTex> to{" "}
                  <MathTex>{`\\mathbb F_{${latticeOnly.p}^{${latticeOnly.r}}}`}</MathTex>
                </small>
              </summary>
              <div className="detail-body">
                <MathTex block>
                  {[...latticeOnlySelectedChain].reverse()
                    .map((d) => `\\mathbb F_{${latticeOnly.p}^{${d}}}`)
                    .join("\\subset")}
                </MathTex>
                <p className="muted">
                  Prime steps upward: {latticeOnlyFactors.map(({ q }) => q).join(" → ") || "none"}
                </p>
                {latticeOnlyFactors.map(({ q, qPower, exponent }) => {
                  const entries = q < 3
                    ? Array.from({ length: q }, (_, power) =>
                        power === 0 ? "1" : `\\omega_{${qPower}}^{${power}}`,
                      ).join(",")
                    : `1,\\omega_{${qPower}},\\ldots,\\omega_{${qPower}}^{${q - 1}}`;
                  return (
                    <div className="basis-factor" key={`${q}-${qPower}`}>
                      <MathTex block>{`B_{${qPower}}=[${entries}],\\qquad \\omega_{${qPower}}=\\epsilon^{${exponent.toString()}}`}</MathTex>
                      <MathTex block>{`B_{${qPower}}\\text{ is a basis of }\\mathbb F_{${latticeOnly.p}^{${qPower}}}\\text{ over }\\mathbb F_{${latticeOnly.p}^{${qPower / q}}}.`}</MathTex>
                    </div>
                  );
                })}
                <p className="formula-label">Kronecker order</p>
                <MathTex block>
                  {latticeOnlyFactors.length
                    ? [...latticeOnlyFactors].reverse().map(({ qPower }) => `B_{${qPower}}`).join("\\otimes ")
                    : "[1]"}
                </MathTex>
                <p className="order-reading">
                  Read from right to left:{" "}
                  <strong>{latticeOnlyFactors.map(({ qPower }) => qPower).join(" → ") || "1"}</strong>
                </p>
              </div>
            </details>

            <details>
              <summary>Matrix of <MathTex>\epsilon</MathTex> in Kronecker Bases</summary>
              <div className="detail-body">
                <p>
                  Write{" "}
                  <MathTex>{`C_{${latticeOnly.p},${latticeOnly.r}}(x)=x^{${latticeOnly.r}}+c_{${latticeOnly.r - 1}}x^{${latticeOnly.r - 1}}+\\cdots+c_1x+c_0`}</MathTex>.
                  In the Conway power basis, multiplication by <MathTex>\epsilon</MathTex> is
                </p>
                <MathTex block>{`[m_\\epsilon]_{(1,\\epsilon,\\ldots,\\epsilon^{${latticeOnly.r - 1}})}
                  =\\begin{bmatrix}
                  0&0&\\cdots&0&-c_0\\\\
                  1&0&\\cdots&0&-c_1\\\\
                  0&1&\\ddots&0&-c_2\\\\
                  \\vdots&\\ddots&\\ddots&\\vdots&\\vdots\\\\
                  0&\\cdots&0&1&-c_{${latticeOnly.r - 1}}
                  \\end{bmatrix}\\pmod{${latticeOnly.p}}`}</MathTex>
                <p className="basis-note">
                  The selected Kronecker-basis matrix is obtained from this companion matrix by the
                  change of basis determined by the factors above. This structural description
                  remains exact even when the browser does not enumerate the Conway coefficients.
                </p>
              </div>
            </details>

            <details open>
              <summary>Subfield generators &amp; embeddings</summary>
              <div className="detail-body">
                {latticeOnlyFactors.map(({ degree, lowerDegree, q, qPower }) => {
                  const step = subfieldGeneratorExponent(latticeOnly.p, latticeOnly.r, degree);
                  const summands = Array.from({ length: q }, (_, power) =>
                    `${power === 0 ? "" : power === 1 ? `\\omega_{${qPower}}` : `\\omega_{${qPower}}^{${power}}`}\\mathbb F_{${latticeOnly.p}^{${lowerDegree}}}`,
                  );
                  return (
                    <div className="embedding" key={degree}>
                      <h3><MathTex>{`\\mathbb F_{${latticeOnly.p}^{${degree}}}`}</MathTex></h3>
                      <MathTex block>{`\\mathbb F_{${latticeOnly.p}^{${degree}}}=${summands.join("\\oplus ")}`}</MathTex>
                      <MathTex block>{`\\omega_{${degree}}=\\epsilon^{${step.toString()}},\\qquad \\operatorname{ord}(\\omega_{${degree}})=${(BigInt(latticeOnly.p) ** BigInt(degree) - 1n).toString()}`}</MathTex>
                      <MathTex block>{`[m_a]_{\\mathcal K_{${latticeOnly.r}}^{\\mathrm{path}}}
                        =I_{${latticeOnly.r / degree}}\\otimes [m_a]_{\\mathcal K_{${degree}}^{\\mathrm{path}}}
                        \\quad(a\\in\\mathbb F_{${latticeOnly.p}^{${degree}}})`}</MathTex>
                    </div>
                  );
                })}
              </div>
            </details>

            <section className="lattice-information" aria-label="Additional selected chain information">
              <h2>Embedding and basis information</h2>
              <div className="detail-body lattice-information-grid">
                <div>
                  <p className="formula-label">Compatible subfield generators</p>
                  {latticeOnlySelectedChain.slice(1).map((degree) => (
                    <MathTex key={degree} block>
                      {`\\epsilon_{${degree}}
                      =\\epsilon^{\\frac{${latticeOnly.p}^{${latticeOnly.r}}-1}
                      {${latticeOnly.p}^{${degree}}-1}}
                      =\\epsilon^{${subfieldGeneratorExponent(
                        latticeOnly.p,
                        latticeOnly.r,
                        degree,
                      ).toString()}}
                      \\in\\mathbb F_{${latticeOnly.p}^{${degree}}}`}
                    </MathTex>
                  ))}
                </div>
                <div>
                  <p className="formula-label">Kronecker order attached to this chain</p>
                  <MathTex block>
                    {latticeOnlySelectedChain
                      .slice(0, -1)
                      .map((degree, index) => {
                        const lower = latticeOnlySelectedChain[index + 1];
                        return `B_{${degree / lower}}^{(${lower})}`;
                      })
                      .join("\\otimes ")}
                  </MathTex>
                  <p className="muted">
                    The chosen lattice path fixes the order of the prime-degree extension factors.
                  </p>
                </div>
              </div>
            </section>
          </aside>
        </section>
      )}

      <section className={latticeOnly ? "workspace lattice-only-hidden" : "workspace"}>
        <article className={largeFieldMode ? "visual-card large-field-hidden" : "visual-card"}>
          <div className="card-heading">
            <div>
              <p className="kicker">Element map</p>
              <h2><MathTex>{`\\mathbb F_{${field.p}^{${field.r}}}`}</MathTex></h2>
            </div>
            <div className="map-controls">
              <div className="layout-toggle" aria-label="Dot motion mode">
                <button
                  className={layoutMode === "structured" ? "active" : ""}
                  aria-pressed={layoutMode === "structured"}
                  onClick={() => setLayoutMode("structured")}
                >
                  Static structure
                </button>
                <button
                  className={layoutMode === "uniform" ? "active" : ""}
                  aria-pressed={layoutMode === "uniform"}
                  onClick={() => setLayoutMode("uniform")}
                >
                  Uniform fixed
                </button>
                <button
                  className={layoutMode === "ambient" ? "active" : ""}
                  aria-pressed={layoutMode === "ambient"}
                  onClick={() => setLayoutMode("ambient")}
                >
                  Ambient drift
                </button>
              </div>
              <span className="dot-count">
                {field.size.toLocaleString()} elements
                {renderedElements.length < field.size
                  ? ` · ${renderedElements.length.toLocaleString()} rendered representatives`
                  : ""}
              </span>
            </div>
          </div>
          <div className="subfield-buttons">
            {divisors(field.r).map((d) => {
              const selected = active.includes(d);
              const color = selected ? COLORS[active.indexOf(d)] : undefined;
              return (
                <button
                  key={d}
                  data-testid={`subfield-${d}`}
                  aria-label={`Visualize F ${field.p} to the ${d}`}
                  aria-pressed={selected}
                  className={selected ? "subfield active" : "subfield"}
                  style={color ? { "--subfield-color": color } as React.CSSProperties : undefined}
                  onClick={() => toggleSubfield(d)}
                >
                  <span className="swatch" />
                  Visualize <MathTex>{`\\mathbb F_{${field.p}^{${d}}}`}</MathTex>
                </button>
              );
            })}
          </div>
          <div className="calculation-toolbar">
            <button
              className={calculationMode ? "calculation-mode active" : "calculation-mode"}
              aria-pressed={calculationMode}
              onClick={() => setCalculationMode((current) => !current)}
            >
              {calculationMode ? "Selecting operands" : "Select several elements"}
            </button>
            <div className="operation-toggle" aria-label="Finite field operation">
              <button
                className={operation === "add" ? "active" : ""}
                aria-pressed={operation === "add"}
                onClick={() => setOperation("add")}
              >
                Add
              </button>
              <button
                className={operation === "multiply" ? "active" : ""}
                aria-pressed={operation === "multiply"}
                onClick={() => setOperation("multiply")}
              >
                Multiply
              </button>
            </div>
            <button
              className="calculate-button"
              disabled={!operandElements.length}
              onClick={calculateSelection}
            >
              Calculate
            </button>
            <button
              className="clear-operands"
              disabled={!operandElements.length && calculationResult === null}
              onClick={() => {
                setOperandElements([]);
                setCalculationResult(null);
              }}
            >
              Clear
            </button>
            <div className="operand-list">
              {operandElements.length ? (
                operandElements.map((element, index) => {
                  const exponent = discreteLog(field, element);
                  return (
                    <span
                      key={element}
                      style={{ "--operand-color": OPERAND_COLORS[index % OPERAND_COLORS.length] } as React.CSSProperties}
                    >
                      <i />
                      <MathTex>{exponent === null ? "0" : `\\epsilon^{${exponent}}`}</MathTex>
                    </span>
                  );
                })
              ) : (
                <span className="operand-hint">Turn on selection, then click dots.</span>
              )}
              {calculationResult !== null && (
                <strong>
                  result{" "}
                  <MathTex>
                    {discreteLog(field, calculationResult) === null
                      ? "0"
                      : `\\epsilon^{${discreteLog(field, calculationResult)}}`}
                  </MathTex>
                </strong>
              )}
            </div>
          </div>
          <div className="canvas-shell">
            <FieldCanvas
              field={field}
              active={active}
              sampleIds={renderedElements}
              layoutMode={layoutMode}
              selectedElement={selectedElement}
              operandElements={operandElements}
              calculationResult={calculationResult}
              onSelectElement={handleElementClick}
            />
            <div className={selectedInfo ? "element-card visible" : "element-card"}>
              {selectedInfo ? (
                <>
                  <div className="element-card-heading">
                    <span>Selected element</span>
                    <button aria-label="Close element details" onClick={() => setSelectedElement(null)}>×</button>
                  </div>
                  <MathTex block>
                    {selectedInfo.exponent === null
                      ? "0"
                      : `\\epsilon^{${selectedInfo.exponent}}`}
                  </MathTex>
                  <p>Ambient residue class</p>
                  <MathTex block>
                    {`[${polyValueLatex(selectedInfo.ambientPolynomial, "x")}]\\in\\mathbb F_{${field.p}}[x]/(C_{${field.p},${field.r}})`}
                  </MathTex>
                  <div className="matrix-view">
                    <p>Multiplication matrix · ambient power basis</p>
                    <MathTex block>
                      {`[m_\\alpha]_{(1,\\epsilon,\\ldots,\\epsilon^{${field.r - 1}})}
                      =${matrixLatex(selectedInfo.ambientMatrix)}`}
                    </MathTex>
                  </div>
                  {selectedInfo.subfields.map(({ d, polynomial, coordinates }) => (
                    <div className="subfield-residue" key={d}>
                      <p><MathTex>{`\\mathbb F_{${field.p}^{${d}}}`}</MathTex> residue class</p>
                      <MathTex block>
                        {`[${polyValueLatex(coordinates!, "x")}]\\in\\mathbb F_{${field.p}}[x]/(C_{${field.p},${d}}),\\quad C_{${field.p},${d}}(x)=${polyLatex(polynomial)}`}
                      </MathTex>
                    </div>
                  ))}
                  {selectedInfo.kronecker ? (
                    <div className="matrix-view kronecker-view">
                      <p>
                        Best Kronecker basis · smallest containing subfield{" "}
                        <MathTex>{`\\mathbb F_{${field.p}^{${selectedInfo.kronecker.d}}}`}</MathTex>
                      </p>
                      <MathTex block>
                        {`${selectedInfo.exponent === null ? "\\alpha=0" : `\\alpha=\\epsilon^{${selectedInfo.exponent}}`},\\qquad
                        \\mathcal B_{\\mathrm{best}}=\\mathcal B_{${selectedInfo.kronecker.chainIndex + 1}}
                        =\\big[${selectedInfo.kronecker.basisExponents
                          .map((exponent) => (exponent === 0 ? "1" : `\\epsilon^{${exponent}}`))
                          .join(",")}\\big]`}
                      </MathTex>
                      <MathTex block>
                        {`[m_\\alpha]_{\\mathcal B_{\\mathrm{best}}}
                        =${blockDiagonalLatex("A_\\alpha", selectedInfo.kronecker.repeats)},
                        \\qquad A_\\alpha=${matrixLatex(selectedInfo.kronecker.subfieldBlock)}`}
                      </MathTex>
                      <details>
                        <summary>Expanded matrix in the best Kronecker basis</summary>
                        <MathTex block>
                          {`[m_\\alpha]_{\\mathcal B_{\\mathrm{best}}}=${partitionedMatrixLatex(
                            selectedInfo.kronecker.fullMatrix,
                            selectedInfo.kronecker.d,
                          )}`}
                        </MathTex>
                      </details>
                    </div>
                  ) : (
                    <div className="matrix-view">
                      <p>Kronecker form</p>
                      <span>This element lies in no proper subfield of the ambient field.</span>
                    </div>
                  )}
                  <div className="basis-comparisons">
                    <p>All saturated-chain basis representations</p>
                    {selectedInfo.comparisonBases.map((comparison) => (
                      <details key={comparison.index}>
                        <summary>
                          Chain {comparison.index + 1}:{" "}
                          {comparison.chain.map((d) => `F${field.p}^${d}`).join(" ⊃ ")}
                          {comparison.blockSize
                            ? ` · ${comparison.blockSize}×${comparison.blockSize} blocks`
                            : ""}
                        </summary>
                        <p>Kronecker-ordered basis</p>
                        <MathTex block>
                          {`\\mathcal B_{${comparison.index + 1}}=
                          \\big[${comparison.exponents
                            .map((exponent) => (exponent === 0 ? "1" : `\\epsilon^{${exponent}}`))
                            .join(",")}\\big]`}
                        </MathTex>
                        <MathTex block>
                          {`[m_\\alpha]_{\\mathcal B_{${comparison.index + 1}}}=
                          ${partitionedMatrixLatex(comparison.matrix, comparison.blockSize)}`}
                        </MathTex>
                      </details>
                    ))}
                  </div>
                </>
              ) : (
                <span>Click a dot to inspect its field identities and compare all matrix bases.</span>
              )}
            </div>
            <div className="canvas-note">
              {layoutMode === "structured"
                ? "static until a subfield selection changes · released dots stay put"
                : layoutMode === "uniform"
                  ? "uniform fixed positions · subfield selections never move dots"
                  : "ambient drift · released dots stay put"} · connected points share a subfield
            </div>
          </div>
          <div className="legend">
            {active.length === 0 ? (
              <span>Select a subfield above to reveal it.</span>
            ) : (
              active.map((d, index) => (
                <span key={d}><i style={{ background: COLORS[index] }} /> <MathTex>{`\\mathbb F_{${field.p}^{${d}}}`}</MathTex> · {field.p ** d} points</span>
              ))
            )}
            <span className="cap">maximum {MAX_VISIBLE_SUBFIELDS} colors</span>
          </div>
        </article>

        <aside className="inspector">
          <details className="info-zone lattice-zone" open>
            <summary className="info-zone-summary">
              <span>
                <small>Lattice and representations</small>
                Subfields, chains, Kronecker bases, and embeddings
              </span>
            </summary>
            <div className="info-zone-body">
          <div className="inspector-intro">
            <p className="kicker">Compatible Conway model</p>
            <MathTex block>{`C_{${field.p},${field.r}}(x)=${polyLatex(field.modulus)},\\qquad \\epsilon=x\\bmod C_{${field.p},${field.r}}`}</MathTex>
            {largeFieldMode && (
              <p className="large-field-notice">
                Large-field lattice mode: the field has {field.size.toLocaleString()} elements, so
                the element canvas is replaced by its exact subfield lattice.
              </p>
            )}
          </div>
          <div className="chain-picker">
            <span>Choose a subfield chain from the lattice</span>
            <p className="lattice-guidance">
              Click a field node to select a saturated chain passing through it. Click an already
              selected branching node to cycle through compatible paths.
            </p>
            <SubfieldLattice
              p={field.p}
              r={field.r}
              fieldChains={fieldChains}
              chainIndex={chainIndex}
              onSelectChain={setChainIndex}
            />
          </div>

          <details className="power-subsets-collapse">
            <summary>Subfields as power subsets</summary>
            <PowerSubsets field={field} />
          </details>

          <details open>
            <summary className="summary-stack">
              <span>Chain &amp; Kronecker Basis</span>
              <small>
                Corresponding subfield chain using the selected lattice path from{" "}
                <MathTex>{`\\mathbb F_{${field.p}}`}</MathTex> to{" "}
                <MathTex>{`\\mathbb F_{${field.p}^{${field.r}}}`}</MathTex>
              </small>
            </summary>
            <div className="detail-body">
              <MathTex block>{[...selectedChain].reverse().map((d) => `\\mathbb F_{${field.p}^{${d}}}`).join("\\subset")}</MathTex>
              <p className="muted">Prime steps upward: {[...selectedChain].reverse().slice(1).map((d, i) => d / [...selectedChain].reverse()[i]).join(" → ") || "none"}</p>
              {basis.factors.map(({ q, qPower, exponent }) => {
                const entries = q < 3
                  ? Array.from({ length: q }, (_, power) =>
                      power === 0
                        ? "1"
                        : power === 1
                          ? `\\omega_{${qPower}}`
                          : `\\omega_{${qPower}}^{${power}}`,
                    ).join(",")
                  : `1,\\omega_{${qPower}},\\ldots,\\omega_{${qPower}}^{${q - 1}}`;
                return (
                  <div className="basis-factor" key={`${q}-${qPower}`}>
                    <MathTex block>
                      {`B_{${qPower}}=[${entries}],\\quad \\omega_{${qPower}}=\\epsilon^{${exponent}}`}
                    </MathTex>
                    <MathTex block>
                      {`B_{${qPower}}\\text{ is a basis of }\\mathbb F_{${field.p}^{${qPower}}}
                      \\text{ over }\\mathbb F_{${field.p}^{${qPower / q}}}.`}
                    </MathTex>
                  </div>
                );
              })}
              <p className="formula-label">Kronecker order</p>
              <MathTex block>{basis.factors.length ? [...basis.factors].reverse().map(({ qPower }) => `B_{${qPower}}`).join("\\otimes ") : "[1]"}</MathTex>
              <p className="order-reading">
                Read from right to left:{" "}
                <strong>{basis.factors.map(({ qPower }) => qPower).join(" → ") || "1"}</strong>
              </p>
              <p className="formula-label">Expanded ordered basis</p>
              <MathTex block>{`[${basis.exponents.map((e) => (e === 0 ? "1" : `\\epsilon^{${e}}`)).join(",")} ]`}</MathTex>
            </div>
          </details>

          <details>
            <summary>Matrix of <MathTex>\epsilon</MathTex> in Kronecker Bases</summary>
            <div className="detail-body matrix-scroll">
              <MathTex block>{`G=\\rho_{\\text{chain}}(\\epsilon)=${matrixLatex(epsilonMatrix)}`}</MathTex>
            </div>
          </details>

          <details>
            <summary>Subfield generators &amp; embeddings</summary>
            <div className="detail-body">
              {[...selectedChain].reverse().slice(1).map((d, stepIndex) => {
                const ascendingChain = [...selectedChain].reverse();
                const lowerDegree = ascendingChain[stepIndex];
                const factor = basis.factors[stepIndex];
                const exponent = (field.size - 1) / (field.p ** d - 1);
                const embedded = matPow(epsilonMatrix, exponent, field.p);
                const block = embedded.slice(0, d).map((row) => row.slice(0, d));
                const repetitions = field.r / d;
                const pathBasisExponents = basis.exponents.slice(0, d);
                const summands = Array.from(
                  { length: factor.q },
                  (_, power) =>
                    `${power === 0 ? "" : power === 1 ? `\\omega_{${factor.qPower}}` : `\\omega_{${factor.qPower}}^{${power}}`}
                    \\mathbb F_{${field.p}^{${lowerDegree}}}`,
                );
                const basisCopies = Array.from(
                  { length: factor.q },
                  (_, power) =>
                    `${power === 0 ? "" : power === 1 ? `\\omega_{${factor.qPower}}` : `\\omega_{${factor.qPower}}^{${power}}`}
                    \\mathcal K_{${lowerDegree}}^{\\mathrm{path}}`,
                );
                return (
                  <div className="embedding" key={d}>
                    <h3><MathTex>{`\\mathbb F_{${field.p}^{${d}}}`}</MathTex></h3>
                    <p className="formula-label">Direct-sum step along the selected path</p>
                    <MathTex block>
                      {`\\mathbb F_{${field.p}^{${d}}}
                      =${summands.join("\\oplus ")}`}
                    </MathTex>
                    <MathTex block>
                      {`\\mathcal K_{${d}}^{\\mathrm{path}}
                      =[${basisCopies.join(",")}]`}
                    </MathTex>
                    <p className="basis-role">
                      This step uses <MathTex>{`B_{${factor.qPower}}`}</MathTex>, the relative basis of{" "}
                      <MathTex>{`\\mathbb F_{${field.p}^{${factor.qPower}}}`}</MathTex> over{" "}
                      <MathTex>{`\\mathbb F_{${field.p}^{${factor.qPower / factor.q}}}`}</MathTex>.
                    </p>
                    <MathTex block>{`\\omega_{${d}}=\\epsilon^{${exponent}},\\qquad \\operatorname{ord}(\\omega_{${d}})=${field.p ** d - 1}`}</MathTex>
                    <p className="formula-label">Path-induced Kronecker basis used here</p>
                    <MathTex block>
                      {`\\mathcal K_{${d}}^{\\mathrm{path}}=
                      [${pathBasisExponents
                        .map((power) => (power === 0 ? "1" : `\\epsilon^{${power}}`))
                        .join(",")}]`}
                    </MathTex>
                    <MathTex block>
                      {`A_{${d}}^{\\mathrm{path}}
                      =[m_{\\omega_{${d}}}]_{\\mathcal K_{${d}}^{\\mathrm{path}}}
                      =${matrixLatex(block)}`}
                    </MathTex>
                    <MathTex block>{`G^{${exponent}i}=\\operatorname{diag}(${Array(repetitions).fill(`(A_{${d}}^{\\mathrm{path}})^i`).join(",")})\\in M_{${repetitions}}(\\rho_{${d}}(\\mathbb F_{${field.p}^{${d}}}))\\subset M_{${field.r}}(\\mathbb F_{${field.p}})`}</MathTex>
                    <p className="basis-note">
                      This path basis need not equal the Conway power basis{" "}
                      <MathTex>{`[1,\\omega_{${d}},\\ldots,\\omega_{${d}}^{${Math.max(0, d - 1)}}]`}</MathTex>.
                      The two multiplication matrices are related by change of basis.
                    </p>
                  </div>
                );
              })}
            </div>
          </details>
            </div>
          </details>

          <details className="info-zone computation-zone" open>
            <summary className="info-zone-summary">
              <span>
                <small>Explicit computation</small>
                Add, multiply, and compare matrix operations
              </span>
            </summary>
            <div className="info-zone-body">
              <details className="computation-tool" open>
                <summary>Compute using polynomials</summary>
                <ResidueClassComputation field={field} />
              </details>
              <details className="computation-tool" open>
                <summary>Compute using powers</summary>
                <ExplicitComputation field={field} />
              </details>
            </div>
          </details>
        </aside>
      </section>
    </main>
  );
}
