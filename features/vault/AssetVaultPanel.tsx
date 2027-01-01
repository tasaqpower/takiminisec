"use client";

import React, { useRef, useState } from "react";
import {
  Bookmark,
  X,
  ImagePlus,
  Type,
  PenLine,
  Trash2,
  Plus
} from "lucide-react";
import type { VaultAsset } from "@/lib/asset-vault";

export interface AssetVaultPanelProps {
  open: boolean;
  onClose: () => void;
  assets: VaultAsset[];
  onInsertAsset: (asset: VaultAsset) => void;
  onDeleteAsset: (id: string) => void;
  onUploadLogoAsset: (file: File) => void;
  onSaveTextAsset: (name: string, text: string) => void;
}

export function AssetVaultPanel({
  open,
  onClose,
  assets,
  onInsertAsset,
  onDeleteAsset,
  onUploadLogoAsset,
  onSaveTextAsset
}: AssetVaultPanelProps) {
  const [tab, setTab] = useState<"all" | "logo" | "signature" | "text">("all");
  const [addingText, setAddingText] = useState(false);
  const [snippetTitle, setSnippetTitle] = useState("");
  const [snippetBody, setSnippetBody] = useState("");
  const logoInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const filtered = tab === "all" ? assets : assets.filter((a) => a.kind === tab);

  const handleSaveSnippet = () => {
    const body = snippetBody.trim();
    if (!body) return;
    onSaveTextAsset(snippetTitle.trim() || body.slice(0, 22), body);
    setSnippetTitle("");
    setSnippetBody("");
    setAddingText(false);
  };

  return (
    <aside className="layers-panel" aria-label="İmza ve Logo Kasası">
      <div className="layers-panel-header">
        <div className="flex items-center gap-1.5">
          <Bookmark size={14} className="text-indigo-600 dark:text-indigo-400" />
          <strong>Kasa</strong>
          <span className="layers-count-pill">{assets.length}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Kasa panelini kapat"
          className="h-6 w-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400"
        >
          <X size={13} />
        </button>
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-1 px-2 pt-2">
        {([
          { id: "all", label: "Tümü" },
          { id: "logo", label: "Logo" },
          { id: "signature", label: "İmza" },
          { id: "text", label: "Metin" }
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex-1 h-6 rounded text-[10px] font-semibold transition-colors ${
              tab === t.id
                ? "bg-indigo-100 dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200"
                : "text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Quick Add Actions */}
      <div className="flex items-center gap-1.5 px-2 pt-2">
        <button
          type="button"
          onClick={() => logoInputRef.current?.click()}
          className="flex-1 h-7 rounded-md border border-dashed border-indigo-300 dark:border-indigo-700 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center justify-center gap-1"
        >
          <ImagePlus size={12} /> Logo Ekle
        </button>
        <button
          type="button"
          onClick={() => setAddingText((v) => !v)}
          className="flex-1 h-7 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1"
        >
          <Plus size={12} /> Hazır Metin
        </button>
        <input
          ref={logoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/jpg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadLogoAsset(f);
            e.target.value = "";
          }}
        />
      </div>

      {addingText && (
        <div className="mx-2 mt-2 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col gap-1.5">
          <input
            type="text"
            placeholder="Kısa ad (ör. Şirket Adresi)"
            value={snippetTitle}
            onChange={(e) => setSnippetTitle(e.target.value)}
            className="h-7 px-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
          />
          <textarea
            rows={2}
            placeholder="Tek tıkla belgeye eklenecek metin..."
            value={snippetBody}
            onChange={(e) => setSnippetBody(e.target.value)}
            className="p-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none resize-none"
          />
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => setAddingText(false)}
              className="h-6 px-2 text-[11px] rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleSaveSnippet}
              className="h-6 px-2.5 text-[11px] font-semibold rounded bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Kaydet
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="layers-empty">
          <p>Kasada kayıtlı öğe yok.</p>
          <small>
            Sık kullandığın logo, imza veya hazır metinleri buraya kaydet — her belgede tek tıkla ekle.
          </small>
        </div>
      ) : (
        <div className="layers-list">
          {filtered.map((asset) => (
            <div
              key={asset.id}
              className="layer-row group"
              onClick={() => onInsertAsset(asset)}
              title="Sayfaya eklemek için tıkla"
            >
              <div className="layer-row-main">
                {asset.kind === "signature" ? (
                  <PenLine size={12} className="text-rose-500 shrink-0" />
                ) : asset.kind === "text" ? (
                  <Type size={12} className="text-violet-500 shrink-0" />
                ) : (
                  <ImagePlus size={12} className="text-indigo-500 shrink-0" />
                )}
                <span className="layer-row-title">{asset.name}</span>
                <button
                  type="button"
                  title="Kasadan sil"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAsset(asset.id);
                  }}
                  className="h-5 w-5 rounded flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 size={11} />
                </button>
              </div>
              {asset.dataUrl ? (
                <div
                  className={`h-12 w-full rounded flex items-center justify-center overflow-hidden p-1 ${
                    asset.kind === "signature"
                      ? "bg-white border border-slate-200 dark:border-slate-600"
                      : "bg-slate-100 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-700/60"
                  }`}
                >
                  <img
                    src={asset.dataUrl}
                    alt={asset.name}
                    className="max-h-full max-w-full object-contain pointer-events-none"
                  />
                </div>
              ) : asset.text ? (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                  {asset.text}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <div className="layers-panel-footer">
        Öğe seçip üst çubuktan Kasaya Kaydet diyebilirsin.
      </div>
    </aside>
  );
}
