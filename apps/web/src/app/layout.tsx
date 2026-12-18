import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HospitAI",
  description: "HospitAI — Digital Hospital Management & Healthcare Operations Platform.",
  icons: {
    icon: "/hospitai-logo.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
