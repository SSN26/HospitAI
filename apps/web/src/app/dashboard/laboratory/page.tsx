"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function LaboratoryDashboardPage() {
  const [requests, setRequests] = useState<any[]>([]);

  async function load() {
    const res = await apiFetch<{ requests: any[] }>("/api/v1/lab/requests");
    setRequests(res.requests);
  }

  useEffect(() => {
    void load();
  }, []);

  async function collectSample(id: string) {
    await apiFetch(`/api/v1/lab/requests/${id}/collect-sample`, { method: "POST", body: JSON.stringify({}) });
    await load();
  }

  async function enterAndVerify(id: string) {
    await apiFetch(`/api/v1/lab/requests/${id}/result`, {
      method: "POST",
      body: JSON.stringify({ resultValue: "Within normal reference limits", isAbnormal: false }),
    });
    await apiFetch(`/api/v1/lab/requests/${id}/verify`, { method: "POST", body: JSON.stringify({ releaseToPatient: true }) });
    await load();
  }

  return (
    <AppShell title="Laboratory Information Management (LIMS)" subtitle="Sample barcodes, tracking, verification & clinician notifications">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total Lab Orders" value={requests.length} tone="teal" />
        <StatCard label="Pending Processing" value={requests.filter((r) => ["REQUESTED", "SAMPLE_COLLECTED"].includes(r.status)).length} tone="amber" />
        <StatCard label="Verified & Released" value={requests.filter((r) => r.status === "RELEASED").length} />
      </div>

      <Panel title="Laboratory Worklist">
        <div className="space-y-2 text-xs">
          {requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
              <div>
                <p className="font-semibold">{r.testCatalog?.name} — {r.patient?.firstName} {r.patient?.lastName}</p>
                <p className="text-slate-500">
                  Barcode: {r.sample?.barcode || "Pending collection"} • Result: {r.result?.resultValue || "Pending"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={r.status === "RELEASED" ? "success" : "warning"}>{r.status}</Badge>
                {r.status === "REQUESTED" && (
                  <button onClick={() => void collectSample(r.id)} className="rounded bg-sky-700 px-2.5 py-1 font-semibold text-white">
                    Collect Sample
                  </button>
                )}
                {r.status === "SAMPLE_COLLECTED" && (
                  <button onClick={() => void enterAndVerify(r.id)} className="rounded bg-teal-700 px-2.5 py-1 font-semibold text-white">
                    Verify &amp; Release
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <AiAgentConsole agentKey="laboratory" title="AI Laboratory Intelligence Agent" suggestedPrompts={["Identify delayed samples and abnormal results"]} />
    </AppShell>
  );
}
