"use client";

import React from "react";
import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  Copy,
  Trash2,
  X
} from "lucide-react";
import type { MultiAlignAction } from "@/lib/pdf-workspace-helpers";

export interface MultiSelectControlsProps {
  count: number;
  onAlign: (action: MultiAlignAction) => void;
  onDuplicateAll: () => void;
  onDeleteAll: () => void;
  onClear: () => void;
  disabled?: boolean;
}

export function MultiSelectControls({
  count,
  onAlign,
  onDuplicateAll,
  onDeleteAll,
  onClear,
  disabled = false
}: MultiSelectControlsProps) {
  return (
    <div className="flex items-center gap-1.5 shrink-0 animate-in fade-in duration-100 bg-violet-50/80 dark:bg-violet-950/45 border border-violet-200/80 dark:border-violet-800/60 rounded-md px-2 py-0.5">
      <span className="text-xs font-semibold text-violet-900 dark:text-violet-200 pr-1.5 border-r border-violet-200 dark:border-violet-800/60 whitespace-nowrap">
        {count} öğe seçili
      </span>

      {/* Horizontal Align */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          disabled={disabled}
          title="Sola hizala"
          onClick={() => onAlign("left")}
          className="h-7 w-7 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300"
        >
          <AlignStartVertical size={14} />
        </button>
        <button
          type="button"
          disabled={disabled}
          title="Yatay ortala"
          onClick={() => onAlign("centerH")}
          className="h-7 w-7 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300"
        >
          <AlignCenterVertical size={14} />
        </button>
        <button
          type="button"
          disabled={disabled}
          title="Sağa hizala"
          onClick={() => onAlign("right")}
          className="h-7 w-7 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300"
        >
          <AlignEndVertical size={14} />
        </button>
      </div>

      <div className="h-4 w-px bg-violet-200 dark:bg-violet-800/60" />

      {/* Vertical Align */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          disabled={disabled}
          title="Üste hizala"
          onClick={() => onAlign("top")}
          className="h-7 w-7 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300"
        >
          <AlignStartHorizontal size={14} />
        </button>
        <button
          type="button"
          disabled={disabled}
          title="Dikey ortala"
          onClick={() => onAlign("centerV")}
          className="h-7 w-7 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300"
        >
          <AlignCenterHorizontal size={14} />
        </button>
        <button
          type="button"
          disabled={disabled}
          title="Alta hizala"
          onClick={() => onAlign("bottom")}
          className="h-7 w-7 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300"
        >
          <AlignEndHorizontal size={14} />
        </button>
      </div>

      {/* Distribute (3+ items) */}
      {count >= 3 && (
        <>
          <div className="h-4 w-px bg-violet-200 dark:bg-violet-800/60" />
          <button
            type="button"
            disabled={disabled}
            title="Yatay eşit dağıt"
            onClick={() => onAlign("distributeH")}
            className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded"
          >
            <AlignHorizontalSpaceAround size={14} />
            <span className="hidden lg:inline">Yatay Dağıt</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            title="Dikey eşit dağıt"
            onClick={() => onAlign("distributeV")}
            className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded"
          >
            <AlignVerticalSpaceAround size={14} />
            <span className="hidden lg:inline">Dikey Dağıt</span>
          </button>
        </>
      )}

      <div className="h-4 w-px bg-violet-200 dark:bg-violet-800/60" />

      <button
        type="button"
        disabled={disabled}
        title="Seçilileri çoğalt (Ctrl+D)"
        onClick={onDuplicateAll}
        className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 rounded"
      >
        <Copy size={13} />
        <span className="hidden sm:inline">Çoğalt</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        title="Seçilileri sil (Delete)"
        onClick={onDeleteAll}
        className="h-7 px-1.5 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
      >
        <Trash2 size={13} />
        <span className="hidden sm:inline">Sil</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        title="Çoklu seçimi kapat (Esc)"
        onClick={onClear}
        className="h-7 w-7 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800 rounded"
      >
        <X size={13} />
      </button>
    </div>
  );
}
