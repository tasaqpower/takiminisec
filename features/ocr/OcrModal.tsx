"use client";

import React, { useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  ScanText,
  Sparkles,
  FileText,
  Download,
  Loader2,
  CheckCircle2,
  FileCode,
  MousePointer2
} from "lucide-react";
import { toast } from "sonner";
import {
  performOcrOnCanvas,
  terminateOcrWorker,
  exportSearchablePdf,
  exportDocxFromOcr,
  exportTxtFromOcr,
  type OcrPageResult
} from "./ocrEngine";
import { download } from "@/lib/documents";

const DEFAULT_OCR_CONTRAST = 1.4;

const OCR_PAGE_SEPARATOR = "\n\n<<<FORMA_SAYFA>>>\n\n";

function buildEditedOcrResults(
  baseResults: OcrPageResult[],
  editedText: string
): { results: OcrPageResult[]; structureDiverged: boolean } {
  const originalCombined = baseResults.map((r) => r.fullText).join(OCR_PAGE_SEPARATOR);
  if (editedText === originalCombined) {
    return { results: baseResults, structureDiverged: false };
  }

  let structureDiverged = false;
  const pageChunks =
    baseResults.length === 1
      ? [editedText]
      : editedText.includes("<<<FORMA_SAYFA>>>")
      ? editedText.split(/\s*<<<FORMA_SAYFA>>>\s*/)
      : editedText.split(/\n\n+/);
  const perPageChunksMatch = pageChunks.length === baseResults.length;
  if (!perPageChunksMatch) {
    structureDiverged = true;
  }

  const redistributeWords = (
    text: string,
    bbox: { x: number; y: number; width: number; height: number }
  ) => {
    const tokens = text.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    const totalChars =
      tokens.reduce((sum, t) => sum + t.length, 0) + Math.max(0, tokens.length - 1);
    let cursor = 0;
    return tokens.map((tok) => {
      const startFrac = cursor / Math.max(1, totalChars);
      const widthFrac = tok.length / Math.max(1, totalChars);
      cursor += tok.length + 1;
      return {
        text: tok,
        bbox: {
          x: Math.round(bbox.x + startFrac * Math.max(1, bbox.width)),
          y: bbox.y,
          width: Math.max(1, Math.round(widthFrac * Math.max(1, bbox.width))),
          height: Math.max(1, bbox.height)
        },
        confidence: 100
      };
    });
  };

  const cloned = baseResults.map((page, pIdx) => {
    const chunk = perPageChunksMatch ? (pageChunks[pIdx] ?? "") : pIdx === 0 ? editedText : "";
    const editedLines = chunk.split(/\r?\n/);

    if (editedLines.length === page.lines.length) {
      const updatedLines = page.lines.map((line, lIdx) => {
        const nextText = editedLines[lIdx];
        if (nextText === line.text) return line;
        const nextTokens = nextText.trim().split(/\s+/).filter(Boolean);
        const updatedWords =
          nextTokens.length === line.words.length
            ? line.words.map((w, wi) => ({ ...w, text: nextTokens[wi] }))
            : redistributeWords(nextText, line.bbox);
        return {
          ...line,
          text: nextText,
          words: updatedWords,
          segments: undefined,
          style: line.style ? { ...line.style, cropDataUrl: "" } : undefined
        };
      });
      return {
        ...page,
        lines: updatedLines,
        fullText: chunk
      };
    }

    structureDiverged = true;
    if (!perPageChunksMatch && pIdx > 0) {
      return {
        ...page,
        lines: [],
        fullText: ""
      };
    }

    const nonEmptyLines = editedLines.filter((l) => l.length > 0);
    const baseX = page.lines[0]?.bbox.x ?? 20;
    const baseY = page.lines[0]?.bbox.y ?? 20;
    const lineH = page.lines[0]?.bbox.height ?? 14;
    const lineW = Math.max(100, page.width - baseX * 2);
    const stepY =
      page.lines.length > 1
        ? Math.max(
            lineH * 1.2,
            (page.lines[page.lines.length - 1].bbox.y - baseY) / Math.max(1, page.lines.length - 1)
          )
        : lineH * 1.5;

    const updatedLines = nonEmptyLines.map((txt, idx) => {
      const origLine = page.lines[idx];
      const bbox = origLine
        ? { ...origLine.bbox }
        : { x: baseX, y: Math.round(baseY + idx * stepY), width: lineW, height: lineH };
      return {
        text: txt,
        bbox,
        words: redistributeWords(txt, bbox),
        confidence: origLine?.confidence ?? 100,
        style: origLine?.style ? { ...origLine.style, cropDataUrl: "" } : undefined
      };
    });

    return {
      ...page,
      lines: updatedLines,
      fullText: chunk
    };
  });

  return { results: cloned, structureDiverged };
}

function drawWrappedCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(" ");
  let line = "";
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY, maxWidth);
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY, maxWidth);
    curY += lineHeight;
  }
  return curY;
}

interface OcrModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  totalPages: number;
  currentPage: number;
  pdfBytes?: Uint8Array;
  fileName?: string;
  onInsertText?: (text: string) => void;
  onApplyOcr?: (results: OcrPageResult[]) => void;
}

export function OcrModal({
  open,
  onOpenChange,
  totalPages,
  currentPage,
  pdfBytes,
  fileName = "belge.pdf",
  onInsertText,
  onApplyOcr
}: OcrModalProps) {
  const [mode, setMode] = useState<"current" | "all">("current");
  const [cleaningEnabled, setCleaningEnabled] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [results, setResults] = useState<OcrPageResult[] | null>(null);
  const [editableText, setEditableText] = useState("");
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);

  const editedMeta = React.useMemo(() => {
    if (!results) return null;
    return buildEditedOcrResults(results, editableText);
  }, [results, editableText]);

  const lowConfidenceWords = React.useMemo(() => {
    if (!results) return [];
    const list: { text: string; confidence: number }[] = [];
    for (const r of results) {
      for (const l of r.lines) {
        for (const w of l.words) {
          if (w.confidence < 80) {
            list.push({ text: w.text, confidence: w.confidence });
          }
        }
      }
    }
    return list;
  }, [results]);

  const cancelRequested = useRef(false);

  // Update preview once Radix DialogPortal mounts the canvas node
  useEffect(() => {
    if (!open || !previewCanvas) return;
    const rafId = requestAnimationFrame(() => {
      const ctx = previewCanvas.getContext("2d");
      if (!ctx) return;

      const w = previewCanvas.width;
      const h = previewCanvas.height;
      const pad = 10;
      const innerX = pad;
      const innerY = pad;
      const innerW = w - pad * 2;
      const innerH = h - pad * 2;

      ctx.fillStyle = cleaningEnabled ? "#e2e8f0" : "#e7e5e4";
      ctx.fillRect(0, 0, w, h);

      if (cleaningEnabled) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(innerX, innerY, innerW, innerH);
      } else {
        const grad = ctx.createLinearGradient(innerX, innerY, innerX + innerW, innerY + innerH);
        grad.addColorStop(0, "#fef3c7");
        grad.addColorStop(0.6, "#fde68a");
        grad.addColorStop(1, "#e7d8b1");
        ctx.fillStyle = grad;
        ctx.fillRect(innerX, innerY, innerW, innerH);
      }

      const textX = innerX + 12;
      const maxTextW = innerW - 24;

      ctx.textBaseline = "top";
      ctx.fillStyle = cleaningEnabled ? "#0f172a" : "#44403c";
      ctx.font = "bold 12px sans-serif";
      const nextY = drawWrappedCanvasText(
        ctx,
        "Örnek Metin: Türkçe (ç, ğ, ı, ö, ş, ü)",
        textX,
        innerY + 14,
        maxTextW,
        16
      );

      ctx.font = "11px sans-serif";
      ctx.fillStyle = cleaningEnabled ? "#334155" : "#57534e";
      drawWrappedCanvasText(
        ctx,
        "Arka plan temizleme sararma ve tarama gölgelerini azaltarak karakter sınırlarını netleştirir.",
        textX,
        nextY + 6,
        maxTextW,
        15
      );
    });

    return () => cancelAnimationFrame(rafId);
  }, [open, previewCanvas, cleaningEnabled]);

  const handleStartOcr = async () => {
    if (!pdfBytes) {
      toast.error("PDF verisi bulunamadı.");
      return;
    }

    setIsRunning(true);
    setProgress(5);
    setStatusMsg("PDF sayfaları hazırlanıyor…");
    cancelRequested.current = false;

    let loadingTask: any = null;
    try {
      const pdfjsLib = await import("pdfjs-dist");
      if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }

      loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });
      const pdfDoc = await loadingTask.promise;

      const pageList = mode === "current" ? [currentPage] : Array.from({ length: totalPages }, (_, i) => i + 1);
      const resList: OcrPageResult[] = [];

      for (let i = 0; i < pageList.length; i++) {
        if (cancelRequested.current) {
          toast.info("OCR işlemi iptal edildi.");
          break;
        }

        const pNum = pageList[i];
        setStatusMsg(`Sayfa ${pNum} taranıyor (${i + 1}/${pageList.length})…`);

        const page = await pdfDoc.getPage(pNum);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) throw new Error("Canvas context creation failed");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx as any, viewport, canvas: canvas as any }).promise;

        if (cancelRequested.current) break;

        const pageRes = await performOcrOnCanvas(
          canvas,
          pNum,
          {
            grayscale: cleaningEnabled,
            binarize: cleaningEnabled,
            contrast: DEFAULT_OCR_CONTRAST
          },
          (pct, status) => {
            if (!cancelRequested.current) {
              const base = (i / pageList.length) * 100;
              const step = (1 / pageList.length) * pct;
              setProgress(Math.round(base + step));
              setStatusMsg(status);
            }
          },
          "tur+eng"
        );
        canvas.width = 0;
        canvas.height = 0;

        resList.push(pageRes);
        setProgress(Math.round(((i + 1) / pageList.length) * 100));
      }

      if (!cancelRequested.current && resList.length > 0) {
        setResults(resList);
        setEditableText(resList.map(r => r.fullText).join(resList.length > 1 ? OCR_PAGE_SEPARATOR : "\n\n"));
        toast.success("OCR tamamlandı!");
      }
    } catch (err: any) {
      console.error("OCR error:", err);
      toast.error("OCR sırasında bir hata oluştu: " + (err.message || "Bilinmeyen hata"));
    } finally {
      try { await loadingTask?.destroy?.(); } catch {}
      setIsRunning(false);
    }
  };

  const handleDownloadSearchablePdf = async () => {
    if (!results || !pdfBytes) {
      toast.error("Orijinal PDF verisi bulunamadı.");
      return;
    }
    try {
      const effective = editedMeta?.results ?? results;
      const bytes = await exportSearchablePdf(pdfBytes, effective);
      download(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }), `${fileName.replace(/\.pdf$/i, "")}_aranabilir.pdf`);
      toast.success(
        editedMeta?.structureDiverged
          ? "Arama yapılabilir PDF indirildi (satır yapısı değiştiği için metin konumları yaklaşık yerleştirildi)."
          : "Arama yapılabilir PDF indirildi."
      );
    } catch (e) {
      console.error(e);
      toast.error("PDF oluşturulamadı.");
    }
  };

  const handleDownloadDocx = async () => {
    if (!results) return;
    try {
      const effective = editedMeta?.results ?? results;
      const blob = await exportDocxFromOcr(effective);
      download(blob, `${fileName.replace(/\.pdf$/i, "")}_ocr.docx`);
      toast.success("Word (DOCX) belgesi indirildi.");
    } catch (e) {
      console.error(e);
      toast.error("DOCX oluşturulamadı.");
    }
  };

  const handleDownloadTxt = () => {
    if (!results) return;
    const txt = editableText || exportTxtFromOcr(results);
    download(new Blob([txt], { type: "text/plain;charset=utf-8" }), `${fileName.replace(/\.pdf$/i, "")}_ocr.txt`);
    toast.success("TXT dosyası indirildi.");
  };

  const handleInsertIntoDocument = () => {
    if (!results || !onInsertText) return;
    const textToInsert = editableText || results.map(r => r.fullText).join("\n\n");
    onInsertText(textToInsert);
    toast.success("Tanınan metin belgeye eklendi.");
    onOpenChange(false);
  };

  const handleApplyToCanvas = () => {
    if (!results || results.length === 0) {
      toast.error("Tanınmış metin bulunamadı.");
      return;
    }
    if (onApplyOcr) {
      onApplyOcr(editedMeta?.results ?? results);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl p-6 border border-slate-100 dark:border-slate-700 text-slate-900 dark:text-slate-100 max-h-[90vh] overflow-y-auto">
        <DialogTitle className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <ScanText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          Yerel OCR — Metin Tanıma
        </DialogTitle>
        <DialogDescription className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Taranmış belgeleri ve resimleri tamamen cihazınızda çalışan yapay zeka ile aranabilir metne dönüştürün.
        </DialogDescription>

        {!results ? (
          <div className="space-y-6 mt-4">
            {/* Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                  Tanınacak Sayfalar
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("current")}
                    className={`flex-1 py-2 text-xs font-medium rounded-md border transition-all ${
                      mode === "current"
                        ? "bg-indigo-50 dark:bg-indigo-500/20 border-indigo-500 dark:border-indigo-400 text-indigo-700 dark:text-indigo-200 shadow-sm"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    Mevcut Sayfa ({currentPage})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("all")}
                    className={`flex-1 py-2 text-xs font-medium rounded-md border transition-all ${
                      mode === "all"
                        ? "bg-indigo-50 dark:bg-indigo-500/20 border-indigo-500 dark:border-indigo-400 text-indigo-700 dark:text-indigo-200 shadow-sm"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    Tüm Belge ({totalPages} Sayfa)
                  </button>
                </div>

                <div className="mt-4">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                    Dil Desteği
                  </label>
                  <div className="text-xs text-slate-700 dark:text-slate-200 font-medium bg-white dark:bg-slate-900 px-3 py-2 rounded border border-slate-200 dark:border-slate-700">
                    🇹🇷 Türkçe + 🇬🇧 English (Tam Destek)
                  </div>
                </div>
              </div>

              {/* Background Clean preview */}
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                    Arka Plan Temizleme
                  </label>
                  <input
                    type="checkbox"
                    checked={cleaningEnabled}
                    onChange={e => setCleaningEnabled(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 bg-white dark:bg-slate-900"
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  Gölgeleri, sararmış arka planı ve tarama noktalarını temizler.
                </p>

                <div className="border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950 overflow-hidden flex-1 flex items-center justify-center p-2">
                  <canvas ref={setPreviewCanvas} width={300} height={116} className="w-full h-auto block rounded-xs" />
                </div>
              </div>
            </div>

            {/* Progress if running */}
            {isRunning && (
              <div className="p-4 bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-indigo-900 dark:text-indigo-200">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                    {statusMsg}
                  </span>
                  <span>%{progress}</span>
                </div>
                <div className="w-full h-2 bg-indigo-200/60 dark:bg-indigo-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Footer buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Vazgeç
              </button>
              {isRunning ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelRequested.current = true;
                    void terminateOcrWorker();
                    setIsRunning(false);
                    setStatusMsg("İşlem iptal edildi.");
                    toast.info("OCR işlemi iptal edildi.");
                  }}
                  className="px-4 py-2 text-sm font-medium text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-lg"
                >
                  İptal Et
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartOcr}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm"
                >
                  <ScanText className="w-4 h-4" />
                  Metni Tanı ve Başlat
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Results view */
          <div className="space-y-4 mt-4">
            {/* Results Header & Sayfada Düzenle CTA */}
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div>
                <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 text-sm font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{results.length} sayfa başarıyla tarandı</span>
                  <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200 text-xs font-semibold rounded-full">
                    %{Math.round(results.reduce((a, b) => a + b.averageConfidence, 0) / results.length)} Güven
                  </span>
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/90 mt-1">
                  Metinleri doğrudan PDF sayfası üzerinde tıklayarak, normal bir PDF gibi düzenleyin.
                </p>
              </div>
              {onApplyOcr && (
                <button
                  type="button"
                  onClick={handleApplyToCanvas}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-lg shadow-sm transition-all shrink-0 cursor-pointer"
                >
                  <MousePointer2 className="w-4 h-4" />
                  Sayfada Düzenlemeye Başla
                </button>
              )}
            </div>

            {/* Low-confidence words review chips */}
            {lowConfidenceWords.length > 0 && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <span>Düşük Güvenli Kelimeler ({lowConfidenceWords.length})</span>
                  <span className="text-[11px] font-normal text-amber-700 dark:text-amber-300/90">Aşağıdaki metin kutusundan doğrudan düzeltebilirsiniz</span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {lowConfidenceWords.slice(0, 30).map((w, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100/80 dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 rounded text-xs text-amber-900 dark:text-amber-100 font-mono"
                      title={`Güven: %${w.confidence}`}
                    >
                      {w.text}
                      <span className="text-[10px] text-amber-600 dark:text-amber-300 font-sans">%{w.confidence}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Text preview & editor */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Tanınan Metin (Düzenlenebilir)
                </label>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">Yaptığınız düzeltmeler tüm çıktılara uygulanır</span>
              </div>
              <textarea
                rows={8}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                className="w-full text-xs font-mono p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              {editedMeta?.structureDiverged && (
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  Satır sayısı veya sayfa ayracı orijinal taramadan farklı; DOCX/TXT tam metni korur, PDF metin katmanı ve sayfa yerleşimi yaklaşık hizalanır.
                </p>
              )}
            </div>

            {/* Export buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  onClick={() => setResults(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  ← Yeni Tarama
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onInsertText && (
                  <button
                    type="button"
                    onClick={handleInsertIntoDocument}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg border border-indigo-200 dark:border-indigo-700 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Belgeye Ekle
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <FileCode className="w-3.5 h-3.5" />
                  TXT İndir
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDocx}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg border border-blue-200 dark:border-blue-700 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  DOCX İndir
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSearchablePdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Arama Yapılabilir PDF
                </button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
