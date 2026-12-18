"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function DoctorDashboardPage() {
  const [patients, setPatients] = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<string>("");
  const [chart, setChart] = useState<any>(null);
  const [consultForm, setConsultForm] = useState({ chiefComplaint: "", assessment: "", treatmentPlan: "" });
  const [rxForm, setRxForm] = useState({ drugName: "", dosage: "500mg", frequency: "TDS", durationDays: 5, quantity: 15 });
  const [fhirJson, setFhirJson] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ patients: any[] }>("/api/v1/patients").then((d) => {
      setPatients(d.patients);
      if (d.patients[0]) setSelectedPatient(d.patients[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedPatient) return;
    apiFetch(`/api/v1/emr/patients/${selectedPatient}/chart`).then(setChart).catch(() => {});
  }, [selectedPatient]);

  async function saveConsultation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatient) return;
    await apiFetch("/api/v1/emr/consultations", {
      method: "POST",
      body: JSON.stringify({ patientId: selectedPatient, ...consultForm }),
    });
    setConsultForm({ chiefComplaint: "", assessment: "", treatmentPlan: "" });
    const updated = await apiFetch(`/api/v1/emr/patients/${selectedPatient}/chart`);
    setChart(updated);
  }

  async function issuePrescription(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatient) return;
    await apiFetch("/api/v1/emr/prescriptions", {
      method: "POST",
      body: JSON.stringify({ patientId: selectedPatient, items: [rxForm] }),
    });
    setRxForm({ drugName: "", dosage: "500mg", frequency: "TDS", durationDays: 5, quantity: 15 });
    const updated = await apiFetch(`/api/v1/emr/patients/${selectedPatient}/chart`);
    setChart(updated);
  }

  async function exportFhir() {
    if (!selectedPatient) return;
    const bundle = await apiFetch(`/api/v1/emr/patients/${selectedPatient}/fhir-bundle`);
    setFhirJson(JSON.stringify(bundle, null, 2));
  }

  return (
    <AppShell
      title="Physician Clinical & EMR Workbench"
      subtitle="Consultations, ICD-10 Diagnoses, Prescriptions, HL7 FHIR Interoperability & Clinical AI Support"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active Hospital Patients" value={patients.length} tone="teal" />
        <StatCard label="Patient Consultations" value={chart?.consultations?.length ?? 0} />
        <StatCard label="Patient Prescriptions" value={chart?.prescriptions?.length ?? 0} />
      </div>

      <Panel
        title="Select Patient Chart"
        actions={
          <button onClick={() => void exportFhir()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">
            Export HL7 FHIR R4 Bundle
          </button>
        }
      >
        <select
          value={selectedPatient}
          onChange={(e) => setSelectedPatient(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.mrn} — {p.firstName} {p.lastName} ({p.gender})
            </option>
          ))}
        </select>

        {chart && (
          <div className="mt-4 grid gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="font-bold text-slate-800">Allergies &amp; Conditions</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chart.patient.allergies.map((a: any) => (
                  <Badge key={a.id} variant="danger">{a.allergen} ({a.severity})</Badge>
                ))}
                {chart.patient.conditions.map((c: any) => (
                  <Badge key={c.id} variant="info">{c.conditionName}</Badge>
                ))}
                {chart.patient.allergies.length === 0 && chart.patient.conditions.length === 0 && (
                  <span className="text-slate-500">No allergies or chronic conditions flagged.</span>
                )}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="font-bold text-slate-800">Recent Consultations ({chart.consultations.length})</p>
              {chart.consultations.slice(0, 3).map((c: any) => (
                <div key={c.id} className="mt-1.5 border-t border-slate-100 pt-1">
                  <p className="font-semibold">{c.chiefComplaint}</p>
                  <p className="text-slate-500">{c.assessment || "No assessment text"}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {fhirJson && (
          <pre className="mt-4 max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-emerald-300">
            {fhirJson}
          </pre>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Record Doctor Consultation" subtitle="AI supports documentation; clinician owns final sign-off">
          <form onSubmit={saveConsultation} className="space-y-3 text-xs">
            <input
              required
              placeholder="Chief Complaint"
              value={consultForm.chiefComplaint}
              onChange={(e) => setConsultForm({ ...consultForm, chiefComplaint: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <textarea
              placeholder="Clinical Assessment"
              value={consultForm.assessment}
              onChange={(e) => setConsultForm({ ...consultForm, assessment: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
              rows={2}
            />
            <textarea
              placeholder="Treatment Plan"
              value={consultForm.treatmentPlan}
              onChange={(e) => setConsultForm({ ...consultForm, treatmentPlan: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
              rows={2}
            />
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white">
              Save Consultation Note
            </button>
          </form>
        </Panel>

        <Panel title="Issue Electronic Prescription" subtitle="Routed to Hospital Pharmacy for FEFO dispensing">
          <form onSubmit={issuePrescription} className="space-y-3 text-xs">
            <input
              required
              placeholder="Drug Name (e.g. Amoxicillin)"
              value={rxForm.drugName}
              onChange={(e) => setRxForm({ ...rxForm, drugName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="Dosage"
                value={rxForm.dosage}
                onChange={(e) => setRxForm({ ...rxForm, dosage: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                placeholder="Frequency"
                value={rxForm.frequency}
                onChange={(e) => setRxForm({ ...rxForm, frequency: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="number"
                placeholder="Qty"
                value={rxForm.quantity}
                onChange={(e) => setRxForm({ ...rxForm, quantity: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">
              Sign &amp; Send Prescription
            </button>
          </form>
        </Panel>
      </div>

      <AiAgentConsole
        agentKey="clinical_assistance"
        title="AI Clinical Assistance Agent (Decision Support Only)"
        voiceEnabled
        suggestedPrompts={[
          "Prepare structured SOAP summary checklist for this consultation",
          "Check missing clinical documentation before sign-off",
        ]}
      />
    </AppShell>
  );
}
