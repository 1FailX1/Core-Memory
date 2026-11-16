import { useEffect, useMemo, useRef, useState } from "react";
import Dialog from "./Dialog.jsx";
import Icon from "./Icon.jsx";
import Shape from "./Shape.jsx";
import { formatEntryDate, parseJump } from "../lib/dates.js";
import { fold, fuzzyScore, searchEntries } from "../lib/fuzzy.js";
import { truncate } from "../lib/text.js";

/** Ctrl+K: find a memory, jump to a date, or run a command, all from one box. */
export default function CommandPalette({ entries, commands, onClose, onOpenEntry, onJump }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const q = query.trim();
    const out = [];

    const jump = parseJump(q);
    if (jump) out.push({ kind: "jump", key: "jump", jump });

    if (q) {
      for (const entry of searchEntries(entries, q, 40)) out.push({ kind: "entry", key: `e${entry.id}`, entry });
      for (const command of commands) {
        if (fuzzyScore(q, [[fold(command.label), 1]]) > 0) out.push({ kind: "command", key: command.label, command });
      }
    } else {
      for (const command of commands) out.push({ kind: "command", key: command.label, command });
      const recent = [...entries].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 6);
      for (const entry of recent) out.push({ kind: "entry", key: `e${entry.id}`, entry, recent: true });
    }
    return out;
  }, [query, entries, commands]);

  const current = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }, [current, items]);

  const run = (item) => {
    if (!item) return;
    onClose();
    if (item.kind === "jump") onJump(item.jump);
    else if (item.kind === "entry") onOpenEntry(item.entry);
    else item.command.run();
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(current + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(current - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(items[current]);
    }
  };

  let lastKind = null;
  return (
    <Dialog title="Search" onClose={onClose} bare>
      <div className="palette">
        <div className="palette-input">
          <Icon name="search" size={18} />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search memories, people, tags… or type a date like “summer 2019”"
            aria-label="Search"
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={listRef} role="listbox">
          {items.map((item, i) => {
            const heading =
              item.kind !== lastKind
                ? item.kind === "entry"
                  ? item.recent
                    ? "Recently edited"
                    : "Memories"
                  : item.kind === "command"
                    ? "Commands"
                    : "Go to"
                : null;
            lastKind = item.kind;
            return (
              <div key={item.key}>
                {heading && <p className="palette-heading">{heading}</p>}
                <button
                  role="option"
                  aria-selected={i === current}
                  className={`palette-item ${i === current ? "is-active" : ""}`}
                  onPointerMove={() => i !== current && setActive(i)}
                  onClick={() => run(item)}
                >
                  {item.kind === "jump" && (
                    <>
                      <Icon name="calendar" size={16} />
                      <span className="palette-title">Jump to {item.jump.label}</span>
                    </>
                  )}
                  {item.kind === "command" && (
                    <>
                      <Icon name={item.command.icon} size={16} />
                      <span className="palette-title">{item.command.label}</span>
                      {item.command.hint && <kbd>{item.command.hint}</kbd>}
                    </>
                  )}
                  {item.kind === "entry" && (
                    <>
                      <Shape shape={item.entry.isSpan ? "square" : item.entry.type.shape} color={item.entry.color} size={14} />
                      <span className="palette-main">
                        <span className="palette-title">{item.entry.title}</span>
                        {item.entry.snippet && <span className="palette-sub">{truncate(item.entry.snippet, 90)}</span>}
                      </span>
                      <span className="palette-date">{formatEntryDate(item.entry)}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
          {!items.length && <p className="palette-empty">Nothing matches “{query}”.</p>}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
          <span>Dates work too: 2014 · mar 2019 · 14.3.2019</span>
        </div>
      </div>
    </Dialog>
  );
}
