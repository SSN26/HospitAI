"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function HospitalAdminDashboardPage() {
  const [hospital, setHospital] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [branding, setBranding] = useState({ name: "", primaryColor: "#0f766e", motto: "" });

  async function load() {
    const [cfg, usr, aud] = await Promise.all([
      apiFetch<{ hospital: any }>("/api/v1/hospital/config"),
      apiFetch<{ users: any[] }>("/api/v1/hospital/users"),
      apiFetch<{ logs: any[] }>("/api/v1/hospital/audit-logs").catch(() => ({ logs: [] })),
    ]);
    setHospital(cfg.hospital);
    setUsers(usr.users);
    setLogs(aud.logs || []);
    if (cfg.hospital) {
      setBranding({
        name: cfg.hospital.name,
        primaryColor: cfg.hospital.primaryColor,
        motto: cfg.hospital.motto || "",
      });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveBranding(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/v1/hospital/config", { method: "PATCH", body: JSON.stringify(branding) });
    await load();
  }

  async function toggleSuspend(u: any) {
    await apiFetch(`/api/v1/hospital/users/${u.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ suspended: u.isActive }),
    });
    await load();
  }

  return (
    <AppShell title="Hospital Administration & Governance" subtitle="Tenant configuration, branding, staff accounts & tamper-evident audit trails">
      {hospital && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Branches" value={hospital.branches?.length ?? 0} tone="teal" />
          <StatCard label="Departments" value={hospital.departments?.length ?? 0} />
          <StatCard label="Hospital Users" value={users.length} tone="sky" />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Hospital Branding & Identity">
          <form onSubmit={saveBranding} className="space-y-3 text-xs">
            <input value={branding.name} onChange={(e) => setBranding({ ...branding, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Hospital Name" />
            <input value={branding.motto} onChange={(e) => setBranding({ ...branding, motto: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Hospital Motto" />
            <div className="flex items-center gap-3">
              <label className="font-semibold">Brand Color:</label>
              <input type="color" value={branding.primaryColor} onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })} />
            </div>
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white">Save Hospital Settings</button>
          </form>
        </Panel>

        <Panel title="Tamper-Evident Audit Log (Latest Events)">
          <div className="max-h-64 space-y-1.5 overflow-y-auto text-xs">
            {logs.slice(0, 15).map((l) => (
              <div key={l.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                <span className="font-bold text-slate-800">{l.action}</span> • {l.resourceType} •{" "}
                <span className="text-slate-500">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Hospital User Accounts">
        <div className="space-y-2 text-xs">
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5">
              <div>
                <p className="font-semibold">{u.firstName} {u.lastName} ({u.email})</p>
                <p className="text-slate-500">{u.role.replace(/_/g, " ")}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={u.isActive ? "success" : "danger"}>{u.isActive ? "ACTIVE" : "SUSPENDED"}</Badge>
                <button onClick={() => void toggleSuspend(u)} className="rounded border border-slate-300 px-2.5 py-1 font-semibold">
                  {u.isActive ? "Suspend" : "Reactivate"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </AppShell>
  );
}
