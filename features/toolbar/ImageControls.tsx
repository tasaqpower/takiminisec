"use client";

import React, { useRef } from "react";
import {
  RotateCw,
  Download,
  RefreshCw,
  Trash2,
  X,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  Unlock,
  Copy,
  Crop,
  BookmarkPlus
} from "lucide-react";
import type { PdfImageItem } from "@/features/image-editor/imageTypes";

export interface ImageControlsProps {
  image: PdfImageItem;
  onUpdate: (updated: Partial<PdfImageItem>) => void;
  onDelete: (id: string) => void;
  onDeselect: () => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onDuplicate?: () => void;
  onCrop?: () => void;
  onSaveToVault?: () => void;
  disabled?: boolean;
}

export function ImageControls({
  image,
  onUpdate,
  onDelete,
  onDeselect,
  onBringForward,
  onSendBackward,
  onDuplicate,
  onCrop,
  onSaveToVault,
  disabled = false
}: ImageControlsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleRotate = () => {
    const nextRot = ((image.rotation || 0) + 90) % 360;
    onUpdate({ rotation: nextRot });
  };

  const handleOpacityChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({ opacity: parseFloat(e.target.value) });
  };

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = image.dataUrl || image.previewUrl || "";
    a.download = `${image.name || "gorsel"}.${image.format || "png"}`;
    a.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (image.locked) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const rawDataUrl = reader.result;
      const isJpg = file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
      const isPng = file.type === "image/png" || /\.png$/i.test(file.name);
      const imgEl = new Image();
      imgEl.onload = () => {
        const natW = Math.max(1, imgEl.naturalWidth || image.pixelWidth || 200);
        const natH = Math.max(1, imgEl.naturalHeight || image.pixelHeight || 150);
        if (!isJpg && !isPng) {
          const c = document.createElement("canvas");
          c.width = natW;
          c.height = natH;
          const ctx = c.getContext("2d");
          if (ctx) {
            ctx.drawImage(imgEl, 0, 0);
            const pngUrl = c.toDataURL("image/png");
            onUpdate({
              dataUrl: pngUrl,
              previewUrl: pngUrl,
              format: "png",
              name: file.name,
              pixelWidth: natW,
              pixelHeight: natH,
            });
            return;
          }
        }
        onUpdate({
          dataUrl: rawDataUrl,
          previewUrl: rawDataUrl,
          format: isJpg ? "jpeg" : "png",
          name: file.name,
          pixelWidth: natW,
          pixelHeight: natH,
        });
      };
      imgEl.onerror = () => {
        onUpdate({
          dataUrl: rawDataUrl,
          previewUrl: rawDataUrl,
          format: isJpg ? "jpeg" : "png",
          name: file.name,
        });
      };
      imgEl.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const opacityPercent = Math.round((image.opacity ?? 1) * 100);

  return (
    <div className="flex items-center gap-1.5 shrink-0 animate-in fade-in duration-100 bg-indigo-50/80 dark:bg-indigo-950/45 border border-indigo-200/80 dark:border-indigo-800/60 rounded-md px-2 py-0.5">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-200 pr-1.5 border-r border-indigo-200 dark:border-indigo-800/60">
        <ImageIcon size={14} className="text-indigo-600 dark:text-indigo-400" />
        <span className="max-w-[96px] truncate" title={image.name || "Görsel"}>
          {image.name || "Görsel"}
        </span>
      </div>

      {/* Layer Order */}
      {onBringForward && (
        <button
          type="button"
          aria-label="Görseli öne getir"
          title="Öne getir (Katman yukarı)"
          disabled={disabled || Boolean(image.locked)}
          onClick={onBringForward}
          className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
        >
          <ArrowUp size={13} />
          <span className="hidden xl:inline">Öne</span>
        </button>
      )}
      {onSendBackward && (
        <button
          type="button"
          aria-label="Görseli arkaya gönder"
          title="Arkaya gönder (Katman aşağı)"
          disabled={disabled || Boolean(image.locked)}
          onClick={onSendBackward}
          className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
        >
          <ArrowDown size={13} />
          <span className="hidden xl:inline">Arkaya</span>
        </button>
      )}

      {/* Crop Image */}
      {onCrop && (
        <button
          type="button"
          aria-label="Görseli kırp"
          title="Görseli kırp (Crop)"
          disabled={disabled || Boolean(image.locked)}
          onClick={onCrop}
          className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
        >
          <Crop size={13} />
          <span className="hidden lg:inline">Kırp</span>
        </button>
      )}

      {/* Save to Vault */}
      {onSaveToVault && (
        <button
          type="button"
          aria-label="Kasaya kaydet"
          title="Bu görseli / logoyu Kasaya kaydet"
          disabled={disabled}
          onClick={onSaveToVault}
          className="h-7 w-7 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
        >
          <BookmarkPlus size={13} />
        </button>
      )}

      {/* 90° Rotate + Flip H/V */}
      <button
        type="button"
        aria-label="90 derece döndür"
        title="90° Döndür"
        disabled={disabled || Boolean(image.locked)}
        onClick={handleRotate}
        className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
      >
        <RotateCw size={13} />
        <span className="hidden md:inline">90°</span>
      </button>
      <button
        type="button"
        aria-label="Yatay çevir"
        aria-pressed={Boolean(image.flipH)}
        title="Yatay çevir (Ayna)"
        disabled={disabled || Boolean(image.locked)}
        onClick={() => onUpdate({ flipH: !image.flipH })}
        className={`h-7 w-7 flex items-center justify-center rounded transition-colors ${
          image.flipH
            ? "bg-indigo-200/80 dark:bg-indigo-500/35 text-indigo-800 dark:text-indigo-200"
            : "text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
        }`}
      >
        <FlipHorizontal2 size={13} />
      </button>
      <button
        type="button"
        aria-label="Dikey çevir"
        aria-pressed={Boolean(image.flipV)}
        title="Dikey çevir"
        disabled={disabled || Boolean(image.locked)}
        onClick={() => onUpdate({ flipV: !image.flipV })}
        className={`h-7 w-7 flex items-center justify-center rounded transition-colors ${
          image.flipV
            ? "bg-indigo-200/80 dark:bg-indigo-500/35 text-indigo-800 dark:text-indigo-200"
            : "text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
        }`}
      >
        <FlipVertical2 size={13} />
      </button>

      {/* Opacity */}
      <div className="flex items-center gap-1 px-1.5 h-7 text-xs text-slate-700 dark:text-slate-200">
        <span className="text-[11px] text-muted-foreground hidden sm:inline">Opaklık</span>
        <input
          type="range"
          aria-label="Görsel opaklığı"
          min={0.1}
          max={1}
          step={0.05}
          value={image.opacity ?? 1}
          disabled={disabled || Boolean(image.locked)}
          onChange={handleOpacityChange}
          className="w-14 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
        />
        <span className="w-7 text-[11px] font-mono text-slate-600 dark:text-slate-300 text-right">%{opacityPercent}</span>
      </div>

      {/* Lock */}
      <button
        type="button"
        aria-label={image.locked ? "Kilidi aç" : "Görseli kilitle"}
        title={image.locked ? "Kilidi aç" : "Sabitle / Kilitle"}
        disabled={disabled}
        onClick={() => onUpdate({ locked: !image.locked })}
        className={`h-7 w-7 flex items-center justify-center rounded transition-colors ${
          image.locked
            ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
            : "text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
        }`}
      >
        {image.locked ? <Lock size={13} /> : <Unlock size={13} />}
      </button>

      {/* Duplicate */}
      {onDuplicate && (
        <button
          type="button"
          aria-label="Görseli çoğalt"
          title="Çoğalt (Ctrl+D)"
          disabled={disabled}
          onClick={onDuplicate}
          className="h-7 w-7 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
        >
          <Copy size={13} />
        </button>
      )}

      {/* Replace Image */}
      <button
        type="button"
        aria-label="Görseli değiştir"
        title="Farklı bir görsel seç"
        disabled={disabled || Boolean(image.locked)}
        onClick={() => fileInputRef.current?.click()}
        className="h-7 px-1.5 flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
      >
        <RefreshCw size={13} />
        <span className="hidden lg:inline">Değiştir</span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Download Image */}
      <button
        type="button"
        aria-label="Görseli indir"
        title="Görseli bilgisayarına indir"
        disabled={disabled}
        onClick={handleDownload}
        className="h-7 w-7 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-300 rounded transition-colors"
      >
        <Download size={13} />
      </button>

      {/* Delete Image */}
      <button
        type="button"
        aria-label="Görseli sil"
        title="Görseli sayfadan kaldır"
        disabled={disabled || Boolean(image.locked)}
        onClick={() => onDelete(image.id)}
        className="h-7 px-1.5 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition-colors"
      >
        <Trash2 size={13} />
        <span className="hidden sm:inline">Sil</span>
      </button>

      {/* Deselect / Close */}
      <button
        type="button"
        aria-label="Seçimi kaldır"
        title="Seçimi kaldır (Esc)"
        disabled={disabled}
        onClick={onDeselect}
        className="h-7 w-7 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 rounded transition-colors ml-0.5"
      >
        <X size={14} />
      </button>
    </div>
  );
}
