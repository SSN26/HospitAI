"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { HospitAiLogo } from "@/components/HospitAiLogo";

export default function PatientRegisterPage() {
  const [hospitals, setHospitals] = useState<Array<{ slug: string; name: string; city: string }>>([]);
  const [form, setForm] = useState({
    hospitalSlug: "avenues-premier",
    firstName: "",
    lastName: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    dateOfBirth: "1990-01-01",
    gender: "UNSPECIFIED",
    nationalId: "",
  });
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});

  useEffect(() => {
    apiFetch<{ hospitals: Array<{ slug: string; name: string; city: string }> }>("/api/v1/public/hospitals")
      .then((d) => {
        setHospitals(d.hospitals);
        if (d.hospitals[0]) setForm((f) => ({ ...f, hospitalSlug: d.hospitals[0].slug }));
      })
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg({});
    try {
      const payload = {
        ...form,
        ...(form.username.trim() ? { username: form.username.trim() } : { username: undefined }),
      };
      const res = await apiFetch<{ mrn: string; hospitalName: string }>("/api/v1/auth/patient-register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setMsg({ ok: `Registered at ${res.hospitalName}! Your MRN is ${res.mrn}. You can now sign in.` });
    } catch (err) {
      setMsg({ err: err instanceof Error ? err.message : "Registration failed" });
    }
  }

  return (
    <div className="mx-auto max-w-xl px-6 py-10">
      <div className="flex items-center justify-between">
        <HospitAiLogo size="sm" theme="light" />
        <Link href="/" className="text-xs font-semibold text-teal-700 hover:underline">
          &larr; Back to Sign In
        </Link>
      </div>
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
        <h1 className="text-2xl font-bold text-slate-900">Patient Portal Registration</h1>
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-700">Select Hospital</label>
            <select
              value={form.hospitalSlug}
              onChange={(e) => setForm({ ...form, hospitalSlug: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {hospitals.map((h) => (
                <option key={h.slug} value={h.slug}>
                  {h.name} ({h.city})
                </option>
              ))}
            </select>
          </div>
          <input
            required
            placeholder="First Name"
            value={form.firstName}
            onChange={(e) => setForm({ ...form, firstName: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Last Name"
            value={form.lastName}
            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Username (optional)"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            required
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Phone (+263...)"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="date"
            required
            value={form.dateOfBirth}
            onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="National ID (optional)"
            value={form.nationalId}
            onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Password (min 8 chars)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          {msg.ok && <div className="sm:col-span-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{msg.ok}</div>}
          {msg.err && <div className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{msg.err}</div>}
          <button
            type="submit"
            className="sm:col-span-2 rounded-lg bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Create Patient Account
          </button>
        </form>
      </div>
    </div>
  );
}
