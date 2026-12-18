"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function HrDashboardPage() {
  const [employees, setEmployees] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);

  async function load() {
    const [e, l] = await Promise.all([
      apiFetch<{ employees: any[] }>("/api/v1/hr/employees"),
      apiFetch<{ leaves: any[] }>("/api/v1/hr/leaves"),
    ]);
    setEmployees(e.employees);
    setLeaves(l.leaves);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <AppShell title="Human Resources & Workforce Planning" subtitle="Staff directory, department allocation, shifts, leave & payroll readiness">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active Staff" value={employees.length} tone="teal" />
        <StatCard label="Monthly Base Payroll" value={formatMoney(employees.reduce((s, e) => s + Number(e.baseSalary), 0))} />
        <StatCard label="Pending Leave Requests" value={leaves.filter((l) => l.status === "PENDING").length} tone="amber" />
      </div>

      <Panel title="Hospital Staff Directory">
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2">Code</th>
                <th className="py-2">Name</th>
                <th className="py-2">Role / Title</th>
                <th className="py-2">Department</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id} className="border-b border-slate-100">
                  <td className="py-2 font-mono">{e.employeeCode}</td>
                  <td className="py-2 font-semibold">{e.user?.firstName} {e.user?.lastName}</td>
                  <td className="py-2">{e.jobTitle}</td>
                  <td className="py-2">{e.department?.name || "Executive / Admin"}</td>
                  <td className="py-2"><Badge variant="success">{e.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <AiAgentConsole agentKey="hr" title="AI HR Workforce Agent" suggestedPrompts={["Review staff allocation across departments"]} />
    </AppShell>
  );
}
