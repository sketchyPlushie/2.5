import {
  ChevronDown,
  ChevronUp,
  Diamond,
  Eye,
  EyeOff,
  Grid3x3,
  Hand,
  Home,
  Image as ImageIcon,
  Lock,
  MousePointer2,
  Plus,
  RotateCw,
  Search,
  Spline,
  Trash2,
  Unlock,
  Wind,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { clearKeys, keyRotation, keyWarp } from "@/lib/live/key";
import {
  addPhysics,
  addRotation,
  addWarp,
  cycleParent,
  filesToModel,
  packModel,
  unpackModel,
  type PackedModel,
} from "@/lib/live/import-model";
import { boundsOf } from "@/lib/live/mesh-build";
import { IDENTITY_ROT } from "@/lib/live/types";
import type { ArtMesh, Deformer, Model, Parameter } from "@/lib/live/types";
import { startEngine } from "./engine";
import { RigTools } from "./rig-tools";
import {
  bump,
  live,
  mountModel,
  pushLog,
  resetPose,
  useStudio,
  type EditLevel,
  type Tool,
  type Workspace,
} from "./store";

const PRESETS = [
  { id: "neutral", label: "Neutral", mouthForm: 0.2, mouthOpen: 0, browY: 0, eyeOpenL: 1, eyeOpenR: 1 },
  { id: "glad", label: "Glad", mouthForm: 1, mouthOpen: 0.12, browY: -0.35, eyeOpenL: 0.78, eyeOpenR: 0.78 },
  { id: "shy", label: "Shy", mouthForm: 0.55, mouthOpen: 0, browY: 0.55, eyeOpenL: 0.6, eyeOpenR: 0.52 },
  { id: "oh", label: "Oh", mouthForm: 0, mouthOpen: 1, browY: -1, eyeOpenL: 1, eyeOpenR: 1 },
  { id: "focus", label: "Focus", mouthForm: -0.4, mouthOpen: 0, browY: 0.7, eyeOpenL: 0.92, eyeOpenR: 0.92 },
];

const TOOLS: { id: Tool; label: string; icon: ReactNode }[] = [
  { id: "select", label: "Select", icon: <MousePointer2 className="size-5" /> },
  { id: "rotate", label: "Rotation deformer", icon: <RotateCw className="size-5" /> },
  { id: "warp", label: "Warp deformer", icon: <Spline className="size-5" /> },
  { id: "mesh", label: "Art mesh", icon: <Grid3x3 className="size-5" /> },
  { id: "key", label: "Keyform", icon: <Diamond className="size-5" /> },
  { id: "pan", label: "Pan", icon: <Hand className="size-5" /> },
];

const TOOL_COPY: Record<Tool, string> = {
  select: "Click an art mesh or a deformer. Parts paint in draw order — there is no depth buffer.",
  rotate: "Drag the pivot to move. Drag the handle to rotate. Alt-drag the pivot to move the center. The armed parameter stores the key.",
  warp: "Drag a cage point. Vertices inside the grid are placed by bilinear interpolation.",
  mesh: "The wireframe is the triangulated art mesh. UVs stay fixed; only canvas positions move each frame.",
  key: "Arm a parameter, pose the deformer, and that snapshot is stored at the current value.",
  pan: "Drag to pan. Scroll to zoom around the pointer.",
};

type MenuItem = { label: string; run: () => void };

export function Studio() {
  const model = useStudio((s) => s.model);
  const rev = useStudio((s) => s.rev);
  const glRef = useRef<HTMLCanvasElement>(null);
  const uiRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof startEngine> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<null | "help" | "physics" | "atlas">(null);
  const tree = useMemo(() => (model ? buildTree(model) : []), [model, rev]);

  useEffect(() => {
    const gl = glRef.current;
    const ui = uiRef.current;
    if (!gl || !ui) return;
    const started = startEngine(gl, ui);
    engine.current = started;
    return () => started.stop();
  }, []);

  useEffect(() => {
    document.title = model ? `Forma Editor 5.3 — ${model.name}` : "Forma Editor 5.3";
  }, [model]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === "1") setLevel(1);
      else if (event.key === "2") setLevel(2);
      else if (event.key === "3") setLevel(3);
      else if (event.key === "f" || event.key === "F") engine.current?.fit();
      else if (event.key === " ") {
        event.preventDefault();
        setWorkspace(live.workspace === "animation" ? "modeling" : "animation");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const list = [...files];
    if (list.length === 1 && list[0].name.endsWith(".json")) {
      try {
        mountModel(await unpackModel(JSON.parse(await list[0].text()) as PackedModel));
        setError("");
      } catch {
        setError("That project file could not be read.");
      }
      return;
    }
    try {
      setError("");
      const next = await filesToModel(list);
      mountModel(next);
      live.status = "Imported layers as art meshes. Mesh density stops only at the 16-bit index buffer.";
      pushLog(`Imported ${next.meshes.length} art meshes.`);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    }
  };

  return (
    <div data-rev={rev} className="flex h-dvh flex-col overflow-hidden bg-bg text-fg">
      <MenuBar model={model} onImport={() => fileRef.current?.click()} onDialog={setDialog} />
      <ToolBar onFit={() => engine.current?.fit()} onImport={() => fileRef.current?.click()} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
        <LeftDock model={model} tree={tree} />
        <MidDock model={model} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <CanvasStage
            glRef={glRef}
            uiRef={uiRef}
            error={error}
            model={model}
            onFiles={onFiles}
            onZoom={(dir) => engine.current?.zoom(dir)}
            onRatio={(ratio) => engine.current?.setZoomRatio(ratio)}
            onActual={() => engine.current?.actual()}
          />
          {live.workspace === "modeling" ? null : <Timeline model={model} />}
        </div>
        <MobileDock model={model} tree={tree} />
      </div>
      <input
        ref={fileRef}
        className="hidden"
        type="file"
        accept=".psd,.png,.webp,.jpg,.jpeg,.json,image/png,image/webp,image/jpeg,application/json"
        multiple
        onChange={(event) => {
          void onFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {dialog === "help" ? <Help onClose={() => setDialog(null)} /> : null}
      {dialog === "physics" ? <PhysicsDialog model={model} onClose={() => setDialog(null)} /> : null}
      {dialog === "atlas" ? <AtlasDialog model={model} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

function chooseTheme(next: "light" | "dark", setTheme: (theme: "light" | "dark") => void) {
  document.documentElement.dataset.theme = next;
  localStorage.setItem("forma-theme", next);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#1c1c1c" : "#e8e8e8");
  setTheme(next);
}

function MenuBar({
  model,
  onImport,
  onDialog,
}: {
  model: Model | null;
  onImport: () => void;
  onDialog: (dialog: "help" | "physics" | "atlas") => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  useEffect(() => {
    const close = () => setOpen(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, []);

  const menus: { id: string; label: string; items: MenuItem[] }[] = [
    {
      id: "file",
      label: "File",
      items: [
        { label: "Import layers…", run: onImport },
        { label: "Texture Atlas Edit…", run: () => onDialog("atlas") },
        { label: "Save project", run: () => (model ? download(model) : needModel(onImport)) },
        { label: "Close model", run: closeModel },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { label: "Reset parameters", run: () => (model ? resetPose() : needModel(onImport)) },
        { label: "Clear keys on armed parameter", run: () => (model ? clearArmed(model) : needModel(onImport)) },
      ],
    },
    {
      id: "show",
      label: "Show",
      items: [
        { label: live.showMesh ? "Hide mesh wires" : "Show mesh wires", run: () => { live.showMesh = !live.showMesh; live.status = live.showMesh ? "Mesh wires on." : "Mesh wires off."; bump(); } },
        { label: live.showChecker ? "Hide checker" : "Show checker", run: () => { live.showChecker = !live.showChecker; live.status = live.showChecker ? "Checker on." : "Checker off."; bump(); } },
        { label: live.physicsOn ? "Pause physics" : "Run physics", run: () => { live.physicsOn = !live.physicsOn; live.status = live.physicsOn ? "Physics running." : "Physics paused."; bump(); } },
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
        { label: "Add rotation deformer", run: () => (model ? addDeformer("rotate", model) : needModel(onImport)) },
        { label: "Add warp deformer", run: () => (model ? addDeformer("warp", model) : needModel(onImport)) },
        { label: "Physics settings…", run: () => onDialog("physics") },
      ],
    },
    {
      id: "animation",
      label: "Animation",
      items: [
        { label: "Animation workspace", run: () => setWorkspace("animation") },
        { label: live.playing ? "Stop playback" : "Play timeline", run: togglePlay },
        ...PRESETS.map((preset) => ({ label: preset.label, run: () => applyPreset(preset) })),
      ],
    },
    {
      id: "form",
      label: "Form Animation",
      items: [
        { label: "Form Animation workspace", run: () => setWorkspace("form") },
        { label: "Linear interpolation", run: () => { live.interp = "linear"; pushLog("Linear keyform blend."); bump(); } },
        { label: "Extended interpolation", run: () => { live.interp = "extended"; pushLog("Extended interpolation — vertices arc."); bump(); } },
      ],
    },
    {
      id: "window",
      label: "Window",
      items: [
        { label: "Workspace: Modeling", run: () => setWorkspace("modeling") },
        { label: "Workspace: Animation", run: () => setWorkspace("animation") },
        { label: "Workspace: Form Animation", run: () => setWorkspace("form") },
        { label: "Parts", run: () => focusDock("parts") },
        { label: "Deformers", run: () => focusDock("deform") },
        { label: "Parameters", run: () => focusDock("params") },
        { label: "Inspector", run: () => focusDock("inspect") },
      ],
    },
  ];

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-chrome px-1">
      {menus.map((menu) => (
        <div key={menu.id} className="relative shrink-0" onPointerDown={(event) => event.stopPropagation()}>
          <button
            type="button"
            className={open === menu.id ? "h-10 bg-select px-3 text-base" : "h-10 px-3 text-base hover:bg-select"}
            onClick={() => setOpen(open === menu.id ? null : menu.id)}
          >
            {menu.label}
          </button>
          {open === menu.id ? (
            <div className="absolute top-full left-0 z-30 min-w-64 border border-line bg-field py-1 shadow-sm">
              {menu.items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="block min-h-11 w-full px-3 text-left text-base hover:bg-accent-soft"
                  onClick={() => {
                    item.run();
                    setOpen(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
      <button type="button" className="h-10 shrink-0 px-3 text-base hover:bg-select" onClick={() => onDialog("help")}>
        Help
      </button>
      <span className="ml-auto flex shrink-0 items-center gap-1 pr-1">
        <button
          type="button"
          aria-pressed={theme === "light"}
          className={theme === "light" ? "h-8 bg-select px-2 text-sm" : "h-8 px-2 text-sm text-muted hover:bg-select"}
          onClick={() => chooseTheme("light", setTheme)}
        >
          Light
        </button>
        <button
          type="button"
          aria-pressed={theme === "dark"}
          className={theme === "dark" ? "h-8 bg-select px-2 text-sm" : "h-8 px-2 text-sm text-muted hover:bg-select"}
          onClick={() => chooseTheme("dark", setTheme)}
        >
          Dark
        </button>
        <span className="px-2 text-sm text-muted">Free</span>
      </span>
    </header>
  );
}

function ToolBar({ onFit, onImport }: { onFit: () => void; onImport: () => void }) {
  const model = useStudio((s) => s.model);
  return (
    <div className="flex min-h-14 shrink-0 items-center gap-2 overflow-x-auto border-b border-line bg-chrome px-2">
      <select
        aria-label="Model"
        className="h-10 max-w-44 shrink-0 rounded-sm border border-line bg-field px-2 text-base"
        value="current"
        onChange={(event) => {
          if (event.target.value === "import") onImport();
          else if (event.target.value === "close") closeModel();
        }}
      >
        <option value="current">{model?.name ?? "No model"}</option>
        <option value="import">Import layers…</option>
        <option value="close">Close model</option>
      </select>
      <select
        aria-label="Workspace"
        className="h-10 shrink-0 rounded-sm border border-line bg-field px-2 text-base"
        value={live.workspace}
        onChange={(event) => setWorkspace(event.target.value as Workspace)}
      >
        <option value="modeling">Modeling</option>
        <option value="animation">Animation</option>
        <option value="form">Form Animation</option>
      </select>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <span className="px-1 text-base text-muted">Edit Level:</span>
        {([1, 2, 3] as EditLevel[]).map((level) => (
          <button
            key={level}
            type="button"
            aria-label={`Edit level ${level}`}
            className={
              live.editLevel === level
                ? "grid size-11 place-items-center border border-line bg-select text-base font-semibold"
                : "grid size-11 place-items-center border border-transparent text-base text-muted hover:bg-select"
            }
            onClick={() => setLevel(level)}
          >
            {level}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            aria-label={tool.label}
            title={tool.label}
            className={
              live.tool === tool.id
                ? "grid size-11 place-items-center rounded-sm bg-select text-fg"
                : "grid size-11 place-items-center rounded-sm text-muted hover:bg-select"
            }
            onClick={() => useTool(tool.id, model, onImport)}
          >
            {tool.icon}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        <button type="button" aria-label="Fit" title="Fit" className="grid size-11 place-items-center text-muted hover:bg-select" onClick={onFit}>
          <Home className="size-5" />
        </button>
      </div>
    </div>
  );
}

function LeftDock({ model, tree }: { model: Model | null; tree: TreeNode[] }) {
  const [tab, setTab] = useState<"part" | "project">("part");
  const [bottom, setBottom] = useState<"deformer" | "log">("deformer");
  return (
    <aside className="hidden min-h-0 w-72 shrink-0 flex-col border-r border-line bg-panel lg:flex">
      <div className="flex min-h-0 flex-[3] flex-col border-b border-line">
        <Tabs
          value={tab}
          onChange={setTab}
          options={[
            { id: "part", label: "Part" },
            { id: "project", label: "Project" },
          ]}
        />
        {tab === "part" ? <PartList model={model} tree={tree} /> : <ProjectPanel model={model} />}
      </div>
      <div className="flex min-h-0 flex-[2] flex-col">
        <Tabs
          value={bottom}
          onChange={setBottom}
          options={[
            { id: "deformer", label: "Deformer" },
            { id: "log", label: "Log" },
          ]}
        />
        {bottom === "deformer" ? <DeformerList model={model} tree={tree} /> : <LogPanel />}
      </div>
    </aside>
  );
}

function MidDock({ model }: { model: Model | null }) {
  const showInspector = live.workspace !== "animation";
  return (
    <aside className="hidden min-h-0 w-80 shrink-0 flex-col border-r border-line bg-panel lg:flex">
      <section className={showInspector ? "flex min-h-0 flex-[4] flex-col border-b border-line" : "flex min-h-0 flex-[3] flex-col border-b border-line"}>
        <DockTitle>Tool Details</DockTitle>
        <div className="min-h-0 flex-1 overflow-auto">
          <ToolDetails model={model} />
        </div>
      </section>
      {showInspector ? (
        <section className="flex min-h-0 flex-[4] flex-col border-b border-line">
          <DockTitle>Inspector</DockTitle>
          <div className="min-h-0 flex-1 overflow-auto">
            <Inspector model={model} />
          </div>
        </section>
      ) : null}
      <section className="flex min-h-0 flex-[6] flex-col bg-field">
        <DockTitle>{live.workspace === "modeling" ? "Parameter" : live.workspace === "animation" ? "Dope Sheet" : "Form Keys"}</DockTitle>
        <div className="min-h-0 flex-1 overflow-auto bg-field">
          {live.workspace === "modeling" ? <Parameters model={model} /> : <DopeSheet model={model} />}
        </div>
      </section>
    </aside>
  );
}

function CanvasStage({
  glRef,
  uiRef,
  error,
  model,
  onFiles,
  onZoom,
  onRatio,
  onActual,
}: {
  glRef: RefObject<HTMLCanvasElement | null>;
  uiRef: RefObject<HTMLCanvasElement | null>;
  error: string;
  model: Model | null;
  onFiles: (files: FileList | File[] | null) => void;
  onZoom: (dir: number) => void;
  onRatio: (ratio: number) => void;
  onActual: () => void;
}) {
  const pct = Math.min(800, Math.max(10, live.zoomPct));
  return (
    <section
      className={live.showChecker ? "stage-checker relative min-h-0 min-w-0 flex-1" : "relative min-h-0 min-w-0 flex-1 bg-canvas"}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onFiles(event.dataTransfer.files);
      }}
    >
      <canvas ref={glRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={uiRef} className="absolute inset-0 h-full w-full touch-none" />
      {error ? (
        <p className="absolute top-3 left-3 z-10 max-w-sm border border-line bg-field px-3 py-2 text-base">{error}</p>
      ) : null}
      {model ? null : (
        <p className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-8 pb-12 text-center text-xl text-fg">
          The canvas will be displayed after the model is loaded.
        </p>
      )}
      <footer className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t border-line bg-chrome px-2 py-1">
        <button
          type="button"
          aria-label={live.showChecker ? "Hide checker" : "Show checker"}
          className={live.showChecker ? "stage-checker size-4 shrink-0 border border-fg" : "size-4 shrink-0 border border-line bg-field"}
          onClick={() => {
            live.showChecker = !live.showChecker;
            live.status = live.showChecker ? "Checker on." : "Checker off.";
            bump();
          }}
        />
        <span className="w-20 shrink-0 text-base tabular-nums">{live.zoomPct.toFixed(1)} %</span>
        <button type="button" aria-label="Zoom out" className="grid size-8 place-items-center text-muted" onClick={() => onZoom(-1)}>
          <span className="text-sm">−</span>
        </button>
        <input
          aria-label="Zoom"
          type="range"
          min={10}
          max={800}
          step={1}
          value={pct}
          className="min-w-16 flex-1"
          onChange={(event) => onRatio(Number(event.target.value) / 100)}
        />
        <button type="button" aria-label="Zoom in" className="grid size-8 place-items-center text-muted" onClick={() => onZoom(1)}>
          <Plus className="size-5" />
        </button>
        <button type="button" className="h-9 shrink-0 px-2 text-base text-muted hover:bg-select" onClick={onActual}>
          1:1
        </button>
        <button
          type="button"
          aria-label={live.showMesh ? "Hide mesh" : "Show mesh"}
          className="grid size-8 place-items-center text-muted"
          onClick={() => {
            live.showMesh = !live.showMesh;
            live.status = live.showMesh ? "Mesh wires on." : "Mesh wires off.";
            bump();
          }}
        >
          <Grid3x3 className="size-5" />
        </button>
        <span className="min-w-0 flex-1 truncate text-base text-muted">{live.status}</span>
        <span className="shrink-0 text-base text-muted">{live.fps} fps</span>
      </footer>
    </section>
  );
}

function MobileDock({ model, tree }: { model: Model | null; tree: TreeNode[] }) {
  const tab = live.dock;
  return (
    <div className="flex h-80 shrink-0 flex-col border-t border-line bg-panel lg:hidden">
      <div className="flex shrink-0 overflow-x-auto border-b border-line">
        {(
          [
            ["parts", "Part"],
            ["deform", "Deformer"],
            ["params", "Parameter"],
            ["inspect", "Inspector"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "min-h-12 border-b-2 border-accent px-3 text-base font-medium" : "min-h-12 px-3 text-base text-muted"}
            onClick={() => focusDock(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-field">
        {tab === "parts" ? <PartList model={model} tree={tree} /> : null}
        {tab === "deform" ? <DeformerList model={model} tree={tree} /> : null}
        {tab === "params" ? (live.workspace === "modeling" ? <Parameters model={model} /> : <DopeSheet model={model} />) : null}
        {tab === "inspect" ? (
          <div>
            <ToolDetails model={model} />
            <Inspector model={model} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PartList({ model, tree }: { model: Model | null; tree: TreeNode[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = !model ? [] : q ? flatten(tree).filter((node) => node.name.toLowerCase().includes(q)) : tree;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-field">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1">
        <Search className="size-5 shrink-0 text-muted" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          aria-label="Search parts"
          className="h-8 min-w-0 flex-1 bg-transparent text-base outline-none select-text lg:h-6"
        />
      </div>
      <div className="flex items-center gap-0.5 border-b border-line px-1">
        <Tiny label="Show or hide all" onClick={() => (model ? toggleAll(model) : needModel())}>
          <Eye className="size-5" />
        </Tiny>
        <Tiny label="Lock selection" onClick={() => (model ? toggleLock(live.selectedId) : needModel())}>
          {live.selectedId && live.locked[live.selectedId] ? <Lock className="size-5" /> : <Unlock className="size-5" />}
        </Tiny>
        <Tiny label="Move forward" onClick={() => (model ? nudgeSelected(model, 1) : needModel())}>
          <ChevronUp className="size-5" />
        </Tiny>
        <Tiny label="Move back" onClick={() => (model ? nudgeSelected(model, -1) : needModel())}>
          <ChevronDown className="size-5" />
        </Tiny>
        <Tiny label="Add rotation" onClick={() => (model ? addDeformer("rotate", model) : needModel())}>
          <RotateCw className="size-5" />
        </Tiny>
        <Tiny label="Add warp" onClick={() => (model ? addDeformer("warp", model) : needModel())}>
          <Spline className="size-5" />
        </Tiny>
        <Tiny label="Add pendulum" onClick={() => (model ? attachPhysics(model) : needModel())}>
          <Wind className="size-5" />
        </Tiny>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {!model ? (
          <Empty label="No model" />
        ) : rows.length === 0 ? (
          <Empty label={q ? "No matches" : "No parts"} />
        ) : q ? (
          rows.map((node) => <TreeRow key={node.id} node={{ ...node, children: [] }} depth={0} model={model} />)
        ) : (
          tree.map((node) => <TreeRow key={node.id} node={node} depth={0} model={model} />)
        )}
      </div>
    </div>
  );
}

function DeformerList({ model, tree }: { model: Model | null; tree: TreeNode[] }) {
  const only = model ? pruneMeshes(tree) : [];
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-field">
      <div className="flex items-center gap-0.5 border-b border-line px-1">
        <Tiny label="Show or hide selection" onClick={() => (model ? toggleSelectedVisible(model) : needModel())}>
          <Eye className="size-5" />
        </Tiny>
        <Tiny label="Lock selection" onClick={() => (model ? toggleLock(live.selectedId) : needModel())}>
          {live.selectedId && live.locked[live.selectedId] ? <Lock className="size-5" /> : <Unlock className="size-5" />}
        </Tiny>
        <Tiny label="Delete selection" onClick={() => (model ? deleteSelected(model) : needModel())}>
          <Trash2 className="size-5" />
        </Tiny>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {!model || only.length === 0 ? <Empty label="No deformers" /> : only.map((node) => <TreeRow key={node.id} node={node} depth={0} model={model} />)}
      </div>
    </div>
  );
}

function ProjectPanel({ model }: { model: Model | null }) {
  if (!model) return <Empty label="No model" />;
  let verts = 0;
  let tris = 0;
  for (const mesh of model.meshes) {
    verts += mesh.origin.length;
    tris += mesh.indices.length / 3;
  }
  const rows: [string, string][] = [
    ["Canvas", `${model.width} × ${model.height}`],
    ["Art meshes", String(model.meshes.length)],
    ["Vertices", String(verts)],
    ["Triangles", String(tris)],
    ["Deformers", String(model.deformers.length)],
    ["Parameters", String(model.parameters.length)],
    ["Physics", String(model.physics.length)],
    ["Textures", String(Object.keys(model.images).length)],
  ];
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-field px-3 py-2 text-base">
      <p className="mb-2 font-medium">{model.name}</p>
      <dl className="space-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-muted">
        Each art mesh keeps fixed UVs into its texture. Canvas positions are rewritten every frame. Edges are drawn with bilinear filtering.
      </p>
    </div>
  );
}

function LogPanel() {
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-field">
      <p className="border-b border-line px-2 py-1 text-base text-muted">
        {live.fps} fps · {live.interp === "extended" ? "extended" : "linear"} · {live.physicsOn ? "physics on" : "physics off"}
      </p>
      <ul className="px-2 py-1 text-base">
        {live.log.map((line, index) => (
          <li key={`${index}-${line}`} className="py-0.5 text-muted">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ToolDetails({ model }: { model: Model | null }) {
  const param = model?.parameters.find((item) => item.id === live.armedParamId);
  const keys = model && param ? keysFor(model, param.id) : [];
  const value = param ? (live.values[param.id] ?? param.defaultValue) : 0;
  const seg = param ? segment(param, keys, value) : null;
  return (
    <div className="space-y-3 px-3 py-2 text-base">
      <div>
        <p className="font-medium capitalize">{live.tool === "key" ? "Keyform" : live.tool}</p>
        <p className="mt-1 text-muted">{live.status}</p>
      </div>
      <p className="text-muted">
        Edit level {live.editLevel}: {live.editLevel === 1 ? "objects only" : live.editLevel === 2 ? "deformer handles" : "mesh wires"}.
      </p>
      <div>
        <p className="mb-1 text-muted">Interpolation</p>
        <div className="flex border border-line">
          {(["linear", "extended"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={live.interp === mode ? "min-h-11 flex-1 bg-select text-base font-medium lg:min-h-7" : "min-h-11 flex-1 text-base text-muted lg:min-h-7"}
              onClick={() => {
                live.interp = mode;
                bump();
              }}
            >
              {mode === "linear" ? "Linear" : "Extended"}
            </button>
          ))}
        </div>
        <p className="mt-1 text-muted">
          {live.interp === "linear"
            ? "Between two keys, t = (p − P0) / (P1 − P0) and the pose is (1 − t) V0 + t V1."
            : "Extended interpolation swings vertices on a polar arc so a turn does not pinch in the middle."}
        </p>
      </div>
      {param && seg ? (
        <p className="border border-line bg-field px-2 py-1.5 tabular-nums">
          {param.name} {value.toFixed(2)} · keys {seg.a.toFixed(1)} → {seg.b.toFixed(1)} · t {seg.t.toFixed(2)}
        </p>
      ) : null}
      {live.workspace === "animation" ? (
        <div className="flex flex-wrap gap-1">
          {PRESETS.map((preset) => (
            <button key={preset.id} type="button" className="min-h-11 border border-line bg-field px-2 text-base lg:min-h-7" onClick={() => applyPreset(preset)}>
              {preset.label}
            </button>
          ))}
        </div>
      ) : null}
      <p className="text-muted">Keys 1–3 set the edit level. F fits. Space toggles Animation.</p>
      <RigTools model={model} />
    </div>
  );
}

function Inspector({ model }: { model: Model | null }) {
  if (!model || !live.selectedId) return <Empty label="Nothing selected" />;
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  const deformer = model.deformers.find((item) => item.id === live.selectedId);
  if (!mesh && !deformer) return <Empty label="Nothing selected" />;
  const rigs = model.physics.filter((rig) => rig.targetId === live.selectedId || rig.inputId === live.selectedId);
  return (
    <div className="space-y-2 px-3 py-2 text-base">
      {mesh ? <MeshFields model={model} mesh={mesh} /> : null}
      {deformer ? <DeformerFields model={model} deformer={deformer} /> : null}
      {rigs.map((rig) => (
        <div key={rig.id} className="border border-line bg-field p-2">
          <p className="mb-1 font-medium">{rig.name} pendulum</p>
          <PhysSlider label="Reaction" min={8} max={90} value={rig.stiffness} onChange={(value) => { rig.stiffness = value; bump(); }} />
          <PhysSlider label="Damping" min={0.5} max={20} value={rig.damping} onChange={(value) => { rig.damping = value; bump(); }} />
          <PhysSlider label="Limit" min={4} max={40} value={rig.limit} onChange={(value) => { rig.limit = value; bump(); }} />
        </div>
      ))}
    </div>
  );
}

function MeshFields({ model, mesh }: { model: Model; mesh: ArtMesh }) {
  return (
    <>
      <Field label="Name">
        <input className={fieldClass} value={mesh.name} onChange={(event) => { mesh.name = event.target.value; bump(); }} />
      </Field>
      <Field label="Kind">Art mesh</Field>
      <Field label="Vertices">{mesh.origin.length}</Field>
      <Field label="Triangles">{mesh.indices.length / 3}</Field>
      <Field label="UVs">Fixed</Field>
      <Field label="Draw order">
        <input
          className={fieldClass}
          type="number"
          value={mesh.z}
          onChange={(event) => {
            mesh.z = Number(event.target.value);
            bump();
          }}
        />
      </Field>
      <Field label="Opacity">
        <input
          aria-label="Opacity"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={mesh.opacity}
          onChange={(event) => {
            mesh.opacity = Number(event.target.value);
            bump();
          }}
        />
      </Field>
      <Field label="Blend">
        <select
          className={fieldClass}
          value={mesh.blend ?? "normal"}
          onChange={(event) => {
            mesh.blend = event.target.value as ArtMesh["blend"];
            bump();
          }}
        >
          <option value="normal">Normal</option>
          <option value="add">Additive</option>
          <option value="mul">Multiply</option>
        </select>
      </Field>
      <ParentField model={model} id={mesh.id} parentId={mesh.parentId} />
    </>
  );
}

function DeformerFields({ model, deformer }: { model: Model; deformer: Deformer }) {
  return (
    <>
      <Field label="Name">
        <input className={fieldClass} value={deformer.name} onChange={(event) => { deformer.name = event.target.value; bump(); }} />
      </Field>
      <Field label="Kind">{deformer.kind === "rotation" ? "Rotation" : "Warp"}</Field>
      {deformer.kind === "rotation" ? (
        <Field label="Pivot">
          {deformer.pivot.x.toFixed(0)}, {deformer.pivot.y.toFixed(0)}
        </Field>
      ) : (
        <Field label="Cage">
          {deformer.cols} × {deformer.rows}
        </Field>
      )}
      <ParentField model={model} id={deformer.id} parentId={deformer.parentId} />
      {live.armedParamId ? (
        <button type="button" className="min-h-11 w-full border border-line bg-field text-base lg:min-h-7" onClick={() => clearArmed(model)}>
          Clear keys on armed parameter
        </button>
      ) : null}
    </>
  );
}

function ParentField({ model, id, parentId }: { model: Model; id: string; parentId: string | null }) {
  return (
    <Field label="Parent">
      <select
        className={fieldClass}
        value={parentId ?? ""}
        onChange={(event) => {
          cycleParent(model, id, event.target.value || null);
          bump();
        }}
      >
        <option value="">None</option>
        {model.deformers
          .filter((item) => item.id !== id)
          .map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
      </select>
    </Field>
  );
}

function Parameters({ model }: { model: Model | null }) {
  if (!model) return <Empty label="No parameters" />;
  const groups = [...new Set(model.parameters.map((param) => param.group))];
  const hasHead = model.parameters.some((param) => param.id === "angleX") && model.parameters.some((param) => param.id === "angleY");
  return (
    <div className="px-2 py-2">
      <div className="mb-2 flex gap-1 px-1">
        <button type="button" className="min-h-11 flex-1 border border-line bg-chrome text-base" onClick={() => model && bindKeyforms(model, 2)}>
          Add 2 keyforms
        </button>
        <button type="button" className="min-h-11 flex-1 border border-line bg-chrome text-base" onClick={() => model && bindKeyforms(model, 3)}>
          Add 3 keyforms
        </button>
      </div>
      {groups.map((group) => (
        <section key={group} className="mb-3">
          <p className="mb-1 px-1 text-base font-medium text-muted">{group}</p>
          {group === "Head" && hasHead ? <HeadPad model={model} /> : null}
          {model.parameters
            .filter((param) => param.group === group)
            .map((param) => (
              <Slider key={param.id} param={param} model={model} />
            ))}
        </section>
      ))}
      <AddParameter model={model} />
    </div>
  );
}

function HeadPad({ model }: { model: Model }) {
  const x = model.parameters.find((param) => param.id === "angleX");
  const y = model.parameters.find((param) => param.id === "angleY");
  if (!x || !y) return null;
  const vx = live.values.angleX ?? 0;
  const vy = live.values.angleY ?? 0;
  const px = ((vx - x.min) / (x.max - x.min || 1)) * 100;
  const py = (1 - (vy - y.min) / (y.max - y.min || 1)) * 100;
  const place = (el: HTMLDivElement, clientX: number, clientY: number) => {
    const rect = el.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const v = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    live.values.angleX = x.min + u * (x.max - x.min);
    live.values.angleY = y.max - v * (y.max - y.min);
    live.pinned.angleX = true;
    live.pinned.angleY = true;
    live.armedParamId = "angleX";
    bump();
  };
  return (
    <div
      className="relative mb-2 h-28 border border-line bg-chrome"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        place(event.currentTarget, event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) place(event.currentTarget, event.clientX, event.clientY);
      }}
    >
      <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-line" />
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-line" />
      <div
        className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent bg-field"
        style={{ left: `${px}%`, top: `${py}%` }}
      />
    </div>
  );
}

function Slider({ param, model }: { param: Parameter; model: Model }) {
  const value = live.values[param.id] ?? param.defaultValue;
  const pinned = live.pinned[param.id];
  const armed = live.armedParamId === param.id;
  const keys = keysFor(model, param.id);
  const span = param.max - param.min || 1;
  return (
    <div className={armed ? "mb-2 bg-accent-soft px-1 py-1" : "mb-2 px-1"}>
      <div className="mb-0.5 flex items-center gap-1">
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left text-base"
          onClick={() => {
            live.armedParamId = param.id;
            if (live.workspace !== "animation") {
              live.mode = "rig";
              live.tool = "key";
            }
            bump();
          }}
        >
          {param.name}
        </button>
        <span className="text-base text-muted tabular-nums">{value.toFixed(Math.abs(span) > 3 ? 1 : 2)}</span>
        <button
          type="button"
          aria-label={pinned ? "Unpin" : "Pin"}
          title={pinned ? "Unpin" : "Pin"}
          className="grid size-7 place-items-center text-muted"
          onClick={() => {
            live.pinned[param.id] = !live.pinned[param.id];
            bump();
          }}
        >
          {pinned ? <Lock className="size-3" /> : <Unlock className="size-3" />}
        </button>
      </div>
      <input
        type="range"
        min={param.min}
        max={param.max}
        step={(param.max - param.min) / 200}
        value={value}
        title="Double-click to reset"
        onPointerDown={() => {
          live.pinned[param.id] = true;
          live.armedParamId = param.id;
        }}
        onChange={(event) => {
          live.values[param.id] = Number(event.target.value);
          live.pinned[param.id] = true;
          bump();
        }}
        onDoubleClick={() => {
          live.values[param.id] = param.defaultValue;
          live.pinned[param.id] = false;
          bump();
        }}
      />
      <div className="relative h-1">
        {keys.map((key) => (
          <span
            key={key}
            className="absolute top-0 size-1 rounded-full bg-accent"
            style={{ left: `${((key - param.min) / span) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function AddParameter({ model }: { model: Model }) {
  const [name, setName] = useState("Custom");
  return (
    <form
      className="flex items-center gap-1 px-1"
      onSubmit={(event) => {
        event.preventDefault();
        const id = `p_${Math.random().toString(36).slice(2, 7)}`;
        model.parameters.push({
          id,
          name: name.trim() || "Custom",
          group: "Custom",
          min: -1,
          max: 1,
          defaultValue: 0,
        });
        live.values[id] = 0;
        live.pinned[id] = false;
        live.armedParamId = id;
        pushLog(`Added parameter ${name.trim() || "Custom"}.`);
        bump();
      }}
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="New parameter name"
        className="h-11 min-w-0 flex-1 border border-line bg-field px-2 text-base select-text lg:h-7"
      />
      <button type="submit" className="h-11 border border-line bg-chrome px-2 text-base lg:h-7">
        Add
      </button>
    </form>
  );
}

function TreeRow({ node, depth, model }: { node: TreeNode; depth: number; model: Model }) {
  const selected = live.selectedId === node.id;
  const mesh = model.meshes.find((item) => item.id === node.id);
  const visible = mesh ? mesh.visible : branchVisible(model, node.id);
  return (
    <div>
      <div
        className={selected ? "flex min-h-11 items-center gap-0.5 bg-accent-soft pr-1 lg:min-h-7" : "flex min-h-11 items-center gap-0.5 pr-1 hover:bg-chrome lg:min-h-7"}
        style={{ paddingLeft: `${depth * 12 + 4}px` }}
      >
        <button
          type="button"
          aria-label={visible ? "Hide" : "Show"}
          className="grid size-7 shrink-0 place-items-center text-muted"
          onClick={() => {
            paintBranch(model, node.id, !visible);
            bump();
          }}
        >
          {visible ? <Eye className="size-5" /> : <EyeOff className="size-5" />}
        </button>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1 text-left"
          onClick={() => {
            live.selectedId = node.id;
            bump();
          }}
        >
          {node.kind === "mesh" ? <ImageIcon className="size-5 shrink-0 text-muted" /> : null}
          {node.kind === "rotation" ? <RotateCw className="size-5 shrink-0 text-accent" /> : null}
          {node.kind === "warp" ? <Spline className="size-5 shrink-0 text-accent" /> : null}
          <span className="truncate text-base">{node.name}</span>
        </button>
        {mesh ? (
          <span className="flex shrink-0">
            <button type="button" aria-label="Move forward" className="grid size-6 place-items-center text-muted" onClick={() => nudge(model, mesh.id, 1)}>
              <ChevronUp className="size-5" />
            </button>
            <button type="button" aria-label="Move back" className="grid size-6 place-items-center text-muted" onClick={() => nudge(model, mesh.id, -1)}>
              <ChevronDown className="size-5" />
            </button>
          </span>
        ) : null}
      </div>
      {node.children.map((child) => (
        <TreeRow key={child.id} node={child} depth={depth + 1} model={model} />
      ))}
    </div>
  );
}

function DopeSheet({ model }: { model: Model | null }) {
  if (!model) return <Empty label="Load a model to key the timeline." />;
  const keys = [...live.animKeys].sort((a, b) => a.t - b.t);
  return (
    <div className="px-2 py-2 text-base">
      {live.workspace === "form" ? (
        <p className="mb-2 text-muted">Sculpt with the warp tool, then key this frame. Modeling keyforms stay the range of motion.</p>
      ) : (
        <p className="mb-2 text-muted">Diamonds are timeline keys. Drag the ruler to scrub. The graph is the armed parameter.</p>
      )}
      <div className="mb-2 flex gap-1">
        <button type="button" className="min-h-11 flex-1 border border-line bg-chrome" onClick={() => captureKey(model)}>
          Key frame
        </button>
        <button
          type="button"
          className="min-h-11 border border-line bg-chrome px-3"
          onClick={() => {
            live.showGraph = !live.showGraph;
            bump();
          }}
        >
          {live.showGraph ? "Dope" : "Graph"}
        </button>
      </div>
      {live.showGraph ? <Graph model={model} /> : null}
      <ul className="space-y-2">
        {live.sequence.length > 0 ? (
          <li>
            <p className="mb-1 text-muted">Image sequence</p>
            <div className="relative h-6 border border-line bg-chrome">
              {live.sequenceKeys.map((key) => (
                <span key={key.t} className="absolute top-1.5 size-3 -translate-x-1/2 rotate-45 bg-accent" style={{ left: `${(key.t / live.duration) * 100}%` }} />
              ))}
              <span className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: `${(live.time / live.duration) * 100}%` }} />
            </div>
          </li>
        ) : null}
        {model.parameters.map((param) => (
          <li key={param.id}>
            <button
              type="button"
              className={live.armedParamId === param.id ? "mb-1 text-left font-medium text-accent" : "mb-1 text-left text-muted"}
              onClick={() => {
                live.armedParamId = param.id;
                bump();
              }}
            >
              {param.name}
            </button>
            <div className="relative h-6 border border-line bg-chrome">
              {keys.map((key) => (
                <span
                  key={`${param.id}-${key.t}`}
                  className="absolute top-1.5 size-3 -translate-x-1/2 rotate-45 bg-accent"
                  style={{ left: `${(key.t / live.duration) * 100}%` }}
                />
              ))}
              <span className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: `${(live.time / live.duration) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Graph({ model }: { model: Model }) {
  const param = model.parameters.find((item) => item.id === live.armedParamId) ?? model.parameters[0];
  return (
    <div className="mb-3 space-y-2">
      {param ? <ParameterGraph param={param} /> : null}
      {live.sequence.length > 0 ? <SequenceGraph /> : null}
    </div>
  );
}

function ParameterGraph({ param }: { param: Model["parameters"][number] }) {
  const keys = [...live.animKeys].sort((a, b) => a.t - b.t);
  const span = param.max - param.min || 1;
  const pts = keys
    .map((key) => {
      const value = key.values[param.id];
      if (value === undefined) return null;
      const x = (key.t / live.duration) * 100;
      const y = (1 - (value - param.min) / span) * 100;
      return `${x},${y}`;
    })
    .filter(Boolean)
    .join(" ");
  return (
    <div>
      <p className="mb-1 text-muted">{param.name}</p>
      <svg viewBox="0 0 100 100" className="h-28 w-full border border-line bg-chrome" preserveAspectRatio="none">
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent" />
      </svg>
    </div>
  );
}

function SequenceGraph() {
  const count = live.sequence.length;
  const keys = [...live.sequenceKeys].sort((a, b) => a.t - b.t);
  const span = Math.max(1, count - 1);
  const pts = keys
    .map((key) => `${(key.t / live.duration) * 100},${(1 - key.frame / span) * 100}`)
    .join(" ");
  const keyAt = (event: { currentTarget: SVGSVGElement; clientX: number; clientY: number }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const v = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const t = u * live.duration;
    const frame = Math.round((1 - v) * span);
    live.sequenceKeys = live.sequenceKeys.filter((key) => Math.abs(key.t - t) > 0.04);
    live.sequenceKeys.push({ t, frame });
    live.time = t;
    live.status = `Sequence frame ${frame + 1} at ${t.toFixed(2)}s.`;
    bump();
  };
  return (
    <div>
      <p className="mb-1 text-muted">Image sequence time remap. Click the graph to key a frame.</p>
      <svg viewBox="0 0 100 100" className="h-28 w-full border border-line bg-chrome" preserveAspectRatio="none" onPointerDown={keyAt}>
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent" />
        {keys.map((key) => (
          <circle key={key.t} cx={(key.t / live.duration) * 100} cy={(1 - key.frame / span) * 100} r="1.6" className="fill-accent" />
        ))}
      </svg>
    </div>
  );
}

function Timeline({ model }: { model: Model | null }) {
  const scrub = (el: HTMLDivElement, clientX: number) => {
    const rect = el.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    live.playing = false;
    live.time = u * live.duration;
    bump();
  };
  return (
    <div className="shrink-0 border-t border-line bg-chrome px-3 py-2">
      <div className="mb-2 flex items-center gap-2">
        <button type="button" className="min-h-11 border border-line bg-field px-4 text-base" onClick={togglePlay}>
          {live.playing ? "Stop" : "Play"}
        </button>
        <button type="button" className="min-h-11 border border-line bg-field px-3 text-base" onClick={() => model && captureKey(model)} disabled={!model}>
          Key
        </button>
        <span className="text-base tabular-nums text-muted">
          {live.time.toFixed(2)}s / {live.duration.toFixed(0)}s
        </span>
        <span className="ml-auto text-base text-muted">{live.workspace === "form" ? "Form Animation" : "Animation"}</span>
      </div>
      <div
        className="relative h-10 border border-line bg-field"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          scrub(event.currentTarget, event.clientX);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event.currentTarget, event.clientX);
        }}
      >
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="absolute top-0 h-2 w-px bg-line" style={{ left: `${(i / 5) * 100}%` }} />
        ))}
        {[...live.animKeys].map((key) => (
          <span key={key.t} className="absolute top-3 size-3 -translate-x-1/2 rotate-45 bg-accent" style={{ left: `${(key.t / live.duration) * 100}%` }} />
        ))}
        <span className="absolute inset-y-0 w-0.5 bg-accent" style={{ left: `${(live.time / live.duration) * 100}%` }} />
      </div>
    </div>
  );
}

function PhysicsDialog({ model, onClose }: { model: Model | null; onClose: () => void }) {
  return (
    <Modal title="Physics settings" onClose={onClose}>
      {!model || model.physics.length === 0 ? (
        <p className="text-base text-muted">Select a rotation deformer, then add a pendulum. Hair and cloth then lag the parent.</p>
      ) : (
        model.physics.map((rig) => (
          <div key={rig.id} className="mb-3 border border-line p-3">
            <p className="mb-2 text-base font-medium">{rig.name}</p>
            <PhysSlider label="Reaction" min={8} max={90} value={rig.stiffness} onChange={(value) => { rig.stiffness = value; bump(); }} />
            <PhysSlider label="Damping" min={0.5} max={20} value={rig.damping} onChange={(value) => { rig.damping = value; bump(); }} />
            <PhysSlider label="Inertia" min={0} max={1} value={rig.inertia} onChange={(value) => { rig.inertia = value; bump(); }} />
            <PhysSlider label="Limit" min={4} max={40} value={rig.limit} onChange={(value) => { rig.limit = value; bump(); }} />
          </div>
        ))
      )}
      {model ? (
        <button type="button" className="mt-2 min-h-11 border border-line bg-chrome px-3 text-base" onClick={() => attachPhysics(model)}>
          Add pendulum on selection
        </button>
      ) : null}
      <p className="mt-3 text-base text-muted">Drag the canvas while physics is running to see secondary parts swing.</p>
    </Modal>
  );
}

function AtlasDialog({ model, onClose }: { model: Model | null; onClose: () => void }) {
  const packed = model ? packSheets(model) : [];
  return (
    <Modal title="Texture atlas" onClose={onClose}>
      {!model || packed.length === 0 ? (
        <p className="text-base text-muted">Art meshes pack onto a square sheet after a model is imported. Edges stay padded so filtering does not fringe.</p>
      ) : (
        <>
          <p className="mb-2 text-base text-muted">{packed.length} cutouts on one sheet. Draw order is not atlas order.</p>
          <svg viewBox="0 0 100 100" className="h-64 w-full border border-line bg-canvas">
            {packed.map((item) => (
              <g key={item.name}>
                <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="currentColor" className="text-accent-soft" stroke="currentColor" />
                <text x={item.x + 1} y={item.y + 4} fontSize="3" fill="currentColor" className="text-fg">
                  {item.name}
                </text>
              </g>
            ))}
          </svg>
        </>
      )}
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-bg/70 p-4" onPointerDown={onClose}>
      <div className="max-h-[80vh] w-full max-w-lg overflow-auto border border-line bg-field p-4 shadow-sm" onPointerDown={(event) => event.stopPropagation()}>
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

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-bg/70 p-4" onPointerDown={onClose}>
      <div className="max-h-[80vh] w-full max-w-md overflow-auto border border-line bg-field p-4 shadow-sm" onPointerDown={(event) => event.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl font-semibold">How a frame is solved</h2>
          <button type="button" className="h-10 px-3 text-base text-muted" onClick={onClose}>
            Close
          </button>
        </div>
        <ol className="list-decimal space-y-2 pl-4 text-base leading-relaxed">
          <li>Modeling stores keyforms on parameter sliders. Animation replaces those sliders with a timeline. Form Animation keys a frame without being the modeling default.</li>
          <li>Keyforms are stored poses. Between two keys, t = (p − P0) / (P1 − P0), and the result is (1 − t) V0 + t V1. Extended interpolation arcs the path so the form does not shrink.</li>
          <li>Rotation deformers apply a 2D affine transform. Warp deformers place vertices from a bilinear cage. The tree is solved parent to child.</li>
          <li>Physics is a damped pendulum. It reads a parent angle and writes a secondary angle for hair and cloth.</li>
          <li>Art meshes then draw in order. UVs never move. There is no depth buffer.</li>
        </ol>
      </div>
    </div>
  );
}

function Tabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { id: T; label: string }[];
}) {
  return (
    <div className="flex h-11 shrink-0 border-b border-line bg-chrome">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={value === option.id ? "border-b-2 border-fg px-3 text-base font-medium" : "border-b-2 border-transparent px-3 text-base text-muted"}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function DockTitle({ children }: { children: ReactNode }) {
  return <div className="flex h-11 shrink-0 items-center border-b border-line bg-chrome px-3 text-base font-medium">{children}</div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-muted">{label}</span>
      {children}
    </label>
  );
}

function PhysSlider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
  return (
    <label className="mb-1 block">
      <span className="flex justify-between text-muted">
        {label}
        <span className="tabular-nums">{value.toFixed(1)}</span>
      </span>
      <input type="range" min={min} max={max} step={0.1} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Tiny({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-8 place-items-center text-muted hover:bg-select">
      {children}
    </button>
  );
}

function Empty({ label }: { label: string }) {
  return <p className="px-3 py-4 text-base text-muted">{label}</p>;
}

const fieldClass = "h-10 w-full border border-line bg-field px-2 text-base select-text";

function togglePlay() {
  if (live.workspace === "modeling") setWorkspace("animation");
  live.playing = !live.playing;
  live.status = live.playing ? "Playing the timeline." : "Timeline paused.";
  bump();
}

function captureKey(model: Model) {
  const values: Record<string, number> = {};
  for (const param of model.parameters) values[param.id] = live.values[param.id] ?? param.defaultValue;
  const t = Math.round(live.time * 100) / 100;
  live.animKeys = [...live.animKeys.filter((key) => Math.abs(key.t - t) > 0.02), { t, values }];
  pushLog(`Keyed ${t.toFixed(2)}s.`);
  live.status = `Keyframe at ${t.toFixed(2)}s.`;
  bump();
}

function bindKeyforms(model: Model, count: 2 | 3) {
  const param = model.parameters.find((item) => item.id === live.armedParamId);
  const selected = live.selectedId;
  if (!param || !selected) {
    live.status = "Select a deformer and arm a parameter, then add keyforms.";
    bump();
    return;
  }
  const deformer = model.deformers.find((item) => item.id === selected);
  const spots = count === 2 ? [param.min, param.max] : [param.min, param.defaultValue, param.max];
  if (deformer?.kind === "rotation") {
    for (const at of spots) {
      keyRotation(model, live.values, deformer.id, param.id, at, {
        ...IDENTITY_ROT,
        angle: at === param.defaultValue ? 0 : at * 0.2,
      });
    }
  } else if (deformer?.kind === "warp") {
    for (const at of spots) {
      keyWarp(
        model,
        live.values,
        deformer.id,
        param.id,
        at,
        deformer.origin.map((point, index) => ({
          x: point.x + (at - param.defaultValue) * ((index % (deformer.cols + 1)) - deformer.cols / 2) * 0.15,
          y: point.y,
        })),
      );
    }
  } else {
    live.status = "Keyforms bind to a rotation or warp deformer.";
    bump();
    return;
  }
  live.values[param.id] = param.defaultValue;
  live.pinned[param.id] = true;
  pushLog(`Added ${count} keyforms on ${param.name}.`);
  live.status = `${count} dots on ${param.name}. Drag the slider to blend them.`;
  bump();
}

function packSheets(model: Model) {
  const items = model.meshes.map((mesh) => {
    const box = boundsOf(mesh.origin);
    return { name: mesh.name, w: Math.max(8, box.w), h: Math.max(8, box.h) };
  });
  let x = 3;
  let y = 3;
  let row = 0;
  return items.map((item) => {
    const w = Math.min(28, 8 + Math.sqrt(item.w));
    const h = Math.min(16, 6 + Math.sqrt(item.h) * 0.45);
    if (x + w > 97) {
      x = 3;
      y += row + 2;
      row = 0;
    }
    const placed = { name: item.name.slice(0, 12), x, y, w, h };
    x += w + 2;
    row = Math.max(row, h);
    return placed;
  });
}

function needModel(onImport?: () => void) {
  live.status = "Import a PSD or a stack of images first.";
  pushLog(live.status);
  bump();
  onImport?.();
}

function useTool(tool: Tool, model: Model | null, onImport: () => void) {
  if (!model && tool !== "select" && tool !== "pan") {
    needModel(onImport);
    return;
  }
  if (tool === "mesh") live.showMesh = true;
  if ((tool === "key" || tool === "rotate" || tool === "warp") && model && !live.armedParamId) {
    live.armedParamId = model.parameters[0]?.id ?? null;
  }
  setTool(tool);
}

function nudgeSelected(model: Model, dir: number) {
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  if (!mesh) {
    live.status = "Select an art mesh to change draw order.";
    bump();
    return;
  }
  nudge(model, mesh.id, dir);
  live.status = dir > 0 ? `${mesh.name} moved forward.` : `${mesh.name} moved back.`;
  bump();
}

function toggleSelectedVisible(model: Model) {
  if (!live.selectedId) {
    live.status = "Select a part to show or hide.";
    bump();
    return;
  }
  const mesh = model.meshes.find((item) => item.id === live.selectedId);
  const visible = mesh ? mesh.visible : branchVisible(model, live.selectedId);
  paintBranch(model, live.selectedId, !visible);
  live.status = visible ? "Hidden." : "Shown.";
  bump();
}

function deleteSelected(model: Model) {
  const id = live.selectedId;
  if (!id) {
    live.status = "Select a part or deformer to delete.";
    bump();
    return;
  }
  const deformer = model.deformers.find((item) => item.id === id);
  const mesh = model.meshes.find((item) => item.id === id);
  const parentId = deformer?.parentId ?? mesh?.parentId ?? null;
  for (const item of model.deformers) if (item.parentId === id) item.parentId = parentId;
  for (const item of model.meshes) if (item.parentId === id) item.parentId = parentId;
  model.deformers = model.deformers.filter((item) => item.id !== id);
  model.meshes = model.meshes.filter((item) => item.id !== id);
  model.physics = model.physics.filter((item) => item.targetId !== id);
  delete model.rotTracks[id];
  delete model.warpTracks[id];
  delete model.meshTracks[id];
  delete model.orderTracks?.[id];
  delete model.colorTracks?.[id];
  delete model.opacityTracks?.[id];
  if (model.orderCorners) model.orderCorners = model.orderCorners.filter((item) => item.meshId !== id);
  delete model.images[id];
  live.selectedId = null;
  live.status = `Deleted ${deformer?.name ?? mesh?.name ?? "selection"}.`;
  pushLog(live.status);
  bump();
}

function setWorkspace(workspace: Workspace) {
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

function setTool(tool: Tool) {
  live.tool = tool;
  if (live.workspace === "animation" && tool !== "select" && tool !== "pan") {
    live.workspace = "modeling";
    live.follow = false;
  }
  const preview = live.workspace === "animation";
  live.mode = tool === "select" || tool === "pan" ? (preview ? "perform" : "view") : "rig";
  if (tool === "mesh") live.editLevel = 3;
  if ((tool === "rotate" || tool === "warp" || tool === "key") && live.editLevel < 2) live.editLevel = 2;
  live.status = TOOL_COPY[tool];
  bump();
}

function setLevel(level: EditLevel) {
  live.editLevel = level;
  live.status = level === 1 ? "Edit level 1 — select objects." : level === 2 ? "Edit level 2 — deformer handles." : "Edit level 3 — mesh wires.";
  bump();
}

function focusDock(dock: "parts" | "deform" | "params" | "inspect") {
  live.dock = dock;
  bump();
}

function addDeformer(kind: "rotate" | "warp", model: Model) {
  const count = Math.max(1, Math.min(64, Math.round(live.repeat) || 1));
  let id = live.selectedId;
  for (let i = 0; i < count; i++) {
    id = kind === "rotate" ? addRotation(model, id) : addWarp(model, id);
  }
  live.selectedId = id;
  live.tool = kind === "rotate" ? "rotate" : "warp";
  live.mode = "rig";
  live.workspace = live.workspace === "animation" ? "modeling" : live.workspace;
  live.follow = false;
  if (live.editLevel < 2) live.editLevel = 2;
  pushLog(count > 1 ? `Added ${count} ${kind} deformers.` : `Added a ${kind} deformer.`);
  bump();
}

function attachPhysics(model: Model) {
  const before = model.physics.length;
  if (live.selectedId) addPhysics(model, live.selectedId);
  if (model.physics.length === before) {
    live.status = "Select a rotation deformer to hang a pendulum on.";
  } else {
    live.status = "Physics writes a secondary angle from the parent.";
    pushLog("Added a damped pendulum.");
  }
  bump();
}

function clearArmed(model: Model) {
  if (!live.selectedId || !live.armedParamId) return;
  clearKeys(model, live.selectedId, live.armedParamId);
  live.status = "Cleared keys on the armed parameter.";
  pushLog(live.status);
  bump();
}

function closeModel() {
  live.selectedId = null;
  live.status = "No model. Import a PSD or a stack of images.";
  pushLog("Closed model.");
  useStudio.setState((s) => ({ model: null, rev: s.rev + 1 }));
}

function applyPreset(preset: (typeof PRESETS)[number]) {
  for (const key of ["mouthForm", "mouthOpen", "browY", "eyeOpenL", "eyeOpenR"] as const) {
    if (live.values[key] === undefined) continue;
    live.values[key] = preset[key];
    live.pinned[key] = true;
  }
  live.status = preset.label;
  bump();
}

function toggleAll(model: Model) {
  const show = model.meshes.some((mesh) => !mesh.visible);
  for (const mesh of model.meshes) mesh.visible = show;
  bump();
}

function toggleLock(id: string | null) {
  if (!id) {
    live.status = "Select a part to lock.";
    bump();
    return;
  }
  live.locked[id] = !live.locked[id];
  live.status = live.locked[id] ? "Locked." : "Unlocked.";
  bump();
}

function paintBranch(model: Model, id: string, visible: boolean) {
  const mesh = model.meshes.find((item) => item.id === id);
  if (mesh) mesh.visible = visible;
  for (const deformer of model.deformers) if (deformer.parentId === id) paintBranch(model, deformer.id, visible);
  for (const child of model.meshes) if (child.parentId === id && child.id !== id) paintBranch(model, child.id, visible);
}

function branchVisible(model: Model, id: string): boolean {
  const meshes: ArtMesh[] = [];
  const walk = (cur: string) => {
    for (const mesh of model.meshes) if (mesh.parentId === cur) meshes.push(mesh);
    for (const deformer of model.deformers) if (deformer.parentId === cur) walk(deformer.id);
  };
  const self = model.meshes.find((mesh) => mesh.id === id);
  if (self) return self.visible;
  walk(id);
  return meshes.length === 0 || meshes.some((mesh) => mesh.visible);
}

function nudge(model: Model, meshId: string, dir: number) {
  const order = [...model.meshes].sort((a, b) => a.z - b.z);
  const index = order.findIndex((mesh) => mesh.id === meshId);
  const next = index + dir;
  if (index < 0 || next < 0 || next >= order.length) return;
  const [item] = order.splice(index, 1);
  order.splice(next, 0, item);
  order.forEach((mesh, i) => {
    mesh.z = i + 1;
  });
  bump();
}

function keysFor(model: Model, paramId: string) {
  const found = new Set<number>();
  for (const tracks of Object.values(model.rotTracks)) {
    for (const track of tracks) if (track.paramId === paramId) track.values.forEach((value) => found.add(value));
  }
  for (const tracks of Object.values(model.warpTracks)) {
    for (const track of tracks) if (track.paramId === paramId) track.values.forEach((value) => found.add(value));
  }
  for (const tracks of Object.values(model.meshTracks)) {
    for (const track of tracks) if (track.paramId === paramId) track.values.forEach((value) => found.add(value));
  }
  return [...found].sort((a, b) => a - b);
}

function segment(param: Parameter, keys: number[], value: number) {
  if (keys.length < 2) return null;
  let a = keys[0];
  let b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (value >= keys[i] && value <= keys[i + 1]) {
      a = keys[i];
      b = keys[i + 1];
      break;
    }
  }
  const span = b - a || 1;
  return { a, b, t: Math.min(1, Math.max(0, (value - a) / span)) };
}

type TreeNode = { id: string; name: string; kind: "mesh" | "rotation" | "warp"; children: TreeNode[] };

function buildTree(model: Model): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  for (const deformer of model.deformers) {
    nodes.set(deformer.id, { id: deformer.id, name: deformer.name, kind: deformer.kind, children: [] });
  }
  for (const mesh of model.meshes) {
    nodes.set(mesh.id, { id: mesh.id, name: mesh.name, kind: "mesh", children: [] });
  }
  const roots: TreeNode[] = [];
  const parentId = (id: string) =>
    model.deformers.find((item) => item.id === id)?.parentId ?? model.meshes.find((item) => item.id === id)?.parentId ?? null;
  for (const node of nodes.values()) {
    const parent = parentId(node.id);
    const host = parent ? nodes.get(parent) : undefined;
    if (host) host.children.push(node);
    else roots.push(node);
  }
  const zOf = (id: string) => model.deformers.find((item) => item.id === id)?.z ?? model.meshes.find((item) => item.id === id)?.z ?? 0;
  const sort = (list: TreeNode[]) => {
    list.sort((a, b) => zOf(a.id) - zOf(b.id));
    list.forEach((node) => sort(node.children));
  };
  sort(roots);
  return roots;
}

function pruneMeshes(nodes: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  for (const node of nodes) {
    const children = pruneMeshes(node.children);
    if (node.kind === "mesh") continue;
    out.push({ ...node, children });
  }
  return out;
}

function flatten(nodes: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      out.push(node);
      walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function download(model: Model) {
  const blob = new Blob([JSON.stringify(packModel(model))], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${model.name.replace(/\s+/g, "-").toLowerCase()}.forma.json`;
  link.click();
  URL.revokeObjectURL(url);
  pushLog("Saved project.");
}
