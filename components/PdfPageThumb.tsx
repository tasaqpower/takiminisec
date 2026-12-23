"use client";

import React, { useEffect, useRef, useState } from "react";
import { FileText, RotateCw, Copy, Trash2 } from "lucide-react";

interface PdfPageThumbProps {
  pdf: any;
  pageIndex: number;
  displayNumber: number;
  slotIndex: number;
  rotation: number;
  active: boolean;
  canDelete?: boolean;
  onSelect: () => void;
  onRotatePage?: () => void;
  onDuplicatePage?: () => void;
  onDeletePage?: () => void;
  onReorderDrop?: (fromSlotIndex: number, toSlotIndex: number) => void;
}

/**
 * Lazy-rendered Adobe Acrobat-style live PDF page thumbnail with:
 * - Drag-and-drop page reordering directly in the sidebar
 * - Inline quick actions on hover (Rotate 90°, Duplicate, Delete)
 * - IntersectionObserver lazy rendering for instant load on 100+ page PDFs
 */
export function PdfPageThumb({
  pdf,
  pageIndex,
  displayNumber,
  slotIndex,
  rotation,
  active,
  canDelete = true,
  onSelect,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onReorderDrop,
}: PdfPageThumbProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(displayNumber <= 8);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (visible) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !pdf) return;
    let cancelled = false;
    let renderTask: any = null;

    const timer = setTimeout(async () => {
      try {
        const page = await pdf.getPage(pageIndex + 1);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        const targetWidth = 136;
        const scale = Math.min(0.45, targetWidth / Math.max(1, base.width));
        const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });

        const off = document.createElement("canvas");
        off.width = Math.max(1, Math.round(viewport.width));
        off.height = Math.max(1, Math.round(viewport.height));
        const ctx = off.getContext("2d");
        if (!ctx || cancelled) return;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, off.width, off.height);

        renderTask = page.render({ canvasContext: ctx, canvas: off, viewport });
        await renderTask.promise;
        if (!cancelled) {
          setThumbUrl(off.toDataURL("image/jpeg", 0.78));
        }
      } catch {
        // Fallback to clean icon if page render cancels or fails
      }
    }, Math.min(240, (displayNumber - 1) * 28));

    return () => {
      cancelled = true;
      clearTimeout(timer);
      try {
        renderTask?.cancel();
      } catch {}
    };
  }, [visible, pdf, pageIndex, rotation, displayNumber]);

  return (
    <div
      ref={containerRef}
      draggable={Boolean(onReorderDrop)}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/x-forma-page-slot", String(slotIndex));
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (!onReorderDrop) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        setDragOver(false);
        if (!onReorderDrop) return;
        e.preventDefault();
        const raw = e.dataTransfer.getData("text/x-forma-page-slot");
        const fromIdx = Number(raw);
        if (Number.isInteger(fromIdx) && fromIdx !== slotIndex) {
          onReorderDrop(fromIdx, slotIndex);
        }
      }}
      className={`page-thumb-wrap group ${dragOver ? "is-drag-over" : ""}`}
    >
      <button
        type="button"
        className={`page-thumb ${active ? "active" : ""}`}
        aria-label={`Sayfa ${displayNumber}`}
        aria-current={active ? "page" : undefined}
        onClick={onSelect}
      >
        <div className="page-thumb-preview">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={`Sayfa ${displayNumber} önizleme`}
              draggable={false}
            />
          ) : (
            <FileText size={26} className="opacity-45" />
          )}
        </div>
        <span className="page-thumb-num">{displayNumber}</span>
        {rotation !== 0 && <small className="page-thumb-rot">{rotation}°</small>}
      </button>

      {/* Inline Hover Quick Page Actions (Rotate / Duplicate / Delete) */}
      {(onRotatePage || onDuplicatePage || (onDeletePage && canDelete)) && (
        <div
          className="page-thumb-actions"
          onClick={(e) => e.stopPropagation()}
        >
          {onRotatePage && (
            <button
              type="button"
              title="Sayfayı 90° döndür"
              aria-label={`Sayfa ${displayNumber} döndür`}
              onClick={onRotatePage}
            >
              <RotateCw size={11} />
            </button>
          )}
          {onDuplicatePage && (
            <button
              type="button"
              title="Sayfayı çoğalt"
              aria-label={`Sayfa ${displayNumber} çoğalt`}
              onClick={onDuplicatePage}
            >
              <Copy size={11} />
            </button>
          )}
          {onDeletePage && canDelete && (
            <button
              type="button"
              className="danger"
              title="Sayfayı sil"
              aria-label={`Sayfa ${displayNumber} sil`}
              onClick={onDeletePage}
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
