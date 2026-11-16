import { useEffect, useRef } from "react";
import Icon from "./Icon.jsx";

/** Modal shell: backdrop, title bar, focus on open, click-outside to close. Escape is handled by the app. */
export default function Dialog({ title, onClose, children, wide = false, bare = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => previous instanceof HTMLElement && previous.focus();
  }, []);

  return (
    <div className="backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`dialog ${wide ? "dialog-wide" : ""} ${bare ? "dialog-bare" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        {!bare && (
          <div className="dialog-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
