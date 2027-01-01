import {
  PDFDocument,
  PDFName,
  PDFArray,
  PDFDict,
  PDFString,
  PDFHexString,
  PDFNumber,
  rgb,
} from 'pdf-lib';
import forge from 'node-forge';
import { embedUnicodeFontSet, pdfUnicodeString, safePdfDrawText } from '../../lib/pdf-unicode-font.ts';
import type {
  DigitalCertificateInfo,
  SignPdfOptions,
  SignatureVerificationResult,
} from './signatureTypes';

/** Pure Uint8Array <-> binary string helpers (100% browser-safe, zero Node Buffer dependency) */
function bytesToBinaryString(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let out = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  return out;
}

function binaryStringToBytes(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    arr[i] = str.charCodeAt(i) & 0xff;
  }
  return arr;
}

function writeAsciiAt(target: Uint8Array, ascii: string, offset: number): void {
  for (let i = 0; i < ascii.length; i++) {
    target[offset + i] = ascii.charCodeAt(i) & 0xff;
  }
}

function concatUint8(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * Formats a PDF date string (e.g. `D:20261230151016Z` or `D:20261230151016+03'00'`)
 * into a human-readable Turkish timestamp (`30.12.2026 15:10 UTC`).
 */
export function formatPdfSignatureDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const m = trimmed.match(
    /^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(?:\d{2})?(Z|[+-]\d{2}'?\d{2}'?)?$/i
  );
  if (!m) return trimmed;
  const [, yyyy, mm, dd, hh, min, tzRaw] = m;
  let tzLabel = 'UTC';
  if (tzRaw && tzRaw.toUpperCase() !== 'Z') {
    const cleaned = tzRaw.replace(/'/g, '');
    const sign = cleaned[0];
    const tzH = cleaned.slice(1, 3);
    const tzM = cleaned.slice(3, 5) || '00';
    tzLabel = `UTC${sign}${tzH}:${tzM}`;
  }
  return `${dd}.${mm}.${yyyy} ${hh}:${min} ${tzLabel}`;
}

/**
 * Generates a cryptographically secure random password using crypto.getRandomValues
 */
export function generateSecurePassword(length = 16): string {
  const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*';
  let result = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      result += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      result += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return result;
}

/**
 * Generate a local self-signed X.509 certificate and RSA private key
 */
export function generateSelfSignedCertificate(options: {
  commonName: string;
  organization?: string;
  country?: string;
  password?: string;
}): { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey; p12Bytes: Uint8Array; password: string } {
  const pki = forge.pki;
  const keys = pki.rsa.generateKeyPair({ bits: 2048, workers: -1 });

  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01' + Math.floor(Math.random() * 1000000).toString(16);

  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 2);

  const attrs = [
    { name: 'commonName', value: forge.util.encodeUtf8(options.commonName) },
    { name: 'organizationName', value: forge.util.encodeUtf8(options.organization || 'Bireysel Sertifika') },
    { name: 'countryName', value: forge.util.encodeUtf8(options.country || 'TR') },
  ];

  cert.setSubject(attrs);
  cert.setIssuer(attrs);

  // Self-sign with SHA-256
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const password = options.password || generateSecurePassword(16);

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, password, {
    algorithm: '3des',
  });
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12Bytes = binaryStringToBytes(p12Der);

  return { cert, key: keys.privateKey, p12Bytes, password };
}

/**
 * Parse an existing PKCS#12 / PFX certificate file
 */
export function parseP12Certificate(
  p12Bytes: Uint8Array,
  password: string = ''
): { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey; certInfo: DigitalCertificateInfo } {
  const der = bytesToBinaryString(p12Bytes);
  const p12Asn1 = forge.asn1.fromDer(der);
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password);

  let cert: forge.pki.Certificate | null = null;
  let key: forge.pki.rsa.PrivateKey | null = null;

  for (const safeContent of p12.safeContents) {
    for (const safeBag of safeContent.safeBags) {
      if (safeBag.cert && !cert) cert = safeBag.cert;
      if (safeBag.key && !key) key = safeBag.key as forge.pki.rsa.PrivateKey;
    }
  }

  if (!cert || !key) {
    throw new Error('PKCS#12 dosyasından sertifika veya özel anahtar çıkartılamadı.');
  }

  const rawCN = cert.subject.getField('CN')?.value || 'Bilinmeyen İmzalayan';
  const rawOrg = cert.subject.getField('O')?.value || '';
  const rawCountry = cert.subject.getField('C')?.value || '';
  const rawIssuer = cert.issuer.getField('CN')?.value || rawCN;

  let commonName = String(rawCN);
  try { commonName = forge.util.decodeUtf8(commonName); } catch {}

  let organization = rawOrg ? String(rawOrg) : '';
  try { organization = forge.util.decodeUtf8(organization); } catch {}

  let country = rawCountry ? String(rawCountry) : '';
  try { country = forge.util.decodeUtf8(country); } catch {}

  let issuer = String(rawIssuer);
  try { issuer = forge.util.decodeUtf8(issuer); } catch {}

  const certInfo: DigitalCertificateInfo = {
    commonName,
    organization: organization || undefined,
    country: country || undefined,
    validFrom: cert.validity.notBefore.toISOString(),
    validTo: cert.validity.notAfter.toISOString(),
    serialNumber: cert.serialNumber,
    issuer,
  };

  return { cert, key, certInfo };
}

/**
 * Sign a PDF document using detached CMS / PKCS#7 (ISO 32000-1 Adobe.PPKLite)
 * 100% browser-safe and full Unicode/Turkish visual stamp support.
 */
export async function signPdf(
  pdfBytes: Uint8Array,
  options: SignPdfOptions
): Promise<Uint8Array> {
  let cert: forge.pki.Certificate;
  let key: forge.pki.rsa.PrivateKey;
  let signerName = 'Onaylayan';

  if (options.p12Bytes) {
    const parsed = parseP12Certificate(options.p12Bytes, options.p12Password || '');
    cert = parsed.cert;
    key = parsed.key;
    signerName = parsed.certInfo.commonName;
  } else if (options.selfSigned) {
    const gen = generateSelfSignedCertificate(options.selfSigned);
    cert = gen.cert;
    key = gen.key;
    signerName = options.selfSigned.commonName;
  } else {
    throw new Error('İmzalama için PKCS#12 sertifikası veya imzalayan bilgisi gereklidir.');
  }

  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const now = new Date();
  const pageCount = Math.max(1, doc.getPageCount());
  const targetPageIdx = options.visual?.showVisual
    ? Math.min(Math.max(0, options.visual.pageIndex || 0), pageCount - 1)
    : 0;
  const targetPage = doc.getPage(targetPageIdx);

  // Draw visual signature box with native Unicode TTF font (Turkish-safe!)
  if (options.visual?.showVisual) {
    const fonts = await embedUnicodeFontSet(doc, true);
    const { x, y, width, height } = options.visual;

    targetPage.drawRectangle({
      x,
      y,
      width,
      height,
      borderWidth: 1.5,
      borderColor: rgb(0.12, 0.45, 0.85),
      color: rgb(0.96, 0.98, 1.0),
    });

    targetPage.drawText(safePdfDrawText('DİJİTAL İMZA İLE TASDİKLENMİŞTİR', fonts.isUnicode), {
      x: x + 12,
      y: y + height - 20,
      size: 9.5,
      font: fonts.bold,
      color: rgb(0.1, 0.3, 0.7),
    });

    targetPage.drawText(safePdfDrawText(`İmzalayan: ${signerName}`, fonts.isUnicode), {
      x: x + 12,
      y: y + height - 36,
      size: 9,
      font: fonts.regular,
      color: rgb(0.15, 0.15, 0.15),
    });

    if (options.reason) {
      targetPage.drawText(safePdfDrawText(`Sebep: ${options.reason}`, fonts.isUnicode), {
        x: x + 12,
        y: y + height - 50,
        size: 8,
        font: fonts.regular,
        color: rgb(0.35, 0.35, 0.35),
      });
    }

    const dateStr = now.toLocaleDateString('tr-TR') + ' ' + now.toLocaleTimeString('tr-TR');
    targetPage.drawText(safePdfDrawText(`Tarih: ${dateStr} (ISO 32000)`, fonts.isUnicode), {
      x: x + 12,
      y: y + 10,
      size: 8,
      font: fonts.regular,
      color: rgb(0.45, 0.45, 0.45),
    });
  }

  // ISO 32000-1 Signature Value Dictionary (/Type /Sig)
  // 8192 hex chars = 4 KB capacity for larger cert chains
  const placeholderHexLen = 8192;
  const placeholderHex = '0'.repeat(placeholderHexLen);

  const brArr = doc.context.obj([
    PDFNumber.of(1000000000),
    PDFNumber.of(2000000000),
    PDFNumber.of(3000000000),
    PDFNumber.of(4000000000),
  ]);

  const sigDict = doc.context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: brArr,
    Contents: PDFHexString.of(placeholderHex),
    Reason: pdfUnicodeString(options.reason || 'Doküman Aslı Tasdiki'),
    M: PDFString.of(`D:${now.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`),
    Name: pdfUnicodeString(signerName),
    Location: pdfUnicodeString(options.location || 'Türkiye'),
  });

  const sigDictRef = doc.context.register(sigDict);

  // Separate Signature Field Widget Annotation (/Type /Annot, /Subtype /Widget, /FT /Sig, /T, /V)
  const existingAcroForm = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const existingFields = existingAcroForm?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  const sigIndex = (existingFields ? existingFields.size() : 0) + 1;
  const sigFieldName = `Signature_${sigIndex}_${now.getTime().toString(36)}`;

  const widgetRect = options.visual?.showVisual
    ? [
        options.visual.x,
        options.visual.y,
        options.visual.x + options.visual.width,
        options.visual.y + options.visual.height,
      ]
    : [0, 0, 0, 0];

  const sigWidget = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    T: pdfUnicodeString(sigFieldName),
    V: sigDictRef,
    Rect: widgetRect,
    P: targetPage.ref,
    F: 132,
  });

  const sigWidgetRef = doc.context.register(sigWidget);

  // Attach Signature Widget to target page's /Annots array
  const existingAnnots = targetPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (existingAnnots) {
    existingAnnots.push(sigWidgetRef);
  } else {
    targetPage.node.set(PDFName.of('Annots'), doc.context.obj([sigWidgetRef]));
  }

  // Preserve existing AcroForm fields and register valid /FT /Sig field widget in /AcroForm /Fields
  if (existingAcroForm) {
    if (existingFields) {
      existingFields.push(sigWidgetRef);
    } else {
      existingAcroForm.set(PDFName.of('Fields'), doc.context.obj([sigWidgetRef]));
    }
    existingAcroForm.set(PDFName.of('SigFlags'), PDFNumber.of(3));
  } else {
    const acroForm = doc.context.obj({
      Fields: [sigWidgetRef],
      SigFlags: 3,
    });
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(acroForm));
  }

  // Save PDF without object streams so dictionary byte offsets are deterministic
  const savedPdfBytes = await doc.save({ useObjectStreams: false });
  const pdfBuffer = new Uint8Array(savedPdfBytes);
  const pdfString = bytesToBinaryString(pdfBuffer);

  // Locate the placeholder /Contents <0000...>
  const placeholderMarker = `/Contents <${placeholderHex.slice(0, 64)}`;
  const cIndex = pdfString.lastIndexOf(placeholderMarker);
  if (cIndex === -1) throw new Error('/Contents placeholder not found in PDF bytes');

  const hexStartIndex = cIndex + '/Contents <'.length;
  const hexEndIndex = hexStartIndex + placeholderHexLen;
  if (pdfString[hexEndIndex] !== '>') {
    throw new Error('Hex placeholder end marker not found');
  }

  const part1Start = 0;
  const part1Len = hexStartIndex - 1; // up to '<'
  const part2Start = hexEndIndex + 1; // right after '>'
  const part2Len = pdfBuffer.length - part2Start;

  const n0 = String(part1Start).padStart(10, '0');
  const n1 = String(part1Len).padStart(10, '0');
  const n2 = String(part2Start).padStart(10, '0');
  const n3 = String(part2Len).padStart(10, '0');

  const oldRangePattern = '[ 1000000000 2000000000 3000000000 4000000000 ]';
  const newRange = `[ ${n0} ${n1} ${n2} ${n3} ]`;

  const brIndex = pdfString.lastIndexOf(oldRangePattern);
  if (brIndex === -1) throw new Error('ByteRange placeholder pattern not found');

  writeAsciiAt(pdfBuffer, newRange, brIndex);

  const chunk1 = pdfBuffer.subarray(part1Start, part1Start + part1Len);
  const chunk2 = pdfBuffer.subarray(part2Start, part2Start + part2Len);
  const dataToSign = concatUint8(chunk1, chunk2);

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bytesToBinaryString(dataToSign), 'raw');
  p7.addCertificate(cert);
  p7.addSigner({
    key,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
  });
  p7.sign({ detached: true });

  const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const hexSig = forge.util.bytesToHex(der).toUpperCase();

  if (hexSig.length > placeholderHexLen) {
    throw new Error(`İmza boyutu (${hexSig.length}) ayrılan alanı (${placeholderHexLen}) aştı.`);
  }

  const paddedHexSig = hexSig.padEnd(placeholderHexLen, '0');
  writeAsciiAt(pdfBuffer, paddedHexSig, hexStartIndex);

  return pdfBuffer;
}

/**
 * Verify cryptographic PKCS#7 signatures in a PDF document (100% browser-safe)
 */
export async function verifyPdfSignatures(
  pdfBytes: Uint8Array
): Promise<SignatureVerificationResult[]> {
  const pdfBuffer = new Uint8Array(pdfBytes);
  const pdfString = bytesToBinaryString(pdfBuffer);

  const results: SignatureVerificationResult[] = [];

  const brRegex = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  let match: RegExpExecArray | null;

  while ((match = brRegex.exec(pdfString)) !== null) {
    const b0 = parseInt(match[1], 10);
    const b1 = parseInt(match[2], 10);
    const b2 = parseInt(match[3], 10);
    const b3 = parseInt(match[4], 10);

    try {
      if (b0 !== 0 || b1 <= 0 || b2 <= b1 || b3 <= 0 || b2 + b3 > pdfBuffer.length) {
        results.push({
          isSigned: true,
          isValid: false,
          isTampered: true,
          error: 'Geçersiz ByteRange sınırları tespit edildi.',
        });
        continue;
      }

      const chunk1 = pdfBuffer.subarray(b0, b0 + b1);
      const chunk2 = pdfBuffer.subarray(b2, b2 + b3);
      const signedData = concatUint8(chunk1, chunk2);

      const sigSection = pdfString.slice(b1, b2);
      const hexMatch = sigSection.match(/<([0-9A-Fa-f]+)>/);
      if (!hexMatch) {
        results.push({
          isSigned: true,
          isValid: false,
          isTampered: true,
          error: 'İmza içerik verisi (Contents) okunamadı.',
        });
        continue;
      }

      const rawHex = hexMatch[1];
      const derBytes = forge.util.hexToBytes(rawHex);

      const p7Asn1 = (forge.asn1.fromDer as any)(derBytes, { parseAllBytes: false });
      const p7 = forge.pkcs7.messageFromAsn1(p7Asn1) as any;

      if (!p7.certificates || p7.certificates.length === 0) {
        results.push({
          isSigned: true,
          isValid: false,
          isTampered: true,
          error: 'İmzada geçerli bir X.509 sertifikası bulunamadı.',
        });
        continue;
      }

      const cert = p7.certificates[0];
      let cn = String(cert.subject.getField('CN')?.value || 'Bilinmeyen İmzalayan');
      try { cn = forge.util.decodeUtf8(cn); } catch {}
      let org = String(cert.subject.getField('O')?.value || '');
      try { org = forge.util.decodeUtf8(org); } catch {}
      let issuer = String(cert.issuer.getField('CN')?.value || cn);
      try { issuer = forge.util.decodeUtf8(issuer); } catch {}

      const certInfo: DigitalCertificateInfo = {
        commonName: cn,
        organization: org || undefined,
        validFrom: cert.validity.notBefore.toISOString(),
        validTo: cert.validity.notAfter.toISOString(),
        serialNumber: cert.serialNumber,
        issuer,
      };

      const md = forge.md.sha256.create();
      md.update(bytesToBinaryString(signedData), 'raw');

      let isValid = false;
      let isTampered = true;

      try {
        isValid = cert.publicKey.verify(md.digest().bytes(), p7.rawCapture.signature);
        isTampered = !isValid;
      } catch {
        isValid = false;
        isTampered = true;
      }

      // Inspect surrounding signature dictionary window (isolated to the enclosing << ... >> dict)
      const beforeChunk = pdfString.slice(Math.max(0, b1 - 1000), b1);
      const afterChunk = pdfString.slice(b2, Math.min(pdfString.length, b2 + 1000));
      const dictStart = beforeChunk.lastIndexOf('<<');
      const dictEnd = afterChunk.indexOf('>>');
      const dictWindow =
        (dictStart !== -1 ? beforeChunk.slice(dictStart) : beforeChunk) +
        ' ' +
        (dictEnd !== -1 ? afterChunk.slice(0, dictEnd + 2) : afterChunk);

      const decodeSigField = (win: string, key: string): string | undefined => {
        const hexRe = new RegExp(`\\/${key}\\s*<([0-9A-Fa-f]+)>`);
        const hm = win.match(hexRe);
        if (hm) {
          try {
            return PDFHexString.of(hm[1]).decodeText();
          } catch {}
        }
        const litRe = new RegExp(`\\/${key}\\s*\\(([^)]+)\\)`);
        const lm = win.match(litRe);
        return lm ? lm[1] : undefined;
      };

      const parsedName = decodeSigField(dictWindow, 'Name');
      const parsedReason = decodeSigField(dictWindow, 'Reason');
      const parsedLocation = decodeSigField(dictWindow, 'Location');
      const parsedTime = formatPdfSignatureDate(decodeSigField(dictWindow, 'M'));

      results.push({
        isSigned: true,
        isValid,
        isTampered,
        signerName: parsedName || cn,
        reason: parsedReason,
        location: parsedLocation,
        signingTime: parsedTime,
        certificate: certInfo,
        byteRange: [b0, b1, b2, b3],
      });
    } catch (err: any) {
      results.push({
        isSigned: true,
        isValid: false,
        isTampered: true,
        error: 'İmza doğrulanırken hata oluştu: ' + (err.message || String(err)),
      });
    }
  }

  return results;
}
