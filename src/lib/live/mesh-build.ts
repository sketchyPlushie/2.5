import { gridPoints } from "./math";
import type { ArtMesh, Vec2 } from "./types";

export type Painted = {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
};

const SCALE = 2;

export function paint(
  x: number,
  y: number,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Painted {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * SCALE));
  canvas.height = Math.max(1, Math.round(h * SCALE));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  draw(ctx);
  return { canvas, x, y, w, h };
}

export function canvasFromRgba(rgba: Uint8ClampedArray, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  if (width > 0 && height > 0) {
    const pixels = new Uint8ClampedArray(width * height * 4);
    pixels.set(rgba.subarray(0, pixels.length));
    ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
  }
  return canvas;
}

function alphaKeep(painted: Painted, origin: Vec2[]): (ia: number, ib: number, ic: number) => boolean {
  const ctx = painted.canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return () => true;
  const { data, width, height } = ctx.getImageData(0, 0, painted.canvas.width, painted.canvas.height);
  const sample = (vx: number, vy: number) => {
    const sx = Math.round(((vx - painted.x) / painted.w) * (width - 1));
    const sy = Math.round(((vy - painted.y) / painted.h) * (height - 1));
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return 0;
    return data[(sy * width + sx) * 4 + 3];
  };
  return (ia: number, ib: number, ic: number) => {
    const a = origin[ia];
    const b = origin[ib];
    const c = origin[ic];
    const cx = (a.x + b.x + c.x) / 3;
    const cy = (a.y + b.y + c.y) / 3;
    return sample(a.x, a.y) > 10 || sample(b.x, b.y) > 10 || sample(c.x, c.y) > 10 || sample(cx, cy) > 14;
  };
}

export function makeMesh(
  id: string,
  name: string,
  parentId: string | null,
  painted: Painted,
  cols: number,
  rows: number,
  z: number,
  imageId: string,
): ArtMesh {
  const origin = gridPoints(painted.x, painted.y, painted.w, painted.h, cols, rows);
  const uvs = gridPoints(0, 0, 1, 1, cols, rows);
  const keep = alphaKeep(painted, origin);
  const stride = cols + 1;
  const indices: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (keep(a, c, b)) indices.push(a, c, b);
      if (keep(b, c, d)) indices.push(b, c, d);
    }
  }
  if (indices.length === 0) {
    indices.push(0, stride, 1);
  }
  return {
    id,
    name,
    parentId,
    cols,
    rows,
    origin,
    uvs,
    indices,
    imageId,
    opacity: 1,
    visible: true,
    z,
  };
}

export function boundsOf(points: Vec2[]): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 10, h: 10 };
  return { x: minX, y: minY, w: Math.max(8, maxX - minX), h: Math.max(8, maxY - minY) };
}
