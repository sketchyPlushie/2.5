import { gridPoints } from "./math";
import { makeMesh, paint, type Painted } from "./mesh-build";
import {
  IDENTITY_ROT,
  type Model,
  type Parameter,
  type RotationPose,
  type Vec2,
  type WarpDeformer,
} from "./types";

const INK = "#3c2c30";
const SKIN = "#f4c6aa";
const SKIN_S = "#e4a88c";
const SKIN_D = "#cc8874";
const HAIR = "#2c2428";
const HAIR_M = "#4a3840";
const HAIR_H = "#7a5460";
const DRESS = "#d64b3a";
const DRESS_D = "#b3382c";
const DRESS_L = "#ee6d58";
const CREAM = "#f6efe4";
const RIBBON = "#e6b45e";
const RIBBON_D = "#c4923c";
const IRIS_L = "#b7ebe0";
const IRIS_M = "#3d7d72";
const IRIS_D = "#173e38";

export const STUDIO_PARAMS: Parameter[] = [
  { id: "angleX", name: "Angle X", group: "Head", min: -30, max: 30, defaultValue: 0 },
  { id: "angleY", name: "Angle Y", group: "Head", min: -30, max: 30, defaultValue: 0 },
  { id: "angleZ", name: "Angle Z", group: "Head", min: -30, max: 30, defaultValue: 0 },
  { id: "eyeOpenL", name: "Eye open L", group: "Face", min: 0, max: 1, defaultValue: 1 },
  { id: "eyeOpenR", name: "Eye open R", group: "Face", min: 0, max: 1, defaultValue: 1 },
  { id: "eyeX", name: "Eye X", group: "Face", min: -1, max: 1, defaultValue: 0 },
  { id: "eyeY", name: "Eye Y", group: "Face", min: -1, max: 1, defaultValue: 0 },
  { id: "browY", name: "Brows", group: "Face", min: -1, max: 1, defaultValue: 0 },
  { id: "mouthOpen", name: "Mouth open", group: "Face", min: 0, max: 1, defaultValue: 0 },
  { id: "mouthForm", name: "Mouth form", group: "Face", min: -1, max: 1, defaultValue: 0.2 },
  { id: "bodyX", name: "Body X", group: "Body", min: -1, max: 1, defaultValue: 0 },
  { id: "breath", name: "Breath", group: "Body", min: 0, max: 1, defaultValue: 0 },
];

function emptyModel(name: string, width: number, height: number): Model {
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

function addRot(
  model: Model,
  id: string,
  name: string,
  parentId: string | null,
  pivot: Vec2,
  z: number,
) {
  model.deformers.push({ id, kind: "rotation", name, parentId, pivot, z });
}

function addWarp(
  model: Model,
  id: string,
  name: string,
  parentId: string | null,
  rect: { x: number; y: number; w: number; h: number },
  cols: number,
  rows: number,
  z: number,
): WarpDeformer {
  const warp: WarpDeformer = {
    id,
    kind: "warp",
    name,
    parentId,
    cols,
    rows,
    origin: gridPoints(rect.x, rect.y, rect.w, rect.h, cols, rows),
    rect,
    z,
  };
  model.deformers.push(warp);
  return warp;
}

function addMesh(model: Model, id: string, name: string, parentId: string | null, art: Painted, cols: number, rows: number, z: number) {
  model.images[id] = art.canvas;
  model.meshes.push(makeMesh(id, name, parentId, art, cols, rows, z, id));
}

function trackRot(
  model: Model,
  id: string,
  paramId: string,
  keys: { at: number; pose?: Partial<RotationPose> }[],
) {
  const list = (model.rotTracks[id] ??= []);
  list.push({
    paramId,
    values: keys.map((k) => k.at),
    poses: keys.map((k) => ({ ...IDENTITY_ROT, ...k.pose })),
  });
}

function mapGrid(origin: Vec2[], cols: number, fn: (p: Vec2, i: number, j: number) => Vec2): Vec2[] {
  const w = cols + 1;
  return origin.map((p, idx) => fn(p, idx % w, Math.floor(idx / w)));
}

export function buildSample(): Model {
  const model = emptyModel("Mira", 800, 1040);

  addRot(model, "body", "Body", null, { x: 400, y: 980 }, 0);
  addRot(model, "armL", "Arm L", "body", { x: 318, y: 548 }, 1);
  addRot(model, "armR", "Arm R", "body", { x: 482, y: 548 }, 1);
  addRot(model, "head", "Head", "body", { x: 400, y: 400 }, 2);
  addRot(model, "hairBack", "Hair back", "head", { x: 400, y: 300 }, 3);
  const face = addWarp(
    model,
    "faceWarp",
    "Face warp",
    "head",
    { x: 200, y: 145, w: 420, h: 390 },
    4,
    4,
    4,
  );
  addRot(model, "eyeL", "Eye L", "faceWarp", { x: 348, y: 304 }, 5);
  addRot(model, "eyeR", "Eye R", "faceWarp", { x: 452, y: 304 }, 5);
  addRot(model, "irisL", "Iris L", "eyeL", { x: 348, y: 306 }, 6);
  addRot(model, "irisR", "Iris R", "eyeR", { x: 452, y: 306 }, 6);
  addRot(model, "browL", "Brow L", "faceWarp", { x: 346, y: 262 }, 6);
  addRot(model, "browR", "Brow R", "faceWarp", { x: 454, y: 262 }, 6);
  const mouth = addWarp(
    model,
    "mouthWarp",
    "Mouth warp",
    "faceWarp",
    { x: 330, y: 368, w: 150, h: 120 },
    3,
    3,
    6,
  );
  addRot(model, "hairL", "Side lock L", "faceWarp", { x: 292, y: 268 }, 7);
  addRot(model, "hairR", "Side lock R", "faceWarp", { x: 524, y: 258 }, 7);
  addRot(model, "ribbon", "Ribbon", "faceWarp", { x: 548, y: 248 }, 8);

  const shadow = paint(250, 990, 300, 36, (ctx) => {
    ctx.fillStyle = "rgba(48, 32, 28, 0.18)";
    ctx.beginPath();
    ctx.ellipse(150, 16, 140, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mShadow", "Shadow", null, shadow, 2, 1, 0);

  const hairBack = paint(214, 150, 372, 520, (ctx) => {
    ctx.fillStyle = HAIR;
    ctx.beginPath();
    ctx.moveTo(186, 70);
    ctx.bezierCurveTo(250, -10, 330, 8, 340, 78);
    ctx.bezierCurveTo(390, 40, 372, 160, 348, 250);
    ctx.bezierCurveTo(360, 340, 300, 470, 250, 500);
    ctx.bezierCurveTo(180, 470, 40, 400, 28, 280);
    ctx.bezierCurveTo(8, 180, 40, 90, 110, 60);
    ctx.bezierCurveTo(130, 20, 150, 40, 186, 70);
    ctx.fill();
    ctx.fillStyle = HAIR_M;
    ctx.beginPath();
    ctx.moveTo(120, 90);
    ctx.bezierCurveTo(160, 60, 210, 80, 230, 140);
    ctx.bezierCurveTo(200, 180, 150, 160, 120, 90);
    ctx.fill();
    ctx.strokeStyle = HAIR_H;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(150, 86);
    ctx.quadraticCurveTo(190, 150, 176, 250);
    ctx.stroke();
  });
  addMesh(model, "mHairBack", "Hair back", "hairBack", hairBack, 4, 6, 1);

  const dress = paint(196, 500, 408, 500, (ctx) => {
    ctx.fillStyle = DRESS;
    ctx.beginPath();
    ctx.moveTo(118, 36);
    ctx.bezierCurveTo(150, 8, 250, 8, 290, 36);
    ctx.bezierCurveTo(330, 78, 360, 220, 388, 470);
    ctx.lineTo(20, 470);
    ctx.bezierCurveTo(48, 230, 78, 80, 118, 36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = DRESS_D;
    ctx.beginPath();
    ctx.moveTo(210, 40);
    ctx.bezierCurveTo(250, 80, 270, 200, 300, 470);
    ctx.lineTo(250, 470);
    ctx.bezierCurveTo(230, 220, 220, 90, 210, 40);
    ctx.fill();
    ctx.fillStyle = DRESS_L;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(130, 48);
    ctx.quadraticCurveTo(150, 180, 120, 360);
    ctx.lineTo(96, 360);
    ctx.quadraticCurveTo(110, 160, 118, 44);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = RIBBON;
    ctx.beginPath();
    ctx.arc(204, 168, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mDress", "Dress", "body", dress, 4, 5, 2);

  const armL = paint(150, 512, 180, 330, (ctx) => {
    ctx.strokeStyle = DRESS;
    ctx.lineWidth = 52;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(148, 40);
    ctx.quadraticCurveTo(120, 140, 78, 230);
    ctx.stroke();
    ctx.strokeStyle = DRESS_D;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(158, 70);
    ctx.quadraticCurveTo(132, 150, 96, 220);
    ctx.stroke();
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.ellipse(62, 258, 28, 22, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = SKIN_S;
    ctx.beginPath();
    ctx.ellipse(52, 268, 16, 8, 0.4, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mArmL", "Arm L", "armL", armL, 3, 4, 3);

  const armR = paint(470, 512, 180, 330, (ctx) => {
    ctx.strokeStyle = DRESS;
    ctx.lineWidth = 52;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(32, 40);
    ctx.quadraticCurveTo(60, 140, 102, 230);
    ctx.stroke();
    ctx.strokeStyle = DRESS_D;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(24, 70);
    ctx.quadraticCurveTo(50, 150, 86, 220);
    ctx.stroke();
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.ellipse(118, 258, 28, 22, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = SKIN_S;
    ctx.beginPath();
    ctx.ellipse(128, 268, 16, 8, -0.4, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mArmR", "Arm R", "armR", armR, 3, 4, 3);

  const neck = paint(362, 430, 76, 92, (ctx) => {
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.bezierCurveTo(10, 30, 8, 60, 14, 92);
    ctx.lineTo(62, 92);
    ctx.bezierCurveTo(68, 60, 66, 30, 58, 0);
    ctx.fill();
    ctx.fillStyle = SKIN_S;
    ctx.beginPath();
    ctx.ellipse(38, 78, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mNeck", "Neck", "body", neck, 2, 3, 4);

  const collar = paint(328, 486, 144, 54, (ctx) => {
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    ctx.moveTo(10, 28);
    ctx.quadraticCurveTo(72, 4, 134, 28);
    ctx.quadraticCurveTo(100, 48, 72, 50);
    ctx.quadraticCurveTo(44, 48, 10, 28);
    ctx.fill();
    ctx.fillStyle = "#e7dccb";
    ctx.beginPath();
    ctx.moveTo(72, 18);
    ctx.lineTo(86, 48);
    ctx.lineTo(58, 48);
    ctx.fill();
  });
  addMesh(model, "mCollar", "Collar", "body", collar, 3, 2, 5);

  const faceArt = paint(268, 168, 264, 300, (ctx) => {
    ctx.fillStyle = SKIN_S;
    ctx.beginPath();
    ctx.ellipse(28, 168, 22, 32, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(236, 168, 22, 32, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.moveTo(132, 18);
    ctx.bezierCurveTo(210, 16, 250, 80, 236, 150);
    ctx.bezierCurveTo(226, 220, 190, 270, 132, 278);
    ctx.bezierCurveTo(74, 270, 38, 220, 28, 150);
    ctx.bezierCurveTo(14, 80, 54, 16, 132, 18);
    ctx.closePath();
    ctx.fill();
    const blush = ctx.createRadialGradient(78, 196, 4, 78, 196, 28);
    blush.addColorStop(0, "rgba(214, 96, 96, 0.45)");
    blush.addColorStop(1, "rgba(214, 96, 96, 0)");
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(78, 196, 28, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    const blushR = ctx.createRadialGradient(186, 196, 4, 186, 196, 28);
    blushR.addColorStop(0, "rgba(214, 96, 96, 0.45)");
    blushR.addColorStop(1, "rgba(214, 96, 96, 0)");
    ctx.fillStyle = blushR;
    ctx.beginPath();
    ctx.ellipse(186, 196, 28, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = SKIN_D;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(132, 168);
    ctx.quadraticCurveTo(126, 188, 118, 192);
    ctx.moveTo(132, 186);
    ctx.quadraticCurveTo(142, 194, 148, 188);
    ctx.stroke();
    ctx.fillStyle = SKIN_S;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.ellipse(132, 252, 36, 14, 0, 0, Math.PI);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.ellipse(28, 168, 12, 22, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(236, 168, 12, 22, 0.2, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mFace", "Face", "faceWarp", faceArt, 5, 6, 6);

  const bangs = paint(278, 142, 250, 150, (ctx) => {
    ctx.fillStyle = HAIR;
    ctx.beginPath();
    ctx.moveTo(20, 70);
    ctx.bezierCurveTo(30, 10, 90, 0, 125, 16);
    ctx.bezierCurveTo(170, 0, 220, 18, 230, 62);
    ctx.bezierCurveTo(210, 78, 196, 110, 188, 132);
    ctx.quadraticCurveTo(160, 96, 140, 120);
    ctx.quadraticCurveTo(120, 88, 100, 128);
    ctx.quadraticCurveTo(70, 96, 48, 124);
    ctx.bezierCurveTo(30, 100, 18, 86, 20, 70);
    ctx.fill();
    ctx.fillStyle = HAIR_H;
    ctx.beginPath();
    ctx.moveTo(70, 36);
    ctx.quadraticCurveTo(110, 20, 140, 40);
    ctx.quadraticCurveTo(100, 48, 70, 36);
    ctx.fill();
  });
  addMesh(model, "mBangs", "Bangs", "faceWarp", bangs, 4, 3, 12);

  const eye = (flip: boolean) =>
    paint(0, 0, 104, 74, (ctx) => {
      ctx.save();
      ctx.translate(52, 38);
      if (flip) ctx.scale(-1, 1);
      ctx.rotate(-0.06);
      ctx.fillStyle = "#fffaf7";
      ctx.beginPath();
      ctx.ellipse(0, 2, 36, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-34, 2);
      ctx.quadraticCurveTo(0, -28, 36, 0);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-30, 8);
      ctx.quadraticCurveTo(0, 28, 32, 6);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(28, -6);
      ctx.lineTo(36, -14);
      ctx.moveTo(22, -12);
      ctx.lineTo(28, -20);
      ctx.moveTo(14, -16);
      ctx.lineTo(16, -24);
      ctx.stroke();
      ctx.restore();
    });

  const eyeL = eye(false);
  eyeL.x = 296;
  eyeL.y = 268;
  const eyeR = eye(true);
  eyeR.x = 400;
  eyeR.y = 268;
  addMesh(model, "mEyeL", "Eye L", "eyeL", eyeL, 3, 2, 8);
  addMesh(model, "mEyeR", "Eye R", "eyeR", eyeR, 3, 2, 8);

  const iris = paint(0, 0, 46, 46, (ctx) => {
    const g = ctx.createRadialGradient(23, 23, 3, 23, 23, 18);
    g.addColorStop(0, IRIS_L);
    g.addColorStop(0.55, IRIS_M);
    g.addColorStop(1, IRIS_D);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(23, 23, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1214";
    ctx.beginPath();
    ctx.arc(23, 23, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    ctx.ellipse(17, 17, 4.2, 3, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(28, 27, 1.8, 0, Math.PI * 2);
    ctx.fill();
  });
  const irisL = { ...iris, x: 325, y: 283 };
  const irisRCanvas = paint(0, 0, 46, 46, (ctx) => {
    ctx.drawImage(iris.canvas, 0, 0, 46, 46);
  });
  const irisR = { ...irisRCanvas, x: 429, y: 283 };
  addMesh(model, "mIrisL", "Iris L", "irisL", irisL, 2, 2, 9);
  addMesh(model, "mIrisR", "Iris R", "irisR", irisR, 2, 2, 9);

  const brow = (flip: boolean) =>
    paint(0, 0, 96, 40, (ctx) => {
      ctx.save();
      ctx.translate(48, 22);
      if (flip) ctx.scale(-1, 1);
      ctx.strokeStyle = HAIR;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-34, 6);
      ctx.quadraticCurveTo(-6, -12, 36, -2);
      ctx.stroke();
      ctx.restore();
    });
  const browL = brow(false);
  browL.x = 300;
  browL.y = 242;
  const browR = brow(true);
  browR.x = 406;
  browR.y = 242;
  addMesh(model, "mBrowL", "Brow L", "browL", browL, 3, 2, 11);
  addMesh(model, "mBrowR", "Brow R", "browR", browR, 3, 2, 11);

  const lipU = paint(346, 386, 108, 36, (ctx) => {
    ctx.fillStyle = "#c45668";
    ctx.beginPath();
    ctx.moveTo(8, 24);
    ctx.quadraticCurveTo(28, 6, 54, 14);
    ctx.quadraticCurveTo(80, 6, 100, 24);
    ctx.quadraticCurveTo(54, 20, 8, 24);
    ctx.fill();
    ctx.fillStyle = "#a84456";
    ctx.beginPath();
    ctx.moveTo(20, 22);
    ctx.quadraticCurveTo(54, 12, 88, 22);
    ctx.quadraticCurveTo(54, 18, 20, 22);
    ctx.fill();
  });
  addMesh(model, "mLipU", "Upper lip", "mouthWarp", lipU, 3, 2, 10);

  const lipL = paint(344, 406, 112, 40, (ctx) => {
    ctx.fillStyle = "#d16474";
    ctx.beginPath();
    ctx.moveTo(10, 8);
    ctx.quadraticCurveTo(56, 4, 102, 8);
    ctx.quadraticCurveTo(90, 30, 56, 34);
    ctx.quadraticCurveTo(22, 30, 10, 8);
    ctx.fill();
    ctx.fillStyle = "#b85062";
    ctx.beginPath();
    ctx.moveTo(28, 12);
    ctx.quadraticCurveTo(56, 22, 84, 12);
    ctx.quadraticCurveTo(56, 16, 28, 12);
    ctx.fill();
  });
  addMesh(model, "mLipL", "Lower lip", "mouthWarp", lipL, 3, 2, 10);

  const cavity = paint(372, 400, 56, 24, (ctx) => {
    ctx.fillStyle = "#4a2030";
    ctx.beginPath();
    ctx.ellipse(28, 12, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0b0b4";
    ctx.beginPath();
    ctx.ellipse(28, 16, 12, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  addMesh(model, "mCavity", "Mouth", "mouthWarp", cavity, 2, 2, 7);

  const lock = (side: "l" | "r") =>
    paint(0, 0, 120, 340, (ctx) => {
      ctx.fillStyle = HAIR;
      ctx.beginPath();
      if (side === "l") {
        ctx.moveTo(78, 16);
        ctx.bezierCurveTo(40, 40, 18, 120, 30, 210);
        ctx.bezierCurveTo(38, 280, 20, 320, 36, 332);
        ctx.bezierCurveTo(70, 300, 78, 230, 70, 150);
        ctx.bezierCurveTo(92, 80, 100, 40, 78, 16);
      } else {
        ctx.moveTo(42, 16);
        ctx.bezierCurveTo(80, 40, 102, 120, 90, 210);
        ctx.bezierCurveTo(82, 280, 100, 320, 84, 332);
        ctx.bezierCurveTo(50, 300, 42, 230, 50, 150);
        ctx.bezierCurveTo(28, 80, 20, 40, 42, 16);
      }
      ctx.fill();
      ctx.fillStyle = HAIR_H;
      ctx.beginPath();
      if (side === "l") {
        ctx.moveTo(70, 40);
        ctx.quadraticCurveTo(48, 120, 52, 220);
        ctx.quadraticCurveTo(62, 140, 74, 50);
      } else {
        ctx.moveTo(50, 40);
        ctx.quadraticCurveTo(72, 120, 68, 220);
        ctx.quadraticCurveTo(58, 140, 46, 50);
      }
      ctx.fill();
    });
  const hairL = lock("l");
  hairL.x = 196;
  hairL.y = 230;
  const hairR = lock("r");
  hairR.x = 500;
  hairR.y = 220;
  addMesh(model, "mHairL", "Side lock L", "hairL", hairL, 3, 6, 13);
  addMesh(model, "mHairR", "Side lock R", "hairR", hairR, 3, 6, 13);

  const ribbon = paint(500, 210, 160, 250, (ctx) => {
    ctx.fillStyle = RIBBON;
    ctx.beginPath();
    ctx.moveTo(48, 40);
    ctx.quadraticCurveTo(10, 20, 16, 58);
    ctx.quadraticCurveTo(28, 46, 48, 48);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(48, 40);
    ctx.quadraticCurveTo(86, 12, 92, 52);
    ctx.quadraticCurveTo(70, 46, 48, 48);
    ctx.fill();
    ctx.fillStyle = RIBBON_D;
    ctx.beginPath();
    ctx.arc(48, 46, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = RIBBON;
    ctx.beginPath();
    ctx.moveTo(42, 52);
    ctx.quadraticCurveTo(20, 120, 28, 210);
    ctx.quadraticCurveTo(40, 230, 52, 200);
    ctx.quadraticCurveTo(46, 120, 54, 54);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(54, 52);
    ctx.quadraticCurveTo(78, 130, 96, 220);
    ctx.quadraticCurveTo(78, 236, 70, 200);
    ctx.quadraticCurveTo(64, 130, 50, 56);
    ctx.fill();
  });
  addMesh(model, "mRibbon", "Ribbon", "ribbon", ribbon, 3, 5, 14);

  trackRot(model, "head", "angleZ", [
    { at: -30, pose: { angle: -30 } },
    { at: 0 },
    { at: 30, pose: { angle: 30 } },
  ]);
  trackRot(model, "head", "angleX", [
    { at: -30, pose: { x: -10 } },
    { at: 0 },
    { at: 30, pose: { x: 10 } },
  ]);
  trackRot(model, "head", "angleY", [
    { at: -30, pose: { y: -8 } },
    { at: 0 },
    { at: 30, pose: { y: 10 } },
  ]);
  trackRot(model, "hairBack", "angleX", [
    { at: -30, pose: { x: -8, angle: 3 } },
    { at: 0 },
    { at: 30, pose: { x: 8, angle: -3 } },
  ]);
  trackRot(model, "hairBack", "angleY", [
    { at: -30, pose: { y: -6 } },
    { at: 0 },
    { at: 30, pose: { y: 8 } },
  ]);

  const faceKeys = (sign: number) =>
    mapGrid(face.origin, face.cols, (p, i, j) => {
      const u = i / face.cols;
      const v = j / face.rows;
      const cx = face.rect.x + face.rect.w / 2;
      const skew = sign;
      return {
        x: p.x + skew * 18 + (p.x - cx) * (skew > 0 ? (u < 0.5 ? -0.07 : 0.04) : u > 0.5 ? -0.07 : 0.04),
        y: p.y + skew * (u - 0.5) * 12 + (v - 0.5) * 2,
      };
    });
  const faceY = (dir: number) =>
    mapGrid(face.origin, face.cols, (p, _i, j) => {
      const v = j / face.rows;
      return {
        x: p.x,
        y: p.y + dir * (dir > 0 ? 18 : 14) + (v - 0.4) * dir * 8,
      };
    });
  const list = (model.warpTracks.faceWarp ??= []);
  list.push({
    paramId: "angleX",
    values: [-30, 0, 30],
    poses: [faceKeys(-1), face.origin.map((p) => ({ ...p })), faceKeys(1)],
  });
  list.push({
    paramId: "angleY",
    values: [-30, 0, 30],
    poses: [faceY(-1), face.origin.map((p) => ({ ...p })), faceY(1)],
  });

  const mouthOpen = mapGrid(mouth.origin, mouth.cols, (p, _i, j) => {
    const v = j / mouth.rows;
    return { x: p.x, y: p.y + (v - 0.35) * 42 };
  });
  const smile = mapGrid(mouth.origin, mouth.cols, (p, i) => {
    const u = i / mouth.cols;
    const edge = Math.abs(u - 0.5) * 2;
    return { x: p.x + (u - 0.5) * 16, y: p.y - edge * 16 };
  });
  const frown = mapGrid(mouth.origin, mouth.cols, (p, i) => {
    const u = i / mouth.cols;
    const edge = Math.abs(u - 0.5) * 2;
    return { x: p.x * 1 + (u - 0.5) * -8, y: p.y + edge * 14 };
  });
  const mouthTracks = (model.warpTracks.mouthWarp ??= []);
  const restMouth = mouth.origin.map((p) => ({ ...p }));
  mouthTracks.push({
    paramId: "mouthOpen",
    values: [0, 1],
    poses: [restMouth, mouthOpen],
  });
  mouthTracks.push({
    paramId: "mouthForm",
    values: [-1, 0, 1],
    poses: [frown, restMouth.map((p) => ({ ...p })), smile],
  });

  trackRot(model, "eyeL", "eyeOpenL", [
    { at: 0, pose: { scaleY: 0.08, scaleX: 1.05, y: -6 } },
    { at: 1 },
  ]);
  trackRot(model, "eyeR", "eyeOpenR", [
    { at: 0, pose: { scaleY: 0.08, scaleX: 1.05, y: -6 } },
    { at: 1 },
  ]);
  for (const id of ["irisL", "irisR"] as const) {
    trackRot(model, id, "eyeX", [
      { at: -1, pose: { x: -12 } },
      { at: 0 },
      { at: 1, pose: { x: 12 } },
    ]);
    trackRot(model, id, "eyeY", [
      { at: -1, pose: { y: -8 } },
      { at: 0 },
      { at: 1, pose: { y: 9 } },
    ]);
    trackRot(model, id, "angleX", [
      { at: -30, pose: { x: -5 } },
      { at: 0 },
      { at: 30, pose: { x: 5 } },
    ]);
  }
  trackRot(model, "browL", "browY", [
    { at: -1, pose: { y: -14, angle: 8 } },
    { at: 0 },
    { at: 1, pose: { y: 8, angle: -12 } },
  ]);
  trackRot(model, "browR", "browY", [
    { at: -1, pose: { y: -14, angle: -8 } },
    { at: 0 },
    { at: 1, pose: { y: 8, angle: 12 } },
  ]);

  trackRot(model, "body", "bodyX", [
    { at: -1, pose: { angle: 6, x: -8 } },
    { at: 0 },
    { at: 1, pose: { angle: -6, x: 8 } },
  ]);
  trackRot(model, "body", "breath", [
    { at: 0 },
    { at: 1, pose: { scaleY: 1.03, y: -12 } },
  ]);
  trackRot(model, "armL", "bodyX", [
    { at: -1, pose: { angle: -12 } },
    { at: 0 },
    { at: 1, pose: { angle: 14 } },
  ]);
  trackRot(model, "armR", "bodyX", [
    { at: -1, pose: { angle: -14 } },
    { at: 0 },
    { at: 1, pose: { angle: 12 } },
  ]);

  model.physics.push(
    {
      id: "physHairL",
      name: "Lock L",
      targetId: "hairL",
      inputId: "head",
      stiffness: 42,
      damping: 7.2,
      inertia: 1.05,
      wind: 34,
      limit: 28,
      phase: 0.2,
    },
    {
      id: "physHairR",
      name: "Lock R",
      targetId: "hairR",
      inputId: "head",
      stiffness: 34,
      damping: 6.2,
      inertia: 1.2,
      wind: 40,
      limit: 32,
      phase: 1.4,
    },
    {
      id: "physRibbon",
      name: "Ribbon",
      targetId: "ribbon",
      inputId: "head",
      stiffness: 26,
      damping: 5.4,
      inertia: 1.35,
      wind: 48,
      limit: 36,
      phase: 2.1,
    },
    {
      id: "physBack",
      name: "Back hair",
      targetId: "hairBack",
      inputId: "head",
      stiffness: 58,
      damping: 9,
      inertia: 0.55,
      wind: 16,
      limit: 10,
      phase: 0.5,
    },
  );

  return model;
}
