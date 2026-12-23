"use client";

import React from "react";
import {
  Sparkles,
  Square,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Copy,
  Trash2,
  Check,
  Pipette
} from "lucide-react";
import type { Mark } from "@/lib/documents";

export interface WhiteoutControlsProps {
  mode: "auto" | "solid";
  onModeChange: (mode: "auto" | "solid") => void;
  color: string;
  onColorChange: (color: string) => void;
  opacity: number;
  onOpacityChange: (opacity: number) => void;
  withBorder: boolean;
  onWithBorderChange: (v: boolean) => void;
  onPickEyedropper?: () => void;
  eyedropperActive?: boolean;
  selectedMark?: Mark | null;
  onUpdateMark?: (updates: Partial<Mark>) => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onToggleLock?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onDone?: () => void;
  disabled?: boolean;
}

const COVER_SWATCHES = [
  { label: "Saf Beyaz", value: "#ffffff" },
  { label: "Krem Kağıt", value: "#faf8f2" },
  { label: "Açık Gri", value: "#f1f5f9" },
  { label: "Siyah Kapatıcı (Görsel)", value: "#111827" }
];

export function WhiteoutControls({
  mode,
  onModeChange,
  color,
  onColorChange,
  opacity,
  onOpacityChange,
  withBorder,
  onWithBorderChange,
  onPickEyedropper,
  eyedropperActive = false,
  selectedMark,
  onUpdateMark,
  onBringForward,
  onSendBackward,
  onToggleLock,
  onDuplicate,
  onDelete,
  onDone,
  disabled = false
}: WhiteoutControlsProps) {
  const activeColor = selectedMark ? (selectedMark.color || "#ffffff") : color;
  const activeOpacity = selectedMark ? (selectedMark.opacity ?? 1) : opacity;
  const activeBorder = selectedMark ? Boolean(selectedMark.strokeWidth && selectedMark.strokeWidth > 0) : withBorder;
  const opacityPercent = Math.round(activeOpacity <= 1 ? activeOpacity * 100 : activeOpacity);

  const handleColor = (nextColor: string) => {
    if (selectedMark && onUpdateMark) onUpdateMark({ color: nextColor });
    else {
      onModeChange("solid");
      onColorChange(nextColor);
    }
  };

  const handleOpacity = (nextOp: number) => {
    if (selectedMark && onUpdateMark) onUpdateMark({ opacity: nextOp });
    else onOpacityChange(nextOp);
  };

  const handleBorder = () => {
    const next = !activeBorder;
    if (selectedMark && onUpdateMark) {
      onUpdateMark({ strokeWidth: next ? 1 : 0, borderColor: next ? "#cbd5e1" : undefined });
    } else {
      onWithBorderChange(next);
    }
  };

  return (
    <div className="flex items-center gap-2 shrink-0 animate-in fade-in duration-100">
      {/* Mode toggle (only when drawing new cover) */}
      {!selectedMark ? (
        <div className="flex items-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md p-0.5 h-8">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={mode === "auto"}
            onClick={() => onModeChange("auto")}
            title="Kapatılan alanın çevresindeki gerçek sayfa rengini otomatik örnekler"
            className={`flex items-center gap-1 px-2 h-7 rounded text-xs font-medium transition-colors ${
              mode === "auto"
                ? "bg-white dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200 shadow-xs border border-slate-200/60 dark:border-indigo-400/40"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Sparkles size={12} />
            <span>Otomatik Zemin</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={mode === "solid"}
            onClick={() => onModeChange("solid")}
            title="Seçilen sabit renkle kapat"
            className={`flex items-center gap-1 px-2 h-7 rounded text-xs font-medium transition-colors ${
              mode === "solid"
                ? "bg-white dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200 shadow-xs border border-slate-200/60 dark:border-indigo-400/40"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Square size={12} />
            <span>Sabit Renk</span>
          </button>
        </div>
      ) : (
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 px-1 select-none">
          Kapatıcı:
        </span>
      )}

      {/* Swatches + Custom Color */}
      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8">
        {COVER_SWATCHES.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-label={c.label}
            title={c.label}
            disabled={disabled}
            onClick={() => handleColor(c.value)}
            style={{ backgroundColor: c.value }}
            className={`w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 transition-transform ${
              (selectedMark || mode === "solid") && activeColor.toLowerCase() === c.value.toLowerCase()
                ? "ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900 scale-110"
                : "hover:scale-105"
            }`}
          />
        ))}
        <input
          type="color"
          aria-label="Özel kapatıcı rengi"
          title="Özel renk seç"
          className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0 m-0 ml-0.5"
          value={activeColor}
          disabled={disabled}
          onChange={(e) => handleColor(e.target.value)}
        />
      </div>
      {onPickEyedropper && (
        <button
          type="button"
          aria-label="Damlalık ile sayfadan zemin rengi al"
          aria-pressed={eyedropperActive}
          title="Damlalık: PDF sayfasından renk kopyala"
          disabled={disabled}
          onClick={onPickEyedropper}
          className={`w-8 h-8 flex items-center justify-center rounded-md border transition-colors ${
            eyedropperActive
              ? "bg-indigo-600 text-white border-indigo-500 shadow-xs"
              : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
          }`}
        >
          <Pipette size={14} />
        </button>
      )}

      {/* Opacity */}
      <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8 text-xs text-slate-700 dark:text-slate-200">
        <span className="text-[11px] text-muted-foreground">Opaklık</span>
        <input
          type="range"
          aria-label="Kapatıcı opaklığı"
          min={20}
          max={100}
          step={5}
          value={opacityPercent}
          disabled={disabled}
          onChange={(e) => handleOpacity(Number(e.target.value) / 100)}
          className="w-14 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
        />
        <span className="w-7 text-[11px] font-mono text-slate-600 dark:text-slate-300 text-right">
          %{opacityPercent}
        </span>
      </div>

      {/* Border Toggle */}
      <button
        type="button"
        disabled={disabled}
        aria-pressed={activeBorder}
        onClick={handleBorder}
        title="İnce çerçeve ekle / kaldır"
        className={`h-8 px-2 text-xs rounded-md border transition-colors ${
          activeBorder
            ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 border-indigo-200 dark:border-indigo-400/40 font-medium"
            : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
        }`}
      >
        Çerçeve
      </button>

      {selectedMark && (
        <>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
          {onBringForward && (
            <button
              type="button"
              disabled={disabled}
              onClick={onBringForward}
              title="Öne getir (Katman yukarı)"
              className="h-8 w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
            >
              <ArrowUp size={14} />
            </button>
          )}
          {onSendBackward && (
            <button
              type="button"
              disabled={disabled}
              onClick={onSendBackward}
              title="Arkaya gönder (Katman aşağı)"
              className="h-8 w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
            >
              <ArrowDown size={14} />
            </button>
          )}
          {onToggleLock && (
            <button
              type="button"
              disabled={disabled}
              onClick={onToggleLock}
              title={selectedMark.locked ? "Kilidi aç" : "Sabitle / Kilitle"}
              className={`h-8 w-8 flex items-center justify-center rounded-md ${
                selectedMark.locked
                  ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {selectedMark.locked ? <Lock size={14} /> : <Unlock size={14} />}
            </button>
          )}
          {onDuplicate && (
            <button
              type="button"
              disabled={disabled}
              onClick={onDuplicate}
              title="Çoğalt (Ctrl+D)"
              className="h-8 px-2 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
            >
              <Copy size={13} />
            </button>
          )}
          {onDelete && (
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
          )}
          {onDone && (
            <button
              type="button"
              disabled={disabled}
              onClick={onDone}
              className="h-8 px-2.5 flex items-center gap-1 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md font-medium"
            >
              <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Bitti</span>
            </button>
          )}
        </>
      )}

      {!selectedMark && (
        <span className="text-[11px] text-muted-foreground hidden xl:inline select-none">
          (Kapatmak istediğin alanı sürükle — üstüne yeni metin/görsel koyabilirsin)
        </span>
      )}
    </div>
  );
}
