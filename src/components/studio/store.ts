import { create } from "zustand";
import type { Model } from "@/lib/live/types";

export type Mode = "perform" | "rig" | "view";
export type Workspace = "modeling" | "animation" | "form";
export type Tool = "select" | "rotate" | "warp" | "mesh" | "pan" | "key";
export type EditLevel = 1 | 2 | 3;
export type Interp = "linear" | "extended";

export const live = {
  generation: 0,
  values: {} as Record<string, number>,
  pinned: {} as Record<string, boolean>,
  locked: {} as Record<string, boolean>,
  mode: "view" as Mode,
  workspace: "modeling" as Workspace,
  tool: "select" as Tool,
  editLevel: 2 as EditLevel,
  interp: "linear" as Interp,
  follow: false,
  physicsOn: true,
  showMesh: false,
  showChecker: false,
  selectedId: null as string | null,
  armedParamId: null as string | null,
  pointer: { sx: 0, sy: 0, inside: false },
  status: "The canvas will be displayed after the model is loaded.",
  fps: 0,
  zoomPct: 100,
  log: [] as string[],
  logOutput: true,
  selection: [] as string[],
  hidePalettes: false,
  panels: {
    part: true,
    project: true,
    deformer: true,
    inspector: true,
    tool: true,
    log: true,
    parameter: true,
    timeline: false,
    scene: false,
    template: false,
  },
  showGrid: false,
  showVertexNumbers: false,
  showOutside: false,
  highlightChildren: true,
  highlightOverlap: true,
  showChildResize: true,
  showNameAtCursor: false,
  hideSelected: false,
  showBounds: false,
  showGuide: true,
  trackTrajectory: false,
  trailEpoch: 0,
  displayQuality: 1,
  dock: "parts" as "parts" | "deform" | "params" | "inspect" | "log" | "guide",
  leftTab: "part" as "part" | "project" | "guide",
  bottomTab: "deformer" as "deformer" | "log",
  /** Phone and DeX-narrow layout. False leaves only a Panels bar so the canvas can fill the screen. */
  phoneDockOpen: true,
  time: 0,
  duration: 5,
  playing: false,
  showGraph: false,
  animKeys: [] as { t: number; values: Record<string, number> }[],
  lockDefault: false,
  mirror: false,
  soloId: null as string | null,
  split: false,
  onion: false,
  frameStep: 1,
  /** When true, video export drops the last frame so a loop does not hold a duplicated pose. */
  loopTrim: false,
  motionLoop: true,
  motionFade: 0.4,
  repeat: 1,
  guide: null as HTMLCanvasElement | null,
  outside: [] as string[],
  matrixA: "angleX",
  matrixB: "angleY",
  sequence: [] as HTMLImageElement[],
  sequenceRate: 1,
  sequenceKeys: [] as { t: number; frame: number }[],
  exportScale: 1,
  captureScale: 1,
  formClip: null as import("@/lib/live/pro").FormClip | null,
  meshClip: null as import("@/lib/live/pro").MeshClip | null,
};

type StudioState = {
  model: Model | null;
  rev: number;
};

export const useStudio = create<StudioState>(() => ({ model: null, rev: 0 }));

export function bump() {
  useStudio.setState((s) => ({ rev: s.rev + 1 }));
}

export function pushLog(message: string) {
  if (!live.logOutput) return;
  live.log.push(message);
  if (live.log.length > 200) live.log.splice(0, live.log.length - 200);
}

const past: Model[] = [];
const future: Model[] = [];

function cloneModel(model: Model) {
  const { images, ...rest } = model;
  const copy = JSON.parse(JSON.stringify(rest)) as Model;
  copy.images = { ...images };
  return copy;
}

export function remember() {
  const model = useStudio.getState().model;
  if (!model) return;
  past.push(cloneModel(model));
  if (past.length > 20) past.shift();
  future.length = 0;
}

export function undo() {
  const model = useStudio.getState().model;
  if (!model || past.length === 0) {
    live.status = "Nothing to undo.";
    bump();
    return;
  }
  future.push(cloneModel(model));
  const prev = past.pop();
  if (!prev) return;
  live.status = "Undo.";
  pushLog("[INFO] Undo.");
  useStudio.setState((s) => ({ model: prev, rev: s.rev + 1 }));
}

export function redo() {
  const model = useStudio.getState().model;
  if (!model || future.length === 0) {
    live.status = "Nothing to redo.";
    bump();
    return;
  }
  past.push(cloneModel(model));
  const next = future.pop();
  if (!next) return;
  live.status = "Redo.";
  pushLog("[INFO] Redo.");
  useStudio.setState((s) => ({ model: next, rev: s.rev + 1 }));
}

export function mountModel(model: Model) {
  live.generation += 1;
  live.values = {};
  live.pinned = {};
  live.locked = {};
  for (const param of model.parameters) {
    live.values[param.id] = param.defaultValue;
    live.pinned[param.id] = false;
  }
  live.selectedId = model.deformers.find((d) => d.id === "head")?.id ?? model.deformers[0]?.id ?? model.meshes[0]?.id ?? null;
  live.armedParamId = model.parameters.find((p) => p.id === "angleX")?.id ?? model.parameters[0]?.id ?? null;
  live.mode = "view";
  live.workspace = "modeling";
  live.tool = "select";
  live.editLevel = 2;
  live.follow = false;
  live.physicsOn = true;
  live.showMesh = false;
  live.interp = "linear";
  live.status = "Modeling. Parts, deformers, and parameter keyforms.";
  live.time = 0;
  live.playing = false;
  live.animKeys = [];
  live.selection = live.selectedId ? [live.selectedId] : [];
  pushLog(`[INFO] Opened ${model.name}. ${model.meshes.length} art meshes, ${model.deformers.length} deformers.`);
  useStudio.setState((s) => ({ model, rev: s.rev + 1 }));
}

export function resetPose() {
  const model = useStudio.getState().model;
  if (!model) return;
  for (const param of model.parameters) {
    live.values[param.id] = param.defaultValue;
    live.pinned[param.id] = false;
  }
  live.status = "Parameters restored to their defaults.";
  pushLog("Reset parameters.");
  bump();
}
