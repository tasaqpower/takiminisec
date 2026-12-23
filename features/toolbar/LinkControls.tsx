"use client";

import React from "react";
import { Link2, Trash2 } from "lucide-react";
import type { LinkType } from "@/features/navigation/navigationTypes";

export interface LinkControlsProps {
  linkType: LinkType;
  onLinkTypeChange: (t: LinkType) => void;
  target: string;
  onTargetChange: (v: string) => void;
  linkCount: number;
  onClearPageLinks?: () => void;
  disabled?: boolean;
}

export function LinkControls({
  linkType,
  onLinkTypeChange,
  target,
  onTargetChange,
  linkCount,
  onClearPageLinks,
  disabled = false,
}: LinkControlsProps) {
  return (
    <div className="flex items-center gap-2 shrink-0 animate-in fade-in duration-100">
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300 text-xs font-semibold select-none">
        <Link2 size={13} />
        <span>Bağlantı</span>
      </div>

      <select
        aria-label="Bağlantı türü"
        value={linkType}
        disabled={disabled}
        onChange={(e) => onLinkTypeChange(e.target.value as LinkType)}
        className="h-8 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md px-2 font-medium text-slate-700 dark:text-slate-100 outline-none"
      >
        <option value="external">Web URL (HTTPS)</option>
        <option value="internal">Belge İçi Sayfa</option>
        <option value="email">E-posta (mailto)</option>
      </select>

      <input
        type="text"
        aria-label="Bağlantı hedefi"
        value={target}
        disabled={disabled}
        onChange={(e) => onTargetChange(e.target.value)}
        placeholder={
          linkType === "external"
            ? "https://ornek.com"
            : linkType === "email"
            ? "iletisim@firma.com"
            : "Hedef sayfa no (örn: 2)"
        }
        className="h-8 w-52 px-2.5 text-xs rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-indigo-500"
      />

      <span className="text-xs text-muted-foreground hidden xl:inline select-none">
        Tıklanabilir alan çizmek için sayfada sürükleyin
      </span>

      {linkCount > 0 && onClearPageLinks && (
        <button
          type="button"
          onClick={onClearPageLinks}
          title="Bu sayfadaki bağlantıları temizle"
          className="h-8 px-2 inline-flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
        >
          <Trash2 size={13} />
          <span>Temizle ({linkCount})</span>
        </button>
      )}
    </div>
  );
}
