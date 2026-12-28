"use client";

import React from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Trash2,
  Check,
  MousePointer2,
  ScanText,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Copy,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Pipette,
  Upload
} from "lucide-react";
import { PDF_FONTS, type PdfFont } from "@/lib/pdf-fonts";
import type { Mark } from "@/lib/documents";
import type { CustomFontEntry } from "@/lib/custom-fonts";

export interface TextEditControlsProps {
  selectedMark: Mark | null;
  onUpdateFormat: (updates: Partial<Mark>) => void;
  onDuplicate?: () => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onToggleLock?: () => void;
  onDelete: () => void;
  onDone: () => void;
  disabled?: boolean;
  hasSelectableText?: boolean;
  onStartOcr?: () => void;
  customFonts?: CustomFontEntry[];
  onUploadCustomFont?: () => void;
  onPickEyedropper?: () => void;
  eyedropperActive?: boolean;
}

function cleanDisplayFontName(raw?: string): string {
  if (!raw) return "";
  return raw.replace(/^[A-Z]{6}\+/, "").replace(/-\d+$/, "").trim();
}

export function TextEditControls({
  selectedMark,
  onUpdateFormat,
  onDuplicate,
  onBringForward,
  onSendBackward,
  onToggleLock,
  onDelete,
  onDone,
  disabled = false,
  hasSelectableText,
  onStartOcr,
  customFonts = [],
  onUploadCustomFont,
  onPickEyedropper,
  eyedropperActive = false
}: TextEditControlsProps) {
  if (!selectedMark) {
    if (hasSelectableText === false && onStartOcr) {
      return (
        <div className="flex items-center gap-2 px-2 text-xs select-none">
          <span className="text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800/60">
            Sayfada seçilebilir metin yok (taranmış PDF)
          </span>
          <button
            type="button"
            onClick={onStartOcr}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded shadow-xs cursor-pointer transition-colors"
          >
            <ScanText size={13} />
            OCR ile Metinleri Düzenle
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2 px-2 text-xs text-muted-foreground select-none">
        <MousePointer2 size={14} className="opacity-70 text-indigo-500 dark:text-indigo-400" />
        <span>Düzenlemek için metne tıkla, doğrudan yazmak için çift tıkla</span>
      </div>
    );
  }

  const currentFont = selectedMark.font || "roboto";
  const selectFontValue = selectedMark.customFontId ? `custom:${selectedMark.customFontId}` : currentFont;
  const rawSize = Number(selectedMark.size || 16);
  const currentSize = Math.max(4, Math.min(200, Math.round(rawSize * 10) / 10));
  const currentLineHeight = Number(selectedMark.lineHeight ?? 1.25);
  const currentLetterSpacing = Number(selectedMark.letterSpacing ?? 0);
  const isBold = Boolean(selectedMark.bold);
  const isItalic = Boolean(selectedMark.italic);
  const isUnderline = Boolean(selectedMark.underline);
  const isStrikethrough = Boolean(selectedMark.strikethrough);
  const currentColor = selectedMark.color || "#222222";
  const currentAlign = selectedMark.align || "left";
  const originalFontLabel = cleanDisplayFontName(selectedMark.originalFontName);
  const isOcrSource = Boolean(selectedMark.sourceId?.startsWith("ocr-") || selectedMark.fontMatchQuality === "görsel eşleştirme");
  const isApprox = Boolean((selectedMark as any).isApproximateFont || selectedMark.fontMatchQuality === "yaklaşık eşleşme");
  const isOriginalPreserved = Boolean(originalFontLabel && !selectedMark.fontOverridden && !selectedMark.customFontId && !isOcrSource && !isApprox);

  return (
    <div className="flex items-center gap-1 shrink-0 animate-in fade-in duration-100">
      {/* Font Family Dropdown (Built-in + User Custom TTF/OTF) */}
      <select
        aria-label="Yazı tipi"
        className="h-7 text-xs bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 font-medium text-slate-700 dark:text-slate-100 outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer max-w-[122px]"
        value={selectFontValue}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith("custom:")) {
            onUpdateFormat({ customFontId: v.slice(7), fontOverridden: true });
          } else {
            onUpdateFormat({ font: v as PdfFont, customFontId: undefined });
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
          className="h-7 px-1.5 flex items-center gap-1 text-[11px] font-medium bg-slate-50 dark:bg-slate-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
        >
          <Upload size={12} />
          <span className="hidden 2xl:inline">Font</span>
        </button>
      )}

      {/* Font Match Quality Badge */}
      {isOcrSource ? (
        <span
          className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 select-none whitespace-nowrap"
          title="Yazı tipi taranmış belgeden görsel eşleştirme ile belirlendi."
        >
          Görsel Eşleştirme
        </span>
      ) : isApprox ? (
        <span
          className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 select-none whitespace-nowrap"
          title="Kaynak yazı tipi Unicode karakterleri desteklemediği için en yakın font kullanıldı."
        >
          Yaklaşık Eşleşme
        </span>
      ) : isOriginalPreserved ? (
        <span
          className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/50 select-none whitespace-nowrap max-w-[116px] truncate"
          title={`PDF'in kendi orijinal yazı tipi (${originalFontLabel}) korunuyor`}
        >
          <Sparkles size={11} className="shrink-0" />
          <span className="truncate">{originalFontLabel}</span>
        </span>
      ) : null}

      {/* Font Size (supports 0.1pt precision) */}
      <div className="flex items-center gap-0.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-7">
        <span className="text-[10px] text-muted-foreground uppercase font-semibold">Pt</span>
        <input
          type="number"
          aria-label="Yazı boyutu"
          className="w-10 text-xs bg-transparent text-slate-800 dark:text-slate-100 font-semibold text-center outline-none"
          min={4}
          max={200}
          step={0.1}
          value={currentSize}
          disabled={disabled}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isFinite(parsed)) return;
            const next = Math.max(4, Math.min(200, Math.round(parsed * 10) / 10));
            onUpdateFormat({ size: next });
          }}
        />
      </div>

      {/* Bold Toggle */}
      <button
        type="button"
        aria-label="Kalın"
        aria-pressed={isBold}
        title="Kalın (Bold)"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onUpdateFormat({ bold: !isBold })}
        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors ${
          isBold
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
        aria-pressed={isItalic}
        title="İtalik (Italic)"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onUpdateFormat({ italic: !isItalic })}
        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors ${
          isItalic
            ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-bold border border-indigo-200 dark:border-indigo-400/40"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent"
        }`}
      >
        <Italic size={15} />
      </button>

      {/* Underline Toggle */}
      <button
        type="button"
        aria-label="Altı çizili"
        aria-pressed={isUnderline}
        title="Altı Çizili (Underline)"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onUpdateFormat({ underline: !isUnderline })}
        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors ${
          isUnderline
            ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-bold border border-indigo-200 dark:border-indigo-400/40"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent"
        }`}
      >
        <Underline size={15} />
      </button>

      {/* Strikethrough Toggle */}
      <button
        type="button"
        aria-label="Üstü çizili"
        aria-pressed={isStrikethrough}
        title="Üstü Çizili (Strikethrough)"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onUpdateFormat({ strikethrough: !isStrikethrough })}
        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors ${
          isStrikethrough
            ? "bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-bold border border-indigo-200 dark:border-indigo-400/40"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent"
        }`}
      >
        <Strikethrough size={15} />
      </button>

      {/* Alignment */}
      <div className="hidden md:flex items-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md p-0.5 h-7">
        {([
          { val: "left", label: "Sola hizala", Icon: AlignLeft },
          { val: "center", label: "Ortala", Icon: AlignCenter },
          { val: "right", label: "Sağa hizala", Icon: AlignRight }
        ] as const).map(({ val, label, Icon }) => (
          <button
            key={val}
            type="button"
            aria-label={label}
            aria-pressed={currentAlign === val}
            title={label}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onUpdateFormat({ align: val })}
            className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${
              currentAlign === val
                ? "bg-white dark:bg-indigo-500/30 text-indigo-600 dark:text-indigo-200 shadow-xs"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Icon size={13} />
          </button>
        ))}
      </div>

      {/* Line Height & Letter Spacing */}
      <div
        className="hidden lg:flex items-center gap-0.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-7"
        title="Satır aralığı (1.0 – 2.5)"
      >
        <span className="text-[10px] text-muted-foreground font-semibold">Satır</span>
        <input
          type="number"
          aria-label="Satır aralığı"
          className="w-10 text-xs bg-transparent text-slate-800 dark:text-slate-100 font-semibold text-center outline-none"
          min={0.9}
          max={2.5}
          step={0.05}
          value={Math.round(currentLineHeight * 100) / 100}
          disabled={disabled}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onUpdateFormat({ lineHeight: Math.max(0.9, Math.min(2.5, Math.round(v * 20) / 20)) });
          }}
        />
      </div>
      <div
        className="hidden xl:flex items-center gap-0.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 h-7"
        title="Harf aralığı (px)"
      >
        <span className="text-[10px] text-muted-foreground font-semibold">Aralık</span>
        <input
          type="number"
          aria-label="Harf aralığı"
          className="w-10 text-xs bg-transparent text-slate-800 dark:text-slate-100 font-semibold text-center outline-none"
          min={-2}
          max={12}
          step={0.25}
          value={Math.round(currentLetterSpacing * 100) / 100}
          disabled={disabled}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onUpdateFormat({ letterSpacing: Math.max(-2, Math.min(12, Math.round(v * 4) / 4)) });
          }}
        />
      </div>

      {/* Color Picker + Eyedropper */}
      <div
        className="flex items-center gap-1 px-1 h-7 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors"
        title={`Metin rengi (${currentColor.slice(0, 7).toUpperCase()})`}
      >
        <input
          type="color"
          aria-label="Metin rengi"
          className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 m-0"
          value={currentColor}
          disabled={disabled}
          onChange={(e) => onUpdateFormat({ color: e.target.value })}
        />
        <span className="text-[10.5px] font-mono text-slate-600 dark:text-slate-300 uppercase hidden 2xl:inline">
          {currentColor.slice(0, 7)}
        </span>
      </div>
      {onPickEyedropper && (
        <button
          type="button"
          aria-label="Sayfadan renk al (Damlalık)"
          aria-pressed={eyedropperActive}
          title="Damlalık: PDF sayfasından piksel rengi kopyala"
          disabled={disabled}
          onClick={onPickEyedropper}
          className={`w-7 h-7 flex items-center justify-center rounded-md border transition-colors ${
            eyedropperActive
              ? "bg-indigo-600 text-white border-indigo-500 shadow-xs"
              : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
          }`}
        >
          <Pipette size={14} />
        </button>
      )}

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Layer Order & Lock */}
      {onBringForward && (
        <button
          type="button"
          aria-label="Öne getir"
          title="Öne getir (Katman yukarı)"
          disabled={disabled}
          onClick={onBringForward}
          className="h-7 w-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
        >
          <ArrowUp size={13} />
        </button>
      )}
      {onSendBackward && (
        <button
          type="button"
          aria-label="Arkaya gönder"
          title="Arkaya gönder (Katman aşağı)"
          disabled={disabled}
          onClick={onSendBackward}
          className="h-7 w-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
        >
          <ArrowDown size={13} />
        </button>
      )}
      {onToggleLock && (
        <button
          type="button"
          aria-label={selectedMark.locked ? "Kilidi aç" : "Kilitle"}
          title={selectedMark.locked ? "Kilidi aç" : "Sabitle / Kilitle"}
          disabled={disabled}
          onClick={onToggleLock}
          className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${
            selectedMark.locked
              ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          {selectedMark.locked ? <Lock size={13} /> : <Unlock size={13} />}
        </button>
      )}

      {/* Duplicate Mark */}
      {onDuplicate && (
        <button
          type="button"
          aria-label="Metni çoğalt"
          title="Seçili metni çoğalt (Ctrl+D)"
          disabled={disabled}
          onClick={onDuplicate}
          className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 rounded-md transition-colors"
        >
          <Copy size={13} />
          <span className="hidden 2xl:inline">Çoğalt</span>
        </button>
      )}

      {/* Delete Mark */}
      <button
        type="button"
        aria-label="Metni sil"
        title="Seçili metni sil (Delete)"
        disabled={disabled}
        onClick={onDelete}
        className="h-7 px-1.5 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 dark:hover:border-rose-800/60 border border-transparent rounded-md transition-colors"
      >
        <Trash2 size={14} />
        <span className="hidden 2xl:inline">Sil</span>
      </button>

      {/* Done / Deselect */}
      <button
        type="button"
        aria-label="Tamamla"
        title="Düzenlemeyi bitir"
        disabled={disabled}
        onClick={onDone}
        className="h-7 px-2 flex items-center gap-1 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors font-medium"
      >
        <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
        <span>Bitti</span>
      </button>
    </div>
  );
}
