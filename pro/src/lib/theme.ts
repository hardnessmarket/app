import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "hardnessmarket:theme";

/** The theme set on <html> by the inline script in index.html (saved choice, else the system's). */
const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
      return next;
    });
  }, []);
  return { theme, toggle };
}
