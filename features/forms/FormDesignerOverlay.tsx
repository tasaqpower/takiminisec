"use client";

import React, { useState, useEffect } from "react";
import {
  Type,
  AlignLeft,
  CheckSquare,
  List,
  Calendar,
  PenTool,
  Trash2,
  Settings,
  Check
} from "lucide-react";
import type { FormFieldItem, FormFieldType } from "./formTypes";

interface FormDesignerOverlayProps {
  fields: FormFieldItem[];
  pageIndex: number;
  onAddField: (type: FormFieldType) => void;
  onUpdateField: (id: string, updated: Partial<FormFieldItem>) => void;
  onDeleteField: (id: string) => void;
  pageWidth: number;
  pageHeight: number;
  zoom?: number;
}

const HANDLE_SIZE = 8;

export function FormDesignerOverlay({
  fields,
  pageIndex,
  onAddField,
  onUpdateField,
  onDeleteField,
  pageWidth,
  pageHeight,
  zoom = 1
}: FormDesignerOverlayProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingPropsId, setEditingPropsId] = useState<string | null>(null);

  const [dragState, setDragState] = useState<{
    type: "move" | "resize";
    corner?: "nw" | "ne" | "se" | "sw";
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
    initialW: number;
    initialH: number;
  } | null>(null);

  const pageFields = fields.filter((f) => f.page === pageIndex);
  const selectedField = pageFields.find((f) => f.id === selectedId) || null;
  const editingProps = fields.find((f) => f.id === editingPropsId) || null;

  // Clear selection/properties state if the referenced field is removed externally (e.g. Undo)
  useEffect(() => {
    if (selectedId && !fields.some((f) => f.id === selectedId)) {
      setSelectedId(null);
    }
    if (editingPropsId && !fields.some((f) => f.id === editingPropsId)) {
      setEditingPropsId(null);
    }
  }, [fields, selectedId, editingPropsId]);

  useEffect(() => {
    if (!dragState || !selectedField) return;

    const handlePointerMove = (e: PointerEvent) => {
      const z = zoom > 0 ? zoom : 1;
      const dx = (e.clientX - dragState.startX) / z;
      const dy = (e.clientY - dragState.startY) / z;

      if (dragState.type === "move") {
        const nextX = Math.max(0, Math.min(pageWidth - selectedField.w, dragState.initialX + dx));
        const nextY = Math.max(0, Math.min(pageHeight - selectedField.h, dragState.initialY + dy));
        onUpdateField(selectedField.id, { x: Math.round(nextX), y: Math.round(nextY) });
      } else if (dragState.type === "resize" && dragState.corner) {
        const { initialX, initialY, initialW, initialH } = dragState;
        let newX = initialX;
        let newY = initialY;
        let newW = initialW;
        let newH = initialH;

        const minW = selectedField.type === "checkbox" ? 18 : 24;
        const minH = selectedField.type === "checkbox" ? 18 : 20;

        if (dragState.corner === "se") {
          newW = Math.max(minW, initialW + dx);
          newH = Math.max(minH, initialH + dy);
        } else if (dragState.corner === "sw") {
          newW = Math.max(minW, initialW - dx);
          newX = initialX + (initialW - newW);
          newH = Math.max(minH, initialH + dy);
        } else if (dragState.corner === "ne") {
          newW = Math.max(minW, initialW + dx);
          newH = Math.max(minH, initialH - dy);
          newY = initialY + (initialH - newH);
        } else if (dragState.corner === "nw") {
          newW = Math.max(minW, initialW - dx);
          newX = initialX + (initialW - newW);
          newH = Math.max(minH, initialH - dy);
          newY = initialY + (initialH - newH);
        }

        onUpdateField(selectedField.id, {
          x: Math.round(newX),
          y: Math.round(newY),
          w: Math.round(newW),
          h: Math.round(newH)
        });
      }
    };

    const handlePointerUp = () => setDragState(null);

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dragState, selectedField, pageWidth, pageHeight, zoom, onUpdateField]);

  const toolbarBtnClass =
    "inline-flex items-center gap-1 px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/70 hover:text-indigo-700 dark:hover:text-indigo-300 rounded-md font-medium transition-colors whitespace-nowrap";

  return (
    <div className="absolute inset-0 pointer-events-none z-40">
      {/* Floating Toolbar to Add Form Fields */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 pointer-events-auto flex items-center gap-1 max-w-[calc(100%-16px)] overflow-x-auto bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 backdrop-blur-md shadow-lg border border-slate-200/90 dark:border-slate-700 px-2.5 py-1.5 rounded-full text-xs">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1 whitespace-nowrap">
          Alan Ekle:
        </span>
        <button
          type="button"
          onClick={() => onAddField("text")}
          className={toolbarBtnClass}
          title="Tek Satırlı Metin Kutusu"
        >
          <Type className="w-3.5 h-3.5" /> Metin
        </button>
        <button
          type="button"
          onClick={() => onAddField("multiline")}
          className={toolbarBtnClass}
          title="Çok Satırlı Metin Kutusu"
        >
          <AlignLeft className="w-3.5 h-3.5" /> Paragraf
        </button>
        <button
          type="button"
          onClick={() => onAddField("checkbox")}
          className={toolbarBtnClass}
          title="Onay Kutusu"
        >
          <CheckSquare className="w-3.5 h-3.5" /> Onay
        </button>
        <button
          type="button"
          onClick={() => onAddField("dropdown")}
          className={toolbarBtnClass}
          title="Açılır Seçim Listesi"
        >
          <List className="w-3.5 h-3.5" /> Liste
        </button>
        <button
          type="button"
          onClick={() => onAddField("date")}
          className={toolbarBtnClass}
          title="Tarih Alanı"
        >
          <Calendar className="w-3.5 h-3.5" /> Tarih
        </button>
        <button
          type="button"
          onClick={() => onAddField("signature")}
          className={toolbarBtnClass}
          title="İmza Alanı"
        >
          <PenTool className="w-3.5 h-3.5" /> İmza
        </button>
      </div>

      {/* Render existing form fields on the page */}
      {pageFields.map((f) => {
        const isSelected = f.id === selectedId;
        const scaledW = Math.max(f.type === "checkbox" ? 22 : 24, f.w * zoom);
        const scaledH = Math.max(f.type === "checkbox" ? 22 : 20, f.h * zoom);
        const isCompact = f.type === "checkbox" || scaledW < 92;
        const placeControlsBelow = f.y * zoom < 56;

        return (
          <div
            key={f.id}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedId(f.id);
            }}
            style={{
              position: "absolute",
              left: `${f.x * zoom}px`,
              top: `${f.y * zoom}px`,
              width: `${scaledW}px`,
              height: `${scaledH}px`,
              pointerEvents: "auto",
              cursor: isSelected ? "move" : "pointer"
            }}
            className={`border rounded flex items-center select-none transition-all ${
              isCompact ? "justify-center px-0.5" : "justify-between px-2"
            } ${
              isSelected
                ? "border-indigo-600 bg-indigo-50/70 shadow-md ring-2 ring-indigo-400"
                : "border-dashed border-indigo-400 bg-indigo-50/30 hover:bg-indigo-50/50"
            }`}
            onPointerDown={(e) => {
              if (!isSelected) {
                setSelectedId(f.id);
                return;
              }
              e.stopPropagation();
              setDragState({
                type: "move",
                startX: e.clientX,
                startY: e.clientY,
                initialX: f.x,
                initialY: f.y,
                initialW: f.w,
                initialH: f.h
              });
            }}
          >
            {f.type === "checkbox" ? (
              <>
                <Check className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                <span
                  className="pointer-events-none absolute left-full ml-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border border-indigo-200 dark:border-indigo-700 text-[10px] font-semibold text-indigo-900 dark:text-indigo-200 whitespace-nowrap shadow-xs"
                >
                  {f.name || "Onay"}
                </span>
              </>
            ) : isCompact ? (
              <span
                className="pointer-events-none absolute left-0 -top-5 px-1.5 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border border-indigo-200 dark:border-indigo-700 text-[10px] font-semibold text-indigo-900 dark:text-indigo-200 whitespace-nowrap shadow-xs"
              >
                {f.name || f.type}
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-indigo-900 truncate">
                {f.name || f.type}
              </span>
            )}

            {/* Floating action pill for selected field so labels and narrow checkboxes are never crushed */}
            {isSelected && (
              <div
                className={`absolute ${
                  placeControlsBelow ? "top-full mt-1.5" : "bottom-full mb-1.5"
                } right-0 z-50 flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-md`}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingPropsId(f.id);
                  }}
                  className="p-1 hover:bg-indigo-50 dark:hover:bg-indigo-950/70 rounded text-indigo-700 dark:text-indigo-300"
                  title="Özellikler"
                >
                  <Settings className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (editingPropsId === f.id) {
                      setEditingPropsId(null);
                    }
                    if (selectedId === f.id) {
                      setSelectedId(null);
                    }
                    onDeleteField(f.id);
                  }}
                  className="p-1 hover:bg-rose-100 dark:hover:bg-rose-950/70 rounded text-rose-600 dark:text-rose-400"
                  title="Alanı Sil"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Resize handles */}
            {isSelected &&
              (["nw", "ne", "se", "sw"] as const).map((corner) => {
                const getPos = () => {
                  switch (corner) {
                    case "nw":
                      return { top: -HANDLE_SIZE / 2, left: -HANDLE_SIZE / 2, cursor: "nwse-resize" };
                    case "ne":
                      return { top: -HANDLE_SIZE / 2, right: -HANDLE_SIZE / 2, cursor: "nesw-resize" };
                    case "se":
                      return { bottom: -HANDLE_SIZE / 2, right: -HANDLE_SIZE / 2, cursor: "nwse-resize" };
                    case "sw":
                      return { bottom: -HANDLE_SIZE / 2, left: -HANDLE_SIZE / 2, cursor: "nesw-resize" };
                  }
                };
                return (
                  <div
                    key={corner}
                    style={{
                      position: "absolute",
                      width: HANDLE_SIZE,
                      height: HANDLE_SIZE,
                      ...getPos()
                    }}
                    className="bg-white border-2 border-indigo-600 rounded-sm shadow-sm"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragState({
                        type: "resize",
                        corner,
                        startX: e.clientX,
                        startY: e.clientY,
                        initialX: f.x,
                        initialY: f.y,
                        initialW: f.w,
                        initialH: f.h
                      });
                    }}
                  />
                );
              })}
          </div>
        );
      })}

      {/* Properties editing modal/card */}
      {editingProps && (
        <div
          className="absolute top-16 right-4 z-50 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xl border border-slate-200 dark:border-slate-700 rounded-xl p-4 w-72 pointer-events-auto text-xs space-y-3"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2">
            <span className="font-semibold text-slate-800 dark:text-slate-100">Alan Ayarları</span>
            <button
              type="button"
              onClick={() => setEditingPropsId(null)}
              className="p-1 rounded text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Kapat"
            >
              ✕
            </button>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">
              Alan Adı (Name)
            </label>
            <input
              type="text"
              value={editingProps.name}
              onChange={(e) => {
                onUpdateField(editingProps.id, { name: e.target.value });
              }}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          {editingProps.type === "checkbox" ? (
            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="checkbox"
                id="defaultBoolCheck"
                checked={editingProps.value === true}
                onChange={(e) => {
                  onUpdateField(editingProps.id, { value: e.target.checked });
                }}
                className="rounded accent-indigo-600 border-slate-300 dark:border-slate-600"
              />
              <label
                htmlFor="defaultBoolCheck"
                className="text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
              >
                Varsayılan Olarak İşaretli
              </label>
            </div>
          ) : editingProps.type === "signature" ? (
            <div>
              <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">
                Alan Etiketi
              </label>
              <input
                type="text"
                value={editingProps.label || ""}
                placeholder="İmza Alanı"
                onChange={(e) => {
                  onUpdateField(editingProps.id, { label: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          ) : (
            <div>
              <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">
                Varsayılan Değer
              </label>
              <input
                type={editingProps.type === "date" ? "date" : "text"}
                value={String(editingProps.value || "")}
                onChange={(e) => {
                  onUpdateField(editingProps.id, { value: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          )}
          {(editingProps.type === "dropdown" || editingProps.type === "radio") && (
            <div>
              <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">
                Seçenekler (Virgülle ayırın)
              </label>
              <input
                type="text"
                value={(editingProps.options || []).join(", ")}
                onChange={(e) => {
                  const opts = e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  onUpdateField(editingProps.id, { options: opts });
                }}
                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="reqCheck"
              checked={editingProps.required || false}
              onChange={(e) => {
                onUpdateField(editingProps.id, { required: e.target.checked });
              }}
              className="rounded accent-indigo-600 border-slate-300 dark:border-slate-600"
            />
            <label htmlFor="reqCheck" className="text-slate-700 dark:text-slate-200 font-medium cursor-pointer">
              Zorunlu Alan
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="roCheck"
              checked={editingProps.readOnly || false}
              onChange={(e) => {
                onUpdateField(editingProps.id, { readOnly: e.target.checked });
              }}
              className="rounded accent-indigo-600 border-slate-300 dark:border-slate-600"
            />
            <label htmlFor="roCheck" className="text-slate-700 dark:text-slate-200 font-medium cursor-pointer">
              Salt Okunur (Read-only)
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
