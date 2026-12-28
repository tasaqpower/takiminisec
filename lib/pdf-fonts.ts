export const PDF_FONTS = [
  { value: "sans", label: "Arial / Helvetica (Liberation Sans)", family: '"Forma Sans", Arial, Helvetica, sans-serif', file: "LiberationSans-Regular.ttf" },
  { value: "notosans", label: "Noto Sans (e-Devlet / Modern)", family: '"Forma Noto", "Noto Sans", "Forma Sans", sans-serif', file: "NotoSans-Regular.ttf" },
  { value: "calibri", label: "Calibri (Carlito)", family: '"Forma Calibri", Calibri, "Forma Sans", sans-serif', file: "Carlito-Regular.ttf" },
  { value: "times", label: "Times New Roman (Tinos)", family: '"Forma Times", "Times New Roman", Times, serif', file: "Tinos-Regular.ttf" },
  { value: "cambria", label: "Cambria / Georgia (Caladea)", family: '"Forma Cambria", Cambria, Georgia, serif', file: "Caladea-Regular.ttf" },
  { value: "roboto", label: "Roboto", family: '"Forma Roboto", Roboto, sans-serif', file: "Roboto-Regular.ttf" },
  { value: "serif", label: "Lora (Serif)", family: '"Forma Lora", Georgia, serif', file: "Lora-Regular.ttf" },
  { value: "courier", label: "Courier (Cousine / Monospace)", family: '"Forma Mono", "Courier New", Courier, monospace', file: "Cousine-Regular.ttf" },
] as const;

export type PdfFont = typeof PDF_FONTS[number]["value"];

export function pdfFont(id?: string) {
  return PDF_FONTS.find(font => font.value === id) || PDF_FONTS[0];
}

export function fontFile(id?: string, bold = false, italic = false) {
  const font = pdfFont(id);
  if (font.value === "serif") return font.file;
  const suffix = font.value === "roboto"
    ? (bold ? "Medium" : "") + (italic ? "Italic" : "")
    : (bold ? "Bold" : "") + (italic ? "Italic" : "");
  return font.file.replace("Regular", suffix || "Regular");
}

/**
 * Normalizes a PDF font name by stripping leading `/`, 6-letter subset prefix (`ABCDEF+`),
 * trailing random numeric IDs (`-1592`), and non-alphanumeric separators.
 */
export function normalizePdfFontKey(name?: string): string {
  if (!name) return "";
  return name
    .replace(/^\//, "")
    .replace(/^[A-Z]{6}\+/, "")
    .replace(/-\d{3,}$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Returns true when our bundled TTF for `font` is an exact metric-identical match
 * for the PDF's `originalFontName` (so artificial horizontal `Tz` scaling should NOT be applied).
 */
export function isExactBundledFontMatch(originalFontName?: string, font?: PdfFont): boolean {
  if (!originalFontName || !font) return false;
  const key = normalizePdfFontKey(originalFontName);
  if (!key) return false;
  return (
    (font === "sans" && (key.startsWith("liberationsans") || key.startsWith("arimo"))) ||
    (font === "notosans" && key.startsWith("notosans")) ||
    (font === "calibri" && (key.startsWith("carlito") || key.startsWith("calibri"))) ||
    (font === "times" && (key.startsWith("tinos") || key.startsWith("timesnewroman") || key.startsWith("timesroman"))) ||
    (font === "cambria" && (key.startsWith("caladea") || key.startsWith("cambria"))) ||
    (font === "courier" && (key.startsWith("cousine") || key.startsWith("couriernew"))) ||
    (font === "roboto" && key.startsWith("roboto")) ||
    (font === "serif" && key.startsWith("lora"))
  );
}

/**
 * Classifies a PDF font descriptor / family name into the closest metric-compatible font family:
 * - Arial / Helvetica / LiberationSans / Arimo -> "sans" (LiberationSans)
 * - Calibri / Carlito / Aptos / Segoe / Corbel / Candara -> "calibri" (Carlito, 1:1 Calibri metrics)
 * - Times / Tinos / LiberationSerif / Garamond / Minion / Palatino / Serif -> "times" (Tinos, 1:1 Times New Roman metrics)
 * - Cambria / Caladea / Georgia / Constantia -> "cambria" (Caladea, 1:1 Cambria metrics)
 * - Courier / Cousine / Consolas / Menlo / Monaco / Mono -> "courier" (Cousine, 1:1 Courier New metrics)
 * - Roboto -> "roboto"
 * - Lora -> "serif"
 */
export function classifyPdfFontFamily(name?: string): PdfFont {
  const raw = (name || "").replace(/^\//, "").replace(/^[A-Z]{6}\+/, "");
  if (!raw) return "sans";

  if (/(?:courier|couriernew|cousine|consolas|monaco|menlo|firacode|liberationmono|dejavusansmono|sourcecodepro|robotomono|monospace|\bmono\b)/i.test(raw)) {
    return "courier";
  }
  if (/roboto/i.test(raw)) {
    return "roboto";
  }
  if (/noto[-_ ]?sans/i.test(raw)) {
    return "notosans";
  }
  if (/(?:calibri|carlito|aptos|segoe|candara|corbel|tahoma|trebuchet|myriad|opensans|lato|inter|sourcesans|ptsans)/i.test(raw)) {
    return "calibri";
  }
  if (/\blora\b/i.test(raw)) {
    return "serif";
  }
  if (/(?:cambria|caladea|georgia|constantia|charter|merriweather|bitter)/i.test(raw)) {
    return "cambria";
  }
  const strippedSans = raw.replace(/sans[-_]?serif/gi, "");
  if (/(?:times|tinos|nimbusroman|garamond|minion|palatino|bookantiqua|century|baskerville|didot|bodoni|calisto|liberationserif|dejavuserif|freeserif|ptserif|notoserif|sourceserif|\bserif\b)/i.test(strippedSans)) {
    return "times";
  }
  return "sans";
}

/** Builds a CSS font-family stack for live SVG/textarea preview preserving original PDF font fidelity. */
export function resolvePreviewCssFontFamily(
  font?: PdfFont,
  originalFontName?: string,
  fontOverridden?: boolean,
  registeredFaceFamily?: string
): string {
  const baseStack = pdfFont(font).family;
  if (fontOverridden) return baseStack;

  const parts: string[] = [];
  if (registeredFaceFamily) {
    parts.push(`"${registeredFaceFamily.replace(/"/g, "")}"`);
  }
  if (originalFontName) {
    const clean = originalFontName
      .replace(/^\//, "")
      .replace(/^[A-Z]{6}\+/, "")
      .replace(/-\d{3,}$/, "")
      .replace(/(?:PS)?MT$/i, "")
      .replace(/[-_,](?:BoldItalic|BoldOblique|SemiBold|Bold|Italic|Oblique|Regular|Medium|Roman)$/i, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .trim();
    if (clean && !/^(?:sans\s*serif|serif|monospace|g_d\d+_f\d+|f\d+)$/i.test(clean)) {
      // When the PDF uses one of our exact bundled open-source TTFs, prefer our bundled @font-face FIRST
      // so the live preview matches the exported PDF 1:1 regardless of OS-installed font variants.
      const pushedBundled =
        /liberation\s*sans/i.test(clean) ? '"Forma Sans"' :
        /noto\s*sans/i.test(clean) ? '"Forma Noto"' :
        /carlito/i.test(clean) ? '"Forma Calibri"' :
        /tinos/i.test(clean) ? '"Forma Times"' :
        /caladea/i.test(clean) ? '"Forma Cambria"' :
        /cousine/i.test(clean) ? '"Forma Mono"' :
        /roboto/i.test(clean) ? '"Forma Roboto"' :
        /\blora\b/i.test(clean) ? '"Forma Lora"' :
        "";
      if (pushedBundled) parts.push(pushedBundled);
      parts.push(`"${clean.replace(/"/g, "")}"`);
      if (/times/i.test(clean)) parts.push('"Times New Roman"', '"Forma Times"', "Times");
      if (/noto\s*sans/i.test(clean)) parts.push('"Noto Sans"', '"Forma Noto"');
      if (/calibri/i.test(clean)) parts.push("Calibri", '"Forma Calibri"');
      if (/cambria/i.test(clean)) parts.push("Cambria", '"Forma Cambria"');
      if (/georgia/i.test(clean)) parts.push("Georgia", '"Forma Cambria"');
      if (/arial/i.test(clean)) parts.push("Arial", '"Forma Sans"');
      if (/helvetica/i.test(clean)) parts.push("Helvetica", "Arial", '"Forma Sans"');
      if (/courier/i.test(clean)) parts.push('"Courier New"', '"Forma Mono"', "Courier");
    }
  }
  parts.push(baseStack);
  // Deduplicate individual comma-separated tokens cleanly so stacks never contain repeated families
  const seen = new Set<string>();
  const flat: string[] = [];
  for (const chunk of parts) {
    for (const token of chunk.split(",")) {
      const trimmed = token.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        flat.push(trimmed);
      }
    }
  }
  return flat.join(", ");
}

let bundledPreloadPromise: Promise<void> | null = null;
/**
 * Eagerly loads all bundled static @font-face families so clicking any PDF text line
 * enters edit mode using its exact metric-matched font with zero fallback flash.
 */
export function ensureBundledPdfFontsLoaded(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return Promise.resolve();
  if (!bundledPreloadPromise) {
    const families = [
      '"Forma Sans"',
      '"Forma Noto"',
      '"Forma Calibri"',
      '"Forma Times"',
      '"Forma Cambria"',
      '"Forma Mono"',
      '"Forma Roboto"',
      '"Forma Lora"',
    ];
    const loads: Promise<unknown>[] = [];
    for (const fam of families) {
      for (const spec of [`400 12px ${fam}`, `700 12px ${fam}`, `italic 400 12px ${fam}`, `italic 700 12px ${fam}`]) {
        loads.push(document.fonts.load(spec).catch(() => []));
      }
    }
    bundledPreloadPromise = Promise.all(loads).then(() => {});
  }
  return bundledPreloadPromise;
}
