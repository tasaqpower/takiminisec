"use client";

import React from "react";

interface PdfPageRulersProps {
  widthPt: number;
  heightPt: number;
  zoom: number;
  showGrid?: boolean;
}

// 1 cm = 28.3464567 PDF points
const PT_PER_CM = 28.3465;

/**
 * Precision millimeter/centimeter rulers around the active PDF page + optional subtle alignment grid.
 */
export function PdfPageRulers({ widthPt, heightPt, zoom, showGrid = true }: PdfPageRulersProps) {
  const pxW = widthPt * zoom;
  const pxH = heightPt * zoom;
  const cmW = Math.ceil(widthPt / PT_PER_CM);
  const cmH = Math.ceil(heightPt / PT_PER_CM);
  const cmPx = PT_PER_CM * zoom;

  return (
    <>
      {/* Top Horizontal Ruler (cm) */}
      <div
        aria-hidden="true"
        className="pdf-ruler-top"
        style={{ width: pxW }}
      >
        {Array.from({ length: cmW + 1 }, (_, cm) => {
          const left = cm * cmPx;
          if (left > pxW + 1) return null;
          return (
            <React.Fragment key={`rx-${cm}`}>
              <span className="pdf-ruler-tick-major-x" style={{ left }}>
                <i>{cm}</i>
              </span>
              {left + cmPx / 2 < pxW && (
                <span className="pdf-ruler-tick-minor-x" style={{ left: left + cmPx / 2 }} />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Left Vertical Ruler (cm) */}
      <div
        aria-hidden="true"
        className="pdf-ruler-left"
        style={{ height: pxH }}
      >
        {Array.from({ length: cmH + 1 }, (_, cm) => {
          const top = cm * cmPx;
          if (top > pxH + 1) return null;
          return (
            <React.Fragment key={`ry-${cm}`}>
              <span className="pdf-ruler-tick-major-y" style={{ top }}>
                <i>{cm}</i>
              </span>
              {top + cmPx / 2 < pxH && (
                <span className="pdf-ruler-tick-minor-y" style={{ top: top + cmPx / 2 }} />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Corner Unit Badge */}
      <div aria-hidden="true" className="pdf-ruler-corner">
        cm
      </div>

      {/* Optional subtle 1cm precision grid overlay */}
      {showGrid && (
        <div
          aria-hidden="true"
          className="pdf-precision-grid"
          style={{
            backgroundSize: `${cmPx}px ${cmPx}px`,
          }}
        />
      )}
    </>
  );
}
