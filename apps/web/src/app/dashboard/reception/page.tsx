"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function ReceptionDashboardPage() {
  const [patients, setPatients] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [newPatient, setNewPatient] = useState({ firstName: "", lastName: "", phone: "", dateOfBirth: "1992-04-10", gender: "FEMALE" });
  const [checkInPatientId, setCheckInPatientId] = useState("");

  async function load() {
    const [p, q] = await Promise.all([
      apiFetch<{ patients: any[] }>("/api/v1/patients"),
      apiFetch<{ queue: any[] }>("/api/v1/appointments/queue"),
    ]);
    setPatients(p.patients);
    setQueue(q.queue);
    if (p.patients[0] && !checkInPatientId) setCheckInPatientId(p.patients[0].id);
  }

  useEffect(() => {
    void load();
  }, []);

  async function registerPatient(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/patients", { method: "POST", body: JSON.stringify(newPatient) });
    setNewPatient({ firstName: "", lastName: "", phone: "", dateOfBirth: "1992-04-10", gender: "FEMALE" });
    await load();
  }

  async function checkInWalkIn(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/appointments/queue/check-in", {
      method: "POST",
      body: JSON.stringify({ patientId: checkInPatientId, priority: "NORMAL" }),
    });
    await load();
  }

  async function updateQueue(entryId: string, status: string) {
    await apiFetch(`/api/v1/appointments/queue/${entryId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await load();
  }

  return (
    <AppShell title="Front Desk, Patient Registration & Digital Queue" subtitle="Walk-ins, appointments, check-ins, and live waiting room flow">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Registered Patients" value={patients.length} tone="teal" />
        <StatCard label="Active Waiting Queue" value={queue.filter((q) => q.status === "WAITING").length} tone="amber" />
        <StatCard label="In Consultation" value={queue.filter((q) => q.status === "IN_CONSULTATION").length} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Register New Patient">
          <form onSubmit={registerPatient} className="grid gap-2.5 sm:grid-cols-2 text-xs">
            <input required placeholder="First Name" value={newPatient.firstName} onChange={(e) => setNewPatient({ ...newPatient, firstName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input required placeholder="Last Name" value={newPatient.lastName} onChange={(e) => setNewPatient({ ...newPatient, lastName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input required placeholder="Phone (+263...)" value={newPatient.phone} onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="date" required value={newPatient.dateOfBirth} onChange={(e) => setNewPatient({ ...newPatient, dateOfBirth: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <button type="submit" className="sm:col-span-2 rounded-lg bg-teal-700 py-2 font-semibold text-white">Register Patient &amp; Assign MRN</button>
          </form>
        </Panel>

        <Panel title="Check-In to Digital Waiting Queue">
          <form onSubmit={checkInWalkIn} className="flex gap-2 text-xs">
            <select value={checkInPatientId} onChange={(e) => setCheckInPatientId(e.target.value)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2">
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.mrn} — {p.firstName} {p.lastName}</option>
              ))}
            </select>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">Check In</button>
          </form>

          <div className="mt-4 space-y-2 text-xs">
            {queue.map((q) => (
              <div key={q.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5">
                <div>
                  <span className="font-bold text-teal-800">{q.tokenNumber}</span> — {q.patient?.firstName} {q.patient?.lastName}{" "}
                  <Badge variant={q.priority === "URGENT" || q.priority === "EMERGENCY" ? "danger" : "neutral"}>{q.status}</Badge>
                </div>
                <div className="flex gap-1.5">
                  {q.status === "WAITING" && (
                    <button onClick={() => void updateQueue(q.id, "CALLED")} className="rounded bg-teal-700 px-2 py-1 text-white">Call</button>
                  )}
                  {q.status === "CALLED" && (
                    <button onClick={() => void updateQueue(q.id, "COMPLETED")} className="rounded bg-emerald-700 px-2 py-1 text-white">Complete</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <AiAgentConsole agentKey="patient_services" title="AI Patient Services Agent" suggestedPrompts={["Summarize waiting queue status and intake readiness"]} />
    </AppShell>
  );
}
