import { useEffect, useState, type ReactNode } from "react";
import { packModel } from "@/lib/live/import-model";
import {
  applyCsv,
  bakeParent,
  claimSeat,
  copyForm,
  copyMesh,
  encodeGif,
  forgetSeat,
  keyColors,
  keyDrawOrder,
  keyOrderCorner,
  meshPreset,
  modelToCsv,
  pasteForm,
  pasteMesh,
  readSeats,
  scaleModel,
  sortParameterStructure,
  thisDeviceId,
  zipStore,
} from "@/lib/live/pro";
import type { Model } from "@/lib/live/types";
import {
  emptyModel,
  EXPORT_NOTE,
  expressionDocuments,
  idleKeys,
  installVtuberRig,
  motionDocument,
  synthesizeHeadCorners,
  waveKeys,
} from "@/lib/live/vtuber";
import { stage } from "./engine";
import { bump, live, mountModel, pushLog, remember } from "./store";

export function RigTools({ model }: { model: Model | null }) {
  const [scale, setScale] = useState("1");
  const need = () => {
    live.status = "Import a model first.";
    pushLog(live.status);
    bump();
  };
  const mesh = model?.meshes.find((item) => item.id === live.selectedId);
  return (
    <div className="space-y-1 border-t border-line pt-2">
      <Group title="VTuber">
        <Btn onClick={() => buildVtuber(model)}>Build hierarchy, face grids, and physics</Btn>
        <Btn onClick={() => corners(model)}>Synthesize head corners</Btn>
        <Btn onClick={makeIdle}>Idle loop (breath, body, sway)</Btn>
        <Btn onClick={makeWave}>Wave hotkey (3s, fades)</Btn>
        <Btn onClick={() => exportRuntime(model)}>Export Forma runtime</Btn>
        <Btn onClick={() => exportExpressions(model)}>Export expressions</Btn>
        <Btn onClick={exportMotion}>Export motion</Btn>
        <p className="text-muted">Not a Cubism moc3. VTube Studio cannot open these files. An idle loop does not key Angle X/Y, the eyes, or the mouth.</p>
      </Group>
      <Group title="Draw order">
        <Btn onClick={() => (model ? keyDrawOrder(model) : need())}>Key draw order on the armed parameter</Btn>
        <div className="flex gap-1">
          <Select
            label="Matrix A"
            value={live.matrixA}
            options={model?.parameters ?? []}
            onChange={(id) => {
              live.matrixA = id;
              bump();
            }}
          />
          <Select
            label="Matrix B"
            value={live.matrixB}
            options={model?.parameters ?? []}
            onChange={(id) => {
              live.matrixB = id;
              bump();
            }}
          />
        </div>
        <Btn onClick={() => (model ? keyOrderCorner(model) : need())}>Key this pair. Corners blend by distance, they do not multiply keys.</Btn>
      </Group>
      <Group title="Mask">
        {mesh ? (
          <>
            <Select
              label="Clip"
              value={mesh.clipId ?? ""}
              options={[
                { id: "", name: "None" },
                ... (model?.meshes.filter((item) => item.id !== mesh.id).map((item) => ({ id: item.id, name: item.name })) ?? []),
                ...(model?.deformers.map((item) => ({ id: item.id, name: `${item.name} folder` })) ?? []),
              ]}
              onChange={(id) => {
                mesh.clipId = id || null;
                bump();
              }}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!!mesh.clipInvert}
                onChange={(event) => {
                  mesh.clipInvert = event.target.checked;
                  bump();
                }}
              />
              Invert mask
            </label>
            <label className="block">
              Gradient {Math.round((mesh.clipGradient ?? 0) * 100)}%
              <input
                aria-label="Mask gradient"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={mesh.clipGradient ?? 0}
                onChange={(event) => {
                  mesh.clipGradient = Number(event.target.value);
                  bump();
                }}
              />
            </label>
          </>
        ) : (
          <p className="text-muted">Select an art mesh to clip it.</p>
        )}
      </Group>
      <Group title="Multiply and screen">
        {mesh ? (
          <>
            <ColorRow
              label="Multiply"
              value={mesh.multiply ?? [1, 1, 1]}
              onChange={(value) => {
                mesh.multiply = value;
                bump();
              }}
            />
            <ColorRow
              label="Screen"
              value={mesh.screen ?? [0, 0, 0]}
              onChange={(value) => {
                mesh.screen = value;
                bump();
              }}
            />
            <Btn onClick={() => (model ? keyColors(model) : need())}>Key color on the armed parameter</Btn>
          </>
        ) : (
          <p className="text-muted">Select an art mesh to tint it.</p>
        )}
      </Group>
      <Group title="Form and mesh">
        <div className="flex flex-wrap gap-1">
          <Btn onClick={() => (model ? copyForm(model) : need())}>Copy</Btn>
          <Btn onClick={() => (model ? pasteForm(model, false) : need())}>Paste</Btn>
          <Btn onClick={() => (model ? pasteForm(model, true) : need())}>Blend</Btn>
          <Btn onClick={() => (model ? copyMesh(model) : need())}>Copy mesh</Btn>
          <Btn onClick={() => (model ? pasteMesh(model, false) : need())}>Paste mesh</Btn>
          <Btn onClick={() => (model ? pasteMesh(model, true) : need())}>Paste mirrored</Btn>
        </div>
        <Check
          label="Lock default form"
          checked={live.lockDefault}
          onChange={(value) => {
            live.lockDefault = value;
            live.status = value ? "Default form is locked." : "Default form can be edited.";
            bump();
          }}
        />
        <Check
          label="Live mirror L/R"
          checked={live.mirror}
          onChange={(value) => {
            live.mirror = value;
            live.status = value ? "Live mirror is on. Name the pair L and R." : "Live mirror is off.";
            bump();
          }}
        />
      </Group>
      <Group title="View">
        <div className="flex flex-wrap gap-1">
          <Btn
            onClick={() => {
              live.soloId = live.soloId === live.selectedId ? null : live.selectedId;
              live.status = live.soloId ? "Solo view." : "Solo off.";
              bump();
            }}
          >
            {live.soloId ? "Leave solo" : "Solo"}
          </Btn>
          <Btn onClick={() => stage.focus()}>Focus</Btn>
          <Btn
            onClick={() => {
              live.split = !live.split;
              live.status = live.split ? "Split view. The right side stays on the selection." : "Single view.";
              bump();
            }}
          >
            {live.split ? "One view" : "Split view"}
          </Btn>
          <Btn
            onClick={() => {
              const canvas = stage.canvas;
              if (!canvas) return;
              const copy = document.createElement("canvas");
              copy.width = canvas.width;
              copy.height = canvas.height;
              copy.getContext("2d")?.drawImage(canvas, 0, 0);
              live.guide = copy;
              live.status = "Guide snapshot saved.";
              bump();
            }}
          >
            Guide
          </Btn>
          <Btn
            onClick={() => {
              live.guide = null;
              live.status = "Guide cleared.";
              bump();
            }}
          >
            Clear guide
          </Btn>
        </div>
        <Check
          label="Onion skin"
          checked={live.onion}
          onChange={(value) => {
            live.onion = value;
            bump();
          }}
        />
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-muted">Frame step</span>
          <input
            aria-label="Frame step"
            className="h-7 w-16 border border-line bg-field px-1"
            type="number"
            min={1}
            max={60}
            value={live.frameStep}
            onChange={(event) => {
              live.frameStep = Math.max(1, Math.min(60, Math.round(Number(event.target.value) || 1)));
              live.status = live.frameStep === 1 ? "Every frame." : `${live.frameStep}-frame step.`;
              bump();
            }}
          />
        </div>
      </Group>
      <Group title="Hierarchy">
        <Btn onClick={() => (model ? bakeParent(model) : need())}>Bake parent into children</Btn>
        <Btn onClick={() => (model ? sortParameterStructure(model) : need())}>Sort parameter structure</Btn>
        <label className="flex items-center gap-1">
          Repeat
          <input
            aria-label="Repeat count"
            className="h-7 w-14 border border-line bg-field px-1"
            type="number"
            min={1}
            max={64}
            value={live.repeat}
            onChange={(event) => {
              live.repeat = Math.max(1, Math.min(64, Number(event.target.value) || 1));
              bump();
            }}
          />
        </label>
        <label className="flex items-center gap-1">
          Mesh
          <input
            aria-label="Mesh columns"
            className="h-7 w-14 border border-line bg-field px-1"
            type="number"
            min={0}
            max={256}
            value={meshPreset.cols}
            onChange={(event) => {
              meshPreset.cols = Math.max(0, Math.min(256, Number(event.target.value) || 0));
              bump();
            }}
          />
          <input
            aria-label="Mesh rows"
            className="h-7 w-14 border border-line bg-field px-1"
            type="number"
            min={0}
            max={256}
            value={meshPreset.rows}
            onChange={(event) => {
              meshPreset.rows = Math.max(0, Math.min(256, Number(event.target.value) || 0));
              bump();
            }}
          />
        </label>
        <label className="flex items-center gap-1">
          Scale
          <input className="h-7 w-16 border border-line bg-field px-1" value={scale} onChange={(event) => setScale(event.target.value)} />
          <Btn onClick={() => (model ? scaleModel(model, Number(scale)) : need())}>Apply</Btn>
        </label>
        {live.outside.length ? <p className="text-muted">Outside a warp: {live.outside.join(", ")}</p> : <p className="text-muted">No vertices outside a parent warp.</p>}
      </Group>
      <Group title="Files">
        <div className="flex flex-wrap gap-1">
          <Btn onClick={() => (model ? download("names.csv", new Blob([modelToCsv(model)], { type: "text/csv" })) : need())}>Export CSV</Btn>
          <Btn onClick={() => (model ? void importCsv(model) : need())}>Import CSV</Btn>
          <Btn onClick={() => (model ? void gather(model) : need())}>Gather files</Btn>
          <Btn onClick={() => void recordWebm()}>Export WebM</Btn>
          <Btn onClick={() => void exportFrames(model, "png")}>PNG sequence</Btn>
          <Btn onClick={() => void exportFrames(model, "gif")}>GIF</Btn>
        </div>
        <div className="flex gap-1">
          {[1, 2].map((scale) => (
            <Btn
              key={scale}
              onClick={() => {
                live.exportScale = scale;
                live.status = scale === 1 ? "Export at the screen buffer." : "Export at 2× the screen buffer, up to 4096px on the long edge.";
                bump();
              }}
            >
              {live.exportScale === scale ? `${scale}×` : `${scale}× export`}
            </Btn>
          ))}
        </div>
        <Btn onClick={() => void importSequence()}>Import image sequence</Btn>
        {live.sequence.length ? (
          <label className="block">
            Rate when the graph has no keys {live.sequenceRate.toFixed(2)}
            <input
              aria-label="Sequence rate"
              type="range"
              min={0.25}
              max={3}
              step={0.05}
              value={live.sequenceRate}
              onChange={(event) => {
                live.sequenceRate = Number(event.target.value);
                bump();
              }}
            />
          </label>
        ) : null}
        <Seats />
        <p className="text-muted">PNG and GIF export every frame at the chosen scale. The long edge stops at 4096px because that is the drawing buffer, not a free-tier cap. WebM records the canvas with no watermark.</p>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="border border-line bg-field px-2 py-1">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-1 space-y-1">{children}</div>
    </details>
  );
}

function Btn({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="min-h-11 border border-line bg-chrome px-2 text-left lg:min-h-7" onClick={onClick}>
      {children}
    </button>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (id: string) => void;
}) {
  return (
    <label className="min-w-0 flex-1">
      <span className="text-muted">{label}</span>
      <select className="h-7 w-full border border-line bg-field" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.id || "none"} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: [number, number, number];
  onChange: (value: [number, number, number]) => void;
}) {
  return (
    <label className="block">
      {label}
      <span className="flex gap-1">
        {value.map((channel, index) => (
          <input
            key={label + index}
            aria-label={`${label} ${index}`}
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={channel}
            onChange={(event) => {
              const next = [...value] as [number, number, number];
              next[index] = Number(event.target.value);
              onChange(next);
            }}
          />
        ))}
      </span>
    </label>
  );
}

function Seats() {
  const [name, setName] = useState("Desk");
  const [seats, setSeats] = useState<{ id: string; name: string }[]>([]);
  const [self, setSelf] = useState("");
  const refresh = () => {
    setSeats(readSeats());
    setSelf(thisDeviceId());
  };
  useEffect(refresh, []);
  return (
    <div className="space-y-1 border-t border-line pt-1">
      <p>Two seats, saved in this browser</p>
      {seats.length === 0 ? <p className="text-muted">No seats named yet.</p> : null}
      {seats.map((seat) => (
        <div key={seat.id} className="flex items-center justify-between gap-2">
          <span>
            {seat.name}
            {seat.id === self ? " · this browser" : ""}
          </span>
          <Btn
            onClick={() => {
              live.status = forgetSeat(seat.id);
              refresh();
              bump();
            }}
          >
            Remove
          </Btn>
        </div>
      ))}
      <label className="flex items-center gap-1">
        <input className="h-7 min-w-0 flex-1 border border-line bg-field px-1" aria-label="Seat name" value={name} onChange={(event) => setName(event.target.value)} />
        <Btn
          onClick={() => {
            live.status = claimSeat(name);
            refresh();
            bump();
          }}
        >
          Save seat
        </Btn>
      </label>
    </div>
  );
}

export function buildVtuber(model: Model | null) {
  remember();
  const current = model ?? emptyModel();
  if (!model) mountModel(current);
  const note = installVtuberRig(current);
  for (const param of current.parameters) {
    if (live.values[param.id] === undefined) live.values[param.id] = param.defaultValue;
  }
  live.editLevel = 2;
  live.mode = "rig";
  live.workspace = "modeling";
  live.follow = false;
  live.status = note;
  pushLog(note);
  bump();
}

export function corners(model: Model | null) {
  if (!model) {
    live.status = "Build the VTuber rig first.";
    bump();
    return;
  }
  remember();
  live.status = synthesizeHeadCorners(model);
  pushLog(live.status);
  bump();
}

export function makeIdle() {
  live.workspace = "animation";
  live.mode = "perform";
  live.follow = false;
  live.playing = false;
  live.duration = 6;
  live.time = 0;
  live.frameStep = 1;
  live.loopTrim = true;
  live.motionLoop = true;
  live.motionFade = 0.4;
  live.animKeys = idleKeys(6);
  live.status = "6 second idle at 30 fps. Breath leads, body is 4 frames later, sway is 8 frames later. The seam matches. Angle X, Angle Y, eye open, and mouth open are not keyed.";
  pushLog(live.status);
  bump();
}

export function makeWave() {
  live.workspace = "animation";
  live.mode = "perform";
  live.follow = false;
  live.playing = false;
  live.duration = 3;
  live.time = 0;
  live.frameStep = 1;
  live.loopTrim = false;
  live.motionLoop = false;
  live.motionFade = 0.4;
  live.animKeys = waveKeys(3);
  live.status = "3 second wave. Fade 0.4s on the way in and out. Loop stays off. It does turn the head, so it should be a hotkey, not an always-on idle.";
  pushLog(live.status);
  bump();
}

export function exportRuntime(model: Model | null) {
  if (!model) {
    live.status = "Build or import a model first.";
    bump();
    return;
  }
  const json = new TextEncoder().encode(JSON.stringify(packModel(model)));
  const note = new TextEncoder().encode(EXPORT_NOTE);
  download(`${model.name || "model"}-runtime.zip`, zipStore([
    { name: "model.forma.json", data: json },
    { name: "README.txt", data: note },
  ]));
  live.status = EXPORT_NOTE;
  pushLog("Exported the Forma runtime package.");
  bump();
}

export function exportExpressions(model: Model | null) {
  if (!model) {
    live.status = "Build or import a model first.";
    bump();
    return;
  }
  const files = expressionDocuments(model).map((item) => ({
    name: item.name,
    data: new TextEncoder().encode(JSON.stringify(item.body, null, 2)),
  }));
  files.push({ name: "README.txt", data: new TextEncoder().encode(EXPORT_NOTE) });
  download(`${model.name || "model"}-expressions.zip`, zipStore(files));
  live.status = `Exported ${files.length - 1} expression files. ${EXPORT_NOTE}`;
  pushLog(live.status);
  bump();
}

export function exportMotion() {
  const doc = motionDocument(live.animKeys, live.duration, live.motionLoop, live.motionFade);
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  download(live.motionLoop ? "idle.forma-motion.json" : "wave.forma-motion.json", blob);
  live.status = live.motionLoop
    ? "Idle motion saved. Turn loop on in the player. Do not expect VTube Studio to read this JSON."
    : "Wave motion saved with a 0.4s fade. Leave loop off.";
  pushLog(live.status);
  bump();
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

async function importCsv(model: Model) {
  const file = await pickFile(".csv,text/csv");
  if (!file) return;
  applyCsv(model, await file.text());
}

async function gather(model: Model) {
  const json = new TextEncoder().encode(JSON.stringify(packModel(model)));
  const csv = new TextEncoder().encode(modelToCsv(model));
  download(`${model.name || "model"}-gather.zip`, zipStore([
    { name: "model.json", data: json },
    { name: "names.csv", data: csv },
  ]));
  live.status = "Gathered the project and the name table. Textures are inside the JSON.";
  pushLog(live.status);
  bump();
}

export async function recordWebm() {
  const canvas = stage.canvas;
  if (!canvas || typeof MediaRecorder === "undefined") {
    live.status = "This browser cannot record the canvas.";
    bump();
    return;
  }
  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
  live.playing = true;
  live.time = 0;
  live.captureScale = live.exportScale || 1;
  live.status = "Recording WebM.";
  bump();
  await wait(90);
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const done = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start();
  const length = live.loopTrim ? Math.max(0.2, live.duration - 1 / 30) : Math.max(0.4, live.duration);
  await wait(length * 1000);
  recorder.stop();
  await done;
  live.playing = false;
  live.captureScale = 1;
  download("forma.webm", new Blob(chunks, { type: "video/webm" }));
  live.status = live.loopTrim
    ? `Saved forma.webm without the duplicated last frame. The canvas is transparent; some players still show black. Use the PNG sequence when you need the alpha.`
    : `Saved forma.webm at ${canvas.width}×${canvas.height}.`;
  bump();
}

export async function exportFrames(model: Model | null, kind: "png" | "gif") {
  const canvas = stage.canvas;
  if (!canvas || !model) return;
  const step = Math.max(live.frameStep, 1) / 24;
  const count = Math.max(1, Math.ceil(live.duration / step));
  const saved = live.time;
  live.playing = false;
  live.captureScale = live.exportScale || 1;
  bump();
  await wait(90);
  const pixels = canvas.width * canvas.height * count;
  if (kind === "gif" && pixels > 40_000_000) {
    live.captureScale = 1;
    live.time = saved;
    live.status = "That GIF would not fit in memory. Shorten the timeline or use the PNG sequence, which keeps full resolution.";
    bump();
    return;
  }
  if (kind === "png") {
    const files: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < count; i++) {
      live.time = Math.min(live.duration, i * step);
      bump();
      await wait(40);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) files.push({ name: `frame-${String(i).padStart(4, "0")}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    download("frames.zip", zipStore(files));
  } else {
    const w = canvas.width;
    const h = canvas.height;
    const copy = document.createElement("canvas");
    copy.width = w;
    copy.height = h;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    const frames: Uint8ClampedArray[] = [];
    for (let i = 0; i < count; i++) {
      live.time = Math.min(live.duration, i * step);
      bump();
      await wait(40);
      ctx?.clearRect(0, 0, w, h);
      ctx?.drawImage(canvas, 0, 0, w, h);
      const data = ctx?.getImageData(0, 0, w, h).data;
      if (data) frames.push(new Uint8ClampedArray(data));
    }
    const gif = encodeGif(w, h, frames, Math.max(2, Math.round(step * 100)));
    download("forma.gif", new Blob([gif], { type: "image/gif" }));
  }
  live.time = saved;
  live.captureScale = 1;
  live.status = `${kind === "png" ? "PNG sequence" : "GIF"}: ${count} frames at ${canvas.width}×${canvas.height}.`;
  pushLog(live.status);
  bump();
}

async function importSequence() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/webp,image/jpeg";
  input.multiple = true;
  const files = await new Promise<FileList | null>((resolve) => {
    input.onchange = () => resolve(input.files);
    input.click();
  });
  if (!files || files.length === 0) return;
  const images = await Promise.all(
    [...files].map(async (file) => {
      const img = new Image();
      img.src = URL.createObjectURL(file);
      await img.decode();
      return img;
    }),
  );
  live.sequence = images;
  live.sequenceKeys = [];
  live.status = `Imported ${images.length} sequence frames. Key them on the graph to remap time.`;
  pushLog(live.status);
  bump();
}

function pickFile(accept: string) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  return new Promise<File | null>((resolve) => {
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
