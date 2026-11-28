"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mounted, setMounted] = useState(false);

  const applyTheme = (t: "light" | "dark") => {
    const root = document.documentElement;
    if (t === "dark") {
      root.classList.add("dark");
      root.setAttribute("data-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.setAttribute("data-theme", "light");
    }
  };

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem("forma_theme");
    if (saved === "dark" || saved === "light") {
      setTheme(saved);
      applyTheme(saved);
    } else {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const initial = prefersDark ? "dark" : "light";
      setTheme(initial);
      applyTheme(initial);
    }
    const onThemeSync = (e: Event) => {
      const next = (e as CustomEvent<"light" | "dark">).detail;
      if (next === "light" || next === "dark") {
        setTheme(next);
      }
    };
    window.addEventListener("forma-theme-change", onThemeSync);
    return () => window.removeEventListener("forma-theme-change", onThemeSync);
  }, []);

  const changeTheme = (newTheme: "light" | "dark") => {
    setTheme(newTheme);
    localStorage.setItem("forma_theme", newTheme);
    applyTheme(newTheme);
    window.dispatchEvent(new CustomEvent("forma-theme-change", { detail: newTheme }));
  };

  const toggleTheme = () => {
    changeTheme(theme === "dark" ? "light" : "dark");
  };

  return { theme, isDark: theme === "dark", changeTheme, toggleTheme, mounted };
}

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className = "", showLabel }: ThemeToggleProps) {
  const { theme, changeTheme, mounted } = useTheme();

  return (
    <div
      className={"inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 shadow-sm " + className}
      style={{ minHeight: "34px" }}
      role="group"
      aria-label="Tema Seçimi"
    >
      <button
        type="button"
        onClick={() => changeTheme("light")}
        className={
          "flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all " +
          ((!mounted || theme === "light")
            ? "bg-white text-slate-900 shadow-sm border border-slate-200/80"
            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white")
        }
        title="Açık Mod"
      >
        <Sun size={14} className={(!mounted || theme === "light") ? "text-amber-500" : ""} />
        <span>Açık</span>
      </button>
      <button
        type="button"
        onClick={() => changeTheme("dark")}
        className={
          "flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all " +
          ((mounted && theme === "dark")
            ? "bg-slate-900 text-white shadow-sm border border-slate-700"
            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white")
        }
        title="Koyu Mod"
      >
        <Moon size={14} className={(mounted && theme === "dark") ? "text-indigo-400" : ""} />
        <span>Koyu</span>
      </button>
    </div>
  );
}
