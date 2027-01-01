import React, { useState, useEffect } from 'react';
import {
  pdfToImagesZip,
  imagesToPdf,
  pdfToExcel,
  pdfToPptx,
  excelToPdf,
  pdfToDocx,
  docxToPdf,
} from './conversionEngine';
import type {
  ImageFormat,
  ImageToPdfItem,
} from './conversionTypes';

export type ConversionTabId =
  | 'pdf-to-docx'
  | 'docx-to-pdf'
  | 'xlsx-to-pdf'
  | 'pdf-to-xlsx'
  | 'pdf-to-img'
  | 'img-to-pdf'
  | 'pdf-to-pptx';

interface AdvancedConversionModalProps {
  isOpen: boolean;
  onClose: () => void;
  pdfBytes: Uint8Array | null;
  fileName?: string;
  initialTab?: ConversionTabId;
  onOpenConvertedPdf?: (newPdfBytes: Uint8Array, newFileName: string) => void;
}

const CONVERSION_TABS: { id: ConversionTabId; label: string; accent: 'indigo' | 'emerald' | 'blue' }[] = [
  { id: 'pdf-to-docx', label: 'PDF → Word', accent: 'indigo' },
  { id: 'docx-to-pdf', label: 'Word → PDF', accent: 'indigo' },
  { id: 'xlsx-to-pdf', label: 'Excel / CSV → PDF', accent: 'emerald' },
  { id: 'pdf-to-xlsx', label: 'PDF → Excel', accent: 'blue' },
  { id: 'pdf-to-img', label: 'PDF → Görsel', accent: 'blue' },
  { id: 'img-to-pdf', label: 'Görsel → PDF', accent: 'blue' },
  { id: 'pdf-to-pptx', label: 'PDF → Sunum', accent: 'blue' },
];

export const AdvancedConversionModal: React.FC<AdvancedConversionModalProps> = ({
  isOpen,
  onClose,
  pdfBytes,
  fileName = 'belge',
  initialTab,
  onOpenConvertedPdf,
}) => {
  const [activeTab, setActiveTab] = useState<ConversionTabId>(initialTab || 'pdf-to-docx');
  const [localPdfBytes, setLocalPdfBytes] = useState<Uint8Array | null>(null);
  const [localPdfName, setLocalPdfName] = useState<string>('');
  const [docxFile, setDocxFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
    if (isOpen) {
      setError(null);
    }
  }, [isOpen, initialTab]);

  const effectivePdfBytes = pdfBytes || localPdfBytes;
  const effectiveFileName = pdfBytes ? fileName : (localPdfName || fileName);

  const handleLocalPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      setLocalPdfBytes(new Uint8Array(buf));
      setLocalPdfName(f.name);
      setError(null);
    } catch {
      setError('PDF dosyası okunamadı.');
    }
  };

  // PDF to Image state
  const [imgFormat, setImgFormat] = useState<ImageFormat>('png');
  const [imgDpi, setImgDpi] = useState<number>(150);

  // Images to PDF state
  const [selectedImages, setSelectedImages] = useState<ImageToPdfItem[]>([]);
  const [imgPdfSize, setImgPdfSize] = useState<'A4' | 'fit-image' | 'Letter'>('A4');
  const [imgPdfOrientation, setImgPdfOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [imgPdfMargin, setImgPdfMargin] = useState<number>(20);

  // PDF to Excel state
  const [sheetName, setSheetName] = useState('Veriler');

  // Excel to PDF state
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelOrientation, setExcelOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [excelTheme, setExcelTheme] = useState<'slate' | 'minimal' | 'corporate'>('slate');
  const [excelShowRowNumbers, setExcelShowRowNumbers] = useState<boolean>(true);

  if (!isOpen) return null;

  const downloadBlob = (bytes: Uint8Array, downloadName: string, mime: string) => {
    const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const handlePdfToDocx = async () => {
    if (!effectivePdfBytes) {
      setError('Lütfen dönüştürülecek bir PDF belgesi seçin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      setProgressText('PDF taranıyor ve Word (.docx) formatına aktarılıyor...');
      const baseName = effectiveFileName.replace(/\.[^/.]+$/, '');
      const docxBytes = await pdfToDocx(effectivePdfBytes, { title: baseName });
      downloadBlob(
        docxBytes,
        `${baseName}_duzenlenebilir.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      onClose();
    } catch (err: any) {
      setError('Word dönüştürme hatası: ' + err.message);
    } finally {
      setLoading(false);
      setProgressText('');
    }
  };

  const handleDocxUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (/\.doc$/i.test(f.name)) {
      setDocxFile(null);
      setError('Eski ikili Word (.doc) formatı doğrudan desteklenmiyor. Lütfen dosyayı .docx olarak kaydedip yeniden deneyin.');
      return;
    }
    setDocxFile(f);
    setError(null);
  };

  const handleDocxToPdf = async (openInWorkspace = false) => {
    if (!docxFile) {
      setError('Lütfen bir Word (.docx) belgesi seçin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      setProgressText('Word belgesi vektörel PDF sayfalarına dönüştürülüyor...');
      const buf = await docxFile.arrayBuffer();
      const baseName = docxFile.name.replace(/\.[^/.]+$/, '');
      const pdfOut = await docxToPdf(new Uint8Array(buf), { title: baseName });

      if (openInWorkspace && onOpenConvertedPdf) {
        onOpenConvertedPdf(pdfOut, `${baseName}.pdf`);
      } else {
        downloadBlob(pdfOut, `${baseName}.pdf`, 'application/pdf');
      }
      onClose();
    } catch (err: any) {
      setError('Word PDF dönüştürme hatası: ' + err.message);
    } finally {
      setLoading(false);
      setProgressText('');
    }
  };

  const handlePdfToImg = async () => {
    if (!effectivePdfBytes) {
      setError('Lütfen dönüştürülecek bir PDF belgesi seçin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const zipBytes = await pdfToImagesZip(
        effectivePdfBytes,
        { format: imgFormat, dpi: imgDpi },
        (c, t, msg) => setProgressText(msg)
      );
      const baseName = effectiveFileName.replace(/\.[^/.]+$/, '');
      downloadBlob(zipBytes, `${baseName}_goruntuler.zip`, 'application/zip');
      onClose();
    } catch (err: any) {
      setError('Görüntü dönüştürme hatası: ' + err.message);
    } finally {
      setLoading(false);
      setProgressText('');
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    const newItems: ImageToPdfItem[] = [];

    for (const f of files) {
      const buf = await f.arrayBuffer();
      const type: ImageFormat = f.type.includes('png') ? 'png' : 'jpeg';
      newItems.push({
        name: f.name,
        bytes: new Uint8Array(buf),
        type,
      });
    }
    setSelectedImages((prev) => [...prev, ...newItems]);
  };

  const handleImgToPdf = async () => {
    if (selectedImages.length === 0) {
      setError('Lütfen en az bir görsel yükleyin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const pdfOut = await imagesToPdf(selectedImages, {
        pageSize: imgPdfSize,
        orientation: imgPdfOrientation,
        margin: imgPdfMargin,
      });
      downloadBlob(pdfOut, 'birlestirilmis_gorseller.pdf', 'application/pdf');
      if (onOpenConvertedPdf) {
        onOpenConvertedPdf(pdfOut, 'birlestirilmis_gorseller.pdf');
      }
      onClose();
    } catch (err: any) {
      setError('PDF oluşturma hatası: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePdfToExcel = async () => {
    if (!effectivePdfBytes) {
      setError('Lütfen dönüştürülecek bir PDF belgesi seçin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const baseName = effectiveFileName.replace(/\.[^/.]+$/, '');
      const xlsxBytes = await pdfToExcel(effectivePdfBytes, { sheetName });
      downloadBlob(
        xlsxBytes,
        `${baseName}_tablo.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      onClose();
    } catch (err: any) {
      setError('Excel dönüştürme hatası: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (/\.xls$/i.test(f.name)) {
      setExcelFile(null);
      setError('Eski ikili Excel (.xls) formatı doğrudan desteklenmiyor. Lütfen dosyayı .xlsx veya .csv olarak kaydedip yeniden deneyin.');
      return;
    }
    setExcelFile(f);
    setError(null);
  };

  const handleExcelToPdf = async (openInWorkspace = false) => {
    if (!excelFile) {
      setError('Lütfen bir Excel (.xlsx) veya CSV dosyası seçin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const buf = await excelFile.arrayBuffer();
      const baseName = excelFile.name.replace(/\.[^/.]+$/, '');
      const pdfOut = await excelToPdf(new Uint8Array(buf), {
        orientation: excelOrientation,
        theme: excelTheme,
        showRowNumbers: excelShowRowNumbers,
        title: baseName
      });

      if (openInWorkspace && onOpenConvertedPdf) {
        onOpenConvertedPdf(pdfOut, `${baseName}.pdf`);
      } else {
        downloadBlob(pdfOut, `${baseName}.pdf`, 'application/pdf');
      }
      onClose();
    } catch (err: any) {
      setError('Excel PDF dönüştürme hatası: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePdfToPptx = async () => {
    if (!effectivePdfBytes) {
      setError('Lütfen dönüştürülecek bir PDF belgesi seçin.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const baseName = effectiveFileName.replace(/\.[^/.]+$/, '');
      const pptxBytes = await pdfToPptx(effectivePdfBytes);
      downloadBlob(
        pptxBytes,
        `${baseName}_sunum.pptx`,
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );
      onClose();
    } catch (err: any) {
      setError('PowerPoint dönüştürme hatası: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const getTabActiveClasses = (accent: 'indigo' | 'emerald' | 'blue') => {
    if (accent === 'emerald') {
      return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40 shadow-sm';
    }
    if (accent === 'blue') {
      return 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-500/40 shadow-sm';
    }
    return 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-500/40 shadow-sm';
  };

  return (
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gelişmiş Belge & Format Dönüştürücü"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-slate-900 dark:text-slate-100 animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/90 dark:bg-slate-950/60 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>Gelişmiş Belge &amp; Format Dönüştürücü</span>
              <span className="text-[11px] bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-500/30">
                ECMA-376 &amp; Vektör
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              İki yönlü dönüşüm: Word, Excel, PowerPoint, Görsel ZIP ve Vektör Tablolar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Dönüştürücüyü kapat"
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Wrapped Tab Navigation — zero horizontal scrollbar */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 px-5 py-3 bg-slate-50/60 dark:bg-slate-950/30 shrink-0">
          {CONVERSION_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors ${
                  isActive
                    ? getTabActiveClasses(tab.accent)
                    : 'bg-white dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 min-h-0">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700/50 rounded-lg text-red-700 dark:text-red-300 text-xs">
              {error}
            </div>
          )}

          {!pdfBytes && ['pdf-to-docx', 'pdf-to-xlsx', 'pdf-to-img', 'pdf-to-pptx'].includes(activeTab) && (
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950/80 border border-dashed border-indigo-400 dark:border-indigo-500/60 rounded-xl flex items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {localPdfName ? `Seçili PDF: ${localPdfName}` : 'Dönüştürülecek PDF dosyasını seçin'}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {localPdfName
                    ? `${Math.round((localPdfBytes?.byteLength || 0) / 1024)} KB hazır — aşağıdan dönüştürmeyi başlatabilirsiniz.`
                    : 'Açık çalışma alanı yok; bilgisayarınızdan doğrudan bir PDF seçerek dönüştürebilirsiniz.'}
                </div>
              </div>
              <label className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap transition-colors">
                {localPdfName ? 'Değiştir' : 'PDF Seç'}
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="sr-only"
                  onChange={handleLocalPdfUpload}
                />
              </label>
            </div>
          )}

          {/* TAB: PDF to DOCX */}
          {activeTab === 'pdf-to-docx' && (
            <div className="space-y-4">
              <div className="p-4 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/40 rounded-xl space-y-2 text-xs">
                <p className="font-semibold text-sm text-indigo-900 dark:text-indigo-200">
                  PDF&apos;i Düzenlenebilir Microsoft Word (.docx) Dosyasına Dönüştürün
                </p>
                <p className="text-slate-700 dark:text-slate-300">
                  Belgedeki tüm sayfaları, başlık hiyerarşisini (H1/H2), paragrafları, madde işaretlerini ve tabloları tarayıp standart OpenXML (.docx) belgesine dönüştürür.
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
                <p className="text-slate-900 dark:text-slate-200 font-medium">Özellikler &amp; Uyumluluk:</p>
                <ul className="space-y-1 list-disc list-inside text-slate-700 dark:text-slate-300">
                  <li>Başlık, paragraf ve madde imleri otomatik ayrıştırılır.</li>
                  <li>Türkçe karakterler (ç, ğ, ı, ö, ş, ü, İ) eksiksiz korunur.</li>
                  <li>Sayfa sonları ve çok sütunlu tablolar koordinat hizalı Word hücrelerine dönüştürülür.</li>
                  <li>%100 yerel işlenir; belgeniz cihazınızdan dışarı çıkmaz.</li>
                </ul>
              </div>

              <button
                type="button"
                disabled={loading || !effectivePdfBytes}
                onClick={handlePdfToDocx}
                className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all shadow-lg shadow-indigo-600/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (progressText || 'Word Belgesi Oluşturuluyor...') : 'Word Belgesi Olarak İndir (.docx)'}
              </button>
            </div>
          )}

          {/* TAB: DOCX to PDF */}
          {activeTab === 'docx-to-pdf' && (
            <div className="space-y-4">
              <div className="p-4 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/40 rounded-xl space-y-2 text-xs">
                <p className="font-semibold text-sm text-indigo-900 dark:text-indigo-200">
                  Word (.docx) Belgelerini Vektörel PDF&apos;e Dönüştürün
                </p>
                <p className="text-slate-700 dark:text-slate-300">
                  .docx dosyanızı doğrudan tarayıcınızda okuyarak standart kenar boşluklu, A4 boyutlu ve kalın/italik stilleri koruyan vektörel PDF üretir.
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Word Belgesi Seçin (.docx)
                </label>
                <input
                  type="file"
                  accept=".docx"
                  onChange={handleDocxUpload}
                  className="w-full text-xs text-slate-600 dark:text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-2"
                />
                {docxFile && (
                  <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1.5 font-medium">
                    ✓ Seçildi: {docxFile.name} ({(docxFile.size / 1024).toFixed(1)} KB)
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={loading || !docxFile}
                  onClick={() => handleDocxToPdf(false)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all shadow-lg shadow-indigo-600/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (progressText || 'Dönüştürülüyor...') : 'PDF Olarak İndir'}
                </button>
                {onOpenConvertedPdf && (
                  <button
                    type="button"
                    disabled={loading || !docxFile}
                    onClick={() => handleDocxToPdf(true)}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs transition-all border border-slate-300 dark:border-slate-700 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    Atölyede Aç &amp; Düzenle
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB: Excel / CSV to PDF */}
          {activeTab === 'xlsx-to-pdf' && (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-xl space-y-2 text-xs">
                <p className="font-semibold text-sm text-emerald-900 dark:text-emerald-200">
                  Excel ve CSV Tablolarını Kusursuz PDF&apos;e Dönüştürün
                </p>
                <p className="text-slate-700 dark:text-slate-300">
                  .xlsx ve .csv elektronik tablolarınızı okuyarak otomatik sütun genişlikleri, sayfa numaraları, zebra satırları ve tekrarlanan başlıklarla sayfalanmış A4 PDF üretir.
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Excel veya CSV Dosyası Seçin (.xlsx, .csv)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.csv,.tsv"
                  onChange={handleExcelUpload}
                  className="w-full text-xs text-slate-600 dark:text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 cursor-pointer bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-2"
                />
                {excelFile && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1.5 font-medium">
                    ✓ Seçildi: {excelFile.name} ({(excelFile.size / 1024).toFixed(1)} KB)
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Sayfa Yönü (Oryantasyon)
                  </label>
                  <select
                    value={excelOrientation}
                    onChange={(e: any) => setExcelOrientation(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="auto">Otomatik (Genişliğe Göre)</option>
                    <option value="landscape">Yatay / Landscape (Geniş Tablolar İçin)</option>
                    <option value="portrait">Dikey / Portrait</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Tablo Teması &amp; Başlık
                  </label>
                  <select
                    value={excelTheme}
                    onChange={(e: any) => setExcelTheme(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="slate">Modern Slate (Koyu Başlık &amp; Zebra)</option>
                    <option value="corporate">Kurumsal Lacivert (Resmi Rapor)</option>
                    <option value="minimal">Sade Minimal (Beyaz &amp; İnce Çizgili)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  id="excelRowNums"
                  checked={excelShowRowNumbers}
                  onChange={(e) => setExcelShowRowNumbers(e.target.checked)}
                  className="rounded accent-emerald-600 cursor-pointer"
                />
                <label htmlFor="excelRowNums" className="cursor-pointer">
                  Satır numaralarını göster (# 1, 2, 3...)
                </label>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={loading || !excelFile}
                  onClick={() => handleExcelToPdf(false)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {loading ? 'Dönüştürülüyor...' : 'PDF Olarak İndir'}
                </button>

                {onOpenConvertedPdf && (
                  <button
                    type="button"
                    disabled={loading || !excelFile}
                    onClick={() => handleExcelToPdf(true)}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs border border-slate-300 dark:border-slate-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    Atölyede Aç &amp; İmzala
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB: PDF to Images */}
          {activeTab === 'pdf-to-img' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Görüntü Formatı
                  </label>
                  <select
                    value={imgFormat}
                    onChange={(e: any) => setImgFormat(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value="png">PNG (Kayıpsız &amp; Şeffaf)</option>
                    <option value="jpeg">JPG (Kompakt Dosya Boyutu)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Çözünürlük (DPI)
                  </label>
                  <select
                    value={imgDpi}
                    onChange={(e: any) => setImgDpi(Number(e.target.value))}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value={72}>72 DPI (Hızlı &amp; Küçük)</option>
                    <option value={150}>150 DPI (Standart Kalite)</option>
                    <option value={300}>300 DPI (Baskı &amp; Yüksek Çözünürlük)</option>
                  </select>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                Tüm sayfalar bağımsız yüksek çözünürlüklü görsel dosyalarına dönüştürülerek tek bir .zip arşivi olarak indirilir.
              </p>
              <button
                type="button"
                disabled={loading || !effectivePdfBytes}
                onClick={handlePdfToImg}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50"
              >
                {loading ? progressText || 'Dönüştürülüyor...' : 'Görüntü Arşivini İndir (.zip)'}
              </button>
            </div>
          )}

          {/* TAB: Images to PDF */}
          {activeTab === 'img-to-pdf' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Görselleri Seçin (Birden Fazla Seçilebilir)
                </label>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="w-full text-xs text-slate-600 dark:text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-500 cursor-pointer bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-2"
                />
              </div>

              {selectedImages.length > 0 && (
                <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800 max-h-32 overflow-y-auto space-y-1">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Seçilen Görseller ({selectedImages.length}):
                  </div>
                  {selectedImages.map((img, i) => (
                    <div key={i} className="text-xs text-slate-600 dark:text-slate-400 flex justify-between">
                      <span>{i + 1}. {img.name}</span>
                      <span className="uppercase text-[10px] text-slate-500">{img.type}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Sayfa Boyutu
                  </label>
                  <select
                    value={imgPdfSize}
                    onChange={(e: any) => setImgPdfSize(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <option value="A4">Standart A4</option>
                    <option value="Letter">Letter</option>
                    <option value="fit-image">Görsele Göre Uyarla</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Yönlendirme
                  </label>
                  <select
                    value={imgPdfOrientation}
                    onChange={(e: any) => setImgPdfOrientation(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <option value="auto">Otomatik</option>
                    <option value="portrait">Dikey (Portrait)</option>
                    <option value="landscape">Yatay (Landscape)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Kenar Boşluğu ({imgPdfMargin}pt)
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="50"
                    value={imgPdfMargin}
                    onChange={(e) => setImgPdfMargin(Number(e.target.value))}
                    className="w-full accent-blue-600 mt-2"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={loading || selectedImages.length === 0}
                onClick={handleImgToPdf}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50"
              >
                {loading ? 'PDF Birleştiriliyor...' : 'Görsellerden PDF Oluştur'}
              </button>
            </div>
          )}

          {/* TAB: PDF to Excel */}
          {activeTab === 'pdf-to-xlsx' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Excel Çalışma Sayfası Adı
                </label>
                <input
                  type="text"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  maxLength={31}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  placeholder="Veriler"
                />
              </div>
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                <p><strong className="text-slate-900 dark:text-slate-200">Akıllı Hücre Ayrıştırma:</strong> Belgedeki satırlar ve X koordinat sütun hizalamaları taranarak standart ECMA-376 OpenXML (.xlsx) tablosuna dönüştürülür.</p>
                <p>Başında sıfır olan telefon/kod alanları metin olarak korunur; sayfa sonları otomatik ayrılır.</p>
              </div>
              <button
                type="button"
                disabled={loading || !effectivePdfBytes}
                onClick={handlePdfToExcel}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50"
              >
                {loading ? 'Tablo Oluşturuluyor...' : 'Excel Tablosu Olarak İndir (.xlsx)'}
              </button>
            </div>
          )}

          {/* TAB: PDF to PPTX */}
          {activeTab === 'pdf-to-pptx' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                <p><strong className="text-slate-900 dark:text-slate-200">ECMA-376 PowerPoint (.pptx):</strong> Her bir PDF sayfası 16:9 geniş ekran slaytlara yerleştirilir; uzun sayfalar kesilmeden devam slaytlarına bölünür.</p>
                <p>Başlık ve gövde metinleri düzenlenebilir OpenXML şekilleri olarak aktarılır.</p>
              </div>
              <button
                type="button"
                disabled={loading || !effectivePdfBytes}
                onClick={handlePdfToPptx}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50"
              >
                {loading ? 'Sunum Hazırlanıyor...' : 'PowerPoint Sunumu İndir (.pptx)'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
