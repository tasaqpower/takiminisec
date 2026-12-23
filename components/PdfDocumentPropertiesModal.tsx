"use client";

import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { FileText, ShieldCheck, Lock, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  getPdfMetadata,
  updatePdfMetadata,
  type PdfMetadata,
} from "@/features/security/metadataSanitizer";

interface PdfDocumentPropertiesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pdfBytes: Uint8Array | null;
  fileName: string;
  onApplyMetadata: (updatedBytes: Uint8Array) => Promise<void> | void;
}

function formatBytes(n?: number): string {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function PdfDocumentPropertiesModal({
  open,
  onOpenChange,
  pdfBytes,
  fileName,
  onApplyMetadata,
}: PdfDocumentPropertiesModalProps) {
  const [meta, setMeta] = useState<PdfMetadata | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [subject, setSubject] = useState("");
  const [keywords, setKeywords] = useState("");
  const [creator, setCreator] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !pdfBytes) return;
    let active = true;
    void getPdfMetadata(pdfBytes)
      .then((m) => {
        if (!active) return;
        setMeta(m);
        setTitle(m.title || "");
        setAuthor(m.author || "");
        setSubject(m.subject || "");
        setKeywords((m.keywords || []).join(", "));
        setCreator(m.creator || "");
      })
      .catch(() => {
        if (active) setMeta(null);
      });
    return () => {
      active = false;
    };
  }, [open, pdfBytes]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfBytes) return;
    setSaving(true);
    try {
      const updated = await updatePdfMetadata(pdfBytes, {
        title: title.trim(),
        author: author.trim(),
        subject: subject.trim(),
        keywords: keywords
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean),
        creator: creator.trim(),
      });
      await onApplyMetadata(updated);
      toast.success("Belge özellikleri güncellendi.");
      onOpenChange(false);
    } catch (err: any) {
      toast.error("Özellikler kaydedilemedi: " + (err?.message || ""));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-slate-900 dark:text-slate-100">
        <DialogTitle className="text-lg font-semibold flex items-center gap-2">
          <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          Belge Özellikleri (Ctrl+I)
        </DialogTitle>
        <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
          PDF teknik özetini inceleyin ve standart belge üstverilerini düzenleyin.
        </DialogDescription>

        {/* Technical Summary Grid */}
        <div className="grid grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs mt-2">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Dosya Adı
            </span>
            <strong className="truncate block mt-0.5">{fileName || "belge.pdf"}</strong>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Boyut &amp; Sayfa
            </span>
            <strong className="block mt-0.5">
              {formatBytes(meta?.fileSizeBytes)} · {meta?.pageCount ?? "—"} sayfa
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Sayfa Ölçüsü
            </span>
            <strong className="block mt-0.5">
              {meta?.firstPageSizeMm
                ? `${meta.firstPageSizeMm.width} × ${meta.firstPageSizeMm.height} mm`
                : "—"}
              {meta?.firstPageSizePt
                ? ` (${Math.round(meta.firstPageSizePt.width)}×${Math.round(meta.firstPageSizePt.height)} pt)`
                : ""}
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Sürüm &amp; Güvenlik
            </span>
            <strong className="flex items-center gap-1 mt-0.5">
              <span>PDF {meta?.pdfVersion || "1.7"}</span>
              {meta?.isEncrypted ? (
                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                  <Lock size={11} /> Şifreli
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck size={11} /> Açık
                </span>
              )}
            </strong>
          </div>
        </div>

        {/* Editable Metadata Form */}
        <form onSubmit={handleSave} className="space-y-3 mt-3 text-xs">
          <div>
            <label htmlFor="doc-meta-title" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Başlık (Title)
            </label>
            <input
              id="doc-meta-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Örn: 2026 Hizmet Sözleşmesi"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="doc-meta-author" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Yazar (Author)
              </label>
              <input
                id="doc-meta-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Ad Soyad / Kurum"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="doc-meta-creator" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Oluşturucu (Creator)
              </label>
              <input
                id="doc-meta-creator"
                type="text"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
                placeholder="Forma PDF Studio"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div>
            <label htmlFor="doc-meta-subject" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Konu (Subject)
            </label>
            <input
              id="doc-meta-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Belge açıklaması veya özeti"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label htmlFor="doc-meta-keywords" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Anahtar Kelimeler (Virgülle ayırın)
            </label>
            <input
              id="doc-meta-keywords"
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="sözleşme, finans, 2026"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Kapat
            </button>
            <button
              type="submit"
              disabled={saving || !pdfBytes}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Özellikleri Kaydet
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
