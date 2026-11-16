import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import Shape from "./Shape.jsx";
import { typeColor } from "../lib/colors.js";

function countBy(entries, key) {
  const counts = new Map();
  for (const e of entries) for (const value of e[key]) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function MultiPicker({ label, icon, options, selected, onToggle, onClear }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  if (!options.length) return null;
  const shown = options.filter(([value]) => value.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="relative" ref={ref}>
      <button className={`chip ${selected.size ? "is-on" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name={icon} size={14} />
        {selected.size ? `${label}: ${[...selected].join(", ")}` : label}
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="popover">
          {options.length > 8 && (
            <input
              className="input input-sm"
              placeholder={`Find ${label.toLowerCase()}…`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          )}
          <div className="popover-scroll">
            {shown.map(([value, count]) => (
              <button key={value} className="popover-item" onClick={() => onToggle(value)} role="menuitemcheckbox" aria-checked={selected.has(value)}>
                <span className={`checkbox ${selected.has(value) ? "is-checked" : ""}`}>
                  {selected.has(value) && <Icon name="check" size={12} strokeWidth={3} />}
                </span>
                <span className="grow truncate">{value}</span>
                <small>{count}</small>
              </button>
            ))}
            {!shown.length && <p className="popover-empty">Nothing found</p>}
          </div>
          {selected.size > 0 && (
            <button className="popover-item popover-clear" onClick={onClear}>
              Clear {label.toLowerCase()} filter
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Type chips toggle whole categories on and off; tag and people pickers narrow further. */
export default function FilterBar({ entries, visibleCount, types, filters, onChange, onManageTypes }) {
  const typeCounts = useMemo(() => {
    const counts = new Map();
    for (const e of entries) counts.set(e.type.id, (counts.get(e.type.id) ?? 0) + 1);
    return counts;
  }, [entries]);
  const tags = useMemo(() => countBy(entries, "tags"), [entries]);
  const people = useMemo(() => countBy(entries, "people"), [entries]);

  const toggleType = (id, solo) => {
    const hidden = new Set(filters.hiddenTypes);
    if (solo) {
      // Alt/Ctrl-click: show only this type, or everything again if it already is the only one.
      const onlyThis = types.every((t) => (t.id === id ? !hidden.has(t.id) : hidden.has(t.id)));
      hidden.clear();
      if (!onlyThis) for (const t of types) if (t.id !== id) hidden.add(t.id);
    } else if (hidden.has(id)) hidden.delete(id);
    else hidden.add(id);
    onChange({ ...filters, hiddenTypes: hidden });
  };
  const toggle = (key) => (value) => {
    const next = new Set(filters[key]);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange({ ...filters, [key]: next });
  };

  const active = filters.hiddenTypes.size + filters.tags.size + filters.people.size > 0;

  return (
    <div className="filterbar">
      <div className="filterbar-chips">
        {types.map((t) => {
          const on = !filters.hiddenTypes.has(t.id);
          return (
            <button
              key={t.id}
              className={`chip chip-type ${on ? "is-on" : "is-off"}`}
              onClick={(e) => toggleType(t.id, e.altKey || e.ctrlKey || e.metaKey)}
              aria-pressed={on}
              title={`${on ? "Hide" : "Show"} ${t.name} · Ctrl-click to show only this type`}
            >
              <Shape shape={t.kind === "event" ? t.shape : "square"} color={typeColor(t)} size={13} outline={false} />
              {t.name}
              <small>{typeCounts.get(t.id) ?? 0}</small>
            </button>
          );
        })}
        <button className="chip chip-ghost" onClick={onManageTypes} title="Add, rename, recolour and reorder types">
          <Icon name="layers" size={14} />
          Types
        </button>
        <span className="filterbar-sep" />
        <MultiPicker label="Tags" icon="tag" options={tags} selected={filters.tags} onToggle={toggle("tags")} onClear={() => onChange({ ...filters, tags: new Set() })} />
        <MultiPicker label="People" icon="user" options={people} selected={filters.people} onToggle={toggle("people")} onClear={() => onChange({ ...filters, people: new Set() })} />
      </div>
      <div className="filterbar-summary">
        {active ? (
          <>
            <span>
              {visibleCount} of {entries.length}
            </span>
            <button className="link" onClick={() => onChange({ hiddenTypes: new Set(), tags: new Set(), people: new Set() })}>
              Clear filters
            </button>
          </>
        ) : (
          <span>
            {entries.length} {entries.length === 1 ? "memory" : "memories"}
          </span>
        )}
      </div>
    </div>
  );
}
