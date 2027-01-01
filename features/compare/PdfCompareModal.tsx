"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  GitCompare,
  Upload,
  X,
  Download,
  FileSpreadsheet,
  FileCode,
  Eye,
  Maximize2,
} from "lucide-react";
import type { CompareMode, CompareOptions, CompareSummary } from "./compareTypes";
import { comparePdfs, exportCompareReport } from "./compareEngine";

interface PdfCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPdfBytes?: Uint8Array | null;
  currentFileName?: string;
}

export function PdfCompareModal({
  isOpen,
  onClose,
  currentPdfBytes,
  currentFileName = "belge.pdf",
}: PdfCompareModalProps) {
  const [docABytes, setDocABytes] = useState<Uint8Array | null>(currentPdfBytes || null);
  const [docAName, setDocAName] = useState<string>(currentPdfBytes ? currentFileName : "");
  const [docBBytes, setDocBBytes] = useState<Uint8Array | null>(null);
  const [docBName, setDocBName] = useState<string>("");

  const manualDocAOverrideRef = useRef<boolean>(false);

  const [options, setOptions] = useState<CompareOptions>({
    mode: "text",
    ignoreWhitespace: true,
    caseSensitive: true,
    pixelThreshold: 35,
    dpi: 100,
  });

  const [summary, setSummary] = useState<CompareSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const [onlyDiffPages, setOnlyDiffPages] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);

  // Sync Doc A with the active workspace document whenever modal opens or workspace doc changes,
  // unless user manually picked a custom Doc A inside this open session.
  useEffect(() => {
    if (!isOpen) {
      manualDocAOverrideRef.current = false;
      setLightboxImage(null);
      setError(null);
      return;
    }

    if (!manualDocAOverrideRef.current) {
      setDocABytes(currentPdfBytes || null);
      setDocAName(currentPdfBytes ? currentFileName || "belge.pdf" : "");
      setSummary(null);
    }
  }, [isOpen, currentPdfBytes, currentFileName]);

  if (!isOpen) return null;

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "A" | "B"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const bytes = new Uint8Array(reader.result as ArrayBuffer);
      setError(null);
      setSummary(null);
      if (target === "A") {
        manualDocAOverrideRef.current = true;
        setDocABytes(bytes);
        setDocAName(file.name);
      } else {
        setDocBBytes(bytes);
        setDocBName(file.name);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleRunCompare = async () => {
    if (!docABytes || !docBBytes) {
      setError("Lütfen karşılaştırılacak her iki PDF belgesini de seçin.");
      return;
    }

    setIsComparing(true);
    setError(null);
    try {
      const res = await comparePdfs(docABytes, docBBytes, options);
      setSummary(res);
    } catch (err: unknown) {
      setError(`Karşılaştırma hatası: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsComparing(false);
    }
  };

  const handleExport = async (format: "json" | "html" | "summaryPdf") => {
    if (!summary) return;
    try {
      setError(null);
      const report = await exportCompareReport(summary, format, docAName, docBName);
      if (format === "json" || format === "html") {
        const mime = format === "json" ? "application/json" : "text/html";
        const blob = new Blob([report as string], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `karsilastirma_${docAName}_vs_${docBName}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const pdfOut = report instanceof Uint8Array ? new Uint8Array(report) : report;
        const blob = new Blob([pdfOut as BlobPart], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `karsilastirma_raporu_${Date.now()}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err: unknown) {
      setError(`Rapor indirme hatası: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const displayedPages = summary
    ? onlyDiffPages
      ? summary.pageDiffs.filter((p) => p.hasDifferences)
      : summary.pageDiffs
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative flex flex-col w-full max-w-5xl h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <GitCompare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                İki PDF Belgesini Karşılaştır
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Eski ve yeni sürümler arasındaki metin ve piksel farklarını yerel olarak tespit edin.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Setup & Selector Bar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Doc A */}
          <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider block">
                Orijinal / Eski Belge (A)
              </span>
              <span className="text-xs text-slate-800 dark:text-slate-200 font-medium truncate max-w-[220px] block">
                {docABytes ? docAName || "belge.pdf" : "Henüz dosya seçilmedi"}
              </span>
            </div>
            <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer transition-colors shrink-0">
              <Upload className="w-3.5 h-3.5" />
              Dosya Değiştir
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => handleFileUpload(e, "A")}
              />
            </label>
          </div>

          {/* Doc B */}
          <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">
                Yeni / Revize Belge (B)
              </span>
              <span className="text-xs text-slate-800 dark:text-slate-200 font-medium truncate max-w-[220px] block">
                {docBName || "Karşılaştırılacak belgeyi seçin"}
              </span>
            </div>
            <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg cursor-pointer transition-colors shadow-sm shrink-0">
              <Upload className="w-3.5 h-3.5" />
              PDF Seç (B)
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => handleFileUpload(e, "B")}
              />
            </label>
          </div>
        </div>

        {/* Options & Action Row */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-600 dark:text-slate-400">Mod:</span>
              <select
                value={options.mode}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, mode: e.target.value as CompareMode }))
                }
                className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded px-2 py-1 text-slate-800 dark:text-slate-200"
              >
                <option value="text">Metin Karşılaştırması</option>
                <option value="visual">Piksel / Görsel</option>
                <option value="combined">Birleşik (Metin + Görsel)</option>
              </select>
            </div>

            <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={options.ignoreWhitespace}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, ignoreWhitespace: e.target.checked }))
                }
                className="rounded accent-indigo-600"
              />
              Boşlukları Yoksay
            </label>
          </div>

          <button
            type="button"
            onClick={handleRunCompare}
            disabled={!docABytes || !docBBytes || isComparing}
            className="flex items-center gap-2 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold rounded-lg shadow-sm transition-colors"
          >
            <GitCompare className="w-3.5 h-3.5" />
            {isComparing ? "Karşılaştırılıyor..." : "Şimdi Karşılaştır"}
          </button>
        </div>

        {/* Content Body / Results View */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50 dark:bg-slate-950/30">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700/60 text-red-700 dark:text-red-300 text-xs">
              {error}
            </div>
          )}

          {!summary ? (
            <div className="flex flex-col items-center justify-center h-full text-center text-slate-500 dark:text-slate-500 space-y-2">
              <GitCompare className="w-12 h-12 text-slate-300 dark:text-slate-700" />
              <p className="text-sm text-slate-700 dark:text-slate-400">
                Karşılaştırmayı başlatmak için her iki PDF belgesini seçin.
              </p>
              <p className="text-xs">
                Tüm farklar satır satır metin ve görsel piksel haritasıyla incelenir.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Stats Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-center">
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    +{summary.addedCount}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Eklenen Satır / Öğe
                  </div>
                </div>
                <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-center">
                  <div className="text-lg font-bold text-rose-600 dark:text-rose-400">
                    -{summary.deletedCount}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Silinen Satır / Öğe
                  </div>
                </div>
                <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-center">
                  <div className="text-lg font-bold text-amber-600 dark:text-amber-400">
                    ~{summary.modifiedCount}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Değiştirilen Satır
                  </div>
                </div>
                <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-center">
                  <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                    {summary.totalDifferences}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Farklı Sayfa Sayısı
                  </div>
                </div>
              </div>

              {/* View filter */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyDiffPages}
                    onChange={(e) => setOnlyDiffPages(e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  Yalnızca fark bulunan sayfaları göster ({summary.totalDifferences} sayfa)
                </label>
                <span>İşlem süresi: {summary.executionTimeMs} ms</span>
              </div>

              {/* Diff List */}
              <div className="space-y-4">
                {displayedPages.map((page) => {
                  const hasVisualDiff = Boolean(page.diffImageDataUrl);
                  const showVisualMeta =
                    hasVisualDiff || summary.mode !== "text" || page.diffPercent > 0;

                  return (
                    <div
                      key={page.pageIndex}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden shadow-xs"
                    >
                      <div className="px-4 py-2 bg-slate-100/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          Sayfa {page.pageIndex + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          {showVisualMeta && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                page.diffPercent > 0
                                  ? "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300"
                                  : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              Görsel Fark: %{page.diffPercent}
                              {page.diffPixelCount > 0
                                ? ` (${page.diffPixelCount.toLocaleString("tr-TR")} px)`
                                : ""}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                              page.hasDifferences
                                ? "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300"
                                : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            {page.hasDifferences ? "Fark Tespit Edildi" : "Aynı"}
                          </span>
                        </div>
                      </div>

                      <div
                        className={`p-3 gap-4 ${
                          hasVisualDiff && page.textDiffs.length > 0
                            ? "grid grid-cols-1 lg:grid-cols-2"
                            : "space-y-3"
                        }`}
                      >
                        {/* Visual Pixel Diff Overlay Preview (M1) */}
                        {hasVisualDiff && page.diffImageDataUrl && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                                <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                Piksel Fark Haritası (Kırmızı: Değişen Alanlar)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    src: page.diffImageDataUrl!,
                                    title: `Sayfa ${page.pageIndex + 1} — Görsel Fark: %${page.diffPercent}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] transition-colors"
                                title="Büyüt"
                              >
                                <Maximize2 className="w-3 h-3" />
                                Büyüt
                              </button>
                            </div>
                            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-2 flex items-center justify-center overflow-hidden">
                              <img
                                src={page.diffImageDataUrl}
                                alt={`Sayfa ${page.pageIndex + 1} görsel fark`}
                                className="max-h-80 w-auto object-contain rounded cursor-zoom-in"
                                onClick={() =>
                                  setLightboxImage({
                                    src: page.diffImageDataUrl!,
                                    title: `Sayfa ${page.pageIndex + 1} — Görsel Fark: %${page.diffPercent}`,
                                  })
                                }
                              />
                            </div>
                          </div>
                        )}

                        {/* Text Diff Lines */}
                        {page.textDiffs.length > 0 && (
                          <div className="space-y-1 font-mono text-xs max-h-96 overflow-y-auto">
                            {page.textDiffs.map((diff, didx) => (
                              <div
                                key={didx}
                                className={`px-2 py-1 rounded flex items-start gap-2 ${
                                  diff.type === "added"
                                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-l-2 border-emerald-500"
                                    : diff.type === "deleted"
                                    ? "bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-l-2 border-rose-500"
                                    : diff.type === "modified"
                                    ? "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-l-2 border-amber-500"
                                    : "text-slate-500 dark:text-slate-500"
                                }`}
                              >
                                <span className="font-bold select-none w-4 shrink-0">
                                  {diff.type === "added"
                                    ? "+"
                                    : diff.type === "deleted"
                                    ? "-"
                                    : diff.type === "modified"
                                    ? "~"
                                    : " "}
                                </span>
                                <span className="flex-1 whitespace-pre-wrap break-words">
                                  {diff.text}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Kapat
          </button>

          {summary && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExport("json")}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors"
              >
                <FileCode className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => handleExport("html")}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                HTML Rapor
              </button>
              <button
                type="button"
                onClick={() => handleExport("summaryPdf")}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg shadow-sm transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Özet PDF İndir
              </button>
            </div>
          )}
        </div>

        {/* Lightbox for zoomed pixel diff preview */}
        {lightboxImage && (
          <div
            className="absolute inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center p-6"
            onClick={() => setLightboxImage(null)}
          >
            <div
              className="max-w-4xl max-h-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {lightboxImage.title}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-auto bg-white flex items-center justify-center">
                <img
                  src={lightboxImage.src}
                  alt={lightboxImage.title}
                  className="max-h-[70vh] w-auto object-contain"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
