"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { apiFetch, AuthSession, saveSession } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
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
        body: JSON.stringify({ identifier, password, ...(mfaCode ? { mfaCode } : {}) }),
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
    <div className="flex min-h-screen items-center bg-slate-950 text-slate-100">
      <div className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-12 lg:grid-cols-12 lg:items-center">
        {/* Left Hero */}
        <div className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-4 py-1.5 text-sm font-semibold text-teal-300">
            <Sparkles className="h-4 w-4" />
            HospitAI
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
        <div className="rounded-2xl border border-slate-800 bg-white p-7 text-slate-900 shadow-2xl lg:col-span-6">
          <h2 className="text-xl font-bold text-slate-900">Sign in to HospitAI</h2>
          <p className="mt-1 text-xs text-slate-500">
            Sign in to your hospital using your credentials
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Username, Email or Phone Number
              </label>
              <input
                type="text"
                required
                placeholder="Enter username, email, or phone number"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                required
                placeholder="Enter your password"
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
        </div>
      </div>
    </div>
  );
}
