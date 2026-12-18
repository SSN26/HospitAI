"use client";

import React, { useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { HospitAiLogo } from "@/components/HospitAiLogo";

export default function HospitalOnboardingPage() {
  const [form, setForm] = useState({
    name: "",
    slug: "",
    facilityType: "PRIVATE_HOSPITAL",
    city: "Harare",
    country: "Zimbabwe",
    contactEmail: "",
    contactPhone: "",
    adminFirstName: "",
    adminLastName: "",
    adminEmail: "",
    adminPassword: "",
    planCode: "ENTERPRISE",
  });
  const [status, setStatus] = useState<{ ok?: boolean; message?: string; error?: string }>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus({});
    try {
      const res = await apiFetch<{ message: string }>("/api/v1/public/hospitals/register", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setStatus({ ok: true, message: res.message });
    } catch (err) {
      setStatus({ error: err instanceof Error ? err.message : "Onboarding failed" });
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <div className="flex items-center justify-between">
        <HospitAiLogo size="sm" theme="light" />
        <Link href="/" className="text-xs font-semibold text-teal-700 hover:underline">
          &larr; Back to HospitAI Sign In
        </Link>
      </div>
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
        <h1 className="text-2xl font-bold text-slate-900">Hospital Tenant Onboarding</h1>
        <p className="mt-1 text-sm text-slate-500">
          Provision an isolated hospital environment with dedicated branding, users, and subscription.
        </p>

        <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-700">Hospital / Clinic Name</label>
            <input
              required
              value={form.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  name: e.target.value,
                  slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Tenant Slug</label>
            <input
              required
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Subscription Plan</label>
            <select
              value={form.planCode}
              onChange={(e) => setForm({ ...form, planCode: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="ENTERPRISE">Hospital Enterprise AI ($1,850/mo)</option>
              <option value="CLINIC_PRO">Clinic Pro ($490/mo)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">City</label>
            <input
              required
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Hospital Contact Email</label>
            <input
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Hospital Phone</label>
            <input
              required
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">CEO First Name</label>
            <input
              required
              value={form.adminFirstName}
              onChange={(e) => setForm({ ...form, adminFirstName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">CEO Last Name</label>
            <input
              required
              value={form.adminLastName}
              onChange={(e) => setForm({ ...form, adminLastName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">CEO Email</label>
            <input
              type="email"
              required
              value={form.adminEmail}
              onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-700">CEO Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={form.adminPassword}
              onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {status.message && (
            <div className="sm:col-span-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
              {status.message}
            </div>
          )}
          {status.error && (
            <div className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{status.error}</div>
          )}

          <button
            type="submit"
            className="sm:col-span-2 rounded-lg bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Submit Hospital Application
          </button>
        </form>
      </div>
    </div>
  );
}
