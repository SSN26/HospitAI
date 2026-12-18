"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function InsuranceDashboardPage() {
  const [providers, setProviders] = useState<any[]>([]);
  const [claims, setClaims] = useState<any[]>([]);

  async function load() {
    const [p, c] = await Promise.all([
      apiFetch<{ providers: any[] }>("/api/v1/insurance/providers"),
      apiFetch<{ claims: any[] }>("/api/v1/insurance/claims"),
    ]);
    setProviders(p.providers);
    setClaims(c.claims);
  }

  useEffect(() => {
    void load();
  }, []);

  async function adjudicate(id: string, status: "APPROVED" | "REJECTED", amount: number) {
    await apiFetch(`/api/v1/insurance/claims/${id}/adjudicate`, {
      method: "PATCH",
      body: JSON.stringify({ status, approvedAmount: status === "APPROVED" ? amount : 0 }),
    });
    await load();
  }

  return (
    <AppShell title="Medical Aid & Insurance Claims" subtitle="CIMAS, PSMAS & medical aid member verification, claim tracking & reconciliation">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Medical Aid Providers" value={providers.length} tone="teal" />
        <StatCard label="Total Claims" value={claims.length} />
        <StatCard label="Pending Claims" value={claims.filter((c) => ["DRAFT", "SUBMITTED", "UNDER_REVIEW"].includes(c.status)).length} tone="amber" />
      </div>

      <Panel title="Insurance Claims Register">
        <div className="space-y-2 text-xs">
          {claims.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
              <div>
                <p className="font-bold">{c.claimNumber} • {c.provider?.name}</p>
                <p className="text-slate-500">
                  Patient: {c.patient?.firstName} {c.patient?.lastName} • Claimed: {formatMoney(c.claimedAmount)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={c.status === "APPROVED" || c.status === "PAID" ? "success" : c.status === "REJECTED" ? "danger" : "warning"}>
                  {c.status}
                </Badge>
                {["SUBMITTED", "UNDER_REVIEW"].includes(c.status) && (
                  <>
                    <button onClick={() => void adjudicate(c.id, "APPROVED", Number(c.claimedAmount))} className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white">
                      Approve
                    </button>
                    <button onClick={() => void adjudicate(c.id, "REJECTED", 0)} className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white">
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </AppShell>
  );
}
