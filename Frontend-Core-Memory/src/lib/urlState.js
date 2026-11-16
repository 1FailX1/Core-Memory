import { DAY, parseDay, toDayString } from "./dates.js";

// The view, filters, selection and timeline position live in the URL hash, so a reload or a
// bookmark brings you back to exactly the same spot.

const VIEWS = ["timeline", "list", "insights"];
const csv = (set) => [...set].join(",");
const ids = (text) => new Set((text || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0));
const words = (text) => new Set((text || "").split(",").map((s) => s.trim()).filter(Boolean));

export function readUrlState() {
  const p = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const center = parseDay(p.get("at"));
  const pxPerDay = Number(p.get("z"));
  return {
    view: VIEWS.includes(p.get("view")) ? p.get("view") : "timeline",
    selectedId: Number(p.get("m")) || null,
    filters: { hiddenTypes: ids(p.get("hide")), tags: words(p.get("tags")), people: words(p.get("people")) },
    timeline: center && pxPerDay > 0 ? { center: center.getTime() + DAY / 2, pxPerDay } : null,
  };
}

export function writeUrlState({ view, selectedId, filters, timeline }) {
  const p = new URLSearchParams();
  if (view !== "timeline") p.set("view", view);
  if (selectedId) p.set("m", selectedId);
  if (filters.hiddenTypes.size) p.set("hide", csv(filters.hiddenTypes));
  if (filters.tags.size) p.set("tags", csv(filters.tags));
  if (filters.people.size) p.set("people", csv(filters.people));
  if (timeline) {
    p.set("at", toDayString(timeline.center));
    p.set("z", Number(timeline.pxPerDay.toPrecision(3)));
  }
  const hash = p.toString();
  const url = window.location.pathname + window.location.search + (hash ? "#" + hash : "");
  window.history.replaceState(null, "", url);
}
