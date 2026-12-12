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

function paint(base: Appearance, colors: Partial<Appearance["colors"]>): Appearance {
  return { ...base, colors: { ...base.colors, ...colors } };
}

export const APPEARANCE_PRESETS: { id: string; label: string; appearance: Appearance }[] = [
  { id: "light", label: "Light", appearance: LIGHT },
  { id: "dark", label: "Dark", appearance: DARK },
  { id: "rose", label: "Rose", appearance: paint(LIGHT, { bg: "#ffe4ef", chrome: "#fff0f6", panel: "#fff7fb", field: "#ffffff", canvas: "#ffd0e4", checker: "#f7b8d4", line: "#f0b4ce", fg: "#5a2040", muted: "#9a5070", accent: "#e23b80", accentSoft: "#ffd0e4", select: "#ffd6e6" }) },
  { id: "coral", label: "Coral", appearance: paint(LIGHT, { bg: "#ffe8dc", chrome: "#fff3ec", panel: "#fff8f4", field: "#ffffff", canvas: "#ffd4c2", checker: "#f5c2ad", line: "#f0c0aa", fg: "#5c2a1a", muted: "#a06850", accent: "#ef6a3c", accentSoft: "#ffd8c8", select: "#ffd8c8" }) },
  { id: "gold", label: "Gold", appearance: paint(LIGHT, { bg: "#fff3cc", chrome: "#fff8e4", panel: "#fffbeb", field: "#ffffff", canvas: "#ffe7a3", checker: "#f5d98a", line: "#ead08a", fg: "#4a3808", muted: "#8a7030", accent: "#e0a000", accentSoft: "#ffe9b0", select: "#ffe3a0" }) },
  { id: "lime", label: "Lime", appearance: paint(LIGHT, { bg: "#e7f8c8", chrome: "#f3fce4", panel: "#f8feef", field: "#ffffff", canvas: "#d4f09a", checker: "#c4e484", line: "#c6e08a", fg: "#2a4a10", muted: "#5a7830", accent: "#6aaa18", accentSoft: "#e0f6b8", select: "#d8f0a8" }) },
  { id: "mint", label: "Mint", appearance: paint(LIGHT, { bg: "#d8f8ee", chrome: "#eafaf4", panel: "#f4fdf9", field: "#ffffff", canvas: "#b8f0dc", checker: "#a4e6cc", line: "#b0e4d0", fg: "#0e3d32", muted: "#3d7a68", accent: "#12a07a", accentSoft: "#c8f6e6", select: "#c4f0e0" }) },
  { id: "sky", label: "Sky", appearance: paint(LIGHT, { bg: "#d9f0ff", chrome: "#eaf7ff", panel: "#f4fbff", field: "#ffffff", canvas: "#bfe4ff", checker: "#aad8f8", line: "#b5d8f0", fg: "#12324a", muted: "#4a7090", accent: "#1a8ad4", accentSoft: "#cceaff", select: "#c8e6ff" }) },
  { id: "cherry", label: "Cherry", appearance: paint(DARK, { bg: "#2a1016", chrome: "#3a1620", panel: "#32141c", field: "#220c12", canvas: "#4a2030", checker: "#3a1824", line: "#6a3044", fg: "#ffe8ee", muted: "#e0a0b4", accent: "#ff4d7a", accentSoft: "#4a2030", select: "#4a2430" }) },
  { id: "violet", label: "Violet", appearance: paint(DARK, { bg: "#1c1430", chrome: "#2a1e44", panel: "#241838", field: "#160f28", canvas: "#3a2860", checker: "#2c1e48", line: "#54407a", fg: "#f3eaff", muted: "#c4b0e0", accent: "#b07aff", accentSoft: "#322050", select: "#3a2858" }) },
  { id: "ocean", label: "Ocean", appearance: paint(DARK, { bg: "#06202a", chrome: "#0c3040", panel: "#0a2834", field: "#061820", canvas: "#124050", checker: "#0c303c", line: "#1e6070", fg: "#e4f8ff", muted: "#8ec8d8", accent: "#2ec8e0", accentSoft: "#0e4050", select: "#145060" }) },
  { id: "magenta", label: "Magenta", appearance: paint(DARK, { bg: "#280818", chrome: "#3a1024", panel: "#320c1e", field: "#1c0610", canvas: "#501030", checker: "#3c0c24", line: "#702048", fg: "#ffe6f4", muted: "#e8a0c8", accent: "#ff4db8", accentSoft: "#4a1030", select: "#4a1834" }) },
  { id: "ember", label: "Ember", appearance: paint(DARK, { bg: "#2a1208", chrome: "#3c1c0c", panel: "#34180a", field: "#220e06", canvas: "#5a3014", checker: "#402010", line: "#7a4820", fg: "#fff0e0", muted: "#e8c0a0", accent: "#ff8a2a", accentSoft: "#4a2810", select: "#4a2c14" }) },
  { id: "indigo", label: "Indigo", appearance: paint(DARK, { bg: "#12102a", chrome: "#1c1840", panel: "#181434", field: "#0e0c20", canvas: "#28245a", checker: "#1c1844", line: "#3c3878", fg: "#eceaff", muted: "#b0ace0", accent: "#7a8cff", accentSoft: "#242058", select: "#2a2860" }) },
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
