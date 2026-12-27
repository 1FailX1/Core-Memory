import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon.jsx";
import Shape from "./Shape.jsx";
import { ColorField, Field, ImagePicker, TagInput } from "./fields.jsx";
import { useStore, useToast } from "../state/contexts.js";
import { typeColor, validColor } from "../lib/colors.js";
import {
  DAY, SEASONS, formatDay, formatFuzzy, monthLong, normalizeToPrecision, parseDay, seasonOf, spanEnd, toDayString, today,
} from "../lib/dates.js";

const PRECISION_LABELS = { day: "Exact day", month: "Month", season: "Season", year: "Year" };
const KIND_HINT = { event: "a moment", period: "a period", era: "a life chapter" };
const MONTHS = Array.from({ length: 12 }, (_, m) => monthLong(new Date(2024, m, 1)));

/** Start-date input that changes shape with how exactly the date is known. */
function FuzzyDateInput({ value, precision, onChange }) {
  const date = parseDay(value) ?? today();
  const year = date.getFullYear();
  const setYear = (y) => {
    if (!Number.isFinite(y)) return;
    const next = precision === "season" ? new Date(y, seasonOf(date).season.month, 1) : new Date(y, date.getMonth(), 1);
    onChange(toDayString(normalizeToPrecision(next, precision)));
  };
  const yearInput = (
    <input className="input input-year" type="number" min="1000" max="2999" value={year} onChange={(e) => setYear(e.target.valueAsNumber)} aria-label="Year" />
  );

  if (precision === "day") {
    return <input className="input" type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value)} required />;
  }
  if (precision === "month") {
    return (
      <div className="input-row">
        <select className="input" value={date.getMonth()} onChange={(e) => onChange(toDayString(new Date(year, +e.target.value, 1)))} aria-label="Month">
          {MONTHS.map((name, m) => (
            <option key={m} value={m}>
              {name}
            </option>
          ))}
        </select>
        {yearInput}
      </div>
    );
  }
  if (precision === "season") {
    const current = seasonOf(date);
    return (
      <div className="input-row">
        <select
          className="input"
          value={current.season.key}
          onChange={(e) => onChange(toDayString(new Date(current.year, SEASONS.find((s) => s.key === e.target.value).month, 1)))}
          aria-label="Season"
        >
          {SEASONS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <input
          className="input input-year"
          type="number"
          min="1000"
          max="2999"
          value={current.year}
          onChange={(e) => Number.isFinite(e.target.valueAsNumber) && onChange(toDayString(new Date(e.target.valueAsNumber, current.season.month, 1)))}
          aria-label="Year"
        />
      </div>
    );
  }
  return yearInput;
}

/** Create or edit a memory. `entry` is the existing one, or null with a `draft` of prefilled fields. */
export default function EntryForm({ entry, draft, onCancel, onSaved, onDelete, onPreview }) {
  const { types, typesById, entries, saveEntry } = useStore();
  const toast = useToast();

  const [form, setForm] = useState(() => ({
    title: entry?.title ?? "",
    description: entry?.description ?? "",
    typeId: entry?.typeId ?? draft?.typeId ?? types[0]?.id ?? null,
    dateStart: entry?.dateStart ?? draft?.dateStart ?? toDayString(today()),
    dateEnd: entry?.dateEnd ?? draft?.dateEnd ?? null,
    datePrecision: entry?.datePrecision ?? "day",
    color: entry?.ownColor ?? null,
    tags: entry?.tags ?? [],
    people: entry?.people ?? [],
    place: entry?.place ?? "",
    images: entry?.images ?? [],
  }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: typeof value === "function" ? value(f[key]) : value }));
  const type = typesById.get(form.typeId) ?? types[0];
  const isSpan = type && type.kind !== "event";

  // Tell the timeline which day or period is being edited, so it can mark it while the form is open.
  const previewColor = validColor(form.color) ?? (type ? typeColor(type) : null);
  useEffect(() => {
    if (!onPreview) return;
    const startDate = parseDay(form.dateStart);
    if (!startDate) {
      onPreview(null);
      return;
    }
    const start = startDate.getTime();
    let end;
    let label;
    if (isSpan) {
      const endDate = parseDay(form.dateEnd);
      end = endDate && endDate >= startDate ? endDate.getTime() + DAY : Math.max(today().getTime() + DAY, start + DAY);
      label = `${formatDay(startDate)} – ${endDate && endDate >= startDate ? formatDay(endDate) : "present"}`;
    } else {
      end = spanEnd(startDate, form.datePrecision).getTime();
      label = formatFuzzy(startDate, form.datePrecision);
    }
    onPreview({ start, end, label, color: previewColor });
  }, [onPreview, form.dateStart, form.dateEnd, form.datePrecision, isSpan, previewColor]);
  useEffect(() => () => onPreview?.(null), [onPreview]);

  const knownTags = useMemo(() => [...new Set(entries.flatMap((e) => e.tags))].sort(), [entries]);
  const knownPeople = useMemo(() => [...new Set(entries.flatMap((e) => e.people))].sort(), [entries]);
  const knownPlaces = useMemo(() => [...new Set(entries.map((e) => e.place).filter(Boolean))].sort(), [entries]);

  const submit = async (e) => {
    e.preventDefault();
    if (saving || uploading) return;
    const local = {};
    if (!form.title.trim()) local.title = "Give this memory a title.";
    if (!parseDay(form.dateStart)) local.dateStart = "Pick a date.";
    if (isSpan && form.dateEnd && form.dateEnd < form.dateStart) local.dateEnd = "The end cannot be before the start.";
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    setSaving(true);
    try {
      const saved = await saveEntry(entry?.id ?? null, {
        ...form,
        datePrecision: isSpan ? "day" : form.datePrecision,
        dateEnd: isSpan ? form.dateEnd || null : null,
      });
      toast(entry ? "Changes saved" : "Memory added", { kind: "success" });
      onSaved(saved);
    } catch (err) {
      setErrors(err.fields ?? {});
      toast(err.message, { kind: "error" });
      setSaving(false);
    }
  };

  return (
    <form
      className="panel-form"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e);
      }}
      noValidate
    >
      <div className="panel-head">
        <h2 className="panel-heading">{entry ? "Edit memory" : "New memory"}</h2>
        <button type="button" className="icon-btn" onClick={onCancel} title="Cancel  (Esc)" aria-label="Cancel">
          <Icon name="x" />
        </button>
      </div>

      <div className="panel-body">
        <Field label="Title" error={errors.title}>
          <input
            className="input input-title"
            value={form.title}
            onChange={(e) => set("title")(e.target.value)}
            placeholder="What happened?"
            autoFocus
            maxLength={255}
          />
        </Field>

        <Field label="Type" error={errors.typeId} hint={type ? `${type.name} is ${KIND_HINT[type.kind]}.` : null}>
          <div className="type-picker" role="radiogroup" aria-label="Type">
            {types.map((t) => (
              <button
                type="button"
                key={t.id}
                role="radio"
                aria-checked={t.id === form.typeId}
                className={`chip chip-type ${t.id === form.typeId ? "is-picked" : ""}`}
                onClick={() => set("typeId")(t.id)}
              >
                <Shape shape={t.kind === "event" ? t.shape : "square"} color={typeColor(t)} size={13} outline={false} />
                {t.name}
              </button>
            ))}
          </div>
        </Field>

        {isSpan ? (
          <div className="field-pair">
            <Field label="From" error={errors.dateStart}>
              <input className="input" type="date" value={form.dateStart ?? ""} onChange={(e) => set("dateStart")(e.target.value)} />
            </Field>
            <Field label="Until" error={errors.dateEnd} hint={form.dateEnd ? null : "Empty means still ongoing."}>
              <input className="input" type="date" value={form.dateEnd ?? ""} min={form.dateStart ?? undefined} onChange={(e) => set("dateEnd")(e.target.value || null)} />
            </Field>
          </div>
        ) : (
          <div className="field">
            <span className="field-label">When</span>
            <div className="segmented" role="radiogroup" aria-label="How exactly do you know the date?">
              {Object.entries(PRECISION_LABELS).map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  role="radio"
                  aria-checked={form.datePrecision === key}
                  className={form.datePrecision === key ? "is-active" : ""}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      datePrecision: key,
                      dateStart: toDayString(normalizeToPrecision(parseDay(f.dateStart) ?? today(), key)),
                    }))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <FuzzyDateInput value={form.dateStart} precision={form.datePrecision} onChange={set("dateStart")} />
            {errors.dateStart && <span className="field-error">{errors.dateStart}</span>}
          </div>
        )}

        <Field label="What do you remember?" hint="Markdown works: **bold**, *italic*, lists, links.">
          <textarea className="input" rows={6} value={form.description} onChange={(e) => set("description")(e.target.value)} placeholder="The details you would otherwise forget…" />
        </Field>

        <div className="field">
          <span className="field-label">Photos</span>
          <ImagePicker images={form.images} onChange={set("images")} onBusy={setUploading} />
          {errors.images && <span className="field-error">{errors.images}</span>}
        </div>

        <Field label="People" error={errors.people}>
          <TagInput values={form.people} onChange={set("people")} suggestions={knownPeople} placeholder="Who was there? Press Enter after each name" />
        </Field>

        <Field label="Tags" error={errors.tags}>
          <TagInput values={form.tags} onChange={set("tags")} suggestions={knownTags} placeholder="school, travel, first…" prefix="#" />
        </Field>

        <Field label="Place" error={errors.place}>
          <input className="input" value={form.place} onChange={(e) => set("place")(e.target.value)} list="known-places" placeholder="Where was it?" maxLength={255} />
          <datalist id="known-places">
            {knownPlaces.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </Field>

        <div className="field">
          <span className="field-label">Colour</span>
          <ColorField value={form.color} onChange={set("color")} inherit={typeColor(type)} inheritLabel="Type colour" />
        </div>
      </div>

      <div className="panel-foot">
        <button type="submit" className="btn btn-primary" disabled={saving || uploading} title="Save  (Ctrl Enter)">
          <Icon name="check" size={16} />
          {uploading ? "Uploading photos…" : saving ? "Saving…" : entry ? "Save changes" : "Add memory"}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <span className="grow" />
        {entry && (
          <button type="button" className="btn btn-danger-ghost" onClick={() => onDelete(entry)}>
            <Icon name="trash" size={16} />
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
