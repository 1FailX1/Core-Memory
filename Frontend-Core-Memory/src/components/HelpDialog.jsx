import Dialog from "./Dialog.jsx";

const GROUPS = [
  {
    title: "Timeline",
    rows: [
      ["Scroll / pinch", "Zoom toward the cursor"],
      ["Drag, or Shift + scroll", "Pan through time"],
      ["Double-click", "Add a memory on that day"],
      ["Shift + drag", "Draw a period"],
      ["Drag a memory", "Change its date (edges of a bar resize it)"],
      ["+  /  −", "Zoom in / out"],
      ["←  /  →", "Pan"],
      ["T", "Go to today"],
      ["0", "Show whole life"],
    ],
  },
  {
    title: "Anywhere",
    rows: [
      ["Ctrl K  or  /", "Search, jump to a date, run a command"],
      ["N", "New memory"],
      ["E", "Edit the open memory"],
      ["Del", "Delete the open memory (undo available)"],
      ["Shift ←  /  Shift →", "Previous / next memory"],
      ["R", "Random memory"],
      ["1  2  3", "Timeline · List · Insights"],
      ["Ctrl Enter", "Save while editing"],
      ["Esc", "Close what is open"],
    ],
  },
];

export default function HelpDialog({ onClose }) {
  return (
    <Dialog title="Keyboard & mouse" onClose={onClose} wide>
      <div className="dialog-body help-grid">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.rows.map(([keys, what]) => (
                <div key={keys}>
                  <dt>
                    {keys.split("  ").map((k, i) => (k === "/" || k === "or" ? <span key={i}>{k}</span> : <kbd key={i}>{k}</kbd>))}
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
