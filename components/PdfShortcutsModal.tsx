"use client";

import React from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Keyboard } from "lucide-react";

interface PdfShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUT_GROUPS: { title: string; items: { keys: string; desc: string }[] }[] = [
  {
    title: "Araç Seçimi",
    items: [
      { keys: "V", desc: "Seç / Düzenle aracı" },
      { keys: "T", desc: "Metin ekle" },
      { keys: "W", desc: "Kapat / Beyazlat" },
      { keys: "R", desc: "Şekil çiz (Dikdörtgen / Ok / Daire)" },
      { keys: "H", desc: "Fosforlu vurgu" },
      { keys: "P", desc: "Serbest çizim kalemi" },
      { keys: "N", desc: "Yapışkan not / yorum ekle" },
      { keys: "X", desc: "Kalıcı sansür (Redaction)" },
      { keys: "L", desc: "Köprü / Bağlantı ekle" },
      { keys: "S", desc: "İmza yerleştir" },
    ],
  },
  {
    title: "Görünüm & Gezinme",
    items: [
      { keys: "Ctrl + + / -", desc: "Yakınlaştır / Uzaklaştır" },
      { keys: "Ctrl + Tekerlek", desc: "Hassas yakınlaştırma" },
      { keys: "Ctrl + 0", desc: "Sayfayı genişliğe sığdır" },
      { keys: "Space + Sürükle", desc: "El aracı ile sayfada gezin" },
      { keys: "PageUp / PageDown", desc: "Önceki / Sonraki sayfa" },
      { keys: "\\", desc: "Orijinal belge önizlemesi (Önce / Sonra)" },
    ],
  },
  {
    title: "Düzenleme & Dosya",
    items: [
      { keys: "Ctrl + Z / Ctrl + Y", desc: "Geri al / Yinele" },
      { keys: "Ctrl + C / Ctrl + V", desc: "Öğeyi veya ekran görüntüsünü yapıştır" },
      { keys: "Ctrl + D", desc: "Seçili öğeleri çoğalt" },
      { keys: "Delete / Backspace", desc: "Seçili öğeyi sil" },
      { keys: "Ok Tuşları / Shift+Ok", desc: "1 pt / 10 pt hassas taşıma" },
      { keys: "Alt + Sürükle", desc: "Manyetik hizalamayı geçici kapat" },
      { keys: "Ctrl + F", desc: "Bul ve Değiştir" },
      { keys: "Ctrl + K", desc: "Tüm Profesyonel Araçlar (Hub)" },
      { keys: "Ctrl + S", desc: "Dışa aktar / Kaydet" },
      { keys: "Ctrl + P", desc: "Belgeyi yazdır" },
      { keys: "Ctrl + I", desc: "Belge özellikleri & Metadata" },
    ],
  },
];

export function PdfShortcutsModal({ open, onOpenChange }: PdfShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-h-[86vh] overflow-y-auto text-slate-900 dark:text-slate-100">
        <DialogTitle className="text-lg font-semibold flex items-center gap-2">
          <Keyboard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          Klavye Kısayolları
        </DialogTitle>
        <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
          Adobe Acrobat &amp; Figma standardında hızlı düzenleme kısayolları.
        </DialogDescription>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
          {SHORTCUT_GROUPS.map((group) => (
            <div
              key={group.title}
              className={`p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2 ${
                group.title === "Düzenleme & Dosya" ? "md:col-span-2" : ""
              }`}
            >
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {group.title}
              </h3>
              <div className={group.title === "Düzenleme & Dosya" ? "grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5" : "space-y-1.5"}>
                {group.items.map((item) => (
                  <div key={item.keys} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{item.desc}</span>
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 whitespace-nowrap shadow-2xs">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
