import { PDFDocument, PDFName, PDFDict, PDFHexString, PDFTextField } from "pdf-lib";
import { isEncryptedPdf } from "./pdfEncryption.ts";

export interface PdfMetadata {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  producer?: string;
  creator?: string;
  creationDate?: Date;
  modificationDate?: Date;
  hasXmp?: boolean;
  hasJavaScript?: boolean;
  hasEmbeddedFiles?: boolean;
  pageCount?: number;
  fileSizeBytes?: number;
  firstPageSizePt?: { width: number; height: number };
  firstPageSizeMm?: { width: number; height: number };
  isEncrypted?: boolean;
  pdfVersion?: string;
}

/**
 * Reads comprehensive metadata, geometry, and embedded features from a PDFDocument.
 */
export async function getPdfMetadata(pdfBytes: Uint8Array): Promise<PdfMetadata> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
  const catalog = pdfDoc.catalog;

  const hasXmp = catalog.has(PDFName.of("Metadata"));
  const namesDict = catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  const hasJavaScript =
    catalog.has(PDFName.of("OpenAction")) ||
    catalog.has(PDFName.of("AA")) ||
    (namesDict ? namesDict.has(PDFName.of("JavaScript")) : false);
  const hasEmbeddedFiles =
    (namesDict ? namesDict.has(PDFName.of("EmbeddedFiles")) : false) ||
    catalog.has(PDFName.of("EmbeddedFiles"));

  const pageCount = pdfDoc.getPageCount();
  let firstPageSizePt: { width: number; height: number } | undefined;
  let firstPageSizeMm: { width: number; height: number } | undefined;
  if (pageCount > 0) {
    const { width, height } = pdfDoc.getPage(0).getSize();
    firstPageSizePt = { width: Math.round(width * 10) / 10, height: Math.round(height * 10) / 10 };
    firstPageSizeMm = {
      width: Math.round((width / 72) * 25.4),
      height: Math.round((height / 72) * 25.4),
    };
  }

  const head = new TextDecoder("latin1").decode(pdfBytes.slice(0, 32));
  const verMatch = head.match(/%PDF-(\d+\.\d+)/);

  const rawKeywords = pdfDoc.getKeywords();
  const keywords = rawKeywords
    ? (rawKeywords.includes(",") || rawKeywords.includes(";")
        ? rawKeywords.split(/[,;]+/)
        : rawKeywords.split(/\s+/))
        .map((k) => k.trim())
        .filter(Boolean)
    : [];

  return {
    title: pdfDoc.getTitle() || undefined,
    author: pdfDoc.getAuthor() || undefined,
    subject: pdfDoc.getSubject() || undefined,
    keywords,
    producer: pdfDoc.getProducer() || undefined,
    creator: pdfDoc.getCreator() || undefined,
    creationDate: pdfDoc.getCreationDate(),
    modificationDate: pdfDoc.getModificationDate(),
    hasXmp,
    hasJavaScript,
    hasEmbeddedFiles,
    pageCount,
    fileSizeBytes: pdfBytes.byteLength,
    firstPageSizePt,
    firstPageSizeMm,
    isEncrypted: isEncryptedPdf(pdfBytes),
    pdfVersion: verMatch ? verMatch[1] : "1.7",
  };
}

export interface UpdateMetadataFields {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  creator?: string;
}

/**
 * Updates PDF Document Properties (Title, Author, Subject, Keywords, Creator).
 */
export async function updatePdfMetadata(
  pdfBytes: Uint8Array,
  fields: UpdateMetadataFields
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  if (fields.title !== undefined) pdfDoc.setTitle(fields.title);
  if (fields.author !== undefined) pdfDoc.setAuthor(fields.author);
  if (fields.subject !== undefined) pdfDoc.setSubject(fields.subject);
  if (fields.keywords !== undefined) {
    const cleanKeywords = fields.keywords.map((k) => k.trim()).filter(Boolean);
    pdfDoc.setKeywords(cleanKeywords);
    const infoRef = pdfDoc.context.trailerInfo.Info;
    const info = infoRef ? pdfDoc.context.lookupMaybe(infoRef, PDFDict) : undefined;
    if (info) {
      if (cleanKeywords.length > 0) {
        info.set(PDFName.of("Keywords"), PDFHexString.fromText(cleanKeywords.join(", ")));
      } else {
        info.delete(PDFName.of("Keywords"));
      }
    }
  }
  if (fields.creator !== undefined) pdfDoc.setCreator(fields.creator);
  pdfDoc.setModificationDate(new Date());
  return await pdfDoc.save();
}

export interface SanitizeOptions {
  clearAll?: boolean;
  title?: boolean;
  author?: boolean;
  subject?: boolean;
  keywords?: boolean;
  producer?: boolean;
  creator?: boolean;
  dates?: boolean;
  xmp?: boolean;
  javascript?: boolean;
  embeddedFiles?: boolean;
  formValues?: boolean;
}

/**
 * Strips all metadata or selected fields cleanly from the PDF trailer Info dict, XMP, JS, and attachments.
 */
export async function sanitizePdfMetadata(
  pdfBytes: Uint8Array,
  options: SanitizeOptions = { clearAll: true }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
  const clearAll = options.clearAll ?? false;

  if (clearAll || options.title) pdfDoc.setTitle("");
  if (clearAll || options.author) pdfDoc.setAuthor("");
  if (clearAll || options.subject) pdfDoc.setSubject("");
  if (clearAll || options.keywords) pdfDoc.setKeywords([]);
  if (clearAll || options.producer) pdfDoc.setProducer("");
  if (clearAll || options.creator) pdfDoc.setCreator("");

  // Explicitly delete Info dictionary entries via trailerInfo.Info (NOT PDFName lookup!)
  try {
    const infoRef = pdfDoc.context.trailerInfo.Info;
    const info = infoRef ? pdfDoc.context.lookupMaybe(infoRef, PDFDict) : undefined;
    if (info) {
      if (clearAll || options.producer) info.delete(PDFName.of("Producer"));
      if (clearAll || options.creator) info.delete(PDFName.of("Creator"));
      if (clearAll || options.title) info.delete(PDFName.of("Title"));
      if (clearAll || options.author) info.delete(PDFName.of("Author"));
      if (clearAll || options.subject) info.delete(PDFName.of("Subject"));
      if (clearAll || options.keywords) info.delete(PDFName.of("Keywords"));
      if (clearAll || options.dates) {
        info.delete(PDFName.of("CreationDate"));
        info.delete(PDFName.of("ModDate"));
      }
    }
  } catch {}

  // Clear XMP metadata
  if (clearAll || options.xmp) {
    try {
      pdfDoc.catalog.delete(PDFName.of("Metadata"));
    } catch {}
  }

  // Clear JavaScript and interactive actions
  if (clearAll || options.javascript) {
    try {
      pdfDoc.catalog.delete(PDFName.of("OpenAction"));
      pdfDoc.catalog.delete(PDFName.of("AA"));
      const names = pdfDoc.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
      if (names) {
        names.delete(PDFName.of("JavaScript"));
      }
    } catch {}
  }

  // Clear Embedded Files
  if (clearAll || options.embeddedFiles) {
    try {
      pdfDoc.catalog.delete(PDFName.of("EmbeddedFiles"));
      const names = pdfDoc.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
      if (names) {
        names.delete(PDFName.of("EmbeddedFiles"));
      }
    } catch {}
  }

  // Clear Form Field Values (minification-safe instanceof check)
  if (clearAll || options.formValues) {
    try {
      const form = pdfDoc.getForm();
      const fields = form.getFields();
      for (const field of fields) {
        if (field instanceof PDFTextField) {
          field.setText("");
        }
      }
    } catch {}
  }

  const bytes = await pdfDoc.save();
  (bytes as any).sanitizedBytes = bytes;
  return bytes;
}

export const inspectPdfMetadata = getPdfMetadata;
