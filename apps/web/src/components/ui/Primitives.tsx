"use client";

import React from "react";

export function StatCard({
  label,
  value,
  subtext,
  badge,
  tone = "default",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: string;
  tone?: "default" | "teal" | "amber" | "rose" | "sky";
}) {
  const toneBorder =
    tone === "teal"
      ? "border-teal-200 bg-teal-50/40"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50/40"
        : tone === "rose"
          ? "border-rose-200 bg-rose-50/40"
          : tone === "sky"
            ? "border-sky-200 bg-sky-50/40"
            : "border-slate-200 bg-white";

  return (
    <div className={`rounded-xl border p-5 shadow-xs ${toneBorder}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</p>
        {badge && (
          <span className="rounded-full bg-slate-900/5 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {subtext && <p className="mt-1 text-xs text-slate-600">{subtext}</p>}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function Badge({
  children,
  variant = "neutral",
}: {
  children: React.ReactNode;
  variant?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const cls =
    variant === "success"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : variant === "warning"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : variant === "danger"
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : variant === "info"
            ? "bg-sky-50 text-sky-700 border-sky-200"
            : "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {children}
    </span>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-sm text-slate-500">
      {message}
    </div>
  );
}
