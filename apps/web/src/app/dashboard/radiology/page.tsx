"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, EmptyState, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function RadiologyDashboardPage() {
  const [worklist, setWorklist] = useState<any[]>([]);
  const [pacs, setPacs] = useState<any>(null);

  async function load() {
    const res = await apiFetch<{ requests: any[]; pacsIntegration: any }>("/api/v1/radiology/worklist");
    setWorklist(res.requests);
    setPacs(res.pacsIntegration);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <AppShell title="Radiology & Diagnostic Imaging" subtitle="Imaging requests, radiologist worklist, DICOM & PACS integration readiness">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Imaging Worklist" value={worklist.length} tone="teal" />
        <StatCard label="Pending Reports" value={worklist.filter((w) => w.status !== "VERIFIED").length} tone="amber" />
        <StatCard label="PACS / DICOMweb" value={pacs?.configured ? "CONNECTED" : "INTERFACE READY"} />
      </div>

      <Panel title="Radiology Worklist">
        {worklist.length === 0 ? (
          <EmptyState message="No imaging studies currently queued." />
        ) : (
          <div className="space-y-2 text-xs">
            {worklist.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                <div>
                  <p className="font-bold">{w.modality} — {w.bodyPart}</p>
                  <p className="text-slate-500">Patient: {w.patient?.firstName} {w.patient?.lastName}</p>
                </div>
                <Badge variant={w.status === "VERIFIED" ? "success" : "warning"}>{w.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </AppShell>
  );
}
