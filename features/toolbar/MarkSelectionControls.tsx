"use client";

import React from "react";
import {
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Copy,
  Trash2,
  Check
} from "lucide-react";
import type { Mark } from "@/lib/documents";

export interface MarkSelectionControlsProps {
  mark: Mark;
  onUpdate: (updates: Partial<Mark>) => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDone: () => void;
  disabled?: boolean;
}

export function MarkSelectionControls({
  mark,
  onUpdate,
  onBringForward,
  onSendBackward,
  onToggleLock,
  onDuplicate,
  onDelete,
  onDone,
  disabled = false
}: MarkSelectionControlsProps) {
  const isDraw = mark.kind === "draw";
  const opacityPercent = Math.round((mark.opacity ?? 1) * 100);

  return (
    <div className="flex items-center gap-2 shrink-0 animate-in fade-in duration-100">
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 px-1 select-none">
        {isDraw ? "Çizim:" : "Vurgu:"}
      </span>

      {/* Color */}
      <div className="flex items-center gap-1.5 px-1.5 h-8 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md">
        <input
          type="color"
          aria-label="Renk"
          value={mark.color || "#30294d"}
          disabled={disabled}
          onChange={(e) => onUpdate({ color: e.target.value })}
          className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 m-0"
        />
        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 uppercase hidden sm:inline">
          {(mark.color || "#30294d").slice(0, 7)}
        </span>
      </div>

      {/* Stroke thickness for draw */}
      {isDraw && (
        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8 text-xs text-slate-700 dark:text-slate-200">
          <span className="text-[11px] text-muted-foreground">Kalınlık</span>
          <input
            type="range"
            aria-label="Çizim kalınlığı"
            min={1}
            max={24}
            step={1}
            value={mark.size || 2}
            disabled={disabled}
            onChange={(e) => onUpdate({ size: Number(e.target.value) })}
            className="w-16 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
          />
          <span className="w-8 font-mono text-[11px] text-right">{mark.size || 2}px</span>
        </div>
      )}

      {/* Opacity */}
      <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8 text-xs text-slate-700 dark:text-slate-200">
        <span className="text-[11px] text-muted-foreground">Opaklık</span>
        <input
          type="range"
          aria-label="Opaklık"
          min={10}
          max={100}
          step={5}
          value={opacityPercent}
          disabled={disabled}
          onChange={(e) => onUpdate({ opacity: Number(e.target.value) / 100 })}
          className="w-14 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
        />
        <span className="w-7 font-mono text-[11px] text-right">%{opacityPercent}</span>
      </div>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      <button
        type="button"
        disabled={disabled}
        onClick={onBringForward}
        title="Öne getir (Katman yukarı)"
        className="h-8 px-2 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
      >
        <ArrowUp size={13} />
        <span className="hidden lg:inline">Öne</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onSendBackward}
        title="Arkaya gönder (Katman aşağı)"
        className="h-8 px-2 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
      >
        <ArrowDown size={13} />
        <span className="hidden lg:inline">Arkaya</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onToggleLock}
        title={mark.locked ? "Kilidi aç" : "Sabitle / Kilitle"}
        className={`h-8 w-8 flex items-center justify-center rounded-md ${
          mark.locked
            ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        }`}
      >
        {mark.locked ? <Lock size={14} /> : <Unlock size={14} />}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onDuplicate}
        title="Çoğalt (Ctrl+D)"
        className="h-8 w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
      >
        <Copy size={13} />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onDelete}
        title="Sil (Delete)"
        className="h-8 px-2 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
      >
        <Trash2 size={14} />
        <span>Sil</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onDone}
        className="h-8 px-2.5 flex items-center gap-1 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md font-medium"
      >
        <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
        <span>Bitti</span>
      </button>
    </div>
  );
}
