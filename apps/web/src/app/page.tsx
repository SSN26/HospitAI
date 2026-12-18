"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, HeartPulse, ShieldCheck, Sparkles } from "lucide-react";
import { apiFetch, AuthSession, saveSession } from "@/lib/api";

const DEMO_ACCOUNTS = [
  { label: "Hospital CEO (Command Centre)", email: "ceo@avenuespremier.co.zw" },
  { label: "SaaS Super Admin", email: "superadmin@hospitai.co.zw" },
  { label: "Doctor (EMR & Clinical)", email: "doctor@avenuespremier.co.zw" },
  { label: "Nurse (Station & MAR)", email: "nurse@avenuespremier.co.zw" },
  { label: "Pharmacist (FEFO & Rx)", email: "pharmacist@avenuespremier.co.zw" },
  { label: "Lab Technician", email: "lab@avenuespremier.co.zw" },
  { label: "Radiologist", email: "radiologist@avenuespremier.co.zw" },
  { label: "Receptionist", email: "reception@avenuespremier.co.zw" },
  { label: "Finance Manager", email: "finance@avenuespremier.co.zw" },
  { label: "Insurance Admin", email: "insurance@avenuespremier.co.zw" },
  { label: "Ward Manager", email: "ward@avenuespremier.co.zw" },
  { label: "HR Manager", email: "hr@avenuespremier.co.zw" },
  { label: "Procurement Officer", email: "procurement@avenuespremier.co.zw" },
  { label: "Patient Portal", email: "patient@avenuespremier.co.zw" },
];

export default function HomePage() {
  const router = useRouter();
  const [email, setEmail] = useState("ceo@avenuespremier.co.zw");
  const [password, setPassword] = useState("HospitAI@2026!");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<AuthSession & { mfaRequired?: boolean }>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, ...(mfaCode ? { mfaCode } : {}) }),
      });
      if (res.mfaRequired) {
        setMfaRequired(true);
        setLoading(false);
        return;
      }
      saveSession(res);
      router.push(res.homeRoute || "/ceo-command-centre");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 lg:grid-cols-12 lg:items-center">
        {/* Left Hero */}
        <div className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1 text-xs font-semibold text-teal-300">
            <Sparkles className="h-3.5 w-3.5" />
            HospitAI Enterprise Operating System
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            AI-Native Hospital Operations &amp; Executive Command Centre
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-slate-300">
            Multi-tenant healthcare SaaS engineered for private hospitals, specialist clinics, and healthcare
            groups across Zimbabwe and Africa — uniting EMR, HL7 FHIR interoperability, pharmacy, lab,
            multi-currency billing, medical aid claims, and 10 specialised AI agents.
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <ShieldCheck className="h-5 w-5 text-teal-400" />
              <p className="mt-2 text-sm font-semibold text-white">PostgreSQL RLS Isolation</p>
              <p className="mt-1 text-xs text-slate-400">
                Strict tenant &amp; 20-role RBAC isolation with tamper-evident audit chains.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <Building2 className="h-5 w-5 text-sky-400" />
              <p className="mt-2 text-sm font-semibold text-white">CEO Command Centre</p>
              <p className="mt-1 text-xs text-slate-400">
                Live financial, occupancy &amp; ML forecasts with text/voice AI executive assistant.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <HeartPulse className="h-5 w-5 text-emerald-400" />
              <p className="mt-2 text-sm font-semibold text-white">Patient &amp; Clinical Suites</p>
              <p className="mt-1 text-xs text-slate-400">
                Dedicated portals for clinicians, nurses, pharmacy, lab, finance, and patients.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/book-appointment"
              className="rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-400"
            >
              Book Appointment (AI Match)
            </Link>
            <Link
              href="/onboarding"
              className="rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500"
            >
              Onboard New Hospital
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Patient Portal Registration
            </Link>
          </div>
        </div>

        {/* Right Sign-In Card */}
        <div className="rounded-2xl border border-slate-800 bg-white p-7 text-slate-900 shadow-2xl lg:col-span-5">
          <h2 className="text-xl font-bold text-slate-900">Sign in to HospitAI</h2>
          <p className="mt-1 text-xs text-slate-500">
            Routed automatically to your hospital tenant &amp; role workspace.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Work or Patient Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            {mfaRequired && (
              <div>
                <label className="block text-xs font-semibold text-amber-800">MFA Authenticator Code</label>
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="6-digit TOTP code"
                  className="mt-1 w-full rounded-lg border border-amber-400 px-3 py-2 text-sm focus:outline-none"
                />
              </div>
            )}

            {error && <div className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700">{error}</div>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {loading ? "Authenticating..." : "Sign In"}
            </button>
          </form>

          {/* Demo Role Switcher */}
          <div className="mt-6 border-t border-slate-200 pt-4">
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Seeded Non-Production Role Quick-Fill
            </p>
            <div className="mt-2 grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("HospitAI@2026!");
                  }}
                  className="truncate rounded border border-slate-200 bg-slate-50 px-2 py-1 text-left text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
