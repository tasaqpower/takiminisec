"use client";

import React from "react";
import {
  Square,
  Circle,
  Minus,
  ArrowUpRight,
  Check,
  X,
  Calendar,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Copy,
  Trash2,
  Pipette
} from "lucide-react";
import type { Mark } from "@/lib/documents";

export type ShapeKind = "rect" | "ellipse" | "line" | "arrow";

export interface ShapeControlsProps {
  shapeType: ShapeKind;
  onShapeTypeChange: (s: ShapeKind) => void;
  strokeColor: string;
  onStrokeColorChange: (c: string) => void;
  fillColor: string;
  onFillColorChange: (c: string) => void;
  strokeWidth: number;
  onStrokeWidthChange: (w: number) => void;
  opacity: number;
  onOpacityChange: (op: number) => void;
  onInsertQuickStamp?: (kind: "check" | "cross" | "date") => void;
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

const STROKE_SWATCHES = [
  { label: "Lacivert", value: "#30294d" },
  { label: "Siyah", value: "#111827" },
  { label: "Kırmızı", value: "#dc2626" },
  { label: "Mavi", value: "#2563eb" },
  { label: "Yeşil", value: "#16a34a" }
];

export function ShapeControls({
  shapeType,
  onShapeTypeChange,
  strokeColor,
  onStrokeColorChange,
  fillColor,
  onFillColorChange,
  strokeWidth,
  onStrokeWidthChange,
  opacity,
  onOpacityChange,
  onInsertQuickStamp,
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
}: ShapeControlsProps) {
  const activeType: ShapeKind = (selectedMark?.shapeType as ShapeKind) || shapeType;
  const activeStroke = selectedMark ? (selectedMark.color || "#30294d") : strokeColor;
  const activeFill = selectedMark ? (selectedMark.fillColor || "transparent") : fillColor;
  const activeWidth = selectedMark ? (selectedMark.strokeWidth ?? selectedMark.size ?? 2) : strokeWidth;
  const activeOpacity = selectedMark ? (selectedMark.opacity ?? 1) : opacity;
  const opacityPercent = Math.round(activeOpacity <= 1 ? activeOpacity * 100 : activeOpacity);
  const supportsFill = activeType === "rect" || activeType === "ellipse";
  const hasFill = activeFill !== "transparent" && activeFill !== "none" && activeFill !== "";

  return (
    <div className="flex items-center gap-2 shrink-0 animate-in fade-in duration-100">
      {/* Shape type buttons */}
      {!selectedMark ? (
        <div className="flex items-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md p-0.5 h-8">
          {([
            { id: "rect", label: "Dikdörtgen", Icon: Square },
            { id: "ellipse", label: "Daire", Icon: Circle },
            { id: "line", label: "Çizgi", Icon: Minus },
            { id: "arrow", label: "Ok", Icon: ArrowUpRight }
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={activeType === id}
              title={label}
              onClick={() => onShapeTypeChange(id)}
              className={`flex items-center gap-1 px-2 h-7 rounded text-xs font-medium transition-colors ${
                activeType === id
                  ? "bg-white dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200 shadow-xs border border-slate-200/60 dark:border-indigo-400/40"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={13} />
              <span className="hidden md:inline">{label}</span>
            </button>
          ))}
        </div>
      ) : (
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 px-1 select-none">
          Şekil:
        </span>
      )}

      {/* Stroke Color */}
      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8">
        <span className="text-[10px] text-muted-foreground mr-0.5 hidden sm:inline">Kenar</span>
        {STROKE_SWATCHES.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-label={c.label}
            title={c.label}
            disabled={disabled}
            onClick={() =>
              selectedMark && onUpdateMark
                ? onUpdateMark({ color: c.value })
                : onStrokeColorChange(c.value)
            }
            style={{ backgroundColor: c.value }}
            className={`w-4 h-4 rounded-full transition-transform ${
              activeStroke.toLowerCase() === c.value.toLowerCase()
                ? "ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900 scale-110"
                : "hover:scale-105 opacity-85 hover:opacity-100"
            }`}
          />
        ))}
        <input
          type="color"
          aria-label="Kenar rengi"
          title="Kenar rengi"
          value={activeStroke}
          disabled={disabled}
          onChange={(e) =>
            selectedMark && onUpdateMark
              ? onUpdateMark({ color: e.target.value })
              : onStrokeColorChange(e.target.value)
          }
          className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0 m-0 ml-0.5"
        />
      </div>
      {onPickEyedropper && (
        <button
          type="button"
          aria-label="Damlalık ile sayfadan renk al"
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

      {/* Optional Fill Color (for Rect & Ellipse) */}
      {supportsFill && (
        <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              const next = hasFill ? "transparent" : "#eef2ff";
              if (selectedMark && onUpdateMark) onUpdateMark({ fillColor: next });
              else onFillColorChange(next);
            }}
            className={`text-[11px] px-1.5 h-6 rounded font-medium transition-colors ${
              hasFill
                ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
            title="Dolgu rengini aç / kapat"
          >
            {hasFill ? "Dolgu" : "Dolgusuz"}
          </button>
          {hasFill && (
            <input
              type="color"
              aria-label="Dolgu rengi"
              title="Dolgu rengi"
              value={activeFill.startsWith("#") ? activeFill : "#eef2ff"}
              disabled={disabled}
              onChange={(e) =>
                selectedMark && onUpdateMark
                  ? onUpdateMark({ fillColor: e.target.value })
                  : onFillColorChange(e.target.value)
              }
              className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0 m-0"
            />
          )}
        </div>
      )}

      {/* Stroke Width */}
      <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8 text-xs text-slate-700 dark:text-slate-200">
        <span className="text-[11px] text-muted-foreground">Kalınlık</span>
        <input
          type="range"
          aria-label="Çizgi kalınlığı"
          min={1}
          max={12}
          step={1}
          value={activeWidth}
          disabled={disabled}
          onChange={(e) => {
            const w = Number(e.target.value);
            if (selectedMark && onUpdateMark) onUpdateMark({ strokeWidth: w, size: w });
            else onStrokeWidthChange(w);
          }}
          className="w-14 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
        />
        <span className="w-7 font-mono text-[11px] text-right">{activeWidth}px</span>
      </div>

      {/* Opacity */}
      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 h-8 text-xs text-slate-700 dark:text-slate-200">
        <input
          type="range"
          aria-label="Şekil opaklığı"
          min={15}
          max={100}
          step={5}
          value={opacityPercent}
          disabled={disabled}
          onChange={(e) => {
            const op = Number(e.target.value) / 100;
            if (selectedMark && onUpdateMark) onUpdateMark({ opacity: op });
            else onOpacityChange(op);
          }}
          className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
        />
        <span className="w-7 font-mono text-[11px] text-right">%{opacityPercent}</span>
      </div>

      {/* Quick Form Markers (✓, ✗, Today's Date) */}
      {!selectedMark && onInsertQuickStamp && (
        <>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onInsertQuickStamp("check")}
              title="Sayfaya onay işareti (✓) ekle"
              className="h-8 px-2 flex items-center gap-1 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-md"
            >
              <Check size={13} />
              <span className="hidden lg:inline">Onay</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onInsertQuickStamp("cross")}
              title="Sayfaya çarpı işareti (✗) ekle"
              className="h-8 px-2 flex items-center gap-1 text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-md"
            >
              <X size={13} />
              <span className="hidden lg:inline">Çarpı</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onInsertQuickStamp("date")}
              title="Bugünün tarihini sayfaya ekle"
              className="h-8 px-2 flex items-center gap-1 text-xs font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md"
            >
              <Calendar size={13} />
              <span className="hidden lg:inline">Tarih</span>
            </button>
          </div>
        </>
      )}

      {/* Selected Shape Actions */}
      {selectedMark && (
        <>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
          {onBringForward && (
            <button
              type="button"
              disabled={disabled}
              onClick={onBringForward}
              title="Öne getir"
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
              title="Arkaya gönder"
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
              title={selectedMark.locked ? "Kilidi aç" : "Kilitle"}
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
    </div>
  );
}
