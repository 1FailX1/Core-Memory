import { useRef, useState } from "react";
import Dialog from "./Dialog.jsx";
import Icon from "./Icon.jsx";
import { useStore, useToast } from "../state/contexts.js";
import { api } from "../lib/api.js";
import { toDayString, today } from "../lib/dates.js";
import { downloadText, toCsv } from "../lib/text.js";

const THEMES = [
  { id: "system", label: "System", icon: "monitor" },
  { id: "light", label: "Light", icon: "sun" },
  { id: "dark", label: "Dark", icon: "moon" },
];

export default function SettingsDialog({ onClose, theme, onTheme }) {
  const { settings, saveSettings, entries, reload } = useStore();
  const toast = useToast();
  const [birthDate, setBirthDate] = useState(settings.birthDate ?? "");
  const [pendingImport, setPendingImport] = useState(null); // { data, name }
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const stamp = toDayString(today());

  const saveBirthDate = async (value) => {
    setBirthDate(value);
    try {
      await saveSettings({ birthDate: value || null });
    } catch (e) {
      toast(e.fields?.birthDate ?? e.message, { kind: "error" });
    }
  };

  const exportJson = async () => {
    try {
      downloadText(`core-memory-${stamp}.json`, JSON.stringify(await api.exportAll(), null, 2));
    } catch (e) {
      toast(e.message, { kind: "error" });
    }
  };

  const exportCsv = () => {
    const rows = entries.map((e) => ({
      title: e.title, type: e.type.name, dateStart: e.dateStart, dateEnd: e.dateEnd ?? "", precision: e.datePrecision,
      place: e.place ?? "", people: e.people, tags: e.tags, description: e.description ?? "",
    }));
    const csv = toCsv(rows, ["title", "type", "dateStart", "dateEnd", "precision", "place", "people", "tags", "description"]);
    // The BOM makes Excel read the file as UTF-8.
    downloadText(`core-memory-${stamp}.csv`, "﻿" + csv, "text/csv;charset=utf-8");
  };

  const pickFile = async (file) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data?.entries) || !Array.isArray(data?.types)) throw new Error("not an export");
      setPendingImport({ data, name: file.name });
    } catch {
      toast("That file is not a Core Memory export.", { kind: "error" });
    }
  };

  const runImport = async (mode) => {
    setBusy(true);
    try {
      const result = await api.importAll(pendingImport.data, mode);
      await reload();
      const parts = [`${result.createdEntries} added`];
      if (result.skippedDuplicates) parts.push(`${result.skippedDuplicates} already there`);
      if (result.failed.length) parts.push(`${result.failed.length} skipped as invalid`);
      toast(`Import finished: ${parts.join(", ")}.`, { kind: result.failed.length ? "info" : "success", duration: 7000 });
      setPendingImport(null);
    } catch (e) {
      toast(e.message, { kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Settings" onClose={onClose}>
      <div className="dialog-body settings">
        <section>
          <h3>About you</h3>
          <label className="field">
            <span className="field-label">Date of birth</span>
            <input className="input" type="date" value={birthDate} max={stamp} onChange={(e) => saveBirthDate(e.target.value)} />
            <span className="field-hint">Starts the timeline at your birth and shows how old you were at each memory.</span>
          </label>
        </section>

        <section>
          <h3>Appearance</h3>
          <div className="segmented">
            {THEMES.map((t) => (
              <button key={t.id} className={theme === t.id ? "is-active" : ""} onClick={() => onTheme(t.id)}>
                <Icon name={t.icon} size={15} />
                {t.label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Your data</h3>
          <p className="field-hint">
            {entries.length} memories. Exports contain everything except the photo files themselves.
          </p>
          <div className="button-row">
            <button className="btn" onClick={exportJson}>
              <Icon name="download" size={16} />
              Export backup (JSON)
            </button>
            <button className="btn" onClick={exportCsv}>
              <Icon name="download" size={16} />
              Export spreadsheet (CSV)
            </button>
            <button className="btn" onClick={() => fileRef.current.click()}>
              <Icon name="upload" size={16} />
              Import backup…
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ""; }} />
          </div>

          {pendingImport && (
            <div className="import-confirm">
              <p>
                <b>{pendingImport.name}</b> holds {pendingImport.data.entries.length} memories and{" "}
                {pendingImport.data.types.length} types. A copy of the database is saved before anything changes.
              </p>
              <div className="button-row">
                <button className="btn btn-primary" disabled={busy} onClick={() => runImport("merge")}>
                  Add to my memories
                </button>
                <button
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => window.confirm(`Replace all ${entries.length} current memories with the contents of this file?`) && runImport("replace")}
                >
                  Replace everything
                </button>
                <button className="btn" disabled={busy} onClick={() => setPendingImport(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}
