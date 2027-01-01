"use client";

import React, { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  RotateCw,
  Copy,
  Trash2,
  Plus,
  Download,
  CheckSquare,
  Square,
  ArrowLeft,
  ArrowRight,
  Check,
  FilePlus,
  RefreshCcw,
  Undo2,
  Redo2,
  Loader2
} from "lucide-react";
import { toast } from "sonner";
import type { PageItem } from "@/lib/documents";
import { PDFDocument, degrees } from "pdf-lib";
import { download } from "@/lib/documents";

export interface PageOrganizerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pages: PageItem[];
  pdfBytes?: Uint8Array;
  onApplyPages: (newPages: PageItem[], newPdfBytes?: Uint8Array) => void;
  fileName?: string;
}

interface OrganizerPageItem extends PageItem {
  uid: string;
}

interface OrganizerSnapshot {
  pages: OrganizerPageItem[];
  pdfBytes: Uint8Array | undefined;
}

let uidCounter = 0;
function nextUid(prefix = "pg"): string {
  uidCounter += 1;
  return `${prefix}_${uidCounter}_${Date.now()}`;
}

function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Materializes a new PDF document strictly following `pageItems` order, deletions,
 * duplicates, blank pages, external merges, and per-page delta rotations.
 */
async function rebuildOrganizedPdfBytes(
  sourceBytes: Uint8Array,
  pageItems: PageItem[]
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();

  try {
    const title = srcDoc.getTitle();
    if (title) outDoc.setTitle(title);
    const author = srcDoc.getAuthor();
    if (author) outDoc.setAuthor(author);
    const subject = srcDoc.getSubject();
    if (subject) outDoc.setSubject(subject);
    const creator = srcDoc.getCreator();
    if (creator) outDoc.setCreator(creator);
    const producer = srcDoc.getProducer();
    if (producer) outDoc.setProducer(producer);
  } catch {
    // Metadata copy is best-effort
  }

  const srcCount = srcDoc.getPageCount();
  for (const item of pageItems) {
    if (item.index < 0 || item.index >= srcCount) continue;
    const [copied] = await outDoc.copyPages(srcDoc, [item.index]);
    const existingAngle = copied.getRotation().angle || 0;
    const finalAngle = normalizeAngle(existingAngle + (item.rotation || 0));
    copied.setRotation(degrees(finalAngle));
    outDoc.addPage(copied);
  }

  return await outDoc.save();
}

/**
 * Parses user range strings such as "1-3, 5, 8-10" into 0-indexed page numbers
 */
export function parsePageRange(input: string, maxPages: number): number[] {
  if (!input.trim() || maxPages <= 0) return [];
  const parts = input.split(",").map((s) => s.trim()).filter(Boolean);
  const result = new Set<number>();

  for (const part of parts) {
    if (part.includes("-")) {
      const [startStr, endStr] = part.split("-").map((s) => s.trim());
      const s = parseInt(startStr, 10);
      const e = parseInt(endStr, 10);
      if (!isNaN(s) && !isNaN(e)) {
        const from = Math.max(1, Math.min(s, e));
        const to = Math.min(maxPages, Math.max(s, e));
        for (let i = from; i <= to; i++) {
          result.add(i - 1);
        }
      }
    } else {
      const n = parseInt(part, 10);
      if (!isNaN(n) && n >= 1 && n <= maxPages) {
        result.add(n - 1);
      }
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

function PageThumbnail({
  pdfBytes,
  pageIndex,
  rotation,
  sharedDoc
}: {
  pdfBytes?: Uint8Array;
  pageIndex: number;
  rotation: number;
  sharedDoc?: any;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
        }
      },
      { rootMargin: "150px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let ownTask: any = null;
    let renderTask: any = null;

    (async () => {
      try {
        let doc = sharedDoc;
        if (!doc) {
          if (!pdfBytes) return;
          const pdfjsLib = await import("pdfjs-dist");
          if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
          }
          ownTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
          doc = await ownTask.promise;
        }
        if (cancelled || !doc) return;

        const pageNum = Math.min(Math.max(1, pageIndex + 1), doc.numPages);
        const page = await doc.getPage(pageNum);
        if (cancelled) return;

        // Apply page rotation directly in PDF.js viewport so landscape/90°/270° thumbnails
        // maintain exact aspect ratio and NEVER clip vertically or horizontally.
        const totalRot = normalizeAngle((page.rotate || 0) + (rotation || 0));
        const unitVp = page.getViewport({ scale: 1, rotation: totalRot });

        const maxBoxW = 136;
        const maxBoxH = 116;
        const fitScale = Math.min(
          maxBoxW / Math.max(1, unitVp.width),
          maxBoxH / Math.max(1, unitVp.height)
        );
        const cssW = Math.max(24, Math.round(unitVp.width * fitScale));
        const cssH = Math.max(24, Math.round(unitVp.height * fitScale));

        const renderScale = fitScale * Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1.5 : 1.5);
        const renderVp = page.getViewport({ scale: renderScale, rotation: totalRot });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.max(1, Math.round(renderVp.width));
        canvas.height = Math.max(1, Math.round(renderVp.height));

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx as any,
          viewport: renderVp,
          canvas: canvas as any
        });
        await renderTask.promise;

        if (!cancelled) {
          setDisplaySize({ w: cssW, h: cssH });
          setLoaded(true);
        }
      } catch {
        // Ignore cancellation or render fallback
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {}
      if (ownTask) {
        void ownTask.destroy?.().catch?.(() => {});
      }
    };
  }, [inView, sharedDoc, pdfBytes, pageIndex, rotation]);

  const isQuarterTurn = normalizeAngle(rotation) % 180 === 90;

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex items-center justify-center overflow-hidden"
    >
      <div
        style={
          loaded && displaySize
            ? { width: `${displaySize.w}px`, height: `${displaySize.h}px` }
            : undefined
        }
        className={`max-w-full max-h-full bg-white border border-slate-300 dark:border-slate-600 shadow-sm rounded flex items-center justify-center relative overflow-hidden transition-all ${
          loaded && displaySize ? "" : isQuarterTurn ? "w-28 h-20" : "w-20 h-28"
        }`}
      >
        {inView ? (
          <canvas
            ref={canvasRef}
            className={`w-full h-full object-contain block ${loaded ? "" : "hidden"}`}
          />
        ) : null}
        {(!inView || !loaded) && (
          <div className="w-full h-full flex flex-col p-1.5 space-y-1.5 justify-center">
            <div className="w-3/4 h-1.5 bg-slate-200 rounded animate-pulse" />
            <div className="w-full h-1 bg-slate-100 rounded" />
            <div className="w-5/6 h-1 bg-slate-100 rounded" />
            <div className="w-2/3 h-1 bg-slate-100 rounded" />
          </div>
        )}
      </div>
    </div>
  );
}

export function PageOrganizerModal({
  open,
  onOpenChange,
  pages,
  pdfBytes,
  onApplyPages,
  fileName = "belge.pdf"
}: PageOrganizerModalProps) {
  const [localPages, setLocalPages] = useState<OrganizerPageItem[]>([]);
  const [currentPdfBytes, setCurrentPdfBytes] = useState<Uint8Array | undefined>(pdfBytes);
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [rangeInput, setRangeInput] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);
  const [sharedPdfDoc, setSharedPdfDoc] = useState<any>(null);
  const [history, setHistory] = useState<OrganizerSnapshot[]>([]);
  const [future, setFuture] = useState<OrganizerSnapshot[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  const initialPagesRef = useRef<PageItem[]>([]);

  useEffect(() => {
    const bytes = currentPdfBytes || pdfBytes;
    if (!open || !bytes) {
      setSharedPdfDoc(null);
      return;
    }
    let cancelled = false;
    let task: any = null;
    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        }
        task = pdfjsLib.getDocument({ data: bytes.slice() });
        const doc = await task.promise;
        if (!cancelled) {
          setSharedPdfDoc(doc);
          // Guard against callers that passed pre-baked modalBytes alongside stale pre-baked page indices
          setLocalPages((prev) => {
            if (prev.length === 0 && doc.numPages > 0) {
              const fallback = Array.from({ length: doc.numPages }, (_, i) => ({
                index: i,
                rotation: 0,
                uid: nextUid("init")
              }));
              initialPagesRef.current = fallback.map(({ index, rotation }) => ({ index, rotation }));
              return fallback;
            }
            if (prev.some((p) => p.index >= doc.numPages) && doc.numPages > 0) {
              const normalized = Array.from({ length: doc.numPages }, (_, i) => ({
                index: i,
                rotation: 0,
                uid: nextUid("norm")
              }));
              initialPagesRef.current = normalized.map(({ index, rotation }) => ({ index, rotation }));
              return normalized;
            }
            return prev;
          });
        } else {
          void task.destroy();
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
      if (task) void task.destroy().catch(() => {});
    };
  }, [open, currentPdfBytes, pdfBytes]);

  /**
   * Commits BOTH page-list and underlying PDF bytes atomically to the Undo/Redo stack
   * so blank pages, external merges, rotations, reorders, duplicates, and deletions
   * never desync when Undoing, Redoing, or Applying.
   */
  const commitChange = (
    nextPages: OrganizerPageItem[],
    nextBytes: Uint8Array | undefined = currentPdfBytes
  ) => {
    const snapshot: OrganizerSnapshot = {
      pages: localPages.map((p) => ({ ...p })),
      pdfBytes: currentPdfBytes
    };
    setHistory((h) => [...h.slice(-29), snapshot]);
    setFuture([]);
    setLocalPages(nextPages);
    if (nextBytes !== currentPdfBytes) {
      setCurrentPdfBytes(nextBytes);
    }
  };

  const handleUndo = () => {
    if (history.length === 0 || isBusy) return;
    const prev = history[history.length - 1];
    const currentSnapshot: OrganizerSnapshot = {
      pages: localPages.map((p) => ({ ...p })),
      pdfBytes: currentPdfBytes
    };
    setFuture((f) => [currentSnapshot, ...f]);
    setHistory((h) => h.slice(0, -1));
    setLocalPages(prev.pages.map((p) => ({ ...p })));
    setCurrentPdfBytes(prev.pdfBytes);
    setSelectedSet(new Set());
  };

  const handleRedo = () => {
    if (future.length === 0 || isBusy) return;
    const next = future[0];
    const currentSnapshot: OrganizerSnapshot = {
      pages: localPages.map((p) => ({ ...p })),
      pdfBytes: currentPdfBytes
    };
    setHistory((h) => [...h, currentSnapshot]);
    setFuture((f) => f.slice(1));
    setLocalPages(next.pages.map((p) => ({ ...p })));
    setCurrentPdfBytes(next.pdfBytes);
    setSelectedSet(new Set());
  };

  // Synchronize cleanly whenever modal opens
  useEffect(() => {
    if (open) {
      const cloned: OrganizerPageItem[] = pages.map((p) => ({
        index: p.index,
        rotation: normalizeAngle(p.rotation || 0),
        uid: nextUid("open")
      }));
      initialPagesRef.current = cloned.map(({ index, rotation }) => ({ index, rotation }));
      setLocalPages(cloned);
      setCurrentPdfBytes(pdfBytes);
      setSelectedSet(new Set());
      setRangeInput("");
      setHistory([]);
      setFuture([]);
      setIsBusy(false);
    }
  }, [open, pages, pdfBytes]);

  const toggleSelect = (idx: number, e?: React.MouseEvent) => {
    const next = new Set(selectedSet);
    if (e?.shiftKey && selectedSet.size > 0) {
      const lastSelected = Array.from(selectedSet)[selectedSet.size - 1];
      const start = Math.min(lastSelected, idx);
      const end = Math.max(lastSelected, idx);
      for (let i = start; i <= end; i++) {
        next.add(i);
      }
    } else if (e?.ctrlKey || e?.metaKey) {
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
    } else {
      if (next.has(idx) && next.size === 1) {
        next.delete(idx);
      } else {
        next.clear();
        next.add(idx);
      }
    }
    setSelectedSet(next);
  };

  const handleSelectAll = () => {
    if (selectedSet.size === localPages.length) {
      setSelectedSet(new Set());
    } else {
      setSelectedSet(new Set(localPages.map((_, i) => i)));
    }
  };

  const handleInvertSelection = () => {
    const next = new Set<number>();
    localPages.forEach((_, i) => {
      if (!selectedSet.has(i)) next.add(i);
    });
    setSelectedSet(next);
    toast.info("Seçim tersine çevrildi.");
  };

  const handleApplyRangeInput = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!rangeInput.trim()) return;
    const indices = parsePageRange(rangeInput, localPages.length);
    if (indices.length === 0) {
      toast.error("Geçerli bir sayfa aralığı girin (Örn: 1-3, 5).");
      return;
    }
    setSelectedSet(new Set(indices));
    toast.success(`${indices.length} sayfa aralık ile seçildi.`);
  };

  const handleRotateSelected = (delta = 90) => {
    if (selectedSet.size === 0) {
      toast.info("Lütfen döndürmek için en az bir sayfa seçin.");
      return;
    }
    const next = localPages.map((p, i) =>
      selectedSet.has(i) ? { ...p, rotation: normalizeAngle(p.rotation + delta) } : p
    );
    commitChange(next);
    toast.success(`${selectedSet.size} sayfa döndürüldü.`);
  };

  const handleDuplicateSelected = () => {
    if (selectedSet.size === 0) {
      toast.info("Lütfen çoğaltmak için en az bir sayfa seçin.");
      return;
    }
    const newPages: OrganizerPageItem[] = [];
    const newSelected = new Set<number>();

    localPages.forEach((p, i) => {
      newPages.push(p);
      if (selectedSet.has(i)) {
        newPages.push({ ...p, uid: nextUid("dup") });
        newSelected.add(newPages.length - 1);
      }
    });

    commitChange(newPages);
    setSelectedSet(newSelected);
    toast.success(`${selectedSet.size} sayfa çoğaltıldı.`);
  };

  const handleDeleteSelected = () => {
    if (selectedSet.size === 0) {
      toast.info("Lütfen silmek için en az bir sayfa seçin.");
      return;
    }
    if (selectedSet.size >= localPages.length) {
      toast.error("Tüm sayfaları silemezsiniz. Belgede en az bir sayfa kalmalıdır.");
      return;
    }

    const filtered = localPages.filter((_, i) => !selectedSet.has(i));
    commitChange(filtered);
    setSelectedSet(new Set());
    toast.success("Seçili sayfalar silindi.");
  };

  const handleAddBlankPage = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const sourceBytes = currentPdfBytes || pdfBytes;
      const doc = sourceBytes
        ? await PDFDocument.load(sourceBytes, { ignoreEncryption: true })
        : await PDFDocument.create();
      const firstActiveIdx = localPages[0]?.index ?? 0;
      const refIdx = firstActiveIdx >= 0 && firstActiveIdx < doc.getPageCount() ? firstActiveIdx : 0;
      const refSize = doc.getPageCount() > 0 ? doc.getPage(refIdx).getSize() : { width: 595.28, height: 841.89 };
      const blankIndex = doc.getPageCount();
      doc.addPage([refSize.width, refSize.height]);
      const updatedBytes = await doc.save();

      const nextPages: OrganizerPageItem[] = [
        ...localPages,
        { index: blankIndex, rotation: 0, uid: nextUid("blank") }
      ];
      commitChange(nextPages, updatedBytes);
      toast.success("Gerçek boş sayfa eklendi.");
    } catch (err: any) {
      toast.error("Boş sayfa eklenemedi: " + (err?.message || ""));
    } finally {
      setIsBusy(false);
    }
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isBusy) return;

    setIsBusy(true);
    try {
      const extBytes = new Uint8Array(await file.arrayBuffer());
      const extDoc = await PDFDocument.load(extBytes, { ignoreEncryption: true });
      const extCount = extDoc.getPageCount();
      if (extCount === 0) throw Error("Seçilen PDF sayfası bulunamadı.");

      const sourceBytes = currentPdfBytes || pdfBytes;
      const currentDoc = sourceBytes
        ? await PDFDocument.load(sourceBytes, { ignoreEncryption: true })
        : await PDFDocument.create();

      const startIndex = currentDoc.getPageCount();
      const copied = await currentDoc.copyPages(extDoc, extDoc.getPageIndices());
      copied.forEach((p) => currentDoc.addPage(p));
      const mergedBytes = await currentDoc.save();

      const newItems: OrganizerPageItem[] = copied.map((_, i) => ({
        index: startIndex + i,
        rotation: 0,
        uid: nextUid("ext")
      }));

      commitChange([...localPages, ...newItems], mergedBytes);
      toast.success(`${file.name} dosyasından ${extCount} sayfa eklendi.`);
    } catch (err: any) {
      console.error(err);
      toast.error("Dışarıdan PDF eklenemedi: " + (err?.message || "Bilinmeyen hata"));
    } finally {
      e.target.value = "";
      setIsBusy(false);
    }
  };

  const handleMovePage = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= localPages.length || fromIdx === toIdx) return;
    const copy = [...localPages];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    commitChange(copy);
    setSelectedSet(new Set());
  };

  const handleExtractRange = async () => {
    const sourceBytes = currentPdfBytes || pdfBytes;
    if (!sourceBytes) {
      toast.error("PDF verisi bulunamadı.");
      return;
    }
    const targetIndices =
      selectedSet.size > 0
        ? Array.from(selectedSet).sort((a, b) => a - b)
        : localPages.map((_, i) => i);
    if (targetIndices.length === 0) return;

    setIsBusy(true);
    try {
      const targetItems: PageItem[] = targetIndices.map((i) => ({
        index: localPages[i].index,
        rotation: localPages[i].rotation
      }));
      const extractedBytes = await rebuildOrganizedPdfBytes(sourceBytes, targetItems);
      const cleanName = fileName.replace(/\.pdf$/i, "");
      download(
        new Blob([extractedBytes.buffer as ArrayBuffer], { type: "application/pdf" }),
        `${cleanName}_ayrilan_${targetIndices.length}_sayfa.pdf`
      );
      toast.success(`${targetIndices.length} sayfa yeni PDF olarak indirildi.`);
    } catch (err) {
      console.error(err);
      toast.error("Sayfalar dışa aktarılamadı.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleApply = async () => {
    if (isBusy) return;
    const plainPages: PageItem[] = localPages.map(({ index, rotation }) => ({
      index,
      rotation
    }));
    const sourceBytes = currentPdfBytes || pdfBytes;

    const isUnchanged =
      currentPdfBytes === pdfBytes &&
      plainPages.length === initialPagesRef.current.length &&
      plainPages.every(
        (p, i) =>
          p.index === initialPagesRef.current[i].index &&
          p.rotation === initialPagesRef.current[i].rotation
      );

    if (!sourceBytes || isUnchanged) {
      onApplyPages(plainPages, undefined);
      toast.success("Sayfa düzeni uygulandı.");
      onOpenChange(false);
      return;
    }

    setIsBusy(true);
    try {
      const rebuiltBytes = await rebuildOrganizedPdfBytes(sourceBytes, plainPages);
      const normalizedPages: PageItem[] = plainPages.map((_, idx) => ({
        index: idx,
        rotation: 0
      }));
      onApplyPages(normalizedPages, rebuiltBytes);
      toast.success("Sayfa düzeni uygulandı.");
      onOpenChange(false);
    } catch (err: any) {
      console.error(err);
      toast.error("Sayfa düzeni uygulanamadı: " + (err?.message || "Bilinmeyen hata"));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800 max-h-[90vh] flex flex-col text-slate-900 dark:text-slate-100">
        <DialogTitle className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-3 pr-10">
          <span>Gelişmiş Sayfa Düzenleyici</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={history.length === 0 || isBusy}
              onClick={handleUndo}
              title="Geri Al"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0 || isBusy}
              onClick={handleRedo}
              title="Yinele"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full">
              Toplam {localPages.length} Sayfa
            </span>
          </div>
        </DialogTitle>
        <DialogDescription className="text-sm text-slate-500 dark:text-slate-400 pr-8">
          Sayfaları sürükleyip sıralayın, çoklu seçip döndürün, çoğaltın, silin, gerçek boş sayfa veya dışarıdan PDF sayfaları ekleyin.
        </DialogDescription>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 rounded-lg mt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSelectAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
            >
              {selectedSet.size === localPages.length && localPages.length > 0 ? (
                <>
                  <CheckSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Seçimi Kaldır
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Tümünü Seç
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleInvertSelection}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
              title="Seçimi Tersine Çevir"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              Tersine Çevir
            </button>

            {/* Range selection input */}
            <form onSubmit={handleApplyRangeInput} className="flex items-center gap-1 ml-1">
              <input
                type="text"
                placeholder="Örn: 1-3, 5"
                value={rangeInput}
                onChange={(e) => setRangeInput(e.target.value)}
                className="w-24 px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="px-2 py-1 text-xs font-medium bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded transition-colors"
              >
                Aralık Seç
              </button>
            </form>

            {selectedSet.size > 0 && (
              <span className="text-xs font-medium text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 rounded">
                {selectedSet.size} seçildi
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={selectedSet.size === 0 || isBusy}
              onClick={() => handleRotateSelected(90)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 transition-colors"
              title="Seçili sayfaları 90° döndür"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Döndür
            </button>

            <button
              type="button"
              disabled={selectedSet.size === 0 || isBusy}
              onClick={handleDuplicateSelected}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 transition-colors"
              title="Seçili sayfaları çoğalt"
            >
              <Copy className="w-3.5 h-3.5" />
              Çoğalt
            </button>

            <button
              type="button"
              disabled={selectedSet.size === 0 || isBusy}
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 rounded-md disabled:opacity-40 transition-colors"
              title="Seçili sayfaları sil"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Sil
            </button>

            <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleAddBlankPage()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 transition-colors"
              title="Yeni gerçek boş sayfa ekle"
            >
              <Plus className="w-3.5 h-3.5" />
              Boş Sayfa
            </button>

            {/* External PDF import */}
            <input
              ref={importInputRef}
              type="file"
              accept="application/pdf"
              className="sr-only"
              onChange={handleImportPdf}
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 transition-colors"
              title="Dışarıdan bir PDF dosyasının sayfalarını ekle"
            >
              <FilePlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              PDF Ekle
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleExtractRange()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 rounded-md disabled:opacity-40 transition-colors"
              title="Seçili sayfaları yeni bir PDF olarak indir"
            >
              <Download className="w-3.5 h-3.5" />
              Aralığı Dışa Aktar
            </button>
          </div>
        </div>

        {/* Grid of Pages */}
        <div className="flex-1 overflow-y-auto mt-4 p-2 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 min-h-[300px]">
          {localPages.map((page, idx) => {
            const isSelected = selectedSet.has(idx);

            return (
              <div
                key={page.uid}
                draggable
                onDragStart={() => setDraggedIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedIdx !== null && draggedIdx !== idx) {
                    handleMovePage(draggedIdx, idx);
                  }
                  setDraggedIdx(null);
                }}
                onClick={(e) => toggleSelect(idx, e)}
                className={`group relative rounded-xl border p-2 flex flex-col items-center justify-between cursor-pointer transition-all select-none ${
                  isSelected
                    ? "border-indigo-500 ring-2 ring-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/50 dark:border-indigo-500 shadow-md"
                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-sm"
                }`}
              >
                {/* Checkbox indicator */}
                <div className="w-full flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-700/80 px-2 py-0.5 rounded">
                    Sayfa {idx + 1}
                  </span>
                  <div
                    className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${
                      isSelected ? "bg-indigo-600 text-white" : "border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                  </div>
                </div>

                {/* Page real canvas thumbnail */}
                <div className="w-full h-36 bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 rounded-lg flex items-center justify-center p-2.5 relative overflow-hidden">
                  <PageThumbnail
                    pdfBytes={currentPdfBytes || pdfBytes}
                    pageIndex={page.index}
                    rotation={page.rotation}
                    sharedDoc={sharedPdfDoc}
                  />

                  {page.rotation > 0 && (
                    <span className="absolute bottom-1 right-1 text-[10px] bg-slate-900/80 text-white font-mono px-1 rounded">
                      {page.rotation}°
                    </span>
                  )}
                </div>

                {/* Reorder controls on hover */}
                <div className="w-full flex items-center justify-between mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/70">
                  <button
                    type="button"
                    disabled={idx === 0 || isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMovePage(idx, idx - 1);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-20"
                    title="Sola taşı"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>

                  <span className="text-[10px] text-slate-400 dark:text-slate-500">#{page.index + 1}</span>

                  <button
                    type="button"
                    disabled={idx === localPages.length - 1 || isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMovePage(idx, idx + 1);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-20"
                    title="Sağa taşı"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 mt-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleApply()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm disabled:opacity-50"
          >
            {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {isBusy ? "Uygulanıyor..." : "Değişiklikleri Uygula"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
