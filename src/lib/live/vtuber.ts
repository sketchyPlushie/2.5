import { gridPoints } from "./math";
import { type ArtMesh, type GridCorner, type Model, type Parameter, type PointTrack, type RotationPose, type Vec2, type WarpDeformer } from "./types";

const TRACKED = new Set(["ParamAngleX", "ParamAngleY", "ParamEyeLOpen", "ParamEyeROpen", "ParamMouthOpenY"]);

const PARAMS: Parameter[] = [
  { id: "ParamAngleX", name: "Angle X", group: "Head", min: -30, max: 30, defaultValue: 0, role: "track" },
  { id: "ParamAngleY", name: "Angle Y", group: "Head", min: -30, max: 30, defaultValue: 0, role: "track" },
  { id: "ParamAngleZ", name: "Angle Z", group: "Head", min: -30, max: 30, defaultValue: 0, role: "track" },
  { id: "ParamBodyX", name: "Body X", group: "Body", min: -10, max: 10, defaultValue: 0, role: "ambient" },
  { id: "ParamBodyY", name: "Body Y", group: "Body", min: -10, max: 10, defaultValue: 0, role: "ambient" },
  { id: "ParamBodyZ", name: "Body Z", group: "Body", min: -10, max: 10, defaultValue: 0, role: "ambient" },
  { id: "ParamBreath", name: "Breath", group: "Body", min: 0, max: 1, defaultValue: 0, role: "ambient" },
  { id: "ParamIdleSway", name: "Idle sway", group: "Idle", min: -1, max: 1, defaultValue: 0, role: "ambient" },
  { id: "ParamEyeLOpen", name: "Eye L open", group: "Eye", min: 0, max: 1, defaultValue: 0.85, role: "track" },
  { id: "ParamEyeROpen", name: "Eye R open", group: "Eye", min: 0, max: 1, defaultValue: 0.85, role: "track" },
  { id: "ParamEyeLSmile", name: "Eye L smile", group: "Eye", min: 0, max: 1, defaultValue: 0, role: "blend" },
  { id: "ParamEyeRSmile", name: "Eye R smile", group: "Eye", min: 0, max: 1, defaultValue: 0, role: "blend" },
  { id: "ParamEyeBallX", name: "Eyeball X", group: "Eye", min: -1, max: 1, defaultValue: 0, role: "track" },
  { id: "ParamEyeBallY", name: "Eyeball Y", group: "Eye", min: -1, max: 1, defaultValue: 0, role: "track" },
  { id: "ParamMouthOpenY", name: "Mouth open", group: "Mouth", min: 0, max: 1, defaultValue: 0, role: "track" },
  { id: "ParamMouthForm", name: "Mouth form", group: "Mouth", min: -1, max: 1, defaultValue: 0, role: "track" },
  { id: "ParamCheekPuff", name: "Cheek puff", group: "Blend", min: 0, max: 1, defaultValue: 0, role: "blend" },
  { id: "ParamBrowAngry", name: "Angry brow", group: "Blend", min: 0, max: 1, defaultValue: 0, role: "blend" },
  { id: "ParamSmirk", name: "Smirk", group: "Blend", min: 0, max: 1, defaultValue: 0, role: "blend" },
  { id: "ParamBlush", name: "Blush", group: "Toggle", min: 0, max: 1, defaultValue: 0, role: "toggle" },
  { id: "ParamTears", name: "Tears", group: "Toggle", min: 0, max: 1, defaultValue: 0, role: "toggle" },
  { id: "ParamGlasses", name: "Glasses", group: "Toggle", min: 0, max: 1, defaultValue: 1, role: "toggle" },
];

export function emptyModel(): Model {
  return {
    name: "VTuber",
    width: 800,
    height: 1200,
    images: {},
    deformers: [],
    meshes: [],
    parameters: [],
    rotTracks: {},
    warpTracks: {},
    meshTracks: {},
    physics: [],
    gridCorners: [],
  };
}

export function installVtuberRig(model: Model): string {
  for (const param of PARAMS) {
    if (!model.parameters.some((item) => item.id === param.id)) model.parameters.push({ ...param });
  }
  const box = modelBox(model);
  const cx = box.x + box.w / 2;
  const pelvis = { x: cx, y: box.y + box.h * 0.82 };
  const chest = { x: box.x + box.w * 0.18, y: box.y + box.h * 0.38, w: box.w * 0.64, h: box.h * 0.32 };
  const head = { x: box.x + box.w * 0.22, y: box.y + box.h * 0.04, w: box.w * 0.56, h: box.h * 0.34 };
  const face = { x: head.x + head.w * 0.12, y: head.y + head.h * 0.28, w: head.w * 0.76, h: head.h * 0.62 };

  ensureRot(model, "vt_body", "Body root", null, pelvis);
  ensureRot(model, "vt_torso_rot", "Torso rotation", "vt_body", { x: cx, y: chest.y + chest.h * 0.7 });
  ensureWarp(model, "vt_torso", "Torso", "vt_torso_rot", chest, 3, 3);
  ensureRot(model, "vt_neck", "Neck", "vt_torso", { x: cx, y: head.y + head.h * 0.92 });
  ensureRot(model, "vt_head_rot", "Head anchor", "vt_neck", { x: cx, y: head.y + head.h * 0.72 });
  ensureWarp(model, "vt_head", "Head", "vt_head_rot", head, 4, 4);
  ensureWarp(model, "vt_eyes", "Eyes", "vt_head", { x: face.x, y: face.y, w: face.w, h: face.h * 0.34 }, 3, 2);
  ensureWarp(model, "vt_brows", "Eyebrows", "vt_head", { x: face.x, y: face.y - face.h * 0.08, w: face.w, h: face.h * 0.16 }, 3, 1);
  ensureWarp(model, "vt_nose", "Nose", "vt_head", { x: cx - face.w * 0.12, y: face.y + face.h * 0.32, w: face.w * 0.24, h: face.h * 0.22 }, 2, 2);
  ensureWarp(model, "vt_mouth", "Mouth", "vt_head", { x: cx - face.w * 0.22, y: face.y + face.h * 0.55, w: face.w * 0.44, h: face.h * 0.28 }, 3, 2);

  const hair = hangHair(model, cx, head);
  const glint = ensureRot(model, "vt_glint", "Eye highlights", "vt_eyes", { x: cx, y: face.y + face.h * 0.12 });

  let parented = 0;
  const oral: ArtMesh[] = [];
  let lip: ArtMesh | null = null;
  for (const mesh of model.meshes) {
    const kind = bucket(mesh.name);
    if (!kind) continue;
    parented += 1;
    if (kind === "eye" || kind === "iris") mesh.parentId = "vt_eyes";
    else if (kind === "glint") mesh.parentId = glint.id;
    else if (kind === "brow") mesh.parentId = "vt_brows";
    else if (kind === "nose") mesh.parentId = "vt_nose";
    else if (kind === "mouth") {
      mesh.parentId = "vt_mouth";
      lip = lip ?? mesh;
    } else if (kind === "oral") {
      mesh.parentId = "vt_mouth";
      oral.push(mesh);
    } else if (kind === "hair") mesh.parentId = hair.tip;
    else if (kind === "head") mesh.parentId = "vt_head";
    else if (kind === "neck") mesh.parentId = "vt_neck";
    else if (kind === "torso") mesh.parentId = "vt_torso";
    else if (kind === "body") mesh.parentId = "vt_body";
    else if (kind === "blush" || kind === "tears" || kind === "glasses") mesh.parentId = "vt_head";
  }
  if (lip) {
    for (const mesh of oral) {
      mesh.clipId = lip.id;
      mesh.clipInvert = false;
    }
  }

  keyHead(model);
  keyBreath(model);
  keyBody(model);
  keyEyes(model);
  keyMouth(model);
  keyBlends(model);
  keyToggles(model);
  writeHairPhysics(model, hair.ids, glint.id);

  const corners = (model.gridCorners ?? []).length;
  return `VTuber rig. ${parented} parts parented, ${corners} grid corners, ${model.physics.length} pendulums. Face tracking stays on Angle X/Y, the eyes, and the mouth. Breath, body, and idle sway are the ambient loop.`;
}

export function synthesizeHeadCorners(model: Model): string {
  const warp = model.deformers.find((item) => item.id === "vt_head" && item.kind === "warp");
  if (!warp || warp.kind !== "warp") return "Build the VTuber rig first. The head warp is not there yet.";
  const x = poseAt(model.warpTracks[warp.id] ?? [], "ParamAngleX", warp.origin);
  const y = poseAt(model.warpTracks[warp.id] ?? [], "ParamAngleY", warp.origin);
  const left = x.get(-30) ?? warp.origin;
  const right = x.get(30) ?? warp.origin;
  const up = y.get(-30) ?? warp.origin;
  const down = y.get(30) ?? warp.origin;
  const base = warp.origin;
  const combos: [number, number, Vec2[], Vec2[]][] = [
    [-30, -30, left, up],
    [30, -30, right, up],
    [-30, 30, left, down],
    [30, 30, right, down],
  ];
  const corners: GridCorner[] = (model.gridCorners ?? []).filter((corner) => corner.targetId !== warp.id || corner.params[0] !== "ParamAngleX");
  for (const [ax, ay, px, py] of combos) {
    const additive = px.map((p, i) => ({ x: p.x + py[i].x - base[i].x, y: p.y + py[i].y - base[i].y }));
    const bulge = additive.map((p) => {
      const u = (p.x - warp.rect.x) / warp.rect.w - 0.5;
      const v = (p.y - warp.rect.y) / warp.rect.h - 0.5;
      const nearX = u * Math.sign(ax || 1) > 0.05;
      const nearY = v * Math.sign(ay || 1) > 0.05;
      return {
        x: p.x + (nearX ? Math.sign(ax) * 7 : Math.sign(ax) * -3),
        y: p.y + (nearY ? Math.sign(ay) * 5 : 0),
      };
    });
    corners.push({
      targetId: warp.id,
      params: ["ParamAngleX", "ParamAngleY"],
      at: [ax, ay],
      points: bulge.map((p, i) => ({ x: p.x - additive[i].x, y: p.y - additive[i].y })),
    });
  }
  model.gridCorners = corners;
  return "Head corners synthesized from the Angle X and Angle Y keys. Diagonals bulge the near cheek instead of adding the two turns flat.";
}

export type MotionKey = { t: number; values: Record<string, number> };

export function idleKeys(duration = 6): MotionKey[] {
  const steps = 8;
  const keys: MotionKey[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (duration * i) / steps;
    keys.push({
      t,
      values: {
        ParamBreath: wave(t, duration, duration / 2, 0, 1),
        ParamBodyZ: wave(t, duration, duration / 2 + 4 / 30, -6, 6),
        ParamIdleSway: wave(t, duration, duration / 2 + 8 / 30, -0.35, 0.35),
      },
    });
  }
  keys[keys.length - 1].values = { ...keys[0].values };
  keys[keys.length - 1].t = duration;
  return keys;
}

export function waveKeys(duration = 3): MotionKey[] {
  const steps = 6;
  const keys: MotionKey[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (duration * i) / steps;
    const env = Math.sin((Math.PI * t) / duration);
    keys.push({
      t,
      values: {
        ParamAngleZ: -18 * env,
        ParamBodyX: 6 * env,
        ParamBodyZ: 4 * Math.sin((Math.PI * 2 * t) / duration) * env,
      },
    });
  }
  return keys;
}

export function motionDocument(keys: MotionKey[], duration: number, loop: boolean, fade: number) {
  const curves: Record<string, { t: number; v: number }[]> = {};
  for (const key of keys) {
    for (const [id, value] of Object.entries(key.values)) {
      if (TRACKED.has(id) && loop) continue;
      const list = curves[id] ?? [];
      list.push({ t: key.t, v: value });
      curves[id] = list;
    }
  }
  return {
    format: "forma-motion",
    fps: 30,
    duration,
    loop,
    fadeIn: fade,
    fadeOut: fade,
    videoTrim: loop ? "Drop the last frame when you export video. Frame 0 and the last key are the same pose." : "One-shot. Leave loop off.",
    tracking: loop
      ? "Angle X, Angle Y, eye open, and mouth open are not in this idle, so a face tracker can keep them."
      : "This wave does move the head. Fade it in and out so it can leave live tracking and come back.",
    curves,
  };
}

export function expressionDocuments(model: Model) {
  return model.parameters
    .filter((param) => param.role === "toggle" || param.role === "blend")
    .map((param) => ({
      name: `${param.name.replace(/\s+/g, "")}.forma-exp.json`,
      body: {
        format: "forma-expression",
        name: param.name,
        parameter: param.id,
        value: param.role === "toggle" && param.id === "ParamGlasses" ? 0 : param.max,
        fadeIn: 0.3,
        fadeOut: 0.4,
        note: "Forma expression. Not a Cubism .exp3.json, and VTube Studio will not load it.",
      },
    }));
}

export const EXPORT_NOTE =
  "This is a Forma runtime JSON package. It is not a Live2D .moc3, .model3.json, .physics3.json, or .exp3.json file. VTube Studio cannot load it. Use it in this editor, or in a player that reads the Forma JSON.";

function keyHead(model: Model) {
  const warp = model.deformers.find((item) => item.id === "vt_head");
  if (!warp || warp.kind !== "warp") return;
  const look = (sx: number, sy: number) =>
    warp.origin.map((p) => {
      const u = (p.x - warp.rect.x) / warp.rect.w - 0.5;
      const v = (p.y - warp.rect.y) / warp.rect.h - 0.5;
      return {
        x: p.x + sx * (12 + u * 26) + sy * u * v * 8,
        y: p.y + sy * (-10 + v * 18) + sx * v * 5,
      };
    });
  putPoints(model.warpTracks, warp.id, "ParamAngleX", [-30, 0, 30], [look(-1, 0), warp.origin, look(1, 0)]);
  putPoints(model.warpTracks, warp.id, "ParamAngleY", [-30, 0, 30], [look(0, -1), warp.origin, look(0, 1)]);
  putRot(model, "vt_head_rot", "ParamAngleZ", [-30, 0, 30], [-26, 0, 26]);
  synthesizeHeadCorners(model);
  const sway = model.deformers.find((item) => item.id === "vt_head_rot");
  if (sway && sway.kind === "rotation") {
    putRot(model, sway.id, "ParamIdleSway", [-1, 0, 1], [-4, 0, 4]);
  }
}

function keyBreath(model: Model) {
  const warp = model.deformers.find((item) => item.id === "vt_torso");
  if (!warp || warp.kind !== "warp") return;
  const cx = warp.rect.x + warp.rect.w / 2;
  const cy = warp.rect.y + warp.rect.h / 2;
  const full = warp.origin.map((p) => ({ x: cx + (p.x - cx) * 1.045, y: cy + (p.y - cy) * 1.03 }));
  putPoints(model.warpTracks, warp.id, "ParamBreath", [0, 1], [warp.origin, full]);
}

function keyBody(model: Model) {
  putRot(model, "vt_body", "ParamBodyX", [-10, 0, 10], [0, 0, 0], [-14, 0, 14], [0, 0, 0]);
  putRot(model, "vt_body", "ParamBodyY", [-10, 0, 10], [0, 0, 0], [0, 0, 0], [10, 0, -10]);
  putRot(model, "vt_body", "ParamBodyZ", [-10, 0, 10], [-8, 0, 8]);
}

function keyEyes(model: Model) {
  const eyes = model.meshes.filter((mesh) => bucket(mesh.name) === "eye");
  for (const mesh of eyes) {
    const side = whichSide(mesh.name);
    const openIds = side === "r" ? ["ParamEyeROpen"] : side === "l" ? ["ParamEyeLOpen"] : ["ParamEyeLOpen", "ParamEyeROpen"];
    const smileIds = side === "r" ? ["ParamEyeRSmile"] : side === "l" ? ["ParamEyeLSmile"] : ["ParamEyeLSmile", "ParamEyeRSmile"];
    const closed = scaleY(mesh.origin, 0.08);
    const squint = scaleY(mesh.origin, 0.45);
    const wide = scaleY(mesh.origin, 1.12);
    for (const id of openIds) putPoints(model.meshTracks, mesh.id, id, [0, 0.3, 0.85, 1], [closed, squint, mesh.origin, wide]);
    const smile = liftLower(mesh.origin, -7);
    for (const id of smileIds) putPoints(model.meshTracks, mesh.id, id, [0, 1], [mesh.origin, smile]);
  }
  const balls = model.meshes.filter((mesh) => bucket(mesh.name) === "iris" || bucket(mesh.name) === "glint");
  for (const mesh of balls) {
    const shift = (dx: number, dy: number) => mesh.origin.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    putPoints(model.meshTracks, mesh.id, "ParamEyeBallX", [-1, 0, 1], [shift(-10, 0), mesh.origin, shift(10, 0)]);
    putPoints(model.meshTracks, mesh.id, "ParamEyeBallY", [-1, 0, 1], [shift(0, -8), mesh.origin, shift(0, 8)]);
  }
}

function keyMouth(model: Model) {
  const mouths = model.meshes.filter((mesh) => bucket(mesh.name) === "mouth");
  for (const mesh of mouths) {
    const rest = mesh.origin;
    const open = scaleAround(rest, 0.9, 1.55);
    const frown = nudgeEnds(rest, 6, 0.92);
    const smile = nudgeEnds(rest, -7, 1.16);
    putPoints(model.meshTracks, mesh.id, "ParamMouthOpenY", [0, 1], [rest, open]);
    putPoints(model.meshTracks, mesh.id, "ParamMouthForm", [-1, 0, 1], [frown, rest, smile]);
    const round = open.map((p, i) => ({ x: averageX(rest) + (p.x - averageX(rest)) * 0.82, y: p.y }));
    const wide = open.map((p, i) => ({ x: averageX(rest) + (rest[i].x - averageX(rest)) * 1.35, y: rest[i].y + (p.y - rest[i].y) * 0.75 }));
    const sad = open.map((p, i) => ({ x: p.x, y: p.y + (rest[i].y >= averageY(rest) ? 5 : -1) }));
    pushCorner(model, mesh.id, ["ParamMouthOpenY", "ParamMouthForm"], [1, 0], cornerDelta(round, open, rest, rest));
    pushCorner(model, mesh.id, ["ParamMouthOpenY", "ParamMouthForm"], [1, 1], cornerDelta(wide, open, smile, rest));
    pushCorner(model, mesh.id, ["ParamMouthOpenY", "ParamMouthForm"], [1, -1], cornerDelta(sad, open, frown, rest));
  }
}

function keyBlends(model: Model) {
  const cheeks = model.meshes.filter((mesh) => /cheek/i.test(mesh.name) && bucket(mesh.name) !== "blush");
  for (const mesh of cheeks) putPoints(model.meshTracks, mesh.id, "ParamCheekPuff", [0, 1], [mesh.origin, scaleAround(mesh.origin, 1.12, 1.08)]);
  const brows = model.meshes.filter((mesh) => bucket(mesh.name) === "brow");
  for (const mesh of brows) {
    const angry = mesh.origin.map((p) => {
      const u = p.x - averageX(mesh.origin);
      return { x: p.x - Math.sign(u || 1) * 2, y: p.y + Math.min(0, u) * 0.02 + 3 };
    });
    putPoints(model.meshTracks, mesh.id, "ParamBrowAngry", [0, 1], [mesh.origin, angry]);
  }
  const mouths = model.meshes.filter((mesh) => bucket(mesh.name) === "mouth");
  for (const mesh of mouths) {
    const smirk = mesh.origin.map((p) => ({ x: p.x, y: p.y + (p.x > averageX(mesh.origin) ? -5 : 2) }));
    putPoints(model.meshTracks, mesh.id, "ParamSmirk", [0, 1], [mesh.origin, smirk]);
  }
}

function keyToggles(model: Model) {
  const pairs: [string, string][] = [
    ["blush", "ParamBlush"],
    ["tears", "ParamTears"],
    ["glasses", "ParamGlasses"],
  ];
  for (const [kind, paramId] of pairs) {
    for (const mesh of model.meshes) {
      if (bucket(mesh.name) !== kind) continue;
      if (paramId !== "ParamGlasses") mesh.opacity = 0;
      model.opacityTracks ??= {};
      const rest = (model.opacityTracks[mesh.id] ?? []).filter((track) => track.paramId !== paramId);
      rest.push({ paramId, values: [0, 1], samples: paramId === "ParamGlasses" ? [0, 1] : [0, 1] });
      model.opacityTracks[mesh.id] = rest;
      if (kind === "blush") {
        model.colorTracks ??= {};
        const colors = (model.colorTracks[mesh.id] ?? []).filter((track) => track.paramId !== paramId);
        colors.push({
          paramId,
          values: [0, 1],
          multiply: [
            [1, 1, 1],
            [1, 0.55, 0.62],
          ],
          screen: [
            [0, 0, 0],
            [0.25, 0.05, 0.08],
          ],
        });
        model.colorTracks[mesh.id] = colors;
      }
    }
  }
}

function writeHairPhysics(model: Model, ids: string[], glintId: string) {
  model.physics = model.physics.filter((rig) => !rig.id.startsWith("vt_phy"));
  const stages = [
    { id: ids[0], name: "Hair front 1", duration: 0.9, reaction: 0.9, limit: 18 },
    { id: ids[1], name: "Hair front 2", duration: 1.35, reaction: 0.7, limit: 24 },
    { id: ids[2], name: "Hair front 3", duration: 1.8, reaction: 0.5, limit: 32 },
  ];
  stages.forEach((stage, index) => {
    model.physics.push({
      id: `vt_phy_hair_${index + 1}`,
      name: stage.name,
      targetId: stage.id,
      inputId: index === 0 ? "vt_head_rot" : ids[index - 1],
      stiffness: 38 / stage.duration,
      damping: 4 + (1 - stage.reaction) * 5,
      inertia: 0.45 + stage.reaction * 1.1,
      wind: 18 + index * 8,
      limit: stage.limit,
      phase: index * 0.6,
      paramInputs: [
        { paramId: "ParamAngleX", weight: 0.6 },
        { paramId: "ParamAngleZ", weight: 0.4 },
      ],
    });
  });
  model.physics.push({
    id: "vt_phy_glint",
    name: "Eye highlights",
    targetId: glintId,
    inputId: "vt_head_rot",
    stiffness: 70,
    damping: 8,
    inertia: 0.35,
    wind: 8,
    limit: 6,
    phase: 0.2,
    paramInputs: [
      { paramId: "ParamEyeBallX", weight: 0.7 },
      { paramId: "ParamAngleX", weight: 0.3 },
    ],
  });
}

function hangHair(model: Model, cx: number, head: { x: number; y: number; w: number; h: number }) {
  const top = { x: cx + head.w * 0.28, y: head.y + head.h * 0.2 };
  const ids = ["vt_hair1", "vt_hair2", "vt_hair3"];
  let parent = "vt_head_rot";
  ids.forEach((id, index) => {
    const pivot = { x: top.x + index * 6, y: top.y + (index + 1) * 36 };
    ensureRot(model, id, `Hair front ${index + 1}`, parent, pivot);
    parent = id;
  });
  return { ids, tip: ids[2] };
}

function ensureRot(model: Model, id: string, name: string, parentId: string | null, pivot: Vec2) {
  const found = model.deformers.find((item) => item.id === id);
  if (found && found.kind === "rotation") {
    found.name = name;
    found.parentId = parentId;
    found.pivot = pivot;
    return found;
  }
  if (found) model.deformers = model.deformers.filter((item) => item.id !== id);
  const deformer = { id, kind: "rotation" as const, name, parentId, pivot, z: model.deformers.length };
  model.deformers.push(deformer);
  return deformer;
}

function ensureWarp(model: Model, id: string, name: string, parentId: string | null, rect: { x: number; y: number; w: number; h: number }, cols: number, rows: number) {
  const origin = gridPoints(rect.x, rect.y, rect.w, rect.h, cols, rows);
  const found = model.deformers.find((item) => item.id === id);
  if (found && found.kind === "warp") {
    found.name = name;
    found.parentId = parentId;
    found.cols = cols;
    found.rows = rows;
    found.rect = rect;
    found.origin = origin;
    return found;
  }
  if (found) model.deformers = model.deformers.filter((item) => item.id !== id);
  const warp: WarpDeformer = { id, kind: "warp", name, parentId, cols, rows, rect, origin, z: model.deformers.length };
  model.deformers.push(warp);
  return warp;
}

function putPoints(bag: Record<string, PointTrack[]>, id: string, paramId: string, values: number[], poses: Vec2[][]) {
  const rest = (bag[id] ?? []).filter((track) => track.paramId !== paramId);
  rest.push({ paramId, values, poses });
  bag[id] = rest;
}

function putRot(model: Model, id: string, paramId: string, values: number[], angles: number[], xs?: number[], ys?: number[]) {
  const poses: RotationPose[] = angles.map((angle, index) => ({
    x: xs?.[index] ?? 0,
    y: ys?.[index] ?? 0,
    angle,
    scaleX: 1,
    scaleY: 1,
  }));
  const rest = (model.rotTracks[id] ?? []).filter((track) => track.paramId !== paramId);
  rest.push({ paramId, values, poses });
  model.rotTracks[id] = rest;
}

function pushCorner(model: Model, targetId: string, params: [string, string], at: [number, number], points: Vec2[]) {
  const rest = (model.gridCorners ?? []).filter((corner) => !(corner.targetId === targetId && corner.params[0] === params[0] && corner.params[1] === params[1] && corner.at[0] === at[0] && corner.at[1] === at[1]));
  rest.push({ targetId, params, at, points });
  model.gridCorners = rest;
}

function poseAt(tracks: PointTrack[], paramId: string, fallback: Vec2[]) {
  const track = tracks.find((item) => item.paramId === paramId);
  const map = new Map<number, Vec2[]>();
  if (!track) return map;
  track.values.forEach((value, index) => map.set(value, track.poses[index] ?? fallback));
  return map;
}

function bucket(name: string) {
  const n = name.toLowerCase();
  if (/highlight|catchlight|glint/.test(n)) return "glint";
  if (/iris|eyeball|pupil/.test(n)) return "iris";
  if (/brow/.test(n)) return "brow";
  if (/eye/.test(n)) return "eye";
  if (/tooth|teeth|tongue|inside/.test(n)) return "oral";
  if (/mouth|lip/.test(n)) return "mouth";
  if (/nose/.test(n)) return "nose";
  if (/hair|ribbon|ahoge|bangs|sidelock/.test(n)) return "hair";
  if (/blush/.test(n)) return "blush";
  if (/tear/.test(n)) return "tears";
  if (/glass/.test(n)) return "glasses";
  if (/neck/.test(n)) return "neck";
  if (/torso|chest|jacket|skirt|cloth/.test(n)) return "torso";
  if (/arm|hand|shoulder|hip|leg|body/.test(n)) return "body";
  if (/ear|head|face|jaw/.test(n)) return "head";
  return null;
}

function whichSide(name: string): "l" | "r" | "both" {
  if (/\bleft\b|\bl\b|eye.?l|_l\b/i.test(name)) return "l";
  if (/\bright\b|\br\b|eye.?r|_r\b/i.test(name)) return "r";
  return "both";
}

function scaleY(points: Vec2[], scale: number) {
  const cy = averageY(points);
  return points.map((p) => ({ x: p.x, y: cy + (p.y - cy) * scale }));
}

function scaleAround(points: Vec2[], sx: number, sy: number) {
  const cx = averageX(points);
  const cy = averageY(points);
  return points.map((p) => ({ x: cx + (p.x - cx) * sx, y: cy + (p.y - cy) * sy }));
}

function liftLower(points: Vec2[], dy: number) {
  const cy = averageY(points);
  return points.map((p) => ({ x: p.x, y: p.y + (p.y > cy ? dy : dy * 0.15) }));
}

function nudgeEnds(points: Vec2[], dy: number, widen: number) {
  const cx = averageX(points);
  const cy = averageY(points);
  return points.map((p) => {
    const edge = Math.min(1, Math.abs(p.x - cx) / (spread(points) || 1));
    return { x: cx + (p.x - cx) * widen, y: p.y + dy * edge * (p.y >= cy ? 1 : 0.3) };
  });
}

function cornerDelta(desired: Vec2[], open: Vec2[], form: Vec2[], rest: Vec2[]) {
  return desired.map((p, i) => ({
    x: p.x - (rest[i].x + (open[i].x - rest[i].x) + (form[i].x - rest[i].x)),
    y: p.y - (rest[i].y + (open[i].y - rest[i].y) + (form[i].y - rest[i].y)),
  }));
}

function averageX(points: Vec2[]) {
  return points.reduce((sum, p) => sum + p.x, 0) / Math.max(1, points.length);
}

function averageY(points: Vec2[]) {
  return points.reduce((sum, p) => sum + p.y, 0) / Math.max(1, points.length);
}

function spread(points: Vec2[]) {
  const cx = averageX(points);
  return Math.max(...points.map((p) => Math.abs(p.x - cx)), 1);
}

function modelBox(model: Model) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const mesh of model.meshes) {
    for (const p of mesh.origin) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) {
    return { x: model.width * 0.2, y: model.height * 0.08, w: model.width * 0.6, h: model.height * 0.84 };
  }
  const padX = (maxX - minX) * 0.04;
  const padY = (maxY - minY) * 0.04;
  return { x: minX - padX, y: minY - padY, w: maxX - minX + padX * 2, h: maxY - minY + padY * 2 };
}

function wave(t: number, duration: number, peakAt: number, lo: number, hi: number) {
  const phase = (peakAt / duration) * Math.PI * 2;
  const angle = (t / duration) * Math.PI * 2;
  return (lo + hi) / 2 + ((hi - lo) / 2) * Math.cos(angle - phase);
}
