"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, EmptyState, Panel } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api";

export default function TelemedicineDashboardPage() {
  const [sessions, setSessions] = useState<any[]>([]);

  async function load() {
    const res = await apiFetch<{ sessions: any[] }>("/api/v1/telemedicine/sessions");
    setSessions(res.sessions);
  }

  useEffect(() => {
    void load();
  }, []);

  async function updateStatus(id: string, status: string) {
    await apiFetch(`/api/v1/telemedicine/sessions/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await load();
  }

  return (
    <AppShell title="Telemedicine Virtual Consultations" subtitle="Virtual waiting rooms, doctor consultations & digital follow-ups">
      <Panel title="Virtual Consultation Sessions">
        {sessions.length === 0 ? (
          <EmptyState message="No telemedicine consultations scheduled." />
        ) : (
          <div className="space-y-2 text-xs">
            {sessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                <div>
                  <p className="font-bold">Room: {s.roomCode}</p>
                  <p className="text-slate-500">Patient: {s.patient?.firstName} {s.patient?.lastName}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={s.status === "ACTIVE" ? "success" : "info"}>{s.status}</Badge>
                  {s.status === "SCHEDULED" && (
                    <button onClick={() => void updateStatus(s.id, "ACTIVE")} className="rounded bg-teal-700 px-2.5 py-1 font-semibold text-white">
                      Start Video Session
                    </button>
                  )}
                  {s.status === "ACTIVE" && (
                    <button onClick={() => void updateStatus(s.id, "COMPLETED")} className="rounded bg-slate-900 px-2.5 py-1 font-semibold text-white">
                      End Session
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </AppShell>
  );
}
