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
  dock: "parts" as "parts" | "deform" | "params" | "inspect",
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
  live.log.unshift(message);
  if (live.log.length > 40) live.log.length = 40;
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
  live.log = [`Opened ${model.name}. ${model.meshes.length} art meshes, ${model.deformers.length} deformers.`];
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
