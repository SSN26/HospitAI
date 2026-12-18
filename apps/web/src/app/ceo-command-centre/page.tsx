"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Badge, EmptyState, Panel, StatCard } from "@/components/ui/Primitives";
import { API_BASE, apiFetch, formatMoney, getSession } from "@/lib/api";

export default function CeoCommandCentrePage() {
  const [days, setDays] = useState(30);
  const [snapshot, setSnapshot] = useState<any>(null);
  const [mlInsights, setMlInsights] = useState<any>(null);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [snap, ml, appr] = await Promise.all([
        apiFetch(`/api/v1/analytics/command-centre?days=${days}`),
        apiFetch("/api/v1/ai/ml-insights").catch(() => null),
        apiFetch<{ approvals: any[] }>("/api/v1/ai/approvals").catch(() => ({ approvals: [] })),
      ]);
      setSnapshot(snap);
      setMlInsights(ml);
      setApprovals(appr.approvals || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load Command Centre");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function decideApproval(id: string, decision: "APPROVED" | "REJECTED") {
    await apiFetch(`/api/v1/ai/approvals/${id}/decide`, {
      method: "POST",
      body: JSON.stringify({ decision, decisionNotes: `Decided by CEO from Command Centre` }),
    });
    await loadData();
  }

  async function downloadReport(type: "pdf" | "excel") {
    const session = getSession();
    if (!session) return;
    const res = await fetch(`${API_BASE}/api/v1/analytics/export/${type}`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = type === "pdf" ? "hospitai-executive-report.pdf" : "hospitai-executive-report.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  }

  const cur = snapshot?.currency || "USD";
  const fin = snapshot?.financialOverview;
  const pat = snapshot?.patientOverview;
  const ops = snapshot?.hospitalOperations;
  const pharm = snapshot?.pharmacyOverview;
  const lab = snapshot?.laboratoryOverview;

  return (
    <AppShell
      title="AI Hospital CEO Command Centre"
      subtitle={
        snapshot
          ? `${snapshot.hospitalName} • Verified Data Timestamp: ${new Date(snapshot.dataTimestamp).toLocaleString()}`
          : "Loading live hospital telemetry..."
      }
    >
      {/* Controls & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Reporting Window:</label>
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                days === d ? "bg-teal-700 text-white" : "border border-slate-200 bg-white text-slate-700"
              }`}
            >
              Last {d} Days
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            onClick={() => void downloadReport("pdf")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </button>
          <button
            onClick={() => void downloadReport("excel")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {loading && !snapshot && <p className="text-sm text-slate-500">Querying live hospital databases...</p>}

      {snapshot && (
        <>
          {/* KPI Row 1: Financial Overview */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Revenue This Month (Actual)"
              value={formatMoney(fin.revenueThisMonth, cur)}
              subtext={`Total Collected: ${formatMoney(fin.totalRevenue, cur)} • MoM ${fin.revenueChangePercent}%`}
              badge="ACTUAL"
              tone="teal"
            />
            <StatCard
              label="Total Expenditure (PO + Payroll)"
              value={formatMoney(fin.totalExpenditure, cur)}
              subtext={`Operating POs: ${formatMoney(fin.operatingExpenses, cur)}`}
              badge="ACTUAL"
            />
            <StatCard
              label="Outstanding Patient Balances"
              value={formatMoney(fin.outstandingPatientBalances, cur)}
              subtext={`Pending Claims (${fin.pendingInsuranceClaimsCount}): ${formatMoney(fin.pendingInsuranceClaimsAmount, cur)}`}
              badge="RECEIVABLES"
              tone="amber"
            />
            <StatCard
              label="Bed Occupancy Rate"
              value={`${ops.bedOccupancyPercent}%`}
              subtext={`${ops.occupiedBeds} occupied • ${ops.availableBeds} available • ${ops.cleaningBeds} cleaning`}
              badge={`${pat.currentAdmissions} ADMITTED`}
              tone="sky"
            />
          </div>

          {/* KPI Row 2: Clinical, Pharmacy & Lab */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Patients & Wait Time"
              value={`${pat.averageWaitMinutes} min avg wait`}
              subtext={`${pat.totalRegisteredPatients} registered • ${pat.patientsTreatedToday} visits today`}
            />
            <StatCard
              label="Pharmacy Stock Alerts"
              value={`${pharm.lowStockCount} Low Stock`}
              subtext={`${pharm.totalMedicineUnits} units on hand • ${pharm.expiringSoonCount} expiring <60d`}
              tone={pharm.lowStockCount > 0 ? "rose" : "default"}
            />
            <StatCard
              label="Laboratory Operations"
              value={`${lab.testsPerformed} Tests`}
              subtext={`${lab.pendingTests} pending • ${lab.delayedTests} delayed • ${lab.verifiedResults} verified`}
            />
            <StatCard
              label="Pending CEO Approvals"
              value={approvals.filter((a) => a.status === "PENDING").length}
              subtext="Expenditure & Procurement Sign-offs"
              tone="amber"
            />
          </div>

          {/* Interactive Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Revenue by Department (Actuals)" subtitle="Attributed from verified invoice line items">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={fin.revenueByDepartment}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="revenue" fill="#0f766e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="14-Day Cash Flow (Inflow vs Purchase Orders)" subtitle="Actual payments collected vs procurement commitments">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={fin.cashFlowSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="inflow" stroke="#0f766e" fill="#99f6e4" />
                    <Area type="monotone" dataKey="outflow" stroke="#e11d48" fill="#fecdd3" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* AI Hospital CEO Executive Assistant (Text & Voice) */}
          <AiAgentConsole
            agentKey="ceo_executive"
            title="AI Hospital CEO Executive Assistant"
            voiceEnabled
            suggestedPrompts={[
              "What is our total revenue this month?",
              "How much revenue did each department generate?",
              "What is our current bed occupancy rate?",
              "Which medicines are running low?",
              "What are our outstanding patient balances and pending insurance claims?",
              "Which departments have the longest waiting times?",
              "Prepare a procurement and expenditure report",
            ]}
          />

          {/* ML Forecasting & Anomaly Detection */}
          {mlInsights && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel
                title="ML 7-Day Patient Demand & Bed Occupancy Forecast"
                subtitle="Statistical forecast from de-identified aggregates (distinct from actuals)"
                actions={<Badge variant="info">ML FORECAST</Badge>}
              >
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={mlInsights.bedOccupancyForecast?.predictions || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="dayOffset" tickFormatter={(v) => `Day +${v}`} tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="predictedOccupancyPct" stroke="#0284c7" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel
                title="Operational Bottleneck & Expenditure Anomaly Intelligence"
                subtitle="RandomForest queue bottleneck & IsolationForest anomaly checks"
              >
                <div className="space-y-2 text-xs">
                  {(mlInsights.bottleneckPredictions?.assessments || []).map((b: any) => (
                    <div key={b.department} className="flex items-center justify-between rounded border border-slate-200 p-2.5">
                      <span className="font-semibold text-slate-800">{b.department}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">{b.avgWaitMinutes} min avg wait</span>
                        <Badge variant={b.bottleneckRisk === "HIGH" ? "danger" : b.bottleneckRisk === "MODERATE" ? "warning" : "success"}>
                          {b.bottleneckRisk} RISK
                        </Badge>
                      </div>
                    </div>
                  ))}
                  {mlInsights.expenditureAnomalies?.anomaliesDetected > 0 && (
                    <div className="rounded border border-rose-200 bg-rose-50 p-3 text-rose-800">
                      Detected {mlInsights.expenditureAnomalies.anomaliesDetected} unusual expenditure transaction(s) requiring review.
                    </div>
                  )}
                </div>
              </Panel>
            </div>
          )}

          {/* Executive Approval Centre */}
          <Panel
            title="Executive Approval Centre"
            subtitle="High-impact procurement, expenditure & administrative approvals"
          >
            {approvals.length === 0 ? (
              <EmptyState message="No approval requests recorded." />
            ) : (
              <div className="space-y-3">
                {approvals.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-slate-900">{a.title}</p>
                        <Badge variant={a.status === "APPROVED" ? "success" : a.status === "REJECTED" ? "danger" : "warning"}>
                          {a.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{a.description}</p>
                      {a.amount && (
                        <p className="mt-1 text-xs font-semibold text-slate-800">
                          Amount: {formatMoney(a.amount, a.currency || cur)}
                        </p>
                      )}
                    </div>
                    {a.status === "PENDING" && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => void decideApproval(a.id, "APPROVED")}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => void decideApproval(a.id, "REJECTED")}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
    </AppShell>
  );
}
