import { useMemo, useState } from "react";
import Icon from "../components/Icon.jsx";
import Shape from "../components/Shape.jsx";
import { imageUrl } from "../lib/api.js";
import { formatDay, formatFuzzy, monthLong } from "../lib/dates.js";
import { searchEntries } from "../lib/fuzzy.js";
import { truncate } from "../lib/text.js";

function dateCell(entry) {
  if (entry.isSpan) return formatDay(entry.start);
  return formatFuzzy(entry.start, entry.datePrecision);
}

function Row({ entry, selected, onOpen }) {
  return (
    <button className={`list-row ${selected ? "is-selected" : ""}`} onClick={() => onOpen(entry)} style={{ "--c": entry.color }}>
      <span className="list-date">
        {dateCell(entry)}
        {entry.isSpan && <small>→ {entry.ongoing ? "present" : formatDay(entry.end - 1)}</small>}
      </span>
      <Shape shape={entry.isSpan ? "square" : entry.type.shape} color={entry.color} size={15} />
      <span className="list-main">
        <span className="list-title">{entry.title}</span>
        {entry.snippet && <span className="list-snippet">{truncate(entry.snippet, 160)}</span>}
        {(entry.tags.length > 0 || entry.people.length > 0 || entry.place) && (
          <span className="list-meta">
            {entry.place && (
              <span>
                <Icon name="pin" size={12} /> {entry.place}
              </span>
            )}
            {entry.people.map((p) => (
              <span key={`p${p}`}>
                <Icon name="user" size={12} /> {p}
              </span>
            ))}
            {entry.tags.map((t) => (
              <span key={`t${t}`}>#{t}</span>
            ))}
          </span>
        )}
      </span>
      <span className="list-type">{entry.type.name}</span>
      {entry.hasImage && <img className="list-thumb" src={imageUrl(entry.images[0])} alt="" loading="lazy" />}
    </button>
  );
}

/** Everything in reading order, grouped by year and month, with instant text filtering. */
export default function ListView({ entries, selectedId, onOpen, onAdd }) {
  const [query, setQuery] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);

  const groups = useMemo(() => {
    const ordered = newestFirst ? [...entries].reverse() : entries;
    const years = [];
    let year = null;
    let month = null;
    for (const e of ordered) {
      const d = new Date(e.start);
      if (!year || year.year !== d.getFullYear()) {
        year = { year: d.getFullYear(), months: [], count: 0 };
        years.push(year);
        month = null;
      }
      if (!month || month.month !== d.getMonth()) {
        month = { month: d.getMonth(), name: monthLong(d), rows: [] };
        year.months.push(month);
      }
      month.rows.push(e);
      year.count++;
    }
    return years;
  }, [entries, newestFirst]);

  const results = useMemo(() => (query.trim() ? searchEntries(entries, query, 200) : null), [entries, query]);

  return (
    <div className="list-view">
      <div className="list-toolbar">
        <div className="input-icon">
          <Icon name="search" size={16} />
          <input className="input" placeholder="Filter this list…" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button className="icon-btn icon-btn-sm" onClick={() => setQuery("")} aria-label="Clear">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        <button className="btn" onClick={() => setNewestFirst((v) => !v)} disabled={Boolean(results)}>
          <Icon name={newestFirst ? "arrowDown" : "arrowUp"} size={15} />
          {newestFirst ? "Newest first" : "Oldest first"}
        </button>
      </div>

      {results ? (
        <section className="list-year">
          <h2 className="list-year-head">
            <span>{results.length ? "Best matches" : "No matches"}</span>
            <small>{results.length}</small>
          </h2>
          {results.map((e) => (
            <Row key={e.id} entry={e} selected={e.id === selectedId} onOpen={onOpen} />
          ))}
        </section>
      ) : groups.length ? (
        groups.map((y) => (
          <section key={y.year} className="list-year">
            <h2 className="list-year-head">
              <span>{y.year}</span>
              <small>
                {y.count} {y.count === 1 ? "memory" : "memories"}
              </small>
            </h2>
            {y.months.map((m) => (
              <div key={m.month} className="list-month">
                <h3>{m.name}</h3>
                <div>
                  {m.rows.map((e) => (
                    <Row key={e.id} entry={e} selected={e.id === selectedId} onOpen={onOpen} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))
      ) : (
        <div className="empty-state">
          <Icon name="sparkle" size={24} />
          <p>Nothing here yet.</p>
          <button className="btn btn-primary" onClick={onAdd}>
            <Icon name="plus" size={16} />
            Add a memory
          </button>
        </div>
      )}
    </div>
  );
}
