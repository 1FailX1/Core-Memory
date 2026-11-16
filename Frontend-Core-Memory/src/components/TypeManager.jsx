import { useMemo, useState } from "react";
import Dialog from "./Dialog.jsx";
import Icon from "./Icon.jsx";
import Shape from "./Shape.jsx";
import { useStore, useToast } from "../state/contexts.js";
import { SWATCHES, toHex, typeColor } from "../lib/colors.js";

const SHAPES = ["circle", "ring", "diamond", "square", "star", "triangle"];
const KINDS = [
  { id: "event", label: "Moment", hint: "one point in time" },
  { id: "period", label: "Period", hint: "a bar under the axis" },
  { id: "era", label: "Life chapter", hint: "a band on the axis" },
];

function TypeRow({ type, count, index, total, others, onMove }) {
  const { saveType, deleteType } = useStore();
  const toast = useToast();
  const [name, setName] = useState(type.name);
  const [deleting, setDeleting] = useState(false);
  const [target, setTarget] = useState(others[0]?.id ?? "");
  const color = typeColor(type);

  const patch = async (changes) => {
    try {
      await saveType(type.id, changes);
    } catch (e) {
      toast(e.fields ? Object.values(e.fields).join(" ") : e.message, { kind: "error" });
      setName(type.name);
    }
  };

  const remove = async () => {
    try {
      await deleteType(type.id, count > 0 ? Number(target) : undefined);
      toast(`Deleted “${type.name}”`, { kind: "success" });
    } catch (e) {
      toast(e.message, { kind: "error" });
    }
  };

  return (
    <li className="type-row">
      <div className="type-row-main">
        <div className="type-row-order">
          <button className="icon-btn icon-btn-sm" disabled={index === 0} onClick={() => onMove(index, -1)} aria-label="Move up" title="More important">
            <Icon name="chevronUp" size={14} />
          </button>
          <button className="icon-btn icon-btn-sm" disabled={index === total - 1} onClick={() => onMove(index, 1)} aria-label="Move down" title="Less important">
            <Icon name="chevronDown" size={14} />
          </button>
        </div>

        <label className="type-row-color" style={{ "--c": color }} title="Colour">
          <input type="color" value={toHex(color)} onChange={(e) => patch({ color: e.target.value })} />
        </label>

        <input
          className="input type-row-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== type.name && patch({ name })}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label="Type name"
        />

        <select className="input type-row-kind" value={type.kind} onChange={(e) => patch({ kind: e.target.value })} aria-label="Kind">
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>

        <div className="type-row-shapes" aria-label="Marker shape">
          {type.kind === "event" ? (
            SHAPES.map((s) => (
              <button key={s} className={type.shape === s ? "is-active" : ""} onClick={() => patch({ shape: s })} aria-label={s} title={s}>
                <Shape shape={s} color={type.shape === s ? color : "var(--muted)"} size={15} outline={false} />
              </button>
            ))
          ) : (
            <span className="type-row-note">{KINDS.find((k) => k.id === type.kind).hint}</span>
          )}
        </div>

        <span className="type-row-count" title={`${count} memories`}>
          {count}
        </span>
        <button className="icon-btn icon-btn-sm" onClick={() => setDeleting((d) => !d)} aria-label={`Delete ${type.name}`} title="Delete type">
          <Icon name="trash" size={15} />
        </button>
      </div>

      {deleting && (
        <div className="type-row-delete">
          {count > 0 ? (
            others.length ? (
              <>
                <span>
                  Move its {count} {count === 1 ? "memory" : "memories"} to
                </span>
                <select className="input input-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
                  {others.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <span>This is the only type and it is in use, so it cannot be deleted.</span>
            )
          ) : (
            <span>Delete “{type.name}”?</span>
          )}
          <span className="grow" />
          <button className="btn btn-sm" onClick={() => setDeleting(false)}>
            Keep
          </button>
          {(count === 0 || others.length > 0) && (
            <button className="btn btn-sm btn-danger" onClick={remove}>
              Delete type
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export default function TypeManager({ onClose }) {
  const { types, entries, saveType, reorderTypes } = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState({ name: "", kind: "event", color: SWATCHES[8], shape: "circle" });

  const counts = useMemo(() => {
    const map = new Map();
    for (const e of entries) map.set(e.type.id, (map.get(e.type.id) ?? 0) + 1);
    return map;
  }, [entries]);

  const move = (index, direction) => {
    const ids = types.map((t) => t.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + direction, 0, id);
    reorderTypes(ids);
  };

  const add = async (e) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    try {
      await saveType(null, draft);
      setDraft((d) => ({ ...d, name: "", color: SWATCHES[(SWATCHES.indexOf(d.color) + 3) % SWATCHES.length] }));
    } catch (err) {
      toast(err.fields ? Object.values(err.fields).join(" ") : err.message, { kind: "error" });
    }
  };

  return (
    <Dialog title="Entry types" onClose={onClose} wide>
      <div className="dialog-body">
        <p className="dialog-intro">
          Types decide how a memory is drawn. Order matters: when the timeline is crowded, types higher in this list keep
          their labels first.
        </p>
        <ul className="type-list">
          {types.map((t, i) => (
            <TypeRow
              key={t.id}
              type={t}
              index={i}
              total={types.length}
              count={counts.get(t.id) ?? 0}
              others={types.filter((o) => o.id !== t.id)}
              onMove={move}
            />
          ))}
        </ul>

        <form className="type-add" onSubmit={add}>
          <label className="type-row-color" style={{ "--c": draft.color }} title="Colour">
            <input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} />
          </label>
          <input className="input" placeholder="New type, e.g. Travel" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={100} />
          <select className="input type-row-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} aria-label="Kind">
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
          <button className="btn btn-primary" disabled={!draft.name.trim()}>
            <Icon name="plus" size={16} />
            Add type
          </button>
        </form>
      </div>
    </Dialog>
  );
}
