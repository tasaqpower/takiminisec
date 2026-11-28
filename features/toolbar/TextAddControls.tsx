"use client";

import React from "react";
import { Bold, Italic, AlignLeft, AlignCenter, AlignRight, PlusCircle, Pipette, Upload } from "lucide-react";
import { PDF_FONTS, type PdfFont } from "@/lib/pdf-fonts";
import type { CustomFontEntry } from "@/lib/custom-fonts";

export interface TextAddControlsProps {
  font: PdfFont;
  onFontChange: (font: PdfFont) => void;
  customFontId?: string;
  onCustomFontChange?: (id: string | undefined) => void;
  customFonts?: CustomFontEntry[];
  onUploadCustomFont?: () => void;
  size: number;
  onSizeChange: (size: number) => void;
  lineHeight?: number;
  onLineHeightChange?: (v: number) => void;
  letterSpacing?: number;
  onLetterSpacingChange?: (v: number) => void;
  bold: boolean;
  onBoldChange: (bold: boolean) => void;
  italic: boolean;
  onItalicChange: (italic: boolean) => void;
  color: string;
  onColorChange: (color: string) => void;
  onPickEyedropper?: () => void;
  eyedropperActive?: boolean;
  align?: "left" | "center" | "right";
  onAlignChange?: (align: "left" | "center" | "right") => void;
  onQuickAdd?: () => void;
  disabled?: boolean;
}

export function TextAddControls({
  font,
  onFontChange,
  customFontId,
  onCustomFontChange,
  customFonts = [],
  onUploadCustomFont,
  size,
  onSizeChange,
  lineHeight = 1.25,
  onLineHeightChange,
  letterSpacing = 0,
  onLetterSpacingChange,
  bold,
  onBoldChange,
  italic,
  onItalicChange,
  color,
  onColorChange,
  onPickEyedropper,
  eyedropperActive = false,
  align = "left",
  onAlignChange,
  onQuickAdd,
  disabled = false
}: TextAddControlsProps) {
  const selectVal = customFontId ? `custom:${customFontId}` : font;

  return (
    <div className="flex items-center gap-1.5 shrink-0 animate-in fade-in duration-100">
      {/* Font Family Dropdown */}
      <select
        aria-label="Yazı tipi"
        className="h-8 text-xs bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 font-medium text-slate-700 dark:text-slate-100 outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer max-w-[140px]"
        value={selectVal}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith("custom:")) {
            onCustomFontChange?.(v.slice(7));
          } else {
            onCustomFontChange?.(undefined);
            onFontChange(v as PdfFont);
          }
        }}
      >
        <optgroup label="Standart Yazı Tipleri" className="bg-white dark:bg-slate-900">
          {PDF_FONTS.map((f) => (
            <option key={f.value} value={f.value} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
              {f.label}
            </option>
          ))}
        </optgroup>
        {customFonts.length > 0 && (
          <optgroup label="Özel Fontlarım (.ttf/.otf)" className="bg-white dark:bg-slate-900">
            {customFonts.map((cf) => (
              <option key={cf.id} value={`custom:${cf.id}`} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
                ★ {cf.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>

      {onUploadCustomFont && (
        <button
          type="button"
          aria-label="Özel font yükle"
          title="Bilgisayarından özel .ttf / .otf yazı tipi yükle"
          disabled={disabled}
          onClick={onUploadCustomFont}
          className="h-8 px-1.5 flex items-center gap-1 text-[11px] font-medium bg-slate-50 dark:bg-slate-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
        >
          <Upload size={12} />
          <span className="hidden xl:inline">+Font</span>
        </button>
      )}

      {/* Font Size */}
      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8">
        <span className="text-[10px] text-muted-foreground uppercase font-semibold">Pt</span>
        <input
          type="number"
          aria-label="Yazı boyutu"
          className="w-11 text-xs bg-transparent text-slate-800 dark:text-slate-100 font-semibold text-center outline-none"
          min={6}
          max={120}
          step={0.5}
          value={size}
          disabled={disabled}
          onChange={(e) => onSizeChange(Math.max(6, Math.min(120, Number(e.target.value) || 16)))}
        />
      </div>

      {/* Bold Toggle */}
      <button
        type="button"
        aria-label="Kalın"
        aria-pressed={bold}
        title="Kalın"
        disabled={disabled}
        onClick={() => onBoldChange(!bold)}
        className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
          bold
            ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-bold border border-indigo-200 dark:border-indigo-400/40"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent"
        }`}
      >
        <Bold size={15} />
      </button>

      {/* Italic Toggle */}
      <button
        type="button"
        aria-label="İtalik"
        aria-pressed={italic}
        title="İtalik"
        disabled={disabled}
        onClick={() => onItalicChange(!italic)}
        className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
          italic
            ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-bold border border-indigo-200 dark:border-indigo-400/40"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent"
        }`}
      >
        <Italic size={15} />
      </button>

      {/* Line Height & Letter Spacing */}
      {onLineHeightChange && (
        <div className="hidden lg:flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8" title="Satır aralığı">
          <span className="text-[10px] text-muted-foreground font-semibold">Satır</span>
          <input
            type="number"
            aria-label="Satır aralığı"
            className="w-11 text-xs bg-transparent text-slate-800 dark:text-slate-100 font-semibold text-center outline-none"
            min={0.9}
            max={2.5}
            step={0.05}
            value={Math.round(lineHeight * 100) / 100}
            disabled={disabled}
            onChange={(e) => onLineHeightChange(Math.max(0.9, Math.min(2.5, Number(e.target.value) || 1.25)))}
          />
        </div>
      )}
      {onLetterSpacingChange && (
        <div className="hidden xl:flex items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-8" title="Harf aralığı (px)">
          <span className="text-[10px] text-muted-foreground font-semibold">Aralık</span>
          <input
            type="number"
            aria-label="Harf aralığı"
            className="w-11 text-xs bg-transparent text-slate-800 dark:text-slate-100 font-semibold text-center outline-none"
            min={-2}
            max={12}
            step={0.25}
            value={Math.round(letterSpacing * 100) / 100}
            disabled={disabled}
            onChange={(e) => onLetterSpacingChange(Math.max(-2, Math.min(12, Number(e.target.value) || 0)))}
          />
        </div>
      )}

      {/* Color Picker + Eyedropper */}
      <div className="flex items-center gap-1.5 px-1.5 h-8 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors" title="Metin rengi">
        <input
          type="color"
          aria-label="Metin rengi"
          className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 m-0"
          value={color}
          disabled={disabled}
          onChange={(e) => onColorChange(e.target.value)}
        />
        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 uppercase hidden sm:inline">{color.slice(0, 7)}</span>
      </div>
      {onPickEyedropper && (
        <button
          type="button"
          aria-label="Damlalık ile sayfadan renk al"
          aria-pressed={eyedropperActive}
          title="Damlalık: PDF sayfasından renk al"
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

      {/* Alignment */}
      {onAlignChange && (
        <div className="flex items-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md p-0.5 h-8">
          <button
            type="button"
            aria-label="Sola hizala"
            aria-pressed={align === "left"}
            onClick={() => onAlignChange("left")}
            className={`w-6 h-7 flex items-center justify-center rounded ${align === "left" ? "bg-white dark:bg-indigo-500/30 text-indigo-600 dark:text-indigo-200 shadow-xs" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}
          >
            <AlignLeft size={13} />
          </button>
          <button
            type="button"
            aria-label="Ortala"
            aria-pressed={align === "center"}
            onClick={() => onAlignChange("center")}
            className={`w-6 h-7 flex items-center justify-center rounded ${align === "center" ? "bg-white dark:bg-indigo-500/30 text-indigo-600 dark:text-indigo-200 shadow-xs" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}
          >
            <AlignCenter size={13} />
          </button>
          <button
            type="button"
            aria-label="Sağa hizala"
            aria-pressed={align === "right"}
            onClick={() => onAlignChange("right")}
            className={`w-6 h-7 flex items-center justify-center rounded ${align === "right" ? "bg-white dark:bg-indigo-500/30 text-indigo-600 dark:text-indigo-200 shadow-xs" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}
          >
            <AlignRight size={13} />
          </button>
        </div>
      )}

      {/* Quick Add Button */}
      {onQuickAdd && (
        <button
          type="button"
          onClick={onQuickAdd}
          disabled={disabled}
          className="h-8 px-2.5 flex items-center gap-1.5 text-xs bg-indigo-50 dark:bg-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200 font-medium rounded-md border border-indigo-200 dark:border-indigo-400/40 transition-colors"
          title="Sayfaya yeni metin kutusu ekle"
        >
          <PlusCircle size={14} />
          <span>Sayfaya ekle</span>
        </button>
      )}

      <span className="text-[11px] text-muted-foreground ml-1 hidden lg:inline select-none">
        (Sayfaya tıkla, hemen yaz)
      </span>
    </div>
  );
}
