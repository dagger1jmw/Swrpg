// Piecewise-linear helpers (progression-numbers: "interpolate linearly between anchors, flat
// outside"; Golden Rule 7 prefers smooth curves over step tables). Pure.

export type Anchors = readonly (readonly [number, number])[];

/** Linear between anchors, flat outside. Anchors are sorted by x. */
export function interp(anchors: Anchors, x: number): number {
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (!first || !last) throw new Error('interp: no anchors');
  if (x <= first[0]) return first[1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i]!;
    if (x <= x1) {
      const [x0, y0] = anchors[i - 1]!;
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return last[1];
}

/** Exact integral of a piecewise-linear function from a to b (trapezoids on the breakpoints). */
export function integratePiecewise(anchors: Anchors, a: number, b: number): number {
  if (b <= a) return 0;
  const pts = [a, ...anchors.map(([x]) => x).filter((x) => x > a && x < b), b];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const x0 = pts[i - 1]!;
    const x1 = pts[i]!;
    s += ((interp(anchors, x0) + interp(anchors, x1)) / 2) * (x1 - x0);
  }
  return s;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * Smooth monotone interpolation through anchors (Fritsch-Carlson / PCHIP; Golden Rule 7: smooth curves over step tables):
 * passes every anchor, never overshoots between them (monotone data stays monotone), continuous slope, flat outside.
 */
export function smoothInterp(anchors: Anchors, x: number): number {
  const n = anchors.length;
  const first = anchors[0];
  const last = anchors[n - 1];
  if (!first || !last) throw new Error('smoothInterp: no anchors');
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  if (n === 2) return interp(anchors, x);
  const xs = anchors.map((a) => a[0]);
  const ys = anchors.map((a) => a[1]);
  const h = xs.slice(1).map((v, i) => v - xs[i]!);
  const d = h.map((hi, i) => (ys[i + 1]! - ys[i]!) / hi);
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1]! * d[i]! <= 0) continue;
    const w1 = 2 * h[i]! + h[i - 1]!;
    const w2 = h[i]! + 2 * h[i - 1]!;
    m[i] = (w1 + w2) / (w1 / d[i - 1]! + w2 / d[i]!);
  }
  const end = (h0: number, h1: number, d0: number, d1: number): number => {
    const s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (Math.sign(s) !== Math.sign(d0)) return 0;
    if (Math.sign(d0) !== Math.sign(d1) && Math.abs(s) > Math.abs(3 * d0)) return 3 * d0;
    return s;
  };
  m[0] = end(h[0]!, h[1]!, d[0]!, d[1]!);
  m[n - 1] = end(h[n - 2]!, h[n - 3]!, d[n - 2]!, d[n - 3]!);
  let i = 0;
  while (x > xs[i + 1]!) i++;
  const t = (x - xs[i]!) / h[i]!;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * h[i]! * m[i]! + (-2 * t3 + 3 * t2) * ys[i + 1]! + (t3 - t2) * h[i]! * m[i + 1]!;
}
