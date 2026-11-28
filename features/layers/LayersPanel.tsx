"use client";

import React from "react";
import {
  Layers,
  X,
  Type,
  Image as ImageIcon,
  Square,
  Highlighter,
  PenLine,
  Eraser,
  Stamp,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Trash2
} from "lucide-react";
import {
  getLayerDisplayName,
  type UnifiedLayerItem,
  type LayerItemType,
  type LayerReorderAction
} from "@/lib/pdf-layers";

export interface LayersPanelProps {
  open: boolean;
  onClose: () => void;
  items: UnifiedLayerItem[]; // bottom-to-top sorted; displayed top-to-bottom
  selectedMarkId: string | null;
  selectedImageId: string | null;
  onSelect: (id: string, type: LayerItemType) => void;
  onReorder: (id: string, type: LayerItemType, action: LayerReorderAction) => void;
  onToggleHidden: (id: string, type: LayerItemType) => void;
  onToggleLock: (id: string, type: LayerItemType) => void;
  onDelete: (id: string, type: LayerItemType) => void;
}

function LayerIcon({ item }: { item: UnifiedLayerItem }) {
  if (item.itemType === "image") return <ImageIcon size={13} className="text-indigo-500 dark:text-indigo-400 shrink-0" />;
  switch (item.mark.kind) {
    case "text":
      return <Type size={13} className="text-violet-500 dark:text-violet-400 shrink-0" />;
    case "whiteout":
      return <Eraser size={13} className="text-slate-500 dark:text-slate-300 shrink-0" />;
    case "highlight":
      return <Highlighter size={13} className="text-amber-500 shrink-0" />;
    case "shape":
      return <Square size={13} className="text-sky-500 shrink-0" />;
    case "draw":
      return <PenLine size={13} className="text-emerald-500 shrink-0" />;
    case "signature":
    case "stamp":
      return <Stamp size={13} className="text-rose-500 shrink-0" />;
    default:
      return <Layers size={13} className="text-slate-400 shrink-0" />;
  }
}

export function LayersPanel({
  open,
  onClose,
  items,
  selectedMarkId,
  selectedImageId,
  onSelect,
  onReorder,
  onToggleHidden,
  onToggleLock,
  onDelete
}: LayersPanelProps) {
  if (!open) return null;

  // Display topmost layer first (Photoshop / Figma order)
  const topDown = [...items].reverse();

  return (
    <aside className="layers-panel" aria-label="Sayfa Katmanları">
      <div className="layers-panel-header">
        <div className="flex items-center gap-1.5">
          <Layers size={14} className="text-indigo-600 dark:text-indigo-400" />
          <strong>Katmanlar</strong>
          <span className="layers-count-pill">{topDown.length}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Katmanlar panelini kapat"
          className="h-6 w-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400"
        >
          <X size={13} />
        </button>
      </div>

      {topDown.length === 0 ? (
        <div className="layers-empty">
          <p>Bu sayfada henüz eklenmiş katman yok.</p>
          <small>
            Kapatıcı, görsel, metin, şekil veya çizim eklediğinde burada sıralayabilir, gizleyebilir veya kilitleyebilirsin.
          </small>
        </div>
      ) : (
        <div className="layers-list">
          {topDown.map((item, idx) => {
            const isSelected =
              item.itemType === "mark"
                ? selectedMarkId === item.id
                : selectedImageId === item.id;
            const isHidden =
              item.itemType === "mark" ? Boolean(item.mark.hidden) : Boolean(item.image.hidden);
            const isLocked =
              item.itemType === "mark" ? Boolean(item.mark.locked) : Boolean(item.image.locked);
            const isTop = idx === 0;
            const isBottom = idx === topDown.length - 1;
            const label = getLayerDisplayName(item);

            return (
              <div
                key={`${item.itemType}-${item.id}`}
                className={`layer-row ${isSelected ? "is-selected" : ""} ${isHidden ? "is-hidden" : ""}`}
                onClick={() => onSelect(item.id, item.itemType)}
              >
                <div className="layer-row-main">
                  <LayerIcon item={item} />
                  <span className="layer-row-title" title={label}>
                    {label}
                  </span>
                </div>
                <div className="layer-row-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={isTop}
                    title="Yukarı taşı (Öne getir)"
                    onClick={() => onReorder(item.id, item.itemType, "forward")}
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={isBottom}
                    title="Aşağı taşı (Arkaya gönder)"
                    onClick={() => onReorder(item.id, item.itemType, "backward")}
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    title={isHidden ? "Göster" : "Gizle"}
                    onClick={() => onToggleHidden(item.id, item.itemType)}
                    className={isHidden ? "is-active" : ""}
                  >
                    {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                  <button
                    type="button"
                    title={isLocked ? "Kilidi aç" : "Kilitle"}
                    onClick={() => onToggleLock(item.id, item.itemType)}
                    className={isLocked ? "is-locked" : ""}
                  >
                    {isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                  </button>
                  <button
                    type="button"
                    title="Sil"
                    className="danger"
                    onClick={() => onDelete(item.id, item.itemType)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="layers-panel-footer">
        Üstteki öğe PDF çıktısında da önde görünür.
      </div>
    </aside>
  );
}
