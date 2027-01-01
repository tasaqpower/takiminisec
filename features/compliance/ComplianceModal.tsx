import React, { useState, useEffect, useRef } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import {
  convertToPdfA2b,
  auditAccessibility,
  autoFixAccessibility,
} from './complianceEngine';
import type {
  AccessibilityReport,
} from './complianceTypes';

interface ComplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  pdfBytes: Uint8Array | null;
  onApply: (modifiedPdfBytes: Uint8Array, options?: { keepOpen?: boolean }) => void;
}

export const ComplianceModal: React.FC<ComplianceModalProps> = ({
  isOpen,
  onClose,
  pdfBytes,
  onApply,
}) => {
  const [activeTab, setActiveTab] = useState<'pdfa' | 'a11y'>('pdfa');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // PDF/A state
  const [docTitle, setDocTitle] = useState('Resmi Arşiv Dokümanı');
  const [docAuthor, setDocAuthor] = useState('Forma Kullanıcısı');
  const [docLang, setDocLang] = useState('tr-TR');

  // Output bytes produced inside this modal session for direct download
  const [compliantPdfBytes, setCompliantPdfBytes] = useState<Uint8Array | null>(null);
  const [compliantKind, setCompliantKind] = useState<'pdfa' | 'a11y' | null>(null);
  const lastAppliedBytesRef = useRef<Uint8Array | null>(null);

  // Accessibility state
  const [report, setReport] = useState<AccessibilityReport | null>(null);
  const [autoFixApplied, setAutoFixApplied] = useState(false);

  // Reset stale modal state when closed or opened with a different external PDF
  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setReport(null);
      setCompliantPdfBytes(null);
      setCompliantKind(null);
      setAutoFixApplied(false);
      lastAppliedBytesRef.current = null;
      return;
    }

    if (pdfBytes && pdfBytes !== lastAppliedBytesRef.current) {
      setReport(null);
      setError(null);
      setCompliantPdfBytes(null);
      setCompliantKind(null);
      setAutoFixApplied(false);
    }
  }, [isOpen, pdfBytes]);

  const handleRunAudit = async (bytesOverride?: Uint8Array | null) => {
    const source = bytesOverride ?? compliantPdfBytes ?? pdfBytes;
    if (!source) return;
    try {
      setLoading(true);
      setError(null);
      const res = await auditAccessibility(source);
      setReport(res);
    } catch (err: any) {
      setError('Erişilebilirlik analizi hatası: ' + (err.message || String(err)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'a11y' && (compliantPdfBytes || pdfBytes) && !report) {
      handleRunAudit();
    }
  }, [isOpen, activeTab, pdfBytes, compliantPdfBytes, report]);

  if (!isOpen) return null;

  const handleDownloadPdf = (bytes: Uint8Array, suffix: string) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forma_${suffix}_${Date.now()}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleConvertToPdfA = async () => {
    const source = compliantPdfBytes ?? pdfBytes;
    if (!source) {
      setError('Lütfen önce bir PDF belgesi açın.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const pdfABytes = await convertToPdfA2b(source, {
        title: docTitle,
        author: docAuthor,
        language: docLang,
      });
      lastAppliedBytesRef.current = pdfABytes;
      setCompliantPdfBytes(pdfABytes);
      setCompliantKind('pdfa');
      onApply(pdfABytes, { keepOpen: true });
    } catch (err: any) {
      setError('PDF/A dönüştürme hatası: ' + (err.message || String(err)));
    } finally {
      setLoading(false);
    }
  };

  const handleAutoFix = async () => {
    const source = compliantPdfBytes ?? pdfBytes;
    if (!source) return;
    try {
      setLoading(true);
      setError(null);
      const fixedBytes = await autoFixAccessibility(source, {
        title: docTitle,
        language: docLang,
      });
      lastAppliedBytesRef.current = fixedBytes;
      setCompliantPdfBytes(fixedBytes);
      setCompliantKind('a11y');
      const updatedReport = await auditAccessibility(fixedBytes);
      setReport(updatedReport);
      setAutoFixApplied(true);
      onApply(fixedBytes, { keepOpen: true });
    } catch (err: any) {
      setError('Otomatik düzeltme hatası: ' + (err.message || String(err)));
    } finally {
      setLoading(false);
    }
  };

  const handleExportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `erisilebilirlik_raporu_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-emerald-600 dark:text-emerald-400 border-emerald-500';
    if (score >= 70) return 'text-amber-600 dark:text-amber-400 border-amber-500';
    return 'text-red-600 dark:text-red-400 border-red-500';
  };

  const hasFixableIssues = Boolean(
    report?.issues.some((i) =>
      ['title-missing', 'display-doc-title-missing', 'lang-missing', 'form-tooltips'].includes(i.id)
    )
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              PDF/A Hazırlama ve Erişilebilirlik Denetimi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ISO 19005-2 PDF/A-2b arşiv ön koşulları (sRGB ICC + XMP) ve WCAG 2.1 AA / PDF/UA-1 denetimi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            aria-label="Kapat"
          >
            ✕
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-6 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab('pdfa')}
            className={`pb-3 px-4 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'pdfa'
                ? 'border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            PDF/A-2b Hazırlığı
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('a11y');
              handleRunAudit();
            }}
            className={`pb-3 px-4 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'a11y'
                ? 'border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Erişilebilirlik Raporu (WCAG)
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700/50 rounded-lg text-red-700 dark:text-red-300 text-xs">
              {error}
            </div>
          )}

          {activeTab === 'pdfa' ? (
            <div className="space-y-4">
              {compliantPdfBytes && compliantKind === 'pdfa' && (
                <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1 text-xs">
                      <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                        PDF/A-2b Ön Koşulları Uygulandı
                      </div>
                      <p className="text-emerald-800 dark:text-emerald-300/90 leading-relaxed">
                        <strong>Gömülenler:</strong> sRGB IEC61966-2.1 ICC renk profili (<code>/DestOutputProfile</code>, <code>/N 3</code>), XMP <code>pdfaid:part=2</code> / <code>conformance=B</code> akışı, belge dili (<code>{docLang}</code>), başlık/yazar üstverisi, <code>DisplayDocTitle</code> ve zararlı JavaScript/OpenAction temizliği.
                      </p>
                      <p className="text-emerald-800/90 dark:text-emerald-300/80 leading-relaxed">
                        <strong>Harici Doğrulama Gerektirenler:</strong> Tüm gömülü yazı tiplerinin tam alt-küme (font subset) uyumluluğu ve karmaşık renk/şeffaflık profilleri için <strong>veraPDF</strong> veya <strong>Adobe Acrobat Preflight</strong> ile son kontrol önerilir.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(compliantPdfBytes, 'pdfa2b')}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>PDF/A-2b Belgesini İndir</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Belge Başlığı (Title)
                  </label>
                  <input
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Yazar / Kurum (Author)
                  </label>
                  <input
                    type="text"
                    value={docAuthor}
                    onChange={(e) => setDocAuthor(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Belge Dili (ISO Lang)
                </label>
                <select
                  value={docLang}
                  onChange={(e) => setDocLang(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                >
                  <option value="tr-TR">Türkçe (tr-TR)</option>
                  <option value="en-US">İngilizce (en-US)</option>
                  <option value="de-DE">Almanca (de-DE)</option>
                  <option value="fr-FR">Fransızca (fr-FR)</option>
                </select>
              </div>

              {/* Checklist */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  ISO 19005-2 PDF/A-2b Kapsam Özeti:
                </div>
                <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                    <span>
                      Geçerli <strong>sRGB IEC61966-2.1 ICC profil akışı</strong> (<code className="text-blue-600 dark:text-blue-400">/DestOutputProfile</code>, <code className="text-blue-600 dark:text-blue-400">/N 3</code>) OutputIntents içine gömülür
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                    <span>
                      Resmi XMP PDF/A-2b metadata şeması (<code className="text-blue-600 dark:text-blue-400">{`pdfaid:part="2"`}</code>, <code className="text-blue-600 dark:text-blue-400">{`conformance="B"`}</code>) eklenir
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                    <span>Yasaklı JavaScript ve otomatik açılış eylemleri (OpenAction) temizlenir; belge dili ve başlık üstverisi yazılır</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 dark:text-amber-400">ℹ</span>
                    <span>Gerçek <code className="text-slate-700 dark:text-slate-300">/StructTreeRoot</code> olmadan sahte <code className="text-slate-700 dark:text-slate-300">/Marked true</code> etiketi yazılmaz</span>
                  </li>
                </ul>
              </div>

              <div className="p-2.5 bg-amber-50/70 dark:bg-slate-950/80 rounded border border-amber-200 dark:border-slate-800 text-[11px] text-amber-800 dark:text-amber-400/90 leading-relaxed">
                ℹ️ <strong className="text-amber-900 dark:text-amber-300">Standart Notu:</strong> Bu işlem sRGB ICC OutputIntent, XMP PDF/A-2b üstverisi ve güvenlik temizliğini belgeye gömer. Tüm yazı tiplerinin tam alt-küme gömülmesi ve resmi ISO 19005-2 sertifikasyonu için veraPDF veya Adobe Acrobat Preflight ile harici doğrulama yapılmalıdır.
              </div>

              <button
                type="button"
                onClick={handleConvertToPdfA}
                disabled={loading || !pdfBytes}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 text-white text-sm font-medium rounded-lg transition-colors shadow-sm"
              >
                {loading ? 'Dönüştürülüyor...' : 'PDF/A-2b Ön Koşullarını Uygula'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {autoFixApplied && compliantPdfBytes && (
                <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <span>
                    ✓ Otomatik düzeltilebilir erişilebilirlik alanları (Başlık, Dil, DisplayDocTitle, Form /TU ipuçları) güncellendi.
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(compliantPdfBytes, 'erisilebilir')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Düzeltilmiş PDF İndir</span>
                  </button>
                </div>
              )}

              {/* Score Header */}
              {report && (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-4">
                    <div
                      className={`w-14 h-14 rounded-full border-4 flex items-center justify-center font-bold text-lg shrink-0 ${getScoreColor(
                        report.score
                      )}`}
                    >
                      {report.score}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Erişilebilirlik Skoru
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {report.score >= 90
                          ? 'Mükemmel — Belge WCAG 2.1 AA kriterlerine büyük oranda uygundur.'
                          : report.score >= 70
                          ? 'İyi — Bazı ekran okuyucu / yapısal uyarılar tespit edildi.'
                          : 'Kritik — Ekran okuyucu uyumluluğu için düzeltmeler önerilir.'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs rounded border border-slate-300 dark:border-slate-700 transition-colors"
                    >
                      JSON Rapor
                    </button>
                    {hasFixableIssues && (
                      <button
                        type="button"
                        onClick={handleAutoFix}
                        disabled={loading}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded transition-colors"
                      >
                        Otomatik Düzelt
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Issues List */}
              {report && (
                <div className="space-y-3">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tespit Edilen Maddeler ({report.issues.length}):
                  </div>

                  {report.issues.length === 0 ? (
                    <div className="p-6 text-center bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 text-xs">
                      ✓ Tebrikler! Belgede hiçbir erişilebilirlik ihlali bulunamadı.
                    </div>
                  ) : (
                    report.issues.map((issue) => (
                      <div
                        key={issue.id}
                        className={`p-3 rounded-lg border text-xs space-y-1 ${
                          issue.severity === 'error'
                            ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-800/50 text-red-900 dark:text-red-200'
                            : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {issue.rule}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase shrink-0 ${
                              issue.severity === 'error'
                                ? 'bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300'
                                : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {issue.severity === 'error' ? 'Hata' : 'Uyarı'}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{issue.description}</p>
                        <p className="text-slate-600 dark:text-slate-400 pt-1">
                          💡 <strong className="text-slate-800 dark:text-slate-300">Öneri:</strong>{' '}
                          {issue.fixRecommendation}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/80">
          <div>
            {compliantPdfBytes && (
              <button
                type="button"
                onClick={() =>
                  handleDownloadPdf(
                    compliantPdfBytes,
                    compliantKind === 'pdfa' ? 'pdfa2b' : 'erisilebilir'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Uyumlu PDF İndir</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};
