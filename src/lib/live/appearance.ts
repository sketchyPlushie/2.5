export type CanvasMode = "solid" | "checker" | "image";

export type Appearance = {
  colors: {
    bg: string;
    chrome: string;
    panel: string;
    field: string;
    canvas: string;
    checker: string;
    line: string;
    fg: string;
    muted: string;
    accent: string;
    accentSoft: string;
    select: string;
  };
  opacity: {
    chrome: number;
    panel: number;
    field: number;
    canvas: number;
  };
  canvas: {
    mode: CanvasMode;
    size: number;
    image: string;
  };
  radius: number;
  fontSize: number;
};

const LIGHT: Appearance = {
  colors: {
    bg: "#e8e8e8",
    chrome: "#f3f3f3",
    panel: "#f7f7f7",
    field: "#ffffff",
    canvas: "#d9d9d9",
    checker: "#cfcfcf",
    line: "#c8c8c8",
    fg: "#2a2a2a",
    muted: "#5c5c5c",
    accent: "#2f6ea8",
    accentSoft: "#e4eef8",
    select: "#dcdcdc",
  },
  opacity: { chrome: 1, panel: 1, field: 1, canvas: 1 },
  canvas: { mode: "solid", size: 16, image: "" },
  radius: 2,
  fontSize: 12,
};

const DARK: Appearance = {
  colors: {
    bg: "#1c1c1c",
    chrome: "#2a2a2a",
    panel: "#242424",
    field: "#1a1a1a",
    canvas: "#3a3a3a",
    checker: "#2e2e2e",
    line: "#4a4a4a",
    fg: "#f2f2f2",
    muted: "#a8a8a8",
    accent: "#7eb6e6",
    accentSoft: "#24384c",
    select: "#3a3a3a",
  },
  opacity: { chrome: 1, panel: 1, field: 1, canvas: 1 },
  canvas: { mode: "solid", size: 16, image: "" },
  radius: 2,
  fontSize: 12,
};

export const APPEARANCE_PRESETS: { id: string; label: string; appearance: Appearance }[] = [
  { id: "light", label: "Light", appearance: LIGHT },
  { id: "dark", label: "Dark", appearance: DARK },
  {
    id: "ink",
    label: "Ink",
    appearance: {
      ...DARK,
      colors: { ...DARK.colors, bg: "#101014", chrome: "#18181e", panel: "#14141a", field: "#0e0e12", canvas: "#1a1a22", checker: "#121218", line: "#34343e", fg: "#f4f4f8", muted: "#9a9aaa", accent: "#8eb4ff", accentSoft: "#1c2740", select: "#2a2a36" },
    },
  },
  {
    id: "sea",
    label: "Sea",
    appearance: {
      ...LIGHT,
      colors: { ...LIGHT.colors, bg: "#d5e2e4", chrome: "#e7f1f2", panel: "#f3f8f8", field: "#ffffff", canvas: "#c5d5d8", checker: "#b7c9cc", line: "#b7c9cc", fg: "#1c3338", muted: "#4d6a70", accent: "#1f7a86", accentSoft: "#d7eef1", select: "#d0e4e6" },
    },
  },
  {
    id: "paper",
    label: "Paper",
    appearance: {
      ...LIGHT,
      colors: { ...LIGHT.colors, bg: "#efe6d6", chrome: "#f7f1e6", panel: "#fbf7f0", field: "#fffdf8", canvas: "#e6dcc8", checker: "#ddd2bc", line: "#d9cdb8", fg: "#3a2e22", muted: "#7a6856", accent: "#9a5b2f", accentSoft: "#f3e4d4", select: "#eadfcb" },
    },
  },
  {
    id: "dusk",
    label: "Dusk",
    appearance: {
      ...DARK,
      colors: { ...DARK.colors, bg: "#241c28", chrome: "#322636", panel: "#2c2230", field: "#1e1722", canvas: "#3a2c40", checker: "#2a2030", line: "#54425a", fg: "#f6eef8", muted: "#c2a8c8", accent: "#e39ad4", accentSoft: "#3d2a40", select: "#46344c" },
    },
  },
];

const KEY = "forma-appearance";
const BOOK = "forma-theme-book";

export function cloneAppearance(appearance: Appearance): Appearance {
  return JSON.parse(JSON.stringify(appearance)) as Appearance;
}

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      return cloneAppearance(localStorage.getItem("forma-theme") === "dark" ? DARK : LIGHT);
    }
    const parsed = JSON.parse(raw) as Appearance;
    return normalize(parsed);
  } catch {
    return cloneAppearance(LIGHT);
  }
}

export function saveAppearance(appearance: Appearance) {
  const next = normalize(appearance);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    const slim = cloneAppearance(next);
    slim.canvas.image = "";
    localStorage.setItem(KEY, JSON.stringify(slim));
    return "The picture was too large to store. Colors were saved without it.";
  }
  localStorage.setItem("forma-theme", luminance(next.colors.bg) < 0.4 ? "dark" : "light");
  return "";
}

export function applyAppearance(appearance: Appearance) {
  const next = normalize(appearance);
  const root = document.documentElement;
  const paint = (token: string, hex: string, alpha = 1) => {
    root.style.setProperty(token, rgba(hex, alpha));
  };
  paint("--color-bg", next.colors.bg, 1);
  paint("--color-chrome", next.colors.chrome, next.opacity.chrome);
  paint("--color-panel", next.colors.panel, next.opacity.panel);
  paint("--color-field", next.colors.field, next.opacity.field);
  paint("--color-canvas", next.colors.canvas, next.opacity.canvas);
  paint("--color-checker", next.colors.checker, next.opacity.canvas);
  paint("--color-line", next.colors.line, 1);
  paint("--color-fg", next.colors.fg, 1);
  paint("--color-muted", next.colors.muted, 1);
  paint("--color-accent", next.colors.accent, 1);
  paint("--color-accent-soft", next.colors.accentSoft, 1);
  paint("--color-select", next.colors.select, 1);
  root.style.setProperty("--radius", `${next.radius}px`);
  root.style.fontSize = `${next.fontSize}px`;
  root.dataset.theme = luminance(next.colors.bg) < 0.4 ? "dark" : "light";
  root.dataset.canvas = next.canvas.mode;
  root.style.setProperty("--checker-size", `${next.canvas.size}px`);
  root.style.setProperty("--canvas-image", next.canvas.image ? `url("${next.canvas.image}")` : "none");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next.colors.bg);
}

export type SavedTheme = { name: string; appearance: Appearance };

export function listThemes(): SavedTheme[] {
  try {
    const raw = localStorage.getItem(BOOK);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedTheme[];
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.name && item.appearance).slice(0, 16) : [];
  } catch {
    return [];
  }
}

export function rememberTheme(name: string, appearance: Appearance) {
  const title = name.trim().slice(0, 40) || "My theme";
  const book = listThemes().filter((item) => item.name !== title);
  book.unshift({ name: title, appearance: cloneAppearance(appearance) });
  try {
    localStorage.setItem(BOOK, JSON.stringify(book.slice(0, 16)));
    return "";
  } catch {
    const slim = book.slice(0, 16).map((item) => ({ ...item, appearance: { ...item.appearance, canvas: { ...item.appearance.canvas, image: "" } } }));
    localStorage.setItem(BOOK, JSON.stringify(slim));
    return "Saved the colors without the picture. It was too large for this browser.";
  }
}

export function forgetTheme(name: string) {
  localStorage.setItem(BOOK, JSON.stringify(listThemes().filter((item) => item.name !== name)));
}

export function presetById(id: string) {
  return APPEARANCE_PRESETS.find((item) => item.id === id) ?? APPEARANCE_PRESETS[0];
}

function normalize(appearance: Appearance): Appearance {
  const base = cloneAppearance(LIGHT);
  const colors = { ...base.colors, ...(appearance.colors ?? {}) };
  for (const key of Object.keys(colors) as (keyof Appearance["colors"])[]) {
    colors[key] = cleanHex(colors[key], base.colors[key]);
  }
  const opacity = { ...base.opacity, ...(appearance.opacity ?? {}) };
  for (const key of Object.keys(opacity) as (keyof Appearance["opacity"])[]) {
    opacity[key] = clamp(Number(opacity[key]), 0.15, 1);
  }
  const mode = appearance.canvas?.mode;
  return {
    colors,
    opacity,
    canvas: {
      mode: mode === "checker" || mode === "image" ? mode : "solid",
      size: Math.round(clamp(Number(appearance.canvas?.size) || 16, 8, 64)),
      image: typeof appearance.canvas?.image === "string" && appearance.canvas.image.startsWith("data:image/") ? appearance.canvas.image : "",
    },
    radius: Math.round(clamp(Number(appearance.radius) || 0, 0, 12)),
    fontSize: Math.round(clamp(Number(appearance.fontSize) || 12, 11, 18)),
  };
}

function cleanHex(value: string, fallback: string) {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return fallback;
  if (match[1].length === 3) {
    return `#${match[1]
      .split("")
      .map((char) => char + char)
      .join("")
      .toLowerCase()}`;
  }
  return `#${match[1].toLowerCase()}`;
}

function rgba(hex: string, alpha: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})`;
}

function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}
