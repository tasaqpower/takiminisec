"use client";

import React, { useState } from "react";
import {
  MessageSquare,
  CheckCircle,
  Circle,
  Trash2,
  Download,
  Filter,
  X,
  FileSpreadsheet,
  Edit2,
  Check,
  Plus,
} from "lucide-react";
import type { PdfAnnotation, AnnotationFilter, AnnotationType } from "./annotationTypes";
import { exportAnnotationsReport } from "./annotationEngine";

interface AnnotationSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  annotations: PdfAnnotation[];
  onAddQuickNote?: () => void;
  onUpdateAnnotation: (annot: PdfAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onJumpToAnnotation?: (annot: PdfAnnotation) => void;
  pageCount: number;
  documentName?: string;
}

const ANNOTATION_TYPE_LABELS: Partial<Record<AnnotationType, string>> = {
  highlight: "Vurgu",
  underline: "Altı Çizili",
  strikeout: "Üstü Çizili",
  ink: "Çizim",
  arrow: "Ok",
  line: "Çizgi",
  rectangle: "Kutu",
  circle: "Daire",
  freetext: "Metin",
  stamp: "Damga",
};

export function AnnotationSidePanel({
  isOpen,
  onClose,
  annotations,
  onAddQuickNote,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onJumpToAnnotation,
  pageCount,
  documentName = "belge.pdf",
}: AnnotationSidePanelProps) {
  const [filter, setFilter] = useState<AnnotationFilter>({
    pageIndex: "all",
    author: "all",
    resolved: "all",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState<string>("");

  if (!isOpen) return null;

  const authors = Array.from(new Set(annotations.map((a) => a.author || "Kullanıcı")));

  const filtered = annotations.filter((a) => {
    if (filter.pageIndex !== "all" && a.pageIndex !== filter.pageIndex) return false;
    if (filter.author !== "all" && a.author !== filter.author) return false;
    if (filter.resolved !== "all" && a.resolved !== filter.resolved) return false;
    return true;
  });

  const handleExportJson = async () => {
    const jsonStr = (await exportAnnotationsReport(annotations, "json", documentName)) as string;
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `yorumlar_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSummaryPdf = async () => {
    const pdfBytes = (await exportAnnotationsReport(annotations, "summaryPdf", documentName)) as Uint8Array;
    const blob = new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `yorum_raporu_${Date.now()}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="layers-panel overflow-hidden" aria-label="Yorumlar ve İnceleme">
      {/* Header */}
      <div className="layers-panel-header shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <MessageSquare className="w-4 h-4 text-amber-500 shrink-0" />
          <strong className="truncate text-slate-800 dark:text-slate-100">Yorumlar</strong>
          <span className="layers-count-pill">{filtered.length}</span>
        </div>
        <div className="flex items-center gap-1">
          {onAddQuickNote && (
            <button
              type="button"
              onClick={onAddQuickNote}
              title="Aktif sayfaya yeni not ekle"
              className="h-6 px-2 text-[10px] font-semibold rounded bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1 transition-colors"
            >
              <Plus size={11} /> Not
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Yorumlar panelini kapat"
            className="p-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-1.5 shrink-0">
        <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          <Filter className="w-3 h-3" />
          <span>Filtrele</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <select
            aria-label="Sayfaya göre filtrele"
            value={filter.pageIndex}
            onChange={(e) =>
              setFilter((prev) => ({
                ...prev,
                pageIndex: e.target.value === "all" ? "all" : parseInt(e.target.value, 10),
              }))
            }
            className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="all">Tüm Sayfalar</option>
            {Array.from({ length: pageCount }).map((_, i) => (
              <option key={i} value={i}>
                Sayfa {i + 1}
              </option>
            ))}
          </select>

          <select
            aria-label="Duruma göre filtrele"
            value={filter.resolved === "all" ? "all" : filter.resolved ? "true" : "false"}
            onChange={(e) =>
              setFilter((prev) => ({
                ...prev,
                resolved: e.target.value === "all" ? "all" : e.target.value === "true",
              }))
            }
            className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="all">Tüm Durumlar</option>
            <option value="false">Açık</option>
            <option value="true">Çözülen</option>
          </select>
        </div>

        {authors.length > 1 && (
          <select
            aria-label="Yazara göre filtrele"
            value={filter.author}
            onChange={(e) => setFilter((prev) => ({ ...prev, author: e.target.value }))}
            className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="all">Tüm Yazarlar</option>
            {authors.map((auth) => (
              <option key={auth} value={auth}>
                {auth}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Annotation List */}
      <div className="layers-list min-h-0">
        {filtered.length === 0 ? (
          <div className="layers-empty text-slate-600 dark:text-slate-300">
            <span>Henüz yorum yok.</span>
            <small className="text-slate-500 dark:text-slate-400">
              Üst çubuktan Not (N) aracını seçip sayfada istediğiniz yere tıklayarak yapışkan not ekleyin.
            </small>
          </div>
        ) : (
          filtered.map((annot) => {
            const isEditing = editingId === annot.id;
            const typeBadge = annot.type !== "text" ? ANNOTATION_TYPE_LABELS[annot.type] : null;

            return (
              <div
                key={annot.id}
                onClick={() => onJumpToAnnotation?.(annot)}
                className={`p-2.5 rounded-lg border text-xs space-y-1.5 transition-colors cursor-pointer ${
                  annot.resolved
                    ? "bg-slate-50 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 opacity-80"
                    : "bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-400"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/20"
                      style={{ backgroundColor: annot.color || "#f59e0b" }}
                    />
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {annot.author || "Kullanıcı"}
                    </span>
                    <span className="text-[10px] bg-slate-100 dark:bg-slate-700/80 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-200 shrink-0">
                      S.{annot.pageIndex + 1}
                    </span>
                    {typeBadge && (
                      <span className="text-[9.5px] bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200 px-1.5 py-0.5 rounded shrink-0">
                        {typeBadge}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateAnnotation({ ...annot, resolved: !annot.resolved });
                    }}
                    title={annot.resolved ? "Yeniden Aç" : "Çözüldü Olarak İşaretle"}
                    className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded text-slate-500 dark:text-slate-300"
                  >
                    {annot.resolved ? (
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {isEditing ? (
                  <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                    <textarea
                      autoFocus
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                          e.preventDefault();
                          onUpdateAnnotation({ ...annot, contents: editContent });
                          setEditingId(null);
                        }
                      }}
                      className="w-full bg-white dark:bg-slate-950 border border-indigo-500 rounded p-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none resize-none"
                      rows={2}
                    />
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px]"
                      >
                        İptal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateAnnotation({ ...annot, contents: editContent });
                          setEditingId(null);
                        }}
                        className="flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px]"
                      >
                        <Check className="w-3 h-3" /> Kaydet
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap text-[11px] leading-relaxed">
                    {annot.contents || (
                      <span className="italic text-slate-500 dark:text-slate-400">Açıklama girilmedi</span>
                    )}
                  </p>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-700/80 text-[10px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <span>{annot.date.slice(0, 10)}</span>
                    {annot.resolved && (
                      <span className="text-[9.5px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.2 rounded">
                        Çözüldü
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingId(annot.id);
                          setEditContent(annot.contents);
                        }}
                        className="p-1 text-slate-500 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 rounded"
                        title="Düzenle"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteAnnotation(annot.id);
                      }}
                      className="p-1 text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                      title="Sil"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Export Footer — padded clear of the fixed bottom-right Forma AI FAB */}
      <div className="p-2.5 pb-20 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 space-y-1.5 shrink-0">
        <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          Yorumları Dışa Aktar
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={annotations.length === 0}
            onClick={() => void handleExportJson()}
            className="flex items-center justify-center gap-1 py-1.5 px-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded border border-slate-300 dark:border-slate-600 text-[11px] font-medium disabled:opacity-40 transition-colors"
          >
            <Download className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
            JSON
          </button>
          <button
            type="button"
            disabled={annotations.length === 0}
            onClick={() => void handleExportSummaryPdf()}
            className="flex items-center justify-center gap-1 py-1.5 px-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded border border-slate-300 dark:border-slate-600 text-[11px] font-medium disabled:opacity-40 transition-colors"
          >
            <FileSpreadsheet className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            Özet PDF
          </button>
        </div>
      </div>
    </aside>
  );
}
