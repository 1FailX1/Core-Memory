import { useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import Shape from "./Shape.jsx";
import { formatDay } from "../lib/dates.js";

const VIEWS = [
  { id: "timeline", label: "Timeline", icon: "timeline" },
  { id: "list", label: "List", icon: "list" },
  { id: "insights", label: "Insights", icon: "chart" },
];

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export default function Header({ view, onView, onSearch, onAdd, onRandom, onThisDay, onOpenEntry, onDialog, theme, onTheme }) {
  const [dayOpen, setDayOpen] = useState(false);
  const dayRef = useRef(null);

  useEffect(() => {
    if (!dayOpen) return;
    const close = (e) => {
      if (!dayRef.current?.contains(e.target)) setDayOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [dayOpen]);

  return (
    <header className="header">
      <div className="brand">
        <span className="brand-orb" aria-hidden="true" />
        <span className="brand-name">Core Memory</span>
      </div>

      <nav className="tabs" aria-label="Views">
        {VIEWS.map((v) => (
          <button key={v.id} className={view === v.id ? "is-active" : ""} onClick={() => onView(v.id)} aria-current={view === v.id}>
            <Icon name={v.icon} size={16} />
            <span>{v.label}</span>
          </button>
        ))}
      </nav>

      <button className="search-trigger" onClick={onSearch}>
        <Icon name="search" size={16} />
        <span>Search memories or jump to a date…</span>
        <kbd>{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>

      <div className="header-actions">
        {onThisDay.length > 0 && (
          <div className="relative" ref={dayRef}>
            <button className="btn btn-soft" onClick={() => setDayOpen((o) => !o)} aria-expanded={dayOpen}>
              <Icon name="sparkle" size={15} />
              <span className="hide-narrow">On this day</span>
              <b className="count-badge">{onThisDay.length}</b>
            </button>
            {dayOpen && (
              <div className="popover popover-right" role="menu">
                <p className="popover-title">On this day in earlier years</p>
                {onThisDay.map((e) => (
                  <button
                    key={e.id}
                    className="popover-item"
                    onClick={() => {
                      setDayOpen(false);
                      onOpenEntry(e);
                    }}
                  >
                    <Shape shape={e.type.shape} color={e.color} size={13} />
                    <span className="grow truncate">{e.title}</span>
                    <small>{formatDay(e.start)}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <button className="icon-btn" onClick={onRandom} title="Random memory  (R)" aria-label="Random memory">
          <Icon name="shuffle" />
        </button>
        <button
          className="icon-btn"
          onClick={() => onTheme(theme === "dark" ? "light" : "dark")}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
          aria-label="Toggle theme"
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
        <button className="icon-btn" onClick={() => onDialog("help")} title="Keyboard shortcuts  (?)" aria-label="Keyboard shortcuts">
          <Icon name="keyboard" />
        </button>
        <button className="icon-btn" onClick={() => onDialog("settings")} title="Settings, export & import" aria-label="Settings">
          <Icon name="settings" />
        </button>
        <button className="btn btn-primary" onClick={onAdd} title="New memory  (N)">
          <Icon name="plus" size={16} />
          <span className="hide-narrow">New memory</span>
        </button>
      </div>
    </header>
  );
}
