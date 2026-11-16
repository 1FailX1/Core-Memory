import { useMemo, useRef } from "react";
import { YEAR } from "../lib/dates.js";

const BAR_W = 5;

/** The whole life at a glance: where memories cluster, and a draggable window for the current view. */
export default function Minimap({ entries, eras, bounds, view, width, height, today, onJump }) {
  const inner = width - 24;
  const span = bounds.end - bounds.start;
  const toX = (t) => ((t - bounds.start) / span) * inner;
  const dragOffset = useRef(null);

  const bars = useMemo(() => {
    const count = Math.max(1, Math.floor(inner / BAR_W));
    const buckets = new Array(count).fill(0);
    for (const e of entries) {
      if (e.isSpan) continue;
      const i = Math.floor(((e.t - bounds.start) / span) * count);
      if (i >= 0 && i < count) buckets[i]++;
    }
    const max = Math.max(1, ...buckets);
    return buckets.map((n) => (n ? 0.25 + (0.75 * Math.sqrt(n)) / Math.sqrt(max) : 0));
  }, [entries, bounds.start, span, inner]);

  const years = useMemo(() => {
    const totalYears = span / YEAR;
    const step = [1, 2, 5, 10, 20, 50, 100].find((s) => (inner / totalYears) * s >= 46) ?? 100;
    const out = [];
    const first = Math.ceil(new Date(bounds.start).getFullYear() / step) * step;
    for (let y = first; ; y += step) {
      const t = new Date(y, 0, 1).getTime();
      if (t > bounds.end) break;
      if (t >= bounds.start) out.push({ y, x: ((t - bounds.start) / span) * inner });
    }
    return out;
  }, [bounds.start, bounds.end, span, inner]);

  const windowLeft = Math.max(0, toX(view.t0));
  const windowRight = Math.min(inner, toX(view.t0 + width * view.mpp));
  const windowWidth = Math.max(6, windowRight - windowLeft);

  const centerOn = (x) => {
    const t = bounds.start + (x / inner) * span;
    onJump({ t0: t - (width * view.mpp) / 2, mpp: view.mpp });
  };

  const onPointerDown = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    e.currentTarget.setPointerCapture(e.pointerId);
    const windowCenter = windowLeft + windowWidth / 2;
    // Grabbing the window keeps its offset; clicking elsewhere brings the window to the pointer.
    dragOffset.current = x >= windowLeft && x <= windowLeft + windowWidth ? x - windowCenter : 0;
    centerOn(x - dragOffset.current);
  };
  const onPointerMove = (e) => {
    if (dragOffset.current === null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    centerOn(e.clientX - rect.left - dragOffset.current);
  };
  const release = () => {
    dragOffset.current = null;
  };

  return (
    <div className="tl-minimap" data-no-drag style={{ height }}>
      <div
        className="tl-minimap-track"
        style={{ width: inner }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
      >
        {eras.map((e) => (
          <i
            key={e.id}
            className="tl-minimap-era"
            style={{ left: toX(e.start), width: Math.max(2, toX(e.end) - toX(e.start)), background: e.color }}
          />
        ))}
        {bars.map((h, i) =>
          h ? <i key={i} className="tl-minimap-bar" style={{ left: i * BAR_W, height: `${h * 58}%` }} /> : null,
        )}
        {years.map(({ y, x }) => (
          <span key={y} className="tl-minimap-year" style={{ left: x }}>
            {y}
          </span>
        ))}
        <i className="tl-minimap-today" style={{ left: toX(today) }} />
        <div className="tl-minimap-window" style={{ left: windowLeft, width: windowWidth }} />
      </div>
    </div>
  );
}
