"use client";

import React, { useState } from "react";
import { Bot, Mic, MicOff, Send, ShieldAlert, Volume2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge } from "./ui/Primitives";

interface AgentReply {
  conversationId?: string;
  reply: string;
  requiresClinicianReview?: boolean;
  structured?: {
    dataTimestamp?: string;
    actuals?: {
      kpis?: Array<{ label: string; value: string; kind: string }>;
      tables?: Array<{ title: string; columns: string[]; rows: Array<Array<string | number>> }>;
    };
    forecasts?: { notice?: string };
    recommendations?: string[];
    reportLinks?: Array<{ label: string; endpoint?: string; route?: string }>;
  };
}

export function AiAgentConsole({
  agentKey,
  title,
  suggestedPrompts,
  voiceEnabled = false,
}: {
  agentKey: string;
  title: string;
  suggestedPrompts: string[];
  voiceEnabled?: boolean;
}) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [pendingVoiceConfirm, setPendingVoiceConfirm] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ q: string; res: AgentReply }>>([]);
  const [error, setError] = useState<string | null>(null);

  async function sendQuery(text: string, channel: "TEXT" | "VOICE" = "TEXT") {
    if (!text.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<AgentReply>("/api/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          agentKey,
          message: text,
          channel,
          conversationId: history[0]?.res.conversationId,
        }),
      });
      setHistory((prev) => [{ q: text, res }, ...prev]);
      setInput("");

      if (channel === "VOICE" && typeof window !== "undefined" && "speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(res.reply.slice(0, 320));
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to query HospitAI Intelligence");
    } finally {
      setLoading(false);
    }
  }

  function startVoiceInput() {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Browser Speech Recognition unavailable — please use the text prompt below.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = async (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      setListening(false);
      if (!transcript) return;
      try {
        const guard = await apiFetch<{ requiresConfirmation: boolean }>("/api/v1/ai/voice-guard", {
          method: "POST",
          body: JSON.stringify({ transcript }),
        });
        if (guard.requiresConfirmation) {
          setPendingVoiceConfirm(transcript);
        } else {
          await sendQuery(transcript, "VOICE");
        }
      } catch {
        await sendQuery(transcript, "VOICE");
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  return (
    <div className="rounded-xl border border-teal-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            <p className="text-[11px] text-slate-500">HospitAI Intelligence • Live RBAC-Grounded Queries</p>
          </div>
        </div>
        {voiceEnabled && (
          <button
            type="button"
            onClick={startVoiceInput}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              listening
                ? "bg-rose-600 text-white"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {listening ? "Listening..." : "Speak Command"}
          </button>
        )}
      </div>

      {pendingVoiceConfirm && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
          <p className="font-semibold text-amber-900">
            Voice Action Confirmation Required: &ldquo;{pendingVoiceConfirm}&rdquo;
          </p>
          <div className="mt-2 flex gap-2">
            <button
              onClick={async () => {
                const cmd = pendingVoiceConfirm;
                setPendingVoiceConfirm(null);
                await sendQuery(cmd, "VOICE");
              }}
              className="rounded bg-amber-700 px-3 py-1 font-semibold text-white"
            >
              Confirm & Execute
            </button>
            <button
              onClick={() => setPendingVoiceConfirm(null)}
              className="rounded border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-1.5">
        {suggestedPrompts.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => sendQuery(p)}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50"
          >
            {p}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuery(input, "TEXT");
        }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask HospitAI Intelligence using live hospital data..."
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {loading ? "Analyzing..." : "Ask AI"}
        </button>
      </form>

      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      <div className="mt-4 space-y-4">
        {history.map((item, idx) => (
          <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-semibold text-slate-800">Q: {item.q}</p>
              <div className="flex items-center gap-2">
                {item.res.requiresClinicianReview && (
                  <Badge variant="warning">
                    <ShieldAlert className="mr-1 h-3 w-3" /> Clinician Review Required
                  </Badge>
                )}
                {typeof window !== "undefined" && "speechSynthesis" in window && (
                  <button
                    type="button"
                    onClick={() => {
                      const u = new SpeechSynthesisUtterance(item.res.reply.slice(0, 320));
                      window.speechSynthesis.cancel();
                      window.speechSynthesis.speak(u);
                    }}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:text-teal-700"
                    title="Read aloud"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
              {item.res.reply}
            </pre>

            {item.res.structured?.actuals?.kpis && item.res.structured.actuals.kpis.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {item.res.structured.actuals.kpis.map((k) => (
                  <div key={k.label} className="rounded border border-slate-200 bg-white p-2">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase">{k.label}</p>
                    <p className="text-xs font-bold text-slate-900">{k.value}</p>
                  </div>
                ))}
              </div>
            )}

            {item.res.structured?.actuals?.tables?.map((tbl) => (
              <div key={tbl.title} className="mt-3 overflow-x-auto rounded border border-slate-200 bg-white">
                <p className="border-b border-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                  {tbl.title}
                </p>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      {tbl.columns.map((c) => (
                        <th key={c} className="px-3 py-1.5 font-semibold">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tbl.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-t border-slate-100">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 text-slate-800">
                            {String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            {item.res.structured?.recommendations && item.res.structured.recommendations.length > 0 && (
              <div className="mt-3 rounded border border-teal-100 bg-teal-50/50 p-2.5 text-xs text-teal-900">
                <p className="font-semibold">Recommendations:</p>
                <ul className="mt-1 list-disc pl-4">
                  {item.res.structured.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
