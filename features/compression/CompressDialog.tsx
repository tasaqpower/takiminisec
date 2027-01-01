"use client";

import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Archive, CheckCircle2, Download, FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  compressPdfDocument,
  estimateCompressedSize,
  PRESET_CONFIGS,
  type CompressionPreset,
  type CompressionResult
} from "./compressPdf";
import { download } from "@/lib/documents";

interface CompressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pdfBytes?: Uint8Array;
  fileName?: string;
  onApplyCompressedBytes?: (newBytes: Uint8Array) => void;
}

export function CompressDialog({
  open,
  onOpenChange,
  pdfBytes,
  fileName = "belge.pdf",
  onApplyCompressedBytes
}: CompressDialogProps) {
  const [preset, setPreset] = useState<CompressionPreset>("balanced");
  const [customDpi, setCustomDpi] = useState(120);
  const [customQuality, setCustomQuality] = useState(0.65);
  const [isCompressing, setIsCompressing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reset stale result and error whenever dialog opens or source PDF bytes change
  useEffect(() => {
    if (open) {
      setResult(null);
      setError(null);
      setProgress(0);
    }
  }, [open, pdfBytes]);

  const originalSize = pdfBytes ? pdfBytes.byteLength : 1024 * 1024;
  const estimatedSize = estimateCompressedSize(originalSize, preset, customQuality);
  const estimatedSavings =
    originalSize > 0 ? Math.round(((originalSize - estimatedSize) / originalSize) * 100) : 0;

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleCompress = async () => {
    if (!pdfBytes) {
      const msg = "PDF verisi bulunamadı.";
      setError(msg);
      toast.error(msg);
      return;
    }

    setIsCompressing(true);
    setProgress(10);
    setResult(null);
    setError(null);

    try {
      const res = await compressPdfDocument(
        pdfBytes,
        {
          preset,
          dpi: customDpi,
          quality: customQuality
        },
        (cur, total) => {
          setProgress(Math.round((cur / total) * 100));
        }
      );

      setResult(res);
      toast.success("PDF başarıyla sıkıştırıldı!");
    } catch (err: any) {
      console.error("Compression error:", err);
      const msg = "Sıkıştırma sırasında bir hata oluştu: " + (err?.message || String(err));
      setError(msg);
      toast.error("Sıkıştırma sırasında bir hata oluştu.");
    } finally {
      setIsCompressing(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const cleanName = fileName.replace(/\.pdf$/i, "");
    download(
      new Blob([new Uint8Array(result.compressedBytes)], { type: "application/pdf" }),
      `${cleanName}_sikistirilmis.pdf`
    );
    toast.success("Sıkıştırılmış PDF indirildi.");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-white dark:bg-slate-900 rounded-xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <DialogTitle className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Archive className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          PDF Dosyasını Sıkıştır
        </DialogTitle>
        <DialogDescription className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Görüntü kalitesini optimize ederek dosya boyutunu küçültün. Tamamen tarayıcınızda işlenir.
        </DialogDescription>

        {error && (
          <div className="mt-3 p-3 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700/60 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!result ? (
          <div className="space-y-5 mt-4">
            {/* Presets */}
            <div className="space-y-2.5">
              {(Object.keys(PRESET_CONFIGS) as Array<Exclude<CompressionPreset, "custom">>).map((key) => {
                const cfg = PRESET_CONFIGS[key];
                const active = preset === key;
                const presetEstimated = estimateCompressedSize(originalSize, key);
                const presetSavings =
                  originalSize > 0
                    ? Math.round(((originalSize - presetEstimated) / originalSize) * 100)
                    : 0;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    className={`w-full flex flex-col items-stretch justify-start gap-1 text-left p-3.5 rounded-lg border transition-all ${
                      active
                        ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/50 dark:border-indigo-500 ring-1 ring-indigo-500"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{cfg.label}</span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-200 whitespace-nowrap shrink-0">
                        ~%{presetSavings} tasarruf
                      </span>
                    </div>
                    <p
                      className={`text-xs ${
                        active ? "text-slate-600 dark:text-slate-200" : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {cfg.desc}
                    </p>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setPreset("custom")}
                className={`w-full flex flex-col items-stretch justify-start gap-1 text-left p-3.5 rounded-lg border transition-all ${
                  preset === "custom"
                    ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/50 dark:border-indigo-500 ring-1 ring-indigo-500"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 w-full">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Özel Ayarlar</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">DPI ve Kaliteyi Kendin Belirle</span>
                </div>
              </button>
            </div>

            {/* Custom sliders if custom is chosen */}
            {preset === "custom" && (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-200 dark:border-slate-700 space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    <span>Çözünürlük (DPI)</span>
                    <span>{customDpi} DPI</span>
                  </div>
                  <input
                    type="range"
                    min="72"
                    max="200"
                    step="10"
                    value={customDpi}
                    onChange={(e) => setCustomDpi(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    <span>Görüntü Kalitesi</span>
                    <span>%{Math.round(customQuality * 100)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.3"
                    max="0.95"
                    step="0.05"
                    value={customQuality}
                    onChange={(e) => setCustomQuality(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>
            )}

            {/* Rasterization Warning for Strong and Custom modes */}
            {(preset === "strong" || preset === "custom") && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span className="text-base leading-none">⚠️</span>
                <div>
                  <strong className="font-semibold block">Rasterizasyon Uyarısı:</strong>
                  <span>Bu mod sayfaları görsel katmanına dönüştürür. Metin seçilebilirliği, köprü bağlantıları ve interaktif form alanları düzleştirilip görsele gömülecektir.</span>
                </div>
              </div>
            )}

            {/* Estimated preview card */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-lg flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Orijinal Boyut</span>
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-100">{formatBytes(originalSize)}</span>
              </div>
              <div className="text-indigo-500 dark:text-indigo-400 font-bold text-sm">→</div>
              <div className="text-right">
                <span className="text-xs text-indigo-600 dark:text-indigo-300 font-medium block">Tahmini Boyut (-%{estimatedSavings})</span>
                <span className="text-sm font-bold text-indigo-700 dark:text-indigo-200">{formatBytes(estimatedSize)}</span>
              </div>
            </div>

            {/* Progress if compressing */}
            {isCompressing && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-indigo-900 dark:text-indigo-200">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                    Sayfalar optimize ediliyor…
                  </span>
                  <span>%{progress}</span>
                </div>
                <div className="w-full h-2 bg-indigo-100 dark:bg-indigo-950/80 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-600 transition-all duration-300" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isCompressing}
                onClick={handleCompress}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm disabled:opacity-60"
              >
                {isCompressing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
                Sıkıştırmayı Başlat
              </button>
            </div>
          </div>
        ) : (
          /* Result view */
          <div className="space-y-5 mt-4">
            {result.reductionPercentage === 0 ? (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-500 dark:text-slate-400 mx-auto" />
                <h4 className="font-semibold text-slate-900 dark:text-slate-100 text-base">Belge Zaten Optimum Düzeyde</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Bu belge zaten sıkıştırılmış nesne akışlarına sahip veya daha fazla kayıpsız küçültme yapılamıyor (%0 azalma).
                </p>
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-200 dark:border-slate-700 text-center">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">Boyut</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{formatBytes(result.originalSize)}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">Durum</span>
                    <span className="text-sm font-medium text-indigo-600 dark:text-indigo-300">%100 Orijinal Korundu</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <h4 className="font-semibold text-emerald-900 dark:text-emerald-200 text-base">Sıkıştırma Tamamlandı!</h4>
                <p className="text-xs text-emerald-700 dark:text-emerald-300">Dosyanız başarıyla optimize edildi ve küçültüldü.</p>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-emerald-200/70 dark:border-emerald-800/60 text-center">
                  <div>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 block">Önceki</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{formatBytes(result.originalSize)}</span>
                  </div>
                  <div>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 block">Sonraki</span>
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">{formatBytes(result.compressedSize)}</span>
                  </div>
                  <div>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 block">Tasarruf</span>
                    <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">-%{result.reductionPercentage}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 flex-wrap">
              <button
                type="button"
                onClick={() => setResult(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Tekrar Dene
              </button>
              <div className="flex items-center gap-2">
                {onApplyCompressedBytes && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!result) return;
                      onApplyCompressedBytes(result.compressedBytes);
                      onOpenChange(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-700 rounded-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Çalışma Alanına Uygula
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  İndir
                </button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
