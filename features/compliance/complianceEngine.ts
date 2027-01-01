import {
  PDFDocument,
  PDFName,
  PDFString,
  PDFHexString,
  PDFArray,
  PDFBool,
  PDFDict,
  PDFNumber,
  PDFRawStream,
  PDFSignature,
} from 'pdf-lib';
import { pdfUnicodeString } from '../../lib/pdf-unicode-font.ts';
import type {
  PdfAConversionOptions,
  AccessibilityReport,
  AccessibilityIssue,
  AccessibilityFixOptions,
} from './complianceTypes';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeAscii(buf: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    buf[offset + i] = text.charCodeAt(i) & 0xff;
  }
}

/**
 * Builds a valid minimal ICC v2.1 sRGB IEC61966-2.1 display profile (RGB -> XYZ D50)
 * suitable for PDF/A-2b `/OutputIntents` -> `/DestOutputProfile` (`/N 3`).
 */
function buildMinimalSrgbIccProfile(): Uint8Array {
  const descAscii = 'sRGB IEC61966-2.1';
  const descData = new Uint8Array(108);
  const descView = new DataView(descData.buffer);
  writeAscii(descData, 0, 'desc');
  descView.setUint32(8, descAscii.length + 1, false);
  writeAscii(descData, 12, descAscii);

  const cprtAscii = 'Public Domain';
  const cprtSize = 8 + cprtAscii.length + 1;
  const cprtPadded = (cprtSize + 3) & ~3;
  const cprtData = new Uint8Array(cprtPadded);
  writeAscii(cprtData, 0, 'text');
  writeAscii(cprtData, 8, cprtAscii);

  const makeXyzTag = (x: number, y: number, z: number): Uint8Array => {
    const tag = new Uint8Array(20);
    const dv = new DataView(tag.buffer);
    writeAscii(tag, 0, 'XYZ ');
    dv.setInt32(8, Math.round(x * 65536), false);
    dv.setInt32(12, Math.round(y * 65536), false);
    dv.setInt32(16, Math.round(z * 65536), false);
    return tag;
  };

  // Standard D50 white point and D50-adapted sRGB primaries
  const wtptData = makeXyzTag(0.9642, 1.0, 0.8249);
  const rXyzData = makeXyzTag(0.43607, 0.22249, 0.01392);
  const gXyzData = makeXyzTag(0.38515, 0.71687, 0.09708);
  const bXyzData = makeXyzTag(0.14307, 0.06061, 0.7141);

  // 256-entry exact IEC 61966-2-1 sRGB transfer curve shared by rTRC, gTRC, bTRC
  const curveCount = 256;
  const trcData = new Uint8Array(12 + curveCount * 2);
  const trcView = new DataView(trcData.buffer);
  writeAscii(trcData, 0, 'curv');
  trcView.setUint32(8, curveCount, false);
  for (let i = 0; i < curveCount; i++) {
    const x = i / (curveCount - 1);
    const y = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    trcView.setUint16(12 + i * 2, Math.min(65535, Math.max(0, Math.round(y * 65535))), false);
  }

  const tagCount = 9;
  const dataStart = 128 + 4 + tagCount * 12; // 240 (4-byte aligned)

  const uniqueBlocks: { key: string; bytes: Uint8Array; logicalSize: number }[] = [
    { key: 'desc', bytes: descData, logicalSize: descData.length },
    { key: 'cprt', bytes: cprtData, logicalSize: cprtSize },
    { key: 'wtpt', bytes: wtptData, logicalSize: wtptData.length },
    { key: 'rXYZ', bytes: rXyzData, logicalSize: rXyzData.length },
    { key: 'gXYZ', bytes: gXyzData, logicalSize: gXyzData.length },
    { key: 'bXYZ', bytes: bXyzData, logicalSize: bXyzData.length },
    { key: 'trc', bytes: trcData, logicalSize: trcData.length },
  ];

  const offsets = new Map<string, { offset: number; size: number }>();
  let cursor = dataStart;
  for (const b of uniqueBlocks) {
    offsets.set(b.key, { offset: cursor, size: b.logicalSize });
    cursor += b.bytes.length;
  }

  const totalSize = cursor;
  const profile = new Uint8Array(totalSize);
  const view = new DataView(profile.buffer);

  // 128-byte ICC v2.1 header
  view.setUint32(0, totalSize, false);
  view.setUint32(8, 0x02100000, false); // Version 2.1.0
  writeAscii(profile, 12, 'mntr'); // Display device profile
  writeAscii(profile, 16, 'RGB '); // Data color space
  writeAscii(profile, 20, 'XYZ '); // PCS
  view.setUint16(24, 2026, false);
  view.setUint16(26, 1, false);
  view.setUint16(28, 1, false);
  writeAscii(profile, 36, 'acsp'); // Mandatory ICC magic signature
  // D50 illuminant
  view.setInt32(68, Math.round(0.9642 * 65536), false);
  view.setInt32(72, Math.round(1.0 * 65536), false);
  view.setInt32(76, Math.round(0.8249 * 65536), false);

  // Tag table
  view.setUint32(128, tagCount, false);
  const tagEntries: Array<[string, string]> = [
    ['desc', 'desc'],
    ['cprt', 'cprt'],
    ['wtpt', 'wtpt'],
    ['rXYZ', 'rXYZ'],
    ['gXYZ', 'gXYZ'],
    ['bXYZ', 'bXYZ'],
    ['rTRC', 'trc'],
    ['gTRC', 'trc'],
    ['bTRC', 'trc'],
  ];

  tagEntries.forEach(([sig, blockKey], idx) => {
    const entryOffset = 132 + idx * 12;
    const meta = offsets.get(blockKey)!;
    writeAscii(profile, entryOffset, sig);
    view.setUint32(entryOffset + 4, meta.offset, false);
    view.setUint32(entryOffset + 8, meta.size, false);
  });

  // Tag payloads
  for (const b of uniqueBlocks) {
    const meta = offsets.get(b.key)!;
    profile.set(b.bytes, meta.offset);
  }

  return profile;
}

function ensureDisplayDocTitle(doc: PDFDocument): void {
  const existingVP = doc.catalog.lookupMaybe(PDFName.of('ViewerPreferences'), PDFDict);
  if (existingVP) {
    existingVP.set(PDFName.of('DisplayDocTitle'), PDFBool.True);
  } else {
    const vp = doc.context.obj({ DisplayDocTitle: true });
    doc.catalog.set(PDFName.of('ViewerPreferences'), vp);
  }
}

function countImageXObjectsInResources(
  doc: PDFDocument,
  resources: PDFDict | undefined,
  visited: Set<unknown>
): number {
  if (!resources) return 0;
  const xObjDict = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xObjDict) return 0;

  let count = 0;
  for (const [, rawVal] of xObjDict.entries()) {
    const resolved = doc.context.lookup(rawVal);
    if (!resolved || visited.has(resolved)) continue;
    visited.add(resolved);

    const dict =
      resolved instanceof PDFDict
        ? resolved
        : (resolved as { dict?: PDFDict }).dict;
    if (!dict || typeof dict.get !== 'function') continue;

    const subtype = dict.get(PDFName.of('Subtype'));
    const subtypeStr = subtype?.toString();
    if (subtypeStr === '/Image') {
      count++;
    } else if (subtypeStr === '/Form') {
      const formRes = dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
      count += countImageXObjectsInResources(doc, formRes, visited);
    }
  }
  return count;
}

function hasAltTextInStructTree(doc: PDFDocument, structTree: PDFDict): boolean {
  const queue: unknown[] = [structTree];
  const visited = new Set<unknown>();
  let steps = 0;
  const MAX_STEPS = 2000;

  while (queue.length > 0 && steps < MAX_STEPS) {
    const node = queue.shift();
    if (!node) continue;
    const resolved = doc.context.lookup(node as any);
    if (!resolved || visited.has(resolved)) continue;
    visited.add(resolved);
    steps++;

    if (resolved instanceof PDFDict) {
      const alt = resolved.get(PDFName.of('Alt'));
      if (alt instanceof PDFString || alt instanceof PDFHexString) {
        try {
          if (alt.decodeText().trim().length > 0) return true;
        } catch {}
      }
      const kids = resolved.get(PDFName.of('K'));
      if (kids) {
        const resolvedKids = doc.context.lookup(kids);
        if (resolvedKids instanceof PDFArray) {
          for (let i = 0; i < resolvedKids.size(); i++) {
            queue.push(resolvedKids.get(i));
          }
        } else if (resolvedKids instanceof PDFDict) {
          queue.push(resolvedKids);
        }
      }
    } else if (resolved instanceof PDFArray) {
      for (let i = 0; i < resolved.size(); i++) {
        queue.push(resolved.get(i));
      }
    }
  }

  return false;
}

/**
 * 1. Prepare PDF for PDF/A-2b (ISO 19005-2 Archival Standard)
 * Embeds a valid sRGB ICC output profile stream (`/DestOutputProfile`, `/N 3`),
 * XMP `pdfaid:part=2` / `conformance=B` metadata, `/Lang`, `/ViewerPreferences`,
 * and strips prohibited interactive JavaScript / OpenAction entries.
 * Does NOT fabricate `/MarkInfo /Marked true` without an actual `/StructTreeRoot`.
 */
export async function convertToPdfA2b(
  pdfBytes: Uint8Array,
  options?: PdfAConversionOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
  const now = new Date();
  const title = options?.title || doc.getTitle() || 'Forma Arşiv Dokümanı';
  const lang = options?.language || 'tr-TR';
  const author = options?.author || doc.getAuthor() || 'Forma Belge Atölyesi';

  // 1. Remove prohibited JavaScript & interactive launch actions
  if (doc.catalog.has(PDFName.of('JavaScript'))) {
    doc.catalog.delete(PDFName.of('JavaScript'));
  }
  const namesDict = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  if (namesDict && namesDict.has(PDFName.of('JavaScript'))) {
    namesDict.delete(PDFName.of('JavaScript'));
  }
  if (doc.catalog.has(PDFName.of('OpenAction'))) {
    doc.catalog.delete(PDFName.of('OpenAction'));
  }
  if (doc.catalog.has(PDFName.of('AA'))) {
    doc.catalog.delete(PDFName.of('AA'));
  }

  // 2. Set Metadata Title, Author, Producer, Language, and ViewerPreferences
  const createDate = doc.getCreationDate() || now;
  doc.setTitle(title);
  doc.setAuthor(author);
  doc.setProducer('Forma PDF/A Archival Engine');
  doc.setCreationDate(createDate);
  doc.setModificationDate(now);
  doc.catalog.set(PDFName.of('Lang'), PDFString.of(lang));
  ensureDisplayDocTitle(doc);

  // 3. Embed genuine sRGB IEC61966-2.1 ICC Profile stream (/N 3) as /DestOutputProfile
  const iccBytes = buildMinimalSrgbIccProfile();
  const iccDict = doc.context.obj({
    N: PDFNumber.of(3),
    Alternate: PDFName.of('DeviceRGB'),
    Length: PDFNumber.of(iccBytes.length),
  });
  const iccStream = PDFRawStream.of(iccDict, iccBytes);
  const iccStreamRef = doc.context.register(iccStream);

  const outputIntent = doc.context.obj({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
    RegistryName: PDFString.of('http://www.color.org'),
    Info: PDFString.of('sRGB IEC61966-2.1'),
    DestOutputProfile: iccStreamRef,
  });
  const outputIntentRef = doc.context.register(outputIntent);
  doc.catalog.set(PDFName.of('OutputIntents'), doc.context.obj([outputIntentRef]));

  // 4. Generate and embed PDF/A-2b XMP Metadata Stream
  const xmpXml = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
      <pdfaid:part>2</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:format>application/pdf</dc:format>
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li></rdf:Alt></dc:title>
      <dc:creator><rdf:Seq><rdf:li>${escapeXml(author)}</rdf:li></rdf:Seq></dc:creator>
      <dc:language><rdf:Bag><rdf:li>${escapeXml(lang)}</rdf:li></rdf:Bag></dc:language>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <xmp:CreateDate>${createDate.toISOString()}</xmp:CreateDate>
      <xmp:ModifyDate>${now.toISOString()}</xmp:ModifyDate>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <pdf:Producer>Forma PDF/A Archival Engine</pdf:Producer>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const xmpBytes = new TextEncoder().encode(xmpXml);
  const metadataStream = doc.context.stream(xmpBytes, {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  const metadataStreamRef = doc.context.register(metadataStream);
  doc.catalog.set(PDFName.of('Metadata'), metadataStreamRef);

  return await doc.save({ useObjectStreams: false });
}

/**
 * 2. Audit Accessibility (WCAG 2.1 AA / PDF/UA-1)
 */
export async function auditAccessibility(
  pdfBytes: Uint8Array
): Promise<AccessibilityReport> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
  const issues: AccessibilityIssue[] = [];
  let score = 100;

  // Rule 1: Document Title (WCAG 2.4.2)
  const title = doc.getTitle();
  const hasTitle = Boolean(title && title.trim().length > 0);
  if (!hasTitle) {
    issues.push({
      id: 'title-missing',
      rule: 'WCAG 2.4.2 (Belge Başlığı)',
      description: 'Belgenin standart bir meta veri başlığı (/Title) bulunmuyor.',
      severity: 'error',
      element: 'Document Catalog / Metadata',
      fixRecommendation: 'Belgeye açıklayıcı bir başlık ekleyin.',
    });
    score -= 20;
  }

  // Rule 1b: DisplayDocTitle ViewerPreference (PDF/UA-1 / WCAG 2.4.2)
  const viewerPrefs = doc.catalog.lookupMaybe(PDFName.of('ViewerPreferences'), PDFDict);
  const displayDocTitle = viewerPrefs?.get(PDFName.of('DisplayDocTitle'));
  const hasDisplayDocTitle = displayDocTitle === PDFBool.True;
  if (!hasDisplayDocTitle) {
    issues.push({
      id: 'display-doc-title-missing',
      rule: 'PDF/UA-1 (Başlık Gösterimi / DisplayDocTitle)',
      description: 'PDF görüntüleyicilere dosya adı yerine belge başlığını göstermesi bildirilmemiş (/ViewerPreferences /DisplayDocTitle).',
      severity: 'warning',
      element: 'Document Catalog / ViewerPreferences',
      fixRecommendation: 'Otomatik Düzelt ile /DisplayDocTitle değerini etkinleştirin.',
    });
    score -= 5;
  }

  // Rule 2: Document Language (WCAG 3.1.1)
  const langObj = doc.catalog.get(PDFName.of('Lang'));
  const hasLanguage = Boolean(langObj);
  if (!hasLanguage) {
    issues.push({
      id: 'lang-missing',
      rule: 'WCAG 3.1.1 (Belge Dili)',
      description: 'Ekran okuyucuların doğru telaffuz yapabilmesi için belge dili (/Lang) tanımlanmamış.',
      severity: 'error',
      element: 'Document Catalog / Lang',
      fixRecommendation: 'Belge dilini (örn. tr-TR) olarak ayarlayın.',
    });
    score -= 20;
  }

  // Rule 3: Tagged PDF Structure (PDF/UA-1 / WCAG 1.3.1)
  // Strictly requires an actual /StructTreeRoot dictionary in Catalog;
  // /MarkInfo << /Marked true >> alone NEVER satisfies tagging!
  const structTreeRef = doc.catalog.get(PDFName.of('StructTreeRoot'));
  const structTreeObj = structTreeRef ? doc.context.lookup(structTreeRef) : undefined;
  const isTagged = Boolean(structTreeObj && structTreeObj instanceof PDFDict);

  if (!isTagged) {
    issues.push({
      id: 'tags-missing',
      rule: 'PDF/UA-1 (Etiketli Yapı / StructTreeRoot)',
      description:
        'Belge mantıksal okuma sırasını tanımlayan gerçek bir yapı ağacı (/StructTreeRoot) içermiyor. Salt /MarkInfo bayrağı etiketleme yerine geçmez.',
      severity: 'error',
      element: 'Document Catalog / StructTreeRoot',
      fixRecommendation:
        'Belgeyi kaynak düzenleyicide (Word/InDesign/Acrobat) gerçek etiketli yapı (/StructTreeRoot) ile dışa aktarın.',
    });
    score -= 25;
  }

  // Rule 4: Images and Alternative Text (WCAG 1.1.1)
  // Count ONLY /XObject resources whose /Subtype is /Image (never Form XObjects!)
  let imageCount = 0;
  const visitedXObjects = new Set<unknown>();
  const pageCount = doc.getPageCount();

  for (let i = 0; i < pageCount; i++) {
    const page = doc.getPage(i);
    const resources = page.node.Resources();
    imageCount += countImageXObjectsInResources(doc, resources, visitedXObjects);
  }

  let hasAltTextOnImages = true;
  if (imageCount > 0) {
    const altFound = isTagged && structTreeObj instanceof PDFDict
      ? hasAltTextInStructTree(doc, structTreeObj)
      : false;

    if (!altFound) {
      hasAltTextOnImages = false;
      issues.push({
        id: 'alt-missing',
        rule: 'WCAG 1.1.1 (Görsel Alternatif Metinleri)',
        description: `Belgede ${imageCount} adet görsel (/Subtype /Image) tespit edildi fakat yapı ağacında ekran okuyucular için /Alt açıklaması doğrulanamadı.`,
        severity: 'warning',
        element: 'Page Resources / Image XObject',
        fixRecommendation: 'Etiketli yapı içindeki görsel öğelerine betimleyici /Alt metinleri ekleyin.',
      });
      score -= 15;
    }
  }

  // Rule 5: Form Fields Labels & Tooltips (WCAG 3.3.2)
  let hasFormFieldLabels = true;
  try {
    const form = doc.getForm();
    const fields = form.getFields();
    if (fields.length > 0) {
      let missingTooltipCount = 0;
      for (const field of fields) {
        if (field instanceof PDFSignature) continue;
        const tu = field.acroField.dict.get(PDFName.of('TU'));
        if (!tu) missingTooltipCount++;
      }
      if (missingTooltipCount > 0) {
        hasFormFieldLabels = false;
        issues.push({
          id: 'form-tooltips',
          rule: 'WCAG 3.3.2 (Form Alanı Açıklamaları)',
          description: `${missingTooltipCount} form alanında ekran okuyucu yardımcı ipucu (/TU) bulunmuyor.`,
          severity: 'warning',
          element: 'AcroForm / Fields',
          fixRecommendation: 'Otomatik Düzelt ile form alanlarına yardımcı metin (/TU) ekleyin.',
        });
        score -= 10;
      }
    }
  } catch {
    // Gracefully skip malformed AcroForm dictionaries
  }

  // Clamp score
  score = Math.max(0, Math.min(100, score));

  return {
    score,
    hasTitle,
    hasLanguage,
    isTagged,
    hasAltTextOnImages,
    hasFormFieldLabels,
    issues,
    timestamp: new Date().toISOString(),
  };
}

/**
 * 3. Auto-Fix Accessibility Violations (honest fixes only — never fabricates /MarkInfo /Marked true)
 */
export async function autoFixAccessibility(
  pdfBytes: Uint8Array,
  options?: AccessibilityFixOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });

  // 1. Fix Title
  const curTitle = doc.getTitle();
  if (!curTitle || curTitle.trim().length === 0) {
    doc.setTitle(options?.title || 'Erişilebilir Belge');
  }

  // 2. Fix Language
  const lang = options?.language || 'tr-TR';
  doc.catalog.set(PDFName.of('Lang'), PDFString.of(lang));

  // 3. Fix ViewerPreferences /DisplayDocTitle
  ensureDisplayDocTitle(doc);

  // 4. Fix Form Field Tooltips (/TU) with Unicode support
  try {
    const form = doc.getForm();
    const fields = form.getFields();
    for (const field of fields) {
      if (field instanceof PDFSignature) continue;
      const tu = field.acroField.dict.get(PDFName.of('TU'));
      if (!tu) {
        field.acroField.dict.set(
          PDFName.of('TU'),
          pdfUnicodeString(field.getName() || 'Girdi Alanı')
        );
      }
    }
  } catch {
    // Gracefully skip malformed AcroForm dictionaries
  }

  return await doc.save({ useObjectStreams: false });
}
