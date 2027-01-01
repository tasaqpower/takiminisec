"use client";

import React from "react";
import { CheckCircle2, PenTool } from "lucide-react";
import type { FormFieldItem } from "./formTypes";

interface FormFieldsLayerProps {
  fields: FormFieldItem[];
  pageIndex: number;
  zoom?: number;
  onFieldValueChange: (id: string, value: string | boolean) => void;
}

export function FormFieldsLayer({
  fields,
  pageIndex,
  zoom = 1,
  onFieldValueChange
}: FormFieldsLayerProps) {
  const pageFields = fields.filter((f) => f.page === pageIndex);
  if (pageFields.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none z-40">
      {pageFields.map((f) => {
        const isReadOnly = Boolean(f.readOnly);
        const isRequired = Boolean(f.required);
        const hasValue =
          f.type === "checkbox"
            ? f.value === true
            : typeof f.value === "string" && f.value.trim().length > 0;

        const style: React.CSSProperties = {
          position: "absolute",
          left: `${f.x * zoom}px`,
          top: `${f.y * zoom}px`,
          width: `${f.w * zoom}px`,
          height: `${f.h * zoom}px`,
          fontSize: `${Math.max(10, Math.round(12 * zoom))}px`,
          pointerEvents: "auto"
        };

        const baseSurfaceClass = isReadOnly
          ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed"
          : "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100";

        const borderClass =
          isRequired && !hasValue
            ? "border-amber-500 dark:border-amber-400"
            : "border-slate-300 dark:border-slate-600";

        if (f.type === "checkbox") {
          return (
            <div
              key={f.id}
              style={style}
              className={`flex items-center justify-center rounded border ${borderClass} ${baseSurfaceClass} shadow-sm`}
            >
              <input
                type="checkbox"
                checked={f.value === true}
                disabled={isReadOnly}
                required={isRequired}
                aria-label={f.label || f.name}
                aria-readonly={isReadOnly}
                onChange={(e) => {
                  if (!isReadOnly) onFieldValueChange(f.id, e.target.checked);
                }}
                className="w-4 h-4 rounded accent-indigo-600 border-slate-300 dark:border-slate-600 focus:ring-indigo-500 cursor-pointer disabled:cursor-not-allowed"
              />
            </div>
          );
        }

        if (f.type === "radio") {
          const opts = f.options && f.options.length > 0 ? f.options : ["Seçenek A", "Seçenek B"];
          return (
            <div
              key={f.id}
              style={{
                ...style,
                height: "auto",
                minHeight: `${f.h * zoom}px`
              }}
              role="radiogroup"
              aria-label={f.label || f.name}
              className={`flex flex-col justify-center gap-1 rounded border ${borderClass} ${baseSurfaceClass} px-2 py-1 shadow-sm`}
            >
              {opts.map((opt) => (
                <label
                  key={opt}
                  className={`flex items-center gap-1.5 text-xs ${
                    isReadOnly ? "cursor-not-allowed opacity-80" : "cursor-pointer"
                  }`}
                >
                  <input
                    type="radio"
                    name={`radio_${f.id}`}
                    value={opt}
                    checked={String(f.value || "") === opt}
                    disabled={isReadOnly}
                    required={isRequired}
                    onChange={() => {
                      if (!isReadOnly) onFieldValueChange(f.id, opt);
                    }}
                    className="accent-indigo-600"
                  />
                  <span className="truncate">{opt}</span>
                </label>
              ))}
            </div>
          );
        }

        if (f.type === "dropdown") {
          return (
            <select
              key={f.id}
              style={style}
              value={String(f.value || "")}
              disabled={isReadOnly}
              required={isRequired}
              aria-label={f.label || f.name}
              aria-readonly={isReadOnly}
              onChange={(e) => {
                if (!isReadOnly) onFieldValueChange(f.id, e.target.value);
              }}
              className={`${baseSurfaceClass} border ${borderClass} rounded px-2 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm`}
            >
              <option value="">Seçiniz…</option>
              {(f.options || []).map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          );
        }

        if (f.type === "multiline") {
          return (
            <textarea
              key={f.id}
              style={style}
              value={String(f.value || "")}
              readOnly={isReadOnly}
              required={isRequired}
              aria-label={f.label || f.name}
              onChange={(e) => {
                if (!isReadOnly) onFieldValueChange(f.id, e.target.value);
              }}
              className={`${baseSurfaceClass} border ${borderClass} rounded p-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none shadow-sm`}
              placeholder={f.label || f.name || "Metin girin…"}
            />
          );
        }

        if (f.type === "date") {
          return (
            <input
              key={f.id}
              type="date"
              style={style}
              value={String(f.value || "")}
              readOnly={isReadOnly}
              required={isRequired}
              aria-label={f.label || f.name}
              onChange={(e) => {
                if (!isReadOnly) onFieldValueChange(f.id, e.target.value);
              }}
              className={`${baseSurfaceClass} border ${borderClass} rounded px-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm`}
            />
          );
        }

        if (f.type === "signature") {
          const sigText = typeof f.value === "string" ? f.value.trim() : "";
          const isSigned = sigText.length > 0;
          return (
            <button
              key={f.id}
              type="button"
              style={style}
              disabled={isReadOnly}
              aria-label={f.label || f.name || "İmza Alanı"}
              title={
                isReadOnly
                  ? sigText || "Salt okunur imza alanı"
                  : isSigned
                  ? "İmza onaylandı — kaldırmak için tıklayın"
                  : "İmza alanını onaylamak için tıklayın"
              }
              onClick={() => {
                if (isReadOnly) return;
                if (isSigned) {
                  onFieldValueChange(f.id, "");
                } else {
                  const dateLabel = new Date().toLocaleDateString("tr-TR");
                  onFieldValueChange(f.id, `İmzalandı (${dateLabel})`);
                }
              }}
              className={`flex items-center justify-center gap-1.5 px-2 rounded border text-xs font-medium shadow-sm transition-colors truncate ${
                isSigned
                  ? "bg-emerald-50 dark:bg-emerald-950 border-emerald-500 text-emerald-800 dark:text-emerald-200"
                  : isRequired
                  ? "bg-indigo-50 dark:bg-slate-900 border-dashed border-amber-500 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-slate-800"
                  : "bg-indigo-50 dark:bg-slate-900 border-dashed border-indigo-400 dark:border-indigo-500 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-slate-800"
              } disabled:opacity-75 disabled:cursor-not-allowed`}
            >
              {isSigned ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate">{sigText}</span>
                </>
              ) : (
                <>
                  <PenTool className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <span className="truncate">
                    {f.label || "İmza Alanı"}
                    {isRequired ? " *" : ""}
                  </span>
                </>
              )}
            </button>
          );
        }

        // Standard single-line text field
        return (
          <input
            key={f.id}
            type="text"
            style={style}
            value={String(f.value || "")}
            readOnly={isReadOnly}
            required={isRequired}
            aria-label={f.label || f.name}
            onChange={(e) => {
              if (!isReadOnly) onFieldValueChange(f.id, e.target.value);
            }}
            className={`${baseSurfaceClass} border ${borderClass} rounded px-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm`}
            placeholder={f.label || f.name || "Metin girin…"}
          />
        );
      })}
    </div>
  );
}
