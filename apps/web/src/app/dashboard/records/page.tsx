"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function MedicalRecordsDashboardPage() {
  const [patients, setPatients] = useState<any[]>([]);
  const [fhirPreview, setFhirPreview] = useState<string>("");

  useEffect(() => {
    apiFetch<{ patients: any[] }>("/api/v1/patients").then((d) => setPatients(d.patients)).catch(() => {});
  }, []);

  async function inspectFhir(patientId: string) {
    const bundle = await apiFetch(`/api/v1/emr/patients/${patientId}/fhir-bundle`);
    setFhirPreview(JSON.stringify(bundle, null, 2));
  }

  return (
    <AppShell title="Medical Records & HL7 FHIR Interoperability" subtitle="Master Patient Index, consent logs, audit history & FHIR exports">
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Indexed Patient Records" value={patients.length} tone="teal" />
        <StatCard label="Standard" value="HL7 FHIR R4" subtext="ICD-10 & SNOMED CT ready" />
      </div>

      <Panel title="Patient Master Index">
        <div className="space-y-2 text-xs">
          {patients.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5">
              <span><strong>{p.mrn}</strong> — {p.firstName} {p.lastName} ({p.nationalId || "No National ID"})</span>
              <button onClick={() => void inspectFhir(p.id)} className="rounded bg-slate-900 px-3 py-1 font-semibold text-white">
                Export FHIR Bundle
              </button>
            </div>
          ))}
        </div>
        {fhirPreview && (
          <pre className="mt-4 max-h-60 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-emerald-300">
            {fhirPreview}
          </pre>
        )}
      </Panel>
    </AppShell>
  );
}
