import { useRef, useState } from "react";
import {
  APPEARANCE_PRESETS,
  DESIGNS,
  applyAppearance,
  cloneAppearance,
  designImage,
  forgetTheme,
  listThemes,
  loadAppearance,
  presetById,
  rememberTheme,
  saveAppearance,
  type Appearance,
  type CanvasMode,
} from "@/lib/live/appearance";
import { bump, live, pushLog } from "./store";

const COLOR_FIELDS: { key: keyof Appearance["colors"]; label: string }[] = [
  { key: "bg", label: "Window" },
  { key: "chrome", label: "Menu bar" },
  { key: "panel", label: "Panels" },
  { key: "field", label: "Fields" },
  { key: "canvas", label: "Canvas" },
  { key: "checker", label: "Checker" },
  { key: "line", label: "Borders" },
  { key: "fg", label: "Text" },
  { key: "muted", label: "Muted text" },
  { key: "accent", label: "Accent" },
  { key: "accentSoft", label: "Accent wash" },
  { key: "select", label: "Selection" },
];

export function AppearanceDialog({ onClose }: { onClose: () => void }) {
  const [look, setLook] = useState(loadAppearance);
  const [book, setBook] = useState(listThemes);
  const [name, setName] = useState("My theme");
  const [note, setNote] = useState("");
  const pending = useRef<Appearance | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function commit(next: Appearance, status = "") {
    pending.current = next;
    applyAppearance(next);
    const checker = next.canvas.mode === "checker";
    const checkerChanged = live.showChecker !== checker;
    live.showChecker = checker;
    setLook(next);
    if (status) {
      live.status = status;
      setNote(status);
    }
    if (status || checkerChanged) bump();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const warning = saveAppearance(next);
      if (!warning) return;
      live.status = warning;
      setNote(warning);
      pushLog(`[INFO] ${warning}`);
      bump();
    }, 200);
  }

  function close() {
    clearTimeout(timer.current);
    if (pending.current) saveAppearance(pending.current);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-bg/70 p-4" onPointerDown={close}>
      <div className="max-h-[86vh] w-full max-w-2xl overflow-auto border border-line bg-field p-4 shadow-sm" onPointerDown={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Custom</h2>
          <button type="button" className="h-10 px-3 text-base text-muted" onClick={close}>
            Close
          </button>
        </div>
        <p className="mb-3 text-muted">Colors, the canvas background, and how solid the bars are. Saved in this browser.</p>
        <div className="mb-3 flex h-12 overflow-hidden border border-line">
          <span className="w-1/5" style={{ background: look.colors.bg }} />
          <span className="w-1/5" style={{ background: look.colors.chrome }} />
          <span className="w-1/5" style={{ background: look.colors.panel }} />
          <span className="w-1/5" style={{ background: look.colors.field }} />
          <span className="w-1/5" style={{ background: look.colors.canvas }} />
        </div>
        <h3 className="mb-1 font-medium">Lighter</h3>
        <PresetGrid
          look={look}
          tone="light"
          onPick={(preset) => {
            const next = cloneAppearance(preset.appearance);
            next.canvas = { ...next.canvas, ...look.canvas, design: look.canvas.design };
            commit(next, `${preset.label} applied.`);
          }}
        />
        <h3 className="mb-1 mt-3 font-medium">Darker</h3>
        <PresetGrid
          look={look}
          tone="dark"
          onPick={(preset) => {
            const next = cloneAppearance(preset.appearance);
            next.canvas = { ...next.canvas, ...look.canvas, design: look.canvas.design };
            commit(next, `${preset.label} applied.`);
          }}
        />
        <div className="mb-3 flex flex-wrap items-center gap-1">
          <input aria-label="Theme name" className="h-8 min-w-0 flex-1 border border-line bg-field px-2" value={name} onChange={(event) => setName(event.target.value)} />
          <button
            type="button"
            className="h-8 border border-line px-2"
            onClick={() => {
              const warning = rememberTheme(name, look);
              setBook(listThemes());
              setNote(warning || `Saved “${name.trim() || "My theme"}”.`);
              live.status = warning || `Saved the theme “${name.trim() || "My theme"}”.`;
              bump();
            }}
          >
            Save theme
          </button>
        </div>
        {book.length > 0 ? (
          <ul className="mb-3 space-y-1">
            {book.map((item) => (
              <li key={item.name} className="flex items-center gap-1">
                <button type="button" className="h-8 min-w-0 flex-1 border border-line px-2 text-left" onClick={() => commit(cloneAppearance(item.appearance), `Loaded ${item.name}.`)}>
                  {item.name}
                </button>
                <button
                  type="button"
                  className="h-8 border border-line px-2 text-muted"
                  onClick={() => {
                    forgetTheme(item.name);
                    setBook(listThemes());
                    setNote(`Removed ${item.name}.`);
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <h3 className="mb-1 font-medium">Colors</h3>
        <div className="mb-3 grid gap-1 sm:grid-cols-2">
          {COLOR_FIELDS.map((field) => (
            <label key={field.key} className="flex items-center gap-2">
              <span className="w-24 shrink-0">{field.label}</span>
              <input
                aria-label={field.label}
                type="color"
                className="h-7 w-10 border border-line bg-field p-0"
                value={look.colors[field.key]}
                onChange={(event) => commit({ ...look, colors: { ...look.colors, [field.key]: event.target.value } }, `${field.label} updated.`)}
              />
              <input
                aria-label={`${field.label} hex`}
                className="h-7 min-w-0 flex-1 border border-line bg-field px-1"
                value={look.colors[field.key]}
                onChange={(event) => {
                  const value = event.target.value;
                  setLook({ ...look, colors: { ...look.colors, [field.key]: value } });
                  if (/^#([0-9a-f]{6})$/i.test(value.trim())) {
                    commit({ ...look, colors: { ...look.colors, [field.key]: value } }, `${field.label} updated.`);
                  }
                }}
              />
            </label>
          ))}
        </div>
        <h3 className="mb-1 font-medium">Opacity</h3>
        <div className="mb-3 space-y-1">
          <Slider label="Menu bar" min={0.15} value={look.opacity.chrome} onChange={(value) => commit({ ...look, opacity: { ...look.opacity, chrome: value } })} />
          <Slider label="Panels" min={0.15} value={look.opacity.panel} onChange={(value) => commit({ ...look, opacity: { ...look.opacity, panel: value } })} />
          <Slider label="Fields" min={0.15} value={look.opacity.field} onChange={(value) => commit({ ...look, opacity: { ...look.opacity, field: value } })} />
          <Slider label="Canvas" min={0.15} value={look.opacity.canvas} onChange={(value) => commit({ ...look, opacity: { ...look.opacity, canvas: value } })} />
        </div>
        <h3 className="mb-1 font-medium">Designs</h3>
        <div className="mb-3 grid grid-cols-3 gap-1 sm:grid-cols-4">
          {DESIGNS.map((design) => (
            <button
              key={design.id}
              type="button"
              className={look.canvas.design === design.id ? "overflow-hidden border-2 border-fg text-left" : "overflow-hidden border border-line text-left"}
              onClick={() => commit({ ...look, canvas: { ...look.canvas, design: design.id } }, design.id === "none" ? "Design cleared." : `${design.label} design on.`)}
            >
              <span
                className="block h-10"
                style={{
                  backgroundColor: look.colors.canvas,
                  backgroundImage: designImage(design.id, look.colors.accent),
                  backgroundSize: "36px",
                  backgroundRepeat: "repeat",
                }}
              />
              <span className="block px-1 py-0.5">{design.label}</span>
            </button>
          ))}
        </div>
        <h3 className="mb-1 font-medium">Canvas background</h3>
        <div className="mb-2 flex flex-wrap gap-1">
          {(["solid", "checker", "image"] as CanvasMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={look.canvas.mode === mode ? "h-8 border border-line bg-select px-2" : "h-8 border border-line px-2"}
              onClick={() => commit({ ...look, canvas: { ...look.canvas, mode } }, mode === "image" && !look.canvas.image ? "Choose a picture for the canvas." : `Canvas is ${mode}.`)}
            >
              {mode === "solid" ? "Solid" : mode === "checker" ? "Checker" : "Picture"}
            </button>
          ))}
        </div>
        <Slider label="Pattern size" value={(look.canvas.size - 8) / 56} minLabel={`${look.canvas.size}px`} onChange={(value) => commit({ ...look, canvas: { ...look.canvas, size: Math.round(8 + value * 56) } })} />
        <div className="mb-3 mt-2 flex flex-wrap items-center gap-2">
          <label className="h-8 cursor-pointer border border-line px-2 leading-8">
            Upload picture
            <input
              aria-label="Canvas picture"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > 900_000) {
                  setNote("Use a picture under 900 KB.");
                  live.status = "That picture is over 900 KB. Pick a smaller one.";
                  bump();
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  const image = typeof reader.result === "string" ? reader.result : "";
                  commit({ ...look, canvas: { ...look.canvas, mode: "image", image } }, "Canvas picture set.");
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
          <button type="button" className="h-8 border border-line px-2" onClick={() => commit({ ...look, canvas: { ...look.canvas, image: "", mode: look.canvas.mode === "image" ? "solid" : look.canvas.mode } }, "Canvas picture removed.")}>
            Clear picture
          </button>
        </div>
        <h3 className="mb-1 font-medium">Shape and type</h3>
        <Slider label="Corner radius" value={look.radius / 12} minLabel={`${look.radius}px`} onChange={(value) => commit({ ...look, radius: Math.round(value * 12) })} />
        <Slider label="Type size" value={(look.fontSize - 11) / 7} minLabel={`${look.fontSize}px`} onChange={(value) => commit({ ...look, fontSize: Math.round(11 + value * 7) })} />
        <button type="button" className="mt-3 h-8 border border-line px-2" onClick={() => commit(cloneAppearance(presetById("light").appearance), "Reset to Light.")}>
          Reset to Light
        </button>
        {note ? <p className="mt-2 text-muted">{note}</p> : null}
      </div>
    </div>
  );
}

function PresetGrid({ look, tone, onPick }: { look: Appearance; tone: "light" | "dark"; onPick: (preset: (typeof APPEARANCE_PRESETS)[number]) => void }) {
  return (
    <div className="mb-1 grid grid-cols-3 gap-1 sm:grid-cols-4">
      {APPEARANCE_PRESETS.filter((preset) => preset.tone === tone).map((preset) => {
        const on = (Object.keys(look.colors) as (keyof Appearance["colors"])[]).every((key) => look.colors[key] === preset.appearance.colors[key]);
        return (
          <button key={preset.id} type="button" className={on ? "overflow-hidden border-2 border-fg text-left" : "overflow-hidden border border-line text-left"} onClick={() => onPick(preset)}>
            <span className="block h-8" style={{ background: `linear-gradient(90deg, ${preset.appearance.colors.bg} 68%, ${preset.appearance.colors.accent} 68%)` }} />
            <span className="block px-1 py-0.5">{preset.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Slider({ label, value, onChange, minLabel, min = 0 }: { label: string; value: number; onChange: (value: number) => void; minLabel?: string; min?: number }) {
  const shown = minLabel ?? `${Math.round(value * 100)}%`;
  return (
    <label className="mb-1 block">
      <span className="flex justify-between">
        {label}
        <span className="text-muted">{shown}</span>
      </span>
      <input aria-label={label} type="range" min={min} max={1} step={0.01} value={Math.min(1, Math.max(min, value))} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}
