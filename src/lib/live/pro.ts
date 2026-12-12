import { blendRotation, blendWarp } from "./evaluate";
import { keyMesh, keyRotation, keyWarp } from "./key";
import { insertSorted, sampleTrack } from "./math";
import { boundsOf } from "./mesh-build";
import { clonePoints, IDENTITY_ROT, type Model, type RotationPose, type Vec2 } from "./types";
import { bump, live, pushLog } from "@/components/studio/store";

export const meshPreset = { cols: 0, rows: 0 };

/** Grid density with no product cap. The only stop is the 16-bit index buffer. */
export function fitMeshGrid(width: number, height: number) {
  let cols = meshPreset.cols > 0 ? meshPreset.cols : Math.max(2, Math.round(width / 28));
  let rows = meshPreset.rows > 0 ? meshPreset.rows : Math.max(2, Math.round(height / 28));
  cols = Math.max(1, Math.round(cols));
  rows = Math.max(1, Math.round(rows));
  const asked = cols * rows;
  while (cols * rows * 6 > 60000 && (cols > 1 || rows > 1)) {
    if (cols >= rows && cols > 1) cols -= 1;
    else if (rows > 1) rows -= 1;
    else break;
  }
  return { cols, rows, clamped: cols * rows < asked };
}

export function sequenceIndex(time: number, count: number) {
  if (count <= 0) return 0;
  const keys = [...live.sequenceKeys].sort((a, b) => a.t - b.t);
  const wrap = (frame: number) => ((Math.round(frame) % count) + count) % count;
  if (keys.length === 0) return wrap(time * Math.max(0.1, live.sequenceRate) * 12);
  if (time <= keys[0].t) return wrap(keys[0].frame);
  const last = keys[keys.length - 1];
  if (time >= last.t) return wrap(last.frame);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (time >= a.t && time <= b.t) {
      const u = (time - a.t) / (b.t - a.t || 1);
      return wrap(a.frame + (b.frame - a.frame) * u);
    }
  }
  return wrap(keys[0].frame);
}

const SEAT_KEY = "forma-seats";
const DEVICE_KEY = "forma-device";

export function thisDeviceId() {
  if (typeof localStorage === "undefined") return "";
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function readSeats(): { id: string; name: string }[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(SEAT_KEY) ?? "[]") as { id: string; name: string }[];
    return Array.isArray(parsed) ? parsed.filter((seat) => seat && typeof seat.id === "string").slice(0, 2) : [];
  } catch {
    return [];
  }
}

function writeSeats(seats: { id: string; name: string }[]) {
  localStorage.setItem(SEAT_KEY, JSON.stringify(seats.slice(0, 2)));
}

export function claimSeat(name: string) {
  const id = thisDeviceId();
  const label = name.trim() || "This browser";
  const seats = readSeats();
  const mine = seats.find((seat) => seat.id === id);
  if (mine) {
    mine.name = label;
    writeSeats(seats);
    return `Updated “${label}”. This list lives in this browser only.`;
  }
  if (seats.length >= 2) return "Two names are already saved here. Remove one first. This does not lock another computer.";
  seats.push({ id, name: label });
  writeSeats(seats);
  return `Saved “${label}” as seat ${seats.length} of 2.`;
}

export function forgetSeat(id: string) {
  writeSeats(readSeats().filter((seat) => seat.id !== id));
  return "Removed that seat from this browser.";
}

export type FormClip =
  | { kind: "rotation"; pose: RotationPose }
  | { kind: "warp"; points: Vec2[] }
  | { kind: "mesh"; points: Vec2[]; opacity: number; z: number };

export type MeshClip = {
  cols: number;
  rows: number;
  origin: Vec2[];
  uvs: Vec2[];
  indices: number[];
};

const numLerp = (a: number, b: number, t: number) => a + (b - a) * t;

function say(message: string) {
  live.status = message;
  pushLog(message);
  bump();
}

function armed(model: Model) {
  const param = model.parameters.find((item) => item.id === live.armedParamId) ?? model.parameters[0];
  if (!param) return null;
  live.armedParamId = param.id;
  const at = live.values[param.id] ?? param.defaultValue;
  if (live.lockDefault && Math.abs(at - param.defaultValue) < 1e-2) {
    say("Default form is locked. Move the parameter off its default first.");
    return null;
  }
  return { param, at };
}

function partnerName(name: string) {
  const pairs: [RegExp, string][] = [
    [/ Left$/, " Right"],
    [/ Right$/, " Left"],
    [/ left$/, " right"],
    [/ right$/, " left"],
    [/ L$/, " R"],
    [/ R$/, " L"],
  ];
  for (const [pattern, next] of pairs) {
    if (pattern.test(name)) return name.replace(pattern, next);
  }
  return null;
}

function partnerOf(model: Model, id: string) {
  const deformer = model.deformers.find((item) => item.id === id);
  const mesh = model.meshes.find((item) => item.id === id);
  const name = deformer?.name ?? mesh?.name;
  if (!name) return null;
  const other = partnerName(name);
  if (!other) return null;
  return (
    model.deformers.find((item) => item.name === other && item.kind === deformer?.kind) ??
    model.meshes.find((item) => item.name === other) ??
    null
  );
}

function mirrorPoints(source: Vec2[], into: Vec2[]) {
  const from = boundsOf(source);
  const to = boundsOf(into);
  const fx = from.x + from.w / 2;
  const tx = to.x + to.w / 2;
  return source.map((p) => ({
    x: tx - (p.x - fx),
    y: p.y - from.y + to.y,
  }));
}

export function keyDrawOrder(model: Model) {
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  const slot = mesh ? armed(model) : null;
  if (!mesh || !slot) {
    if (mesh) return;
    say("Select an art mesh to key its draw order.");
    return;
  }
  const list = ((model.orderTracks ??= {})[mesh.id] ??= []);
  let track = list.find((item) => item.paramId === slot.param.id);
  if (!track) {
    track = { paramId: slot.param.id, values: [], samples: [] };
    list.push(track);
  }
  if (!track.values.some((v) => Math.abs(v - slot.param.defaultValue) < 1e-3) && Math.abs(slot.at - slot.param.defaultValue) > 1e-3) {
    insertSorted(track.values, track.samples, slot.param.defaultValue, mesh.z);
  }
  insertSorted(track.values, track.samples, slot.at, mesh.z);
  say(`Draw order ${mesh.z} keyed on ${slot.param.name}.`);
}

export function keyOrderCorner(model: Model) {
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  const a = model.parameters.find((item) => item.id === live.matrixA);
  const b = model.parameters.find((item) => item.id === live.matrixB);
  if (!mesh || !a || !b || a.id === b.id) {
    say("Select an art mesh and two different parameters.");
    return;
  }
  const at: [number, number] = [live.values[a.id] ?? a.defaultValue, live.values[b.id] ?? b.defaultValue];
  const corners = (model.orderCorners ??= []);
  const found = corners.find(
    (item) =>
      item.meshId === mesh.id &&
      item.params[0] === a.id &&
      item.params[1] === b.id &&
      Math.abs(item.at[0] - at[0]) < 0.05 &&
      Math.abs(item.at[1] - at[1]) < 0.05,
  );
  if (found) found.order = mesh.z;
  else corners.push({ meshId: mesh.id, params: [a.id, b.id], at, order: mesh.z });
  say(`Draw order ${mesh.z} at ${a.name} ${at[0].toFixed(1)}, ${b.name} ${at[1].toFixed(1)}.`);
}

export function keyColors(model: Model) {
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  const slot = mesh ? armed(model) : null;
  if (!mesh || !slot) {
    if (!mesh) say("Select an art mesh to key its color.");
    return;
  }
  const multiply = mesh.multiply ?? [1, 1, 1];
  const screen = mesh.screen ?? [0, 0, 0];
  const list = ((model.colorTracks ??= {})[mesh.id] ??= []);
  let track = list.find((item) => item.paramId === slot.param.id);
  if (!track) {
    track = { paramId: slot.param.id, values: [], multiply: [], screen: [] };
    list.push(track);
  }
  const put = (at: number, mul: [number, number, number], scr: [number, number, number]) => {
    const index = track.values.findIndex((v) => Math.abs(v - at) < 1e-3);
    if (index >= 0) {
      track.multiply[index] = mul;
      track.screen[index] = scr;
      track.values[index] = at;
      return;
    }
    let i = 0;
    while (i < track.values.length && track.values[i] < at) i++;
    track.values.splice(i, 0, at);
    track.multiply.splice(i, 0, mul);
    track.screen.splice(i, 0, scr);
  };
  if (!track.values.some((v) => Math.abs(v - slot.param.defaultValue) < 1e-3) && Math.abs(slot.at - slot.param.defaultValue) > 1e-3) {
    put(slot.param.defaultValue, [1, 1, 1], [0, 0, 0]);
  }
  put(slot.at, [...multiply], [...screen]);
  say(`Multiply and screen keyed on ${slot.param.name}.`);
}

export function copyForm(model: Model) {
  const id = live.selectedId;
  if (!id) {
    say("Select an object to copy.");
    return;
  }
  const paramId = live.armedParamId ?? model.parameters[0]?.id;
  const deformer = model.deformers.find((item) => item.id === id);
  if (deformer?.kind === "rotation") {
    const pose = paramId ? blendRotation(model, live.values, id, 0) : { ...IDENTITY_ROT };
    live.formClip = { kind: "rotation", pose: { ...pose } };
    say(`Copied ${deformer.name}.`);
    return;
  }
  if (deformer?.kind === "warp") {
    const points = paramId ? blendWarp(model, live.values, deformer) : clonePoints(deformer.origin);
    live.formClip = { kind: "warp", points: clonePoints(points) };
    say(`Copied ${deformer.name}.`);
    return;
  }
  const mesh = model.meshes.find((item) => item.id === id);
  if (!mesh) return;
  const points = meshPoints(model, mesh.id);
  live.formClip = { kind: "mesh", points, opacity: mesh.opacity, z: mesh.z };
  say(`Copied ${mesh.name}.`);
}

function meshPoints(model: Model, id: string) {
  const mesh = model.meshes.find((item) => item.id === id);
  if (!mesh) return [];
  const local = clonePoints(mesh.origin);
  for (const track of model.meshTracks[id] ?? []) {
    if (track.values.length === 0) continue;
    const param = model.parameters.find((item) => item.id === track.paramId);
    if (!param) continue;
    const value = live.values[track.paramId] ?? param.defaultValue;
    const blended = sampleTrack(track.values, track.poses, value, (a, b, t) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t })));
    const base = sampleTrack(track.values, track.poses, param.defaultValue, (a, b, t) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t })));
    for (let i = 0; i < local.length; i++) {
      if (!blended[i] || !base[i]) continue;
      local[i].x += blended[i].x - base[i].x;
      local[i].y += blended[i].y - base[i].y;
    }
  }
  return local;
}

export function pasteForm(model: Model, blend = false) {
  const clip = live.formClip;
  const slot = armed(model);
  const id = live.selectedId;
  if (!clip || !slot || !id) {
    if (!clip) say("Copy a form first.");
    return;
  }
  if (clip.kind === "rotation") {
    const deformer = model.deformers.find((item) => item.id === id && item.kind === "rotation");
    if (!deformer) {
      say("Paste a rotation form onto a rotation deformer.");
      return;
    }
    const current = blendRotation(model, live.values, id, 0);
    const pose = blend ? lerpPose(current, clip.pose, 0.5) : clip.pose;
    keyRotation(model, live.values, id, slot.param.id, slot.at, pose);
  } else if (clip.kind === "warp") {
    const deformer = model.deformers.find((item) => item.id === id && item.kind === "warp");
    if (!deformer || deformer.kind !== "warp" || deformer.origin.length !== clip.points.length) {
      say("Paste a warp form onto a warp deformer with the same cage.");
      return;
    }
    const current = blendWarp(model, live.values, deformer);
    const points = blend ? current.map((p, i) => ({ x: (p.x + clip.points[i].x) / 2, y: (p.y + clip.points[i].y) / 2 })) : clip.points;
    keyWarp(model, live.values, id, slot.param.id, slot.at, points);
  } else {
    const mesh = model.meshes.find((item) => item.id === id);
    if (!mesh || mesh.origin.length !== clip.points.length) {
      say("Paste a mesh form onto an art mesh with the same vertex count.");
      return;
    }
    const current = meshPoints(model, id);
    const points = blend ? current.map((p, i) => ({ x: (p.x + clip.points[i].x) / 2, y: (p.y + clip.points[i].y) / 2 })) : clip.points;
    keyMesh(model, live.values, id, slot.param.id, slot.at, points);
    if (!blend) {
      mesh.opacity = clip.opacity;
      mesh.z = clip.z;
    } else {
      mesh.opacity = (mesh.opacity + clip.opacity) / 2;
      mesh.z = Math.round((mesh.z + clip.z) / 2);
    }
  }
  say(blend ? "Blended the copied form halfway onto this key." : "Pasted the form onto this key.");
}

function lerpPose(a: RotationPose, b: RotationPose, t: number): RotationPose {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + (b.angle - a.angle) * t,
    scaleX: a.scaleX + (b.scaleX - a.scaleX) * t,
    scaleY: a.scaleY + (b.scaleY - a.scaleY) * t,
  };
}

export function copyMesh(model: Model) {
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  if (!mesh) {
    say("Select an art mesh to copy.");
    return;
  }
  live.meshClip = {
    cols: mesh.cols,
    rows: mesh.rows,
    origin: clonePoints(mesh.origin),
    uvs: clonePoints(mesh.uvs),
    indices: [...mesh.indices],
  };
  say(`Copied the mesh of ${mesh.name}.`);
}

export function pasteMesh(model: Model, invert: boolean) {
  const clip = live.meshClip;
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  if (!clip || !mesh) {
    if (!clip) say("Copy a mesh first.");
    return;
  }
  if (mesh.origin.length === clip.origin.length) {
    const placed = invert ? mirrorPoints(clip.origin, mesh.origin) : clip.origin.map((p, i) => ({ x: mesh.origin[i].x + (p.x - clip.origin[i].x), y: mesh.origin[i].y + (p.y - clip.origin[i].y) }));
    const slot = armed(model);
    if (slot) keyMesh(model, live.values, mesh.id, slot.param.id, slot.at, placed);
    else mesh.origin = placed;
    say(invert ? `Mirrored the mesh onto ${mesh.name}.` : `Pasted the mesh onto ${mesh.name}.`);
    return;
  }
  mesh.cols = clip.cols;
  mesh.rows = clip.rows;
  mesh.indices = [...clip.indices];
  mesh.uvs = clonePoints(clip.uvs);
  mesh.origin = invert ? mirrorPoints(clip.origin, clip.origin) : clonePoints(clip.origin);
  say(`Rebuilt ${mesh.name}. Vertex counts differed, so the UVs were copied too.`);
}

export function mirrorKeyed(model: Model, id: string, paramId: string) {
  const source = model.deformers.find((item) => item.id === id) ?? model.meshes.find((item) => item.id === id);
  const partner = partnerOf(model, id);
  if (!source || !partner) return "No L/R partner to mirror.";
  const param = model.parameters.find((item) => item.id === paramId);
  if (!param) return "";
  const at = live.values[paramId] ?? param.defaultValue;
  if ("kind" in source && source.kind === "rotation" && "kind" in partner && partner.kind === "rotation") {
    const pose = blendRotation(model, live.values, id, 0);
    keyRotation(model, live.values, partner.id, paramId, at, { ...pose, x: -pose.x, angle: -pose.angle });
    return `Mirrored onto ${partner.name}.`;
  }
  if ("kind" in source && source.kind === "warp" && "kind" in partner && partner.kind === "warp") {
    const points = blendWarp(model, live.values, source);
    const mirrored = mirrorPoints(points, partner.origin);
    if (mirrored.length !== partner.origin.length) return "Mirror cages do not match.";
    keyWarp(model, live.values, partner.id, paramId, at, mirrored);
    return `Mirrored onto ${partner.name}.`;
  }
  if (!("kind" in source) && !("kind" in partner)) {
    const points = meshPoints(model, id);
    const mirrored = mirrorPoints(points, partner.origin);
    if (mirrored.length !== partner.origin.length) return "Mirror meshes do not match.";
    keyMesh(model, live.values, partner.id, paramId, at, mirrored);
    return `Mirrored onto ${partner.name}.`;
  }
  return "The partner is a different kind of object.";
}

export function bakeParent(model: Model) {
  const parent = model.deformers.find((item) => item.id === live.selectedId);
  if (!parent) {
    say("Select a deformer to bake into its children.");
    return;
  }
  const meshes = model.meshes.filter((item) => item.parentId === parent.id);
  const deformers = model.deformers.filter((item) => item.parentId === parent.id);
  if (meshes.length + deformers.length === 0) {
    say("That deformer has no children.");
    return;
  }
  const defaults: Record<string, number> = {};
  for (const param of model.parameters) defaults[param.id] = param.defaultValue;
  if (parent.kind === "rotation") {
    const rest = blendRotation(model, defaults, parent.id, 0);
    for (const mesh of meshes) {
      const old = clonePoints(mesh.origin);
      mesh.origin = old.map((p) => applyRotPoint(p, rest, parent.pivot));
      for (const track of model.rotTracks[parent.id] ?? []) {
        track.values.forEach((at, index) => {
          keyMesh(model, defaults, mesh.id, track.paramId, at, old.map((p) => applyRotPoint(p, track.poses[index], parent.pivot)));
        });
      }
      mesh.parentId = parent.parentId;
    }
    for (const child of deformers) {
      if (child.kind === "warp") {
        const old = clonePoints(child.origin);
        child.origin = old.map((p) => applyRotPoint(p, rest, parent.pivot));
        for (const track of model.rotTracks[parent.id] ?? []) {
          track.values.forEach((at, index) => {
            keyWarp(model, defaults, child.id, track.paramId, at, old.map((p) => applyRotPoint(p, track.poses[index], parent.pivot)));
          });
        }
      } else child.pivot = applyRotPoint(child.pivot, rest, parent.pivot);
      child.parentId = parent.parentId;
    }
  } else {
    const rest = blendWarp(model, defaults, parent);
    for (const mesh of meshes) {
      const old = clonePoints(mesh.origin);
      mesh.origin = old.map((p) => applyWarpPoint(p, rest, parent));
      for (const track of model.warpTracks[parent.id] ?? []) {
        track.values.forEach((at, index) => {
          keyMesh(model, defaults, mesh.id, track.paramId, at, old.map((p) => applyWarpPoint(p, track.poses[index], parent)));
        });
      }
      mesh.parentId = parent.parentId;
    }
    for (const child of deformers) {
      if (child.kind === "warp") {
        child.origin = child.origin.map((p) => applyWarpPoint(p, rest, parent));
      }
      child.parentId = parent.parentId;
    }
  }
  model.deformers = model.deformers.filter((item) => item.id !== parent.id);
  delete model.rotTracks[parent.id];
  delete model.warpTracks[parent.id];
  live.selectedId = meshes[0]?.id ?? deformers[0]?.id ?? null;
  say(`Baked ${parent.name} into its children and removed it.`);
}

function applyRotPoint(p: Vec2, pose: RotationPose, pivot: Vec2): Vec2 {
  const rad = (pose.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const x = (p.x - pivot.x) * pose.scaleX;
  const y = (p.y - pivot.y) * pose.scaleY;
  return { x: pivot.x + pose.x + x * c - y * s, y: pivot.y + pose.y + x * s + y * c };
}

function applyWarpPoint(p: Vec2, cage: Vec2[], warp: { cols: number; rows: number; rect: { x: number; y: number; w: number; h: number } }) {
  const u = warp.rect.w === 0 ? 0 : (p.x - warp.rect.x) / warp.rect.w;
  const v = warp.rect.h === 0 ? 0 : (p.y - warp.rect.y) / warp.rect.h;
  const x = Math.max(0, Math.min(warp.cols - 0.0001, u * warp.cols));
  const y = Math.max(0, Math.min(warp.rows - 0.0001, v * warp.rows));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const tx = x - i;
  const ty = y - j;
  const stride = warp.cols + 1;
  const at = (cx: number, cy: number) => cage[cy * stride + cx] ?? p;
  const a = at(i, j);
  const b = at(i + 1, j);
  const c = at(i, j + 1);
  const d = at(i + 1, j + 1);
  return {
    x: a.x * (1 - tx) * (1 - ty) + b.x * tx * (1 - ty) + c.x * (1 - tx) * ty + d.x * tx * ty,
    y: a.y * (1 - tx) * (1 - ty) + b.y * tx * (1 - ty) + c.y * (1 - tx) * ty + d.y * tx * ty,
  };
}

export function sortParameterStructure(model: Model) {
  const order = new Map(model.parameters.map((param, index) => [param.id, index]));
  const sort = <T extends { paramId: string }>(list: T[]) => list.sort((a, b) => (order.get(a.paramId) ?? 0) - (order.get(b.paramId) ?? 0));
  for (const list of Object.values(model.rotTracks)) sort(list);
  for (const list of Object.values(model.warpTracks)) sort(list);
  for (const list of Object.values(model.meshTracks)) sort(list);
  for (const list of Object.values(model.orderTracks ?? {})) sort(list);
  for (const list of Object.values(model.colorTracks ?? {})) sort(list);
  say("Parameter tracks now follow the parameter list.");
}

export function scaleModel(model: Model, factor: number) {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) {
    say("Enter a scale other than 1.");
    return;
  }
  const point = (p: Vec2) => {
    p.x *= factor;
    p.y *= factor;
  };
  model.width *= factor;
  model.height *= factor;
  for (const deformer of model.deformers) {
    if (deformer.kind === "rotation") point(deformer.pivot);
    else {
      deformer.origin.forEach(point);
      deformer.rect.x *= factor;
      deformer.rect.y *= factor;
      deformer.rect.w *= factor;
      deformer.rect.h *= factor;
    }
  }
  for (const mesh of model.meshes) mesh.origin.forEach(point);
  for (const tracks of Object.values(model.rotTracks)) {
    for (const track of tracks) for (const pose of track.poses) {
      pose.x *= factor;
      pose.y *= factor;
    }
  }
  for (const tracks of [...Object.values(model.warpTracks), ...Object.values(model.meshTracks)]) {
    for (const track of tracks) for (const pose of track.poses) pose.forEach(point);
  }
  say(`Scaled the model by ${factor}.`);
}

export function modelToCsv(model: Model) {
  const lines = ["id,kind,name"];
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  for (const mesh of model.meshes) lines.push([mesh.id, "mesh", cell(mesh.name)].join(","));
  for (const deformer of model.deformers) lines.push([deformer.id, deformer.kind, cell(deformer.name)].join(","));
  for (const param of model.parameters) lines.push([param.id, "parameter", cell(param.name)].join(","));
  return lines.join("\n");
}

export function applyCsv(model: Model, text: string) {
  let renamed = 0;
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const match = line.match(/^([^,]+),([^,]+),(.*)$/);
    if (!match) continue;
    const id = match[1].trim();
    let name = match[3].trim();
    if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1).replaceAll('""', '"');
    const mesh = model.meshes.find((item) => item.id === id);
    const deformer = model.deformers.find((item) => item.id === id);
    const param = model.parameters.find((item) => item.id === id);
    const target = mesh ?? deformer ?? param;
    if (!target || target.name === name) continue;
    target.name = name;
    renamed += 1;
  }
  say(renamed ? `Renamed ${renamed} objects from the CSV.` : "The CSV matched nothing to rename.");
  return renamed;
}

export function zipStore(files: { name: string; data: Uint8Array }[]) {
  const crcTable = makeCrc();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const encoder = new TextEncoder();
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(crcTable, file.data);
    const local = new Uint8Array(30 + name.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, file.data.length, true);
    view.setUint32(22, file.data.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, file.data);
    const dir = new Uint8Array(46 + name.length);
    const dirView = new DataView(dir.buffer);
    dirView.setUint32(0, 0x02014b50, true);
    dirView.setUint16(4, 20, true);
    dirView.setUint16(6, 20, true);
    dirView.setUint32(16, crc, true);
    dirView.setUint32(20, file.data.length, true);
    dirView.setUint32(24, file.data.length, true);
    dirView.setUint16(28, name.length, true);
    dirView.setUint32(42, offset, true);
    dir.set(name, 46);
    central.push(dir);
    offset += local.length + file.data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const blobParts = [...parts, ...central, end];
  const size = blobParts.reduce((sum, part) => sum + part.length, 0);
  const buffer = new ArrayBuffer(size);
  const view = new Uint8Array(buffer);
  let cursor = 0;
  for (const part of blobParts) {
    view.set(part, cursor);
    cursor += part.length;
  }
  return new Blob([buffer], { type: "application/zip" });
}

function makeCrc() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
}

function crc32(table: Uint32Array, data: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of data) c = table[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function encodeGif(width: number, height: number, frames: Uint8ClampedArray[], delayCs: number) {
  const colorTable = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    colorTable[i * 3] = (i >> 5) * 36;
    colorTable[i * 3 + 1] = ((i >> 2) & 7) * 36;
    colorTable[i * 3 + 2] = (i & 3) * 85;
  }
  const chunks: number[] = [];
  const push = (...bytes: number[]) => chunks.push(...bytes);
  const text = (value: string) => {
    for (const char of value) push(char.charCodeAt(0));
  };
  text("GIF89a");
  push(width & 255, width >> 8, height & 255, height >> 8, 0xf7, 0, 0);
  chunks.push(...colorTable);
  push(0x21, 0xff, 11);
  text("NETSCAPE2.0");
  push(3, 1, 0, 0, 0);
  frames.forEach((frame) => {
    const index = new Uint8Array(width * height);
    for (let i = 0; i < index.length; i++) {
      const r = frame[i * 4];
      const g = frame[i * 4 + 1];
      const b = frame[i * 4 + 2];
      const a = frame[i * 4 + 3];
      index[i] = a < 16 ? 0 : ((r >> 5) << 5) | ((g >> 5) << 2) | (b >> 6);
    }
    push(0x21, 0xf9, 4, 0x08, delayCs & 255, delayCs >> 8, 0, 0);
    push(0x2c, 0, 0, 0, 0, width & 255, width >> 8, height & 255, height >> 8, 0);
    const lzw = gifLzw(index, 8);
    push(8);
    for (let i = 0; i < lzw.length; i += 255) {
      const slice = lzw.subarray(i, Math.min(lzw.length, i + 255));
      push(slice.length, ...slice);
    }
    push(0);
  });
  push(0x3b);
  return new Uint8Array(chunks);
}

function gifLzw(indices: Uint8Array, minCodeSize: number) {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize = minCodeSize + 1;
  let next = eoi + 1;
  const dict = new Map<string, number>();
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  const write = (code: number) => {
    acc |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      out.push(acc & 255);
      acc >>= 8;
      bits -= 8;
    }
  };
  const reset = () => {
    dict.clear();
    codeSize = minCodeSize + 1;
    next = eoi + 1;
  };
  write(clear);
  if (indices.length === 0) {
    write(eoi);
    if (bits) out.push(acc & 255);
    return Uint8Array.from(out);
  }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const key = `${prefix},${indices[i]}`;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    write(prefix);
    if (next < 4096) {
      dict.set(key, next);
      next += 1;
      if (next === 1 << codeSize && codeSize < 12) codeSize += 1;
    } else {
      write(clear);
      reset();
    }
    prefix = indices[i];
  }
  write(prefix);
  write(eoi);
  if (bits) out.push(acc & 255);
  return Uint8Array.from(out);
}

export function sampleOrder(model: Model, meshId: string, fallback: number, values: Record<string, number>) {
  let order = fallback;
  for (const track of model.orderTracks?.[meshId] ?? []) {
    const param = model.parameters.find((item) => item.id === track.paramId);
    if (!param || track.values.length === 0) continue;
    const value = values[track.paramId] ?? param.defaultValue;
    order += sampleTrack(track.values, track.samples, value, numLerp) - sampleTrack(track.values, track.samples, param.defaultValue, numLerp);
  }
  const corners = (model.orderCorners ?? []).filter((item) => item.meshId === meshId);
  if (corners.length >= 2) {
    let acc = 0;
    let weight = 0;
    for (const corner of corners) {
      const a = model.parameters.find((item) => item.id === corner.params[0]);
      const b = model.parameters.find((item) => item.id === corner.params[1]);
      if (!a || !b) continue;
      const dx = ((values[a.id] ?? a.defaultValue) - corner.at[0]) / (a.max - a.min || 1);
      const dy = ((values[b.id] ?? b.defaultValue) - corner.at[1]) / (b.max - b.min || 1);
      const w = 1 / (dx * dx + dy * dy + 1e-4);
      acc += corner.order * w;
      weight += w;
    }
    if (weight > 0) order = acc / weight;
  }
  return Math.round(order);
}

export function samplePaint(model: Model, meshId: string, opacity: number, values: Record<string, number>) {
  const multiply: [number, number, number] = [1, 1, 1];
  const screen: [number, number, number] = [0, 0, 0];
  for (const track of model.colorTracks?.[meshId] ?? []) {
    const param = model.parameters.find((item) => item.id === track.paramId);
    if (!param || track.values.length === 0) continue;
    const value = values[track.paramId] ?? param.defaultValue;
    const mul = sampleColor(track.values, track.multiply, value);
    const baseMul = sampleColor(track.values, track.multiply, param.defaultValue);
    const scr = sampleColor(track.values, track.screen, value);
    const baseScr = sampleColor(track.values, track.screen, param.defaultValue);
    for (let i = 0; i < 3; i++) {
      multiply[i] *= mul[i] / (baseMul[i] || 1);
      screen[i] = 1 - (1 - screen[i]) * (1 - Math.max(0, scr[i] - baseScr[i]));
    }
  }
  let fade = opacity;
  for (const track of model.opacityTracks?.[meshId] ?? []) {
    const param = model.parameters.find((item) => item.id === track.paramId);
    if (!param || track.values.length === 0) continue;
    const value = values[track.paramId] ?? param.defaultValue;
    fade += sampleTrack(track.values, track.samples, value, numLerp) - sampleTrack(track.values, track.samples, param.defaultValue, numLerp);
  }
  return { opacity: Math.max(0, Math.min(1, fade)), multiply, screen };
}

function sampleColor(values: number[], samples: [number, number, number][], at: number): [number, number, number] {
  if (samples.length === 0) return [1, 1, 1];
  if (at <= values[0]) return samples[0];
  if (at >= values[values.length - 1]) return samples[samples.length - 1];
  for (let i = 0; i < values.length - 1; i++) {
    if (at >= values[i] && at <= values[i + 1]) {
      const t = (at - values[i]) / (values[i + 1] - values[i] || 1);
      return [0, 1, 2].map((channel) => samples[i][channel] + (samples[i + 1][channel] - samples[i][channel]) * t) as [
        number,
        number,
        number,
      ];
    }
  }
  return samples[0];
}
