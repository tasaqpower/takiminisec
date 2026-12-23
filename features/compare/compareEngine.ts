import { PDFDocument, rgb } from 'pdf-lib';
import { embedUnicodeFontSet, safePdfDrawText } from '../../lib/pdf-unicode-font.ts';
import type {
  CompareOptions,
  CompareSummary,
  DiffType,
  PageDiffResult,
  TextDiffItem,
} from './compareTypes';

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadPdfjsDoc(pdfBytes: Uint8Array): Promise<{ task: any; doc: any }> {
  if (typeof (Promise as any).withResolvers !== 'function') {
    (Promise as any).withResolvers = function <T>() {
      let resolve!: (v: T) => void;
      let reject!: (r?: any) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
  const isNode =
    typeof window === 'undefined' ||
    (typeof process !== 'undefined' && Boolean(process?.versions?.node));
  let pdfjsLib: any;
  if (isNode) {
    pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const { pathToFileURL } = await import(/* @vite-ignore */ 'node:url');
    const path = await import(/* @vite-ignore */ 'node:path');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
      path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
    ).href;
  } else {
    pdfjsLib = await import('pdfjs-dist');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }
  }
  const task = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });
  const doc = await task.promise;
  return { task, doc };
}

async function extractLinesFromPdfjsPage(page: any): Promise<string[]> {
  const tc = await page.getTextContent();
  const rows = new Map<number, { x: number; str: string }[]>();
  for (const item of tc.items as any[]) {
    if (!item.str || !item.str.trim()) continue;
    const tx = item.transform?.[4] ?? 0;
    const ty = item.transform?.[5] ?? 0;
    let bucket: number | null = null;
    for (const k of rows.keys()) {
      if (Math.abs(k - ty) <= 4) {
        bucket = k;
        break;
      }
    }
    if (bucket === null) {
      rows.set(ty, [{ x: tx, str: item.str }]);
    } else {
      rows.get(bucket)!.push({ x: tx, str: item.str });
    }
  }
  const sortedYs = Array.from(rows.keys()).sort((a, b) => b - a);
  return sortedYs
    .map((y) =>
      rows
        .get(y)!
        .sort((a, b) => a.x - b.x)
        .map((c) => c.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);
}

/**
 * Longest Common Subsequence (LCS) Diff Algorithm for Lines
 */
export function computeLineDiff(
  linesA: string[],
  linesB: string[],
  ignoreWhitespace: boolean = true,
  caseSensitive: boolean = true
): { type: DiffType; text: string; oldText?: string }[] {
  const norm = (s: string) => {
    let res = s;
    if (ignoreWhitespace) res = res.replace(/\s+/g, ' ').trim();
    if (!caseSensitive) res = res.toLocaleLowerCase('tr-TR');
    return res;
  };

  const n = linesA.length;
  const m = linesB.length;

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if (norm(linesA[i]) === norm(linesB[j])) {
        dp[i + 1][j + 1] = dp[i][j] + 1;
      } else {
        dp[i + 1][j + 1] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rawDiff: { type: DiffType; text: string; oldText?: string }[] = [];
  let i = n;
  let j = m;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && norm(linesA[i - 1]) === norm(linesB[j - 1])) {
      rawDiff.push({ type: 'unchanged', text: linesB[j - 1] });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      rawDiff.push({ type: 'added', text: linesB[j - 1] });
      j--;
    } else if (i > 0 && (j === 0 || dp[i][j - 1] < dp[i - 1][j])) {
      rawDiff.push({ type: 'deleted', text: linesA[i - 1] });
      i--;
    }
  }

  rawDiff.reverse();

  const result: { type: DiffType; text: string; oldText?: string }[] = [];
  for (let k = 0; k < rawDiff.length; k++) {
    const cur = rawDiff[k];
    const next = rawDiff[k + 1];
    if (cur.type === 'deleted' && next && next.type === 'added') {
      result.push({
        type: 'modified',
        text: next.text,
        oldText: cur.text,
      });
      k++;
    } else {
      result.push(cur);
    }
  }

  return result;
}

/**
 * Compare two raw pixel buffers (RGBA)
 */
export function diffPixelBuffers(
  bufA: Uint8ClampedArray,
  bufB: Uint8ClampedArray,
  width: number,
  height: number,
  threshold: number = 35
): { diffPixelCount: number; diffPercent: number; diffData: Uint8ClampedArray } {
  const totalPixels = width * height;
  const diffData = new Uint8ClampedArray(totalPixels * 4);
  let diffCount = 0;

  const len = Math.min(bufA.length, bufB.length);
  for (let i = 0; i < len; i += 4) {
    const r1 = bufA[i], g1 = bufA[i + 1], b1 = bufA[i + 2];
    const r2 = bufB[i], g2 = bufB[i + 1], b2 = bufB[i + 2];

    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist > threshold) {
      diffCount++;
      diffData[i] = 239;
      diffData[i + 1] = 68;
      diffData[i + 2] = 68;
      diffData[i + 3] = 220;
    } else {
      const lum = 0.299 * r2 + 0.587 * g2 + 0.114 * b2;
      diffData[i] = lum;
      diffData[i + 1] = lum;
      diffData[i + 2] = lum;
      diffData[i + 3] = 70;
    }
  }

  const diffPercent = totalPixels > 0 ? Math.round((diffCount / totalPixels) * 10000) / 100 : 0;
  return { diffPixelCount: diffCount, diffPercent, diffData };
}

async function renderPageToCanvas(page: any, targetWidth = 480): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  try {
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, Math.max(0.5, targetWidth / Math.max(1, baseVp.width)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
    return canvas;
  } catch {
    return null;
  }
}

/**
 * Genuine PDF comparison using PDF.js text extraction + LCS diff + real pixel-buffer visual diff.
 */
export async function comparePdfs(
  pdfBytesA: Uint8Array,
  pdfBytesB: Uint8Array,
  options: CompareOptions,
  onProgress?: (curr: number, total: number, msg: string) => void
): Promise<CompareSummary> {
  const startTime = Date.now();
  const [loadedA, loadedB] = await Promise.all([
    loadPdfjsDoc(pdfBytesA),
    loadPdfjsDoc(pdfBytesB),
  ]);

  try {
    const docA = loadedA.doc;
    const docB = loadedB.doc;
    const pageCountA = docA.numPages;
    const pageCountB = docB.numPages;
    const maxPages = Math.max(pageCountA, pageCountB);

    let totalDiffs = 0;
    let addedCount = 0;
    let deletedCount = 0;
    let modifiedCount = 0;

    const pageDiffs: PageDiffResult[] = [];
    const doVisual =
      (options.mode === 'visual' || options.mode === 'combined') &&
      typeof document !== 'undefined' &&
      typeof document.createElement === 'function';

    for (let i = 0; i < maxPages; i++) {
      onProgress?.(i + 1, maxPages, `Sayfa ${i + 1}/${maxPages} karşılaştırılıyor...`);

      const pageA = i < pageCountA ? await docA.getPage(i + 1) : null;
      const pageB = i < pageCountB ? await docB.getPage(i + 1) : null;

      const linesA = pageA ? await extractLinesFromPdfjsPage(pageA) : [];
      const linesB = pageB ? await extractLinesFromPdfjsPage(pageB) : [];

      let textDiffs: TextDiffItem[] = [];
      let hasTextDiff = false;

      if (!pageA && pageB) {
        hasTextDiff = true;
        addedCount += Math.max(1, linesB.length);
        textDiffs = linesB.map((l) => ({ type: 'added', text: l, pageIndex: i }));
      } else if (pageA && !pageB) {
        hasTextDiff = true;
        deletedCount += Math.max(1, linesA.length);
        textDiffs = linesA.map((l) => ({ type: 'deleted', text: l, pageIndex: i }));
      } else {
        const lineDiffs = computeLineDiff(
          linesA,
          linesB,
          options.ignoreWhitespace,
          options.caseSensitive
        );
        for (const d of lineDiffs) {
          if (d.type !== 'unchanged') {
            hasTextDiff = true;
            if (d.type === 'added') addedCount++;
            else if (d.type === 'deleted') deletedCount++;
            else if (d.type === 'modified') modifiedCount++;
          }
          textDiffs.push({
            type: d.type,
            text: d.type === 'modified' && d.oldText ? `${d.oldText}  →  ${d.text}` : d.text,
            pageIndex: i,
          });
        }
      }

      // Real pixel-by-pixel visual comparison in browser
      let diffPixelCount = 0;
      let diffPercent = 0;
      let diffImageUrl: string | undefined;

      if (doVisual && pageA && pageB) {
        const [cvsA, cvsB] = await Promise.all([
          renderPageToCanvas(pageA),
          renderPageToCanvas(pageB),
        ]);
        if (cvsA && cvsB) {
          const w = Math.max(cvsA.width, cvsB.width);
          const h = Math.max(cvsA.height, cvsB.height);
          const normA = document.createElement('canvas');
          const normB = document.createElement('canvas');
          normA.width = normB.width = w;
          normA.height = normB.height = h;
          const ctxA = normA.getContext('2d', { willReadFrequently: true });
          const ctxB = normB.getContext('2d', { willReadFrequently: true });
          if (ctxA && ctxB) {
            ctxA.fillStyle = '#ffffff';
            ctxA.fillRect(0, 0, w, h);
            ctxA.drawImage(cvsA, 0, 0);
            ctxB.fillStyle = '#ffffff';
            ctxB.fillRect(0, 0, w, h);
            ctxB.drawImage(cvsB, 0, 0);

            const dataA = ctxA.getImageData(0, 0, w, h).data;
            const dataB = ctxB.getImageData(0, 0, w, h).data;
            const pxRes = diffPixelBuffers(
              dataA,
              dataB,
              w,
              h,
              options.pixelThreshold ?? 30
            );
            diffPixelCount = pxRes.diffPixelCount;
            diffPercent = pxRes.diffPercent;

            const diffCvs = document.createElement('canvas');
            diffCvs.width = w;
            diffCvs.height = h;
            const dCtx = diffCvs.getContext('2d');
            if (dCtx) {
              const imgData = dCtx.createImageData(w, h);
              imgData.data.set(pxRes.diffData);
              dCtx.putImageData(imgData, 0, 0);
              diffImageUrl = diffCvs.toDataURL('image/png');
            }
          }
        }
      } else if (!pageA || !pageB) {
        diffPercent = 100;
        diffPixelCount = 1;
      }

      const hasDiff = hasTextDiff || diffPixelCount > 0;
      if (hasDiff) totalDiffs++;

      pageDiffs.push({
        pageIndex: i,
        hasDifferences: hasDiff,
        textDiffs,
        diffPixelCount,
        diffPercent,
        diffImageDataUrl: diffImageUrl,
        leftPageNumber: i < pageCountA ? i + 1 : -1,
        rightPageNumber: i < pageCountB ? i + 1 : -1,
      });
    }

    return {
      mode: options.mode,
      totalDifferences: totalDiffs,
      addedCount,
      deletedCount,
      modifiedCount,
      pageDiffs,
      leftPageCount: pageCountA,
      rightPageCount: pageCountB,
      executionTimeMs: Date.now() - startTime,
    };
  } finally {
    await Promise.allSettled([loadedA.task.destroy(), loadedB.task.destroy()]);
  }
}

/**
 * Export Compare Results (XSS-safe HTML + Unicode/Turkish-safe Summary PDF)
 */
export async function exportCompareReport(
  summary: CompareSummary,
  format: 'json' | 'html' | 'summaryPdf',
  nameA: string = 'Eski_Belge.pdf',
  nameB: string = 'Yeni_Belge.pdf'
): Promise<string | Uint8Array> {
  if (format === 'json') {
    return JSON.stringify(summary, null, 2);
  }

  if (format === 'html') {
    const safeNameA = escapeHtml(nameA);
    const safeNameB = escapeHtml(nameB);
    return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <title>Forma PDF Karşılaştırma Raporu</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 40px; background: #0f172a; color: #e2e8f0; }
    h1 { font-size: 24px; color: #f8fafc; margin-bottom: 8px; }
    .meta { font-size: 13px; color: #94a3b8; margin-bottom: 24px; }
    .stats { display: flex; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
    .stat-card { background: #1e293b; padding: 12px 20px; border-radius: 8px; border: 1px solid #334155; }
    .stat-num { font-size: 20px; font-weight: bold; }
    .added { color: #22c55e; }
    .deleted { color: #ef4444; }
    .modified { color: #eab308; }
    .page-box { background: #1e293b; border: 1px solid #334155; border-radius: 8px; margin-bottom: 16px; padding: 16px; }
    .page-title { font-weight: bold; font-size: 14px; margin-bottom: 8px; }
    .diff-item { font-family: monospace; font-size: 12px; padding: 4px 8px; margin: 2px 0; border-radius: 4px; }
    .diff-added { background: rgba(34, 197, 94, 0.15); color: #86efac; border-left: 3px solid #22c55e; }
    .diff-deleted { background: rgba(239, 68, 68, 0.15); color: #fca5a5; border-left: 3px solid #ef4444; }
    .diff-modified { background: rgba(234, 179, 8, 0.15); color: #fde047; border-left: 3px solid #eab308; }
    .diff-unchanged { color: #64748b; }
  </style>
</head>
<body>
  <h1>Forma PDF Karşılaştırma Raporu</h1>
  <div class="meta">
    Eski Belge: <strong>${safeNameA}</strong> (${summary.leftPageCount} Sayfa) |
    Yeni Belge: <strong>${safeNameB}</strong> (${summary.rightPageCount} Sayfa) |
    Mod: ${escapeHtml(summary.mode.toUpperCase())}
  </div>

  <div class="stats">
    <div class="stat-card"><div class="stat-num added">+${summary.addedCount}</div><div>Eklenen</div></div>
    <div class="stat-card"><div class="stat-num deleted">-${summary.deletedCount}</div><div>Silinen</div></div>
    <div class="stat-card"><div class="stat-num modified">~${summary.modifiedCount}</div><div>Değiştirilen</div></div>
    <div class="stat-card"><div class="stat-num">${summary.totalDifferences}</div><div>Farklı Sayfa</div></div>
  </div>

  ${summary.pageDiffs
    .filter((p) => p.hasDifferences)
    .map(
      (p) => `
    <div class="page-box">
      <div class="page-title">Sayfa ${p.pageIndex + 1} ${p.diffPercent ? `(Görsel fark: %${p.diffPercent})` : ''}</div>
      ${p.textDiffs
        .map(
          (d) =>
            `<div class="diff-item diff-${d.type}">${
              d.type === 'added' ? '+ ' : d.type === 'deleted' ? '- ' : d.type === 'modified' ? '~ ' : '  '
            }${escapeHtml(d.text)}</div>`
        )
        .join('')}
    </div>`
    )
    .join('')}
</body>
</html>`;
  }

  // Summary PDF with full Turkish Unicode font
  const reportDoc = await PDFDocument.create();
  const fonts = await embedUnicodeFontSet(reportDoc, true);
  let page = reportDoc.addPage([595.28, 841.89]);

  page.drawText(safePdfDrawText('FORMA PDF KARŞILAŞTIRMA ÖZET RAPORU', fonts.isUnicode), {
    x: 50,
    y: 790,
    size: 16,
    font: fonts.bold,
    color: rgb(0.1, 0.1, 0.2),
  });

  page.drawText(
    safePdfDrawText(
      `Belge A: ${nameA} (${summary.leftPageCount} s.)  |  Belge B: ${nameB} (${summary.rightPageCount} s.)`,
      fonts.isUnicode
    ),
    { x: 50, y: 770, size: 10, font: fonts.regular, color: rgb(0.4, 0.4, 0.5) }
  );

  page.drawText(
    safePdfDrawText(
      `Sonuç: +${summary.addedCount} Eklenen  |  -${summary.deletedCount} Silinen  |  ~${summary.modifiedCount} Değiştirilen  |  ${summary.totalDifferences} Farklı Sayfa`,
      fonts.isUnicode
    ),
    { x: 50, y: 750, size: 10.5, font: fonts.bold, color: rgb(0.2, 0.2, 0.4) }
  );

  page.drawLine({
    start: { x: 50, y: 735 },
    end: { x: 545, y: 735 },
    thickness: 1,
    color: rgb(0.8, 0.8, 0.8),
  });

  let curY = 710;
  for (const pd of summary.pageDiffs) {
    if (!pd.hasDifferences) continue;
    if (curY < 70) {
      page = reportDoc.addPage([595.28, 841.89]);
      curY = 790;
    }

    page.drawText(
      safePdfDrawText(
        `Sayfa ${pd.pageIndex + 1}${pd.diffPercent ? ` (Görsel Fark: %${pd.diffPercent})` : ''}:`,
        fonts.isUnicode
      ),
      {
        x: 50,
        y: curY,
        size: 10,
        font: fonts.bold,
        color: rgb(0.2, 0.2, 0.3),
      }
    );
    curY -= 15;

    for (const d of pd.textDiffs) {
      if (d.type === 'unchanged') continue;
      if (curY < 55) {
        page = reportDoc.addPage([595.28, 841.89]);
        curY = 790;
      }

      let col = rgb(0.1, 0.65, 0.25);
      let prefix = '[EKLEME]';
      if (d.type === 'deleted') {
        col = rgb(0.85, 0.2, 0.2);
        prefix = '[SİLME]';
      } else if (d.type === 'modified') {
        col = rgb(0.75, 0.55, 0.08);
        prefix = '[DEĞİŞİM]';
      }

      page.drawText(safePdfDrawText(`${prefix} ${d.text.slice(0, 88)}`, fonts.isUnicode), {
        x: 65,
        y: curY,
        size: 9,
        font: fonts.regular,
        color: col,
      });
      curY -= 14;
    }
    curY -= 8;
  }

  return await reportDoc.save();
}
