import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DAY } from "../lib/dates.js";
import { clampView, fitRange, isSettled, panBy, stepToward, zoomAround } from "./viewportMath.js";

/** Time constant of the easing toward the target view, in ms. */
const EASE_MS = 85;

/**
 * Owns the animated viewport. `view` is what is on screen right now; gestures move a target and
 * the view eases toward it frame by frame, so zoom, pan and fly-to all share one motion.
 */
export default function useViewport(width, bounds, initial) {
  const [view, setView] = useState(null);
  const current = useRef(null);
  const target = useRef(null);
  const frame = useRef(0);
  const lastTime = useRef(0);
  const env = useRef({ width, bounds });
  const lastWidth = useRef(0);

  useLayoutEffect(() => {
    env.current = { width, bounds };
  }, [width, bounds]);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, []);

  const run = useCallback(() => {
    if (frame.current) return;
    lastTime.current = performance.now();
    const tick = (now) => {
      const dt = Math.min(64, Math.max(1, now - lastTime.current));
      lastTime.current = now;
      let next = stepToward(current.current, target.current, 1 - Math.exp(-dt / EASE_MS));
      if (isSettled(next, target.current)) {
        next = target.current;
        frame.current = 0;
      } else {
        frame.current = requestAnimationFrame(tick);
      }
      current.current = next;
      setView(next);
    };
    frame.current = requestAnimationFrame(tick);
  }, []);

  /** Shows a view immediately (used while dragging, where the content must stick to the finger). */
  const jumpTo = useCallback(
    (next) => {
      stop();
      const clamped = clampView(next, env.current.width, env.current.bounds);
      current.current = clamped;
      target.current = clamped;
      setView(clamped);
    },
    [stop],
  );

  const animateTo = useCallback(
    (next) => {
      if (!current.current) return;
      target.current = clampView(next, env.current.width, env.current.bounds);
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        jumpTo(target.current);
      } else {
        run();
      }
    },
    [run, jumpTo],
  );

  const zoomAt = useCallback(
    (x, factor) => {
      if (!target.current) return;
      animateTo(zoomAround(target.current, x, factor, env.current.width, env.current.bounds));
    },
    [animateTo],
  );

  const panPixels = useCallback(
    (dx) => {
      if (!target.current) return;
      animateTo(panBy(target.current, dx, env.current.width, env.current.bounds));
    },
    [animateTo],
  );

  const flyTo = useCallback(
    (start, end, padding) => {
      animateTo(fitRange(start, end, env.current.width, env.current.bounds, padding));
    },
    [animateTo],
  );

  // First layout, and whenever the width or the data range changes: keep the centre where it is.
  useLayoutEffect(() => {
    if (width <= 0) return;
    if (!current.current) {
      const start = initial?.pxPerDay
        ? clampView(
            { t0: initial.center - (width * (DAY / initial.pxPerDay)) / 2, mpp: DAY / initial.pxPerDay },
            width,
            bounds,
          )
        : fitRange(bounds.start, bounds.end, width, bounds, 0.02);
      current.current = start;
      target.current = start;
      lastWidth.current = width;
      // The first view depends on the measured width, so it can only be set here.
      setView(start);
      return;
    }
    const prev = target.current;
    const prevWidth = lastWidth.current || width;
    lastWidth.current = width;
    const center = prev.t0 + (prevWidth * prev.mpp) / 2;
    const next = clampView({ t0: center - (width * prev.mpp) / 2, mpp: prev.mpp }, width, bounds);
    stop();
    current.current = next;
    target.current = next;
    setView(next);
    // `initial` is only read for the very first view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, bounds, stop]);

  useEffect(() => stop, [stop]);

  return { view, target, jumpTo, animateTo, zoomAt, panPixels, flyTo };
}
