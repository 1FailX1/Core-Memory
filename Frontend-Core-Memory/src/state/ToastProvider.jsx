import { useCallback, useRef, useState } from "react";
import { ToastContext } from "./contexts.js";
import Icon from "../components/Icon.jsx";

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (message, { kind = "info", action = null, duration } = {}) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, message, kind, action }]);
      setTimeout(() => dismiss(id), duration ?? (action ? 7000 : kind === "error" ? 6500 : 3200));
      return id;
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.kind === "error" && <Icon name="alert" size={16} />}
            {t.kind === "success" && <Icon name="check" size={16} />}
            <span>{t.message}</span>
            {t.action && (
              <button
                className="toast-action"
                onClick={() => {
                  t.action.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
