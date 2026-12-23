"use client";

import React from "react";
import { MessageSquare, PanelRight } from "lucide-react";

export interface NoteControlsProps {
  color: string;
  onColorChange: (hex: string) => void;
  author: string;
  onAuthorChange: (val: string) => void;
  noteCount: number;
  onOpenCommentsPanel: () => void;
  disabled?: boolean;
}

const NOTE_COLORS = [
  { label: "Sarı Not", value: "#f59e0b" },
  { label: "Mavi Not", value: "#3b82f6" },
  { label: "Kırmızı Uyarı", value: "#ef4444" },
  { label: "Yeşil Onay", value: "#10b981" },
  { label: "Mor İnceleme", value: "#8b5cf6" },
];

export function NoteControls({
  color,
  onColorChange,
  author,
  onAuthorChange,
  noteCount,
  onOpenCommentsPanel,
  disabled = false,
}: NoteControlsProps) {
  return (
    <div className="flex items-center gap-2 shrink-0 animate-in fade-in duration-100">
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-xs font-semibold select-none">
        <MessageSquare size={13} />
        <span>Yapışkan Not</span>
      </div>

      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8">
        {NOTE_COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            title={c.label}
            disabled={disabled}
            onClick={() => onColorChange(c.value)}
            style={{ backgroundColor: c.value }}
            className={`w-4 h-4 rounded-full transition-transform ${
              color.toLowerCase() === c.value
                ? "ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900 scale-110"
                : "opacity-85 hover:opacity-100"
            }`}
          />
        ))}
      </div>

      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8">
        <span className="text-[10px] text-muted-foreground font-semibold">Yazar</span>
        <input
          type="text"
          aria-label="Yorum yazarı"
          value={author}
          disabled={disabled}
          onChange={(e) => onAuthorChange(e.target.value)}
          className="w-28 text-xs bg-transparent text-slate-800 dark:text-slate-100 outline-none"
        />
      </div>

      <span className="text-xs text-muted-foreground hidden lg:inline select-none">
        Not bırakmak istediğiniz yere tıklayın
      </span>

      <button
        type="button"
        onClick={onOpenCommentsPanel}
        className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
      >
        <PanelRight size={13} />
        <span>Yorumlar ({noteCount})</span>
      </button>
    </div>
  );
}
