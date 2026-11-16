import { DAY, YEAR, monthShort, weekdayShort, formatMonth } from "../lib/dates.js";

// Pure layout: given a viewport, decide which axis ticks, labels, clusters and lanes to draw.

// ---------- axis ticks ----------

// Every step is aligned so that coarser steps are subsets of finer ones (weeks are the 1st, 8th,
// 15th and 22nd of a month), which lets any finer step serve as minor ticks for a coarser one.
const STEPS = [
  { unit: "day", n: 1, ms: DAY },
  { unit: "day", n: 7, ms: 7.6 * DAY },
  { unit: "month", n: 1, ms: YEAR / 12 },
  { unit: "month", n: 3, ms: YEAR / 4 },
  { unit: "year", n: 1, ms: YEAR },
  { unit: "year", n: 2, ms: 2 * YEAR },
  { unit: "year", n: 5, ms: 5 * YEAR },
  { unit: "year", n: 10, ms: 10 * YEAR },
  { unit: "year", n: 25, ms: 25 * YEAR },
  { unit: "year", n: 50, ms: 50 * YEAR },
  { unit: "year", n: 100, ms: 100 * YEAR },
];

const MIN_LABEL_PX = 68;
const MIN_MINOR_PX = 9;

function* stepDates(step, from, to) {
  const start = new Date(from);
  if (step.unit === "year") {
    let y = Math.floor(start.getFullYear() / step.n) * step.n;
    for (; ; y += step.n) {
      const d = new Date(y, 0, 1);
      if (d.getTime() > to) return;
      yield d;
    }
  } else if (step.unit === "month") {
    let y = start.getFullYear();
    let m = Math.floor(start.getMonth() / step.n) * step.n;
    for (; ; m += step.n) {
      const d = new Date(y, m, 1);
      if (d.getTime() > to) return;
      yield d;
      if (m >= 12) {
        y += Math.floor(m / 12);
        m %= 12;
      }
    }
  } else if (step.n === 7) {
    let y = start.getFullYear();
    let m = start.getMonth();
    for (; ; m++) {
      for (const day of [1, 8, 15, 22]) {
        const d = new Date(y, m, day);
        if (d.getTime() > to) return;
        yield d;
      }
      if (m >= 11) {
        y += 1;
        m = -1;
      }
    }
  } else {
    for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); ; ) {
      if (d.getTime() > to) return;
      yield d;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
  }
}

function tickLabel(step, d, pxPerStep) {
  if (step.unit === "year") return { text: String(d.getFullYear()), strong: d.getFullYear() % (step.n * 5) === 0 && step.n < 5 };
  if (step.unit === "month") {
    return d.getMonth() === 0
      ? { text: String(d.getFullYear()), strong: true }
      : { text: monthShort(d), strong: false };
  }
  if (d.getDate() === 1) return { text: monthShort(d), strong: true };
  return {
    text: step.n === 1 && pxPerStep >= 84 ? `${weekdayShort(d)} ${d.getDate()}` : String(d.getDate()),
    strong: false,
  };
}

/**
 * Chooses tick density for the zoom level and returns what to draw:
 * major (labelled), minor (hairlines), the unit name and a context label for the left edge.
 */
export function buildTicks(view, width) {
  const from = view.t0;
  const to = view.t0 + width * view.mpp;

  const found = STEPS.findIndex((s) => s.ms / view.mpp >= MIN_LABEL_PX);
  const labelIndex = found === -1 ? STEPS.length - 1 : found;
  const step = STEPS[labelIndex];
  const pxPerStep = step.ms / view.mpp;

  const major = [];
  for (const d of stepDates(step, from - step.ms * 1.1, to)) {
    const t = d.getTime();
    major.push({ t, x: (t - view.t0) / view.mpp, ...tickLabel(step, d, pxPerStep) });
  }

  const minorStep = STEPS.slice(0, labelIndex).find((s) => s.ms / view.mpp >= MIN_MINOR_PX);
  const minor = [];
  if (minorStep) {
    const majorTimes = new Set(major.map((m) => m.t));
    for (const d of stepDates(minorStep, from - minorStep.ms * 1.1, to)) {
      const t = d.getTime();
      if (!majorTimes.has(t)) minor.push({ t, x: (t - view.t0) / view.mpp });
    }
  }

  let context = null;
  const left = new Date(Math.max(from, -8.6e15));
  if (step.unit === "day") context = formatMonth(left);
  else if (step.unit === "month") context = String(left.getFullYear());

  return { major, minor, unit: step.unit, step, pxPerStep, context };
}

// ---------- label measuring ----------

let measureCtx = null;
const widthCache = new Map();
export const LABEL_FONT = '500 13px "Inter", ui-sans-serif, system-ui, "Segoe UI", sans-serif';

/** Width of a label's text in pixels (cached; falls back to an estimate outside the browser). */
export function measureText(text, font = LABEL_FONT) {
  const key = font + "|" + text;
  let w = widthCache.get(key);
  if (w === undefined) {
    if (typeof document !== "undefined") {
      measureCtx ??= document.createElement("canvas").getContext("2d");
      measureCtx.font = font;
      w = measureCtx.measureText(text).width;
    } else {
      w = text.length * 7;
    }
    widthCache.set(key, w);
  }
  return w;
}

// ---------- moments: clusters + label lanes ----------

export const CLUSTER_RADIUS = 16;
export const MAX_LABEL_TEXT = 210;
const LABEL_PAD = 20; // horizontal padding inside the pill
const LABEL_GAP = 10; // free space required between neighbouring labels

/**
 * Lays out point entries for the current view.
 *
 * `points` must be sorted by time and carry { id, t, title, priority, hasImage }.
 * Markers closer together than a cluster radius merge into one bubble. Labels are then placed
 * most-important-first into the lowest free lane; whatever does not fit stays a bare marker and
 * gets its label back once the user zooms in.
 *
 * Returns { markers } where each marker is
 * { key, x, entries, lane (or -1), labelWidth, text, extra }.
 */
export function layoutMoments(points, view, width, { maxLanes, pinnedId = null, thumbWidth = 0 }) {
  const markers = [];
  let group = null;

  for (const p of points) {
    const x = (p.t - view.t0) / view.mpp;
    if (x < -MAX_LABEL_TEXT - 80 || x > width + 40) continue;
    if (group && x - group.firstX < CLUSTER_RADIUS) {
      group.entries.push(p);
      group.sumX += x;
    } else {
      group = { firstX: x, sumX: x, entries: [p] };
      markers.push(group);
    }
  }

  for (const m of markers) {
    m.x = m.sumX / m.entries.length;
    // The lead entry names the cluster: the pinned one if present, else the most important.
    let lead = m.entries[0];
    for (const e of m.entries) {
      if (e.id === pinnedId) {
        lead = e;
        break;
      }
      if (e.priority < lead.priority) lead = e;
    }
    m.lead = lead;
    m.key = m.entries.length === 1 ? `e${lead.id}` : `c${m.entries[0].id}`;
    m.priority = lead.id === pinnedId ? -Infinity : lead.priority;
    m.extra = m.entries.length - 1;
    m.text = lead.title;
    const textWidth = Math.min(measureText(lead.title), MAX_LABEL_TEXT);
    const extraWidth = m.extra ? measureText(`+${m.extra}`) + 14 : 0;
    m.labelWidth = Math.ceil(textWidth + LABEL_PAD + extraWidth + (lead.hasImage ? thumbWidth : 0));
    m.lane = -1;
  }

  const order = [...markers].sort((a, b) => a.priority - b.priority || a.lead.id - b.lead.id);
  const lanes = Array.from({ length: Math.max(0, maxLanes) }, () => []);

  for (const m of order) {
    const left = m.x - 6;
    const right = m.x + m.labelWidth + LABEL_GAP;
    if (right < 0 || left > width) continue;
    for (let lane = 0; lane < lanes.length; lane++) {
      const taken = lanes[lane];
      let free = true;
      for (let i = 0; i < taken.length; i++) {
        if (left < taken[i][1] && right > taken[i][0]) {
          free = false;
          break;
        }
      }
      if (free) {
        taken.push([left, right]);
        m.lane = lane;
        break;
      }
    }
  }

  return { markers };
}

// ---------- spans: stable lanes ----------

/**
 * Assigns each span the first lane where it does not overlap an earlier one. Lanes are decided
 * in time, not pixels, so bars never hop between rows while zooming.
 * Returns a Map(id → lane) and the lane count.
 */
export function assignSpanLanes(spans, gapMs = 0) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end || a.id - b.id);
  const laneEnds = [];
  const lanes = new Map();
  for (const s of sorted) {
    let lane = laneEnds.findIndex((end) => end + gapMs <= s.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = s.end;
    lanes.set(s.id, lane);
  }
  return { lanes, count: laneEnds.length };
}

/** First index in a time-sorted list whose `t` is >= the given time. */
export function lowerBound(sorted, t) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
