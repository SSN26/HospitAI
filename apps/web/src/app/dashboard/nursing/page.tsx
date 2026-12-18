"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function NursingDashboardPage() {
  const [board, setBoard] = useState<any>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [vitals, setVitals] = useState({ patientId: "", temperatureC: 36.8, systolicBp: 120, diastolicBp: 80, spo2Percent: 98 });
  const [escalation, setEscalation] = useState({ patientId: "", severity: "HIGH", reason: "" });

  async function load() {
    const [b, p] = await Promise.all([
      apiFetch("/api/v1/nursing/station-board"),
      apiFetch<{ patients: any[] }>("/api/v1/patients"),
    ]);
    setBoard(b);
    setPatients(p.patients);
    if (p.patients[0] && !vitals.patientId) {
      setVitals((v) => ({ ...v, patientId: p.patients[0].id }));
      setEscalation((e) => ({ ...e, patientId: p.patients[0].id }));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function recordVitals(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/emr/vitals", { method: "POST", body: JSON.stringify(vitals) });
    await load();
  }

  async function raiseEscalation(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/nursing/escalations", { method: "POST", body: JSON.stringify(escalation) });
    setEscalation((x) => ({ ...x, reason: "" }));
    await load();
  }

  return (
    <AppShell title="Nursing Station & Ward Care" subtitle="Vitals, Triage, MAR, Observation Schedules, Handovers & Escalations">
      {board && (
        <div className="grid gap-4 sm:grid-cols-4">
          <StatCard label="Current Inpatients" value={board.admissions.length} tone="teal" />
          <StatCard label="Pending Observations" value={board.observations.length} tone="amber" />
          <StatCard label="Open Escalations" value={board.escalations.length} tone={board.escalations.length > 0 ? "rose" : "default"} />
          <StatCard label="Recent Assessments" value={board.assessments.length} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Record Patient Vital Signs">
          <form onSubmit={recordVitals} className="space-y-3 text-xs">
            <select
              value={vitals.patientId}
              onChange={(e) => setVitals({ ...vitals, patientId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.mrn} — {p.firstName} {p.lastName}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.1" placeholder="Temp °C" value={vitals.temperatureC} onChange={(e) => setVitals({ ...vitals, temperatureC: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input type="number" placeholder="SpO2 %" value={vitals.spo2Percent} onChange={(e) => setVitals({ ...vitals, spo2Percent: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input type="number" placeholder="Systolic BP" value={vitals.systolicBp} onChange={(e) => setVitals({ ...vitals, systolicBp: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input type="number" placeholder="Diastolic BP" value={vitals.diastolicBp} onChange={(e) => setVitals({ ...vitals, diastolicBp: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white">Save Vitals</button>
          </form>
        </Panel>

        <Panel title="Raise Clinical Escalation Alert">
          <form onSubmit={raiseEscalation} className="space-y-3 text-xs">
            <select
              value={escalation.patientId}
              onChange={(e) => setEscalation({ ...escalation, patientId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.mrn} — {p.firstName} {p.lastName}</option>
              ))}
            </select>
            <select value={escalation.severity} onChange={(e) => setEscalation({ ...escalation, severity: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <input required placeholder="Escalation reason" value={escalation.reason} onChange={(e) => setEscalation({ ...escalation, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white">Send Alert</button>
          </form>
          {board?.escalations?.length > 0 && (
            <div className="mt-3 space-y-1.5 text-xs">
              {board.escalations.map((e: any) => (
                <div key={e.id} className="flex items-center justify-between rounded border border-rose-200 bg-rose-50 p-2">
                  <span>{e.patient?.firstName} {e.patient?.lastName}: {e.reason}</span>
                  <Badge variant="danger">{e.severity}</Badge>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <AiAgentConsole
        agentKey="nursing"
        title="AI Nursing Intelligence Agent"
        suggestedPrompts={["Summarize open nursing escalations and pending observations", "Draft ward shift handover checklist"]}
      />
    </AppShell>
  );
}
