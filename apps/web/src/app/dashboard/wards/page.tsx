"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function WardsDashboardPage() {
  const [wards, setWards] = useState<any[]>([]);

  async function load() {
    const res = await apiFetch<{ wards: any[] }>("/api/v1/inpatient/wards");
    setWards(res.wards);
  }

  useEffect(() => {
    void load();
  }, []);

  async function markCleaned(bedId: string) {
    await apiFetch(`/api/v1/inpatient/beds/${bedId}/mark-cleaned`, { method: "POST" });
    await load();
  }

  const allBeds = wards.flatMap((w) => w.beds || []);

  return (
    <AppShell title="Inpatient Wards & Bed Management" subtitle="Live bed occupancy, cleaning turnover, transfers & discharge flow">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total Beds" value={allBeds.length} tone="teal" />
        <StatCard label="Occupied Beds" value={allBeds.filter((b) => b.status === "OCCUPIED").length} tone="sky" />
        <StatCard label="Available Beds" value={allBeds.filter((b) => b.status === "AVAILABLE").length} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {wards.map((w) => (
          <Panel key={w.id} title={w.name} subtitle={`${w.wardType} • ${w.floor || "Main"}`}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
              {(w.beds || []).map((b: any) => (
                <div key={b.id} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{b.bedNumber}</span>
                    <Badge variant={b.status === "AVAILABLE" ? "success" : b.status === "OCCUPIED" ? "info" : "warning"}>
                      {b.status}
                    </Badge>
                  </div>
                  {b.status === "CLEANING" && (
                    <button onClick={() => void markCleaned(b.id)} className="mt-2 w-full rounded bg-teal-700 py-1 font-semibold text-white">
                      Mark Cleaned
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>

      <AiAgentConsole agentKey="operations" title="AI Hospital Operations Agent" suggestedPrompts={["Analyze current bed occupancy and ward bottlenecks"]} />
    </AppShell>
  );
}
