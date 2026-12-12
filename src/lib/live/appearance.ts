export type CanvasMode = "solid" | "checker" | "image";
export type DesignId = "none" | "hearts" | "stars" | "sparkles" | "flowers" | "diamonds" | "dots" | "stripes" | "waves" | "moons" | "plus" | "rings";

export const DESIGNS: { id: DesignId; label: string }[] = [
  { id: "none", label: "None" },
  { id: "hearts", label: "Hearts" },
  { id: "stars", label: "Stars" },
  { id: "sparkles", label: "Sparkles" },
  { id: "flowers", label: "Flowers" },
  { id: "diamonds", label: "Diamonds" },
  { id: "dots", label: "Dots" },
  { id: "stripes", label: "Stripes" },
  { id: "waves", label: "Waves" },
  { id: "moons", label: "Moons" },
  { id: "plus", label: "Plus" },
  { id: "rings", label: "Rings" },
];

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
    design: DesignId;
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
  canvas: { mode: "solid", size: 16, image: "", design: "none" },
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
  canvas: { mode: "solid", size: 16, image: "", design: "none" },
  radius: 2,
  fontSize: 12,
};

function paint(base: Appearance, colors: Partial<Appearance["colors"]>): Appearance {
  return { ...base, colors: { ...base.colors, ...colors } };
}

function mix(a: string, b: string, t: number) {
  const left = rgb(a);
  const right = rgb(b);
  return hex(left.map((channel, index) => channel + (right[index] - channel) * t) as [number, number, number]);
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex([r, g, b]: [number, number, number]) {
  const channel = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function lighter(id: string, label: string, accent: string, wash: string): ThemePreset {
  return {
    id,
    label,
    tone: "light",
    appearance: paint(LIGHT, {
      bg: mix(wash, "#ffffff", 0.28),
      chrome: mix(wash, "#ffffff", 0.5),
      panel: mix(wash, "#ffffff", 0.68),
      field: "#ffffff",
      canvas: mix(wash, "#ffffff", 0.08),
      checker: mix(wash, "#000000", 0.08),
      line: mix(wash, "#000000", 0.1),
      fg: mix("#1c140e", wash, 0.16),
      muted: mix("#5c4636", wash, 0.28),
      accent,
      accentSoft: mix(wash, "#ffffff", 0.42),
      select: mix(wash, "#ffffff", 0.22),
    }),
  };
}

function darker(id: string, label: string, accent: string, wash: string): ThemePreset {
  return {
    id,
    label,
    tone: "dark",
    appearance: paint(DARK, {
      bg: mix(wash, "#000000", 0.42),
      chrome: mix(wash, "#000000", 0.22),
      panel: mix(wash, "#000000", 0.3),
      field: mix(wash, "#000000", 0.5),
      canvas: wash,
      checker: mix(wash, "#000000", 0.22),
      line: mix(wash, "#ffffff", 0.16),
      fg: mix("#fff8f2", wash, 0.08),
      muted: mix(accent, "#ffffff", 0.28),
      accent,
      accentSoft: mix(wash, "#000000", 0.25),
      select: mix(wash, "#ffffff", 0.1),
    }),
  };
}

export type ThemePreset = { id: string; label: string; tone: "light" | "dark"; appearance: Appearance };

export const APPEARANCE_PRESETS: ThemePreset[] = [
  { id: "light", label: "Light", tone: "light", appearance: LIGHT },
  lighter("blush", "Blush", "#ff7aaa", "#ffe4f2"),
  lighter("rose", "Rose", "#e23b80", "#ffd0e4"),
  lighter("peach", "Peach", "#f08a3a", "#ffe0cc"),
  lighter("coral", "Coral", "#ef6a3c", "#ffd4c2"),
  lighter("honey", "Honey", "#e0b020", "#fff0c4"),
  lighter("gold", "Gold", "#d09000", "#ffe7a3"),
  lighter("sprout", "Sprout", "#7cbc28", "#e4f8c0"),
  lighter("lime", "Lime", "#5a9a10", "#d4f09a"),
  lighter("foam", "Foam", "#3ec8a0", "#d8fff2"),
  lighter("mint", "Mint", "#0e9a72", "#b8f0dc"),
  lighter("ice", "Ice", "#4aa8e8", "#e4f4ff"),
  lighter("sky", "Sky", "#1a8ad4", "#bfe4ff"),
  lighter("aqua", "Aqua", "#1498b4", "#c8f6ff"),
  lighter("lavender", "Lavender", "#b08ae0", "#f0e6ff"),
  lighter("lilac", "Lilac", "#8a5ad4", "#e4d4ff"),
  lighter("sand", "Sand", "#c48448", "#f3e2c8"),
  { id: "dark", label: "Dark", tone: "dark", appearance: DARK },
  darker("wine", "Wine", "#ff6a9a", "#3a1020"),
  darker("cherry", "Cherry", "#ff4d7a", "#4a2030"),
  darker("fuchsia", "Fuchsia", "#ff78d0", "#401028"),
  darker("magenta", "Magenta", "#ff4db8", "#501030"),
  darker("copper", "Copper", "#ff9a55", "#4a2414"),
  darker("ember", "Ember", "#ff8a2a", "#5a3014"),
  darker("amber", "Amber", "#ffc04a", "#3a2a08"),
  darker("olive", "Olive", "#b6d84a", "#243010"),
  darker("forest", "Forest", "#3dcc6a", "#102818"),
  darker("lagoon", "Lagoon", "#3ddec0", "#0e3028"),
  darker("ocean", "Ocean", "#2ec8e0", "#124050"),
  darker("abyss", "Abyss", "#4aa0ff", "#0c2848"),
  darker("indigo", "Indigo", "#7a8cff", "#28245a"),
  darker("night", "Night", "#9aa6ff", "#16142e"),
  darker("plum", "Plum", "#e070d0", "#301430"),
  darker("violet", "Violet", "#b07aff", "#3a2860"),
  darker("cocoa", "Cocoa", "#e0a070", "#3a2418"),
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
  root.dataset.design = next.canvas.design;
  root.style.setProperty("--checker-size", `${next.canvas.size}px`);
  root.style.setProperty("--canvas-image", next.canvas.image ? `url("${next.canvas.image}")` : "none");
  root.style.setProperty("--design-image", designImage(next.canvas.design, next.colors.accent));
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
      design: DESIGNS.some((item) => item.id === appearance.canvas?.design) ? appearance.canvas.design : "none",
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

export function designImage(id: string, color: string) {
  const shape = SHAPES[id as DesignId];
  if (!shape) return "none";
  const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : "#2f6ea8";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${shape.split("COLOR").join(fill)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function star(cx: number, cy: number, outer: number, inner: number) {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? outer : inner;
    points.push(`${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`);
  }
  return points.join(" ");
}

const SHAPES: Partial<Record<DesignId, string>> = {
  hearts: `<path fill="COLOR" d="M14 24c0-4.2 3.4-7.4 7.4-7.4 2.3 0 4.2 1 5.2 2.7 1-1.7 2.9-2.7 5.2-2.7 4 0 7.4 3.2 7.4 7.4 0 7.6-8.6 13-12.6 17.2C22.6 37 14 31.6 14 24z"/><path fill="COLOR" opacity=".5" d="M40 44c0-2.6 2-4.6 4.6-4.6 1.4 0 2.6.6 3.2 1.7.6-1.1 1.8-1.7 3.2-1.7 2.6 0 4.6 2 4.6 4.6 0 4.6-5.2 8-7.8 10.4C45.2 52 40 48.6 40 44z"/>`,
  stars: `<polygon fill="COLOR" points="${star(20, 20, 12, 5)}"/><polygon fill="COLOR" opacity=".5" points="${star(46, 46, 8, 3.2)}"/>`,
  sparkles: `<polygon fill="COLOR" points="${star(18, 18, 11, 2)}"/><polygon fill="COLOR" opacity=".55" points="${star(46, 42, 7, 1.4)}"/><polygon fill="COLOR" opacity=".35" points="${star(40, 16, 4, 0.8)}"/>`,
  flowers: `<g fill="COLOR"><circle cx="20" cy="14" r="5"/><circle cx="14" cy="22" r="5"/><circle cx="26" cy="22" r="5"/><circle cx="17" cy="30" r="5"/><circle cx="25" cy="30" r="5"/><circle cx="20" cy="22" r="3.5" opacity=".55"/></g><g fill="COLOR" opacity=".5"><circle cx="48" cy="42" r="3.4"/><circle cx="44" cy="47" r="3.4"/><circle cx="52" cy="47" r="3.4"/><circle cx="46" cy="52" r="3.4"/><circle cx="51" cy="52" r="3.4"/><circle cx="48" cy="48" r="2.4"/></g>`,
  diamonds: `<path fill="COLOR" d="M20 6 34 20 20 34 6 20z"/><path fill="COLOR" opacity=".5" d="M46 34 56 44 46 54 36 44z"/>`,
  dots: `<circle fill="COLOR" cx="16" cy="16" r="6"/><circle fill="COLOR" opacity=".45" cx="46" cy="46" r="4"/>`,
  stripes: `<path fill="COLOR" d="M0 0h10v64H0zM22 0h10v64H22zM44 0h10v64H44z" opacity=".85"/>`,
  waves: `<path fill="none" stroke="COLOR" stroke-width="3" d="M0 20c8 0 8-8 16-8s8 8 16 8 8-8 16-8 8 8 16 8"/><path fill="none" stroke="COLOR" stroke-width="3" opacity=".45" d="M0 44c8 0 8-8 16-8s8 8 16 8 8-8 16-8 8 8 16 8"/>`,
  moons: `<path fill="COLOR" d="M28 8a16 16 0 1 0 14 24 12 12 0 1 1-14-24z"/><path fill="COLOR" opacity=".45" d="M50 36a8 8 0 1 0 7 12 6 6 0 1 1-7-12z"/>`,
  plus: `<path fill="COLOR" d="M16 8h8v8h8v8h-8v8h-8v-8H8v-8h8z"/><path fill="COLOR" opacity=".5" d="M44 40h4v4h4v4h-4v4h-4v-4h-4v-4h4z"/>`,
  rings: `<circle fill="none" stroke="COLOR" stroke-width="3" cx="20" cy="20" r="10"/><circle fill="none" stroke="COLOR" stroke-width="2" opacity=".5" cx="46" cy="46" r="7"/>`,
};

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
