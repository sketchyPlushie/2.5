import { evaluate, stepPhysics, worldToParent, type Frame } from "@/lib/live/evaluate";
import { keyMesh, keyRotation, keyWarp } from "@/lib/live/key";
import { mirrorKeyed, sequenceIndex } from "@/lib/live/pro";
import { hitMesh, MeshRenderer, type Camera } from "@/lib/live/renderer";
import { IDENTITY_ROT, type Model, type PhysicsState, type Vec2 } from "@/lib/live/types";
import { bump, live, pushLog, useStudio } from "./store";

type Drag =
  | { kind: "pan"; sx: number; sy: number; cx: number; cy: number }
  | { kind: "angle"; id: string }
  | { kind: "move"; id: string }
  | { kind: "pivot"; id: string }
  | { kind: "warp"; id: string; index: number }
  | { kind: "select"; id: string }
  | { kind: "vertex"; id: string; index: number };

export const stage = {
  canvas: null as HTMLCanvasElement | null,
  focus: () => {},
  fit: () => {},
};

export function startEngine(glCanvas: HTMLCanvasElement, uiCanvas: HTMLCanvasElement) {
  const renderer = new MeshRenderer(glCanvas);
  const gpu = renderer.info();
  pushLog("[INFO] Forma Editor");
  pushLog(`[INFO] ${new Date().toString()}`);
  pushLog(`[INFO] version : ${gpu.version}`);
  pushLog(`[INFO] vendor : ${gpu.vendor}`);
  pushLog(`[INFO] renderer : ${gpu.renderer}`);
  pushLog("[INFO] vertex shader compiled");
  pushLog("[INFO] fragment shader compiled");
  bump();
  const ctx = uiCanvas.getContext("2d");
  const camera: Camera = { x: 400, y: 520, zoom: 1 };
  let fittedFor = -1;
  let fitZoom = 1;
  const physics = new Map<string, PhysicsState>();
  let physicsAngles: Record<string, number> = {};
  let lastFrame: Frame | null = null;
  let outsideSig = "";
  let time = 0;
  let blinkPhase: "wait" | "down" | "hold" | "up" = "wait";
  let blinkT = 1.6;
  let blinkAmt = 1;
  let frames = 0;
  let last = performance.now();
  let fpsTick = 0;
  let uiTick = 0;
  let uiSig = "";
  let drag: Drag | null = null;
  const trail: Vec2[] = [];
  let trailSeen = live.trailEpoch;
  let keyed = "";
  let down = { sx: 0, sy: 0, moved: false };
  let restore: { at: number; values: Record<string, number> } | null = null;
  let raf = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const resize = () => {
    const rect = glCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, live.captureScale) * (live.displayQuality === 0.5 ? 0.5 : 1);
    let w = Math.max(1, Math.round(rect.width * dpr));
    let h = Math.max(1, Math.round(rect.height * dpr));
    const long = Math.max(w, h);
    if (long > 4096) {
      const fit = 4096 / long;
      w = Math.max(1, Math.round(w * fit));
      h = Math.max(1, Math.round(h * fit));
    }
    if (glCanvas.width !== w || glCanvas.height !== h) {
      glCanvas.width = w;
      glCanvas.height = h;
      uiCanvas.width = w;
      uiCanvas.height = h;
    }
    return { w, h };
  };

  const screenOf = (p: Vec2, w: number, h: number) => ({
    x: (p.x - camera.x) * camera.zoom + w / 2,
    y: (p.y - camera.y) * camera.zoom + h / 2,
  });

  const worldOf = (sx: number, sy: number, w: number, h: number): Vec2 => ({
    x: (sx - w / 2) / camera.zoom + camera.x,
    y: (sy - h / 2) / camera.zoom + camera.y,
  });

  const pointer = (event: PointerEvent) => {
    const rect = uiCanvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) * (uiCanvas.width / Math.max(1, rect.width));
    const sy = (event.clientY - rect.top) * (uiCanvas.height / Math.max(1, rect.height));
    return { sx, sy };
  };

  const fit = (model: Model, w: number, h: number) => {
    camera.x = model.width / 2;
    camera.y = model.height / 2 + model.height * 0.02;
    camera.zoom = Math.min(w / model.width, h / model.height) * 0.86;
    fitZoom = camera.zoom;
    fittedFor = live.generation;
    live.zoomPct = 100;
  };

  const highlighted = (model: Model, selectedId: string | null) => {
    const set = new Set<string>();
    if (!selectedId) return set;
    const walk = (id: string) => {
      for (const mesh of model.meshes) {
        if (mesh.id === id || mesh.parentId === id) set.add(mesh.id);
      }
      for (const deformer of model.deformers) {
        if (deformer.parentId === id) walk(deformer.id);
      }
    };
    walk(selectedId);
    return set;
  };

  const drawOverlay = (model: Model, frame: Frame, w: number, h: number, ghosts: Frame[]) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (live.guide && live.showGuide) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.drawImage(live.guide, 0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
    drawChrome(model, frame, w, h);
    ctx.save();
    if (live.split) {
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
    }
    if (ghosts.length) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#2f6ea8";
      ctx.lineWidth = 1;
      for (const ghost of ghosts) {
        for (const mesh of model.meshes) {
          const pts = ghost.verts.get(mesh.id);
          if (!pts) continue;
          const stride = mesh.cols + 1;
          ctx.beginPath();
          for (let j = 0; j <= mesh.rows; j++) {
            for (let i = 0; i <= mesh.cols; i++) {
              const p = pts[j * stride + i];
              if (!p) continue;
              const s = screenOf(p, w, h);
              if (i === 0) ctx.moveTo(s.x, s.y);
              else ctx.lineTo(s.x, s.y);
            }
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (!live.selectedId || live.workspace === "animation" || live.hideSelected) {
      ctx.restore();
      drawSequence();
      return;
    }
    if (live.editLevel < 2 && live.tool !== "rotate" && live.tool !== "warp" && live.tool !== "key" && live.tool !== "mesh") {
      ctx.restore();
      drawSequence();
      return;
    }
    const radius = 8 * (w / Math.max(1, glCanvas.getBoundingClientRect().width));
    ctx.lineWidth = radius / 4;
    const deformer = model.deformers.find((item) => item.id === live.selectedId);
    if (deformer?.kind === "rotation") {
      const pivot = frame.pivots.get(deformer.id);
      const handle = frame.handles.get(deformer.id);
      if (!pivot || !handle) {
        ctx.restore();
        drawSequence();
        return;
      }
      const a = screenOf(pivot, w, h);
      const b = screenOf(handle, w, h);
      ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#2f6ea8";
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(a.x, a.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (deformer?.kind === "warp") {
      const pts = frame.warpWorld.get(deformer.id) ?? [];
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#2f6ea8";
      const stride = deformer.cols + 1;
      ctx.beginPath();
      for (let j = 0; j <= deformer.rows; j++) {
        for (let i = 0; i <= deformer.cols; i++) {
          const p = pts[j * stride + i];
          if (!p) continue;
          const s = screenOf(p, w, h);
          if (i === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        }
      }
      for (let i = 0; i <= deformer.cols; i++) {
        for (let j = 0; j <= deformer.rows; j++) {
          const p = pts[j * stride + i];
          if (!p) continue;
          const s = screenOf(p, w, h);
          if (j === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        }
      }
      ctx.stroke();
      for (const p of pts) {
        const s = screenOf(p, w, h);
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
    drawSequence();
  };

  function drawChrome(model: Model, frame: Frame, w: number, h: number) {
    if (!ctx) return;
    if (live.showGrid) {
      ctx.save();
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.lineWidth = 1;
      const step = 48 * camera.zoom;
      const origin = screenOf({ x: 0, y: 0 }, w, h);
      if (step > 8) {
        for (let x = origin.x % step; x < w; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = origin.y % step; y < h; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    const boxes = model.meshes.map((mesh) => {
      const pts = frame.verts.get(mesh.id) ?? [];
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
      return { mesh, minX, minY, maxX, maxY };
    });
    if (live.highlightOverlap) {
      ctx.save();
      ctx.strokeStyle = "#c4552a";
      ctx.lineWidth = 1;
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const hit = a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
          if (!hit) continue;
          const s = screenOf({ x: a.minX, y: a.minY }, w, h);
          const e = screenOf({ x: a.maxX, y: a.maxY }, w, h);
          ctx.strokeRect(s.x, s.y, e.x - s.x, e.y - s.y);
        }
      }
      ctx.restore();
    }
    if (live.showOutside && frame.outside.length) {
      ctx.save();
      ctx.strokeStyle = "#b42318";
      for (const box of boxes) {
        if (!frame.outside.includes(box.mesh.name)) continue;
        const s = screenOf({ x: box.minX, y: box.minY }, w, h);
        const e = screenOf({ x: box.maxX, y: box.maxY }, w, h);
        ctx.strokeRect(s.x, s.y, e.x - s.x, e.y - s.y);
      }
      ctx.restore();
    }
    if (live.highlightChildren && live.selectedId) {
      ctx.save();
      ctx.strokeStyle = "#2f6ea8";
      for (const box of boxes) {
        if (box.mesh.parentId !== live.selectedId) continue;
        const s = screenOf({ x: box.minX, y: box.minY }, w, h);
        const e = screenOf({ x: box.maxX, y: box.maxY }, w, h);
        ctx.strokeRect(s.x, s.y, e.x - s.x, e.y - s.y);
      }
      ctx.restore();
    }
    if (live.showBounds && live.selectedId) {
      const box = boxes.find((item) => item.mesh.id === live.selectedId);
      const pts = box ? null : pointsFor(model, frame, live.selectedId);
      ctx.save();
      ctx.strokeStyle = "#111";
      if (box && Number.isFinite(box.minX)) {
        const s = screenOf({ x: box.minX, y: box.minY }, w, h);
        const e = screenOf({ x: box.maxX, y: box.maxY }, w, h);
        ctx.strokeRect(s.x, s.y, e.x - s.x, e.y - s.y);
      } else if (pts && pts.length) {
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
        const s = screenOf({ x: minX, y: minY }, w, h);
        const e = screenOf({ x: maxX, y: maxY }, w, h);
        ctx.strokeRect(s.x, s.y, e.x - s.x, e.y - s.y);
      }
      ctx.restore();
    }
    if (live.showVertexNumbers && live.selectedId && !live.hideSelected) {
      const mesh = model.meshes.find((item) => item.id === live.selectedId);
      const pts = mesh ? frame.verts.get(mesh.id) : null;
      if (pts) {
        ctx.save();
        ctx.fillStyle = "#333";
        ctx.font = "10px sans-serif";
        pts.forEach((p, index) => {
          if (index % 2) return;
          const s = screenOf(p, w, h);
          ctx.fillText(String(index), s.x + 4, s.y - 4);
        });
        ctx.restore();
      }
    }
    if (live.showNameAtCursor && live.pointer.inside) {
      const world = worldOf(live.pointer.sx, live.pointer.sy, w, h);
      const id = hitMesh(frame, model, world);
      const mesh = model.meshes.find((item) => item.id === id);
      if (mesh) {
        ctx.save();
        ctx.fillStyle = "#111";
        ctx.font = "12px sans-serif";
        ctx.fillText(mesh.name, live.pointer.sx + 12, live.pointer.sy - 8);
        ctx.restore();
      }
    }
    if (live.trackTrajectory && live.selectedId) {
      const pts = pointsFor(model, frame, live.selectedId);
      if (pts.length && live.trailEpoch === trailSeen) {
        const c = pts.reduce((acc, p) => ({ x: acc.x + p.x / pts.length, y: acc.y + p.y / pts.length }), { x: 0, y: 0 });
        const last = trail[trail.length - 1];
        if (!last || Math.hypot(last.x - c.x, last.y - c.y) > 1) trail.push(c);
        if (trail.length > 90) trail.shift();
      }
    }
    if (live.trailEpoch !== trailSeen) {
      trail.length = 0;
      trailSeen = live.trailEpoch;
    }
    if (trail.length > 1) {
      ctx.save();
      ctx.strokeStyle = "#2f6ea8";
      ctx.beginPath();
      trail.forEach((p, index) => {
        const s = screenOf(p, w, h);
        if (index === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSequence() {
    if (!ctx || live.sequence.length === 0) return;
    const index = sequenceIndex(live.time, live.sequence.length);
    const image = live.sequence[index];
    const bw = Math.min(180, ctx.canvas.width * 0.28);
    const bh = bw * (image.height / Math.max(1, image.width));
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(8, ctx.canvas.height - bh - 28, bw + 8, bh + 20);
    ctx.drawImage(image, 12, ctx.canvas.height - bh - 24, bw, bh);
    ctx.fillStyle = "#fff";
    ctx.font = "12px sans-serif";
    ctx.fillText(`${index + 1}/${live.sequence.length}`, 12, ctx.canvas.height - 8);
    ctx.restore();
  }

  const pick = (model: Model, frame: Frame, world: Vec2, w: number): Drag | null => {
    const radius = (18 * (w / Math.max(1, glCanvas.getBoundingClientRect().width))) / camera.zoom;
    const handles = live.editLevel >= 2 || live.tool === "rotate" || live.tool === "warp" || live.tool === "key";
    const selected = model.deformers.find((item) => item.id === live.selectedId);
    if (handles) {
      const consider = selected ? [selected, ...model.deformers.filter((item) => item.id !== selected.id)] : model.deformers;
      for (const deformer of consider) {
        if (live.locked[deformer.id] || deformer.kind !== "rotation") continue;
        const pivot = frame.pivots.get(deformer.id);
        const handle = frame.handles.get(deformer.id);
        if (handle && Math.hypot(handle.x - world.x, handle.y - world.y) < radius) {
          live.selectedId = deformer.id;
          live.selection = [deformer.id];
          return { kind: "angle", id: deformer.id };
        }
        if (pivot && Math.hypot(pivot.x - world.x, pivot.y - world.y) < radius) {
          live.selectedId = deformer.id;
          live.selection = [deformer.id];
          return { kind: "move", id: deformer.id };
        }
      }
      const warps = model.deformers.filter((item) => item.kind === "warp" && !live.locked[item.id]);
      const ordered = selected?.kind === "warp" ? [selected, ...warps.filter((item) => item.id !== selected.id)] : warps;
      const searchable = live.tool === "warp" || live.tool === "key" ? ordered : ordered.filter((item) => item.id === selected?.id);
      for (const warp of searchable) {
        if (warp.kind !== "warp") continue;
        const pts = frame.warpWorld.get(warp.id) ?? [];
        for (let i = 0; i < pts.length; i++) {
          if (Math.hypot(pts[i].x - world.x, pts[i].y - world.y) < radius) {
            live.selectedId = warp.id;
            live.selection = [warp.id];
            return { kind: "warp", id: warp.id, index: i };
          }
        }
      }
    }
    const meshId = hitMesh(frame, model, world);
    if ((live.tool === "mesh" || live.editLevel >= 3) && live.tool !== "pan") {
      let best: { id: string; index: number; dist: number } | null = null;
      const meshes = live.selectedId ? [model.meshes.find((item) => item.id === live.selectedId)].filter((item) => item != null) : model.meshes;
      for (const mesh of meshes) {
        const pts = frame.verts.get(mesh.id);
        if (!pts || live.locked[mesh.id]) continue;
        for (let i = 0; i < pts.length; i++) {
          const dist = Math.hypot(pts[i].x - world.x, pts[i].y - world.y);
          if (dist < radius && (!best || dist < best.dist)) best = { id: mesh.id, index: i, dist };
        }
      }
      if (best) {
        live.selectedId = best.id;
        live.selection = [best.id];
        return { kind: "vertex", id: best.id, index: best.index };
      }
    }
    if (meshId && !live.locked[meshId]) {
      live.selectedId = meshId;
      live.selection = [meshId];
      return { kind: "select", id: meshId };
    }
    return null;
  };

  const applyDrag = (model: Model, frame: Frame, world: Vec2) => {
    const active = drag;
    if (!active || active.kind === "pan" || active.kind === "select" || !live.armedParamId) return;
    const param = model.parameters.find((item) => item.id === live.armedParamId);
    const value = live.values[live.armedParamId];
    if (live.lockDefault && param && Math.abs(value - param.defaultValue) < 1e-2) {
      live.status = "Default form is locked. Move the parameter off its default first.";
      keyed = live.status;
      return;
    }
    if (active.kind === "vertex") {
      const mesh = model.meshes.find((item) => item.id === active.id);
      if (!mesh) return;
      const pts = (frame.verts.get(mesh.id) ?? []).map((p) => worldToParent(model, frame, mesh.parentId, p));
      if (!pts[active.index]) return;
      pts[active.index] = worldToParent(model, frame, mesh.parentId, world);
      keyMesh(model, live.values, mesh.id, live.armedParamId, value, pts);
      live.status = `Keyed ${mesh.name} vertex on ${live.armedParamId}.`;
      if (live.mirror) live.status += ` ${mirrorKeyed(model, mesh.id, live.armedParamId)}`;
      keyed = live.status;
      return;
    }
    if (active.kind === "warp") {
      const warp = model.deformers.find((item) => item.id === active.id);
      if (!warp || warp.kind !== "warp") return;
      const local = worldToParent(model, frame, warp.parentId, world);
      const cage = (frame.warpLocal.get(warp.id) ?? warp.origin).map((p) => ({ ...p }));
      if (!cage[active.index]) return;
      cage[active.index] = local;
      keyWarp(model, live.values, warp.id, live.armedParamId, value, cage);
      live.status = `Keyed ${warp.name} on ${live.armedParamId} at ${value.toFixed(1)}`;
      if (live.mirror) live.status += ` ${mirrorKeyed(model, warp.id, live.armedParamId)}`;
      keyed = live.status;
      return;
    }
    const deformer = model.deformers.find((item) => item.id === active.id);
    if (!deformer || deformer.kind !== "rotation") return;
    const pose = frame.poses.get(deformer.id) ?? { ...IDENTITY_ROT };
    const phys = physicsAngles[deformer.id] ?? 0;
    if (active.kind === "pivot") {
      const local = worldToParent(model, frame, deformer.parentId, world);
      deformer.pivot = { x: local.x - pose.x, y: local.y - pose.y };
      live.status = "Pivot moved. It is the rotation center, not a key.";
      return;
    }
    const local = worldToParent(model, frame, deformer.parentId, world);
    const desired = { ...pose, angle: pose.angle - phys };
    if (active.kind === "angle") {
      const px = deformer.pivot.x + pose.x;
      const py = deformer.pivot.y + pose.y;
      desired.angle = (Math.atan2(local.y - py, local.x - px) * 180) / Math.PI - phys;
    } else {
      desired.x = local.x - deformer.pivot.x;
      desired.y = local.y - deformer.pivot.y;
      desired.angle = pose.angle - phys;
    }
    keyRotation(model, live.values, deformer.id, live.armedParamId, value, desired);
    live.status = `Keyed ${deformer.name} on ${live.armedParamId} at ${value.toFixed(1)}`;
    if (live.mirror) live.status += ` ${mirrorKeyed(model, deformer.id, live.armedParamId)}`;
    keyed = live.status;
  };

  const loop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;
    const { w, h } = resize();
    const model = liveModel();
    if (model && fittedFor !== live.generation) fit(model, w, h);

    if (model && (live.workspace === "animation" || live.workspace === "form")) {
      if (live.playing) {
        live.time += dt;
        if (live.time >= live.duration) live.time = 0;
      }
      sampleTimeline(model);
      if (!live.playing) drive(model, dt, now);
    } else if (!model && ctx) {
      ctx.clearRect(0, 0, w, h);
    }
    stepBlink(dt);

    let frame: Frame | null = null;
    if (model) {
      const renderValues = renderCopy();
      const extended = live.interp === "extended";
      if (live.physicsOn) {
        const preview = evaluate(model, renderValues, physicsAngles, extended);
        physicsAngles = stepPhysics(model, preview.poses, physics, dt, time, reduced, renderValues);
        frame = evaluate(model, renderValues, physicsAngles, extended);
      } else {
        physicsAngles = {};
        frame = evaluate(model, renderValues, {}, extended);
      }
      const showAll = live.showMesh || live.editLevel === 3 || live.tool === "mesh";
      const wires = showAll || live.editLevel >= 2 ? highlighted(model, live.selectedId) : new Set<string>();
      const solo = soloSet(model);
      const viewW = live.split ? Math.floor(w / 2) : w;
      renderer.draw(model, frame, camera, w, h, showAll, wires, { x: 0, y: 0, w: viewW, h }, solo);
      if (live.split) {
        const zoomed = selectionCamera(model, frame, w - viewW, h) ?? { ...camera, zoom: camera.zoom * 1.8 };
        renderer.draw(model, frame, zoomed, w, h, false, new Set(), { x: viewW, y: 0, w: w - viewW, h }, solo);
      }
      drawOverlay(model, frame, viewW, h, onionFrames(model, renderValues, extended));
      const outside = frame.outside.join("|");
      if (outside !== outsideSig) {
        outsideSig = outside;
        live.outside = frame.outside;
        bump();
      }
      lastFrame = frame;
      live.zoomPct = fitZoom > 0 ? Math.round((camera.zoom / fitZoom) * 1000) / 10 : 100;
    }

    frames++;
    fpsTick += dt;
    if (fpsTick > 0.4) {
      live.fps = Math.round(frames / fpsTick);
      frames = 0;
      fpsTick = 0;
    }
    uiTick += dt;
    if (uiTick > 0.09) {
      uiTick = 0;
      const nextSig = uiSignature();
      if (nextSig !== uiSig) {
        uiSig = nextSig;
        bump();
      }
    }
    void frame;
    raf = requestAnimationFrame(loop);
  };

  function drive(model: Model, dt: number, now: number) {
    if (restore && now > restore.at) {
      for (const [id, value] of Object.entries(restore.values)) {
        if (!live.pinned[id]) live.values[id] = value;
      }
      restore = null;
    }
    if (!(live.follow && live.pointer.inside)) return;
    const has = (id: string) => model.parameters.some((p) => p.id === id);
    const set = (id: string, target: number, lambda: number) => {
      if (!has(id) || live.pinned[id]) return;
      const cur = live.values[id] ?? 0;
      live.values[id] = cur + (target - cur) * (1 - Math.exp(-lambda * dt));
    };
    const head = model.deformers.find((item) => item.id === "head");
    const pivot = head && head.kind === "rotation" ? head.pivot : { x: model.width / 2, y: model.height * 0.35 };
    const screen = screenOf(pivot, glCanvas.width, glCanvas.height);
    const nx = clamp((live.pointer.sx - screen.x) / (glCanvas.width * 0.28), -1, 1);
    const ny = clamp((live.pointer.sy - screen.y) / (glCanvas.height * 0.28), -1, 1);
    set("angleX", nx * 30, 8);
    set("ParamAngleX", nx * 30, 8);
    set("angleY", ny * 22, 8);
    set("ParamAngleY", -ny * 30, 8);
    set("ParamAngleZ", nx * -10, 6);
    set("eyeX", nx, 14);
    set("eyeY", ny, 14);
    set("ParamEyeBallX", nx, 14);
    set("ParamEyeBallY", -ny, 14);
    set("bodyX", nx * 0.55, 4);
    set("ParamBodyX", nx * 10, 4);
  }

  function sampleTimeline(model: Model) {
    const keys = [...live.animKeys].sort((a, b) => a.t - b.t);
    if (keys.length === 0) return;
    const t = quantize(live.time);
    let prev = keys[0];
    let next = keys[keys.length - 1];
    if (t <= prev.t) {
      writeTimeline(model, prev.values);
      return;
    }
    if (t >= next.t) {
      writeTimeline(model, next.values);
      return;
    }
    for (let i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i].t && t <= keys[i + 1].t) {
        prev = keys[i];
        next = keys[i + 1];
        break;
      }
    }
    const u = (t - prev.t) / (next.t - prev.t || 1);
    const ids = new Set([...Object.keys(prev.values), ...Object.keys(next.values)]);
    const mixed: Record<string, number> = {};
    for (const id of ids) {
      const a = prev.values[id] ?? next.values[id] ?? 0;
      const b = next.values[id] ?? a;
      mixed[id] = a + (b - a) * u;
    }
    writeTimeline(model, mixed);
  }

  function writeTimeline(model: Model, values: Record<string, number>) {
    for (const [id, value] of Object.entries(values)) {
      if (live.pinned[id]) continue;
      if (!model.parameters.some((param) => param.id === id)) continue;
      live.values[id] = value;
    }
  }

  function uiSignature() {
    let hash = 0;
    for (const id in live.values) hash = (Math.imul(hash, 33) + Math.round(live.values[id] * 100)) | 0;
    return `${live.fps}|${live.zoomPct}|${live.playing ? 1 : 0}|${live.time.toFixed(2)}|${live.status}|${live.tool}|${live.workspace}|${live.selectedId ?? ""}|${live.showMesh ? 1 : 0}|${live.showChecker ? 1 : 0}|${hash}`;
  }

  function renderCopy() {
    const values = { ...live.values };
    const blink = (id: string) => {
      if (values[id] === undefined) return;
      if (live.pinned[id] && values[id] < 0.4) return;
      values[id] *= blinkAmt;
    };
    blink("eyeOpenL");
    blink("eyeOpenR");
    blink("ParamEyeLOpen");
    blink("ParamEyeROpen");
    return values;
  }

  function stepBlink(dt: number) {
    if (reduced) {
      blinkAmt = 1;
      return;
    }
    blinkT -= dt;
    if (blinkPhase === "wait" && blinkT <= 0) {
      blinkPhase = "down";
      blinkT = 0.055;
    } else if (blinkPhase === "down") {
      blinkAmt = 1 - (1 - Math.max(0, blinkT) / 0.055) * 0.94;
      if (blinkT <= 0) {
        blinkPhase = "hold";
        blinkT = 0.04;
        blinkAmt = 0.06;
      }
    } else if (blinkPhase === "hold") {
      blinkAmt = 0.06;
      if (blinkT <= 0) {
        blinkPhase = "up";
        blinkT = 0.08;
      }
    } else if (blinkPhase === "up") {
      blinkAmt = 0.06 + (1 - Math.max(0, blinkT) / 0.08) * 0.94;
      if (blinkT <= 0) {
        blinkPhase = "wait";
        blinkT = 2.4 + Math.random() * 2.8;
        blinkAmt = 1;
      }
    }
  }

  const onPointer = (event: PointerEvent) => {
    const model = liveModel();
    if (!model) return;
    const { sx, sy } = pointer(event);
    live.pointer.sx = sx;
    live.pointer.sy = sy;
    live.pointer.inside = true;
    const world = worldOf(sx, sy, glCanvas.width, glCanvas.height);
    const extended = live.interp === "extended";
    const canKey = live.workspace !== "animation" && (live.tool === "key" || live.tool === "rotate" || live.tool === "warp" || live.tool === "mesh");
    if (event.type === "pointerdown") {
      uiCanvas.setPointerCapture(event.pointerId);
      down = { sx, sy, moved: false };
      keyed = "";
      const frame = evaluate(model, renderCopy(), physicsAngles, extended);
      if (event.button === 1 || live.tool === "pan") {
        drag = { kind: "pan", sx, sy, cx: camera.x, cy: camera.y };
        return;
      }
      if (event.altKey && event.button === 0) {
        const hit = pick(model, frame, world, glCanvas.width);
        if (hit && (hit.kind === "move" || hit.kind === "angle")) {
          drag = { kind: "pivot", id: hit.id };
          return;
        }
        drag = { kind: "pan", sx, sy, cx: camera.x, cy: camera.y };
        return;
      }
      if (event.button === 0) {
        const hit = pick(model, frame, world, glCanvas.width);
        if (!hit) {
          if (live.tool === "select") {
            live.selectedId = null;
        live.selection = [];
            live.status = "Nothing under the pointer.";
          }
          drag = null;
        } else if (hit.kind === "select") {
          const mesh = model.meshes.find((item) => item.id === hit.id);
          live.status = mesh ? `Selected ${mesh.name}.` : "Selected.";
          drag = null;
        } else if ("id" in hit && canKey) {
          if (!live.armedParamId) live.armedParamId = model.parameters[0]?.id ?? null;
          const name = model.deformers.find((item) => item.id === hit.id)?.name ?? "deformer";
          if (!live.armedParamId) {
            live.status = `Selected ${name}. Add a parameter before keying.`;
            drag = null;
          } else {
            live.status = `Dragging ${name}.`;
            drag = hit;
          }
        } else if ("id" in hit) {
          const name = model.deformers.find((item) => item.id === hit.id)?.name;
          live.status = name ? `Selected ${name}.` : "Selected.";
          drag = null;
        } else {
          drag = null;
        }
        bump();
      }
    } else if (event.type === "pointermove") {
      if (Math.hypot(sx - down.sx, sy - down.sy) > 5) down.moved = true;
      if (!drag) return;
      if (drag.kind === "pan") {
        camera.x = drag.cx - (sx - drag.sx) / camera.zoom;
        camera.y = drag.cy - (sy - drag.sy) / camera.zoom;
        return;
      }
      const frame = evaluate(model, renderCopy(), physicsAngles, extended);
      applyDrag(model, frame, world);
    } else if (event.type === "pointerup") {
      if (live.workspace === "animation" && !down.moved && event.button === 0) smile();
      if (keyed && live.workspace === "form") {
        live.animKeys = live.animKeys.filter((item) => Math.abs(item.t - live.time) > 0.02);
        live.animKeys.push({ t: live.time, values: { ...live.values } });
      }
      if (keyed) pushLog(keyed);
      keyed = "";
      drag = null;
    }
  };

  function smile() {
    const saved: Record<string, number> = {};
    const next: Record<string, number> = { mouthForm: 1, mouthOpen: 0.16, browY: -0.45 };
    for (const [id, value] of Object.entries(next)) {
      if (live.values[id] === undefined || live.pinned[id]) continue;
      saved[id] = live.values[id];
      live.values[id] = value;
    }
    if (Object.keys(saved).length) restore = { at: performance.now() + 1000, values: saved };
  }

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const { sx, sy } = pointer(event as unknown as PointerEvent);
    const before = worldOf(sx, sy, glCanvas.width, glCanvas.height);
    const factor = event.deltaY > 0 ? 0.92 : 1.09;
    camera.zoom = clamp(camera.zoom * factor, 0.08, 12);
    camera.x = before.x - (sx - glCanvas.width / 2) / camera.zoom;
    camera.y = before.y - (sy - glCanvas.height / 2) / camera.zoom;
  };

  uiCanvas.addEventListener("pointerdown", onPointer);
  uiCanvas.addEventListener("pointermove", onPointer);
  uiCanvas.addEventListener("pointerup", onPointer);
  uiCanvas.addEventListener("pointerleave", () => {
    live.pointer.inside = false;
  });
  uiCanvas.addEventListener("wheel", onWheel, { passive: false });
  const onResize = () => resize();
  window.addEventListener("resize", onResize);
  raf = requestAnimationFrame(loop);

  const api = {
    zoom(dir: number) {
      camera.zoom = clamp(camera.zoom * (dir > 0 ? 1.12 : 0.88), 0.05, 16);
    },
    setZoomRatio(ratio: number) {
      camera.zoom = clamp((fitZoom || 1) * ratio, 0.05, 16);
    },
    actual() {
      camera.zoom = Math.min(window.devicePixelRatio || 1, 2);
    },
    fit() {
      fittedFor = -1;
    },
    focus() {
      const model = liveModel();
      if (!model || !lastFrame || !live.selectedId) {
        live.status = "Select an object to focus.";
        bump();
        return;
      }
      const pts = pointsFor(model, lastFrame, live.selectedId);
      if (!pts.length) return;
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
      const rect = glCanvas.getBoundingClientRect();
      camera.x = (minX + maxX) / 2;
      camera.y = (minY + maxY) / 2;
      camera.zoom = clamp(Math.min(rect.width / (maxX - minX + 48), rect.height / (maxY - minY + 48)), 0.08, 12);
      live.status = "Centered on the selection.";
      bump();
    },
    stop() {
      cancelAnimationFrame(raf);
      uiCanvas.removeEventListener("pointerdown", onPointer);
      uiCanvas.removeEventListener("pointermove", onPointer);
      uiCanvas.removeEventListener("pointerup", onPointer);
      uiCanvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      renderer.destroy();
    },
  };
  stage.canvas = glCanvas;
  stage.focus = () => api.focus();
  stage.fit = () => api.fit();
  return api;
}

function liveModel(): Model | null {
  return useStudio.getState().model;
}

function soloSet(model: Model) {
  if (!live.soloId) return null;
  const ids = new Set<string>();
  const under = (parentId: string | null) => {
    let cur = parentId;
    let guard = 0;
    while (cur && guard++ < 32) {
      if (cur === live.soloId) return true;
      cur = model.deformers.find((item) => item.id === cur)?.parentId ?? null;
    }
    return false;
  };
  for (const mesh of model.meshes) {
    if (mesh.id === live.soloId || under(mesh.parentId)) ids.add(mesh.id);
  }
  return ids;
}

function pointsFor(model: Model, frame: Frame, id: string) {
  return frame.verts.get(id) ?? frame.warpWorld.get(id) ?? (frame.pivots.get(id) ? [frame.pivots.get(id)!] : []);
}

function selectionCamera(model: Model, frame: Frame, width: number, height: number): Camera | null {
  if (!live.selectedId) return null;
  const pts = pointsFor(model, frame, live.selectedId);
  if (pts.length === 0) return null;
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
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom: clamp(Math.min(width / (maxX - minX + 48), height / (maxY - minY + 48)), 0.08, 12),
  };
}

function onionFrames(model: Model, values: Record<string, number>, extended: boolean) {
  if (!live.onion) return [];
  const savedTime = live.time;
  const saved = { ...values };
  const q = Math.max(live.frameStep, 1) / 24;
  const frames: Frame[] = [];
  for (const shift of [-q, q]) {
    live.time = Math.max(0, savedTime + shift);
    const copy = { ...saved };
    for (const key of [...live.animKeys].sort((a, b) => a.t - b.t)) {
      if (live.time <= key.t) {
        Object.assign(copy, key.values);
        break;
      }
    }
    frames.push(evaluate(model, copy, {}, extended));
  }
  live.time = savedTime;
  return frames;
}

function quantize(t: number) {
  if (live.frameStep <= 1) return t;
  const q = live.frameStep / 24;
  return Math.floor(t / q) * q;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
