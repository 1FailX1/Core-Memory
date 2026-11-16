import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAY, parseDay, toDayString, normalizeToPrecision, spanEnd, parseJump, ageAt, formatFuzzy,
} from "../src/lib/dates.js";
import { fuzzyScore, fold, searchEntries } from "../src/lib/fuzzy.js";
import {
  zoomAround, clampView, xToTime, timeToX, fitRange, stepToward, panBy, MIN_MPP, maxMpp,
} from "../src/timeline/viewportMath.js";
import { buildTicks, layoutMoments, assignSpanLanes, lowerBound } from "../src/timeline/layout.js";

const ms = (s) => parseDay(s).getTime();
const bounds = { start: ms("2006-01-01"), end: ms("2027-01-01") };

test("day strings round-trip without shifting a day", () => {
  for (const s of ["2025-08-20", "2012-01-01", "2024-02-29", "2026-12-31", "2019-03-31"]) {
    assert.equal(toDayString(parseDay(s)), s);
  }
  assert.equal(parseDay("2023-02-30"), null);
  assert.equal(parseDay("nope"), null);
  // A full ISO timestamp is read as its calendar date, not converted through UTC.
  assert.equal(toDayString(parseDay("2025-08-20T00:00:00+02:00")), "2025-08-20");
});

test("fuzzy precision snaps and spans", () => {
  const d = parseDay("2019-01-20");
  assert.equal(toDayString(normalizeToPrecision(d, "month")), "2019-01-01");
  assert.equal(toDayString(normalizeToPrecision(d, "year")), "2019-01-01");
  assert.equal(toDayString(normalizeToPrecision(d, "season")), "2018-12-01", "January belongs to the previous winter");
  assert.equal(toDayString(normalizeToPrecision(parseDay("2019-07-15"), "season")), "2019-06-01");
  assert.equal(toDayString(spanEnd(parseDay("2018-12-01"), "season")), "2019-03-01");
  assert.equal(toDayString(spanEnd(parseDay("2019-12-01"), "month")), "2020-01-01");
  assert.equal(formatFuzzy(parseDay("2018-12-01"), "season"), "Winter 2018/19");
  assert.equal(formatFuzzy(parseDay("2011-01-01"), "year"), "2011");
});

test("jump parser understands the ways people type dates", () => {
  const j = (s) => {
    const r = parseJump(s);
    return r && [toDayString(r.start), toDayString(r.end), r.precision];
  };
  assert.deepEqual(j("2014"), ["2014-01-01", "2015-01-01", "year"]);
  assert.deepEqual(j("mar 2019"), ["2019-03-01", "2019-04-01", "month"]);
  assert.deepEqual(j("März 2019"), ["2019-03-01", "2019-04-01", "month"]);
  assert.deepEqual(j("2019-03"), ["2019-03-01", "2019-04-01", "month"]);
  assert.deepEqual(j("3.2019"), ["2019-03-01", "2019-04-01", "month"]);
  assert.deepEqual(j("summer 2019"), ["2019-06-01", "2019-09-01", "season"]);
  assert.deepEqual(j("2019 sommer"), ["2019-06-01", "2019-09-01", "season"]);
  assert.deepEqual(j("14.3.2019"), ["2019-03-14", "2019-03-15", "day"]);
  assert.deepEqual(j("2019-03-14"), ["2019-03-14", "2019-03-15", "day"]);
  assert.deepEqual(j("14 march 2019"), ["2019-03-14", "2019-03-15", "day"]);
  assert.deepEqual(j("March 14th, 2019"), ["2019-03-14", "2019-03-15", "day"]);
  for (const junk of ["", "hello", "31.2.2019", "13/2019", "bench 110kg", "99"]) assert.equal(j(junk), null, junk);
});

test("age", () => {
  const birth = parseDay("2006-04-09");
  assert.deepEqual(ageAt(birth, parseDay("2023-04-08")), { years: 16, months: 11 });
  assert.deepEqual(ageAt(birth, parseDay("2023-04-09")), { years: 17, months: 0 });
  assert.equal(ageAt(birth, parseDay("2005-01-01")), null);
});

test("fuzzy search", () => {
  const f = (t) => [[fold(t), 1]];
  assert.ok(fuzzyScore("fuhrer", f("Führerschein geschafft")) > 0, "diacritics are folded");
  assert.ok(fuzzyScore("bench 110", f("110kg Bench")) > 0, "tokens match in any order");
  assert.ok(fuzzyScore("frsch", f("Führerschein")) > 0, "subsequence");
  assert.equal(fuzzyScore("xyz", f("Führerschein")), -1);
  assert.equal(fuzzyScore("bench squat", f("110kg Bench")), -1, "every token must match");
  assert.ok(fuzzyScore("gig", f("Gig night")) > fuzzyScore("gig", f("Tanz Gig mit Anna")), "earlier matches rank higher");

  const entries = [
    { id: 1, start: 1, searchFields: [[fold("Tanz Gig mit Anna"), 3], [fold("dancing all night"), 1]] },
    { id: 2, start: 2, searchFields: [[fold("Anna Loft Date"), 3], ["", 1]] },
    { id: 3, start: 3, searchFields: [[fold("Bench"), 3], [fold("with anna spotting"), 1]] },
  ];
  assert.deepEqual(searchEntries(entries, "anna").map((e) => e.id), [2, 1, 3], "title hits beat description hits");
});

test("zooming keeps the moment under the cursor exactly where it is", () => {
  const width = 1400;
  let view = fitRange(bounds.start, bounds.end, width, bounds);
  for (const x of [0, 137, 700, 1399]) {
    const before = xToTime(view, x);
    const zoomed = zoomAround(view, x, 0.5, width, bounds);
    assert.ok(Math.abs(timeToX(zoomed, before) - x) < 1e-6, `anchor drifted at x=${x}`);
    assert.equal(zoomed.mpp, view.mpp * 0.5);

    // ...and at every frame of the eased animation between the two.
    let cur = view;
    for (let i = 0; i < 20; i++) {
      cur = stepToward(cur, zoomed, 0.3);
      assert.ok(Math.abs(timeToX(cur, before) - x) < 1e-6, "anchor drifted mid-animation");
    }
  }
  view = zoomAround(view, 300, 1e-9, width, bounds);
  assert.equal(view.mpp, MIN_MPP, "zoom-in is capped");
  view = zoomAround(view, 300, 1e12, width, bounds);
  assert.equal(view.mpp, maxMpp(bounds, width), "zoom-out is capped");
});

test("panning cannot lose the timeline off-screen", () => {
  const width = 1000;
  const view = fitRange(ms("2020-01-01"), ms("2020-02-01"), width, bounds);
  const farRight = panBy(view, -1e9, width, bounds);
  assert.equal(xToTime(farRight, width / 2), bounds.end);
  const farLeft = panBy(view, 1e9, width, bounds);
  assert.equal(xToTime(farLeft, width / 2), bounds.start);
  assert.deepEqual(clampView(view, width, bounds), view);
});

test("axis adapts from decades down to days", () => {
  const width = 1200;
  const units = (pxPerDay) => {
    const view = { t0: ms("2019-03-10"), mpp: DAY / pxPerDay };
    const t = buildTicks(view, width);
    assert.ok(t.major.length >= 2 && t.major.length < 40, `${t.major.length} labels at ${pxPerDay}px/day`);
    for (let i = 1; i < t.major.length; i++) assert.ok(t.major[i].x - t.major[i - 1].x > 50, "labels have room");
    return `${t.step.unit}${t.step.n}`;
  };
  assert.equal(units(0.02), "year10");
  assert.equal(units(0.2), "year1");
  assert.equal(units(1), "month3");
  assert.equal(units(3), "month1");
  assert.equal(units(12), "day7");
  assert.equal(units(100), "day1");

  const t = buildTicks({ t0: ms("2019-03-10"), mpp: DAY / 100 }, width);
  assert.equal(t.context, "March 2019");
  assert.ok(t.major.every((m) => new Date(m.t).getHours() === 0), "day ticks sit on local midnight");
});

test("labels never overlap, important ones win, clusters form when crowded", () => {
  const points = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1, t: ms("2024-01-01") + i * 3 * DAY, title: `Memory number ${i + 1}`, priority: i % 4, hasImage: false,
  }));
  const width = 1000;

  const wide = layoutMoments(points, { t0: ms("2023-12-01"), mpp: DAY / 6 }, width, { maxLanes: 3 });
  const byLane = new Map();
  for (const m of wide.markers.filter((m) => m.lane >= 0)) {
    const row = byLane.get(m.lane) ?? [];
    row.push([m.x - 6, m.x + m.labelWidth]);
    byLane.set(m.lane, row);
  }
  assert.ok(byLane.size > 1, "several lanes are used");
  for (const row of byLane.values()) {
    row.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < row.length; i++) assert.ok(row[i][0] >= row[i - 1][1], "labels overlap");
  }
  const labelled = wide.markers.filter((m) => m.lane >= 0);
  const bare = wide.markers.filter((m) => m.lane < 0);
  assert.ok(bare.length > 0, "not everything fits");
  const avg = (list) => list.reduce((s, m) => s + m.priority, 0) / list.length;
  assert.ok(avg(labelled) < avg(bare), "important entries are the ones labelled");

  const far = layoutMoments(points, { t0: ms("2020-01-01"), mpp: DAY / 0.5 }, width, { maxLanes: 3 });
  assert.ok(far.markers.length < 10, "zoomed out, markers merge");
  assert.equal(far.markers.reduce((s, m) => s + m.entries.length, 0), 40, "no entry is lost in a cluster");

  const pinned = layoutMoments(points, { t0: ms("2020-01-01"), mpp: DAY / 0.5 }, width, { maxLanes: 1, pinnedId: 7 });
  const holder = pinned.markers.find((m) => m.entries.some((e) => e.id === 7));
  assert.equal(holder.lead.id, 7);
  assert.equal(holder.lane, 0, "the selected entry always gets its label");
});

test("span lanes are stable and non-overlapping", () => {
  const spans = [
    { id: 1, start: ms("2012-09-03"), end: ms("2016-07-01") },
    { id: 2, start: ms("2016-09-05"), end: ms("2020-07-03") },
    { id: 3, start: ms("2015-01-01"), end: ms("2017-01-01") },
    { id: 4, start: ms("2016-01-01"), end: ms("2016-06-01") },
  ];
  const { lanes, count } = assignSpanLanes(spans);
  assert.equal(count, 3);
  assert.equal(lanes.get(1), 0);
  assert.equal(lanes.get(2), 0, "back-to-back spans share a lane");
  assert.equal(lanes.get(3), 1);
  assert.equal(lanes.get(4), 2);
});

test("lowerBound", () => {
  const list = [1, 3, 3, 8].map((t) => ({ t }));
  assert.equal(lowerBound(list, 0), 0);
  assert.equal(lowerBound(list, 3), 1);
  assert.equal(lowerBound(list, 4), 3);
  assert.equal(lowerBound(list, 9), 4);
});
