"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CalendarCheck2, MapPin, Sparkles, Stethoscope } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface Recommendation {
  hospitalId: string;
  hospitalName: string;
  hospitalSlug: string;
  hospitalCity: string;
  hospitalAddress: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  departmentId: string | null;
  departmentName: string;
  matchScore: number;
  matchReason: string;
}

export default function PublicBookAppointmentPage() {
  const [needDescription, setNeedDescription] = useState("");
  const [preferredCity, setPreferredCity] = useState("");
  const [visitType, setVisitType] = useState<"IN_PERSON" | "TELEMEDICINE">("IN_PERSON");
  const [matching, setMatching] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [selected, setSelected] = useState<Recommendation | null>(null);

  const defaultSlot = new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 16);
  const [patientForm, setPatientForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    dateOfBirth: "1992-01-01",
    gender: "UNSPECIFIED",
    scheduledStart: defaultSlot,
  });
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  async function findMatches(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConfirmed(null);
    setMatching(true);
    try {
      const res = await apiFetch<{
        topPick: Recommendation | null;
        recommendations: Recommendation[];
        aiSummary: string;
      }>("/api/v1/public/appointments/ai-recommend", {
        method: "POST",
        body: JSON.stringify({
          needDescription,
          preferredCity: preferredCity || undefined,
          visitType,
        }),
      });
      setAiSummary(res.aiSummary);
      setRecommendations(res.recommendations || []);
      setSelected(res.topPick || res.recommendations?.[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to find matching hospitals and doctors");
    } finally {
      setMatching(false);
    }
  }

  async function confirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ booking: any }>("/api/v1/public/appointments/book", {
        method: "POST",
        body: JSON.stringify({
          hospitalId: selected.hospitalId,
          doctorId: selected.doctorId,
          departmentId: selected.departmentId,
          scheduledStart: patientForm.scheduledStart,
          visitType,
          firstName: patientForm.firstName,
          lastName: patientForm.lastName,
          phone: patientForm.phone,
          email: patientForm.email,
          dateOfBirth: patientForm.dateOfBirth,
          gender: patientForm.gender,
          reason: needDescription,
        }),
      });
      setConfirmed(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete appointment booking");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-6 py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-xs font-semibold text-teal-700 hover:underline">
            &larr; Back to HospitAI Home
          </Link>
          <Link href="/register" className="text-xs font-semibold text-slate-600 hover:text-teal-700">
            Patient Portal Registration &rarr;
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
            <Sparkles className="h-3.5 w-3.5" /> HospitAI Public Appointment Finder
          </div>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            Book an Appointment — AI Picks the Right Hospital &amp; Doctor
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Describe your symptoms or care need below. HospitAI matches you with verified hospitals and
            available specialists — no sign-in required.
          </p>

          <form onSubmit={findMatches} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                What care or specialist do you need?
              </label>
              <textarea
                required
                rows={2}
                placeholder="e.g. Chest discomfort and high blood pressure checkup, or child fever consultation..."
                value={needDescription}
                onChange={(e) => setNeedDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Preferred City (Optional)</label>
                <input
                  placeholder="e.g. Harare, Bulawayo"
                  value={preferredCity}
                  onChange={(e) => setPreferredCity(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Visit Mode</label>
                <select
                  value={visitType}
                  onChange={(e) => setVisitType(e.target.value as "IN_PERSON" | "TELEMEDICINE")}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="IN_PERSON">In-Person Hospital Visit</option>
                  <option value="TELEMEDICINE">Telemedicine Video Consultation</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                "Chest pain and blood pressure cardiology review in Harare",
                "Pediatric fever consultation in Bulawayo",
                "General family medicine checkup",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNeedDescription(preset)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 hover:border-teal-400 hover:bg-teal-50"
                >
                  {preset}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={matching}
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {matching ? "AI Matching Hospitals & Doctors..." : "Find Best Hospital & Doctor with AI"}
            </button>
          </form>
        </div>

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}

        {aiSummary && (
          <div className="rounded-2xl border border-teal-200 bg-white p-6 shadow-xs space-y-4">
            <div className="rounded-lg bg-teal-50 p-3 text-sm font-medium text-teal-900">
              {aiSummary}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {recommendations.map((rec, idx) => {
                const active = selected?.doctorId === rec.doctorId && selected?.hospitalId === rec.hospitalId;
                return (
                  <button
                    key={`${rec.hospitalId}-${rec.doctorId}`}
                    type="button"
                    onClick={() => setSelected(rec)}
                    className={`rounded-xl border p-4 text-left transition ${
                      active
                        ? "border-teal-600 bg-teal-50/60 ring-2 ring-teal-600/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{rec.doctorName}</span>
                      {idx === 0 && (
                        <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                          AI TOP PICK
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-teal-800">
                      <Stethoscope className="h-3.5 w-3.5" />
                      {rec.doctorSpecialty} • {rec.departmentName}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5" />
                      {rec.hospitalName} ({rec.hospitalCity})
                    </p>
                    <p className="mt-2 text-[11px] text-slate-500">{rec.matchReason}</p>
                  </button>
                );
              })}
            </div>

            {selected && !confirmed && (
              <form onSubmit={confirmBooking} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 text-xs">
                <div className="sm:col-span-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Confirm Booking with {selected.doctorName} at {selected.hospitalName}
                  </h2>
                </div>
                <input
                  required
                  placeholder="First Name"
                  value={patientForm.firstName}
                  onChange={(e) => setPatientForm({ ...patientForm, firstName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Last Name"
                  value={patientForm.lastName}
                  onChange={(e) => setPatientForm({ ...patientForm, lastName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Phone (+263...)"
                  value={patientForm.phone}
                  onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={patientForm.email}
                  onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div>
                  <label className="text-[11px] font-semibold text-slate-600">Date of Birth</label>
                  <input
                    type="date"
                    required
                    value={patientForm.dateOfBirth}
                    onChange={(e) => setPatientForm({ ...patientForm, dateOfBirth: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600">Preferred Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={patientForm.scheduledStart}
                    onChange={(e) => setPatientForm({ ...patientForm, scheduledStart: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="sm:col-span-2 rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? "Confirming..." : "Confirm & Book Appointment"}
                </button>
              </form>
            )}
          </div>
        )}

        {confirmed && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6 text-emerald-950 shadow-xs">
            <div className="flex items-center gap-2 text-lg font-bold">
              <CalendarCheck2 className="h-5 w-5 text-emerald-700" />
              Appointment Confirmed!
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <p><strong>Hospital:</strong> {confirmed.hospitalName} ({confirmed.hospitalCity})</p>
              <p><strong>Doctor:</strong> {confirmed.doctorName} ({confirmed.doctorSpecialty})</p>
              <p><strong>Patient MRN:</strong> {confirmed.mrn}</p>
              <p><strong>Scheduled:</strong> {new Date(confirmed.scheduledStart).toLocaleString()}</p>
              <p><strong>Visit Type:</strong> {confirmed.visitType}</p>
              {confirmed.telemedicineRoomCode && (
                <p><strong>Telemedicine Room:</strong> {confirmed.telemedicineRoomCode}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
