import { applyRot, applyWarp, inverseRot, inverseWarp, lerpPointsExtended, lerpPose, sampleTrack } from "./math";
import { sampleOrder, samplePaint } from "./pro";
import {
  clonePoints,
  IDENTITY_ROT,
  type Deformer,
  type GridCorner,
  type Model,
  type PhysicsState,
  type RotationPose,
  type Vec2,
  type WarpDeformer,
} from "./types";

export type MeshPaint = {
  opacity: number;
  multiply: [number, number, number];
  screen: [number, number, number];
};

export type Frame = {
  verts: Map<string, Vec2[]>;
  warpLocal: Map<string, Vec2[]>;
  warpWorld: Map<string, Vec2[]>;
  pivots: Map<string, Vec2>;
  poses: Map<string, RotationPose>;
  handles: Map<string, Vec2>;
  order: Map<string, number>;
  paint: Map<string, MeshPaint>;
  outside: string[];
};

function lerpPts(a: Vec2[], b: Vec2[], t: number): Vec2[] {
  return a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t }));
}

const paramMaps = new WeakMap<Model["parameters"], Map<string, Model["parameters"][number]>>();

function paramById(model: Model, id: string) {
  const list = model.parameters;
  let map = paramMaps.get(list);
  if (!map || map.size !== list.length) {
    map = new Map(list.map((param) => [param.id, param]));
    paramMaps.set(list, map);
  }
  return map.get(id);
}

export function blendRotation(
  model: Model,
  values: Record<string, number>,
  deformerId: string,
  physicsAngle: number,
  excludeParamId?: string,
): RotationPose {
  const pose: RotationPose = { ...IDENTITY_ROT };
  const tracks = model.rotTracks[deformerId] ?? [];
  for (const track of tracks) {
    if (track.paramId === excludeParamId || track.values.length === 0) continue;
    const param = paramById(model, track.paramId);
    if (!param) continue;
    const value = values[track.paramId] ?? param.defaultValue;
    const blended = sampleTrack(track.values, track.poses, value, lerpPose);
    const base = sampleTrack(track.values, track.poses, param.defaultValue, lerpPose);
    pose.x += blended.x - base.x;
    pose.y += blended.y - base.y;
    pose.angle += blended.angle - base.angle;
    pose.scaleX *= Math.abs(base.scaleX) < 1e-6 ? 1 : blended.scaleX / base.scaleX;
    pose.scaleY *= Math.abs(base.scaleY) < 1e-6 ? 1 : blended.scaleY / base.scaleY;
  }
  pose.angle += physicsAngle;
  return pose;
}

export function blendWarp(
  model: Model,
  values: Record<string, number>,
  warp: WarpDeformer,
  excludeParamId?: string,
  extended = false,
): Vec2[] {
  const pts = clonePoints(warp.origin);
  const mix = extended ? lerpPointsExtended : lerpPts;
  const tracks = model.warpTracks[warp.id] ?? [];
  for (const track of tracks) {
    if (track.paramId === excludeParamId || track.values.length === 0) continue;
    const param = paramById(model, track.paramId);
    if (!param) continue;
    const value = values[track.paramId] ?? param.defaultValue;
    const blended = sampleTrack(track.values, track.poses, value, mix);
    const base = sampleTrack(track.values, track.poses, param.defaultValue, mix);
    for (let i = 0; i < pts.length; i++) {
      const b = blended[i];
      const o = base[i];
      if (!b || !o) continue;
      pts[i].x += b.x - o.x;
      pts[i].y += b.y - o.y;
    }
  }
  applyGridCorners(model, values, warp.id, pts);
  return pts;
}

function deformerMap(model: Model): Map<string, Deformer> {
  return new Map(model.deformers.map((d) => [d.id, d]));
}

export function worldAngle(model: Model, poses: Map<string, RotationPose>, id: string): number {
  const map = deformerMap(model);
  let angle = 0;
  let cur: string | null = id;
  let guard = 0;
  while (cur && guard++ < 32) {
    const d = map.get(cur);
    if (!d) break;
    if (d.kind === "rotation") angle += poses.get(d.id)?.angle ?? 0;
    cur = d.parentId;
  }
  return angle;
}

function ancestors(map: Map<string, Deformer>, parentId: string | null): Deformer[] {
  const list: Deformer[] = [];
  let cur = parentId;
  let guard = 0;
  while (cur && guard++ < 32) {
    const d = map.get(cur);
    if (!d) break;
    list.push(d);
    cur = d.parentId;
  }
  return list;
}

export function evaluate(
  model: Model,
  values: Record<string, number>,
  physicsAngles: Record<string, number>,
  extended = false,
): Frame {
  const map = deformerMap(model);
  const poses = new Map<string, RotationPose>();
  const warpLocal = new Map<string, Vec2[]>();
  const mix = extended ? lerpPointsExtended : lerpPts;

  for (const d of model.deformers) {
    if (d.kind === "rotation") {
      poses.set(d.id, blendRotation(model, values, d.id, physicsAngles[d.id] ?? 0));
    } else {
      warpLocal.set(d.id, blendWarp(model, values, d, undefined, extended));
    }
  }

  const transform = (points: Vec2[], parentId: string | null): Vec2[] => {
    let pts = points;
    const chain = ancestors(map, parentId);
    for (const d of chain) {
      if (d.kind === "rotation") {
        const pose = poses.get(d.id) ?? IDENTITY_ROT;
        pts = pts.map((p) => applyRot(p, pose, d.pivot));
      } else {
        const cage = warpLocal.get(d.id) ?? d.origin;
        pts = pts.map((p) => applyWarp(p, d, cage));
      }
    }
    return pts;
  };

  const verts = new Map<string, Vec2[]>();
  for (const mesh of model.meshes) {
    const local = clonePoints(mesh.origin);
    const tracks = model.meshTracks[mesh.id] ?? [];
    for (const track of tracks) {
      if (track.values.length === 0) continue;
      const param = paramById(model, track.paramId);
      if (!param) continue;
      const value = values[track.paramId] ?? param.defaultValue;
      const blended = sampleTrack(track.values, track.poses, value, mix);
      const base = sampleTrack(track.values, track.poses, param.defaultValue, mix);
      for (let i = 0; i < local.length; i++) {
        const b = blended[i];
        const o = base[i];
        if (!b || !o) continue;
        local[i].x += b.x - o.x;
        local[i].y += b.y - o.y;
      }
    }
    applyGridCorners(model, values, mesh.id, local);
    verts.set(mesh.id, transform(local, mesh.parentId));
  }

  const warpWorld = new Map<string, Vec2[]>();
  const pivots = new Map<string, Vec2>();
  const handles = new Map<string, Vec2>();
  for (const d of model.deformers) {
    if (d.kind === "warp") {
      warpWorld.set(d.id, transform(warpLocal.get(d.id) ?? d.origin, d.parentId));
    } else {
      const pose = poses.get(d.id) ?? IDENTITY_ROT;
      const pivotLocal = applyRot(d.pivot, pose, d.pivot);
      const [pivotWorld] = transform([pivotLocal], d.parentId);
      pivots.set(d.id, pivotWorld);
      const handleLocal = applyRot({ x: d.pivot.x + 64, y: d.pivot.y }, pose, d.pivot);
      const [handleWorld] = transform([handleLocal], d.parentId);
      handles.set(d.id, handleWorld);
    }
  }

  const order = new Map<string, number>();
  const paint = new Map<string, MeshPaint>();
  const outside: string[] = [];
  for (const mesh of model.meshes) {
    order.set(mesh.id, sampleOrder(model, mesh.id, mesh.z, values));
    const tint = samplePaint(model, mesh.id, mesh.opacity, values);
    const baseMul = mesh.multiply ?? [1, 1, 1];
    const baseScr = mesh.screen ?? [0, 0, 0];
    paint.set(mesh.id, {
      opacity: tint.opacity,
      multiply: [
        tint.multiply[0] * baseMul[0],
        tint.multiply[1] * baseMul[1],
        tint.multiply[2] * baseMul[2],
      ],
      screen: [
        1 - (1 - tint.screen[0]) * (1 - baseScr[0]),
        1 - (1 - tint.screen[1]) * (1 - baseScr[1]),
        1 - (1 - tint.screen[2]) * (1 - baseScr[2]),
      ],
    });
    const parent = map.get(mesh.parentId ?? "");
    if (parent?.kind === "warp") {
      const ring = warpRing(parent, warpWorld.get(parent.id) ?? []);
      const pts = verts.get(mesh.id) ?? [];
      if (ring.length > 2 && pts.some((p) => !insidePoly(p, ring))) outside.push(mesh.name);
    }
  }

  return { verts, warpLocal, warpWorld, pivots, poses, handles, order, paint, outside };
}

function warpRing(warp: WarpDeformer, pts: Vec2[]) {
  const { cols, rows } = warp;
  const stride = cols + 1;
  const ring: Vec2[] = [];
  for (let i = 0; i <= cols; i++) if (pts[i]) ring.push(pts[i]);
  for (let j = 1; j <= rows; j++) if (pts[j * stride + cols]) ring.push(pts[j * stride + cols]);
  for (let i = cols - 1; i >= 0; i--) if (pts[rows * stride + i]) ring.push(pts[rows * stride + i]);
  for (let j = rows - 1; j > 0; j--) if (pts[j * stride]) ring.push(pts[j * stride]);
  return ring;
}

function insidePoly(p: Vec2, poly: Vec2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-6) + a.x) inside = !inside;
  }
  return inside;
}

export function worldToParent(
  model: Model,
  frame: Frame,
  parentId: string | null,
  world: Vec2,
): Vec2 {
  const map = deformerMap(model);
  const chain = ancestors(map, parentId).reverse();
  let p = { ...world };
  for (const d of chain) {
    if (d.kind === "rotation") {
      p = inverseRot(p, frame.poses.get(d.id) ?? IDENTITY_ROT, d.pivot);
    } else {
      p = inverseWarp(p, d, frame.warpLocal.get(d.id) ?? d.origin);
    }
  }
  return p;
}

export function stepPhysics(
  model: Model,
  poses: Map<string, RotationPose>,
  states: Map<string, PhysicsState>,
  dt: number,
  time: number,
  reduced: boolean,
  values: Record<string, number> = {},
) {
  const angles: Record<string, number> = {};
  for (const rig of model.physics) {
    let state = states.get(rig.id);
    if (!state) {
      state = { angle: 0, vel: 0, prevInput: 0, ready: false };
      states.set(rig.id, state);
    }
    const input = rig.paramInputs && rig.paramInputs.length > 0 ? mixedInput(model, rig.paramInputs, values) : worldAngle(model, poses, rig.inputId);
    if (!state.ready) {
      state.prevInput = input;
      state.ready = true;
    }
    const angVel = dt > 0 ? (input - state.prevInput) / dt : 0;
    state.prevInput = input;
    const inertia = reduced ? rig.inertia * 0.15 : rig.inertia;
    const wind = reduced ? rig.wind * 0.15 : rig.wind;
    const acc =
      -rig.stiffness * state.angle -
      rig.damping * state.vel -
      inertia * angVel +
      wind * Math.sin(time * 1.7 + rig.phase);
    state.vel += acc * dt;
    state.angle += state.vel * dt;
    if (state.angle > rig.limit) {
      state.angle = rig.limit;
      state.vel *= 0.4;
    } else if (state.angle < -rig.limit) {
      state.angle = -rig.limit;
      state.vel *= 0.4;
    }
    angles[rig.targetId] = (angles[rig.targetId] ?? 0) + state.angle;
  }
  return angles;
}

function mixedInput(model: Model, inputs: { paramId: string; weight: number }[], values: Record<string, number>) {
  let angle = 0;
  for (const item of inputs) {
    const param = paramById(model, item.paramId);
    const raw = values[item.paramId] ?? param?.defaultValue ?? 0;
    const span = param ? Math.max(1, (param.max - param.min) / 2) : 30;
    const norm = param ? (raw - param.defaultValue) / span : raw;
    angle += norm * item.weight * 30;
  }
  return angle;
}

function applyGridCorners(model: Model, values: Record<string, number>, targetId: string, pts: Vec2[]) {
  const corners = model.gridCorners?.filter((corner) => corner.targetId === targetId) ?? [];
  if (corners.length === 0) return;
  const groups = new Map<string, GridCorner[]>();
  for (const corner of corners) {
    const key = `${corner.params[0]}|${corner.params[1]}`;
    const list = groups.get(key) ?? [];
    list.push(corner);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    const [a, b] = list[0].params;
    const pa = paramById(model, a);
    const pb = paramById(model, b);
    if (!pa || !pb) continue;
    const va = values[a] ?? pa.defaultValue;
    const vb = values[b] ?? pb.defaultValue;
    for (const corner of list) {
      const weight = axisWeight(va, pa.defaultValue, corner.at[0]) * axisWeight(vb, pb.defaultValue, corner.at[1]);
      if (weight <= 0) continue;
      for (let i = 0; i < pts.length; i++) {
        const delta = corner.points[i];
        if (!delta) continue;
        pts[i].x += delta.x * weight;
        pts[i].y += delta.y * weight;
      }
    }
  }
}

function axisWeight(value: number, base: number, at: number) {
  const span = at - base;
  if (Math.abs(span) < 1e-6) return 0;
  const t = (value - base) / span;
  if (t <= 0) return 0;
  return t > 1 ? 1 : t;
}
