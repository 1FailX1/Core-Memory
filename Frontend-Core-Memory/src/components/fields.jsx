import { useId, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { SWATCHES, toHex, validColor } from "../lib/colors.js";
import { api, imageUrl } from "../lib/api.js";
import { prepareImage } from "../lib/images.js";

export function Field({ label, error, hint, children, className = "" }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

/** Chips with free typing; Enter or comma adds, Backspace on an empty box removes the last one. */
export function TagInput({ values, onChange, suggestions = [], placeholder, prefix = "" }) {
  const [text, setText] = useState("");
  const listId = useId();

  const add = (raw) => {
    const value = raw.trim().replace(/^#/, "");
    if (value && !values.some((v) => v.toLowerCase() === value.toLowerCase())) onChange([...values, value]);
    setText("");
  };

  return (
    <div className="taginput" onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
      {values.map((v) => (
        <span key={v} className="tag tag-removable">
          {prefix}
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
            <Icon name="x" size={12} />
          </button>
        </span>
      ))}
      <input
        value={text}
        list={listId}
        placeholder={values.length ? "" : placeholder}
        onChange={(e) => {
          const next = e.target.value;
          if (next.endsWith(",")) add(next.slice(0, -1));
          else setText(next);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && text.trim()) {
            e.preventDefault();
            add(text);
          } else if (e.key === "Backspace" && !text && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={() => text.trim() && add(text)}
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !values.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

/** Swatches plus a free colour picker. `value` null means "inherit" when `inheritLabel` is given. */
export function ColorField({ value, onChange, inherit = null, inheritLabel = null }) {
  const shown = validColor(value) ?? inherit ?? "#6366f1";
  return (
    <div className="colorfield">
      {inheritLabel && (
        <button
          type="button"
          className={`swatch swatch-inherit ${value == null ? "is-active" : ""}`}
          style={{ "--c": inherit }}
          onClick={() => onChange(null)}
          title={inheritLabel}
        >
          <span>{inheritLabel}</span>
        </button>
      )}
      {SWATCHES.map((c) => (
        <button
          type="button"
          key={c}
          className={`swatch ${value && toHex(shown) === c && value != null ? "is-active" : ""}`}
          style={{ "--c": c }}
          onClick={() => onChange(c)}
          aria-label={`Colour ${c}`}
        />
      ))}
      <label className="swatch swatch-custom" title="Custom colour" style={{ "--c": shown }}>
        <input type="color" value={toHex(shown)} onChange={(e) => onChange(e.target.value)} />
        <Icon name="edit" size={12} />
      </label>
    </div>
  );
}

/**
 * Thumbnails of attached photos, with upload by button, drag-and-drop or paste.
 * `onChange` receives either the new list or an updater function, like a state setter.
 */
export function ImagePicker({ images, onChange, onBusy }) {
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState(null);
  const [over, setOver] = useState(false);
  const inputRef = useRef(null);

  const addFiles = async (files) => {
    const list = [...files].filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setError(null);
    setUploading((n) => n + list.length);
    onBusy?.(true);
    for (const file of list) {
      try {
        const { blob, name } = await prepareImage(file);
        const { file: stored } = await api.upload(blob, name);
        // Functional update: several uploads may finish while the form has moved on.
        onChange((current) => [...current, stored]);
      } catch (e) {
        setError(`${file.name}: ${e.message}`);
      } finally {
        setUploading((n) => {
          if (n === 1) onBusy?.(false);
          return n - 1;
        });
      }
    }
  };

  return (
    <div
      className={`imagepicker ${over ? "is-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        addFiles(e.dataTransfer.files);
      }}
      onPaste={(e) => e.clipboardData.files.length && addFiles(e.clipboardData.files)}
    >
      {images.map((file, i) => (
        <div key={file} className="imagepicker-item">
          <img src={imageUrl(file)} alt="" />
          {i === 0 && images.length > 1 && <span className="imagepicker-cover">Cover</span>}
          {i > 0 && (
            <button
              type="button"
              className="imagepicker-first"
              title="Use as cover"
              onClick={() => onChange([file, ...images.filter((f) => f !== file)])}
            >
              <Icon name="arrowUp" size={12} />
            </button>
          )}
          <button type="button" className="imagepicker-remove" aria-label="Remove photo" onClick={() => onChange(images.filter((f) => f !== file))}>
            <Icon name="x" size={12} />
          </button>
        </div>
      ))}
      {Array.from({ length: uploading }, (_, i) => (
        <div key={`u${i}`} className="imagepicker-item imagepicker-loading" />
      ))}
      <button type="button" className="imagepicker-add" onClick={() => inputRef.current.click()}>
        <Icon name="image" size={18} />
        <span>{images.length ? "Add" : "Add photos"}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {error && <p className="field-error imagepicker-error">{error}</p>}
    </div>
  );
}
