import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export const metadata: Metadata = {
  title: "Forma — Profesyonel PDF ve Belge Atölyesi",
  description: "Adobe Acrobat standardında PDF ve Word belgelerini düzenle, kalıcı sansürle, AES-256 şifrele, dönüştür ve imzala. Dosyaların %100 cihazında kalır.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <body className="antialiased" suppressHydrationWarning>{children}</body>
    </html>
  );
}
