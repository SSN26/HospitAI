"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function PharmacyDashboardPage() {
  const [medicines, setMedicines] = useState<any[]>([]);
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  async function load() {
    const [m, rx] = await Promise.all([
      apiFetch<{ medicines: any[] }>("/api/v1/pharmacy/medicines"),
      apiFetch<{ prescriptions: any[] }>("/api/v1/pharmacy/prescriptions"),
    ]);
    setMedicines(m.medicines);
    setPrescriptions(rx.prescriptions);
  }

  useEffect(() => {
    void load();
  }, []);

  async function dispenseSample(rx: any) {
    const firstMed = medicines.find((m) => m.totalStock > 0);
    if (!firstMed) return;
    const res = await apiFetch<{ warnings: string[] }>("/api/v1/pharmacy/dispense", {
      method: "POST",
      body: JSON.stringify({
        prescriptionId: rx.id,
        patientId: rx.patientId,
        medicineId: firstMed.id,
        quantity: 1,
      }),
    });
    setWarnings(res.warnings || []);
    await load();
  }

  return (
    <AppShell title="Hospital Pharmacy & FEFO Dispensing" subtitle="Catalogue, batches, expiry alerts, drug interaction checks & dispensing">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Medicines in Catalogue" value={medicines.length} tone="teal" />
        <StatCard label="Low-Stock Alerts" value={medicines.filter((m) => m.isLowStock).length} tone="rose" />
        <StatCard label="Pending Prescriptions" value={prescriptions.filter((p) => p.status === "PENDING").length} tone="amber" />
      </div>

      {warnings.length > 0 && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
          {warnings.map((w, i) => <p key={i}>{w}</p>)}
        </div>
      )}

      <Panel title="Medicine Stock & Expiry Watch">
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2">SKU</th>
                <th className="py-2">Generic / Brand</th>
                <th className="py-2">Stock</th>
                <th className="py-2">Reorder Threshold</th>
                <th className="py-2">Unit Price</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {medicines.map((m) => (
                <tr key={m.id} className="border-b border-slate-100">
                  <td className="py-2 font-mono">{m.sku}</td>
                  <td className="py-2 font-semibold">{m.genericName} ({m.brandName})</td>
                  <td className="py-2">{m.totalStock}</td>
                  <td className="py-2">{m.reorderThreshold}</td>
                  <td className="py-2">{formatMoney(m.unitPrice)}</td>
                  <td className="py-2">
                    {m.isLowStock ? <Badge variant="danger">LOW STOCK</Badge> : <Badge variant="success">HEALTHY</Badge>}
                    {m.expiringSoonCount > 0 && <Badge variant="warning">EXPIRING &lt;60D</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Prescriptions Queue">
        <div className="space-y-2 text-xs">
          {prescriptions.map((rx) => (
            <div key={rx.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
              <div>
                <p className="font-semibold">{rx.patient?.firstName} {rx.patient?.lastName} ({rx.patient?.mrn})</p>
                <p className="text-slate-500">{rx.items.map((i: any) => `${i.drugName} ${i.dosage}`).join(", ")}</p>
              </div>
              {rx.status === "PENDING" ? (
                <button onClick={() => void dispenseSample(rx)} className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white">
                  Dispense (FEFO)
                </button>
              ) : (
                <Badge variant="success">{rx.status}</Badge>
              )}
            </div>
          ))}
        </div>
      </Panel>

      <AiAgentConsole agentKey="pharmacy" title="AI Pharmacy Intelligence Agent" suggestedPrompts={["Which medicines are running low or expiring soon?"]} />
    </AppShell>
  );
}
