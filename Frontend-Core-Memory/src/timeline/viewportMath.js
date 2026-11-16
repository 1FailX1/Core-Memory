import { DAY } from "../lib/dates.js";

// A viewport is { t0, mpp }: the time (ms) at the left edge and milliseconds per pixel.
// Everything about zooming and panning is a pure function of that pair.

/** Deepest zoom: one day is this many pixels wide. */
export const MAX_PX_PER_DAY = 180;
export const MIN_MPP = DAY / MAX_PX_PER_DAY;

export const timeToX = (view, t) => (t - view.t0) / view.mpp;
export const xToTime = (view, x) => view.t0 + x * view.mpp;

/** Widest zoom: the whole range plus a margin fits the width. */
export function maxMpp(bounds, width) {
  return Math.max(MIN_MPP * 2, ((bounds.end - bounds.start) * 1.25) / Math.max(width, 1));
}

/** Keeps the zoom within limits and the centre of the screen inside the data range. */
export function clampView(view, width, bounds) {
  const mpp = Math.min(Math.max(view.mpp, MIN_MPP), maxMpp(bounds, width));
  const half = (width * mpp) / 2;
  const center = Math.min(Math.max(view.t0 + half, bounds.start), bounds.end);
  return { t0: center - half, mpp };
}

/**
 * Zooms by `factor` (>1 zooms out) while the moment under pixel `x` stays under pixel `x`.
 * This is what makes zooming follow the cursor.
 */
export function zoomAround(view, x, factor, width, bounds) {
  const anchor = xToTime(view, x);
  const mpp = Math.min(Math.max(view.mpp * factor, MIN_MPP), maxMpp(bounds, width));
  return clampView({ t0: anchor - x * mpp, mpp }, width, bounds);
}

export function panBy(view, dxPixels, width, bounds) {
  return clampView({ t0: view.t0 - dxPixels * view.mpp, mpp: view.mpp }, width, bounds);
}

/** A view showing [start, end] with breathing room on both sides. */
export function fitRange(start, end, width, bounds, padding = 0.12) {
  const span = Math.max(end - start, DAY);
  const mpp = (span * (1 + padding * 2)) / Math.max(width, 1);
  const clampedMpp = Math.min(Math.max(mpp, MIN_MPP), maxMpp(bounds, width));
  const center = (start + end) / 2;
  return clampView({ t0: center - (width * clampedMpp) / 2, mpp: clampedMpp }, width, bounds);
}

/**
 * Moves `current` a fraction of the way to `target`. Both members are interpolated linearly with
 * the same fraction, which keeps any anchor that holds for both ends fixed for the whole animation.
 */
export function stepToward(current, target, fraction) {
  return {
    t0: current.t0 + (target.t0 - current.t0) * fraction,
    mpp: current.mpp + (target.mpp - current.mpp) * fraction,
  };
}

export function isSettled(current, target) {
  return (
    Math.abs(current.mpp - target.mpp) < target.mpp * 0.0005 &&
    Math.abs(current.t0 - target.t0) < target.mpp * 0.25
  );
}
