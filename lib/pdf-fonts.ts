export const PDF_FONTS = [
  { value: "sans", label: "Liberation Sans (Helvetica/Arial)", family: "Forma Sans", file: "LiberationSans-Regular.ttf" },
  { value: "roboto", label: "Roboto", family: "Forma Roboto", file: "Roboto-Regular.ttf" },
  { value: "serif", label: "Lora", family: "Forma Lora", file: "Lora-Regular.ttf" },
  { value: "courier", label: "Courier (Daktilo / Monospace)", family: "'Courier New', Courier, monospace", file: "Courier" },
] as const;
export type PdfFont = typeof PDF_FONTS[number]["value"];
export function pdfFont(id?: string) { return PDF_FONTS.find(font => font.value === id) || PDF_FONTS[0]; }
export function fontFile(id?: string, bold = false, italic = false) {
  const font = pdfFont(id);
  if (font.value === "courier") {
    return bold ? "CourierNew-Bold.ttf" : "CourierNew-Regular.ttf";
  }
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

/** Classifies a PDF font descriptor / family name into one of the editor's four font categories. */
export function classifyPdfFontFamily(name?: string): PdfFont {
  const raw = (name || "").replace(/^\//, "").replace(/^[A-Z]{6}\+/, "");
  if (!raw) return "sans";
  if (/(?:courier|couriernew|consolas|monaco|menlo|firacode|liberationmono|dejavusansmono|sourcecodepro|robotomono|monospace|\bmono\b)/i.test(raw)) {
    return "courier";
  }
  if (/roboto/i.test(raw)) {
    return "roboto";
  }
  const strippedSans = raw.replace(/sans[-_]?serif/gi, "");
  if (/(?:times|georgia|garamond|minion|cambria|palatino|bookantiqua|century|baskerville|didot|bodoni|calisto|liberationserif|dejavuserif|freeserif|ptserif|notoserif|sourceserif|merriweather|tinos|lora|\bserif\b)/i.test(strippedSans)) {
    return "serif";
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
      parts.push(`"${clean.replace(/"/g, "")}"`);
      if (/times/i.test(clean)) parts.push('"Times New Roman"', "Times");
      if (/arial/i.test(clean)) parts.push("Arial");
      if (/helvetica/i.test(clean)) parts.push("Helvetica", "Arial");
      if (/courier/i.test(clean)) parts.push('"Courier New"', "Courier");
    }
  }
  parts.push(baseStack);
  return Array.from(new Set(parts)).join(", ");
}
