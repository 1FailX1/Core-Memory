// Colours arrive as free text ("red", "#5388e6", sometimes junk). Everything that draws goes
// through here so an invalid value falls back gracefully instead of rendering nothing.

/** Used for types that have no colour of their own, picked by type id so it stays stable. */
export const FALLBACK_PALETTE = [
  "#6366f1", "#14b8a6", "#f97316", "#ec4899", "#84cc16", "#06b6d4", "#a855f7", "#eab308",
];

/** Swatches offered in colour pickers. */
export const SWATCHES = [
  "#ef4444", "#f97316", "#f5a524", "#eab308", "#84cc16", "#10b981", "#14b8a6", "#06b6d4",
  "#3b82f6", "#6366f1", "#a855f7", "#ec4899", "#f43f5e", "#64748b", "#78716c", "#1f2937",
];

const validCache = new Map();

/** Returns the trimmed colour if the browser can paint it, otherwise null. */
export function validColor(value) {
  if (typeof value !== "string") return null;
  const color = value.trim();
  if (!color) return null;
  if (!validCache.has(color)) {
    const ok = typeof CSS !== "undefined" && CSS.supports ? CSS.supports("color", color) : true;
    validCache.set(color, ok ? color : null);
  }
  return validCache.get(color);
}

export function typeColor(type) {
  return validColor(type?.color) ?? FALLBACK_PALETTE[(type?.id ?? 0) % FALLBACK_PALETTE.length];
}

export function entryColor(entry, type) {
  return validColor(entry?.color) ?? typeColor(type);
}

let probe;
const rgbCache = new Map();

/** Any CSS colour → [r, g, b] (0–255). */
export function toRgb(color) {
  if (rgbCache.has(color)) return rgbCache.get(color);
  let rgb = [128, 128, 128];
  if (typeof document !== "undefined") {
    probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#808080";
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const data = probe.getImageData(0, 0, 1, 1).data;
    rgb = [data[0], data[1], data[2]];
  }
  rgbCache.set(color, rgb);
  return rgb;
}

/** Any CSS colour → "#rrggbb", for <input type="color">. */
export function toHex(color) {
  return "#" + toRgb(color).map((c) => c.toString(16).padStart(2, "0")).join("");
}

/** Black or white, whichever reads better on top of the given colour. */
export function readableOn(color) {
  const [r, g, b] = toRgb(color).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.42 ? "#16151a" : "#ffffff";
}

export function withAlpha(color, alpha) {
  const [r, g, b] = toRgb(color);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
