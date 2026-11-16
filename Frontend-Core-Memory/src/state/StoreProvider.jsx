import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { DAY, parseDay, spanEnd, today } from "../lib/dates.js";
import { entryColor, validColor } from "../lib/colors.js";
import { fold } from "../lib/fuzzy.js";
import { plainText } from "../lib/text.js";
import { StoreContext, useToast } from "./contexts.js";

const UNTYPED = { id: 0, name: "Untyped", kind: "event", shape: "circle", color: null, position: 999 };
const UNDO_WINDOW_MS = 7000;

/** Adds everything the views need to a raw API entry: resolved type, colour, times, search text. */
function enrich(raw, typesById, now) {
  const type = typesById.get(raw.typeId) ?? UNTYPED;
  const isSpan = type.kind !== "event";
  const startDate = parseDay(raw.dateStart) ?? today();
  const start = startDate.getTime();

  let end;
  let ongoing = false;
  if (isSpan) {
    const endDate = parseDay(raw.dateEnd);
    ongoing = !endDate;
    end = endDate ? endDate.getTime() + DAY : Math.max(now, start + DAY);
    if (end <= start) end = start + DAY;
  } else {
    end = spanEnd(startDate, raw.datePrecision).getTime();
  }

  const description = plainText(raw.description);
  return {
    ...raw,
    tags: raw.tags ?? [],
    people: raw.people ?? [],
    images: raw.images ?? [],
    type,
    kind: type.kind,
    isSpan,
    ongoing,
    /** The entry's own colour if it has a usable one; `color` is what to draw with. */
    ownColor: validColor(raw.color),
    color: entryColor(raw, type),
    start,
    end,
    /** Where a moment's marker sits: the middle of the day (or of the fuzzy span). */
    t: (start + end) / 2,
    priority: type.position,
    hasImage: (raw.images?.length ?? 0) > 0,
    snippet: description,
    searchFields: [
      [fold(raw.title), 3],
      [fold([...(raw.tags ?? []), ...(raw.people ?? []), raw.place ?? ""].join(" ")), 2],
      [fold(type.name), 1.5],
      [fold(description), 1],
      [raw.dateStart ?? "", 1],
    ],
  };
}

export default function StoreProvider({ children }) {
  const toast = useToast();
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  const [rawEntries, setRawEntries] = useState([]);
  const [types, setTypes] = useState([]);
  const [settings, setSettings] = useState({ birthDate: null });
  /** Deletes waiting out their undo window: id → { timer }. */
  const pendingDeletes = useRef(new Map());
  /** Latest entries for event handlers that need a snapshot without re-subscribing. */
  const rawRef = useRef(rawEntries);
  useEffect(() => {
    rawRef.current = rawEntries;
  }, [rawEntries]);

  const reload = useCallback(async () => {
    try {
      const [entries, typeList, prefs] = await Promise.all([api.listEntries(), api.listTypes(), api.getSettings()]);
      setRawEntries(entries);
      setTypes(typeList);
      setSettings(prefs);
      setError(null);
      setStatus("ready");
    } catch (e) {
      setError(e.message);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    // Initial fetch: state is only set after the requests resolve, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  // If the tab closes during an undo window, the delete must still happen.
  useEffect(() => {
    const flush = () => {
      for (const [id, pending] of pendingDeletes.current) {
        clearTimeout(pending.timer);
        api.deleteEntry(id, { keepalive: true }).catch(() => {});
      }
      pendingDeletes.current.clear();
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  const typesById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  const entries = useMemo(() => {
    const now = today().getTime() + DAY;
    return rawEntries.map((raw) => enrich(raw, typesById, now)).sort((a, b) => a.start - b.start || a.id - b.id);
  }, [rawEntries, typesById]);

  const entriesById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  // ----- entries -----

  /** Creates (id == null) or updates an entry. Rejects with ApiError (with .fields) on failure. */
  const saveEntry = useCallback(async (id, payload) => {
    if (id == null) {
      const created = await api.createEntry(payload);
      setRawEntries((list) => [...list, created]);
      return created;
    }
    const updated = await api.updateEntry(id, payload);
    setRawEntries((list) => list.map((e) => (e.id === id ? updated : e)));
    return updated;
  }, []);

  const patchEntryRef = useRef(null);
  /** Optimistic small change (e.g. dragging on the timeline) with rollback and an Undo toast. */
  const patchEntry = useCallback(
    async (id, patch, message) => {
      let before = null;
      setRawEntries((list) =>
        list.map((e) => {
          if (e.id !== id) return e;
          before = e;
          return { ...e, ...patch };
        }),
      );
      try {
        const updated = await api.updateEntry(id, patch);
        setRawEntries((list) => list.map((e) => (e.id === id ? updated : e)));
        if (message && before) {
          const undo = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]]));
          toast(message, { action: { label: "Undo", run: () => patchEntryRef.current(id, undo) } });
        }
      } catch (e) {
        if (before) setRawEntries((list) => list.map((x) => (x.id === id ? before : x)));
        toast(e.message, { kind: "error" });
      }
    },
    [toast],
  );
  // Lets the Undo action call the latest patchEntry without the callback depending on itself.
  useEffect(() => {
    patchEntryRef.current = patchEntry;
  }, [patchEntry]);

  /** Removes the entry at once but only tells the server after the undo window has passed. */
  const deleteEntry = useCallback(
    (id) => {
      const raw = rawRef.current.find((e) => e.id === id);
      if (!raw) return;
      setRawEntries((list) => list.filter((e) => e.id !== id));

      const putBack = () => setRawEntries((list) => (list.some((e) => e.id === id) ? list : [...list, raw]));

      const timer = setTimeout(async () => {
        pendingDeletes.current.delete(id);
        try {
          await api.deleteEntry(id);
        } catch (e) {
          if (e.status !== 404) {
            putBack();
            toast(`Could not delete: ${e.message}`, { kind: "error" });
          }
        }
      }, UNDO_WINDOW_MS);
      pendingDeletes.current.set(id, { timer });

      const undo = () => {
        if (!pendingDeletes.current.has(id)) return;
        clearTimeout(timer);
        pendingDeletes.current.delete(id);
        putBack();
      };
      toast("Memory deleted", { action: { label: "Undo", run: undo }, duration: UNDO_WINDOW_MS });
    },
    [toast],
  );

  // ----- types -----

  const saveType = useCallback(async (id, payload) => {
    if (id == null) {
      const created = await api.createType(payload);
      setTypes((list) => [...list, created]);
      return created;
    }
    const updated = await api.updateType(id, payload);
    setTypes((list) => list.map((t) => (t.id === id ? updated : t)));
    return updated;
  }, []);

  const deleteType = useCallback(async (id, reassignTo) => {
    await api.deleteType(id, reassignTo);
    setTypes((list) => list.filter((t) => t.id !== id));
    if (reassignTo) setRawEntries((list) => list.map((e) => (e.typeId === id ? { ...e, typeId: reassignTo } : e)));
  }, []);

  const reorderTypes = useCallback(
    async (ids) => {
      setTypes((list) => {
        const byId = new Map(list.map((t) => [t.id, t]));
        return ids.map((id, position) => ({ ...byId.get(id), position }));
      });
      try {
        setTypes(await api.orderTypes(ids));
      } catch (e) {
        toast(e.message, { kind: "error" });
        reload();
      }
    },
    [toast, reload],
  );

  // ----- settings -----

  const saveSettings = useCallback(async (patch) => {
    const saved = await api.saveSettings(patch);
    setSettings(saved);
    return saved;
  }, []);

  const value = useMemo(
    () => ({
      status, error, entries, entriesById, types, typesById, settings,
      reload, saveEntry, patchEntry, deleteEntry, saveType, deleteType, reorderTypes, saveSettings,
    }),
    [status, error, entries, entriesById, types, typesById, settings,
      reload, saveEntry, patchEntry, deleteEntry, saveType, deleteType, reorderTypes, saveSettings],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
