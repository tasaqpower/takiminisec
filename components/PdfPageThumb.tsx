"use client";

import React, { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";

interface PdfPageThumbProps {
  pdf: any;
  pageIndex: number;
  displayNumber: number;
  rotation: number;
  active: boolean;
  onSelect: () => void;
}

/**
 * Lazy-rendered miniature PDF page preview using IntersectionObserver so even
 * 50+ page PDFs open instantly while showing real live page thumbnails in the sidebar.
 */
export function PdfPageThumb({
  pdf,
  pageIndex,
  displayNumber,
  rotation,
  active,
  onSelect
}: PdfPageThumbProps) {
  const containerRef = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(displayNumber <= 8);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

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
    }, Math.min(240, (displayNumber - 1) * 30));

    return () => {
      cancelled = true;
      clearTimeout(timer);
      try {
        renderTask?.cancel();
      } catch {}
    };
  }, [visible, pdf, pageIndex, rotation, displayNumber]);

  return (
    <button
      ref={containerRef}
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
  );
}
