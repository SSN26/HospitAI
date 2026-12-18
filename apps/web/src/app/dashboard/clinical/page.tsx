"use client";

import React from "react";
import { AppShell } from "@/components/AppShell";
import { AiAgentConsole } from "@/components/AiAgentConsole";
import { Panel } from "@/components/ui/Primitives";

export default function MedicalDirectorDashboardPage() {
  return (
    <AppShell title="Medical Director — Clinical Governance" subtitle="Clinical quality oversight, care protocols, referrals & operations intelligence">
      <Panel title="Clinical Governance Overview" subtitle="Use the Doctor Workbench and Wards views via the sidebar for patient chart and bed oversight">
        <p className="text-xs text-slate-600">
          All AI Clinical Assistance outputs require authorised physician review and never issue autonomous diagnoses or prescriptions.
        </p>
      </Panel>
      <AiAgentConsole
        agentKey="operations"
        title="Clinical Operations Intelligence"
        voiceEnabled
        suggestedPrompts={["Identify current hospital operational bottlenecks and queue wait times"]}
      />
    </AppShell>
  );
}
