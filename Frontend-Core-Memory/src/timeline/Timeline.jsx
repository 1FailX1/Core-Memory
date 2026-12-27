import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DAY, YEAR, addDays, ageAt, formatAge, formatDay, formatDuration, formatEntryDate, formatMonth,
  normalizeToPrecision, parseDay, startOfDay, toDayString, today,
} from "../lib/dates.js";
import { readableOn, withAlpha } from "../lib/colors.js";
import { imageUrl } from "../lib/api.js";
import { truncate } from "../lib/text.js";
import Icon from "../components/Icon.jsx";
import Shape from "../components/Shape.jsx";
import Minimap from "./Minimap.jsx";
import useViewport from "./useViewport.js";
import { assignSpanLanes, buildTicks, layoutMoments, lowerBound, measureText } from "./layout.js";
import { MIN_MPP, panBy, timeToX, xToTime, zoomAround } from "./viewportMath.js";

const TOP_PAD = 46;
const MINIMAP_H = 44;
const TICK_H = 26;
const AGE_H = 18;
const ERA_LANE_H = 30;
const PERIOD_LANE_H = 25;
const MAX_PERIOD_LANES = 6;
const DRAG_THRESHOLD = 5;
/** From this many pixels per day on, labels grow and show photo thumbnails. */
const DEEP_PX_PER_DAY = 5;
const BAR_FONT = '600 12px "Inter", ui-sans-serif, system-ui, "Segoe UI", sans-serif';

function rangeLabel(from, to) {
  const span = to - from;
  if (span > 3 * YEAR) return `${new Date(from).getFullYear()} – ${new Date(to).getFullYear()}`;
  if (span > 75 * DAY) return `${formatMonth(from)} – ${formatMonth(to)}`;
  return `${formatDay(from)} – ${formatDay(to)}`;
}

/** The entry as it would look if the current drag were dropped right now. */
function previewOf(entry, drag) {
  if (drag.handle === "start") {
    return { ...entry, start: Math.min(addDays(entry.start, drag.days).getTime(), entry.end - DAY) };
  }
  if (drag.handle === "end") {
    return { ...entry, end: Math.max(addDays(entry.end, drag.days).getTime(), entry.start + DAY) };
  }
  const start = addDays(entry.start, drag.days).getTime();
  const shift = start - entry.start;
  return { ...entry, start, end: entry.ongoing ? entry.end : entry.end + shift, t: entry.t + shift };
}

/** The API patch that makes a finished drag permanent, or null if nothing changed. */
function patchOf(entry, drag) {
  const start = parseDay(entry.dateStart);
  const end = parseDay(entry.dateEnd);
  const patch = {};
  if (drag.handle === "start") {
    let next = addDays(start, drag.days);
    if (end && next > end) next = end;
    patch.dateStart = toDayString(next);
  } else if (drag.handle === "end") {
    let next = addDays(end, drag.days);
    if (next < start) next = start;
    patch.dateEnd = toDayString(next);
  } else {
    patch.dateStart = toDayString(normalizeToPrecision(addDays(start, drag.days), entry.datePrecision));
    if (entry.isSpan && end) patch.dateEnd = toDayString(addDays(end, drag.days));
  }
  const changed = Object.keys(patch).some((k) => patch[k] !== entry[k]);
  return changed ? patch : null;
}

export default function Timeline({
  ref,
  entries,
  allEntries,
  birthDate,
  selectedId,
  onSelect,
  onCreate,
  onMove,
  initialView,
  onViewChange,
  hasFilters,
  preview,
}) {
  const stageRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState(null); // { key, id, x, y, cluster }
  const [drag, setDrag] = useState(null); // { id, handle, days }
  const [creating, setCreating] = useState(null); // { a, b } in ms
  const [clusterMenu, setClusterMenu] = useState(null); // { x, entries }
  const [grabbing, setGrabbing] = useState(false);

  // ---------- measured size ----------
  useLayoutEffect(() => {
    const el = stageRef.current;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;

  // ---------- time range of the whole life ----------
  const birthMs = useMemo(() => parseDay(birthDate)?.getTime() ?? null, [birthDate]);
  const [boundStart, boundEnd, nowMs] = useMemo(() => {
    const now = today().getTime() + DAY / 2;
    let start = Infinity;
    let end = now;
    for (const e of allEntries) {
      if (e.start < start) start = e.start;
      if (e.end > end) end = e.end;
    }
    if (birthMs !== null && birthMs < start) start = birthMs;
    if (!Number.isFinite(start)) start = now - 10 * YEAR;
    const pad = Math.max((end - start) * 0.04, 120 * DAY);
    return [start - pad, end + pad, now];
  }, [allEntries, birthMs]);
  const bounds = useMemo(() => ({ start: boundStart, end: boundEnd }), [boundStart, boundEnd]);

  const { view, target, jumpTo, animateTo, zoomAt, panPixels, flyTo } = useViewport(width, bounds, initialView);
  const viewRef = useRef(null);
  useLayoutEffect(() => {
    viewRef.current = view;
  }, [view]);

  // ---------- data prepared once per change, not per frame ----------
  const shown = useMemo(() => {
    if (!drag) return entries;
    return entries.map((e) => (e.id === drag.id ? previewOf(e, drag) : e));
  }, [entries, drag]);

  const { points, periods, eras, periodLanes, eraLanes, periodLaneOf, eraLaneOf } = useMemo(() => {
    const points = [];
    const periods = [];
    const eras = [];
    for (const e of shown) {
      if (e.kind === "era") eras.push(e);
      else if (e.kind === "period") periods.push(e);
      else points.push(e);
    }
    points.sort((a, b) => a.t - b.t || a.id - b.id);
    const p = assignSpanLanes(periods, 2 * DAY);
    const r = assignSpanLanes(eras);
    return {
      points, periods, eras,
      periodLanes: Math.min(p.count, MAX_PERIOD_LANES), eraLanes: r.count,
      periodLaneOf: p.lanes, eraLaneOf: r.lanes,
    };
  }, [shown]);

  // ---------- vertical geometry ----------
  const pxPerDay = view ? DAY / view.mpp : 0;
  const deep = pxPerDay >= DEEP_PX_PER_DAY;
  const geo = useMemo(() => {
    const eraH = Math.max(1, eraLanes) * ERA_LANE_H;
    const periodsH = periodLanes ? periodLanes * PERIOD_LANE_H + 8 : 0;
    const ageH = birthMs !== null ? AGE_H : 0;
    const axisTop = height - MINIMAP_H - 16 - periodsH - ageH - TICK_H - eraH;
    const markerY = axisTop - 11;
    const labelH = deep ? 42 : 24;
    const laneH = labelH + 6;
    const maxLanes = Math.max(1, Math.floor((markerY - 14 - TOP_PAD) / laneH));
    return {
      eraH, axisTop, markerY, labelH, laneH, maxLanes,
      tickTop: axisTop + eraH,
      ageTop: axisTop + eraH + TICK_H,
      periodTop: axisTop + eraH + TICK_H + ageH + 4,
    };
  }, [height, eraLanes, periodLanes, birthMs, deep]);

  // ---------- imperative API for the rest of the app ----------
  useImperativeHandle(
    ref,
    () => ({
      flyTo: (start, end, padding = 0.12) => flyTo(start, end, padding),
      flyToEntry: (entry) => {
        const v = target.current;
        if (!v) return;
        if (entry.isSpan) {
          flyTo(entry.start, entry.end, 0.3);
          return;
        }
        // Keep the current zoom when it is sensible, otherwise settle on a few months around it.
        const visible = Math.min(Math.max(width * v.mpp, 30 * DAY), 1.2 * YEAR);
        flyTo(entry.t - visible / 2, entry.t + visible / 2, 0);
      },
      goToday: () => {
        const v = target.current;
        if (v) animateTo({ t0: nowMs - (width * v.mpp) / 2, mpp: v.mpp });
      },
      fitAll: () => flyTo(bounds.start, bounds.end, 0.02),
      zoomBy: (factor) => zoomAt(width / 2, factor),
      panByFraction: (fraction) => panPixels(-fraction * width),
    }),
    [flyTo, animateTo, zoomAt, panPixels, target, width, bounds, nowMs],
  );

  // Report the settled view (for the URL) without spamming during animation.
  useEffect(() => {
    if (!view || !onViewChange || width <= 0) return;
    const id = setTimeout(() => {
      onViewChange({ center: view.t0 + (width * view.mpp) / 2, pxPerDay: DAY / view.mpp });
    }, 250);
    return () => clearTimeout(id);
  }, [view, width, onViewChange]);

  // ---------- cursor hairline (direct DOM writes; it moves far too often for React state) ----------
  const gesture = useRef(null); // the pointer gesture in progress, if any
  const hairRef = useRef(null);
  const hairLabelRef = useRef(null);
  const pointerX = useRef(null);
  const paintHairline = useCallback((x, text) => {
    const line = hairRef.current;
    if (!line) return;
    if (x === null) {
      line.style.opacity = "0";
      return;
    }
    line.style.opacity = "1";
    line.style.transform = `translate3d(${x}px,0,0)`;
    hairLabelRef.current.textContent = text;
    const flip = x > (stageRef.current?.clientWidth ?? 0) - 130;
    hairLabelRef.current.style.transform = flip ? "translateX(calc(-100% - 8px))" : "translateX(8px)";
  }, []);

  useEffect(() => {
    // Zooming changes the date under a resting cursor.
    if (view && pointerX.current !== null && !gesture.current) {
      paintHairline(pointerX.current, formatDay(xToTime(view, pointerX.current)));
    }
  }, [view, paintHairline]);

  // ---------- wheel: zoom toward the cursor, or pan ----------
  useEffect(() => {
    const el = stageRef.current;
    const onWheel = (e) => {
      if (e.target.closest("[data-scrollable]")) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      setClusterMenu(null);
      if (e.ctrlKey || e.metaKey) {
        zoomAt(e.clientX - rect.left, Math.exp(dy * 0.01)); // trackpad pinch
      } else if (e.shiftKey) {
        panPixels(-(dy || dx));
      } else if (Math.abs(dx) > Math.abs(dy)) {
        panPixels(-dx); // sideways swipe
      } else {
        zoomAt(e.clientX - rect.left, Math.exp(dy * 0.0017));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, panPixels]);

  // ---------- pointer gestures: pan, pinch, drag an entry, draw a period, click, double-click ----------
  const pointers = useRef(new Map());
  const lastTap = useRef({ time: 0, x: 0 });
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  const localX = (e) => e.clientX - stageRef.current.getBoundingClientRect().left;
  const localY = (e) => e.clientY - stageRef.current.getBoundingClientRect().top;

  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest("[data-no-drag]") || !viewRef.current) return;
    stageRef.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: localX(e), y: localY(e) });
    setClusterMenu(null);
    setHover(null);

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        mode: "pinch",
        startDist: Math.max(20, Math.abs(a.x - b.x)),
        startMid: (a.x + b.x) / 2,
        startView: viewRef.current,
      };
      return;
    }

    const x = localX(e);
    const hit = e.target.closest("[data-entry]");
    const base = { startX: x, startY: localY(e), moved: false, startView: viewRef.current };
    if (hit) {
      gesture.current = {
        ...base,
        mode: "entry",
        id: Number(hit.dataset.entry),
        handle: e.target.closest("[data-handle]")?.dataset.handle ?? "move",
        cluster: hit.dataset.cluster ? hit.dataset.cluster.split(",").map(Number) : null,
      };
    } else if (e.shiftKey) {
      gesture.current = { ...base, mode: "create", a: xToTime(viewRef.current, x) };
    } else {
      gesture.current = { ...base, mode: "pan", samples: [{ x, time: e.timeStamp }] };
      jumpTo(viewRef.current); // stop any running animation under the finger
    }
  };

  const onPointerMove = (e) => {
    const x = localX(e);
    const g = gesture.current;
    const v = viewRef.current;
    if (!v) return;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x, y: localY(e) });

    if (!g) {
      // Plain hover: hairline over empty space, tooltip over an entry.
      pointerX.current = e.pointerType === "mouse" ? x : null;
      const hit = e.target.closest?.("[data-entry]");
      if (hit && !e.target.closest("[data-no-drag]")) {
        paintHairline(null);
        const key = hit.dataset.key;
        setHover((h) =>
          h?.key === key
            ? h
            : {
                key,
                id: Number(hit.dataset.entry),
                cluster: hit.dataset.cluster ? hit.dataset.cluster.split(",").map(Number) : null,
                x,
                y: localY(e),
              },
        );
      } else {
        setHover(null);
        if (e.target.closest?.("[data-no-drag]") || pointerX.current === null) paintHairline(null);
        else paintHairline(x, formatDay(xToTime(v, x)));
      }
      return;
    }

    if (g.mode === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const dist = Math.max(20, Math.abs(a.x - b.x));
      const mid = (a.x + b.x) / 2;
      const zoomed = zoomAround(g.startView, g.startMid, g.startDist / dist, width, bounds);
      jumpTo(panBy(zoomed, mid - g.startMid, width, bounds));
      return;
    }

    const dx = x - g.startX;
    if (!g.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    if (!g.moved) {
      g.moved = true;
      setGrabbing(true);
    }

    if (g.mode === "pan") {
      jumpTo(panBy(g.startView, dx, width, bounds));
      g.samples.push({ x, time: e.timeStamp });
      if (g.samples.length > 6) g.samples.shift();
      paintHairline(null);
    } else if (g.mode === "create") {
      const b = xToTime(v, x);
      setCreating({ a: Math.min(g.a, b), b: Math.max(g.a, b) });
      paintHairline(x, `${formatDay(Math.min(g.a, b))} → ${formatDay(Math.max(g.a, b))}`);
    } else if (g.mode === "entry" && !g.cluster) {
      const entry = entryById.get(g.id);
      if (!entry) return;
      const days = Math.round((dx * v.mpp) / DAY);
      const next = { id: g.id, handle: g.handle, days };
      setDrag((d) => (d && d.days === days && d.id === g.id ? d : next));
      const preview = previewOf(entry, next);
      paintHairline(
        x,
        entry.isSpan
          ? `${formatDay(preview.start)} → ${entry.ongoing ? "present" : formatDay(preview.end - DAY)}`
          : formatDay(startOfDay(preview.start)),
      );
    }
  };

  const endGesture = (e, cancelled = false) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.mode === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    setGrabbing(false);
    const v = viewRef.current;
    const x = localX(e);

    if (g.mode === "pan") {
      if (g.moved && !cancelled && g.samples.length >= 2) {
        // Fling: carry on in the direction and speed of the last few moves.
        const first = g.samples[0];
        const last = g.samples[g.samples.length - 1];
        const dt = last.time - first.time;
        const velocity = dt > 0 && e.timeStamp - last.time < 60 ? (last.x - first.x) / dt : 0;
        if (Math.abs(velocity) > 0.25) panPixels(velocity * 280);
      }
    } else if (g.mode === "create") {
      const range = creating;
      setCreating(null);
      paintHairline(null);
      if (g.moved && !cancelled && range && (range.b - range.a) / v.mpp > 6) {
        onCreate({
          dateStart: toDayString(startOfDay(range.a)),
          dateEnd: toDayString(startOfDay(range.b)),
          span: true,
        });
      }
    } else if (g.mode === "entry") {
      const d = drag;
      setDrag(null);
      paintHairline(null);
      const entry = entryById.get(g.id);
      if (g.moved && !cancelled && d && entry) {
        const patch = patchOf(entry, d);
        if (patch) onMove(entry, patch);
      }
    }

    if (g.moved || cancelled) return;

    // ----- it was a click -----
    if (g.mode === "entry") {
      if (g.cluster) {
        const members = g.cluster.map((id) => entryById.get(id)).filter(Boolean);
        const from = Math.min(...members.map((m) => m.t));
        const to = Math.max(...members.map((m) => m.t));
        if (to - from < 2 * DAY || v.mpp <= MIN_MPP * 1.5) {
          setClusterMenu({ x, entries: members });
        } else {
          flyTo(from, to, 0.6);
        }
      } else {
        onSelect(g.id);
      }
      return;
    }
    const now = e.timeStamp;
    if (now - lastTap.current.time < 340 && Math.abs(x - lastTap.current.x) < 8) {
      lastTap.current.time = 0;
      onCreate({ dateStart: toDayString(startOfDay(xToTime(v, x))), span: false });
    } else {
      lastTap.current = { time: now, x };
      onSelect(null);
    }
  };

  const onPointerLeave = () => {
    pointerX.current = null;
    if (!gesture.current) {
      paintHairline(null);
      setHover(null);
    }
  };

  // ---------- render ----------
  const ready = view && width > 0 && height > 0;
  let body = null;

  if (ready) {
    const from = view.t0;
    const to = view.t0 + width * view.mpp;
    const X = (t) => Math.round(timeToX(view, t) * 10) / 10;
    const ticks = buildTicks(view, width);
    const todayX = X(nowMs);

    const first = lowerBound(points, xToTime(view, -320));
    const last = lowerBound(points, xToTime(view, width + 60));
    const { markers } = layoutMoments(points.slice(first, last), view, width, {
      maxLanes: geo.maxLanes,
      pinnedId: selectedId,
      thumbWidth: deep ? 40 : 0,
    });

    const visibleSpan = (e) => e.end > from && e.start < to;

    const renderBar = (e, top, h, className, lane) => {
      const x1 = X(e.start);
      const x2 = X(e.end);
      const left = Math.max(x1, -30);
      const right = Math.min(x2, width + 30);
      const w = Math.max(right - left, 3);
      const text = e.title;
      const textW = measureText(text, BAR_FONT);
      // Keep the title on screen while its bar runs off the left edge.
      const inset = Math.max(0, -left) + 9;
      const room = w - inset - 8;
      const active = e.id === selectedId;
      return (
        <div
          key={e.id}
          data-entry={e.id}
          data-key={`s${e.id}`}
          className={`${className} ${active ? "is-selected" : ""} ${e.ongoing ? "is-ongoing" : ""} ${drag?.id === e.id ? "is-dragging" : ""}`}
          style={{
            transform: `translate3d(${left}px,${top + lane * (h + 5)}px,0)`,
            width: w,
            height: h,
            "--c": e.color,
            "--on": readableOn(e.color),
            "--tint": withAlpha(e.color, 0.2),
          }}
        >
          {room > 22 && (
            <span className="tl-bar-text" style={{ marginLeft: inset, maxWidth: room }}>
              {text}
              {room > textW + 70 && e.kind === "era" && (
                <em>{formatDuration(e.start, e.end)}</em>
              )}
            </span>
          )}
          {w > 34 && <i data-handle="start" className="tl-handle tl-handle-start" />}
          {w > 34 && !e.ongoing && <i data-handle="end" className="tl-handle tl-handle-end" />}
        </div>
      );
    };

    const hovered = hover ? entryById.get(hover.id) : null;
    const hoveredCluster = hover?.cluster?.map((id) => entryById.get(id)).filter(Boolean);

    body = (
      <>
        {/* soft colour wash above each life chapter */}
        {eras.filter(visibleSpan).map((e) => {
          const left = Math.max(X(e.start), -2);
          const w = Math.min(X(e.end), width + 2) - left;
          return (
            <div
              key={`w${e.id}`}
              className="tl-wash"
              style={{ transform: `translate3d(${left}px,0,0)`, width: w, height: geo.axisTop, "--c": withAlpha(e.color, 0.13) }}
            />
          );
        })}

        {/* gridlines + tick labels */}
        {ticks.minor.map((m) => (
          <i key={`n${m.t}`} className="tl-tick-minor" style={{ transform: `translate3d(${Math.round(m.x)}px,${geo.tickTop}px,0)` }} />
        ))}
        {ticks.major.map((m) => (
          <div key={`m${m.t}`} className="tl-tick" style={{ transform: `translate3d(${Math.round(m.x)}px,0,0)` }}>
            <i className="tl-grid" style={{ height: geo.axisTop }} />
            <i className="tl-tick-major" style={{ top: geo.tickTop }} />
            <span className={m.strong ? "is-strong" : ""} style={{ top: geo.tickTop + 6 }}>
              {m.text}
            </span>
          </div>
        ))}

        {/* age at each birthday */}
        {birthMs !== null &&
          YEAR / view.mpp >= 34 &&
          (() => {
            const birth = new Date(birthMs);
            const out = [];
            for (let y = new Date(from).getFullYear() - 1; y <= new Date(to).getFullYear(); y++) {
              const age = y - birth.getFullYear();
              if (age < 0) continue;
              const t = new Date(y, birth.getMonth(), birth.getDate()).getTime();
              if (t < from - YEAR || t > to) continue;
              out.push(
                <span key={`a${y}`} className="tl-age" style={{ transform: `translate3d(${X(t)}px,${geo.ageTop}px,0)` }}>
                  {age === 0 ? "born" : `age ${age}`}
                </span>,
              );
            }
            return out;
          })()}

        {/* the future, and today */}
        {todayX < width && (
          <div className="tl-future" style={{ transform: `translate3d(${Math.max(todayX, 0)}px,0,0)`, height: geo.tickTop }} />
        )}
        {todayX > -40 && todayX < width + 40 && (
          <div className="tl-today" style={{ transform: `translate3d(${todayX}px,0,0)`, height: geo.tickTop }}>
            <span>Today</span>
          </div>
        )}

        {/* axis: life chapters, or a plain rail when there are none */}
        {eraLanes === 0 && <div className="tl-rail" style={{ top: geo.axisTop + ERA_LANE_H / 2 - 2 }} />}
        {eras.filter(visibleSpan).map((e) => renderBar(e, geo.axisTop, ERA_LANE_H - 5, "tl-era", eraLaneOf.get(e.id) ?? 0))}

        {/* periods */}
        {periods
          .filter((e) => visibleSpan(e) && (periodLaneOf.get(e.id) ?? 0) < MAX_PERIOD_LANES)
          .map((e) => renderBar(e, geo.periodTop, PERIOD_LANE_H - 5, "tl-period", periodLaneOf.get(e.id) ?? 0))}

        {/* fuzzy moments show the stretch of time they might have happened in */}
        {markers.map((m) =>
          m.entries.length === 1 && m.lead.datePrecision !== "day" && (m.lead.end - m.lead.start) / view.mpp >= 12 ? (
            <i
              key={`f${m.lead.id}`}
              className="tl-fuzzy"
              style={{
                transform: `translate3d(${X(m.lead.start)}px,${geo.markerY - 4}px,0)`,
                width: (m.lead.end - m.lead.start) / view.mpp,
                "--c": m.lead.color,
              }}
            />
          ) : null,
        )}

        {/* moments: marker on the axis, stem, label */}
        {markers.map((m) => {
          const lead = m.lead;
          const isCluster = m.entries.length > 1;
          const selected = m.entries.some((e) => e.id === selectedId);
          const labelBottom = geo.markerY - 14 - m.lane * geo.laneH;
          return (
            <div
              key={m.key}
              data-entry={lead.id}
              data-key={m.key}
              data-cluster={isCluster ? m.entries.map((e) => e.id).join(",") : undefined}
              className={`tl-moment ${selected ? "is-selected" : ""} ${hover?.key === m.key ? "is-hover" : ""} ${drag?.id === lead.id ? "is-dragging" : ""}`}
              style={{ transform: `translate3d(${Math.round(m.x * 10) / 10}px,0,0)`, "--c": lead.color, zIndex: selected ? 6 : m.lane >= 0 ? 4 : 3 }}
            >
              {m.lane >= 0 && (
                <i className="tl-stem" style={{ top: labelBottom, height: geo.markerY - 5 - labelBottom }} />
              )}
              {isCluster ? (
                <b className="tl-cluster" style={{ top: geo.markerY, color: readableOn(lead.color) }}>
                  {m.entries.length}
                </b>
              ) : (
                <span className="tl-dot" style={{ top: geo.markerY }}>
                  <Shape shape={lead.type.shape} color={lead.color} size={deep ? 17 : 15} />
                </span>
              )}
              {m.lane >= 0 && (
                <div
                  className="tl-label"
                  style={{ transform: `translate3d(0,${labelBottom - geo.labelH}px,0)`, height: geo.labelH, maxWidth: m.labelWidth + 2 }}
                >
                  {deep && lead.hasImage && <img src={imageUrl(lead.images[0])} alt="" draggable={false} loading="lazy" />}
                  <span>{m.text}</span>
                  {m.extra > 0 && <em>+{m.extra}</em>}
                </div>
              )}
            </div>
          );
        })}

        {/* shift-drag: a period being drawn */}
        {creating && (
          <div
            className="tl-creating"
            style={{
              transform: `translate3d(${X(creating.a)}px,0,0)`,
              width: Math.max(1, (creating.b - creating.a) / view.mpp),
              height: geo.tickTop,
            }}
          />
        )}

        {/* the day or period being added or edited in the side panel */}
        {preview &&
          (() => {
            const x1 = X(preview.start);
            const x2 = X(preview.end);
            const left = Math.max(x1, -4);
            const right = Math.min(x2, width + 4);
            const offLeft = x2 < 0;
            const offRight = x1 > width;
            const label = `${offLeft ? "← " : ""}${preview.label}${offRight ? " →" : ""}`;
            const pillX = offLeft ? 8 : offRight ? width - 8 : Math.min(Math.max((left + right) / 2, 8), width - 8);
            const pillShift = offLeft ? "0%" : offRight ? "-100%" : pillX <= 8 ? "0%" : pillX >= width - 8 ? "-100%" : "-50%";
            return (
              <>
                {!offLeft && !offRight && (
                  <div
                    className="tl-preview"
                    style={{
                      "--c": preview.color ?? "var(--accent)",
                      transform: `translate3d(${left}px,0,0)`,
                      width: Math.max(2, right - left),
                      height: geo.tickTop,
                    }}
                  />
                )}
                <span
                  className="tl-preview-label"
                  style={{ "--c": preview.color ?? "var(--accent)", transform: `translate3d(${pillX}px,0,0) translateX(${pillShift})` }}
                >
                  {label}
                </span>
              </>
            );
          })()}

        {/* hover card */}
        {hover && !drag && !clusterMenu && (hovered || hoveredCluster) && (
          <div
            className="tl-tooltip"
            style={{
              left: Math.min(Math.max(hover.x - 130, 10), Math.max(10, width - 290)),
              ...(hover.y > 190 ? { bottom: height - hover.y + 18 } : { top: hover.y + 22 }),
            }}
          >
            {hoveredCluster ? (
              <>
                <p className="tl-tooltip-kicker">{hoveredCluster.length} memories close together</p>
                <ul>
                  {hoveredCluster.slice(0, 6).map((e) => (
                    <li key={e.id}>
                      <Shape shape={e.type.shape} color={e.color} size={11} />
                      <span>{e.title}</span>
                    </li>
                  ))}
                </ul>
                <p className="tl-tooltip-hint">
                  {hoveredCluster.length > 6 ? `+${hoveredCluster.length - 6} more · ` : ""}Click to zoom in
                </p>
              </>
            ) : (
              <>
                {hovered.hasImage && <img src={imageUrl(hovered.images[0])} alt="" />}
                <p className="tl-tooltip-kicker">
                  <Shape shape={hovered.type.shape} color={hovered.color} size={11} />
                  {hovered.type.name}
                </p>
                <p className="tl-tooltip-title">{hovered.title}</p>
                <p className="tl-tooltip-date">
                  {formatEntryDate(hovered)}
                  {birthMs !== null && ageAt(birthMs, hovered.start) && ` · ${formatAge(ageAt(birthMs, hovered.start))}`}
                </p>
                {hovered.snippet && <p className="tl-tooltip-text">{truncate(hovered.snippet, 150)}</p>}
              </>
            )}
          </div>
        )}

        {/* memories that share a spot and cannot be zoomed apart */}
        {clusterMenu && (
          <div
            className="tl-cluster-menu"
            data-no-drag
            data-scrollable
            style={{ left: Math.min(Math.max(clusterMenu.x - 120, 10), Math.max(10, width - 260)), bottom: height - geo.markerY + 16 }}
          >
            {clusterMenu.entries.map((e) => (
              <button
                key={e.id}
                onClick={() => {
                  setClusterMenu(null);
                  onSelect(e.id);
                }}
              >
                <Shape shape={e.type.shape} color={e.color} size={12} />
                <span>{e.title}</span>
                <small>{formatDay(e.start)}</small>
              </button>
            ))}
          </div>
        )}

        <div className="tl-range">{rangeLabel(from, to)}</div>
      </>
    );
  }

  return (
    <div
      ref={stageRef}
      className={`tl-stage ${grabbing ? "is-grabbing" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endGesture(e)}
      onPointerCancel={(e) => endGesture(e, true)}
      onPointerLeave={onPointerLeave}
      role="application"
      aria-label="Timeline of memories. Scroll to zoom, drag to pan, double-click to add a memory."
    >
      {body}

      <div ref={hairRef} className="tl-hairline" style={{ height: geo.tickTop, opacity: 0 }}>
        <span ref={hairLabelRef} style={{ top: Math.max(geo.tickTop - 26, 0) }} />
      </div>

      <div className="tl-controls" data-no-drag>
        <button onClick={() => zoomAt(width / 2, 1.7)} title="Zoom out  (−)" aria-label="Zoom out">
          <Icon name="zoomOut" size={16} />
        </button>
        <button onClick={() => zoomAt(width / 2, 1 / 1.7)} title="Zoom in  (+)" aria-label="Zoom in">
          <Icon name="zoomIn" size={16} />
        </button>
        <span className="tl-controls-sep" />
        <button onClick={() => flyTo(bounds.start, bounds.end, 0.02)} title="Show everything  (0)">
          <Icon name="fit" size={16} />
          <span>All</span>
        </button>
        <button
          onClick={() => {
            const v = target.current;
            if (v) animateTo({ t0: nowMs - (width * v.mpp) / 2, mpp: v.mpp });
          }}
          title="Go to today  (T)"
        >
          <span>Today</span>
        </button>
      </div>

      {ready && allEntries.length === 0 && (
        <div className="tl-empty">
          <Icon name="sparkle" size={22} />
          <p>Your timeline is empty.</p>
          <small>Double-click anywhere on it to place your first memory.</small>
        </div>
      )}
      {ready && allEntries.length > 0 && entries.length === 0 && hasFilters && (
        <div className="tl-empty">
          <Icon name="filter" size={22} />
          <p>No memories match the current filters.</p>
        </div>
      )}

      {ready && (
        <Minimap
          entries={entries}
          eras={eras}
          bounds={bounds}
          view={view}
          width={width}
          height={MINIMAP_H}
          today={nowMs}
          onJump={jumpTo}
        />
      )}
    </div>
  );
}
