"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  ChevronUp,
  ChevronDown,
  X,
  ChevronRight,
  Replace,
  Check
} from "lucide-react";
import {
  searchInDocument,
  replaceMatchInText,
  type SearchMatch,
  type SearchOptions
} from "./searchEngine";
import { canEncodeWinAnsi } from "@/lib/documents";
import { classifyPdfFontFamily, resolvePreviewCssFontFamily } from "@/lib/pdf-fonts";
import { calculateSubstringGlyphMetricsSync } from "@/lib/pdf-text";
import { toast } from "sonner";

interface FindReplaceBarProps {
  open: boolean;
  onClose: () => void;
  marks: any[];
  originalTexts?: any[];
  pdfBytes?: Uint8Array | null;
  onUpdateMarks?: (updatedMarks: any[]) => void;
  onReplace?: (payload: { updatedMarks: any[]; newMarks: any[]; newRemovals: any[] }) => void;
  onMatchesChange?: (matches: SearchMatch[], activeIndex: number) => void;
  currentPage: number;
  onNavigatePage: (pageIndex: number) => void;
}

function doesReplacementFitInWidth(replacement: string, fontFamily: string, isBold: boolean, fontSize: number, maxWidth: number, scaleX = 1): boolean {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    try {
      const ctx = document.createElement("canvas").getContext("2d");
      if (ctx) {
        const fam = resolvePreviewCssFontFamily(classifyPdfFontFamily(fontFamily), fontFamily, false);
        ctx.font = `${isBold ? "bold " : ""}${fontSize}px ${fam}`;
        const newWidth = ctx.measureText(replacement).width * scaleX;
        // Require close width match (±3pt) so middle-of-sentence replacements never leave an ugly gap or overlap!
        return Math.abs(newWidth - maxWidth) <= 3.0;
      }
    } catch {}
  }
  return false;
}

function computeFontMatchQuality(
  originalFontName: string | undefined,
  fontVal: string,
  text: string,
  isOcr: boolean
): string {
  if (isOcr) return "görsel eşleştirme";
  const origLower = (originalFontName || "").toLowerCase();
  const isExact = (
    (origLower.includes("liberation") && fontVal === "sans") ||
    ((origLower.includes("notosans") || origLower.includes("noto sans")) && fontVal === "notosans") ||
    ((origLower.includes("times") || origLower.includes("tinos")) && fontVal === "times") ||
    ((origLower.includes("calibri") || origLower.includes("carlito")) && fontVal === "calibri") ||
    ((origLower.includes("cambria") || origLower.includes("caladea")) && fontVal === "cambria") ||
    ((origLower.includes("courier") || origLower.includes("cousine")) && fontVal === "courier") ||
    (origLower.includes("roboto") && fontVal === "roboto") ||
    (origLower.includes("lora") && fontVal === "serif") ||
    (origLower.includes("helvetica") && canEncodeWinAnsi(text)) ||
    (origLower.includes("arial") && fontVal === "sans")
  );
  return isExact ? "aynı font korundu" : "yaklaşık eşleşme";
}

function buildSplitReplacement(
  match: SearchMatch,
  replacement: string,
  allowApproximateFont: boolean,
  suffixKey: string
): { newMarks: any[]; newRemovals: any[]; blockedByFont?: boolean } {
  const items = match.splitEditableTexts || [];
  if (items.length === 0) return { newMarks: [], newRemovals: [] };

  const first = items[0];
  const last = items[items.length - 1];
  const isOcr = Boolean((first as any).isOcr || first.id.startsWith("ocr-"));
  const segments = match.splitSegments;

  const firstSeg = segments?.[0];
  const lastSeg = segments?.[segments.length - 1];
  const hasPrefix = Boolean(firstSeg && firstSeg.prefix.length > 0);
  const hasSuffix = Boolean(lastSeg && lastSeg.suffix.length > 0);

  // Try surgical substring removal on split endpoints when non-OCR so adjacent prefix/suffix
  // tokens (e.g. "Öğrencilik" beside "AKTİF") remain 100% untouched in the original vector PDF!
  if (!isOcr && firstSeg && lastSeg && segments && segments.length === items.length && (hasPrefix || hasSuffix)) {
    const firstMatchLen = firstSeg.matchEndInItem - firstSeg.matchStartInItem;
    const lastMatchLen = lastSeg.matchEndInItem - lastSeg.matchStartInItem;
    const firstMetrics = calculateSubstringGlyphMetricsSync(
      first,
      firstSeg.matchStartInItem,
      Math.max(1, firstMatchLen),
      replacement
    );
    const lastMetrics = calculateSubstringGlyphMetricsSync(
      last,
      lastSeg.matchStartInItem,
      Math.max(1, lastMatchLen),
      replacement
    );
    const spanStartX = firstMetrics.startX;
    const spanEndX = lastMetrics.startX + lastMetrics.width;
    const spanWidth = Math.max(4, spanEndX - spanStartX);

    const fitsBeforeSuffix =
      !hasSuffix ||
      doesReplacementFitInWidth(
        replacement,
        firstMetrics.fontFamily,
        firstMetrics.isBold,
        firstMetrics.fontSize,
        spanWidth,
        firstMetrics.scaleX
      );

    if (fitsBeforeSuffix) {
      const fq = computeFontMatchQuality(firstMetrics.originalFontName, firstMetrics.fontFamily, replacement, false);
      if (!allowApproximateFont && fq === "yaklaşık eşleşme") {
        return { newMarks: [], newRemovals: [], blockedByFont: true };
      }

      const removals: any[] = [];
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const et = seg.item;
        const isPartial = seg.matchStartInItem > 0 || seg.matchEndInItem < et.text.length;
        if (isPartial) {
          const m = i === 0 ? firstMetrics : i === segments.length - 1 ? lastMetrics : calculateSubstringGlyphMetricsSync(et, seg.matchStartInItem, Math.max(1, seg.matchEndInItem - seg.matchStartInItem), replacement);
          removals.push({
            id: `${et.id}-sub-${seg.matchStartInItem}-${seg.matchEndInItem}-${suffixKey}`,
            page: et.page,
            quad: m.targetQuad
          });
        } else {
          removals.push({ id: et.id, page: et.page, quad: et.quad });
        }
      }

      const mSize = Math.round(firstMetrics.fontSize * 100) / 100;
      const newMark = {
        id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: "text",
        page: first.page,
        x: spanStartX,
        y: firstMetrics.startY,
        w: spanWidth,
        originalX: spanStartX,
        originalY: firstMetrics.startY,
        originalSize: mSize,
        originalWidth: spanWidth,
        scaleX: firstMetrics.scaleX ?? (first.scaleX ?? 1),
        text: replacement,
        originalText: match.matchedSubstring,
        size: mSize,
        font: firstMetrics.fontFamily,
        color: firstMetrics.color,
        bold: firstMetrics.isBold,
        italic: firstMetrics.isItalic,
        angle: first.angle || 0,
        originalFontName: firstMetrics.originalFontName,
        fontMatchQuality: fq,
        sourceId: removals[0]?.id || first.id
      };

      return { newMarks: [newMark], newRemovals: removals };
    }
  }

  // Fallback (or full-items match): preserve unmatched prefix/suffix text via replaceMatchInText
  // so adjacent text is NEVER dropped or corrupted!
  const replacedFullText = replaceMatchInText(
    match.sourceText,
    match.matchStart,
    match.matchLength,
    replacement
  );
  const isItemBold = Boolean(
    first.bold ||
      first.originalFontName?.toLowerCase().includes("bold") ||
      first.fontName?.toLowerCase().includes("bold")
  );
  const isItemItalic = Boolean(
    first.italic ||
      first.originalFontName?.toLowerCase().includes("italic") ||
      first.originalFontName?.toLowerCase().includes("oblique")
  );
  const fontVal = classifyPdfFontFamily(first.originalFontName || first.fontName || first.fontFamily);
  const fontMatchQuality = computeFontMatchQuality(
    first.originalFontName || first.fontName,
    fontVal,
    replacedFullText,
    isOcr
  );
  if (!allowApproximateFont && fontMatchQuality === "yaklaşık eşleşme") {
    return { newMarks: [], newRemovals: [], blockedByFont: true };
  }

  const minX = Math.min(...items.map((et: any) => et.x ?? 0));
  const minY = Math.min(...items.map((et: any) => et.y ?? 0));
  const maxX = Math.max(...items.map((et: any) => (et.x ?? 0) + (et.w ?? 50)));
  const fullW = Math.max(10, maxX - minX);
  const mSize = Math.round((first.size || 12) * 100) / 100;

  const removals = items.map((et: any) => ({ id: et.id, page: et.page, quad: et.quad }));
  const newMark = {
    id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: "text",
    page: first.page,
    x: minX,
    y: minY,
    w: fullW,
    originalX: minX,
    originalY: minY,
    originalSize: mSize,
    originalWidth: fullW,
    scaleX: first.scaleX ?? 1,
    text: replacedFullText,
    originalText: match.sourceText,
    size: mSize,
    font: fontVal,
    color: first.color || "#000000",
    bold: isItemBold,
    italic: isItemItalic,
    angle: first.angle || 0,
    originalFontName: first.originalFontName || first.fontName,
    fontMatchQuality,
    sourceId: first.id
  };

  return { newMarks: [newMark], newRemovals: removals };
}

export function FindReplaceBar({
  open,
  onClose,
  marks,
  originalTexts = [],
  pdfBytes,
  onUpdateMarks,
  onReplace,
  onMatchesChange,
  currentPage,
  onNavigatePage
}: FindReplaceBarProps) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [scope, setScope] = useState<"all" | "current" | "custom">("all");
  const [pageRange, setPageRange] = useState("");
  const [allowApproximateFont, setAllowApproximateFont] = useState(true);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Focus input when opened
  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [open]);

  // Determine target pages based on scope
  const targetPageScope = useMemo(() => {
    if (scope === "current") return [currentPage];
    if (scope === "custom" && pageRange.trim()) {
      const parts = pageRange.split(",").map((p) => p.trim());
      const res: number[] = [];
      for (const part of parts) {
        if (part.includes("-")) {
          const [s, e] = part.split("-").map((v) => parseInt(v.trim(), 10));
          if (!isNaN(s) && !isNaN(e)) {
            for (let i = Math.min(s, e); i <= Math.max(s, e); i++) {
              if (i >= 1) res.push(i - 1);
            }
          }
        } else {
          const n = parseInt(part, 10);
          if (!isNaN(n) && n >= 1) res.push(n - 1);
        }
      }
      return res;
    }
    return undefined;
  }, [scope, currentPage, pageRange]);

  // Compute matches across user marks and original PDF text
  const matches: SearchMatch[] = useMemo(() => {
    if (!query.trim()) return [];
    return searchInDocument(marks, originalTexts, query, {
      caseSensitive,
      wholeWord,
      scope,
      pageScope: targetPageScope
    });
  }, [marks, originalTexts, query, caseSensitive, wholeWord, scope, targetPageScope]);

  // Clamp current match index & notify workspace for live canvas highlighting
  useEffect(() => {
    if (matches.length === 0) {
      setCurrentIndex(0);
    } else if (currentIndex >= matches.length) {
      setCurrentIndex(0);
    }
  }, [matches.length, currentIndex]);

  useEffect(() => {
    if (!onMatchesChange) return;
    if (!open || !query.trim()) {
      onMatchesChange([], 0);
    } else {
      onMatchesChange(matches, currentIndex);
    }
  }, [open, query, matches, currentIndex, onMatchesChange]);

  // Jump to match page when index changes
  const jumpToMatch = (idx: number) => {
    if (matches.length === 0) return;
    const target = matches[idx];
    if (target && target.pageIndex !== currentPage) {
      onNavigatePage(target.pageIndex);
    }
  };

  const handleNext = () => {
    if (matches.length === 0) return;
    const nextIdx = (currentIndex + 1) % matches.length;
    setCurrentIndex(nextIdx);
    jumpToMatch(nextIdx);
  };

  const handlePrev = () => {
    if (matches.length === 0) return;
    const prevIdx = (currentIndex - 1 + matches.length) % matches.length;
    setCurrentIndex(prevIdx);
    jumpToMatch(prevIdx);
  };

  const handleReplaceCurrent = () => {
    if (matches.length === 0 || !matches[currentIndex]) return;
    const currentMatch = matches[currentIndex];

    // Case A: User mark match
    if (currentMatch.markId) {
      const mark = marks.find((m) => m.id === currentMatch.markId);
      if (!mark || !mark.text) return;

      const newText = replaceMatchInText(
        mark.text,
        currentMatch.matchStart,
        currentMatch.matchLength,
        replacement
      );
      const updated = marks.map((m) => (m.id === mark.id ? { ...m, text: newText } : m));
      if (onReplace) {
        onReplace({ updatedMarks: updated, newMarks: [], newRemovals: [] });
      } else if (onUpdateMarks) {
        onUpdateMarks(updated);
      }
      toast.success("Eşleşme değiştirildi.");
      return;
    }

    // Case B: Original PDF text item match
    if (currentMatch.editableText) {
      const et = currentMatch.editableText;
      const isOcr = Boolean((et as any).isOcr || et.id.startsWith("ocr-"));
      const newText = replaceMatchInText(
        et.text,
        currentMatch.matchStart,
        currentMatch.matchLength,
        replacement
      );
      let removalQuad = et.quad;
      let removalId = et.id;
      let originalTextSlice = et.text;
      let originalWidthSlice = et.originalWidth ?? et.w;
      let markX = et.x;
      let markY = et.y;
      let markW = Math.max(10, et.w);
      let markText = newText;
      let markSize = Math.round((et.size || 12) * 100) / 100;
      let markScaleX = et.scaleX ?? 1;
      let fontVal = classifyPdfFontFamily(et.originalFontName || et.fontName || et.fontFamily);
      let isItemBold = Boolean(et.bold || et.originalFontName?.toLowerCase().includes("bold") || et.fontName?.toLowerCase().includes("bold"));
      let isItemItalic = Boolean(et.italic || et.originalFontName?.toLowerCase().includes("italic") || et.originalFontName?.toLowerCase().includes("oblique"));
      let markColor = et.color || "#000000";
      let markFontName = et.originalFontName || et.fontName;
      let fontMatchQuality = computeFontMatchQuality(markFontName, fontVal, newText, isOcr);
      const additionalMarks: any[] = [];

      // Surgical Substring Replacement for Vector PDFs (only when suffix doesn't collide):
      if (!isOcr && (currentMatch.matchStart > 0 || currentMatch.matchLength < et.text.length)) {
        const hasSuffix = (currentMatch.matchStart + currentMatch.matchLength) < et.text.length;
        const metrics = calculateSubstringGlyphMetricsSync(
          et,
          currentMatch.matchStart,
          currentMatch.matchLength,
          replacement
        );
        const fitsBeforeSuffix = !hasSuffix || doesReplacementFitInWidth(replacement, metrics.fontFamily, metrics.isBold, metrics.fontSize, metrics.width, metrics.scaleX);
        if (fitsBeforeSuffix) {
          removalQuad = metrics.targetQuad;
          removalId = `${et.id}-sub-${currentMatch.matchStart}-${currentMatch.matchLength}-${Date.now().toString(36)}`;
          originalTextSlice = et.text.slice(currentMatch.matchStart, currentMatch.matchStart + currentMatch.matchLength);
          originalWidthSlice = metrics.width;
          markX = metrics.startX;
          markY = metrics.startY;
          markW = metrics.width;
          markText = replacement;
          markSize = Math.round(metrics.fontSize * 100) / 100;
          markScaleX = metrics.scaleX ?? (et.scaleX ?? 1);
          fontVal = metrics.fontFamily;
          isItemBold = metrics.isBold;
          isItemItalic = metrics.isItalic;
          markColor = metrics.color;
          markFontName = metrics.originalFontName;
          fontMatchQuality = computeFontMatchQuality(metrics.originalFontName, metrics.fontFamily, replacement, false);
        }
      } else if (isOcr) {
        const origBounds = (et as any).ocrOriginalBounds || { x: et.x, y: et.y, w: et.w, h: et.h };
        const labelMatch = et.text.match(/^([A-Za-zÇĞİÖŞÜçğıöşü0-9_\-\.]+\s*:\s*)/);
        let prefixWidth = 0;
        let covX = origBounds.x;
        let covW = origBounds.w;
        if (labelMatch && newText.startsWith(labelMatch[1])) {
          const prefix = labelMatch[1];
          prefixWidth = (prefix.length / et.text.length) * origBounds.w;
          markX = origBounds.x + prefixWidth;
          markW = Math.max(10, origBounds.w - prefixWidth);
          markText = newText.slice(prefix.length);
          covX = origBounds.x + prefixWidth;
          covW = Math.max(10, (origBounds.w - prefixWidth) + Math.max(4, Math.round(origBounds.w * 0.02)));
        } else {
          const padX = Math.max(4, Math.round(origBounds.w * 0.02));
          covX = origBounds.x - padX;
          covW = origBounds.w + padX * 2;
        }
        const padTop = Math.max(4, Math.round(origBounds.h * 0.35));
        const padBottom = Math.max(5, Math.round(origBounds.h * 0.50));
        const covY = origBounds.y - padTop;
        const covH = origBounds.h + padTop + padBottom;
        const coverColor = (et as any).ocrBackgroundColor || "#f8f6f0";
        additionalMarks.push({
          id: `cover-${et.id}`,
          page: et.page,
          kind: "highlight",
          x: covX,
          y: covY,
          w: covW,
          h: covH,
          color: coverColor,
          size: 1,
          opacity: 1,
          sourceId: et.id
        });
      }

      if (!allowApproximateFont && fontMatchQuality === "yaklaşık eşleşme") {
        toast.warning("Bu satırın özel yazı tipi yeni karakterler için yaklaşık font gerektirir. Devam etmek için alttaki onay kutusunu işaretleyin.");
        return;
      }

      const newRemoval = { id: removalId, page: et.page, quad: removalQuad };
      const finalY = isOcr ? (((et as any).ocrOriginalBounds?.y || et.y) + ((et as any).ocrOriginalBounds?.h || et.h) - (et.size || 12)) : markY;
      const newMark = {
        id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: "text",
        page: et.page,
        x: markX,
        y: finalY,
        w: markW,
        originalX: markX,
        originalY: finalY,
        originalSize: markSize,
        originalWidth: originalWidthSlice,
        scaleX: markScaleX,
        text: markText,
        originalText: originalTextSlice,
        size: markSize,
        font: fontVal,
        color: markColor,
        bold: isItemBold,
        italic: isItemItalic,
        angle: et.angle || 0,
        originalFontName: markFontName,
        fontMatchQuality,
        sourceId: removalId
      };
      additionalMarks.push(newMark);

      if (onReplace) {
        onReplace({ updatedMarks: marks, newMarks: additionalMarks, newRemovals: [newRemoval] });
      } else if (onUpdateMarks) {
        onUpdateMarks([...marks, ...additionalMarks]);
      }
      toast.success("Orijinal PDF metni değiştirildi.");
      return;
    }

    // Case C: Split text across multiple items (preserves adjacent prefix/suffix intact!)
    if (currentMatch.splitEditableTexts && currentMatch.splitEditableTexts.length > 0) {
      const splitRes = buildSplitReplacement(
        currentMatch,
        replacement,
        allowApproximateFont,
        Date.now().toString(36)
      );
      if (splitRes.blockedByFont) {
        toast.warning("Bu satırın özel yazı tipi yeni karakterler için yaklaşık font gerektirir. Devam etmek için alttaki onay kutusunu işaretleyin.");
        return;
      }

      if (onReplace) {
        onReplace({ updatedMarks: marks, newMarks: splitRes.newMarks, newRemovals: splitRes.newRemovals });
      } else if (onUpdateMarks) {
        onUpdateMarks([...marks, ...splitRes.newMarks]);
      }
      toast.success("Parçalı PDF metni değiştirildi.");
    }
  };

  const handleReplaceAll = () => {
    if (matches.length === 0) return;

    let count = 0;
    const updatedMarks = [...marks];
    const newMarks: any[] = [];
    const newRemovals: any[] = [];

    // Group matches by markId and editableTextId
    const byMark = new Map<string, SearchMatch[]>();
    const byOrig = new Map<string, SearchMatch[]>();
    const splitMatches: SearchMatch[] = [];

    for (const m of matches) {
      if (m.splitEditableTexts && m.splitEditableTexts.length > 0) {
        splitMatches.push(m);
      } else if (m.markId) {
        const list = byMark.get(m.markId) || [];
        list.push(m);
        byMark.set(m.markId, list);
      } else if (m.editableTextId && m.editableText) {
        const list = byOrig.get(m.editableTextId) || [];
        list.push(m);
        byOrig.set(m.editableTextId, list);
      }
    }

    // 1. Process marks
    for (const [mId, hitList] of byMark.entries()) {
      const idx = updatedMarks.findIndex((m) => m.id === mId);
      if (idx !== -1 && updatedMarks[idx]?.text) {
        let text = updatedMarks[idx].text;
        hitList.sort((a, b) => b.matchStart - a.matchStart);
        for (const h of hitList) {
          text = replaceMatchInText(text, h.matchStart, h.matchLength, replacement);
          count++;
        }
        updatedMarks[idx] = { ...updatedMarks[idx], text };
      }
    }

    // 2. Process original PDF texts
    for (const [, hitList] of byOrig.entries()) {
      const et = hitList[0].editableText;
      const isOcr = Boolean((et as any).isOcr || et.id.startsWith("ocr-"));

      if (!isOcr) {
        const single = hitList.length === 1 ? hitList[0] : null;
        const singleIsSubstring = Boolean(single && (single.matchStart > 0 || single.matchLength < et.text.length));
        const singleHasSuffix = Boolean(single && (single.matchStart + single.matchLength) < et.text.length);
        const singleMetrics = singleIsSubstring && single
          ? calculateSubstringGlyphMetricsSync(et, single.matchStart, single.matchLength, replacement)
          : null;
        const canUseSurgical = Boolean(
          singleMetrics &&
          (!singleHasSuffix || doesReplacementFitInWidth(replacement, singleMetrics.fontFamily, singleMetrics.isBold, singleMetrics.fontSize, singleMetrics.width, singleMetrics.scaleX))
        );

        if (canUseSurgical && single && singleMetrics) {
          const fq = computeFontMatchQuality(singleMetrics.originalFontName, singleMetrics.fontFamily, replacement, false);
          if (!allowApproximateFont && fq === "yaklaşık eşleşme") continue;
          const subId = `${et.id}-sub-${single.matchStart}-${single.matchLength}-${count}`;
          const subOrig = et.text.slice(single.matchStart, single.matchStart + single.matchLength);
          const mSize = Math.round(singleMetrics.fontSize * 100) / 100;
          count++;
          newRemovals.push({
            id: subId,
            page: et.page,
            quad: singleMetrics.targetQuad
          });
          newMarks.push({
            id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "text",
            page: et.page,
            x: singleMetrics.startX,
            y: singleMetrics.startY,
            w: singleMetrics.width,
            originalX: singleMetrics.startX,
            originalY: singleMetrics.startY,
            originalSize: mSize,
            originalWidth: singleMetrics.width,
            scaleX: singleMetrics.scaleX ?? (et.scaleX ?? 1),
            text: replacement,
            originalText: subOrig,
            size: mSize,
            font: singleMetrics.fontFamily,
            color: singleMetrics.color,
            bold: singleMetrics.isBold,
            italic: singleMetrics.isItalic,
            angle: et.angle || 0,
            originalFontName: singleMetrics.originalFontName,
            fontMatchQuality: fq,
            sourceId: subId
          });
        } else {
          // Full item replacement (also merges multiple hits on the same line cleanly!)
          let text = et.text;
          const sortedHits = [...hitList].sort((a, b) => b.matchStart - a.matchStart);
          for (const h of sortedHits) {
            text = replaceMatchInText(text, h.matchStart, h.matchLength, replacement);
          }
          const isItemBold = Boolean(et.bold || et.originalFontName?.toLowerCase().includes("bold") || et.fontName?.toLowerCase().includes("bold"));
          const isItemItalic = Boolean(et.italic || et.originalFontName?.toLowerCase().includes("italic") || et.originalFontName?.toLowerCase().includes("oblique"));
          const fontVal = classifyPdfFontFamily(et.originalFontName || et.fontName || et.fontFamily);
          const fq = computeFontMatchQuality(et.originalFontName || et.fontName, fontVal, text, false);
          if (!allowApproximateFont && fq === "yaklaşık eşleşme") continue;
          count += sortedHits.length;
          const mSize = Math.round((et.size || 12) * 100) / 100;
          newRemovals.push({ id: et.id, page: et.page, quad: et.quad });
          newMarks.push({
            id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "text",
            page: et.page,
            x: et.x,
            y: et.y,
            w: et.w,
            originalX: et.x,
            originalY: et.y,
            originalSize: mSize,
            originalWidth: et.originalWidth ?? et.w,
            scaleX: et.scaleX ?? 1,
            text,
            originalText: et.text,
            size: mSize,
            font: fontVal,
            color: et.color || "#000000",
            bold: isItemBold,
            italic: isItemItalic,
            angle: et.angle || 0,
            originalFontName: et.originalFontName || et.fontName,
            fontMatchQuality: fq,
            sourceId: et.id
          });
        }
      } else {
        // OCR branch
        let text = et.text;
        hitList.sort((a, b) => b.matchStart - a.matchStart);
        for (const h of hitList) {
          text = replaceMatchInText(text, h.matchStart, h.matchLength, replacement);
          count++;
        }
        const isItemBold = Boolean(et.bold || et.originalFontName?.toLowerCase().includes("bold") || et.fontName?.toLowerCase().includes("bold"));
        const isItemItalic = Boolean(et.italic || et.originalFontName?.toLowerCase().includes("italic") || et.originalFontName?.toLowerCase().includes("oblique"));
        const fontVal = et.fontFamily === 'serif' ? 'serif' : et.fontFamily === 'courier' ? 'courier' : et.fontFamily === 'roboto' ? 'roboto' : 'sans';
        const fontMatchQuality = computeFontMatchQuality(et.originalFontName || et.fontName, fontVal, text, isOcr);

        newRemovals.push({ id: et.id, page: et.page, quad: et.quad });
        let markX = et.x;
        let markW = Math.max(10, et.w);
        let markText = text;

        const origBounds = (et as any).ocrOriginalBounds || { x: et.x, y: et.y, w: et.w, h: et.h };
        const labelMatch = et.text.match(/^([A-Za-zÇĞİÖŞÜçğıöşü0-9_\-\.]+\s*:\s*)/);
        let prefixWidth = 0;
        let covX = origBounds.x;
        let covW = origBounds.w;
        if (labelMatch && text.startsWith(labelMatch[1])) {
          const prefix = labelMatch[1];
          prefixWidth = (prefix.length / et.text.length) * origBounds.w;
          markX = origBounds.x + prefixWidth;
          markW = Math.max(10, origBounds.w - prefixWidth);
          markText = text.slice(prefix.length);
          covX = origBounds.x + prefixWidth;
          covW = Math.max(10, (origBounds.w - prefixWidth) + Math.max(4, Math.round(origBounds.w * 0.02)));
        } else {
          const padX = Math.max(4, Math.round(origBounds.w * 0.02));
          covX = origBounds.x - padX;
          covW = origBounds.w + padX * 2;
        }
        const padTop = Math.max(4, Math.round(origBounds.h * 0.35));
        const padBottom = Math.max(5, Math.round(origBounds.h * 0.50));
        const covY = origBounds.y - padTop;
        const covH = origBounds.h + padTop + padBottom;
        const coverColor = (et as any).ocrBackgroundColor || "#f8f6f0";
        newMarks.push({
          id: `cover-${et.id}`,
          page: et.page,
          kind: "highlight",
          x: covX,
          y: covY,
          w: covW,
          h: covH,
          color: coverColor,
          size: 1,
          opacity: 1,
          sourceId: et.id
        });

        newMarks.push({
          id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: "text",
          page: et.page,
          x: markX,
          y: (((origBounds.y || et.y) + (origBounds.h || et.h) - (et.size || 12))),
          text: markText,
          size: Math.round((et.size || 12) * 10) / 10,
          font: fontVal,
          color: et.color || "#1e293b",
          bold: isItemBold,
          italic: isItemItalic,
          angle: et.angle || 0,
          originalFontName: et.originalFontName || et.fontName,
          fontMatchQuality,
          sourceId: et.id
        });
      }
    }

    // 3. Process split text matches (preserve adjacent text and avoid conflicting removals on shared items)
    const handledSplitItemIds = new Set<string>();
    for (const sm of splitMatches) {
      if (!sm.splitEditableTexts || sm.splitEditableTexts.length === 0) continue;
      if (sm.splitEditableTexts.some((et: any) => handledSplitItemIds.has(et.id))) continue;

      const splitRes = buildSplitReplacement(sm, replacement, allowApproximateFont, `all-${count}`);
      if (splitRes.blockedByFont) continue;

      for (const et of sm.splitEditableTexts) {
        handledSplitItemIds.add(et.id);
      }
      newRemovals.push(...splitRes.newRemovals);
      newMarks.push(...splitRes.newMarks);
      count++;
    }

    if (onReplace) {
      onReplace({ updatedMarks, newMarks, newRemovals });
    } else if (onUpdateMarks) {
      onUpdateMarks([...updatedMarks, ...newMarks]);
    }
    if (count > 0) {
      toast.success(`${count} eşleşme tek adımda değiştirildi.`);
    } else {
      toast.info("Değiştirilebilir eşleşme bulunamadı (font kısıtı veya hedef metin uyuşmazlığı).");
    }
  };

  if (!open) return null;

  return (
    <div
      className="absolute top-4 right-6 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl border border-slate-200/90 dark:border-slate-700 rounded-xl p-2.5 w-96 text-xs text-slate-700 dark:text-slate-200 animate-in fade-in slide-in-from-top-2 duration-150"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onClose();
        }
      }}
    >
      {/* Search row */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowReplace(!showReplace)}
          className={`p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-transform duration-150 ${
            showReplace ? "rotate-90 text-indigo-600 dark:text-indigo-400" : "text-slate-400"
          }`}
          title={showReplace ? "Değiştir bölmesini gizle" : "Değiştir bölmesini aç"}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        <div className="relative flex-1">
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Belgede ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                if (e.shiftKey) handlePrev();
                else handleNext();
              }
            }}
            className="w-full pl-7 pr-16 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 absolute left-2 top-2" />

          {query && (
            <span className="absolute right-2 top-2 text-[10px] font-medium text-slate-500 dark:text-slate-300 tabular-nums">
              {matches.length > 0 ? `${currentIndex + 1}/${matches.length}` : "0/0"}
            </span>
          )}
        </div>

        {/* Case sensitive */}
        <button
          type="button"
          onClick={() => setCaseSensitive(!caseSensitive)}
          aria-pressed={caseSensitive}
          className={`px-1.5 py-1 font-bold rounded text-[11px] transition-colors ${
            caseSensitive
              ? "bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-200 ring-1 ring-indigo-300/60 dark:ring-indigo-500/40"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
          title="Büyük/Küçük Harfe Duyarlı"
        >
          Aa
        </button>

        {/* Whole word */}
        <button
          type="button"
          onClick={() => setWholeWord(!wholeWord)}
          aria-pressed={wholeWord}
          className={`px-1.5 py-1 font-semibold rounded text-[11px] transition-colors ${
            wholeWord
              ? "bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-200 ring-1 ring-indigo-300/60 dark:ring-indigo-500/40"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
          title="Tam Kelime Eşleştir"
        >
          \b
        </button>

        {/* Nav buttons */}
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={handlePrev}
          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded disabled:opacity-30"
          title="Önceki (Shift+Enter)"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={handleNext}
          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded disabled:opacity-30"
          title="Sonraki (Enter)"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded ml-0.5"
          title="Kapat (Esc)"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scope Selector */}
      <div className="flex items-center gap-1 mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
        <span className="text-slate-500 dark:text-slate-400 mr-1">Kapsam:</span>
        <button
          type="button"
          onClick={() => setScope("all")}
          className={`px-2 py-0.5 rounded font-medium transition-colors ${
            scope === "all" ? "bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200" : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          Tüm Belge
        </button>
        <button
          type="button"
          onClick={() => setScope("current")}
          className={`px-2 py-0.5 rounded font-medium transition-colors ${
            scope === "current" ? "bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200" : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          Geçerli Sayfa ({currentPage + 1})
        </button>
        <button
          type="button"
          onClick={() => setScope("custom")}
          className={`px-2 py-0.5 rounded font-medium transition-colors ${
            scope === "custom" ? "bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200" : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          Seçili Sayfalar
        </button>
        {scope === "custom" && (
          <input
            type="text"
            placeholder="Örn: 1-3, 5"
            value={pageRange}
            onChange={(e) => setPageRange(e.target.value)}
            className="w-20 px-1.5 py-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-[10px] text-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        )}
      </div>

      {/* Replace row */}
      {showReplace && (
        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 pl-6">
          <input
            type="text"
            placeholder="Yeni metin ile değiştir…"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            className="flex-1 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />

          <button
            type="button"
            disabled={matches.length === 0}
            onClick={handleReplaceCurrent}
            className="px-2.5 py-1.5 font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md disabled:opacity-40 transition-colors"
          >
            Değiştir
          </button>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={handleReplaceAll}
            className="px-2.5 py-1.5 font-medium bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 rounded-md disabled:opacity-40 transition-colors"
          >
            Tümünü
          </button>
        </div>
      )}

      {showReplace && (
        <div className="flex items-center gap-1.5 mt-2 pl-6 text-[10.5px] text-slate-500 dark:text-slate-400">
          <label className="flex items-center gap-1.5 cursor-pointer hover:text-slate-700 dark:hover:text-slate-200 select-none">
            <input
              type="checkbox"
              checked={allowApproximateFont}
              onChange={(e) => setAllowApproximateFont(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 w-3 h-3"
            />
            <span>Kaynak font desteklemiyorsa metrik-uyumlu fonta izin ver</span>
          </label>
        </div>
      )}
    </div>
  );
}
