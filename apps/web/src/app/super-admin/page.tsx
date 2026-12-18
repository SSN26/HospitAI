"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function SuperAdminPage() {
  const [overview, setOverview] = useState<any>(null);
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [newPlan, setNewPlan] = useState({ code: "", name: "", monthlyPriceUsd: 990, annualPriceUsd: 9900 });

  async function loadAll() {
    const [ov, hosp, pl, hl] = await Promise.all([
      apiFetch("/api/v1/super-admin/overview"),
      apiFetch<{ hospitals: any[] }>("/api/v1/super-admin/hospitals"),
      apiFetch<{ plans: any[] }>("/api/v1/super-admin/plans"),
      apiFetch("/api/v1/super-admin/health"),
    ]);
    setOverview(ov.kpis);
    setHospitals(hosp.hospitals);
    setPlans(pl.plans);
    setHealth(hl);
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function approveHospital(id: string) {
    await apiFetch(`/api/v1/super-admin/hospitals/${id}/approve`, { method: "POST" });
    await loadAll();
  }

  async function suspendHospital(id: string) {
    await apiFetch(`/api/v1/super-admin/hospitals/${id}/suspend`, {
      method: "POST",
      body: JSON.stringify({ reason: "Suspended by SaaS Super Admin" }),
    });
    await loadAll();
  }

  async function createPlan(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/super-admin/plans", {
      method: "POST",
      body: JSON.stringify({
        ...newPlan,
        includedModules: ["PATIENTS", "APPOINTMENTS", "EMR", "PHARMACY", "BILLING"],
      }),
    });
    setNewPlan({ code: "", name: "", monthlyPriceUsd: 990, annualPriceUsd: 9900 });
    await loadAll();
  }

  return (
    <AppShell
      title="HospitAI SaaS Super Administrator HQ"
      subtitle="Multi-tenant hospital provisioning, subscriptions & platform health (Clinical PHI isolated)"
    >
      {overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Hospital Tenants" value={overview.totalHospitals} subtext={`${overview.activeHospitals} active • ${overview.pendingHospitals} pending`} tone="teal" />
          <StatCard label="Monthly Recurring Revenue" value={formatMoney(overview.mrrUsd, "USD")} subtext="Active subscriptions" />
          <StatCard label="Platform AI Queries" value={overview.totalAiQueries} subtext="Across all tenants" tone="sky" />
          <StatCard label="System Health" value={health?.status || "CHECKING"} subtext={`DB: ${health?.database} • Redis: ${health?.redis}`} />
        </div>
      )}

      <Panel title="Hospital Tenants & Onboarding Approvals" subtitle="Approve, monitor, or suspend hospital tenants">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-3">Hospital</th>
                <th className="py-2 pr-3">City / Country</th>
                <th className="py-2 pr-3">Users</th>
                <th className="py-2 pr-3">Plan</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {hospitals.map((h) => (
                <tr key={h.id} className="border-b border-slate-100">
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{h.name}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{h.city}, {h.country}</td>
                  <td className="py-2.5 pr-3">{h._count?.users ?? 0}</td>
                  <td className="py-2.5 pr-3">{h.subscriptions?.[0]?.plan?.name || "Unassigned"}</td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={h.status === "ACTIVE" ? "success" : h.status === "PENDING_APPROVAL" ? "warning" : "danger"}>
                      {h.status}
                    </Badge>
                  </td>
                  <td className="flex gap-2 py-2.5">
                    {h.status !== "ACTIVE" && (
                      <button onClick={() => void approveHospital(h.id)} className="rounded bg-teal-700 px-2.5 py-1 font-semibold text-white">
                        Approve
                      </button>
                    )}
                    {h.status === "ACTIVE" && (
                      <button onClick={() => void suspendHospital(h.id)} className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white">
                        Suspend
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Subscription Packages" subtitle="Configurable SaaS pricing without code changes">
          <div className="space-y-2 text-xs">
            {plans.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                <div>
                  <p className="font-bold text-slate-900">{p.name} ({p.code})</p>
                  <p className="text-slate-500">AI Limit: {p.aiMonthlyQueries} queries/mo • Max Users: {p.maxUsers}</p>
                </div>
                <p className="font-bold text-teal-700">${Number(p.monthlyPriceUsd)}/mo</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Create Custom SaaS Package" subtitle="Add a new commercial tier">
          <form onSubmit={createPlan} className="space-y-3 text-xs">
            <input
              required
              placeholder="Package Code (e.g. GROUP_UNLIMITED)"
              value={newPlan.code}
              onChange={(e) => setNewPlan({ ...newPlan, code: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              required
              placeholder="Package Name"
              value={newPlan.name}
              onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                placeholder="Monthly USD"
                value={newPlan.monthlyPriceUsd}
                onChange={(e) => setNewPlan({ ...newPlan, monthlyPriceUsd: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="number"
                required
                placeholder="Annual USD"
                value={newPlan.annualPriceUsd}
                onChange={(e) => setNewPlan({ ...newPlan, annualPriceUsd: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">
              Save Subscription Package
            </button>
          </form>
        </Panel>
      </div>
    </AppShell>
  );
}
