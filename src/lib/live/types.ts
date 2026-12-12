export type Vec2 = { x: number; y: number };

export type RotationPose = {
  x: number;
  y: number;
  angle: number;
  scaleX: number;
  scaleY: number;
};

export const IDENTITY_ROT: RotationPose = {
  x: 0,
  y: 0,
  angle: 0,
  scaleX: 1,
  scaleY: 1,
};

export type RotationDeformer = {
  id: string;
  kind: "rotation";
  name: string;
  parentId: string | null;
  pivot: Vec2;
  z: number;
};

export type WarpDeformer = {
  id: string;
  kind: "warp";
  name: string;
  parentId: string | null;
  cols: number;
  rows: number;
  origin: Vec2[];
  rect: { x: number; y: number; w: number; h: number };
  z: number;
};

export type Deformer = RotationDeformer | WarpDeformer;

export type ArtMesh = {
  id: string;
  name: string;
  parentId: string | null;
  cols: number;
  rows: number;
  origin: Vec2[];
  uvs: Vec2[];
  indices: number[];
  imageId: string;
  opacity: number;
  visible: boolean;
  /** Sequential paint order. Higher draws later (in front). No depth buffer. */
  z: number;
  blend?: "normal" | "add" | "mul";
  /** Art mesh or deformer id used as a stencil mask. */
  clipId?: string | null;
  clipInvert?: boolean;
  /** 0 is a hard mask. 1 fades the mask from bottom to top. */
  clipGradient?: number;
  /** Multiply tint. 1,1,1 leaves the texture unchanged. */
  multiply?: [number, number, number];
  /** Screen tint. 0,0,0 leaves the texture unchanged. */
  screen?: [number, number, number];
};

export type Parameter = {
  id: string;
  name: string;
  group: string;
  min: number;
  max: number;
  defaultValue: number;
  /** blend adds on top of the head grid. toggle drives opacity. ambient is safe inside an idle loop. track is live face input. */
  role?: "track" | "ambient" | "blend" | "toggle";
};

export type RotTrack = {
  paramId: string;
  values: number[];
  poses: RotationPose[];
};

export type PointTrack = {
  paramId: string;
  values: number[];
  poses: Vec2[][];
};

export type ScalarTrack = {
  paramId: string;
  values: number[];
  samples: number[];
};

export type ColorTrack = {
  paramId: string;
  values: number[];
  multiply: [number, number, number][];
  screen: [number, number, number][];
};

/** Extra shape at one corner of a two-parameter grid. `points` is a delta added on top of the separate parameter tracks. */
export type GridCorner = {
  targetId: string;
  params: [string, string];
  at: [number, number];
  points: Vec2[];
};
export type OrderCorner = {
  meshId: string;
  params: [string, string];
  at: [number, number];
  order: number;
};

export type PhysicsRig = {
  id: string;
  name: string;
  targetId: string;
  inputId: string;
  stiffness: number;
  damping: number;
  inertia: number;
  wind: number;
  limit: number;
  phase: number;
  /** When set, the pendulum reads these parameters instead of a parent angle. Weights are fractions that should add up to 1. */
  paramInputs?: { paramId: string; weight: number }[];
};

export type Model = {
  name: string;
  width: number;
  height: number;
  images: Record<string, HTMLCanvasElement>;
  deformers: Deformer[];
  meshes: ArtMesh[];
  parameters: Parameter[];
  rotTracks: Record<string, RotTrack[]>;
  warpTracks: Record<string, PointTrack[]>;
  meshTracks: Record<string, PointTrack[]>;
  orderTracks?: Record<string, ScalarTrack[]>;
  colorTracks?: Record<string, ColorTrack[]>;
  opacityTracks?: Record<string, ScalarTrack[]>;
  orderCorners?: OrderCorner[];
  /** Two-parameter corrections for warps and art meshes. */
  gridCorners?: GridCorner[];
  physics: PhysicsRig[];
};

export type PhysicsState = {
  angle: number;
  vel: number;
  prevInput: number;
  ready: boolean;
};

export function clonePose(pose: RotationPose): RotationPose {
  return {
    x: pose.x,
    y: pose.y,
    angle: pose.angle,
    scaleX: pose.scaleX,
    scaleY: pose.scaleY,
  };
}

export function clonePoints(points: Vec2[]): Vec2[] {
  return points.map((p) => ({ x: p.x, y: p.y }));
}
