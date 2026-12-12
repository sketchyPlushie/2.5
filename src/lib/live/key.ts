import { blendRotation, blendWarp } from "./evaluate";
import { insertSorted, sampleTrack, lerpPose } from "./math";
import { clonePoints, IDENTITY_ROT, type Model, type RotationPose, type Vec2 } from "./types";

function lerpPts(a: Vec2[], b: Vec2[], t: number): Vec2[] {
  return a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t }));
}

export function keyRotation(
  model: Model,
  values: Record<string, number>,
  deformerId: string,
  paramId: string,
  at: number,
  desired: RotationPose,
) {
  const param = model.parameters.find((p) => p.id === paramId);
  if (!param) return;
  const list = (model.rotTracks[deformerId] ??= []);
  let track = list.find((t) => t.paramId === paramId);
  if (!track) {
    track = { paramId, values: [], poses: [] };
    list.push(track);
  }
  if (
    !track.values.some((v) => Math.abs(v - param.defaultValue) < 1e-3) &&
    Math.abs(at - param.defaultValue) > 1e-3
  ) {
    insertSorted(track.values, track.poses, param.defaultValue, { ...IDENTITY_ROT });
  }
  const others = blendRotation(model, values, deformerId, 0, paramId);
  const base =
    track.values.length > 0
      ? sampleTrack(track.values, track.poses, param.defaultValue, lerpPose)
      : { ...IDENTITY_ROT };
  const stored: RotationPose = {
    x: base.x + desired.x - others.x,
    y: base.y + desired.y - others.y,
    angle: base.angle + desired.angle - others.angle,
    scaleX: Math.abs(others.scaleX) < 1e-6 ? desired.scaleX : base.scaleX * (desired.scaleX / others.scaleX),
    scaleY: Math.abs(others.scaleY) < 1e-6 ? desired.scaleY : base.scaleY * (desired.scaleY / others.scaleY),
  };
  insertSorted(track.values, track.poses, at, stored);
}

export function keyWarp(
  model: Model,
  values: Record<string, number>,
  warpId: string,
  paramId: string,
  at: number,
  desired: Vec2[],
) {
  const warp = model.deformers.find((d) => d.id === warpId);
  const param = model.parameters.find((p) => p.id === paramId);
  if (!warp || warp.kind !== "warp" || !param) return;
  const list = (model.warpTracks[warpId] ??= []);
  let track = list.find((t) => t.paramId === paramId);
  if (!track) {
    track = { paramId, values: [], poses: [] };
    list.push(track);
  }
  if (
    !track.values.some((v) => Math.abs(v - param.defaultValue) < 1e-3) &&
    Math.abs(at - param.defaultValue) > 1e-3
  ) {
    insertSorted(track.values, track.poses, param.defaultValue, clonePoints(warp.origin));
  }
  const others = blendWarp(model, values, warp, paramId);
  const base =
    track.values.length > 0
      ? sampleTrack(track.values, track.poses, param.defaultValue, lerpPts)
      : clonePoints(warp.origin);
  const stored = desired.map((p, i) => ({
    x: (base[i]?.x ?? p.x) + p.x - (others[i]?.x ?? p.x),
    y: (base[i]?.y ?? p.y) + p.y - (others[i]?.y ?? p.y),
  }));
  insertSorted(track.values, track.poses, at, stored);
}

export function clearKeys(model: Model, deformerId: string, paramId: string) {
  const rot = model.rotTracks[deformerId];
  if (rot) model.rotTracks[deformerId] = rot.filter((t) => t.paramId !== paramId);
  const warp = model.warpTracks[deformerId];
  if (warp) model.warpTracks[deformerId] = warp.filter((t) => t.paramId !== paramId);
}
