import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const KEY = "core-memory:theme";
const query = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

const subscribe = (notify) => {
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
};
const systemPrefersDark = () => Boolean(query?.matches);

/** Returns [setting, setSetting, resolved]: setting is "system" | "light" | "dark", resolved is what is shown. */
export default function useTheme() {
  const [setting, setSetting] = useState(() => {
    const stored = localStorage.getItem(KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  });
  const systemDark = useSyncExternalStore(subscribe, systemPrefersDark);
  const resolved = setting === "system" ? (systemDark ? "dark" : "light") : setting;

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  const update = useCallback((next) => {
    if (next === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
    setSetting(next);
  }, []);

  return [setting, update, resolved];
}
