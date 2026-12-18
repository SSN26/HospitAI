"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, EmptyState, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function PatientPortalPage() {
  const [data, setData] = useState<any>(null);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [apptForm, setApptForm] = useState({ doctorId: "", scheduledStart: "", visitType: "IN_PERSON", reason: "" });
  const [refillDrug, setRefillDrug] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const [me, docs] = await Promise.all([
      apiFetch("/api/v1/portal/me"),
      apiFetch<{ doctors: any[] }>("/api/v1/portal/doctors"),
    ]);
    setData(me);
    setDoctors(docs.doctors);
    if (docs.doctors[0] && !apptForm.doctorId) {
      setApptForm((f) => ({ ...f, doctorId: docs.doctors[0].id }));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function bookAppointment(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/portal/appointments", { method: "POST", body: JSON.stringify(apptForm) });
    setNotice("Appointment booked successfully.");
    setApptForm((f) => ({ ...f, reason: "" }));
    await load();
  }

  async function requestRefill(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/portal/refill-requests", {
      method: "POST",
      body: JSON.stringify({ drugName: refillDrug }),
    });
    setRefillDrug("");
    setNotice("Prescription refill request sent to pharmacy & physician.");
    await load();
  }

  async function payInvoice(invoiceId: string, amount: number) {
    await apiFetch(`/api/v1/portal/invoices/${invoiceId}/pay`, {
      method: "POST",
      body: JSON.stringify({ amount, method: "ECOCASH" }),
    });
    setNotice("Payment recorded and receipt generated.");
    await load();
  }

  return (
    <AppShell
      title="My Patient Health Portal"
      subtitle={data?.patient ? `${data.patient.firstName} ${data.patient.lastName} • MRN: ${data.patient.mrn}` : "Loading..."}
    >
      {notice && <div className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800">{notice}</div>}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Upcoming & Past Visits" value={data.appointments.length} tone="teal" />
            <StatCard label="Released Lab Results" value={data.labResults.length} subtext="Clinician-verified only" />
            <StatCard label="Prescriptions" value={data.prescriptions.length} />
            <StatCard
              label="Outstanding Balance"
              value={formatMoney(
                data.invoices.reduce((s: number, i: any) => s + Number(i.balanceDue), 0)
              )}
              tone="amber"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Book Appointment or Telemedicine" subtitle="Choose an available hospital physician">
              <form onSubmit={bookAppointment} className="space-y-3 text-xs">
                <select
                  required
                  value={apptForm.doctorId}
                  onChange={(e) => setApptForm({ ...apptForm, doctorId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.firstName} {d.lastName} ({d.specialty || "General Practice"})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="datetime-local"
                    required
                    value={apptForm.scheduledStart}
                    onChange={(e) => setApptForm({ ...apptForm, scheduledStart: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  />
                  <select
                    value={apptForm.visitType}
                    onChange={(e) => setApptForm({ ...apptForm, visitType: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="IN_PERSON">In-Person Visit</option>
                    <option value="TELEMEDICINE">Telemedicine Video</option>
                  </select>
                </div>
                <input
                  required
                  placeholder="Reason for visit"
                  value={apptForm.reason}
                  onChange={(e) => setApptForm({ ...apptForm, reason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white">
                  Book Appointment
                </button>
              </form>
            </Panel>

            <Panel title="Request Prescription Refill" subtitle="Submitted directly to pharmacy review queue">
              <form onSubmit={requestRefill} className="space-y-3 text-xs">
                <input
                  required
                  placeholder="Medication Name & Strength (e.g. Metformin 500mg)"
                  value={refillDrug}
                  onChange={(e) => setRefillDrug(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">
                  Request Refill
                </button>
              </form>
              <div className="mt-4 space-y-2 text-xs">
                {data.telemedicine.map((t: any) => (
                  <div key={t.id} className="rounded border border-sky-200 bg-sky-50 p-2.5 text-sky-900">
                    Telemedicine Room: <strong>{t.roomCode}</strong> ({t.status})
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Released Laboratory Results" subtitle="Only results verified and released by authorised staff">
              {data.labResults.length === 0 ? (
                <EmptyState message="No released lab results yet." />
              ) : (
                <div className="space-y-2 text-xs">
                  {data.labResults.map((r: any) => (
                    <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex justify-between font-semibold">
                        <span>{r.testCatalog?.name}</span>
                        <Badge variant={r.result?.isAbnormal ? "warning" : "success"}>
                          {r.result?.isAbnormal ? "Abnormal" : "Normal"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-slate-700">{r.result?.resultValue}</p>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Invoices & Receipts" subtitle="Pay outstanding balances via EcoCash / Mobile Money">
              {data.invoices.length === 0 ? (
                <EmptyState message="No invoices on your account." />
              ) : (
                <div className="space-y-2 text-xs">
                  {data.invoices.map((inv: any) => (
                    <div key={inv.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                      <div>
                        <p className="font-bold">{inv.invoiceNumber}</p>
                        <p className="text-slate-500">
                          Total: {formatMoney(inv.totalAmount, inv.currency)} • Balance: {formatMoney(inv.balanceDue, inv.currency)}
                        </p>
                      </div>
                      {Number(inv.balanceDue) > 0 ? (
                        <button
                          onClick={() => void payInvoice(inv.id, Number(inv.balanceDue))}
                          className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white"
                        >
                          Pay via EcoCash
                        </button>
                      ) : (
                        <Badge variant="success">PAID</Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <AiAgentConsole
            agentKey="patient_services"
            title="AI Patient Services Assistant"
            suggestedPrompts={[
              "How do I prepare for my upcoming appointment?",
              "How can I view my released lab results and pay my invoice?",
            ]}
          />
        </>
      )}
    </AppShell>
  );
}
