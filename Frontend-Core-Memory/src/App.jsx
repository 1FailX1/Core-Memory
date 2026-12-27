import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ToastProvider from "./state/ToastProvider.jsx";
import StoreProvider from "./state/StoreProvider.jsx";
import { useStore, useToast } from "./state/contexts.js";
import { parseDay, toDayString, today } from "./lib/dates.js";
import { readUrlState, writeUrlState } from "./lib/urlState.js";
import useTheme from "./lib/useTheme.js";
import Header from "./components/Header.jsx";
import FilterBar from "./components/FilterBar.jsx";
import DetailPanel from "./components/DetailPanel.jsx";
import EntryForm from "./components/EntryForm.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import TypeManager from "./components/TypeManager.jsx";
import SettingsDialog from "./components/SettingsDialog.jsx";
import HelpDialog from "./components/HelpDialog.jsx";
import Icon from "./components/Icon.jsx";
import Timeline from "./timeline/Timeline.jsx";
import ListView from "./views/ListView.jsx";
import InsightsView from "./views/InsightsView.jsx";

const LAST_TYPE_KEY = "core-memory:last-type";

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function Shell() {
  const store = useStore();
  const toast = useToast();
  const { entries, entriesById, types, settings, status } = store;

  const [initial] = useState(readUrlState);
  const [view, setView] = useState(initial.view);
  const [filters, setFilters] = useState(initial.filters);
  const [selectedId, setSelectedId] = useState(initial.selectedId);
  /** null, { id } to edit an existing memory, or { draft } to create one. */
  const [editor, setEditor] = useState(null);
  const [dialog, setDialog] = useState(null);
  /** The day or period the open form describes, marked on the timeline: { start, end, label, color }. */
  const [editPreview, setEditPreview] = useState(null);
  const [timelinePos, setTimelinePos] = useState(initial.timeline);
  const [themeSetting, setTheme, theme] = useTheme();
  const timelineRef = useRef(null);

  useEffect(() => {
    writeUrlState({ view, selectedId, filters, timeline: timelinePos });
  }, [view, selectedId, filters, timelinePos]);

  // ----- filtering -----
  const visible = useMemo(() => {
    const { hiddenTypes, tags, people } = filters;
    if (!hiddenTypes.size && !tags.size && !people.size) return entries;
    return entries.filter(
      (e) =>
        !hiddenTypes.has(e.type.id) &&
        (!tags.size || e.tags.some((t) => tags.has(t))) &&
        (!people.size || e.people.some((p) => people.has(p))),
    );
  }, [entries, filters]);
  const hasFilters = filters.hiddenTypes.size + filters.tags.size + filters.people.size > 0;

  const selected = selectedId ? entriesById.get(selectedId) ?? null : null;

  // ----- navigation helpers -----
  /** Runs fn against the timeline, switching to it first if another view is showing. */
  const onTimeline = useCallback(
    (fn) => {
      if (view === "timeline") {
        fn(timelineRef.current);
      } else {
        setView("timeline");
        // The timeline needs a frame to measure itself after becoming visible again.
        setTimeout(() => timelineRef.current && fn(timelineRef.current), 80);
      }
    },
    [view],
  );

  const openEntry = useCallback(
    (entry, { fly = true, switchView = false } = {}) => {
      if (!entry) return;
      setEditor(null);
      setSelectedId(entry.id);
      // Never leave the opened memory hidden behind a filter.
      setFilters((f) => {
        const typeHidden = f.hiddenTypes.has(entry.type.id);
        const tagMiss = f.tags.size && !entry.tags.some((t) => f.tags.has(t));
        const personMiss = f.people.size && !entry.people.some((p) => f.people.has(p));
        if (!typeHidden && !tagMiss && !personMiss) return f;
        const hiddenTypes = new Set(f.hiddenTypes);
        hiddenTypes.delete(entry.type.id);
        return { hiddenTypes, tags: tagMiss ? new Set() : f.tags, people: personMiss ? new Set() : f.people };
      });
      if (!fly) return;
      if (switchView) onTimeline((tl) => tl.flyToEntry(entry));
      else if (view === "timeline") timelineRef.current?.flyToEntry(entry);
    },
    [onTimeline, view],
  );

  const step = useCallback(
    (direction) => {
      if (!selected || !visible.length) return;
      const index = visible.findIndex((e) => e.id === selected.id);
      const next = visible[index === -1 ? 0 : index + direction];
      if (next) openEntry(next);
    },
    [selected, visible, openEntry],
  );

  const startCreate = useCallback(
    ({ dateStart, dateEnd = null, span = false } = {}) => {
      if (!types.length) {
        toast("Create an entry type first.", { kind: "error" });
        setDialog("types");
        return;
      }
      const lastTypeId = Number(localStorage.getItem(LAST_TYPE_KEY));
      const lastType = types.find((t) => t.id === lastTypeId);
      let type;
      if (span) type = types.find((t) => t.kind === "period") ?? types.find((t) => t.kind === "era");
      else type = (lastType?.kind === "event" && lastType) || types.find((t) => t.kind === "event");
      type ??= lastType ?? types[0];
      setSelectedId(null);
      setEditor({ draft: { dateStart: dateStart ?? toDayString(today()), dateEnd, typeId: type.id } });
    },
    [types, toast],
  );

  const randomMemory = useCallback(() => {
    const pool = visible.filter((e) => e.id !== selectedId);
    if (!pool.length) return;
    openEntry(pool[Math.floor(Math.random() * pool.length)], { switchView: view !== "list" });
  }, [visible, selectedId, openEntry, view]);

  const onThisDay = useMemo(() => {
    const now = today();
    return entries.filter((e) => {
      if (e.datePrecision !== "day") return false;
      const d = parseDay(e.dateStart);
      return d && d.getMonth() === now.getMonth() && d.getDate() === now.getDate() && d.getFullYear() < now.getFullYear();
    });
  }, [entries]);

  const moveEntry = useCallback(
    (entry, patch) => store.patchEntry(entry.id, patch, `Moved “${entry.title}”`),
    [store],
  );

  const deleteSelected = useCallback(
    (entry) => {
      setSelectedId(null);
      setEditor(null);
      store.deleteEntry(entry.id);
    },
    [store],
  );

  const toggleTagFilter = useCallback((kind, value) => {
    setFilters((f) => {
      const next = new Set(f[kind]);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return { ...f, [kind]: next };
    });
  }, []);

  // ----- keyboard -----
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDialog((d) => (d === "palette" ? null : "palette"));
        return;
      }
      if (e.key === "Escape") {
        if (dialog) setDialog(null);
        else if (editor) setEditor(null);
        else if (selectedId) setSelectedId(null);
        return;
      }
      if (dialog || mod || e.altKey || isTyping(e.target)) return;

      const tl = view === "timeline" ? timelineRef.current : null;
      switch (e.key) {
        case "/": e.preventDefault(); setDialog("palette"); break;
        case "?": setDialog("help"); break;
        case "n": case "N": e.preventDefault(); startCreate(); break;
        case "r": case "R": randomMemory(); break;
        case "1": setView("timeline"); break;
        case "2": setView("list"); break;
        case "3": setView("insights"); break;
        case "e": case "E": if (selected && !editor) { e.preventDefault(); setEditor({ id: selected.id }); } break;
        case "Delete": if (selected && !editor) deleteSelected(selected); break;
        case "t": case "T": tl?.goToday(); break;
        case "0": tl?.fitAll(); break;
        case "+": case "=": tl?.zoomBy(1 / 1.6); break;
        case "-": case "_": tl?.zoomBy(1.6); break;
        case "ArrowLeft":
          if (e.shiftKey) step(-1);
          else tl?.panByFraction(-0.25);
          break;
        case "ArrowRight":
          if (e.shiftKey) step(1);
          else tl?.panByFraction(0.25);
          break;
        default:
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, editor, selectedId, selected, view, startCreate, randomMemory, deleteSelected, step]);

  // ----- loading / failure -----
  if (status === "loading") {
    return (
      <div className="boot">
        <div className="boot-orb" />
        <p>Gathering your memories…</p>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="boot">
        <Icon name="alert" size={28} />
        <p className="boot-title">Can’t load your memories</p>
        <p className="boot-text">{store.error}</p>
        <p className="boot-text">
          Start the backend with <code>symfony serve</code> in <code>Backend-Core-Memory</code>, then try again.
        </p>
        <button className="btn btn-primary" onClick={store.reload}>
          Try again
        </button>
      </div>
    );
  }

  const editing = editor ? (editor.id ? entriesById.get(editor.id) ?? null : null) : null;
  const panelOpen = Boolean(editor || selected);

  return (
    <div className="app">
      <Header
        view={view}
        onView={setView}
        onSearch={() => setDialog("palette")}
        onAdd={() => startCreate()}
        onRandom={randomMemory}
        onThisDay={onThisDay}
        onOpenEntry={(e) => openEntry(e, { switchView: view !== "list" })}
        onDialog={setDialog}
        theme={theme}
        onTheme={setTheme}
      />

      <FilterBar
        entries={entries}
        visibleCount={visible.length}
        types={types}
        filters={filters}
        onChange={setFilters}
        onManageTypes={() => setDialog("types")}
      />

      <div className="workspace">
        <main className="stage-wrap">
          {/* The timeline stays mounted so its position survives a trip to another view. */}
          <div className="view-timeline" hidden={view !== "timeline"}>
            <Timeline
              ref={timelineRef}
              entries={visible}
              allEntries={entries}
              birthDate={settings.birthDate}
              selectedId={selectedId}
              onSelect={(id) => {
                setEditor(null);
                setSelectedId(id);
              }}
              onCreate={startCreate}
              onMove={moveEntry}
              initialView={initial.timeline}
              onViewChange={setTimelinePos}
              hasFilters={hasFilters}
              preview={editor ? editPreview : null}
            />
            <p className="stage-hint">
              Scroll to zoom · drag to pan · double-click to add a memory · <kbd>Shift</kbd>-drag to draw a period ·
              drag a memory to change its date
            </p>
          </div>
          {view === "list" && (
            <ListView entries={visible} selectedId={selectedId} onOpen={(e) => openEntry(e, { fly: false })} onAdd={() => startCreate()} />
          )}
          {view === "insights" && (
            <InsightsView
              entries={visible}
              types={types}
              birthDate={settings.birthDate}
              onJump={(start, end) => onTimeline((tl) => tl.flyTo(start, end, 0.05))}
              onOpen={(e) => openEntry(e, { fly: false })}
              onFilter={toggleTagFilter}
            />
          )}
        </main>

        {panelOpen && (
          <aside className="panel" aria-label={editor ? "Edit memory" : "Memory details"}>
            {editor ? (
              <EntryForm
                key={editor.id ?? "new"}
                entry={editing}
                draft={editor.draft}
                onCancel={() => setEditor(null)}
                onSaved={(saved) => {
                  localStorage.setItem(LAST_TYPE_KEY, String(saved.typeId));
                  setEditor(null);
                  setSelectedId(saved.id);
                }}
                onDelete={deleteSelected}
                onPreview={setEditPreview}
              />
            ) : (
              <DetailPanel
                key={selected.id}
                entry={selected}
                birthDate={settings.birthDate}
                onClose={() => setSelectedId(null)}
                onEdit={() => setEditor({ id: selected.id })}
                onDelete={() => deleteSelected(selected)}
                onStep={step}
                onShowOnTimeline={view !== "timeline" ? () => openEntry(selected, { switchView: true }) : null}
                onFilter={toggleTagFilter}
              />
            )}
          </aside>
        )}
      </div>

      {dialog === "palette" && (
        <CommandPalette
          entries={entries}
          onClose={() => setDialog(null)}
          onOpenEntry={(e) => openEntry(e, { switchView: view !== "list" })}
          onJump={(range) => onTimeline((tl) => tl.flyTo(range.start.getTime(), range.end.getTime(), range.precision === "day" ? 6 : 0.15))}
          commands={[
            { label: "New memory", hint: "N", icon: "plus", run: () => startCreate() },
            { label: "Go to today", hint: "T", icon: "today", run: () => onTimeline((tl) => tl.goToday()) },
            { label: "Show whole life", hint: "0", icon: "fit", run: () => onTimeline((tl) => tl.fitAll()) },
            { label: "Random memory", hint: "R", icon: "shuffle", run: randomMemory },
            { label: "Timeline view", hint: "1", icon: "timeline", run: () => setView("timeline") },
            { label: "List view", hint: "2", icon: "list", run: () => setView("list") },
            { label: "Insights view", hint: "3", icon: "chart", run: () => setView("insights") },
            { label: "Manage entry types", icon: "layers", run: () => setDialog("types") },
            { label: "Settings, export & import", icon: "settings", run: () => setDialog("settings") },
            { label: "Keyboard shortcuts", hint: "?", icon: "keyboard", run: () => setDialog("help") },
            {
              label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
              icon: theme === "dark" ? "sun" : "moon",
              run: () => setTheme(theme === "dark" ? "light" : "dark"),
            },
          ]}
        />
      )}
      {dialog === "types" && <TypeManager onClose={() => setDialog(null)} />}
      {dialog === "settings" && <SettingsDialog onClose={() => setDialog(null)} theme={themeSetting} onTheme={setTheme} />}
      {dialog === "help" && <HelpDialog onClose={() => setDialog(null)} />}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ToastProvider>
  );
}
