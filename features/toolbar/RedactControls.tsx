"use client";

import React from "react";
import { ShieldAlert, Check, Trash2, Loader2 } from "lucide-react";

export interface RedactControlsProps {
  pendingCount: number;
  overlayText: string;
  onOverlayTextChange: (val: string) => void;
  color: string;
  onColorChange: (hex: string) => void;
  applying?: boolean;
  onApplyAll: () => void;
  onClearAll: () => void;
  disabled?: boolean;
}

const REDACT_COLORS = [
  { label: "Tam Siyah", value: "#000000" },
  { label: "Koyu Antrasit", value: "#18181b" },
  { label: "Koyu Kırmızı", value: "#991b1b" },
];

export function RedactControls({
  pendingCount,
  overlayText,
  onOverlayTextChange,
  color,
  onColorChange,
  applying = false,
  onApplyAll,
  onClearAll,
  disabled = false,
}: RedactControlsProps) {
  return (
    <div className="flex items-center gap-2 shrink-0 animate-in fade-in duration-100">
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs font-semibold select-none">
        <ShieldAlert size={13} />
        <span>Kalıcı Sansür</span>
      </div>

      {/* Bar Color */}
      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8">
        {REDACT_COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            title={c.label}
            disabled={disabled}
            onClick={() => onColorChange(c.value)}
            style={{ backgroundColor: c.value }}
            className={`w-4 h-4 rounded-full transition-transform ${
              color.toLowerCase() === c.value
                ? "ring-2 ring-rose-500 ring-offset-1 dark:ring-offset-slate-900 scale-110"
                : "opacity-80 hover:opacity-100"
            }`}
          />
        ))}
      </div>

      {/* Optional Overlay Label */}
      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8">
        <span className="text-[10px] text-muted-foreground font-semibold">Etiket</span>
        <input
          type="text"
          aria-label="Sansür etiketi"
          placeholder="Örn: GİZLİ"
          value={overlayText}
          disabled={disabled}
          onChange={(e) => onOverlayTextChange(e.target.value)}
          className="w-24 text-xs bg-transparent text-slate-800 dark:text-slate-100 outline-none"
        />
      </div>

      <span className="text-xs text-muted-foreground hidden lg:inline select-none">
        {pendingCount > 0
          ? `${pendingCount} alan işaretlendi — alttaki metin ve linkler kalıcı silinecek`
          : "Sansürlenecek alanı sürükleyip seçin"}
      </span>

      {pendingCount > 0 && (
        <>
          <button
            type="button"
            disabled={disabled || applying}
            onClick={onApplyAll}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors disabled:opacity-50"
          >
            {applying ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            <span>Kalıcı Uygula ({pendingCount})</span>
          </button>
          <button
            type="button"
            disabled={disabled || applying}
            onClick={onClearAll}
            title="Bekleyen sansür işaretlerini temizle"
            className="h-8 px-2 inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
          >
            <Trash2 size={13} />
          </button>
        </>
      )}
    </div>
  );
}
