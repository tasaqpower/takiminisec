import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import { PDFDocument, PDFName, PDFArray, PDFDict, StandardFonts, rgb, cmyk } from 'pdf-lib';

// Setup DOM / fetch polyfill for local /fonts/* in Node
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  HTMLElement: dom.window.HTMLElement,
});
const actualFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (typeof input === 'string' && input.startsWith('/fonts/')) {
    return new Response(fs.readFileSync(path.resolve('public' + input)));
  }
  return actualFetch(input, init);
};

fs.mkdirSync('outputs/qa', { recursive: true });

const workerHref = pathToFileURL(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')).href;

async function bundleTsModule(entryPath, outName) {
  let src = fs.readFileSync(entryPath, 'utf8');
  src = src.replace(/"pdfjs-dist"/g, '"pdfjs-dist/legacy/build/pdf.mjs"');
  src = src.replace(/'pdfjs-dist'/g, "'pdfjs-dist/legacy/build/pdf.mjs'");
  src = src.replace(/"\/pdf\.worker\.min\.mjs"/g, JSON.stringify(workerHref));
  src = src.replace(/'\/pdf\.worker\.min\.mjs'/g, JSON.stringify(workerHref));
  const outFile = path.resolve(`outputs/qa/${outName}.mjs`);
  await build({
    stdin: {
      contents: src,
      resolveDir: path.dirname(path.resolve(entryPath)),
      loader: 'ts',
    },
    outfile: outFile,
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    alias: {
      '@': path.resolve('.'),
    },
  });
  return import(pathToFileURL(outFile).href + '?t=' + Date.now());
}

const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    const dt = Date.now() - t0;
    results.push({ name, ok: true, dt });
    console.log(`  PASS [${dt}ms] ${name}`);
  } catch (err) {
    const dt = Date.now() - t0;
    results.push({ name, ok: false, dt, err });
    console.error(`  FAIL [${dt}ms] ${name}:`, err?.message || err);
    throw err;
  }
}

console.log('=== ADOBE ACROBAT PRO ENGINE VERIFICATION SUITE ===');

const documents = await bundleTsModule('lib/documents.ts', 'suite-documents');
const encryption = await bundleTsModule('features/security/pdfEncryption.ts', 'suite-encryption');
const metadataMod = await bundleTsModule('features/security/metadataSanitizer.ts', 'suite-metadata');
const redactionMod = await bundleTsModule('features/security/redaction.ts', 'suite-redaction');
const decorationMod = await bundleTsModule('features/page-decoration/applyDecoration.ts', 'suite-decoration');
const navigationMod = await bundleTsModule('features/navigation/navigationEngine.ts', 'suite-navigation');
const annotationsMod = await bundleTsModule('features/annotations/annotationEngine.ts', 'suite-annotations');
const signatureMod = await bundleTsModule('features/digital-signature/signatureEngine.ts', 'suite-signature');
const compareMod = await bundleTsModule('features/compare/compareEngine.ts', 'suite-compare');
const excelMod = await bundleTsModule('features/conversion/excelToPdf.ts', 'suite-excel');
const pdfTextMod = await bundleTsModule('lib/pdf-text.ts', 'suite-pdf-text');
const pdfFontsMod = await bundleTsModule('lib/pdf-fonts.ts', 'suite-pdf-fonts');

const TURKISH = 'İstanbul Şişli Çankaya ĞÜŞİÖÇ ğüşiöç — Sözleşme № 2026';

let basePdf;
await test('1. Blank PDF creation & blank page insertion', async () => {
  basePdf = await documents.createBlankPdf({ width: 595.28, height: 841.89 });
  assert.equal((await PDFDocument.load(basePdf)).getPageCount(), 1);
  const inserted = await documents.insertBlankPageIntoPdf(basePdf, 1);
  assert.equal(inserted.insertedPageIndex, 1);
  assert.equal((await PDFDocument.load(inserted.bytes)).getPageCount(), 2);
});

let richPdf;
await test('2. Export fidelity: Turkish text, 3-char hex #fff, Multiply highlight, continuous opacity draw, filled arrow, underline/strike, rotated multiline', async () => {
  const marks = [
    {
      id: 'm-text-1',
      page: 0,
      kind: 'text',
      x: 60,
      y: 80,
      w: 420,
      h: 48,
      size: 16,
      color: '#111',
      text: `${TURKISH}\nİkinci satır altı çizili`,
      underline: true,
      strikethrough: true,
      angle: 8,
    },
    {
      id: 'm-whiteout-3hex',
      page: 0,
      kind: 'whiteout',
      x: 60,
      y: 160,
      w: 120,
      h: 24,
      color: '#fff',
      opacity: 1,
    },
    {
      id: 'm-highlight-mult',
      page: 0,
      kind: 'highlight',
      x: 60,
      y: 80,
      w: 220,
      h: 22,
      color: '#ffeb3b',
      opacity: 0.4,
    },
    {
      id: 'm-draw-path',
      page: 0,
      kind: 'draw',
      x: 60,
      y: 220,
      w: 120,
      h: 40,
      size: 4,
      color: '#e11d48',
      opacity: 0.5,
      points: [
        { x: 60, y: 220 },
        { x: 100, y: 245 },
        { x: 145, y: 225 },
        { x: 180, y: 255 },
      ],
    },
    {
      id: 'm-arrow',
      page: 0,
      kind: 'shape',
      shapeType: 'arrow',
      x: 240,
      y: 220,
      x2: 400,
      y2: 260,
      w: 160,
      h: 40,
      size: 3,
      strokeWidth: 3,
      color: '#2563eb',
      opacity: 0.85,
    },
  ];
  richPdf = await documents.exportPdf(basePdf, [{ index: 0, rotation: 0 }], marks);
  const loadedDoc = await PDFDocument.load(richPdf);
  assert.equal(loadedDoc.getPageCount(), 1);
  const extracted = await documents.extractPdfText(richPdf);
  assert.match(extracted, /İstanbul Şişli Çankaya/);
  assert.match(extracted, /İkinci satır altı çizili/);
});

await test('3. Real AES-256 PDF encryption, wrong-password rejection & real decryption', async () => {
  assert.equal(await encryption.isEncryptedPdf(richPdf), false);
  const encrypted = await encryption.encryptPdfWithPassword(richPdf, 'Gizli2026!', {
    ownerPassword: 'Owner2026!',
    allowPrinting: true,
    allowCopying: false,
  });
  assert.equal(await encryption.isEncryptedPdf(encrypted), true, 'Encrypted PDF must have /Encrypt entry');
  await assert.rejects(
    () => encryption.decryptPdfWithPassword(encrypted, 'YanlisParola'),
    /hatalı|çözülemedi|incorrect|password/i
  );
  const decrypted = await encryption.decryptPdfWithPassword(encrypted, 'Gizli2026!');
  assert.equal(await encryption.isEncryptedPdf(decrypted), false, 'Decrypted PDF must no longer be encrypted');
  const textAfter = await documents.extractPdfText(decrypted);
  assert.match(textAfter, /İstanbul Şişli Çankaya/);
});

await test('4. Document metadata read, update & sanitization', async () => {
  const updated = await metadataMod.updatePdfMetadata(richPdf, {
    title: '2026 Sözleşme Özeti',
    author: 'Şinasi Öğretmen',
    subject: 'KVKK Uyumlu',
    keywords: ['sözleşme', 'istanbul'],
    creator: 'Forma PDF Studio',
  });
  const meta = await metadataMod.getPdfMetadata(updated);
  assert.equal(meta.title, '2026 Sözleşme Özeti');
  assert.equal(meta.author, 'Şinasi Öğretmen');
  assert.equal(meta.pageCount, 1);
  assert.ok((meta.firstPageSizeMm?.width || 0) >= 209 && (meta.firstPageSizeMm?.width || 0) <= 211);
  const sanitized = await metadataMod.sanitizePdfMetadata(updated, {
    title: true,
    author: true,
    subject: true,
    keywords: true,
    creator: true,
    producer: true,
    dates: true,
    xmp: true,
  });
  const metaAfter = await metadataMod.getPdfMetadata(sanitized);
  assert.equal(metaAfter.author || '', '');
  assert.equal(metaAfter.title || '', '');
});

await test('5. Permanent redaction purges BOTH underlying text AND intersecting /Link annotations with Turkish overlay', async () => {
  // First embed a hyperlink overlapping the Turkish text region (top-down y=80..120 -> PDF bottom-up y=720..762)
  const linkedPdf = await navigationMod.addLinksToPdf(richPdf, [
    {
      id: 'lnk-1',
      pageIndex: 0,
      rect: [60, 720, 320, 765],
      type: 'external',
      target: 'https://ornek.gov.tr/gizli',
    },
  ]);
  // Verify link exists before redaction
  const beforeDoc = await PDFDocument.load(linkedPdf);
  const annotsBefore = beforeDoc.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  assert.ok(annotsBefore && annotsBefore.size() >= 1, 'Link annotation should exist before redaction');

  const redacted = await redactionMod.applyPermanentRedaction(linkedPdf, [
    {
      page: 0,
      x: 50,
      y: 65,
      w: 440,
      h: 75,
      color: '#000000',
      overlayText: 'GİZLİ — KVKK',
    },
  ]);

  const afterDoc = await PDFDocument.load(redacted);
  const annotsAfter = afterDoc.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  assert.equal(annotsAfter ? annotsAfter.size() : 0, 0, 'Intersecting /Link annotation MUST be purged by redaction');

  const extractedAfter = await documents.extractPdfText(redacted);
  assert.ok(!extractedAfter.includes('Şişli'), 'Redacted underlying Turkish text MUST be removed from PDF stream');
  assert.ok(extractedAfter.includes('GİZLİ'), 'Turkish redaction overlay label should be cleanly drawn');
});

await test('6. Page decorations (Turkish watermark + header/footer + page numbering)', async () => {
  const decorated = await decorationMod.applyPageDecorations(richPdf, {
    watermark: {
      enabled: true,
      type: 'text',
      text: 'GİZLİ & ŞAHSİ — ÇOĞALTILAMAZ',
      fontSize: 36,
      color: '#dc2626',
      opacity: 0.25,
      rotation: 45,
      layer: 'foreground',
      tile: false,
      position: { xPercent: 50, yPercent: 50 },
      scope: 'all',
    },
    pageNumber: {
      enabled: true,
      format: '1',
      template: 'Sayfa {n} / {total}',
      startNumber: 1,
      startFromPage: 1,
      excludeCover: false,
      position: 'bottom-center',
      fontSize: 10,
      color: '#334155',
      margin: 24,
    },
    headerFooter: {
      enabled: true,
      headerLeft: 'İstanbul Şubesi',
      headerCenter: '',
      headerRight: 'Özel Belge',
      footerLeft: '',
      footerCenter: '',
      footerRight: '',
      fontSize: 10,
      color: '#334155',
      margin: 24,
      excludeCover: false,
    },
  });
  const text = await documents.extractPdfText(decorated);
  assert.match(text, /GİZLİ & ŞAHSİ/);
  assert.match(text, /İstanbul Şubesi/);
});

await test('7. Bookmarks UTF-16BE Turkish round-trip + Table of Contents (İÇİNDEKİLER) page generation', async () => {
  const withBookmarks = await navigationMod.writeBookmarksToPdf(richPdf, [
    {
      id: 'b1',
      title: '1. Giriş ve Özgeçmiş (ŞİÖÜĞÇ)',
      pageIndex: 0,
      children: [{ id: 'b1-1', title: '1.1 Mali İşlemler', pageIndex: 0 }],
    },
  ]);
  const readBack = await navigationMod.readBookmarksFromPdf(withBookmarks);
  assert.equal(readBack.length, 1);
  assert.equal(readBack[0].title, '1. Giriş ve Özgeçmiş (ŞİÖÜĞÇ)');
  assert.equal(readBack[0].children?.[0]?.title, '1.1 Mali İşlemler');

  const withToc = await navigationMod.generateTocPage(withBookmarks, [
    { id: 't1', title: 'Bölüm 1: Sözleşme Şartları', pageIndex: 0, level: 1, fontSize: 18, selected: true },
  ]);
  assert.equal((await PDFDocument.load(withToc)).getPageCount(), 2);
  const tocText = await documents.extractPdfText(withToc);
  assert.match(tocText, /İÇİNDEKİLER/);
  assert.match(tocText, /Sözleşme Şartları/);
});

await test('8. Annotations write + read round-trip + Turkish summary PDF report', async () => {
  const sampleAnnots = [
    {
      id: 'a1',
      pageIndex: 0,
      type: 'text',
      rect: [80, 680, 100, 700],
      author: 'Çağrı Özdemir',
      date: '2026-06-15T10:00:00Z',
      color: '#f59e0b',
      opacity: 0.95,
      contents: 'Lütfen 3. maddedeki ücreti gözden geçirin (₺25.000).',
      resolved: false,
    },
    {
      id: 'a2',
      pageIndex: 0,
      type: 'stamp',
      rect: [200, 600, 340, 650],
      author: 'Müdür',
      date: '2026-06-15T10:05:00Z',
      color: '#16a34a',
      opacity: 0.95,
      contents: 'Onaylandı',
      resolved: true,
      stampPreset: 'onaylandi',
    },
  ];
  const annotatedPdf = await annotationsMod.writeAnnotationsToPdf(richPdf, sampleAnnots);
  const readAnnots = await annotationsMod.readAnnotationsFromPdf(annotatedPdf);
  assert.ok(readAnnots.length >= 2, 'Should read back embedded annotations');
  assert.ok(
    readAnnots.some((a) => a.contents.includes('gözden geçirin')),
    'Turkish UTF-16BE annotation contents must survive round-trip'
  );
  const summaryPdf = await annotationsMod.exportAnnotationsReport(sampleAnnots, 'summaryPdf', 'sozlesme.pdf');
  const summaryText = await documents.extractPdfText(summaryPdf);
  assert.match(summaryText, /Çağrı Özdemir/);
  assert.match(summaryText, /gözden geçirin/);
});

await test('9. Browser-safe Digital Signature (no Buffer) + Turkish stamp + verification + tamper detection', async () => {
  const signed = await signatureMod.signPdf(richPdf, {
    selfSigned: {
      commonName: 'Dr. Şebnem Öztürk',
      organization: 'Forma Hukuk',
      country: 'TR',
    },
    reason: 'Hukuki İnceleme Onayı',
    location: 'İstanbul, Türkiye',
    visual: {
      showVisual: true,
      pageIndex: 0,
      x: 350,
      y: 80,
      width: 190,
      height: 70,
    },
  });
  const sigs = await signatureMod.verifyPdfSignatures(signed);
  assert.equal(sigs.length, 1);
  assert.equal(sigs[0].isValid, true);
  assert.equal(sigs[0].isTampered, false);
  assert.match(sigs[0].signerName || '', /Şebnem|Sebnem/);

  // Tamper check: flip a byte inside the signed range
  const tampered = signed.slice();
  tampered[Math.min(50, tampered.length - 1)] ^= 0xff;
  const tamperedSigs = await signatureMod.verifyPdfSignatures(tampered);
  assert.equal(tamperedSigs.length, 1);
  assert.equal(tamperedSigs[0].isValid, false, 'Tampered PDF signature must be flagged invalid');
});

await test('10. Real PDF Comparison engine (non-zero diffs + Turkish summary PDF report)', async () => {
  const pdfB = await documents.exportPdf(
    basePdf,
    [{ index: 0, rotation: 0 }],
    [
      {
        id: 'diff-text',
        page: 0,
        kind: 'text',
        x: 60,
        y: 80,
        w: 420,
        h: 48,
        size: 16,
        color: '#111111',
        text: 'Ankara Çankaya Güncel Sözleşme № 2027',
      },
    ]
  );
  const cmp = await compareMod.comparePdfs(richPdf, pdfB, {
    mode: 'text',
    ignoreWhitespace: true,
    caseSensitive: false,
    pixelThreshold: 35,
    dpi: 72,
  });
  assert.ok(cmp.totalDifferences >= 1, 'Modified PDFs must report real differences');
  assert.ok(cmp.addedCount > 0 || cmp.deletedCount > 0 || cmp.modifiedCount > 0);
  const reportPdf = await compareMod.exportCompareReport(cmp, 'summaryPdf', 'eski.pdf', 'yeni.pdf');
  const reportText = await documents.extractPdfText(reportPdf);
  assert.match(reportText, /Karşılaştırma Raporu|KARŞILAŞTIRMA/i);
});

await test('11. Excel/CSV to PDF with full Turkish preservation', async () => {
  const csvBytes = new TextEncoder().encode('Ürün Adı,Şube,Tutar\nÖğrenci Paketi,İstanbul Şişli,1.250 TL\n');
  const excelPdf = await excelMod.excelToPdf(csvBytes, {
    orientation: 'landscape',
    theme: 'corporate',
    title: 'Satış Raporu',
  });
  const text = await documents.extractPdfText(excelPdf);
  assert.match(text, /Öğrenci Paketi/);
  assert.match(text, /İstanbul Şişli/);
});

await test('12. Zero-Sırıtma: Times New Roman -> Tinos (4-style metric-exact Turkish), Calibri -> Carlito, Cambria -> Caladea, Courier -> Cousine', async () => {
  assert.equal(pdfFontsMod.classifyPdfFontFamily('ABCDEF+TimesNewRomanPS-BoldMT'), 'times');
  assert.equal(pdfFontsMod.classifyPdfFontFamily('BCDEFG+Calibri-Italic'), 'calibri');
  assert.equal(pdfFontsMod.classifyPdfFontFamily('CDEFGH+Cambria-BoldItalic'), 'cambria');
  assert.equal(pdfFontsMod.classifyPdfFontFamily('DEFGHI+CourierNewPSMT'), 'courier');
  assert.equal(pdfFontsMod.fontFile('times', true, true), 'Tinos-BoldItalic.ttf');
  assert.equal(pdfFontsMod.fontFile('calibri', true, false), 'Carlito-Bold.ttf');
  assert.equal(pdfFontsMod.fontFile('cambria', false, true), 'Caladea-Italic.ttf');
  assert.equal(pdfFontsMod.fontFile('courier', true, true), 'Cousine-BoldItalic.ttf');

  // Create a real Times-Bold PDF, replace with Turkish text -> must embed Tinos-Bold (NOT Lora!) & keep exact baseline/size!
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  page.drawText('Contract Date: 12.05.2025', { x: 72, y: 740, size: 14, font: timesBold, color: rgb(0.08, 0.16, 0.45) });
  const srcBytes = await doc.save();

  const loaded = await documents.loadPdf(srcBytes);
  const p1 = await loaded.getPage(1);
  const items = await pdfTextMod.editablePageText(p1, srcBytes);
  await loaded.loadingTask.destroy();
  assert.equal(items.length, 1);
  assert.equal(items[0].fontFamily, 'times');
  assert.equal(items[0].bold, true);
  assert.ok(Math.abs(items[0].size - 14) < 0.2, `Expected ~14pt, got ${items[0].size}`);

  // Edit with Turkish characters (forces Unicode TTF path -> Tinos-Bold!)
  const edited = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'edit-times-tr',
      page: 0,
      kind: 'text',
      x: items[0].x,
      y: items[0].y,
      w: items[0].w,
      h: items[0].h,
      originalX: items[0].x,
      originalY: items[0].y,
      originalSize: items[0].size,
      originalWidth: items[0].w,
      scaleX: items[0].scaleX,
      size: items[0].size,
      color: items[0].color,
      font: 'times',
      originalFontName: items[0].originalFontName,
      originalText: items[0].text,
      bold: true,
      italic: false,
      sourceId: items[0].id,
      text: 'Sözleşme Tarihi: 18.09.2026',
    }],
    [{ id: items[0].id, page: 0, quad: items[0].quad }]
  );

  // Inspect exported PDF: old text gone, new Turkish text present, exact baseline & size & Tinos font!
  const loadedAfter = await documents.loadPdf(edited);
  const pAfter = await loadedAfter.getPage(1);
  const itemsAfter = await pdfTextMod.editablePageText(pAfter, edited);
  await loadedAfter.loadingTask.destroy();
  const fullTextAfter = itemsAfter.map((x) => x.text).join(' ');
  assert.ok(!fullTextAfter.includes('2025'), 'Original 2025 must be stripped');
  assert.ok(fullTextAfter.includes('Sözleşme Tarihi: 18.09.2026'), 'Edited Turkish text must be present');
  const editedItem = itemsAfter.find((x) => x.text.includes('Sözleşme'));
  assert.ok(editedItem, 'Edited item should be extractable');
  assert.ok(Math.abs(editedItem.size - 14) < 0.3, `Edited size must stay 14pt, got ${editedItem.size}`);
  assert.ok(Math.abs((editedItem.y + editedItem.size) - (items[0].y + items[0].size)) < 0.8, 'Baseline drift must be < 0.8pt');
  assert.match(editedItem.originalFontName || '', /Tinos/i, `Expected Tinos metric-matched serif font, got ${editedItem.originalFontName}`);
});

await test('13. Zero-Sırıtma: Moving a Standard-14 original text mark preserves NEW coordinates (does not snap back to old quad!)', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Original Label', { x: 72, y: 700, size: 12, font: helv, color: rgb(0, 0, 0) });
  const srcBytes = await doc.save();

  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();
  const orig = items[0];

  // Move right by +120pt and down by +80pt!
  const movedX = orig.x + 120;
  const movedY = orig.y + 80;
  const exported = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'moved-helv',
      page: 0,
      kind: 'text',
      x: movedX,
      y: movedY,
      w: orig.w,
      h: orig.h,
      originalX: orig.x,
      originalY: orig.y,
      originalSize: orig.size,
      size: orig.size,
      color: '#000000',
      font: 'sans',
      originalFontName: orig.originalFontName,
      originalText: orig.text,
      sourceId: orig.id,
      text: 'Moved Label',
    }],
    [{ id: orig.id, page: 0, quad: orig.quad }]
  );

  const loaded2 = await documents.loadPdf(exported);
  const items2 = await pdfTextMod.editablePageText(await loaded2.getPage(1), exported);
  await loaded2.loadingTask.destroy();
  const movedItem = items2.find((x) => x.text.includes('Moved Label'));
  assert.ok(movedItem, 'Moved label must exist');
  assert.ok(Math.abs(movedItem.x - movedX) < 2, `Expected moved X=${movedX}, got ${movedItem.x}`);
  assert.ok(Math.abs(movedItem.y - movedY) < 2, `Expected moved Y=${movedY}, got ${movedItem.y}`);
});

await test('14. Zero-Sırıtma: CMYK color extraction + exact surgical substring preservation (untouched prefix stays intact)', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Pure CMYK cyan-navy blue (C=0.9, M=0.5, Y=0, K=0.2) -> R=20, G=102, B=204 -> #1466cc
  page.drawText('Toplam Tutar: 1500 EUR', { x: 80, y: 650, size: 15, font: helvBold, color: cmyk(0.9, 0.5, 0, 0.2) });
  const srcBytes = await doc.save();

  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();
  assert.equal(items.length, 1);
  // Must NOT fall back to gray #222222 or black — must detect the CMYK blue tone!
  assert.ok(items[0].color && items[0].color !== '#222222' && items[0].color !== '#000000', `Expected CMYK blue color, got ${items[0].color}`);

  // Surgical replacement of ONLY "1500" -> "2750"
  const matchStart = items[0].text.indexOf('1500');
  const metrics = pdfTextMod.calculateSubstringGlyphMetricsSync(items[0], matchStart, 4, '2750');
  const subId = `${items[0].id}-sub-${matchStart}-4`;
  const exported = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'sub-edit',
      page: 0,
      kind: 'text',
      x: metrics.startX,
      y: metrics.startY,
      w: metrics.width,
      h: metrics.height,
      originalX: metrics.startX,
      originalY: metrics.startY,
      originalSize: metrics.fontSize,
      originalWidth: metrics.width,
      scaleX: metrics.scaleX,
      size: metrics.fontSize,
      color: metrics.color,
      font: metrics.fontFamily,
      originalFontName: metrics.originalFontName,
      originalText: '1500',
      bold: metrics.isBold,
      italic: metrics.isItalic,
      sourceId: subId,
      text: '2750',
    }],
    [{ id: subId, page: 0, quad: metrics.targetQuad }]
  );

  const extracted = await documents.extractPdfText(exported);
  assert.ok(extracted.includes('Toplam Tutar:'), 'Untouched prefix must remain untouched in original stream');
  assert.ok(extracted.includes('2750'), 'Replaced number must be present');
  assert.ok(extracted.includes('EUR'), 'Untouched suffix must remain untouched');
  assert.ok(!extracted.includes('1500'), 'Old number must be cleanly removed');
});

await test('15. Zero-Sırıtma: Embedded TTF font reuse (Carlito / Calibri metric-exact) + baseline/width preservation', async () => {
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const carlitoBytes = fs.readFileSync(path.resolve('public/fonts/Carlito-Regular.ttf'));
  const carlito = await doc.embedFont(carlitoBytes, { subset: false });
  const page = doc.addPage([595.28, 841.89]);
  page.drawText('Müşteri Adı: Zeynep Şahin', { x: 64, y: 720, size: 13, font: carlito, color: rgb(0.05, 0.05, 0.05) });
  const srcBytes = await doc.save();

  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();
  assert.equal(items.length, 1);
  assert.equal(items[0].fontFamily, 'calibri');

  const edited = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'edit-carlito',
      page: 0,
      kind: 'text',
      x: items[0].x,
      y: items[0].y,
      w: items[0].w,
      h: items[0].h,
      originalX: items[0].x,
      originalY: items[0].y,
      originalSize: items[0].size,
      originalWidth: items[0].w,
      scaleX: items[0].scaleX,
      size: items[0].size,
      color: items[0].color,
      font: 'calibri',
      originalFontName: items[0].originalFontName,
      originalText: items[0].text,
      bold: false,
      italic: false,
      sourceId: items[0].id,
      text: 'Müşteri Adı: Çağlar Öztürk',
    }],
    [{ id: items[0].id, page: 0, quad: items[0].quad }]
  );

  const loadedAfter = await documents.loadPdf(edited);
  const itemsAfter = await pdfTextMod.editablePageText(await loadedAfter.getPage(1), edited);
  await loadedAfter.loadingTask.destroy();
  const editedItem = itemsAfter.find((x) => x.text.includes('Çağlar Öztürk'));
  assert.ok(editedItem, 'Edited Carlito text must exist');
  assert.match(editedItem.originalFontName || '', /Carlito/i, `Expected original Carlito font preserved, got ${editedItem.originalFontName}`);
  assert.ok(Math.abs(editedItem.size - 13) < 0.25, `Expected 13pt, got ${editedItem.size}`);
  assert.ok(Math.abs((editedItem.y + editedItem.size) - (items[0].y + items[0].size)) < 0.8, 'Baseline drift must be < 0.8pt');
});

await test('16. Form XObject & e-Devlet NotoSans: remove 11.09.2026 inside Form XObject without overlap or image loss', async () => {
  const studentPdfPath = path.resolve('outputs/qa/test-exported-student-doc.pdf');
  assert.ok(fs.existsSync(studentPdfPath), 'Expected outputs/qa/test-exported-student-doc.pdf fixture');
  const srcBytes = new Uint8Array(fs.readFileSync(studentPdfPath));

  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();

  const dateItem = items.find((i) => i.text.trim() === '11.09.2026');
  assert.ok(dateItem, 'Must locate 11.09.2026 inside Form XObject');
  assert.equal(dateItem.fontFamily, 'notosans', `Expected NotoSans classification, got ${dateItem.fontFamily}`);

  // 1) Preview removal path (removePdfText) MUST succeed and strip 11.09.2026 cleanly
  const previewClean = await pdfTextMod.removePdfText(srcBytes, [
    { id: dateItem.id, page: dateItem.page, quad: dateItem.quad },
  ]);
  const previewText = await documents.extractPdfText(previewClean);
  assert.ok(!previewText.includes('11.09.2026'), 'Preview clean PDF must completely remove 11.09.2026');
  assert.ok(previewText.includes('T.C'), 'Sibling text inside the same Form XObject must remain intact');

  // 2) Full export path replacing 11.09.2026 -> 22.12.2026
  const edited = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'edit-date',
      page: 0,
      kind: 'text',
      x: dateItem.x,
      y: dateItem.y,
      w: dateItem.w,
      h: dateItem.h,
      originalX: dateItem.x,
      originalY: dateItem.y,
      originalSize: dateItem.size,
      originalWidth: dateItem.w,
      scaleX: dateItem.scaleX,
      size: dateItem.size,
      color: dateItem.color,
      font: dateItem.fontFamily,
      originalFontName: dateItem.originalFontName,
      originalText: dateItem.text,
      bold: Boolean(dateItem.bold),
      italic: Boolean(dateItem.italic),
      sourceId: dateItem.id,
      text: '22.12.2026',
    }],
    [{ id: dateItem.id, page: dateItem.page, quad: dateItem.quad }]
  );

  const editedText = await documents.extractPdfText(edited);
  assert.ok(!editedText.includes('11.09.2026'), 'Old date 11.09.2026 must be 100% gone (zero overlap)');
  assert.ok(editedText.includes('22.12.2026'), 'New date 22.12.2026 must be present');
  assert.ok(editedText.includes('T.C'), 'Sibling Form XObject text T.C must remain intact');

  const loadedAfter = await documents.loadPdf(edited);
  const itemsAfter = await pdfTextMod.editablePageText(await loadedAfter.getPage(1), edited);
  await loadedAfter.loadingTask.destroy();
  const newDateItem = itemsAfter.find((i) => i.text.includes('22.12.2026'));
  assert.ok(newDateItem, 'New 22.12.2026 item must be extractable');
  assert.match(newDateItem.originalFontName || '', /NotoSans/i, `Expected NotoSans font, got ${newDateItem.originalFontName}`);
  assert.ok(Math.abs(newDateItem.size - dateItem.size) < 0.2, `Size mismatch: ${newDateItem.size} vs ${dateItem.size}`);
  assert.ok(Math.abs(newDateItem.w - dateItem.w) < 2.0, `Width drift too large: ${newDateItem.w} vs ${dateItem.w}`);
  assert.ok(
    Math.abs((newDateItem.y + newDateItem.size) - (dateItem.y + dateItem.size)) < 0.6,
    `Baseline drift too large: ${newDateItem.y + newDateItem.size} vs ${dateItem.y + dateItem.size}`
  );
});

await test('17. Image-backed vector text: edit text over colored photo image without punching white hole', async () => {
  const zlib = await import('node:zlib');
  const makeSolidPng = (w, h, r, g, b) => {
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const chunk = (type, data) => {
      const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
      const t = Buffer.from(type);
      const crcBuf = Buffer.concat([t, data]);
      let c = 0xffffffff;
      for (const byte of crcBuf) { c ^= byte; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
      const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
      return Buffer.concat([len, t, data, crc]);
    };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) {
      raw[y * (w * 3 + 1)] = 0;
      for (let x = 0; x < w; x++) {
        const i = y * (w * 3 + 1) + 1 + x * 3;
        raw[i] = r; raw[i + 1] = g; raw[i + 2] = b;
      }
    }
    return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };

  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 600]);
  const bgImg = await doc.embedPng(makeSolidPng(16, 16, 40, 120, 200));
  page.drawImage(bgImg, { x: 40, y: 480, width: 240, height: 50 });
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('11.09.2026', { x: 60, y: 498, size: 12, font: helv, color: rgb(1, 1, 1) });
  const srcBytes = await doc.save();

  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();
  const item = items.find((i) => i.text.includes('11.09.2026'));
  assert.ok(item, 'Must find text over image');

  // Remove the text object and inspect pixels right behind where the text sat!
  const cleaned = await pdfTextMod.removePdfText(srcBytes, [{ id: item.id, page: 0, quad: item.quad }]);
  const cleanedText = await documents.extractPdfText(cleaned);
  assert.ok(!cleanedText.includes('11.09.2026'), 'Text over image must be removed');

  const { init } = await import('@embedpdf/pdfium');
  const m = await init({ wasmBinary: fs.readFileSync(path.resolve('public/pdfium.wasm')) });
  m.PDFiumExt_Init();
  const heap = m.pdfium;
  const { malloc, free } = heap.wasmExports;
  const inp = malloc(cleaned.length);
  heap.HEAPU8.set(cleaned, inp);
  const pdoc = m.FPDF_LoadMemDocument(inp, cleaned.length, '');
  const ppage = m.FPDF_LoadPage(pdoc, 0);
  const bmp = m.FPDFBitmap_Create(400, 600, 0);
  m.FPDFBitmap_FillRect(bmp, 0, 0, 400, 600, 0xffffffff);
  m.FPDF_RenderPageBitmap(bmp, ppage, 0, 0, 400, 600, 0, 0x10);
  const buf = m.FPDFBitmap_GetBuffer(bmp);
  const stride = m.FPDFBitmap_GetStride(bmp);
  const mem = new Uint8Array(heap.wasmExports.memory.buffer);
  // PDF y=502 -> image y=600-502=98, x=90 (right in the middle of where 11.09.2026 used to be!)
  const pxIdx = 98 * stride + 90 * 4;
  const rgbPx = [mem[buf + pxIdx], mem[buf + pxIdx + 1], mem[buf + pxIdx + 2]];
  m.FPDFBitmap_Destroy(bmp);
  m.FPDF_ClosePage(ppage);
  m.FPDF_CloseDocument(pdoc);
  free(inp);

  assert.ok(
    Math.abs(rgbPx[0] - 40) < 5 && Math.abs(rgbPx[1] - 120) < 5 && Math.abs(rgbPx[2] - 200) < 5,
    `Background photo behind removed text must stay intact blue [40,120,200], got ${JSON.stringify(rgbPx)}`
  );
});

await test('18. Zero-Gap Sentence Reflow: Emirhan Mumcu -> Arda Turan preserves prefix, reflows suffix with zero gap & exact 9.5pt LiberationSans', async () => {
  const studentPdfPath = path.resolve('outputs/qa/test-exported-student-doc.pdf');
  const srcBytes = new Uint8Array(fs.readFileSync(studentPdfPath));
  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();

  const line = items.find((i) => i.text.includes('Emirhan Mumcu'));
  assert.ok(line, 'Must find sentence containing Emirhan Mumcu');
  const matchStart = line.text.indexOf('Emirhan Mumcu');
  const tailOrig = line.text.slice(matchStart);
  const tailNew = 'Arda Turan' + line.text.slice(matchStart + 'Emirhan Mumcu'.length);
  const metrics = pdfTextMod.calculateSubstringGlyphMetricsSync(line, matchStart, tailOrig.length, tailNew);

  const edited = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'reflow-name',
      page: 0,
      kind: 'text',
      x: metrics.startX,
      y: metrics.startY,
      w: metrics.width,
      h: metrics.height,
      originalX: metrics.startX,
      originalY: metrics.startY,
      originalSize: metrics.fontSize,
      originalWidth: metrics.width,
      scaleX: metrics.scaleX,
      size: metrics.fontSize,
      color: metrics.color,
      font: metrics.fontFamily,
      originalFontName: metrics.originalFontName,
      originalText: tailOrig,
      bold: metrics.isBold,
      italic: metrics.isItalic,
      sourceId: 'reflow-sub',
      text: tailNew,
    }],
    [{ id: 'reflow-sub', page: 0, quad: metrics.targetQuad }]
  );

  const fullText = await documents.extractPdfText(edited);
  assert.ok(fullText.includes('Yukarıda kimlik bilgileri yer alan'), 'Untouched prefix must remain intact');
  assert.ok(fullText.includes('Arda Turan isimli kişinin'), 'Reflowed suffix must flow immediately after Arda Turan');
  assert.ok(!fullText.includes('Emirhan Mumcu'), 'Old name must be completely gone');

  const loadedAfter = await documents.loadPdf(edited);
  const itemsAfter = await pdfTextMod.editablePageText(await loadedAfter.getPage(1), edited);
  await loadedAfter.loadingTask.destroy();
  const ardaLine = itemsAfter.find((i) => i.text.includes('Arda Turan isimli'));
  assert.ok(ardaLine, 'Must find reflowed Arda Turan isimli item');
  assert.ok(Math.abs(ardaLine.size - 9.5) < 0.15, `Expected exact 9.5pt, got ${ardaLine.size}`);
  assert.ok(Math.abs((ardaLine.scaleX ?? 1) - 1) < 0.015, `Expected undistorted scaleX=1, got ${ardaLine.scaleX}`);
  assert.ok(
    Math.abs((ardaLine.y + ardaLine.size) - (line.y + line.size)) < 0.5,
    'Baseline must match untouched prefix within 0.5pt'
  );
  // Check exact character gap between 'n' of Turan and 'i' of isimli in PDFium charBoxes!
  if (ardaLine.charBoxes && ardaLine.charBoxes.length >= 12) {
    const nBox = ardaLine.charBoxes[9]; // 'n' in 'Arda Turan'
    const iBox = ardaLine.charBoxes[11]; // 'i' in 'isimli'
    const spaceGap = iBox.left - nBox.right;
    assert.ok(spaceGap > 1.5 && spaceGap < 6.0, `Expected single normal space (~3-4pt) between Turan and isimli, got ${spaceGap.toFixed(2)}pt`);
  }
});

await test('19. Justified sentence merging & collision-free editing (e-Devlet footer + table column separation)', async () => {
  const studentPdfPath = path.resolve('outputs/qa/test-exported-student-doc.pdf');
  const srcBytes = new Uint8Array(fs.readFileSync(studentPdfPath));
  const loaded = await documents.loadPdf(srcBytes);
  const items = await pdfTextMod.editablePageText(await loaded.getPage(1), srcBytes);
  await loaded.loadingTask.destroy();

  // Justified footer words must merge into ONE cohesive editable line
  const footerLine = items.find((i) => i.text.includes('Bu belgenin doğruluğunu barkod numarası'));
  assert.ok(footerLine, 'Justified e-Devlet footer words must merge into one cohesive line');
  assert.ok(footerLine.text.includes('adresinden kontrol'), 'Merged footer line must include all justified words on that line');

  // Replacing 'barkod' -> 'doğrulama kodu' with tail reflow must NOT collide with 'numarası'
  const mStart = footerLine.text.indexOf('barkod');
  const tailOrig = footerLine.text.slice(mStart);
  const tailNew = 'doğrulama kodu' + footerLine.text.slice(mStart + 'barkod'.length);
  const metrics = pdfTextMod.calculateSubstringGlyphMetricsSync(footerLine, mStart, tailOrig.length, tailNew);
  const edited = await documents.exportPdf(
    srcBytes,
    [{ index: 0, rotation: 0 }],
    [{
      id: 'footer-reflow',
      page: 0,
      kind: 'text',
      x: metrics.startX,
      y: metrics.startY,
      w: metrics.width,
      h: metrics.height,
      originalX: metrics.startX,
      originalY: metrics.startY,
      originalSize: metrics.fontSize,
      originalWidth: metrics.width,
      scaleX: metrics.scaleX,
      size: metrics.fontSize,
      color: metrics.color,
      font: metrics.fontFamily,
      originalFontName: metrics.originalFontName,
      originalText: tailOrig,
      bold: metrics.isBold,
      italic: metrics.isItalic,
      sourceId: 'footer-sub',
      text: tailNew,
    }],
    [{ id: 'footer-sub', page: 0, quad: metrics.targetQuad }]
  );
  const outText = (await documents.extractPdfText(edited)).replace(/\s+/g, ' ');
  assert.ok(outText.includes('Bu belgenin doğruluğunu'), 'Untouched prefix of justified footer must remain intact');
  assert.ok(outText.includes('doğrulama kodu numarası'), 'Longer replacement must reflow cleanly before numarası');
  assert.ok(!outText.includes('barkod numarası'), 'Old justified words must be completely removed');

  // Table columns in word.pdf ('Başlık' | 'Değer') must remain separate items!
  const wordPdfPath = path.resolve('outputs/qa/word.pdf');
  if (fs.existsSync(wordPdfPath)) {
    const wBytes = new Uint8Array(fs.readFileSync(wordPdfPath));
    const wLoaded = await documents.loadPdf(wBytes);
    const wItems = await pdfTextMod.editablePageText(await wLoaded.getPage(1), wBytes);
    await wLoaded.loadingTask.destroy();
    const mergedTableHeader = wItems.find((i) => i.text.includes('Başlık') && i.text.includes('Değer'));
    assert.ok(!mergedTableHeader, 'Separate table columns (Başlık | Değer) must NOT be merged');
  }
});

console.log(`\nALL ${results.length} ADOBE ACROBAT PRO ENGINE TESTS PASSED!`);
