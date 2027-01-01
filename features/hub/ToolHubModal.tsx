import React, { useState, useEffect } from 'react';
import {
  Camera,
  Stamp,
  MessageSquare,
  GitCompare,
  Layers3,
  Bookmark,
  Crop,
  FileSpreadsheet,
  KeyRound,
  CheckCheck,
  Search,
  Sparkles,
  Eraser,
  EyeOff,
  ScanText,
  FormInput,
  FileText,
  Archive,
} from 'lucide-react';

export type ProfessionalToolId =
  | 'scanner'
  | 'decoration'
  | 'watermark-removal'
  | 'annotations'
  | 'compare'
  | 'batch'
  | 'navigation'
  | 'page-sizing'
  | 'conversion'
  | 'signature'
  | 'compliance'
  | 'stamp'
  | 'kvkk'
  | 'enhancer'
  | 'ocr'
  | 'forms'
  | 'properties'
  | 'compress';

interface ToolHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTool: (toolId: ProfessionalToolId) => void;
}

interface ToolDefinition {
  id: ProfessionalToolId;
  title: string;
  category: 'Önemli Araçlar' | 'Dönüşümler' | 'İnceleme & Düzenleme' | 'Güvenlik & Standartlar';
  description: string;
  badge?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const TOOLS: ToolDefinition[] = [
  {
    id: 'enhancer',
    title: 'Belge & Görsel Netleştirici',
    category: 'Önemli Araçlar',
    description: 'Bulanık taranmış evrakları ve fotoğrafları netleştirin; soluk yazıları koyulaştırıp arka planı temizleyin.',
    badge: 'Yeni',
    icon: Sparkles,
  },
  {
    id: 'scanner',
    title: 'Belge Tarayıcı & İyileştirme',
    category: 'Önemli Araçlar',
    description: 'Kamera veya görselden 4 noktalı köşe düzeltme, perspektif yamukluk giderme, gölge temizleme ve kontrast filtreleri.',
    badge: 'Paket 1',
    icon: Camera,
  },
  {
    id: 'decoration',
    title: 'Filigran, Sayfa No & Üst/Alt Bilgi',
    category: 'İnceleme & Düzenleme',
    description: 'Metin/görsel filigran, Romen rakamları (i, ii) veya alfabetik sayfa numaralandırma, 9 konumlu üst ve alt bilgiler.',
    badge: 'Paket 2',
    icon: Stamp,
  },
  {
    id: 'page-sizing',
    title: 'Sayfa Kırpma & Yeniden Boyutlandırma',
    category: 'Önemli Araçlar',
    description: 'ISO 32000 /CropBox kırpma, otomatik beyaz boşluk kırpma, A3/A4/A5/Letter orantılı vektör ölçekleme.',
    badge: 'Paket 7',
    icon: Crop,
  },
  {
    id: 'navigation',
    title: 'İçindekiler, Yer İmleri & Bağlantılar',
    category: 'İnceleme & Düzenleme',
    description: 'Tıklanabilir PDF içindekiler tablosu (TOC), hiyerarşik PDF Outlines yer imleri ağacı ve güvenli dış link doğrulayıcı.',
    badge: 'Paket 6',
    icon: Bookmark,
  },
  {
    id: 'watermark-removal',
    title: 'Filigran & Damga Kaldırma',
    category: 'İnceleme & Düzenleme',
    description: 'Belgedeki tekrar eden metin/görsel filigranları, taslak damgalarını vektörel düzeyde temizler.',
    badge: 'Yeni',
    icon: Eraser,
  },
  {
    id: 'annotations',
    title: 'Yorum & İnceleme Araçları',
    category: 'İnceleme & Düzenleme',
    description: 'Acrobat uyumlu metin notları, fosforlu sarı vurgular, alt/üst çizgi, çizim damgaları ve yorum özeti dışa aktarma.',
    badge: 'Paket 3',
    icon: MessageSquare,
  },
  {
    id: 'compare',
    title: 'İki PDF Belgesini Karşılaştır',
    category: 'İnceleme & Düzenleme',
    description: 'LCS metin farkları, piksel tamponu görsel bindirme ve yan yana karşılaştırmalı HTML/PDF raporu.',
    badge: 'Paket 4',
    icon: GitCompare,
  },
  {
    id: 'conversion',
    title: 'Gelişmiş Format Dönüşümleri',
    category: 'Dönüşümler',
    description: 'PDF ↔ Word (.docx), Excel (.xlsx), PowerPoint (.pptx), Görsel ZIP ve Excel tablolarından sayfalanmış PDF üretimi.',
    badge: 'Paket 8',
    icon: FileSpreadsheet,
  },
  {
    id: 'batch',
    title: 'Toplu Dosya İşlemleri (Batch)',
    category: 'Dönüşümler',
    description: 'Birden çok PDF dosyasını eşzamanlı dönüştürün, sıkıştırın, filigranlayın; hata izolasyonu ve ZIP paketi.',
    badge: 'Paket 5',
    icon: Layers3,
  },
  {
    id: 'signature',
    title: 'Sertifika Tabanlı Dijital İmza',
    category: 'Güvenlik & Standartlar',
    description: 'ISO 32000-1 PPKLite PKCS#7 ayrılmış dijital imza, PKCS#12 (.p12/.pfx) sertifika, kriptografik bütünlük doğrulama.',
    badge: 'Paket 9',
    icon: KeyRound,
  },
  {
    id: 'compliance',
    title: 'PDF/A Arşiv & Erişilebilirlik (WCAG)',
    category: 'Güvenlik & Standartlar',
    description: 'ISO 19005-2 PDF/A-2b sRGB profil dönüştürücü, WCAG 2.1 AA erişilebilirlik skoru (0-100) ve tek tıkla düzeltme.',
    badge: 'Paket 10',
    icon: CheckCheck,
  },
  {
    id: 'stamp',
    title: 'Kurumsal Kaşe & Mühür Atölyesi',
    category: 'İnceleme & Düzenleme',
    description: 'Resmi standartlarda Aslı Gibidir, Onaylandı veya şirket unvanlı yuvarlak mühür ve kaşe oluşturun, belgeye damgalayın.',
    badge: 'Yeni',
    icon: Stamp,
  },
  {
    id: 'kvkk',
    title: 'KVKK Sansür, Şifreleme & Güvenlik',
    category: 'Güvenlik & Standartlar',
    description: 'TC Kimlik, IBAN ve kart bilgilerini kalıcı maskeleyin, üstverileri temizleyin, ISO 32000 AES-256 parola koyun veya kilidi açın.',
    badge: 'AES-256',
    icon: EyeOff,
  },
  {
    id: 'ocr',
    title: 'Çevrimdışı Türkçe OCR (Metin Tanıma)',
    category: 'Önemli Araçlar',
    description: 'Taranmış PDF ve görselleri doğrudan düzenlenebilir metinlere ve aranabilir Türkçe PDF belgesine dönüştürün.',
    badge: 'Tesseract',
    icon: ScanText,
  },
  {
    id: 'forms',
    title: 'İnteraktif Form Tasarla & Doldur (AcroForm)',
    category: 'İnceleme & Düzenleme',
    description: 'PDF üzerinde metin kutusu, onay kutusu, açılır liste ve tarih alanları tasarlayın veya mevcut formları doldurun.',
    badge: 'AcroForm',
    icon: FormInput,
  },
  {
    id: 'compress',
    title: 'PDF Boyutunu Sıkıştır & Optimize Et',
    category: 'Önemli Araçlar',
    description: 'Kayıpsız nesne akışı veya akıllı görsel sıkıştırma ile metinleri bozmadan dosya boyutunu küçültün.',
    badge: 'Optimize',
    icon: Archive,
  },
  {
    id: 'properties',
    title: 'Belge Özellikleri & Üstveri Düzenleyici',
    category: 'Güvenlik & Standartlar',
    description: 'Sayfa ölçüleri (mm/pt), PDF sürümü, başlık, yazar, konu ve anahtar kelimeleri görüntüleyip düzenleyin (Ctrl+I).',
    badge: 'Ctrl+I',
    icon: FileText,
  },
];

export const ToolHubModal: React.FC<ToolHubModalProps> = ({
  isOpen,
  onClose,
  onSelectTool,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setSelectedCategory('all');
    }
  }, [isOpen]);

  // Handle ESC or Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredTools = TOOLS.filter((tool) => {
    if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
    const query = searchQuery.toLocaleLowerCase('tr-TR').trim();
    if (!query) return true;
    return (
      tool.title.toLocaleLowerCase('tr-TR').includes(query) ||
      tool.description.toLocaleLowerCase('tr-TR').includes(query) ||
      tool.category.toLocaleLowerCase('tr-TR').includes(query)
    );
  });

  const categories = Array.from(new Set(filteredTools.map((t) => t.category)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70 backdrop-blur-md p-4">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Header & Search */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-600/20 border border-blue-200 dark:border-blue-500/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <Sparkles size={16} />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Forma Profesyonel Atölye Araçları</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-block text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0">
                ESC ile kapat
              </span>
              <button
                onClick={onClose}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Araç veya özellik ara (örn. 'İmza', 'Filigran', 'Excel', 'Netleştir', 'Word')..."
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 mt-3 overflow-x-auto pb-1 text-xs scrollbar-none">
            {['all', 'Önemli Araçlar', 'Dönüşümler', 'İnceleme & Düzenleme', 'Güvenlik & Standartlar'].map((cat) => {
              const label = cat === 'all' ? 'Tüm Araçlar' : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
                    selectedCategory === cat
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tools Grid */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-white dark:bg-slate-900">
          {filteredTools.length === 0 ? (
            <div className="p-12 text-center text-slate-500 dark:text-slate-400 text-sm">
              Aranan terime uygun araç bulunamadı.
            </div>
          ) : (
            categories.map((category) => (
              <div key={category} className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {category}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredTools
                    .filter((t) => t.category === category)
                    .map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={tool.id}
                          onClick={() => {
                            onSelectTool(tool.id);
                            onClose();
                          }}
                          className="flex items-start gap-3.5 p-3.5 bg-slate-50/80 dark:bg-slate-950/60 hover:bg-blue-50/70 dark:hover:bg-blue-950/20 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/50 rounded-xl text-left transition-all group"
                        >
                          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-transparent group-hover:bg-blue-100 dark:group-hover:bg-blue-600/20 text-slate-600 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors flex-shrink-0">
                            <Icon size={18} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-sm font-medium text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors truncate">
                                {tool.title}
                              </span>
                              {tool.badge && (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300/70 dark:border-slate-700 font-mono whitespace-nowrap shrink-0">
                                  {tool.badge}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {tool.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/90 text-xs text-slate-600 dark:text-slate-400">
          <span>Tüm işlemler %100 yerel ve gizli çalışır (Sıfır Bulut Sızıntısı)</span>
          <span className="font-mono text-slate-500 whitespace-nowrap shrink-0">10 / 10 Paket Aktif</span>
        </div>
      </div>
    </div>
  );
};
