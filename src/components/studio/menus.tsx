import { useEffect, useRef, useState, type ReactNode } from "react";
import { packModel, unpackModel, type PackedModel } from "@/lib/live/import-model";
import { claimSeat, forgetSeat, readSeats, scaleModel, thisDeviceId } from "@/lib/live/pro";
import { buildSample } from "@/lib/live/sample";
import type { ArtMesh, Deformer, Model } from "@/lib/live/types";
import { stage } from "./engine";
import { AppearanceDialog } from "./appearance-dialog";
import { androidUpdate } from "@/lib/live/android-update";
import { windowsUpdate } from "@/lib/live/windows-update";
import { applyAppearance, cloneAppearance, loadAppearance, presetById, saveAppearance, type Appearance } from "@/lib/live/appearance";
import { exportFrames, recordWebm, buildVtuber, exportExpressions, exportMotion, exportRuntime, makeIdle, makeWave } from "./rig-tools";
import { bump, live, mountModel, pushLog, redo, remember, resetPose, undo, useStudio, type EditLevel, type Workspace } from "./store";

type Item = {
  label: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  sep?: boolean;
  dim?: boolean;
  children?: Item[];
  run?: () => void;
};

type DialogId = "manual" | "shortcuts" | "stats" | "canvas" | "resize" | "search" | "env" | "external" | "seats" | "history" | "about" | "recent" | null;

const PROJECT = "https://github.com/sketchyPlushie/2.5";
let openPicker = () => {};
let fitView = () => {};

export function bindMenus(actions: { open: () => void; fit: () => void }) {
  openPicker = actions.open;
  fitView = actions.fit;
}

const RECENT_KEY = "forma-recent";

type Recent = { name: string; json: string };

function readRecent(): Recent[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as Recent[];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.json === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

function rememberRecent(model: Model) {
  try {
    const json = JSON.stringify(packModel(model));
    if (json.length > 1_500_000) {
      live.status = "Saved. This project is too large to keep under Recent Files.";
      return;
    }
    const next = [{ name: model.name || "model", json }, ...readRecent().filter((item) => item.name !== model.name)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    live.status = "Saved. Recent Files could not store this project.";
  }
}

function model() {
  return useStudio.getState().model;
}

function need() {
  live.status = "Load a model first. File → Open.";
  pushLog("[INFO] No model is open.");
  bump();
}

function save(as: boolean) {
  const current = model();
  if (!current) return need();
  if (as) {
    const name = window.prompt("Save as", current.name || "model");
    if (!name) return;
    current.name = name.trim() || current.name;
  }
  const blob = new Blob([JSON.stringify(packModel(current))], { type: "application/json" });
  downloadBlob(`${(current.name || "model").replace(/\s+/g, "-").toLowerCase()}.forma.json`, blob);
  rememberRecent(current);
  live.status = `Saved ${current.name}.`;
  pushLog(`[INFO] Saved ${current.name}.`);
  bump();
}

async function openRecent(entry?: Recent) {
  const item = entry ?? readRecent()[0];
  if (!item) {
    live.status = "No recent files.";
    bump();
    return;
  }
  try {
    mountModel(await unpackModel(JSON.parse(item.json) as PackedModel));
    live.status = `Opened ${item.name}.`;
    pushLog(`[INFO] Opened recent file ${item.name}.`);
    bump();
  } catch {
    live.status = "That recent file could not be read.";
    bump();
  }
}

export function closeDocument() {
  live.selectedId = null;
  live.selection = [];
  live.status = "The canvas will be displayed after the model is loaded.";
  pushLog("[INFO] Closed model.");
  useStudio.setState((s) => ({ model: null, rev: s.rev + 1 }));
}

function idsOf() {
  return live.selection.length ? live.selection : live.selectedId ? [live.selectedId] : [];
}

export function deleteSelection() {
  const current = model();
  if (!current) return need();
  const ids = idsOf();
  if (!ids.length) {
    live.status = "Nothing selected.";
    bump();
    return;
  }
  remember();
  for (const id of ids) removeId(current, id);
  live.selectedId = null;
  live.selection = [];
  live.status = ids.length > 1 ? `Deleted ${ids.length} objects.` : "Deleted the selection.";
  pushLog(`[INFO] ${live.status}`);
  bump();
}

function removeId(current: Model, id: string) {
  const parentId = current.deformers.find((item) => item.id === id)?.parentId ?? current.meshes.find((item) => item.id === id)?.parentId ?? null;
  for (const item of current.deformers) if (item.parentId === id) item.parentId = parentId;
  for (const item of current.meshes) if (item.parentId === id) item.parentId = parentId;
  current.deformers = current.deformers.filter((item) => item.id !== id);
  current.meshes = current.meshes.filter((item) => item.id !== id);
  current.physics = current.physics.filter((item) => item.targetId !== id);
  delete current.rotTracks[id];
  delete current.warpTracks[id];
  delete current.meshTracks[id];
  delete current.orderTracks?.[id];
  delete current.colorTracks?.[id];
  delete current.opacityTracks?.[id];
  if (current.orderCorners) current.orderCorners = current.orderCorners.filter((item) => item.meshId !== id);
  delete current.images[id];
}

type Clip =
  | { kind: "mesh"; mesh: ArtMesh; image: HTMLCanvasElement | null }
  | { kind: "deformer"; deformer: Deformer };

let clip: Clip | null = null;
let paramClip: number | null = null;

export function copySelection() {
  const current = model();
  if (!current || !live.selectedId) {
    live.status = "Nothing selected.";
    bump();
    return;
  }
  const mesh = current.meshes.find((item) => item.id === live.selectedId);
  const deformer = current.deformers.find((item) => item.id === live.selectedId);
  if (mesh) clip = { kind: "mesh", mesh: structuredClone(mesh), image: current.images[mesh.imageId] ?? null };
  else if (deformer) clip = { kind: "deformer", deformer: structuredClone(deformer) };
  else {
    live.status = "Nothing selected.";
    bump();
    return;
  }
  live.status = "Copied.";
  pushLog("[INFO] Copied the selection.");
  bump();
}

export function pasteSelection() {
  const current = model();
  if (!current || !clip) {
    live.status = clip ? "Load a model first." : "The clipboard is empty.";
    bump();
    return;
  }
  remember();
  const id = `c_${Math.random().toString(36).slice(2, 8)}`;
  if (clip.kind === "mesh") {
    const mesh = structuredClone(clip.mesh);
    mesh.id = id;
    mesh.imageId = id;
    mesh.name = `${mesh.name} copy`;
    if (clip.image) current.images[id] = clip.image;
    current.meshes.push(mesh);
  } else {
    const deformer = structuredClone(clip.deformer);
    deformer.id = id;
    deformer.name = `${deformer.name} copy`;
    current.deformers.push(deformer);
  }
  live.selectedId = id;
  live.selection = [id];
  live.status = "Pasted.";
  pushLog("[INFO] Pasted.");
  bump();
}

export function cutSelection() {
  copySelection();
  if (clip) deleteSelection();
}

export function selectAll() {
  const current = model();
  if (!current) return need();
  live.selection = [...current.deformers.map((item) => item.id), ...current.meshes.map((item) => item.id)];
  live.selectedId = live.selection[0] ?? null;
  live.status = `Selected ${live.selection.length}.`;
  bump();
}

export function deselect() {
  live.selectedId = null;
  live.selection = [];
  live.status = "Deselected.";
  bump();
}

export function deselectHiddenLocked() {
  const current = model();
  if (!current || !live.selectedId) return deselect();
  const mesh = current.meshes.find((item) => item.id === live.selectedId);
  const hidden = mesh ? !mesh.visible : false;
  if (hidden || live.locked[live.selectedId]) deselect();
  else {
    live.status = "The selection is visible and unlocked.";
    bump();
  }
}

function copyParam() {
  const current = model();
  const param = current?.parameters.find((item) => item.id === live.armedParamId);
  if (!param) {
    live.status = "Arm a parameter first.";
    bump();
    return;
  }
  paramClip = live.values[param.id] ?? param.defaultValue;
  live.status = `Copied ${param.name}.`;
  pushLog(`[INFO] Copied parameter ${param.name}.`);
  bump();
}

function pasteParam() {
  const current = model();
  const param = current?.parameters.find((item) => item.id === live.armedParamId);
  if (!param || paramClip === null) {
    live.status = "Copy a parameter value first.";
    bump();
    return;
  }
  live.values[param.id] = paramClip;
  live.pinned[param.id] = true;
  live.status = `Pasted ${param.name}.`;
  bump();
}

function togglePanel(key: keyof typeof live.panels) {
  live.panels[key] = !live.panels[key];
  live.status = `${live.panels[key] ? "Shown" : "Hidden"}: ${key}.`;
  bump();
}

function check(label: string, on: boolean, run: () => void, shortcut?: string): Item {
  return { label, checked: on, shortcut, run };
}

export function setWorkspace(workspace: Workspace) {
  live.workspace = workspace;
  live.follow = workspace === "animation";
  if (workspace === "animation") {
    live.mode = "perform";
    live.tool = "select";
    live.playing = false;
    live.status = "Animation. Key the timeline. The parameter sliders are the dope sheet.";
  } else if (workspace === "form") {
    live.mode = "rig";
    live.tool = "warp";
    live.editLevel = 3;
    live.playing = false;
    live.follow = false;
    live.status = "Form animation. Sculpt this frame. It is stored on the timeline, not as a new modeling default.";
  } else {
    live.mode = "view";
    live.tool = "select";
    live.editLevel = 2;
    live.status = "Modeling. Parts, deformers, and parameter keyforms.";
  }
  bump();
}

export function setLevel(level: EditLevel) {
  live.editLevel = level;
  live.status = level === 1 ? "Edit level 1 — select objects." : level === 2 ? "Edit level 2 — deformer handles." : "Edit level 3 — mesh wires.";
  bump();
}

function downloadAndroid() {
  const link = document.createElement("a");
  link.href = androidUpdate.href;
  link.download = androidUpdate.file;
  document.body.appendChild(link);
  link.click();
  link.remove();
  live.status = `Downloading ${androidUpdate.name}. ${androidUpdate.notes}`;
  pushLog(`[INFO] ${androidUpdate.name} download started.`);
  bump();
}

function downloadWindows() {
  const link = document.createElement("a");
  link.href = windowsUpdate.href;
  link.download = windowsUpdate.file;
  document.body.appendChild(link);
  link.click();
  link.remove();
  live.status = `Downloading ${windowsUpdate.name}. ${windowsUpdate.notes} If Windows says the publisher is unknown, choose More info, then Run anyway.`;
  pushLog(`[INFO] ${windowsUpdate.name} download started.`);
  bump();
}

function openLog() {
  live.panels.log = true;
  live.hidePalettes = false;
  live.bottomTab = "log";
  live.dock = "log";
  live.status = "Log.";
  bump();
}

function recentItems(): Item[] {
  const recent = readRecent();
  return recent.length ? recent.map((item) => ({ label: item.name, run: () => void openRecent(item) })) : [{ label: "None", disabled: true }];
}

function cycleWorkspace(dir: number) {
  const order = ["modeling", "animation", "form"] as const;
  const index = order.indexOf(live.workspace);
  setWorkspace(order[(index + dir + order.length) % order.length]);
}

export function MenuBar({
  onDialog,
}: {
  onDialog: (dialog: "help" | "physics" | "atlas") => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);
  const [dialog, setDialog] = useState<DialogId>(null);
  const [, setTheme] = useState<"light" | "dark">("light");
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const rev = useStudio((s) => s.rev);
  useEffect(() => {
    const look = loadAppearance();
    applyAppearance(look);
    live.showChecker = look.canvas.mode === "checker";
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-menu]")) return;
      setOpen(null);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, []);
  useEffect(() => {
    const onDialogEvent = (event: Event) => setDialog((event as CustomEvent<DialogId>).detail);
    window.addEventListener("forma-dialog", onDialogEvent);
    return () => window.removeEventListener("forma-dialog", onDialogEvent);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const key = event.key.toLowerCase();
      const meta = event.ctrlKey || event.metaKey;
      if (meta && key === "o") {
        event.preventDefault();
        openPicker();
      } else if (meta && event.shiftKey && key === "s") {
        event.preventDefault();
        save(true);
      } else if (meta && key === "s") {
        event.preventDefault();
        save(false);
      } else if (meta && key === "w") {
        event.preventDefault();
        closeDocument();
      } else if (meta && key === "z") {
        event.preventDefault();
        undo();
      } else if (meta && key === "y") {
        event.preventDefault();
        redo();
      } else if (meta && key === "x") {
        event.preventDefault();
        cutSelection();
      } else if (meta && key === "c") {
        event.preventDefault();
        copySelection();
      } else if (meta && key === "v") {
        event.preventDefault();
        pasteSelection();
      } else if (meta && key === "a") {
        event.preventDefault();
        selectAll();
      } else if (meta && key === "f") {
        event.preventDefault();
        setDialog("search");
      } else if (event.altKey && event.shiftKey && meta && key === "k") {
        event.preventDefault();
        setDialog("shortcuts");
      } else if (event.shiftKey && meta && key === "d") {
        event.preventDefault();
        live.highlightOverlap = !live.highlightOverlap;
        bump();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        deleteSelection();
      } else if (event.key === "Escape") deselect();
      else if (event.key === "F4" && event.altKey) {
        event.preventDefault();
        live.status = "Close the browser tab to exit. This page cannot close itself.";
        bump();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const current = model();
  const menus: { id: string; label: string; items: Item[] }[] = [
    {
      id: "file",
      label: "File",
      items: [
        { label: "New", run: closeDocument },
        { label: "Open…", shortcut: "Ctrl+O", run: openPicker },
        { label: "Open Recent File", children: recentItems() },
        { label: "Recent Files", children: recentItems() },
        { sep: true, label: "" },
        { label: "Close", shortcut: "Ctrl+W", run: closeDocument },
        { label: "Close all", run: closeDocument },
        { sep: true, label: "" },
        { label: "Save", shortcut: "Ctrl+S", run: () => save(false) },
        { label: "Save as…", shortcut: "Ctrl+Shift+S", run: () => save(true) },
        { label: windowsUpdate.name, run: downloadWindows },
        { label: androidUpdate.name, run: downloadAndroid },
        {
          label: "Export Image/Video",
          children: [
            { label: "Current frame PNG", run: () => void exportStill() },
            { label: "PNG sequence", run: () => void exportFrames(current, "png") },
            { label: "GIF", run: () => void exportFrames(current, "gif") },
            { label: "WebM", run: () => void recordWebm() },
          ],
        },
        { label: "Export For Runtime", run: () => save(false) },
        { sep: true, label: "" },
        { label: "Environment Settings…", run: () => setDialog("env") },
        { label: "Keyboard Shortcuts…", shortcut: "Ctrl+Alt+Shift+K", run: () => setDialog("shortcuts") },
        { label: "External Application Integration Settings…", run: () => setDialog("external") },
        { sep: true, label: "" },
        { label: "Model Statistics…", run: () => setDialog("stats") },
        { label: "Canvas Settings…", run: () => setDialog("canvas") },
        { label: "Resize Model…", run: () => setDialog("resize") },
        { sep: true, label: "" },
        {
          label: "Exit",
          shortcut: "Alt+F4",
          run: () => {
            live.status = "Close the browser tab to exit. This page cannot close itself.";
            bump();
          },
        },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { label: "Undo", shortcut: "Ctrl+Z", run: undo },
        { label: "Redo", shortcut: "Ctrl+Y", run: redo },
        { sep: true, label: "" },
        { label: "Cut", shortcut: "Ctrl+X", run: cutSelection },
        { label: "Copy", shortcut: "Ctrl+C", run: copySelection },
        { label: "Paste", shortcut: "Ctrl+V", run: pasteSelection },
        { label: "Delete", shortcut: "Del", run: deleteSelection },
        { sep: true, label: "" },
        { label: "<Common>", dim: true },
        { label: "Copy Parameter Value", run: copyParam },
        { label: "Paste Parameter Value", run: pasteParam },
        { sep: true, label: "" },
        { label: "Deselect", shortcut: "Escape", run: deselect },
        { label: "Deselect Hidden and Locked Objects", run: deselectHiddenLocked },
        { label: "Select All", shortcut: "Ctrl+A", run: selectAll },
        { label: "Search and Replace…", shortcut: "Ctrl+F", run: () => setDialog("search") },
        { sep: true, label: "" },
        { label: "Reset parameters", run: () => (current ? resetPose() : need()) },
      ],
    },
    {
      id: "show",
      label: "Show",
      items: [
        check("Grid", live.showGrid, () => {
          live.showGrid = !live.showGrid;
          bump();
        }),
        check("Guide", Boolean(live.guide) && live.showGuide, () => {
          live.showGuide = !live.showGuide;
          live.status = live.guide ? (live.showGuide ? "Guide on." : "Guide hidden.") : "No guide image yet. Import one from Tool Details.";
          bump();
        }),
        check("Show ArtMesh vertex", live.showMesh, () => {
          live.showMesh = !live.showMesh;
          bump();
        }),
        check("Show ArtMesh's Vertex Number", live.showVertexNumbers, () => {
          live.showVertexNumbers = !live.showVertexNumbers;
          bump();
        }),
        check("Show vertices outside parent deformer", live.showOutside, () => {
          live.showOutside = !live.showOutside;
          bump();
        }),
        check("Highlight Deformer's Child Elements", live.highlightChildren, () => {
          live.highlightChildren = !live.highlightChildren;
          bump();
        }),
        check("Highlight overlapping polygons", live.highlightOverlap, () => {
          live.highlightOverlap = !live.highlightOverlap;
          bump();
        }, "Ctrl+Shift+D"),
        check("Show Child Elements When Resize Warp Deformer", live.showChildResize, () => {
          live.showChildResize = !live.showChildResize;
          bump();
        }),
        check("Show Object Name at Cursor Position", live.showNameAtCursor, () => {
          live.showNameAtCursor = !live.showNameAtCursor;
          bump();
        }),
        check("Hide selected state", live.hideSelected, () => {
          live.hideSelected = !live.hideSelected;
          bump();
        }),
        { label: "Focus on Selected Object", shortcut: "F", run: () => stage.focus() },
        { sep: true, label: "" },
        { label: "<Display Type>", dim: true },
        { label: "Model Image", checked: true, run: () => { live.status = "Model image."; bump(); } },
        { label: "Texture Atlas", run: () => onDialog("atlas") },
        {
          label: "Display Quality (Model Image Display)",
          children: [
            check("Full", live.displayQuality !== 0.5, () => {
              live.displayQuality = 1;
              live.status = "Full display quality.";
              bump();
            }),
            check("Half", live.displayQuality === 0.5, () => {
              live.displayQuality = 0.5;
              live.status = "Half display quality.";
              bump();
            }),
          ],
        },
        check("Show/Hide Bounding Box", live.showBounds, () => {
          live.showBounds = !live.showBounds;
          bump();
        }),
        {
          label: "Onion skin",
          children: [
            check("On", live.onion, () => {
              live.onion = !live.onion;
              bump();
            }),
          ],
        },
        {
          label: "Track Trajectory",
          children: [
            check("On", live.trackTrajectory, () => {
              live.trackTrajectory = !live.trackTrajectory;
              bump();
            }),
            {
              label: "Clear",
              run: () => {
                live.trailEpoch += 1;
                live.status = "Trajectory cleared.";
                bump();
              },
            },
          ],
        },
      ],
    },
    {
      id: "modeling",
      label: "Modeling",
      items: [
        { label: "Modeling workspace", run: () => setWorkspace("modeling") },
        { label: "Edit level 1 — object", run: () => setLevel(1) },
        { label: "Edit level 2 — deformer", run: () => setLevel(2) },
        { label: "Edit level 3 — vertex", run: () => setLevel(3) },
        { label: "Physics settings…", run: () => onDialog("physics") },
        { label: "VTuber rig", run: () => buildVtuber(model()) },
        { label: "Export Forma runtime", run: () => exportRuntime(model()) },
        { label: "Export expressions", run: () => exportExpressions(model()) },
      ],
    },
    {
      id: "animation",
      label: "Animation",
      items: [
        { label: "Animation workspace", run: () => setWorkspace("animation") },
        {
          label: live.playing ? "Stop playback" : "Play timeline",
          run: () => {
            if (live.workspace === "modeling") {
              setWorkspace("animation");
              live.playing = true;
              bump();
            } else {
              live.playing = !live.playing;
              bump();
            }
          },
        },
        { label: "Idle loop", run: makeIdle },
        { label: "Wave hotkey", run: makeWave },
        { label: "Export motion", run: exportMotion },
      ],
    },
    {
      id: "form",
      label: "Form Animation",
      items: [
        { label: "Form Animation workspace", run: () => setWorkspace("form") },
        {
          label: "Linear interpolation",
          run: () => {
            live.interp = "linear";
            pushLog("[INFO] Linear keyform blend.");
            bump();
          },
        },
        {
          label: "Extended interpolation",
          run: () => {
            live.interp = "extended";
            pushLog("[INFO] Extended interpolation.");
            bump();
          },
        },
      ],
    },
    {
      id: "window",
      label: "Window",
      items: [
        {
          label: "Workspace",
          children: [
            check("Modeling", live.workspace === "modeling", () => setWorkspace("modeling")),
            check("Animation", live.workspace === "animation", () => setWorkspace("animation")),
            check("Form Animation", live.workspace === "form", () => setWorkspace("form")),
          ],
        },
        check("Hide Palette", live.hidePalettes, () => {
          live.hidePalettes = !live.hidePalettes;
          bump();
        }),
        { label: "Custom…", run: () => setDialog("env") },
        {
          label: "Duplicate Tab",
          run: () => {
            live.status = "This browser build has one document, not a second tab.";
            bump();
          },
        },
        { label: "Switch to Previous Tab", run: () => cycleWorkspace(-1) },
        { label: "Switch to Next Tab", run: () => cycleWorkspace(1) },
        { label: "Set All Views to Same Display Position", run: fitView },
        {
          label: "Reset Status",
          run: () => {
            live.status = current ? "Ready." : "The canvas will be displayed after the model is loaded.";
            bump();
          },
        },
        { sep: true, label: "" },
        check("Deformer", live.panels.deformer, () => togglePanel("deformer")),
        check("Inspector", live.panels.inspector, () => togglePanel("inspector")),
        check("Tool Details", live.panels.tool, () => togglePanel("tool")),
        check("Log", live.panels.log, () => togglePanel("log")),
        check("Parameter", live.panels.parameter, () => togglePanel("parameter")),
        check("Part", live.panels.part, () => togglePanel("part")),
        check("Project", live.panels.project, () => togglePanel("project")),
        check("Timeline", live.panels.timeline, () => togglePanel("timeline")),
        check("Scene", live.panels.scene, () => togglePanel("scene")),
        check("Template", live.panels.template, () => togglePanel("template")),
      ],
    },
    {
      id: "help",
      label: "Help",
      items: [
        { label: "User Manual", run: openGuide },
        { label: "Go to Live2D Web Page", run: () => setDialog("about") },
        { label: "Product Page", run: () => window.open(PROJECT, "_blank", "noopener") },
        { label: windowsUpdate.name, run: downloadWindows },
        { label: androidUpdate.name, run: downloadAndroid },
        {
          label: "Sample Model",
          run: () => {
            mountModel(buildSample());
            live.status = "Loaded the sample model.";
            pushLog("[INFO] Loaded the sample model.");
            bump();
          },
        },
        { label: "Creators Forum", run: () => window.open(`${PROJECT}/issues`, "_blank", "noopener") },
        { label: "Live2D Help", run: () => onDialog("help") },
        { label: "Tutorial Video", run: () => onDialog("help") },
        {
          label: "Home",
          run: () => {
            setWorkspace("modeling");
            fitView();
          },
        },
        { sep: true, label: "" },
        { label: "Register License…", run: () => setDialog("seats") },
        {
          label: "Deactivate License…",
          run: () => {
            forgetSeat(thisDeviceId());
            live.status = "Removed this browser from the seat list.";
            pushLog(`[INFO] ${live.status}`);
            bump();
          },
        },
        { label: "Online License Activation…", run: () => setDialog("seats") },
        { label: "Open Purchase Page", run: () => setDialog("about") },
        { sep: true, label: "" },
        {
          label: "Display Operation",
          run: () => {
            pushLog(`[INFO] ${live.workspace} · ${live.tool} · ${live.status}`);
            openLog();
          },
        },
        { label: "Open Log File", run: openLog },
        { label: "Open Auto Backup Folder", run: () => setDialog("recent") },
        { label: "Update History", run: () => setDialog("history") },
      ],
    },
  ];

  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center gap-1 border-b border-line bg-chrome px-1" data-rev={rev} data-menu>
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {menus.map((menu) => (
          <button
            key={menu.id}
            type="button"
            ref={(node) => {
              buttons.current[menu.id] = node;
            }}
            className={open === menu.id ? "h-10 shrink-0 bg-select px-3 text-base" : "h-10 shrink-0 px-3 text-base hover:bg-select"}
            onPointerEnter={() => {
              if (open) place(menu.id);
            }}
            onClick={() => (open === menu.id ? setOpen(null) : place(menu.id))}
          >
            {menu.label}
          </button>
        ))}
        <button
          type="button"
          className="h-10 shrink-0 px-3 text-base hover:bg-select"
          onClick={() => {
            setOpen(null);
            setDialog(null);
            resetDefaults(setTheme);
          }}
        >
          Reset
        </button>
      </div>
      {open && box ? (
        <div data-menu className="fixed z-50 max-h-[70vh] overflow-visible" style={{ left: box.left, top: box.top }}>
          <MenuList items={menus.find((menu) => menu.id === open)?.items ?? []} onClose={() => setOpen(null)} />
        </div>
      ) : null}
      <span className="flex shrink-0 items-center gap-1 pr-1">
        <button type="button" className={matchesPreset("light") ? "h-8 bg-select px-2 text-sm" : "h-8 px-2 text-sm text-muted hover:bg-select"} onClick={() => chooseTheme("light", setTheme)}>
          Light
        </button>
        <button type="button" className={matchesPreset("dark") ? "h-8 bg-select px-2 text-sm" : "h-8 px-2 text-sm text-muted hover:bg-select"} onClick={() => chooseTheme("dark", setTheme)}>
          Dark
        </button>
        <button
          type="button"
          className="h-8 shrink-0 px-2 text-sm hover:bg-select"
          onClick={() => {
            setOpen(null);
            setDialog("env");
          }}
        >
          Custom
        </button>
      </span>
      {dialog === "shortcuts" ? <ShortcutDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "stats" ? <StatsDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "canvas" ? <CanvasDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "resize" ? <ResizeDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "search" ? <SearchDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "env" ? <AppearanceDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "external" ? <NoteDialog title="External application integration" body="This browser build does not launch Photoshop or another desktop application. Import a PSD or image stack from File → Open, or drop the files on the canvas." onClose={() => setDialog(null)} /> : null}
      {dialog === "seats" ? <SeatsDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "about" ? (
        <NoteDialog
          title="Forma Editor"
          body="This is Forma, a browser editor for flat mesh animation. It is not Live2D Cubism and it has no store page. The project lives on GitHub."
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "recent" ? <RecentDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "history" ? (
        <NoteDialog
          title="Update history"
          body="File, Edit, Show, Window, and Help open on click. Checks stay open so you can see them change. The log is this page’s own WebGL startup, shown from the Log tab or Help → Open Log File. Two seats are names stored in this browser."
          onClose={() => setDialog(null)}
        />
      ) : null}
    </header>
  );

  function place(id: string) {
    const node = buttons.current[id];
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setBox({ left: Math.max(4, rect.left), top: rect.bottom });
    setOpen(id);
  }
}

function MenuList({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const [sub, setSub] = useState<{ index: number; left: number; top: number } | null>(null);
  return (
    <div data-menu className="max-h-[70vh] min-w-72 overflow-y-auto border border-line bg-field py-1 shadow-sm">
      {items.map((item, index) =>
        item.sep ? (
          <div key={`sep-${index}`} className="my-1 border-t border-line" />
        ) : item.dim ? (
          <p key={item.label} className="px-3 py-1 text-muted">
            {item.label}
          </p>
        ) : (
          <div key={`${item.label}-${index}`} className="relative">
            <button
              type="button"
              disabled={item.disabled}
              className="flex h-8 w-full items-center gap-2 px-2 text-left text-base hover:bg-accent-soft disabled:text-muted"
              onPointerEnter={(event) => {
                if (!item.children) {
                  setSub(null);
                  return;
                }
                const rect = event.currentTarget.getBoundingClientRect();
                const width = 288;
                const left = rect.right + width > window.innerWidth ? Math.max(4, rect.left - width) : rect.right;
                setSub({ index, left, top: rect.top });
              }}
              onClick={(event) => {
                if (item.children) {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const width = 288;
                  const left = rect.right + width > window.innerWidth ? Math.max(4, rect.left - width) : rect.right;
                  setSub({ index, left, top: rect.top });
                  return;
                }
                item.run?.();
                if (item.checked === undefined) onClose();
              }}
            >
              <span className="w-4 text-center">{item.checked ? "✓" : ""}</span>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.shortcut ? <span className="shrink-0 text-muted">{item.shortcut}</span> : null}
              {item.children ? <span className="text-muted">›</span> : null}
            </button>
            {sub?.index === index && item.children ? (
              <div data-menu className="fixed z-50" style={{ left: sub.left, top: sub.top }}>
                <MenuList items={item.children} onClose={onClose} />
              </div>
            ) : null}
          </div>
        ),
      )}
    </div>
  );
}

function resetDefaults(setTheme: (theme: "light" | "dark") => void) {
  applyLook(presetById("light").appearance, setTheme);
  live.mode = "view";
  live.workspace = "modeling";
  live.tool = "select";
  live.editLevel = 2;
  live.interp = "linear";
  live.follow = false;
  live.physicsOn = true;
  live.showMesh = false;
  live.showChecker = false;
  live.selectedId = null;
  live.armedParamId = null;
  live.selection = [];
  live.zoomPct = 100;
  live.hidePalettes = false;
  live.panels = {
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
  };
  live.showGrid = false;
  live.showVertexNumbers = false;
  live.showOutside = false;
  live.highlightChildren = true;
  live.highlightOverlap = true;
  live.showChildResize = true;
  live.showNameAtCursor = false;
  live.hideSelected = false;
  live.showBounds = false;
  live.showGuide = true;
  live.trackTrajectory = false;
  live.displayQuality = 1;
  live.dock = "parts";
  live.leftTab = "part";
  live.phoneDockOpen = true;
  live.bottomTab = "deformer";
  live.time = 0;
  live.playing = false;
  live.showGraph = false;
  live.lockDefault = false;
  live.mirror = false;
  live.soloId = null;
  live.split = false;
  live.onion = false;
  live.frameStep = 1;
  live.loopTrim = false;
  live.motionLoop = true;
  live.motionFade = 0.4;
  live.repeat = 1;
  live.exportScale = 1;
  live.captureScale = 1;
  stage.fit();
  live.status = "Reset everything to the default colors, design, and layout. The open model was kept.";
  pushLog("[INFO] Reset to default.");
  bump();
}

function openGuide() {
  live.hidePalettes = false;
  live.leftTab = "guide";
  live.dock = "guide";
  live.status = "Guide is the small tab on the left. Scroll it for the full written steps.";
  pushLog("[INFO] Opened the guide.");
  bump();
}

function matchesPreset(id: "light" | "dark") {
  const current = loadAppearance().colors;
  const preset = presetById(id).appearance.colors;
  return (Object.keys(preset) as (keyof Appearance["colors"])[]).every((key) => preset[key] === current[key]);
}

function chooseTheme(next: "light" | "dark", setTheme: (theme: "light" | "dark") => void) {
  applyLook(presetById(next).appearance, setTheme);
}

function applyLook(next: Appearance, setTheme: (theme: "light" | "dark") => void) {
  const appearance = cloneAppearance(next);
  saveAppearance(appearance);
  applyAppearance(appearance);
  live.showChecker = appearance.canvas.mode === "checker";
  setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  bump();
}

function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

async function exportStill() {
  const canvas = stage.canvas;
  if (!canvas) return;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  downloadBlob("frame.png", blob);
  live.status = `Saved frame.png at ${canvas.width}×${canvas.height}.`;
  pushLog(`[INFO] ${live.status}`);
  bump();
}

function FieldDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-bg/70 p-4" onPointerDown={onClose}>
      <div className="max-h-[80vh] w-full max-w-md overflow-auto border border-line bg-field p-4 shadow-sm" onPointerDown={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button type="button" className="h-10 px-3 text-base text-muted" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function NoteDialog({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  return (
    <FieldDialog title={title} onClose={onClose}>
      <p className="text-base leading-relaxed">{body}</p>
    </FieldDialog>
  );
}

function RecentDialog({ onClose }: { onClose: () => void }) {
  const recent = readRecent();
  return (
    <FieldDialog title="Auto backup" onClose={onClose}>
      {recent.length === 0 ? (
        <p className="text-base">No project is stored in this browser yet. File → Save keeps one here when the file is small enough.</p>
      ) : (
        <ul className="space-y-1">
          {recent.map((item) => (
            <li key={item.name}>
              <button
                type="button"
                className="h-10 w-full border border-line px-2 text-left"
                onClick={() => {
                  void openRecent(item);
                  onClose();
                }}
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </FieldDialog>
  );
}

function ShortcutDialog({ onClose }: { onClose: () => void }) {
  const rows = [
    ["Open", "Ctrl+O"],
    ["Save", "Ctrl+S"],
    ["Save as", "Ctrl+Shift+S"],
    ["Close", "Ctrl+W"],
    ["Undo / Redo", "Ctrl+Z / Ctrl+Y"],
    ["Cut / Copy / Paste", "Ctrl+X / C / V"],
    ["Select all", "Ctrl+A"],
    ["Search and replace", "Ctrl+F"],
    ["Deselect", "Escape"],
    ["Delete", "Delete"],
    ["Focus selection", "F"],
    ["Edit level", "1 / 2 / 3"],
    ["Play or stop", "Space"],
  ];
  return (
    <FieldDialog title="Keyboard shortcuts" onClose={onClose}>
      <ul className="space-y-1 text-base">
        {rows.map(([label, keys]) => (
          <li key={label} className="flex justify-between gap-4">
            <span>{label}</span>
            <span className="text-muted">{keys}</span>
          </li>
        ))}
      </ul>
    </FieldDialog>
  );
}

function StatsDialog({ onClose }: { onClose: () => void }) {
  const current = model();
  if (!current) {
    return (
      <NoteDialog title="Model statistics" body="No model is open." onClose={onClose} />
    );
  }
  const tris = current.meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
  const verts = current.meshes.reduce((sum, mesh) => sum + mesh.origin.length, 0);
  return (
    <FieldDialog title="Model statistics" onClose={onClose}>
      <ul className="space-y-1 text-base">
        <li>{current.name}</li>
        <li>Canvas {current.width} × {current.height}</li>
        <li>{current.meshes.length} art meshes, {verts} vertices, {tris} triangles</li>
        <li>{current.deformers.length} deformers, {current.parameters.length} parameters, {current.physics.length} physics</li>
      </ul>
    </FieldDialog>
  );
}

function CanvasDialog({ onClose }: { onClose: () => void }) {
  const current = model();
  const [w, setW] = useState(String(current?.width ?? 800));
  const [h, setH] = useState(String(current?.height ?? 1200));
  return (
    <FieldDialog title="Canvas settings" onClose={onClose}>
      {current ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            remember();
            current.width = Math.max(8, Number(w) || current.width);
            current.height = Math.max(8, Number(h) || current.height);
            live.status = `Canvas ${current.width} × ${current.height}.`;
            pushLog(`[INFO] ${live.status}`);
            bump();
            onClose();
          }}
        >
          <input aria-label="Canvas width" className="h-10 w-24 border border-line bg-field px-2" value={w} onChange={(event) => setW(event.target.value)} />
          <input aria-label="Canvas height" className="h-10 w-24 border border-line bg-field px-2" value={h} onChange={(event) => setH(event.target.value)} />
          <button type="submit" className="h-10 border border-line bg-chrome px-3">
            Apply
          </button>
        </form>
      ) : (
        <p>No model is open.</p>
      )}
    </FieldDialog>
  );
}

function ResizeDialog({ onClose }: { onClose: () => void }) {
  const [scale, setScale] = useState("1");
  return (
    <FieldDialog title="Resize model" onClose={onClose}>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const current = model();
          if (!current) return;
          remember();
          scaleModel(current, Number(scale));
          onClose();
        }}
      >
        <input aria-label="Scale" className="h-10 w-24 border border-line bg-field px-2" value={scale} onChange={(event) => setScale(event.target.value)} />
        <button type="submit" className="h-10 border border-line bg-chrome px-3">
          Apply
        </button>
      </form>
    </FieldDialog>
  );
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  return (
    <FieldDialog title="Search and replace" onClose={onClose}>
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          const current = model();
          if (!current || !find) return;
          remember();
          let count = 0;
          const swap = (name: string) => {
            if (!name.includes(find)) return name;
            count += 1;
            return name.split(find).join(replace);
          };
          for (const mesh of current.meshes) mesh.name = swap(mesh.name);
          for (const deformer of current.deformers) deformer.name = swap(deformer.name);
          for (const param of current.parameters) param.name = swap(param.name);
          live.status = count ? `Replaced ${count} names.` : "No names matched.";
          pushLog(`[INFO] ${live.status}`);
          bump();
          onClose();
        }}
      >
        <input aria-label="Find" className="h-10 w-full border border-line bg-field px-2" placeholder="Find" value={find} onChange={(event) => setFind(event.target.value)} />
        <input aria-label="Replace" className="h-10 w-full border border-line bg-field px-2" placeholder="Replace" value={replace} onChange={(event) => setReplace(event.target.value)} />
        <button type="submit" className="h-10 border border-line bg-chrome px-3">
          Replace
        </button>
      </form>
    </FieldDialog>
  );
}

function SeatsDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("Desk");
  const [seats, setSeats] = useState<{ id: string; name: string }[]>([]);
  const [self, setSelf] = useState("");
  useEffect(() => {
    setSeats(readSeats());
    setSelf(thisDeviceId());
  }, []);
  return (
    <FieldDialog title="Register seats" onClose={onClose}>
      <p className="mb-2 text-base text-muted">Two names, stored in this browser. This does not lock another computer.</p>
      {seats.map((seat) => (
        <div key={seat.id} className="mb-1 flex items-center justify-between gap-2">
          <span>
            {seat.name}
            {seat.id === self ? " · this browser" : ""}
          </span>
          <button
            type="button"
            className="h-8 border border-line px-2"
            onClick={() => {
              forgetSeat(seat.id);
              setSeats(readSeats());
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          live.status = claimSeat(name);
          setSeats(readSeats());
          setSelf(thisDeviceId());
          pushLog(`[INFO] ${live.status}`);
          bump();
        }}
      >
        <input aria-label="Seat name" className="h-10 min-w-0 flex-1 border border-line bg-field px-2" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="h-10 border border-line bg-chrome px-3">
          Save
        </button>
      </form>
    </FieldDialog>
  );
}
