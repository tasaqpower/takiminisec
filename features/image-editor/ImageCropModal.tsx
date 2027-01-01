"use client";

import React, { useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Crop, Check, RotateCcw } from "lucide-react";
import type { PdfImageItem } from "./imageTypes";

export interface ImageCropModalProps {
  open: boolean;
  image: PdfImageItem | null;
  onClose: () => void;
  onApply: (result: {
    dataUrl: string;
    format: "png" | "jpeg";
    pixelWidth: number;
    pixelHeight: number;
    newW: number;
    newH: number;
  }) => void;
}

type AspectPreset = "free" | "1:1" | "4:3" | "16:9" | "3:4";

interface CropBox {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  w: number; // 0..1 normalized
  h: number; // 0..1 normalized
}

export function ImageCropModal({ open, image, onClose, onApply }: ImageCropModalProps) {
  const [naturalSize, setNaturalSize] = useState({ w: 1, h: 1 });
  const [crop, setCrop] = useState<CropBox>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [preset, setPreset] = useState<AspectPreset>("free");
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{
    mode: "move" | "nw" | "ne" | "se" | "sw";
    startX: number;
    startY: number;
    startCrop: CropBox;
  } | null>(null);

  useEffect(() => {
    if (open && image) {
      setCrop({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
      setPreset("free");
    }
  }, [open, image?.id]);

  const applyPreset = (p: AspectPreset) => {
    setPreset(p);
    if (p === "free") return;
    const targetRatio =
      p === "1:1" ? 1 : p === "4:3" ? 4 / 3 : p === "16:9" ? 16 / 9 : 3 / 4;
    const imgRatio = naturalSize.w / Math.max(1, naturalSize.h);
    // normalized w/h ratio = targetRatio / imgRatio
    const normRatio = targetRatio / imgRatio;
    let w = 0.85;
    let h = w / normRatio;
    if (h > 0.85) {
      h = 0.85;
      w = h * normRatio;
    }
    w = Math.min(1, Math.max(0.1, w));
    h = Math.min(1, Math.max(0.1, h));
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const stage = stageRef.current;
      if (!d || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dx = (e.clientX - d.startX) / rect.width;
      const dy = (e.clientY - d.startY) / rect.height;
      const s = d.startCrop;
      const minFrac = 0.08;

      if (d.mode === "move") {
        const nx = Math.max(0, Math.min(1 - s.w, s.x + dx));
        const ny = Math.max(0, Math.min(1 - s.h, s.y + dy));
        setCrop({ ...s, x: nx, y: ny });
        return;
      }

      let x0 = s.x;
      let y0 = s.y;
      let x1 = s.x + s.w;
      let y1 = s.y + s.h;

      if (d.mode === "nw" || d.mode === "sw") x0 = Math.max(0, Math.min(x1 - minFrac, s.x + dx));
      if (d.mode === "ne" || d.mode === "se") x1 = Math.min(1, Math.max(x0 + minFrac, s.x + s.w + dx));
      if (d.mode === "nw" || d.mode === "ne") y0 = Math.max(0, Math.min(y1 - minFrac, s.y + dy));
      if (d.mode === "sw" || d.mode === "se") y1 = Math.min(1, Math.max(y0 + minFrac, s.y + s.h + dy));

      let nw = x1 - x0;
      let nh = y1 - y0;

      if (preset !== "free") {
        const targetRatio =
          preset === "1:1" ? 1 : preset === "4:3" ? 4 / 3 : preset === "16:9" ? 16 / 9 : 3 / 4;
        const normRatio = targetRatio / (naturalSize.w / Math.max(1, naturalSize.h));
        const isLeft = d.mode === "nw" || d.mode === "sw";
        const isTop = d.mode === "nw" || d.mode === "ne";
        const anchorX = isLeft ? s.x + s.w : s.x;
        const anchorY = isTop ? s.y + s.h : s.y;
        const maxW = isLeft ? anchorX : 1 - anchorX;
        const maxH = isTop ? anchorY : 1 - anchorY;

        const clampedMaxW = Math.min(maxW, maxH * normRatio);
        const minW = Math.min(clampedMaxW, Math.max(minFrac, minFrac * normRatio));

        nw = Math.max(minW, Math.min(clampedMaxW, nw));
        nh = nw / normRatio;

        x0 = isLeft ? anchorX - nw : anchorX;
        y0 = isTop ? anchorY - nh : anchorY;

        setCrop({ x: x0, y: y0, w: nw, h: nh });
        return;
      }

      setCrop({ x: x0, y: y0, w: Math.max(minFrac, nw), h: Math.max(minFrac, nh) });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [preset, naturalSize]);

  if (!image) return null;

  const outPxW = Math.max(1, Math.round(crop.w * naturalSize.w));
  const outPxH = Math.max(1, Math.round(crop.h * naturalSize.h));

  const handleConfirm = () => {
    const imgEl = imgRef.current;
    if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
    const sx = Math.round(crop.x * imgEl.naturalWidth);
    const sy = Math.round(crop.y * imgEl.naturalHeight);
    const sw = Math.max(4, Math.round(crop.w * imgEl.naturalWidth));
    const sh = Math.max(4, Math.round(crop.h * imgEl.naturalHeight));

    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, sw, sh);

    const fmt: "png" | "jpeg" = image.format === "jpeg" ? "jpeg" : "png";
    const dataUrl = fmt === "jpeg" ? canvas.toDataURL("image/jpeg", 0.94) : canvas.toDataURL("image/png");
    const newW = Math.max(16, Math.round(image.w * crop.w));
    const newH = Math.max(16, Math.round(image.h * crop.h));
    onApply({ dataUrl, format: fmt, pixelWidth: sw, pixelHeight: sh, newW, newH });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="forma-dialog max-w-2xl bg-white dark:bg-[#141827] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700/80 shadow-2xl">
        <DialogTitle className="flex items-center gap-2 text-base">
          <Crop size={17} className="text-indigo-500" />
          Görseli Kırp
        </DialogTitle>
        <DialogDescription className="text-xs">
          Köşelerden sürükleyerek kırpma alanını seç. Kırpılan görsel PDF sayfasına net orijinal çözünürlüğüyle uygulanır.
        </DialogDescription>

        {/* Aspect ratio presets */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg">
            {(["free", "1:1", "4:3", "16:9", "3:4"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => applyPreset(p)}
                className={`px-2.5 h-7 rounded-md text-xs font-medium transition-colors ${
                  preset === p
                    ? "bg-white dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200 shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {p === "free" ? "Serbest" : p}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
            <span>{outPxW} × {outPxH} px</span>
            <button
              type="button"
              onClick={() => {
                setPreset("free");
                setCrop({ x: 0, y: 0, w: 1, h: 1 });
              }}
              className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
            >
              <RotateCcw size={12} /> Sıfırla
            </button>
          </div>
        </div>

        {/* Interactive crop stage */}
        <div className="relative flex items-center justify-center bg-slate-950/90 rounded-xl p-4 overflow-hidden select-none min-h-[260px] max-h-[420px]">
          <div ref={stageRef} className="relative inline-block max-w-full max-h-[380px]">
            <img
              ref={imgRef}
              src={image.dataUrl || image.previewUrl}
              alt={image.name || "Görsel"}
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNaturalSize({ w: el.naturalWidth || 1, h: el.naturalHeight || 1 });
              }}
              className="block max-w-full max-h-[380px] object-contain pointer-events-none select-none"
            />
            {/* Darkened outer mask */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundColor: "rgba(0, 0, 0, 0.55)",
                clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% ${crop.y * 100}%, ${crop.x * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${(crop.y + crop.h) * 100}%, ${(crop.x + crop.w) * 100}% ${(crop.y + crop.h) * 100}%, ${(crop.x + crop.w) * 100}% ${crop.y * 100}%, 0% ${crop.y * 100}%)`
              }}
            />
            {/* Active crop frame */}
            <div
              style={{
                position: "absolute",
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
                cursor: "move",
                touchAction: "none"
              }}
              className="border-2 border-indigo-400 shadow-[0_0_0_1px_rgba(255,255,255,0.65)]"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                dragRef.current = { mode: "move", startX: e.clientX, startY: e.clientY, startCrop: crop };
              }}
            >
              {/* Rule of thirds guide lines */}
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                <div className="border-r border-b border-white" />
                <div className="border-r border-b border-white" />
                <div className="border-b border-white" />
                <div className="border-r border-b border-white" />
                <div className="border-r border-b border-white" />
                <div className="border-b border-white" />
                <div className="border-r border-white" />
                <div className="border-r border-white" />
                <div />
              </div>

              {(["nw", "ne", "se", "sw"] as const).map((corner) => {
                const pos =
                  corner === "nw"
                    ? { top: -7, left: -7, cursor: "nwse-resize" }
                    : corner === "ne"
                    ? { top: -7, right: -7, cursor: "nesw-resize" }
                    : corner === "se"
                    ? { bottom: -7, right: -7, cursor: "nwse-resize" }
                    : { bottom: -7, left: -7, cursor: "nesw-resize" };
                return (
                  <div
                    key={corner}
                    style={{ position: "absolute", width: 14, height: 14, touchAction: "none", ...pos }}
                    className="rounded-full bg-indigo-500 border-2 border-white shadow-md"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      dragRef.current = { mode: corner, startX: e.clientX, startY: e.clientY, startCrop: crop };
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="secondary" onClick={onClose}>
            Vazgeç
          </button>
          <button type="button" className="primary" onClick={handleConfirm}>
            <Check size={16} /> Kırpmayı Uygula
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
