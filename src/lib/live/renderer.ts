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
void main() {
  vec2 screen = (a_pos - u_cam) * u_zoom + u_res * 0.5;
  vec2 clip = (screen / u_res) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FRAG = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_opacity;
uniform vec4 u_tint;
uniform float u_useTex;
void main() {
  vec4 tex = texture2D(u_tex, v_uv);
  vec4 color = mix(u_tint, tex, u_useTex);
  color.a *= u_opacity;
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
  gpu = new Map<string, GpuMesh>();
  signature = "";

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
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
      });
    }
    this.signature = sig;
  }

  draw(model: Model, frame: Frame, camera: Camera, width: number, height: number, showMesh: boolean, selected: Set<string>) {
    const gl = this.gl;
    this.sync(model);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform2f(this.camLoc, camera.x, camera.y);
    gl.uniform1f(this.zoomLoc, camera.zoom);
    gl.uniform2f(this.resLoc, width, height);
    const order = [...model.meshes].filter((m) => m.visible).sort((a, b) => a.z - b.z);
    for (const mesh of order) {
      const gpu = this.gpu.get(mesh.id);
      const verts = frame.verts.get(mesh.id);
      if (!gpu || !verts) continue;
      for (let i = 0; i < verts.length; i++) {
        gpu.pos[i * 2] = verts[i].x;
        gpu.pos[i * 2 + 1] = verts[i].y;
      }
      const interleaved = new Float32Array(verts.length * 4);
      for (let i = 0; i < verts.length; i++) {
        interleaved[i * 4] = gpu.pos[i * 2];
        interleaved[i * 4 + 1] = gpu.pos[i * 2 + 1];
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
      gl.uniform1f(this.opacityLoc, mesh.opacity);
      const blend = mesh.blend ?? "normal";
      if (blend === "add") gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      else if (blend === "mul") gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, gpu.tex);
      gl.drawElements(gl.TRIANGLES, gpu.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      if (showMesh || selected.has(mesh.id)) {
        const lineData = new Float32Array(gpu.wireCount * 2);
        const idx = mesh.indices;
        let w = 0;
        for (let t = 0; t < idx.length; t += 3) {
          for (const pair of [idx[t], idx[t + 1], idx[t + 1], idx[t + 2], idx[t + 2], idx[t]]) {
            const p = verts[pair];
            lineData[w++] = p.x;
            lineData[w++] = p.y;
          }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.wire);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData);
        gl.vertexAttribPointer(this.posLoc, 2, gl.FLOAT, false, 8, 0);
        gl.vertexAttrib2f(this.uvLoc, 0, 0);
        gl.disableVertexAttribArray(this.uvLoc);
        gl.uniform1f(this.useTexLoc, 0);
        if (selected.has(mesh.id)) gl.uniform4f(this.tintLoc, 0.18, 0.43, 0.66, 0.95);
        else gl.uniform4f(this.tintLoc, 0.35, 0.45, 0.55, 0.55);
        gl.uniform1f(this.opacityLoc, 1);
        gl.drawArrays(gl.LINES, 0, gpu.wireCount);
      }
    }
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
  const order = [...model.meshes].filter((m) => m.visible).sort((a, b) => b.z - a.z);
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

function pointInTri(p: Vec2, a: Vec2, b: Vec2, c: Vec2) {
  const s = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const t = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
  const u = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
  const neg = s < 0 || t < 0 || u < 0;
  const pos = s > 0 || t > 0 || u > 0;
  return !(neg && pos);
}
