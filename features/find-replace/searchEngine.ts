export interface SplitTextSegment {
  item: any;
  matchStartInItem: number;
  matchEndInItem: number;
  prefix: string;
  suffix: string;
}

export interface SearchMatch {
  id: string;
  pageIndex: number;
  markId?: string;
  editableTextId?: string;
  editableText?: any;
  splitEditableTexts?: any[];
  splitSegments?: SplitTextSegment[];
  sourceText: string;
  matchStart: number;
  matchLength: number;
  matchedSubstring: string;
  bounds?: { x: number; y: number; w: number; h: number };
}

export interface SearchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  scope?: "all" | "current" | "custom";
  pageScope?: number[];
}

const UNICODE_WORD_CHAR_RE = /[\p{L}\p{N}_]/u;
const UNICODE_COMBINING_MARK_RE = /\p{M}/u;

function isUnicodeWordChar(ch: string | undefined): boolean {
  return Boolean(ch && UNICODE_WORD_CHAR_RE.test(ch));
}

function getCharBefore(text: string, index: number): string | undefined {
  if (index <= 0) return undefined;
  let pos = index - 1;
  // Walk past trailing combining marks so base letter is inspected
  while (pos > 0 && UNICODE_COMBINING_MARK_RE.test(text[pos])) {
    pos--;
  }
  const code = text.charCodeAt(pos);
  if (code >= 0xdc00 && code <= 0xdfff && pos > 0) {
    const hi = text.charCodeAt(pos - 1);
    if (hi >= 0xd800 && hi <= 0xdbff) {
      return text.slice(pos - 1, pos + 1);
    }
  }
  return text[pos];
}

function getCharAt(text: string, index: number): string | undefined {
  if (index < 0 || index >= text.length) return undefined;
  // If index points at a combining mark, it's attached to the previous letter (still inside word!)
  if (UNICODE_COMBINING_MARK_RE.test(text[index])) {
    return "a"; // treat attached combining mark as word-continuing
  }
  const cp = text.codePointAt(index);
  if (cp === undefined) return undefined;
  return String.fromCodePoint(cp);
}

/**
 * Builds a Turkish-aware case-folded string alongside a UTF-16 offset map back to the original string.
 * Guarantees I->ı, İ->i, NFD I\u0307->i, Ş/ş, Ğ/ğ, Ü/ü, Ö/ö, Ç/ç never skew substring offsets.
 */
function buildTurkishNormalizedMap(
  text: string,
  caseSensitive: boolean
): { norm: string; map: number[] } {
  if (caseSensitive) {
    const map = new Array<number>(text.length + 1);
    for (let i = 0; i <= text.length; i++) map[i] = i;
    return { norm: text, map };
  }

  let norm = "";
  const map: number[] = [];

  for (let i = 0; i < text.length; ) {
    const ch = text[i];
    // Handle decomposed dotted I/i (I + U+0307 or i + U+0307) as a single 'i'
    if ((ch === "I" || ch === "i") && text[i + 1] === "\u0307") {
      map.push(i);
      norm += "i";
      i += 2;
      continue;
    }

    const cp = text.codePointAt(i)!;
    const charLen = cp > 0xffff ? 2 : 1;
    const slice = text.slice(i, i + charLen);

    let folded: string;
    if (slice === "\u0130") {
      folded = "i"; // Turkish dotted capital İ -> i (never i\u0307)
    } else if (slice === "I") {
      folded = "\u0131"; // Turkish dotless capital I -> ı
    } else {
      folded = slice.toLocaleLowerCase("tr-TR");
    }

    for (let k = 0; k < folded.length; k++) {
      map.push(i);
    }
    norm += folded;
    i += charLen;
  }

  map.push(text.length);
  return { norm, map };
}

/**
 * Normalizes text for Turkish-aware case-insensitive comparison
 */
export function normalizeTurkish(text: string, caseSensitive: boolean): string {
  if (caseSensitive) return text;
  return buildTurkishNormalizedMap(text, false).norm;
}

/**
 * Finds all occurrences of query in a given text with proper Turkish case-folding
 * and Unicode word-character boundary checks (/[\p{L}\p{N}_]/u).
 */
export function findInString(
  text: string,
  query: string,
  options: SearchOptions
): { start: number; length: number; matched: string }[] {
  if (!query || !text) return [];

  const matches: { start: number; length: number; matched: string }[] = [];
  const normalizedQuery = normalizeTurkish(query, options.caseSensitive);
  if (!normalizedQuery) return [];

  const { norm: normalizedText, map } = buildTurkishNormalizedMap(text, options.caseSensitive);

  let searchPos = 0;
  while ((searchPos = normalizedText.indexOf(normalizedQuery, searchPos)) !== -1) {
    const normEnd = searchPos + normalizedQuery.length;
    const origStart = map[searchPos];
    const origEnd = map[normEnd] ?? text.length;
    const origLength = origEnd - origStart;

    if (options.wholeWord) {
      const charBefore = getCharBefore(text, origStart);
      const charAfter = getCharAt(text, origEnd);
      if (isUnicodeWordChar(charBefore) || isUnicodeWordChar(charAfter)) {
        searchPos += 1;
        continue;
      }
    }

    matches.push({
      start: origStart,
      length: origLength,
      matched: text.substring(origStart, origEnd)
    });

    searchPos = normEnd > searchPos ? normEnd : searchPos + 1;
  }

  return matches;
}

function estimateSubBounds(item: any, startIdx: number, endIdx: number): { x: number; y: number; w: number; h: number } {
  const totalLen = Math.max(1, (item.text || "").length);
  const w = item.w || 100;
  const h = item.h || 20;
  const rStart = Math.max(0, Math.min(1, startIdx / totalLen));
  const rEnd = Math.max(rStart, Math.min(1, endIdx / totalLen));
  return {
    x: (item.x || 0) + w * rStart,
    y: item.y || 0,
    w: Math.max(4, w * (rEnd - rStart)),
    h
  };
}

interface PositionedRunItem {
  item: any;
  startInRun: number;
  endInRun: number;
  joinerBefore: string;
}

/**
 * Groups items on a page into contiguous visual runs on the same baseline,
 * never gluing distant table columns across wide horizontal gaps.
 */
function buildVisualRuns(items: any[]): { text: string; entries: PositionedRunItem[] }[] {
  if (items.length === 0) return [];

  // Cluster items into visual lines by Y proximity
  const sortedByY = [...items].sort((a, b) => (a.y || 0) - (b.y || 0));
  const lines: any[][] = [];

  for (const item of sortedByY) {
    const itemY = item.y || 0;
    const itemH = item.h || item.size || 12;
    const threshold = Math.max(4, Math.min(8, itemH * 0.45));
    let placed = false;
    for (let i = lines.length - 1; i >= 0; i--) {
      const refY = lines[i][0].y || 0;
      if (Math.abs(itemY - refY) <= threshold) {
        lines[i].push(item);
        placed = true;
        break;
      }
      if (itemY - refY > threshold * 2) break;
    }
    if (!placed) {
      lines.push([item]);
    }
  }

  const runs: { text: string; entries: PositionedRunItem[] }[] = [];

  for (const line of lines) {
    line.sort((a, b) => (a.x || 0) - (b.x || 0));

    let curEntries: PositionedRunItem[] = [];
    let curText = "";

    for (const item of line) {
      const text = String(item.text || "");
      if (!text) continue;

      if (curEntries.length === 0) {
        curEntries.push({ item, startInRun: 0, endInRun: text.length, joinerBefore: "" });
        curText = text;
        continue;
      }

      const prev = curEntries[curEntries.length - 1].item;
      const fontSize = Math.max(8, prev.size || item.size || prev.h || 12);
      const prevEndX = (prev.x || 0) + (prev.w || 0);
      const gap = (item.x || 0) - prevEndX;

      // Wide horizontal gap -> separate table column / distinct field, do NOT merge into one run
      const maxSpaceGap = Math.max(14, fontSize * 1.35);
      const maxKerningGap = Math.max(1.8, fontSize * 0.16);

      if (gap < -fontSize * 0.6 || gap > maxSpaceGap) {
        runs.push({ text: curText, entries: curEntries });
        curEntries = [{ item, startInRun: 0, endInRun: text.length, joinerBefore: "" }];
        curText = text;
        continue;
      }

      const prevEndsSpace = /\s$/.test(curText);
      const nextStartsSpace = /^\s/.test(text);
      const joiner = gap <= maxKerningGap || prevEndsSpace || nextStartsSpace ? "" : " ";

      const startInRun = curText.length + joiner.length;
      curText += joiner + text;
      curEntries.push({
        item,
        startInRun,
        endInRun: curText.length,
        joinerBefore: joiner
      });
    }

    if (curEntries.length > 0) {
      runs.push({ text: curText, entries: curEntries });
    }
  }

  return runs;
}

/**
 * Scans both marks and original PDF text items across pages
 */
export function searchInDocument(
  marks: any[] = [],
  originalTexts: any[] = [],
  query: string,
  options: SearchOptions
): SearchMatch[] {
  if (!query.trim()) return [];

  const results: SearchMatch[] = [];
  const targetPages = options.pageScope && options.pageScope.length > 0 ? new Set(options.pageScope) : null;

  // 1. Search in user marks
  for (const mark of marks) {
    if (mark.kind !== "text" || !mark.text) continue;
    if (targetPages && !targetPages.has(mark.page)) continue;

    const hits = findInString(mark.text, query, options);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      results.push({
        id: `match_${mark.id}_${hit.start}_${i}`,
        pageIndex: mark.page,
        markId: mark.id,
        sourceText: mark.text,
        matchStart: hit.start,
        matchLength: hit.length,
        matchedSubstring: hit.matched,
        bounds: {
          x: mark.x,
          y: mark.y,
          w: mark.w || 100,
          h: mark.h || 20
        }
      });
    }
  }

  // 2. Group original PDF text items by page and search via visual runs so:
  //    - Single-item matches still respect cross-chunk whole-word boundaries (e.g. "Öğrenci"+"lik")
  //    - Split-item matches obey Turkish case-folding + Unicode whole-word boundaries
  //    - Split-item matches record EXACT matchStart/matchLength and minimal overlapping items
  //      so adjacent tokens (e.g. "AKTİF" / "Öğrencilik") are NEVER corrupted!
  const pageGroups = new Map<number, any[]>();
  for (const item of originalTexts) {
    if (!item.text) continue;
    if (targetPages && !targetPages.has(item.page)) continue;
    if (!pageGroups.has(item.page)) pageGroups.set(item.page, []);
    pageGroups.get(item.page)!.push(item);
  }

  for (const [pageIdx, items] of pageGroups.entries()) {
    const runs = buildVisualRuns(items);

    for (const run of runs) {
      const hits = findInString(run.text, query, options);
      for (let hIdx = 0; hIdx < hits.length; hIdx++) {
        const hit = hits[hIdx];
        const hitStart = hit.start;
        const hitEnd = hit.start + hit.length;

        const overlapping = run.entries.filter(
          (entry) => entry.endInRun > hitStart && entry.startInRun < hitEnd
        );
        if (overlapping.length === 0) continue;

        if (overlapping.length === 1) {
          const entry = overlapping[0];
          const item = entry.item;
          const localStart = Math.max(0, hitStart - entry.startInRun);
          const localEnd = Math.min(item.text.length, hitEnd - entry.startInRun);
          const localLen = localEnd - localStart;
          if (localLen <= 0) continue;

          results.push({
            id: `match_orig_${item.id}_${localStart}_${hIdx}`,
            pageIndex: pageIdx,
            editableTextId: item.id,
            editableText: item,
            sourceText: item.text,
            matchStart: localStart,
            matchLength: localLen,
            matchedSubstring: item.text.substring(localStart, localEnd),
            bounds: estimateSubBounds(item, localStart, localEnd)
          });
        } else {
          // Genuine split match spanning 2+ contiguous items:
          // Build exact sourceText over ONLY the overlapping items and exact matchStart/matchLength inside it.
          const baseOffset = overlapping[0].startInRun;
          const sliceEnd = overlapping[overlapping.length - 1].endInRun;
          const sliceSourceText = run.text.substring(baseOffset, sliceEnd);
          const localStart = hitStart - baseOffset;
          const localLen = hit.length;

          const splitSegments: SplitTextSegment[] = overlapping.map((entry) => {
            const mStart = Math.max(0, hitStart - entry.startInRun);
            const mEnd = Math.min(entry.item.text.length, hitEnd - entry.startInRun);
            return {
              item: entry.item,
              matchStartInItem: mStart,
              matchEndInItem: mEnd,
              prefix: entry.item.text.slice(0, mStart),
              suffix: entry.item.text.slice(mEnd)
            };
          });

          // Tight highlight bounding box around ONLY the matched portion across the overlapping items
          const segBounds = splitSegments.map((seg) =>
            estimateSubBounds(seg.item, seg.matchStartInItem, seg.matchEndInItem)
          );
          const minX = Math.min(...segBounds.map((b) => b.x));
          const minY = Math.min(...segBounds.map((b) => b.y));
          const maxX = Math.max(...segBounds.map((b) => b.x + b.w));
          const maxH = Math.max(...segBounds.map((b) => b.h));

          const idPart = overlapping.map((e) => e.item.id).join("_");
          results.push({
            id: `match_split_${idPart}_${localStart}_${hIdx}`,
            pageIndex: pageIdx,
            splitEditableTexts: overlapping.map((e) => e.item),
            splitSegments,
            sourceText: sliceSourceText,
            matchStart: localStart,
            matchLength: localLen,
            matchedSubstring: sliceSourceText.substring(localStart, localStart + localLen),
            bounds: {
              x: minX,
              y: minY,
              w: Math.max(6, maxX - minX),
              h: maxH
            }
          });
        }
      }
    }
  }

  // Sort matches by page, then vertical position, then horizontal position
  results.sort((a, b) => {
    if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex;
    const dy = (a.bounds?.y || 0) - (b.bounds?.y || 0);
    if (Math.abs(dy) > 4) return dy;
    return (a.bounds?.x || 0) - (b.bounds?.x || 0);
  });

  return results;
}

export function searchInMarks(
  marks: any[],
  query: string,
  options: SearchOptions
): SearchMatch[] {
  return searchInDocument(marks, [], query, options);
}

/**
 * Replaces a single match in the source string
 */
export function replaceMatchInText(
  source: string,
  start: number,
  length: number,
  replacement: string
): string {
  return source.substring(0, start) + replacement + source.substring(start + length);
}
