"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, Panel, StatCard } from "@/components/ui/Primitives";
import { apiFetch, formatMoney } from "@/lib/api";

export default function FinanceDashboardPage() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [recon, setRecon] = useState<any>(null);

  async function load() {
    const [inv, rec] = await Promise.all([
      apiFetch<{ invoices: any[] }>("/api/v1/billing/invoices"),
      apiFetch("/api/v1/billing/reconciliation"),
    ]);
    setInvoices(inv.invoices);
    setRecon(rec);
  }

  useEffect(() => {
    void load();
  }, []);

  async function recordPayment(invoiceId: string, amount: number, method: string) {
    await apiFetch(`/api/v1/billing/invoices/${invoiceId}/payments`, {
      method: "POST",
      body: JSON.stringify({ amount, method }),
    });
    await load();
  }

  return (
    <AppShell title="Billing, Payments & Financial Management" subtitle="Multi-currency invoicing, EcoCash/OneMoney/Paynow/Bank reconciliation & credit notes">
      {recon && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Total Invoiced" value={formatMoney(recon.totalInvoiced)} tone="teal" />
          <StatCard label="Total Collected" value={formatMoney(recon.totalCollected)} />
          <StatCard label="Outstanding Receivables" value={formatMoney(recon.totalOutstanding)} tone="amber" />
        </div>
      )}

      <Panel title="Patient Invoices & Payment Recording">
        <div className="space-y-2 text-xs">
          {invoices.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
              <div>
                <p className="font-bold">{inv.invoiceNumber} — {inv.patient?.firstName} {inv.patient?.lastName}</p>
                <p className="text-slate-500">
                  Total: {formatMoney(inv.totalAmount, inv.currency)} • Paid: {formatMoney(inv.paidAmount, inv.currency)} • Due: {formatMoney(inv.balanceDue, inv.currency)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={inv.status === "PAID" ? "success" : "warning"}>{inv.status}</Badge>
                {Number(inv.balanceDue) > 0 && (
                  <>
                    <button onClick={() => void recordPayment(inv.id, Number(inv.balanceDue), "ECOCASH")} className="rounded bg-teal-700 px-2.5 py-1 font-semibold text-white">
                      Pay EcoCash
                    </button>
                    <button onClick={() => void recordPayment(inv.id, Number(inv.balanceDue), "CARD")} className="rounded bg-slate-900 px-2.5 py-1 font-semibold text-white">
                      Pay Card
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <AiAgentConsole agentKey="finance" title="AI Finance Intelligence Agent" suggestedPrompts={["Analyze outstanding patient balances and revenue by payment method"]} />
    </AppShell>
  );
}
