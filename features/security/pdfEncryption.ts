export interface EncryptionOptions {
  userPassword: string;
  ownerPassword?: string;
  allowPrinting?: boolean;
  allowCopying?: boolean;
  allowModifying?: boolean;
  allowAnnotating?: boolean;
  allowFillingForms?: boolean;
}

async function getCantooPdfDocument(): Promise<any> {
  const isNode =
    typeof process !== "undefined" &&
    Boolean(process?.versions?.node);
  if (isNode) {
    const { createRequire } = await import(/* @vite-ignore */ "node:module");
    const req = createRequire(import.meta.url);
    return req("@cantoo/pdf-lib").PDFDocument;
  }
  const mod = await import("@cantoo/pdf-lib");
  return mod.PDFDocument;
}

/**
 * Standard PDF ISO 32000 AES-256 Encryption using @cantoo/pdf-lib.
 * Compatible with Adobe Acrobat, Google Chrome, PDF.js, Preview, and qpdf.
 */
export async function encryptPdfWithPassword(
  pdfBytes: Uint8Array,
  password: string,
  options?: Partial<EncryptionOptions>
): Promise<Uint8Array> {
  if (!password) {
    throw new Error("Parola boş olamaz.");
  }

  const CantooPDFDocument = await getCantooPdfDocument();
  const doc = await CantooPDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const hasRestrictions =
    options?.allowPrinting === false ||
    !options?.allowModifying ||
    !options?.allowCopying ||
    !options?.allowAnnotating ||
    options?.allowFillingForms === false;
  const randomOwnerBytes = hasRestrictions && typeof crypto !== "undefined" && crypto.getRandomValues
    ? Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("")
    : "";
  const ownerPassword = options?.ownerPassword || (hasRestrictions && randomOwnerBytes ? randomOwnerBytes : password);

  await doc.encrypt({
    userPassword: password,
    ownerPassword,
    permissions: {
      printing: options?.allowPrinting !== false ? "highResolution" : false,
      modifying: options?.allowModifying ?? false,
      copying: options?.allowCopying ?? false,
      annotating: options?.allowAnnotating ?? false,
      fillingForms: options?.allowFillingForms !== false,
      contentAccessibility: options?.allowCopying !== false,
      documentAssembly: options?.allowModifying ?? false,
    },
  });

  const saved = await doc.save();
  return saved instanceof Uint8Array ? saved : new Uint8Array(saved);
}

/**
 * Checks if a PDF byte array is an encrypted PDF document.
 */
export function isEncryptedPdf(bytes: Uint8Array): boolean {
  if (!bytes || bytes.byteLength < 32) return false;
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 1024));
  if (!head.includes("%PDF")) return false;

  const text = new TextDecoder("latin1").decode(bytes);
  return /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(text);
}

/**
 * Unlocks / decrypts a password-protected PDF using the user's password
 * and returns a standard, unencrypted, clean PDF document.
 */
export async function decryptPdfWithPassword(
  bytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  if (!password) {
    throw new Error("Lütfen belgenin parolasını girin.");
  }

  const CantooPDFDocument = await getCantooPdfDocument();
  try {
    const loadedDoc = await CantooPDFDocument.load(bytes, { password });
    const cleanDoc = await CantooPDFDocument.create();
    const indices = loadedDoc.getPageIndices();
    const copiedPages = await cleanDoc.copyPages(loadedDoc, indices);
    copiedPages.forEach((p: any) => cleanDoc.addPage(p));

    // Preserve basic document metadata
    try {
      const title = loadedDoc.getTitle?.();
      const author = loadedDoc.getAuthor?.();
      const subject = loadedDoc.getSubject?.();
      if (title) cleanDoc.setTitle(title);
      if (author) cleanDoc.setAuthor(author);
      if (subject) cleanDoc.setSubject(subject);
    } catch {}

    const saved = await cleanDoc.save();
    return saved instanceof Uint8Array ? saved : new Uint8Array(saved);
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (/password|incorrect|decrypt|encrypt|wrong/i.test(msg)) {
      throw new Error("Hatalı parola! Lütfen doğru parolayı girin.");
    }
    throw new Error("Belge kilidi açılamadı: " + (msg || "Bilinmeyen hata"));
  }
}

export interface EncryptPdfResult {
  encryptedBytes: Uint8Array;
  algorithm: string;
}

export const encryptPdf = async (
  bytes: Uint8Array,
  opts: { userPassword: string; ownerPassword?: string } & Partial<EncryptionOptions>
): Promise<EncryptPdfResult> => {
  const encryptedBytes = await encryptPdfWithPassword(bytes, opts.userPassword, opts);
  return {
    encryptedBytes,
    algorithm: "AES-256 (ISO 32000-2 / Rev 6)",
  };
};

export const decryptPdf = decryptPdfWithPassword;
