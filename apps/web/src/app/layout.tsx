import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HospitAI — Enterprise AI Hospital Operating System",
  description:
    "Multi-tenant AI-native Digital Hospital Management & Executive Intelligence Platform for Zimbabwe & Africa.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
