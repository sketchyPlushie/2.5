import type { RotationPose, Vec2, WarpDeformer } from "./types";

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerpPose(a: RotationPose, b: RotationPose, t: number): RotationPose {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    angle: lerp(a.angle, b.angle, t),
    scaleX: lerp(a.scaleX, b.scaleX, t),
    scaleY: lerp(a.scaleY, b.scaleY, t),
  };
}

export function sampleTrack<T>(values: number[], samples: T[], at: number, mix: (a: T, b: T, t: number) => T): T {
  const last = values.length - 1;
  if (last <= 0) return samples[0];
  if (at <= values[0]) return samples[0];
  if (at >= values[last]) return samples[last];
  for (let i = 0; i < last; i++) {
    const a = values[i];
    const b = values[i + 1];
    if (at >= a && at <= b) {
      const span = b - a;
      const t = span === 0 ? 0 : (at - a) / span;
      return mix(samples[i], samples[i + 1], t);
    }
  }
  return samples[last];
}

export function applyRot(p: Vec2, pose: RotationPose, pivot: Vec2): Vec2 {
  const dx = (p.x - pivot.x) * pose.scaleX;
  const dy = (p.y - pivot.y) * pose.scaleY;
  const rad = (pose.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: pivot.x + dx * c - dy * s + pose.x,
    y: pivot.y + dx * s + dy * c + pose.y,
  };
}

export function inverseRot(p: Vec2, pose: RotationPose, pivot: Vec2): Vec2 {
  const rad = (-pose.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = p.x - pivot.x - pose.x;
  const dy = p.y - pivot.y - pose.y;
  const sx = Math.abs(pose.scaleX) < 1e-6 ? 1 : pose.scaleX;
  const sy = Math.abs(pose.scaleY) < 1e-6 ? 1 : pose.scaleY;
  return {
    x: pivot.x + (dx * c - dy * s) / sx,
    y: pivot.y + (dx * s + dy * c) / sy,
  };
}

export function gridPoints(x: number, y: number, w: number, h: number, cols: number, rows: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      pts.push({ x: x + (w * i) / cols, y: y + (h * j) / rows });
    }
  }
  return pts;
}

function cellOf(g: number, cells: number): { i: number; t: number } {
  if (g >= cells) return { i: cells - 1, t: g - (cells - 1) };
  if (g < 0) return { i: 0, t: g };
  const i = Math.floor(g);
  if (i >= cells) return { i: cells - 1, t: 1 };
  return { i, t: g - i };
}

export function sampleCage(gu: number, gv: number, cage: Vec2[], cols: number, rows: number): Vec2 {
  const { i, t: u } = cellOf(gu, cols);
  const { i: j, t: v } = cellOf(gv, rows);
  const w = cols + 1;
  const p00 = cage[j * w + i];
  const p10 = cage[j * w + i + 1];
  const p01 = cage[(j + 1) * w + i];
  const p11 = cage[(j + 1) * w + i + 1];
  const ax = lerp(p00.x, p10.x, u);
  const ay = lerp(p00.y, p10.y, u);
  const bx = lerp(p01.x, p11.x, u);
  const by = lerp(p01.y, p11.y, u);
  return { x: lerp(ax, bx, v), y: lerp(ay, by, v) };
}

export function applyWarp(p: Vec2, warp: WarpDeformer, cage: Vec2[]): Vec2 {
  const { x, y, w, h } = warp.rect;
  const gu = w === 0 ? 0 : ((p.x - x) / w) * warp.cols;
  const gv = h === 0 ? 0 : ((p.y - y) / h) * warp.rows;
  return sampleCage(gu, gv, cage, warp.cols, warp.rows);
}

export function inverseWarp(p: Vec2, warp: WarpDeformer, cage: Vec2[]): Vec2 {
  const { x, y, w, h } = warp.rect;
  let gu = w === 0 ? 0 : ((p.x - x) / w) * warp.cols;
  let gv = h === 0 ? 0 : ((p.y - y) / h) * warp.rows;
  for (let k = 0; k < 8; k++) {
    const hit = sampleCage(gu, gv, cage, warp.cols, warp.rows);
    const dx = p.x - hit.x;
    const dy = p.y - hit.y;
    if (dx * dx + dy * dy < 0.04) break;
    const e = 0.02;
    const hx = sampleCage(gu + e, gv, cage, warp.cols, warp.rows);
    const hy = sampleCage(gu, gv + e, cage, warp.cols, warp.rows);
    const j00 = (hx.x - hit.x) / e;
    const j10 = (hx.y - hit.y) / e;
    const j01 = (hy.x - hit.x) / e;
    const j11 = (hy.y - hit.y) / e;
    const det = j00 * j11 - j01 * j10;
    if (Math.abs(det) < 1e-8) break;
    gu += (j11 * dx - j01 * dy) / det;
    gv += (-j10 * dx + j00 * dy) / det;
  }
  return {
    x: x + (warp.cols === 0 ? 0 : (gu / warp.cols) * w),
    y: y + (warp.rows === 0 ? 0 : (gv / warp.rows) * h),
  };
}

export function insertSorted<T>(values: number[], samples: T[], at: number, sample: T, eps = 1e-3) {
  for (let i = 0; i < values.length; i++) {
    if (Math.abs(values[i] - at) <= eps) {
      values[i] = at;
      samples[i] = sample;
      return;
    }
    if (values[i] > at) {
      values.splice(i, 0, at);
      samples.splice(i, 0, sample);
      return;
    }
  }
  values.push(at);
  samples.push(sample);
}

export function unionKeys(values: number[][]): number[] {
  const found = new Set<number>();
  for (const list of values) for (const value of list) found.add(value);
  return [...found].sort((a, b) => a - b);
}

export function centroid(points: Vec2[]): Vec2 {
  if (points.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  const n = points.length;
  return { x: x / n, y: y / n };
}

/** Polar blend so in-betweens arc instead of collapsing along the chord. */
export function lerpPointsExtended(a: Vec2[], b: Vec2[], t: number): Vec2[] {
  const ca = centroid(a);
  const cb = centroid(b);
  const c = { x: lerp(ca.x, cb.x, t), y: lerp(ca.y, cb.y, t) };
  return a.map((p, i) => {
    const q = b[i] ?? p;
    const ax = p.x - ca.x;
    const ay = p.y - ca.y;
    const bx = q.x - cb.x;
    const by = q.y - cb.y;
    const ar = Math.hypot(ax, ay);
    const br = Math.hypot(bx, by);
    let da = Math.atan2(by, bx) - Math.atan2(ay, ax);
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    const r = ar + (br - ar) * t;
    const ang = Math.atan2(ay, ax) + da * t;
    return { x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r };
  });
}
