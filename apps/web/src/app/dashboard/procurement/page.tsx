"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function ProcurementDashboardPage() {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);

  async function load() {
    const [s, o] = await Promise.all([
      apiFetch<{ suppliers: any[] }>("/api/v1/procurement/suppliers"),
      apiFetch<{ orders: any[] }>("/api/v1/procurement/purchase-orders"),
    ]);
    setSuppliers(s.suppliers);
    setOrders(o.orders);
  }

  useEffect(() => {
    void load();
  }, []);

  async function receivePo(id: string) {
    await apiFetch(`/api/v1/procurement/purchase-orders/${id}/receive`, { method: "POST", body: JSON.stringify({}) });
    await load();
  }

  return (
    <AppShell title="Procurement, Suppliers & Inventory" subtitle="Suppliers, Purchase Orders, CEO Approval routing & Goods Received Notes">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Approved Suppliers" value={suppliers.length} tone="teal" />
        <StatCard label="Purchase Orders" value={orders.length} />
        <StatCard label="Pending Approval / Delivery" value={orders.filter((o) => ["PENDING_APPROVAL", "APPROVED", "ORDERED"].includes(o.status)).length} tone="amber" />
      </div>

      <Panel title="Purchase Orders">
        <div className="space-y-2 text-xs">
          {orders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
              <div>
                <p className="font-bold">{o.poNumber} — {o.supplier?.name}</p>
                <p className="text-slate-500">Total: {formatMoney(o.totalAmount)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={o.status === "RECEIVED" ? "success" : "warning"}>{o.status}</Badge>
                {o.status === "APPROVED" && (
                  <button onClick={() => void receivePo(o.id)} className="rounded bg-teal-700 px-2.5 py-1 font-semibold text-white">
                    Record GRN
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <AiAgentConsole agentKey="procurement" title="AI Procurement Agent" suggestedPrompts={["Which suppliers have outstanding deliveries or pending approvals?"]} />
    </AppShell>
  );
}
