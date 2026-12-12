import type { Model, Vec2 } from "./types";
import type { Frame } from "./evaluate";

export type Camera = { x: number; y: number; zoom: number };

const VERT = `
attribute vec2 a_pos;
attribute vec2 a_uv;
uniform vec2 u_cam;
uniform float u_zoom;
uniform vec2 u_res;
varying vec2 v_uv;
varying vec2 v_world;
void main() {
  vec2 screen = (a_pos - u_cam) * u_zoom + u_res * 0.5;
  vec2 clip = (screen / u_res) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
  v_uv = a_uv;
  v_world = a_pos;
}
`;

const FRAG = `
precision mediump float;
varying vec2 v_uv;
varying vec2 v_world;
uniform sampler2D u_tex;
uniform float u_opacity;
uniform vec4 u_tint;
uniform float u_useTex;
uniform vec3 u_mul;
uniform vec3 u_screen;
uniform vec4 u_box;
uniform float u_grad;
void main() {
  vec4 tex = texture2D(u_tex, v_uv);
  vec4 color = mix(u_tint, tex, u_useTex);
  color.rgb *= u_mul;
  color.rgb = vec3(1.0) - (vec3(1.0) - color.rgb) * (vec3(1.0) - u_screen);
  float gy = clamp((v_world.y - u_box.y) / max(u_box.w, 1.0), 0.0, 1.0);
  color.a *= u_opacity * mix(1.0, gy, u_grad);
  if (color.a < 0.01) discard;
  gl_FragColor = color;
}
`;

type GpuMesh = {
  tex: WebGLTexture;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  wire: WebGLBuffer;
  indexCount: number;
  wireCount: number;
  pos: Float32Array;
  uv: Float32Array;
  scratch: Float32Array;
  wireScratch: Float32Array;
};

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not create a shader.");
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "";
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}

export class MeshRenderer {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  posLoc: number;
  uvLoc: number;
  camLoc: WebGLUniformLocation;
  zoomLoc: WebGLUniformLocation;
  resLoc: WebGLUniformLocation;
  opacityLoc: WebGLUniformLocation;
  tintLoc: WebGLUniformLocation;
  useTexLoc: WebGLUniformLocation;
  mulLoc: WebGLUniformLocation;
  screenLoc: WebGLUniformLocation;
  boxLoc: WebGLUniformLocation;
  gradLoc: WebGLUniformLocation;
  gpu = new Map<string, GpuMesh>();
  signature = "";

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      stencil: true,
    });
    if (!gl) throw new Error("WebGL is not available in this browser.");
    this.gl = gl;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!program) throw new Error("Could not create a WebGL program.");
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Link failed");
    }
    this.program = program;
    this.posLoc = gl.getAttribLocation(program, "a_pos");
    this.uvLoc = gl.getAttribLocation(program, "a_uv");
    const loc = (name: string) => {
      const uniform = gl.getUniformLocation(program, name);
      if (!uniform) throw new Error(`Missing uniform ${name}`);
      return uniform;
    };
    this.camLoc = loc("u_cam");
    this.zoomLoc = loc("u_zoom");
    this.resLoc = loc("u_res");
    this.opacityLoc = loc("u_opacity");
    this.tintLoc = loc("u_tint");
    this.useTexLoc = loc("u_useTex");
    this.mulLoc = loc("u_mul");
    this.screenLoc = loc("u_screen");
    this.boxLoc = loc("u_box");
    this.gradLoc = loc("u_grad");
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  sync(model: Model) {
    const sig = model.meshes.map((m) => `${m.id}:${m.indices.length}:${m.origin.length}`).join("|");
    if (sig === this.signature && this.gpu.size === model.meshes.length) return;
    const gl = this.gl;
    for (const gpu of this.gpu.values()) {
      gl.deleteTexture(gpu.tex);
      gl.deleteBuffer(gpu.vbo);
      gl.deleteBuffer(gpu.ibo);
      gl.deleteBuffer(gpu.wire);
    }
    this.gpu.clear();
    for (const mesh of model.meshes) {
      const tex = gl.createTexture();
      const vbo = gl.createBuffer();
      const ibo = gl.createBuffer();
      const wire = gl.createBuffer();
      if (!tex || !vbo || !ibo || !wire) continue;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const image = model.images[mesh.imageId];
      if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      const count = mesh.origin.length;
      const pos = new Float32Array(count * 2);
      const uv = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        uv[i * 2] = mesh.uvs[i].x;
        uv[i * 2 + 1] = mesh.uvs[i].y;
      }
      const interleaved = new Float32Array(count * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.STATIC_DRAW);
      const lines: number[] = [];
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const a = mesh.indices[t];
        const b = mesh.indices[t + 1];
        const c = mesh.indices[t + 2];
        lines.push(a, b, b, c, c, a);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, wire);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines.length * 2), gl.DYNAMIC_DRAW);
      this.gpu.set(mesh.id, {
        tex,
        vbo,
        ibo,
        wire,
        indexCount: mesh.indices.length,
        wireCount: lines.length,
        pos,
        uv,
        scratch: new Float32Array(count * 4),
        wireScratch: new Float32Array(lines.length * 2),
      });
    }
    this.signature = sig;
  }

  draw(
    model: Model,
    frame: Frame,
    camera: Camera,
    width: number,
    height: number,
    showMesh: boolean,
    selected: Set<string>,
    view: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: width, h: height },
    solo: Set<string> | null = null,
  ) {
    const gl = this.gl;
    this.sync(model);
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(view.x, view.y, view.w, view.h);
    gl.scissor(view.x, view.y, view.w, view.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform2f(this.camLoc, camera.x, camera.y);
    gl.uniform1f(this.zoomLoc, camera.zoom);
    gl.uniform2f(this.resLoc, view.w, view.h);
    const order = [...model.meshes]
      .filter((mesh) => mesh.visible && (!solo || solo.has(mesh.id)))
      .sort((a, b) => (frame.order.get(a.id) ?? a.z) - (frame.order.get(b.id) ?? b.z));
    for (const mesh of order) {
      const gpu = this.gpu.get(mesh.id);
      const verts = frame.verts.get(mesh.id);
      if (!gpu || !verts) continue;
      const paint = frame.paint.get(mesh.id);
      const sources = mesh.clipId ? clipSources(model, mesh.clipId) : [];
      if (sources.length > 0) {
        gl.enable(gl.STENCIL_TEST);
        gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        for (const source of sources) {
          const sourceGpu = this.gpu.get(source.id);
          const sourceVerts = frame.verts.get(source.id);
          if (!sourceGpu || !sourceVerts) continue;
          this.paint(source, sourceGpu, sourceVerts, 1, [1, 1, 1], [0, 0, 0], 0, [0, 0, 1, 1]);
        }
        gl.colorMask(true, true, true, true);
        gl.stencilFunc(mesh.clipInvert ? gl.NOTEQUAL : gl.EQUAL, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      }
      const box = sources.length ? bounds(sources.flatMap((source) => frame.verts.get(source.id) ?? [])) : [0, 0, 1, 1];
      this.paint(
        mesh,
        gpu,
        verts,
        paint?.opacity ?? mesh.opacity,
        paint?.multiply ?? [1, 1, 1],
        paint?.screen ?? [0, 0, 0],
        mesh.clipGradient ?? 0,
        box,
      );
      if (sources.length > 0) gl.disable(gl.STENCIL_TEST);
      if (showMesh || selected.has(mesh.id)) this.wire(mesh, gpu, verts, selected.has(mesh.id));
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  private paint(
    mesh: Model["meshes"][number],
    gpu: GpuMesh,
    verts: { x: number; y: number }[],
    opacity: number,
    multiply: [number, number, number],
    screen: [number, number, number],
    grad: number,
    box: number[],
  ) {
    const gl = this.gl;
    const interleaved = gpu.scratch.length === verts.length * 4 ? gpu.scratch : (gpu.scratch = new Float32Array(verts.length * 4));
    for (let i = 0; i < verts.length; i++) {
      interleaved[i * 4] = verts[i].x;
      interleaved[i * 4 + 1] = verts[i].y;
      interleaved[i * 4 + 2] = gpu.uv[i * 2];
      interleaved[i * 4 + 3] = gpu.uv[i * 2 + 1];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, interleaved);
    gl.enableVertexAttribArray(this.posLoc);
    gl.enableVertexAttribArray(this.uvLoc);
    gl.vertexAttribPointer(this.posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.vertexAttribPointer(this.uvLoc, 2, gl.FLOAT, false, 16, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.ibo);
    gl.uniform1f(this.useTexLoc, 1);
    gl.uniform4f(this.tintLoc, 1, 1, 1, 1);
    gl.uniform3f(this.mulLoc, multiply[0], multiply[1], multiply[2]);
    gl.uniform3f(this.screenLoc, screen[0], screen[1], screen[2]);
    gl.uniform4f(this.boxLoc, box[0], box[1], box[2], box[3]);
    gl.uniform1f(this.gradLoc, grad);
    gl.uniform1f(this.opacityLoc, opacity);
    const blend = mesh.blend ?? "normal";
    if (blend === "add") gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else if (blend === "mul") gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, gpu.tex);
    gl.drawElements(gl.TRIANGLES, gpu.indexCount, gl.UNSIGNED_SHORT, 0);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  info() {
    const { gl } = this;
    return {
      vendor: String(gl.getParameter(gl.VENDOR) ?? ""),
      renderer: String(gl.getParameter(gl.RENDERER) ?? ""),
      version: String(gl.getParameter(gl.VERSION) ?? ""),
    };
  }

  private wire(mesh: Model["meshes"][number], gpu: GpuMesh, verts: { x: number; y: number }[], selected: boolean) {
    const gl = this.gl;
    const lineData = gpu.wireScratch.length === gpu.wireCount * 2 ? gpu.wireScratch : (gpu.wireScratch = new Float32Array(gpu.wireCount * 2));
    const idx = mesh.indices;
    let cursor = 0;
    for (let t = 0; t < idx.length; t += 3) {
      for (const pair of [idx[t], idx[t + 1], idx[t + 1], idx[t + 2], idx[t + 2], idx[t]]) {
        const p = verts[pair];
        lineData[cursor++] = p.x;
        lineData[cursor++] = p.y;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.wire);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData);
    gl.vertexAttribPointer(this.posLoc, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttrib2f(this.uvLoc, 0, 0);
    gl.disableVertexAttribArray(this.uvLoc);
    gl.uniform1f(this.useTexLoc, 0);
    gl.uniform3f(this.mulLoc, 1, 1, 1);
    gl.uniform3f(this.screenLoc, 0, 0, 0);
    gl.uniform1f(this.gradLoc, 0);
    gl.uniform4f(this.tintLoc, selected ? 0.18 : 0.35, selected ? 0.43 : 0.45, selected ? 0.66 : 0.55, selected ? 0.95 : 0.55);
    gl.uniform1f(this.opacityLoc, 1);
    gl.drawArrays(gl.LINES, 0, gpu.wireCount);
  }

  destroy() {
    const gl = this.gl;
    for (const gpu of this.gpu.values()) {
      gl.deleteTexture(gpu.tex);
      gl.deleteBuffer(gpu.vbo);
      gl.deleteBuffer(gpu.ibo);
      gl.deleteBuffer(gpu.wire);
    }
    gl.deleteProgram(this.program);
  }
}

export function hitMesh(frame: Frame, model: Model, world: Vec2): string | null {
  const order = [...model.meshes].filter((m) => m.visible).sort((a, b) => (frame.order.get(b.id) ?? b.z) - (frame.order.get(a.id) ?? a.z));
  for (const mesh of order) {
    const verts = frame.verts.get(mesh.id);
    if (!verts) continue;
    const idx = mesh.indices;
    for (let t = 0; t < idx.length; t += 3) {
      if (pointInTri(world, verts[idx[t]], verts[idx[t + 1]], verts[idx[t + 2]])) return mesh.id;
    }
  }
  return null;
}

function clipSources(model: Model, clipId: string) {
  const direct = model.meshes.find((mesh) => mesh.id === clipId);
  if (direct) return [direct];
  const under = (parentId: string | null) => {
    let cur = parentId;
    let guard = 0;
    while (cur && guard++ < 32) {
      if (cur === clipId) return true;
      cur = model.deformers.find((item) => item.id === cur)?.parentId ?? null;
    }
    return false;
  };
  return model.meshes.filter((mesh) => under(mesh.parentId));
}

function bounds(points: { x: number; y: number }[]) {
  if (points.length === 0) return [0, 0, 1, 1];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return [minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY)];
}

function pointInTri(p: Vec2, a: Vec2, b: Vec2, c: Vec2) {
  const s = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const t = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
  const u = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
  const neg = s < 0 || t < 0 || u < 0;
  const pos = s > 0 || t > 0 || u > 0;
  return !(neg && pos);
}
