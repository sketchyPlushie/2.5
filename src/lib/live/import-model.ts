import { canvasFromRgba, makeMesh } from "./mesh-build";
import { gridPoints } from "./math";
import { parsePsd } from "./psd";
import { buildSample, STUDIO_PARAMS } from "./sample";
import { fitMeshGrid } from "./pro";
import type { Model, RotationDeformer, Vec2, WarpDeformer } from "./types";

function blank(name: string, width: number, height: number): Model {
  return {
    name,
    width,
    height,
    images: {},
    deformers: [],
    meshes: [],
    parameters: STUDIO_PARAMS.map((p) => ({ ...p })),
    rotTracks: {},
    warpTracks: {},
    meshTracks: {},
    physics: [],
  };
}

function layerMesh(
  model: Model,
  name: string,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  z: number,
) {
  const w = canvas.width;
  const h = canvas.height;
  const safe = name.replace(/\s+/g, " ").trim().slice(0, 48) || "Layer";
  const n = model.meshes.length + 1;
  const rotId = `d${n}`;
  const meshId = `m${n}`;
  const pivot = { x: x + w / 2, y: y + h / 2 };
  model.deformers.push({
    id: rotId,
    kind: "rotation",
    name: safe,
    parentId: null,
    pivot,
    z,
  });
  const grid = fitMeshGrid(w, h);
  const cols = grid.cols;
  const rows = grid.rows;
  model.images[meshId] = canvas;
  const mesh = makeMesh(meshId, safe, rotId, { canvas, x, y, w, h }, cols, rows, z, meshId);
  model.meshes.push(mesh);
}

export async function filesToModel(files: File[]): Promise<Model> {
  if (files.length === 0) throw new Error("Choose a PSD or some PNGs.");
  const psd = files.find((f) => /psd$/i.test(f.name) || f.type === "image/vnd.adobe.photoshop");
  if (psd && files.length === 1) {
    const parsed = await parsePsd(await psd.arrayBuffer());
    const model = blank(psd.name.replace(/\.psd$/i, ""), parsed.width, parsed.height);
    parsed.layers.forEach((layer, i) => {
      const canvas = canvasFromRgba(layer.rgba, layer.width, layer.height);
      layerMesh(model, layer.name, canvas, layer.left, layer.top, i + 1);
    });
    return model;
  }
  const images = files.filter((f) => f.type.startsWith("image/") && !/psd$/i.test(f.name));
  if (images.length === 0) throw new Error("Import a PSD, or PNG layers exported at the same canvas size.");
  const canvases = await Promise.all(images.map(loadCanvas));
  const same = canvases.every((c) => c.width === canvases[0].width && c.height === canvases[0].height);
  const width = same ? canvases[0].width : Math.max(...canvases.map((c) => c.width));
  const height = same ? canvases[0].height : Math.max(...canvases.map((c) => c.height));
  const model = blank(images.length === 1 ? images[0].name : "Imported art", width, height);
  canvases.forEach((canvas, i) => {
    const x = same ? 0 : (width - canvas.width) / 2;
    const y = same ? 0 : (height - canvas.height) / 2;
    layerMesh(model, images[i].name.replace(/\.[^.]+$/, ""), canvas, x, y, i + 1);
  });
  return model;
}

function loadCanvas(file: File) {
  return new Promise<HTMLCanvasElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext("2d")?.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Couldn't read ${file.name}.`));
    };
    img.src = url;
  });
}

export function cycleParent(model: Model, id: string, parentId: string | null) {
  if (parentId === id) return;
  let walk: string | null = parentId;
  let guard = 0;
  while (walk && guard++ < 40) {
    if (walk === id) return;
    const d = model.deformers.find((item) => item.id === walk);
    walk = d?.parentId ?? null;
  }
  const deformer = model.deformers.find((item) => item.id === id);
  if (deformer) deformer.parentId = parentId;
  const mesh = model.meshes.find((item) => item.id === id);
  if (mesh) mesh.parentId = parentId;
}

export function addRotation(model: Model, selectedId: string | null) {
  const mesh = model.meshes.find((item) => item.id === selectedId);
  const parent = model.deformers.find((item) => item.id === selectedId);
  const source = mesh?.origin ?? (parent && parent.kind === "warp" ? parent.origin : null);
  const pivot = centroid(source) ?? { x: model.width / 2, y: model.height / 2 };
  const id = uid("rot");
  const deformer: RotationDeformer = {
    id,
    kind: "rotation",
    name: "Rotation",
    parentId: mesh?.parentId ?? parent?.parentId ?? null,
    pivot,
    z: model.deformers.length,
  };
  model.deformers.push(deformer);
  if (mesh) mesh.parentId = id;
  return id;
}

export function addWarp(model: Model, selectedId: string | null) {
  const mesh = model.meshes.find((item) => item.id === selectedId);
  const pts = mesh?.origin;
  const rect = pts
    ? pad(bounds(pts), 8)
    : { x: model.width / 2 - 80, y: model.height / 2 - 80, w: 160, h: 160 };
  const id = uid("warp");
  const warp: WarpDeformer = {
    id,
    kind: "warp",
    name: "Warp",
    parentId: mesh?.parentId ?? null,
    cols: 3,
    rows: 3,
    rect,
    origin: gridPoints(rect.x, rect.y, rect.w, rect.h, 3, 3),
    z: model.deformers.length,
  };
  model.deformers.push(warp);
  if (mesh) mesh.parentId = id;
  return id;
}

export function addPhysics(model: Model, targetId: string) {
  const target = model.deformers.find((item) => item.id === targetId && item.kind === "rotation");
  if (!target || target.kind !== "rotation") return;
  if (model.physics.some((item) => item.targetId === targetId)) return;
  const parent = model.deformers.find((item) => item.id === target.parentId && item.kind === "rotation");
  const inputId = parent?.id ?? model.deformers.find((item) => item.kind === "rotation" && item.id !== targetId)?.id ?? targetId;
  model.physics.push({
    id: uid("phy"),
    name: target.name,
    targetId,
    inputId,
    stiffness: 36,
    damping: 6.5,
    inertia: 1.1,
    wind: 30,
    limit: 28,
    phase: Math.random() * Math.PI * 2,
  });
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 7)}`;
}

function centroid(pts: Vec2[] | null): Vec2 | null {
  if (!pts || pts.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

function bounds(pts: Vec2[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function pad(rect: { x: number; y: number; w: number; h: number }, n: number) {
  return { x: rect.x - n, y: rect.y - n, w: rect.w + n * 2, h: rect.h + n * 2 };
}

export type PackedModel = {
  version: 1;
  name: string;
  width: number;
  height: number;
  images: Record<string, string>;
  deformers: Model["deformers"];
  meshes: Model["meshes"];
  parameters: Model["parameters"];
  rotTracks: Model["rotTracks"];
  warpTracks: Model["warpTracks"];
  meshTracks: Model["meshTracks"];
  physics: Model["physics"];
  orderTracks?: Model["orderTracks"];
  colorTracks?: Model["colorTracks"];
  opacityTracks?: Model["opacityTracks"];
  orderCorners?: Model["orderCorners"];
  gridCorners?: Model["gridCorners"];
};

export function packModel(model: Model): PackedModel {
  const images: Record<string, string> = {};
  for (const [id, canvas] of Object.entries(model.images)) images[id] = canvas.toDataURL("image/png");
  return {
    version: 1,
    name: model.name,
    width: model.width,
    height: model.height,
    images,
    deformers: model.deformers,
    meshes: model.meshes,
    parameters: model.parameters,
    rotTracks: model.rotTracks,
    warpTracks: model.warpTracks,
    meshTracks: model.meshTracks,
    physics: model.physics,
    orderTracks: model.orderTracks ?? {},
    colorTracks: model.colorTracks ?? {},
    opacityTracks: model.opacityTracks ?? {},
    orderCorners: model.orderCorners ?? [],
    gridCorners: model.gridCorners ?? [],
  };
}

export async function unpackModel(data: PackedModel): Promise<Model> {
  const images: Record<string, HTMLCanvasElement> = {};
  await Promise.all(
    Object.entries(data.images).map(async ([id, url]) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext("2d")?.drawImage(img, 0, 0);
      images[id] = canvas;
    }),
  );
  return {
    name: data.name,
    width: data.width,
    height: data.height,
    images,
    deformers: data.deformers,
    meshes: data.meshes,
    parameters: data.parameters?.length ? data.parameters : STUDIO_PARAMS.map((p) => ({ ...p })),
    rotTracks: data.rotTracks ?? {},
    warpTracks: data.warpTracks ?? {},
    meshTracks: data.meshTracks ?? {},
    physics: data.physics ?? [],
    orderTracks: data.orderTracks ?? {},
    colorTracks: data.colorTracks ?? {},
    opacityTracks: data.opacityTracks ?? {},
    orderCorners: data.orderCorners ?? [],
    gridCorners: data.gridCorners ?? [],
  };
}

export function sampleAgain() {
  return buildSample();
}
