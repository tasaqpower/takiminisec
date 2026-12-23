"use client";

import React, { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { LockKeyhole, Eye, EyeOff, Unlock, Loader2 } from "lucide-react";

interface PdfPasswordPromptModalProps {
  open: boolean;
  fileName: string;
  errorText?: string;
  loading?: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

export function PdfPasswordPromptModal({
  open,
  fileName,
  errorText,
  loading = false,
  onSubmit,
  onCancel,
}: PdfPasswordPromptModalProps) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loading) return;
    onSubmit(password);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-slate-900 dark:text-slate-100">
        <DialogTitle className="text-lg font-semibold flex items-center gap-2">
          <LockKeyhole className="w-5 h-5 text-amber-500" />
          Parola Korumalı PDF
        </DialogTitle>
        <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
          <strong className="text-slate-700 dark:text-slate-200">{fileName}</strong> şifrelenmiş. Belgeyi açıp düzenlemek için parolasını girin.
        </DialogDescription>

        <form onSubmit={handleSubmit} className="space-y-4 mt-3">
          <div>
            <label htmlFor="pdf-unlock-input" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Belge Parolası
            </label>
            <div className="relative">
              <input
                id="pdf-unlock-input"
                type={show ? "text" : "password"}
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Parolayı yazın…"
                className="w-full pl-3 pr-10 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                aria-label={show ? "Parolayı gizle" : "Parolayı göster"}
                onClick={() => setShow((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errorText && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 font-medium">
                {errorText}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={!password.trim() || loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlock className="w-3.5 h-3.5" />}
              Kilidi Aç ve Düzenle
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
