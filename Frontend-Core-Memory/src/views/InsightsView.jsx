import { useMemo, useState } from "react";
import Shape from "../components/Shape.jsx";
import { DAY, formatDay, formatDuration, formatMonth, monthShort, parseDay } from "../lib/dates.js";
import { typeColor } from "../lib/colors.js";

const MONTH_INITIALS = Array.from({ length: 12 }, (_, m) => monthShort(new Date(2024, m, 1)));

function topCounts(entries, key, limit) {
  const counts = new Map();
  for (const e of entries) for (const v of e[key]) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}

function Tile({ label, value, note }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}

/** A horizontal bar list: label, thin bar, value. Used for types, tags and people. */
function BarList({ rows, max, onPick }) {
  return (
    <ul className="barlist">
      {rows.map((r) => (
        <li key={r.key}>
          <button onClick={onPick ? () => onPick(r) : undefined} disabled={!onPick} title={onPick ? `Filter by ${r.label}` : undefined}>
            <span className="barlist-label">
              {r.icon}
              <span className="truncate">{r.label}</span>
            </span>
            <span className="barlist-track">
              <i style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.color ?? "var(--viz)" }} />
            </span>
            <span className="barlist-value">{r.value}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function InsightsView({ entries, types, birthDate, onJump, onOpen, onFilter }) {
  const [tip, setTip] = useState(null); // { x, y, title, lines }
  const [now] = useState(() => Date.now());

  const stats = useMemo(() => {
    const moments = entries.filter((e) => !e.isSpan);
    const byYear = new Map();
    const byMonth = new Map(); // "y-m" → count
    for (const e of moments) {
      const d = new Date(e.start);
      const y = d.getFullYear();
      byYear.set(y, (byYear.get(y) ?? 0) + 1);
      // Year- and season-level memories are not pinned to a month in the calendar.
      if (e.datePrecision === "day" || e.datePrecision === "month") {
        const k = `${y}-${d.getMonth()}`;
        byMonth.set(k, (byMonth.get(k) ?? 0) + 1);
      }
    }
    const nowYear = new Date().getFullYear();
    const birthYear = parseDay(birthDate)?.getFullYear() ?? null;
    const firstYear = Math.min(birthYear ?? Infinity, ...entries.map((e) => new Date(e.start).getFullYear()), nowYear);
    const years = [];
    for (let y = firstYear; y <= nowYear; y++) years.push(y);

    let busiest = null;
    for (const [y, n] of byYear) if (!busiest || n > busiest.count) busiest = { year: y, count: n };

    // Longest stretch with no moment at all, between the first and the last one.
    let gap = null;
    for (let i = 1; i < moments.length; i++) {
      const length = moments[i].start - moments[i - 1].end;
      if (length > DAY && (!gap || length > gap.length)) gap = { from: moments[i - 1].end, to: moments[i].start, length };
    }

    const eras = entries.filter((e) => e.kind === "era");
    return {
      moments, byYear, byMonth, years, busiest, gap, eras, birthYear,
      maxYear: Math.max(1, ...byYear.values()),
      maxMonth: Math.max(1, ...byMonth.values()),
      withPhotos: entries.filter((e) => e.hasImage).length,
      first: entries[0] ?? null,
    };
  }, [entries, birthDate]);

  const typeRows = useMemo(() => {
    const counts = new Map();
    for (const e of entries) counts.set(e.type.id, (counts.get(e.type.id) ?? 0) + 1);
    return types
      .map((t) => ({
        key: t.id, label: t.name, value: counts.get(t.id) ?? 0, color: typeColor(t),
        icon: <Shape shape={t.kind === "event" ? t.shape : "square"} color={typeColor(t)} size={13} outline={false} />,
      }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [entries, types]);

  const tags = useMemo(() => topCounts(entries, "tags", 10), [entries]);
  const people = useMemo(() => topCounts(entries, "people", 10), [entries]);

  const eraOfYear = (y) => {
    const mid = new Date(y, 6, 1).getTime();
    return stats.eras.find((e) => e.start <= mid && e.end > mid) ?? null;
  };

  const showTip = (e, title, lines) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTip({ x: rect.left + rect.width / 2, y: rect.top, title, lines });
  };

  if (!entries.length) {
    return (
      <div className="insights">
        <div className="empty-state">
          <p>Insights appear once there are memories to count.</p>
        </div>
      </div>
    );
  }

  const yearLabelEvery = stats.years.length > 24 ? 5 : stats.years.length > 12 ? 2 : 1;

  return (
    <div className="insights" onPointerLeave={() => setTip(null)}>
      <div className="tiles">
        <Tile label="Memories" value={entries.length} note={`${stats.moments.length} moments, ${entries.length - stats.moments.length} periods`} />
        <Tile
          label="Time covered"
          value={stats.first ? formatDuration(stats.first.start, now).split(",")[0] : "–"}
          note={stats.first ? `since ${formatDay(stats.first.start)}` : null}
        />
        <Tile label="Fullest year" value={stats.busiest?.year ?? "–"} note={stats.busiest ? `${stats.busiest.count} moments` : null} />
        <Tile
          label="Longest quiet stretch"
          value={stats.gap ? formatDuration(stats.gap.from, stats.gap.to).split(",")[0] : "–"}
          note={stats.gap ? `${formatMonth(stats.gap.from)} – ${formatMonth(stats.gap.to)}` : "no gaps"}
        />
        <Tile label="With photos" value={stats.withPhotos} note={`${Math.round((stats.withPhotos / entries.length) * 100)}% of memories`} />
      </div>

      <section className="card">
        <header className="card-head">
          <h2>Moments per year</h2>
          <p>Click a year to open it on the timeline.</p>
        </header>
        <div className="yearbars" role="img" aria-label="Bar chart of moments per year">
          {stats.years.map((y) => {
            const n = stats.byYear.get(y) ?? 0;
            return (
              <button
                key={y}
                className="yearbar"
                onClick={() => onJump(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime())}
                onPointerEnter={(e) => showTip(e, String(y), [`${n} ${n === 1 ? "moment" : "moments"}`])}
                onPointerLeave={() => setTip(null)}
                aria-label={`${y}: ${n} moments`}
              >
                <span className="yearbar-value">{n > 0 && n === stats.maxYear ? n : ""}</span>
                <i style={{ height: `${n ? Math.max(3, (n / stats.maxYear) * 100) : 0}%` }} />
                <span className="yearbar-label">{y % yearLabelEvery === 0 ? y : ""}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Life calendar</h2>
          <p>
            One square per month; darker means more moments. The stripe shows the life chapter. Click a square to go
            there.
          </p>
        </header>
        <div className="calendar" data-scrollable>
          <div className="calendar-row calendar-head">
            <span />
            <span />
            {MONTH_INITIALS.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
          {[...stats.years].reverse().map((y) => {
            const era = eraOfYear(y);
            return (
              <div key={y} className="calendar-row">
                <span className="calendar-year">
                  {y}
                  {stats.birthYear !== null && y >= stats.birthYear && <small>{y - stats.birthYear}</small>}
                </span>
                <i className="calendar-era" style={{ background: era?.color ?? "transparent" }} title={era?.title} />
                {MONTH_INITIALS.map((name, m) => {
                  const n = stats.byMonth.get(`${y}-${m}`) ?? 0;
                  const future = new Date(y, m, 1).getTime() > now;
                  // Sequential, single hue: four steps from faint to full.
                  const level = n === 0 ? 0 : Math.min(4, Math.ceil((n / stats.maxMonth) * 4));
                  return (
                    <button
                      key={m}
                      className={`calendar-cell level-${level} ${future ? "is-future" : ""}`}
                      disabled={future}
                      onClick={() => onJump(new Date(y, m, 1).getTime(), new Date(y, m + 1, 1).getTime())}
                      onPointerEnter={(e) => showTip(e, `${name} ${y}`, [n ? `${n} ${n === 1 ? "moment" : "moments"}` : "nothing recorded", era ? era.title : null])}
                      onPointerLeave={() => setTip(null)}
                      aria-label={`${name} ${y}: ${n} moments`}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="calendar-legend">
          <span>Fewer</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`calendar-cell level-${l}`} />
          ))}
          <span>More</span>
        </div>
      </section>

      <div className="card-grid">
        <section className="card">
          <header className="card-head">
            <h2>By type</h2>
          </header>
          <BarList rows={typeRows} max={Math.max(1, ...typeRows.map((r) => r.value))} />
        </section>

        {people.length > 0 && (
          <section className="card">
            <header className="card-head">
              <h2>People</h2>
              <p>Click to filter.</p>
            </header>
            <BarList
              rows={people.map(([label, value]) => ({ key: label, label, value }))}
              max={people[0][1]}
              onPick={(r) => onFilter("people", r.label)}
            />
          </section>
        )}

        {tags.length > 0 && (
          <section className="card">
            <header className="card-head">
              <h2>Tags</h2>
              <p>Click to filter.</p>
            </header>
            <BarList
              rows={tags.map(([label, value]) => ({ key: label, label: `#${label}`, raw: label, value }))}
              max={tags[0][1]}
              onPick={(r) => onFilter("tags", r.raw)}
            />
          </section>
        )}

        {stats.eras.length > 0 && (
          <section className="card">
            <header className="card-head">
              <h2>Life chapters</h2>
            </header>
            <ul className="chapter-list">
              {stats.eras.map((e) => (
                <li key={e.id}>
                  <button onClick={() => onOpen(e)}>
                    <i style={{ background: e.color }} />
                    <span className="grow truncate">{e.title}</span>
                    <small>
                      {new Date(e.start).getFullYear()}–{e.ongoing ? "now" : new Date(e.end - DAY).getFullYear()} ·{" "}
                      {formatDuration(e.start, e.end)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {tip && (
        <div className="viz-tip" style={{ left: tip.x, top: tip.y }}>
          <b>{tip.title}</b>
          {tip.lines.filter(Boolean).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      )}
    </div>
  );
}
