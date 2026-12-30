"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";

let sharedMeasureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!sharedMeasureCtx) {
    sharedMeasureCtx = document.createElement("canvas").getContext("2d");
  }
  return sharedMeasureCtx;
}

export interface InlinePdfTextEditorProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (nextText: string) => void;
  onBlur: () => void;
  onCommit: () => void;
  onCancel: () => void;
  /** Left X coordinate in unrotated base PDF page points */
  x: number;
  /** Exact typographic baseline Y coordinate in unrotated base PDF page points */
  baselineY: number;
  /** Font size in base PDF page points */
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  fontStyle: "normal" | "italic";
  textDecoration?: string;
  color: string;
  opacity?: number;
  lineHeightMult?: number;
  /** Extra letter spacing in base PDF page points */
  letterSpacing?: number;
  /** Horizontal metric-match scaleX */
  scaleX?: number;
  align?: "left" | "center" | "right";
  /** Text rotation in degrees around (x, baselineY) */
  angle?: number;
  /** Current workspace zoom factor */
  zoom: number;
  pageBaseWidth: number;
  pageBaseHeight: number;
  pageRotation: number;
  /** Tight mask covering original PDF glyphs behind the transparent textarea */
  origCoverBox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    bg: string;
  } | null;
  /** Minimum logical width in base page points (e.g. original span width) */
  minWidthPt?: number;
  /** Unrotated base PDF-point coordinate of the user's double-click so caret lands at the exact clicked character */
  initialClickLocalPoint?: { x: number; y: number } | null;
  /** If true, selects all text on mount (only used when placing a brand-new placeholder text box) */
  initialSelectAll?: boolean;
  /** Mark background fill (if user explicitly set a non-transparent bg) */
  textBg?: string;
}

export function InlinePdfTextEditor({
  textareaRef,
  value,
  onChange,
  onBlur,
  onCommit,
  onCancel,
  x,
  baselineY,
  fontSize,
  fontFamily,
  fontWeight,
  fontStyle,
  textDecoration,
  color,
  opacity = 1,
  lineHeightMult = 1.25,
  letterSpacing = 0,
  scaleX = 1,
  align = "left",
  angle = 0,
  zoom,
  pageBaseWidth,
  pageBaseHeight,
  pageRotation,
  origCoverBox,
  minWidthPt = 0,
  initialClickLocalPoint = null,
  initialSelectAll = false,
  textBg,
}: InlinePdfTextEditorProps) {
  const [fontRev, setFontRev] = useState(0);
  const [minFontBoost, setMinFontBoost] = useState(1);

  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const sizePx = Math.max(1, fontSize * safeZoom);
  const safeScaleX = Number.isFinite(scaleX) && scaleX > 0.4 && scaleX < 2.2 ? scaleX : 1;
  const safeLineMult = Number.isFinite(lineHeightMult) && lineHeightMult >= 0.7 && lineHeightMult <= 4 ? lineHeightMult : 1.25;
  const letterSpPx = (Number.isFinite(letterSpacing) ? letterSpacing : 0) * safeZoom;
  const cssFont = `${fontStyle} ${fontWeight} ${sizePx}px ${fontFamily}`;

  // Ensure the exact font face is loaded immediately (no fallback-to-Arial jump while typing)
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts?.load) return;
    let active = true;
    const primaryFamily = fontFamily.split(",")[0]?.trim() || "";
    if (!primaryFamily) return;
    const loadSpec = `${fontStyle} ${fontWeight} ${Math.max(10, Math.round(sizePx))}px ${primaryFamily}`;
    void document.fonts.load(loadSpec).then(() => {
      if (active) setFontRev((r) => r + 1);
    }).catch(() => {});
    return () => { active = false; };
  }, [fontFamily, fontStyle, fontWeight, Math.round(sizePx)]);

  // Detect browser-enforced minimumFontSize (only boost to 2x if Chromium actually inflated computed font-size)
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const computedPx = parseFloat(window.getComputedStyle(el).fontSize);
    if (Number.isFinite(computedPx) && computedPx > sizePx * minFontBoost + 0.25) {
      setMinFontBoost(Math.max(2, Math.ceil((computedPx + 1) / sizePx)));
    }
  }, [sizePx, minFontBoost, textareaRef]);

  // Exact browser font ascent/descent and live draft width measured with the active CSS font
  const metrics = useMemo(() => {
    void fontRev;
    const ctx = getMeasureCtx();
    let fontAscPx = sizePx * 0.905;
    let fontDescPx = sizePx * 0.212;
    let maxLineW = 0;
    const lines = (value || "").split("\n");

    if (ctx) {
      ctx.font = cssFont;
      const sample = ctx.measureText("HÇİĞÜÖŞgyjp");
      if (typeof sample.fontBoundingBoxAscent === "number" && sample.fontBoundingBoxAscent > 0) {
        fontAscPx = sample.fontBoundingBoxAscent;
      }
      if (typeof sample.fontBoundingBoxDescent === "number" && sample.fontBoundingBoxDescent >= 0) {
        fontDescPx = sample.fontBoundingBoxDescent;
      }
      for (const ln of lines) {
        const chars = Array.from(ln || " ");
        const w = ctx.measureText(ln || " ").width + Math.max(0, chars.length - 1) * letterSpPx;
        if (w > maxLineW) maxLineW = w;
      }
    } else {
      const longest = Math.max(...lines.map((l) => l.length), 1);
      maxLineW = longest * sizePx * 0.56 + Math.max(0, longest - 1) * letterSpPx;
    }

    const lineHeightPx = Math.max(sizePx * safeLineMult, fontAscPx + fontDescPx);
    const leadingHalf = (lineHeightPx - (fontAscPx + fontDescPx)) / 2;
    const baselineOffsetPx = leadingHalf + fontAscPx;

    return { fontAscPx, fontDescPx, lineHeightPx, leadingHalf, baselineOffsetPx, maxLineW, lineCount: Math.max(1, lines.length) };
  }, [cssFont, value, sizePx, safeLineMult, letterSpPx, fontRev]);

  // Place caret accurately where the user double-clicked WITHOUT flashing a blue select-all block
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });

    let caretPos = el.value.length;
    if (
      initialClickLocalPoint &&
      Number.isFinite(initialClickLocalPoint.x) &&
      Number.isFinite(initialClickLocalPoint.y)
    ) {
      const rad = (angle * Math.PI) / 180;
      const alongPt =
        (initialClickLocalPoint.x - x) * Math.cos(rad) +
        (initialClickLocalPoint.y - baselineY) * Math.sin(rad);
      const relX = (alongPt * safeZoom) / safeScaleX;
      const firstLine = (el.value || "").split("\n")[0] || "";
      const ctx = getMeasureCtx();
      if (relX <= 0) {
        caretPos = 0;
      } else if (ctx) {
        ctx.font = cssFont;
        let bestIdx = firstLine.length;
        let prevW = 0;
        for (let i = 1; i <= firstLine.length; i++) {
          const slice = firstLine.slice(0, i);
          const w = ctx.measureText(slice).width + Math.max(0, i - 1) * letterSpPx;
          if (relX <= (prevW + w) / 2) {
            bestIdx = i - 1;
            break;
          }
          if (relX <= w) {
            bestIdx = i;
            break;
          }
          prevW = w;
        }
        caretPos = bestIdx;
      }
    }
    try {
      if (initialSelectAll) {
        el.setSelectionRange(0, el.value.length);
      } else {
        el.setSelectionRange(caretPos, caretPos);
      }
    } catch {}
    // Only run once when mounting this edit session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Measure available width along the text's actual baseline direction (ray-box intersection)
  // so 90°/180°/270° rotated PDF text never prematurely wraps into multiple lines.
  const leftPx = x * safeZoom;
  const basePx = baselineY * safeZoom;
  const minW = Math.max(minWidthPt * safeZoom, 14);
  const measuredScaledW = metrics.maxLineW * safeScaleX;
  const rad = (angle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);
  const marginPt = 4;
  let maxRayPt = Infinity;
  if (dirX > 1e-4) {
    maxRayPt = Math.min(maxRayPt, (pageBaseWidth - marginPt - x) / dirX);
  } else if (dirX < -1e-4) {
    maxRayPt = Math.min(maxRayPt, (marginPt - x) / dirX);
  }
  if (dirY > 1e-4) {
    maxRayPt = Math.min(maxRayPt, (pageBaseHeight - marginPt - baselineY) / dirY);
  } else if (dirY < -1e-4) {
    maxRayPt = Math.min(maxRayPt, (marginPt - baselineY) / dirY);
  }
  const safeMaxRayPt = Number.isFinite(maxRayPt) && maxRayPt > 0 ? maxRayPt : pageBaseWidth;
  const maxPageAvailW = Math.max(minW, Math.max(36, safeMaxRayPt * safeZoom));
  const rawBoxW = Math.max(minW, measuredScaledW) + 4;
  const shouldWrap = rawBoxW > maxPageAvailW && !value.includes("\n") && value.includes(" ");
  const visualW = shouldWrap ? maxPageAvailW : Math.min(rawBoxW, Math.max(minW + 4, maxPageAvailW));
  const logicalTextAreaW = Math.max(12, visualW / safeScaleX);

  const estimatedWrappedLines = shouldWrap
    ? Math.max(1, Math.ceil(measuredScaledW / Math.max(20, maxPageAvailW - 4)))
    : 1;
  const effectiveLineCount = Math.max(metrics.lineCount, estimatedWrappedLines);
  const textareaHeightPx = effectiveLineCount * metrics.lineHeightPx + 1;
  const textareaTopPx = basePx - metrics.baselineOffsetPx;

  // Tight visual frame hugging the actual text glyphs (exact Acrobat Pro look, zero offset jump)
  const frameTopPx = basePx - metrics.fontAscPx - 1.5;
  const frameHeightPx =
    metrics.fontAscPx +
    metrics.fontDescPx +
    Math.max(0, effectiveLineCount - 1) * metrics.lineHeightPx +
    3;

  // Apply page rotation wrapper matching SVG <g transform={transform}> identically
  const rotNorm = ((pageRotation % 360) + 360) % 360;
  const wrapperTransform =
    rotNorm === 90
      ? `translate(${pageBaseHeight * safeZoom}px, 0px) rotate(90deg)`
      : rotNorm === 180
      ? `translate(${pageBaseWidth * safeZoom}px, ${pageBaseHeight * safeZoom}px) rotate(180deg)`
      : rotNorm === 270
      ? `translate(0px, ${pageBaseWidth * safeZoom}px) rotate(270deg)`
      : undefined;

  const uiScale = minFontBoost > 1 ? minFontBoost : 1;
  const combinedTransform =
    uiScale > 1 || Math.abs(safeScaleX - 1) >= 0.015
      ? `scale(${safeScaleX / uiScale}, ${1 / uiScale})`
      : undefined;

  const glyphAngleTransform = Math.abs(angle) > 0.01 ? `rotate(${angle}deg)` : undefined;

  return (
    <div
      className="inline-pdf-editor-layer"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: `${pageBaseWidth * safeZoom}px`,
        height: `${pageBaseHeight * safeZoom}px`,
        transformOrigin: "0 0",
        transform: wrapperTransform,
        pointerEvents: "none",
        zIndex: 95,
      }}
    >
      {/* Rotated local coordinate origin pinned to the exact PDF baseline (x, baselineY) */}
      <div
        style={{
          position: "absolute",
          left: `${leftPx}px`,
          top: `${basePx}px`,
          width: 0,
          height: 0,
          transformOrigin: "0 0",
          transform: glyphAngleTransform,
          pointerEvents: "none",
        }}
      >
        {/* Exact mask covering ONLY the original PDF glyphs behind the transparent textarea */}
        {origCoverBox && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              left: `${(origCoverBox.x - x) * safeZoom - 0.75}px`,
              top: `${(origCoverBox.y - baselineY) * safeZoom - 0.75}px`,
              width: `${origCoverBox.w * safeZoom + 1.5}px`,
              height: `${origCoverBox.h * safeZoom + 1.5}px`,
              backgroundColor: origCoverBox.bg || "#ffffff",
              pointerEvents: "none",
            }}
          />
        )}

        {/* Crisp Adobe Acrobat Pro hairline edit frame (never shifts text layout, zero browser focus ring) */}
        <div
          aria-hidden="true"
          className="inline-pdf-edit-frame"
          style={{
            position: "absolute",
            left: `-2px`,
            top: `${frameTopPx - basePx}px`,
            width: `${visualW + 4}px`,
            height: `${frameHeightPx}px`,
            pointerEvents: "none",
          }}
        />

        {/* Pure HTML textarea locked to the EXACT PDF baseline, font, weight, italic, color & scaleX */}
        <textarea
          ref={textareaRef}
          className="inline-text-editor"
          rows={effectiveLineCount}
          wrap={shouldWrap ? "soft" : "off"}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          aria-label="PDF metnini düzenle"
          style={{
            position: "absolute",
            left: 0,
            top: `${textareaTopPx - basePx}px`,
            width: `${logicalTextAreaW * uiScale}px`,
            height: `${textareaHeightPx * uiScale}px`,
            minHeight: `${textareaHeightPx * uiScale}px`,
            fontSize: `${sizePx * uiScale}px`,
            fontFamily,
            fontWeight,
            fontStyle,
            textDecoration: textDecoration || "none",
            color,
            opacity,
            lineHeight: `${metrics.lineHeightPx * uiScale}px`,
            letterSpacing: letterSpPx ? `${letterSpPx * uiScale}px` : "normal",
            textAlign: align,
            whiteSpace: shouldWrap ? "pre-wrap" : "pre",
            overflowWrap: shouldWrap ? "break-word" : "normal",
            backgroundColor: textBg || "transparent",
            caretColor: "#4f46e5",
            transform: combinedTransform,
            transformOrigin: "0 0",
            pointerEvents: "auto",
            fontSynthesis: "none",
          }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && !e.shiftKey) {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              onCommit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
        />
      </div>
    </div>
  );
}
