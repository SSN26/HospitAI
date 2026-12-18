"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BedDouble,
  Bot,
  Building2,
  ClipboardList,
  CreditCard,
  FileText,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Pill,
  Scan,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Users,
  Video,
} from "lucide-react";
import { apiFetch, AuthSession, clearSession, getSession, WS_BASE } from "@/lib/api";

interface NavItem {
  label: string;
  href: string;
  permission?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { label: "SaaS Platform HQ", href: "/super-admin", permission: "platform:hospitals:manage", icon: Building2 },
  { label: "CEO Command Centre", href: "/ceo-command-centre", permission: "ceo:command_centre:read", icon: LayoutDashboard },
  { label: "Patient Portal", href: "/portal", permission: "portal:self:access", icon: HeartPulse },
  { label: "Doctor Workbench", href: "/dashboard/doctor", permission: "clinical:consult", icon: Stethoscope },
  { label: "Nursing Station", href: "/dashboard/nursing", permission: "nursing:read", icon: Activity },
  { label: "Reception & Queue", href: "/dashboard/reception", permission: "queue:manage", icon: ClipboardList },
  { label: "Wards & Beds", href: "/dashboard/wards", permission: "beds:read", icon: BedDouble },
  { label: "Pharmacy", href: "/dashboard/pharmacy", permission: "pharmacy:read", icon: Pill },
  { label: "Laboratory", href: "/dashboard/laboratory", permission: "lab:process", icon: FlaskConical },
  { label: "Radiology & PACS", href: "/dashboard/radiology", permission: "radiology:report", icon: Scan },
  { label: "Billing & Finance", href: "/dashboard/finance", permission: "billing:read", icon: CreditCard },
  { label: "Medical Aid & Claims", href: "/dashboard/insurance", permission: "insurance:read", icon: ShieldCheck },
  { label: "HR & Shifts", href: "/dashboard/hr", permission: "hr:read", icon: Users },
  { label: "Procurement", href: "/dashboard/procurement", permission: "procurement:read", icon: ShoppingCart },
  { label: "Hospital Admin", href: "/dashboard/admin", permission: "hospital:users:manage", icon: FileText },
  { label: "Telemedicine", href: "/dashboard/telemedicine", permission: "telemedicine:conduct", icon: Video },
];

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [liveEvents, setLiveEvents] = useState<string[]>([]);
  const [showSessions, setShowSessions] = useState(false);

  useEffect(() => {
    const s = getSession();
    if (!s) {
      router.replace("/");
      return;
    }
    setSession(s);

    // Connect live WebSocket notifications for active tenant
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${WS_BASE}?token=${encodeURIComponent(s.accessToken)}`);
      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          if (parsed.type && parsed.type !== "CONNECTED") {
            setLiveEvents((prev) => [`${parsed.type} (${new Date().toLocaleTimeString()})`, ...prev.slice(0, 4)]);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore WS offline
    }

    return () => {
      ws?.close();
    };
  }, [router]);

  async function handleLogout() {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    clearSession();
    router.replace("/");
  }

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying HospitAI session...
      </div>
    );
  }

  const perms = new Set(session.permissions);
  const visibleNav = ALL_NAV_ITEMS.filter((item) => !item.permission || perms.has(item.permission));
  const brandColor = session.hospital?.primaryColor || "#0f766e";

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="hidden w-68 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold text-white shadow-xs"
            style={{ backgroundColor: brandColor }}
          >
            H+
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">
              {session.hospital?.name || "HospitAI SaaS HQ"}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500">
              HospitAI • {session.user.role.replace(/_/g, " ")}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-teal-50 text-teal-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="mb-3 rounded-lg bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-800">
              {session.user.firstName} {session.user.lastName}
            </p>
            <p className="truncate text-slate-500">{session.user.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-6 py-3.5 backdrop-blur-sm">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">{title}</h1>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-3">
            {liveEvents.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700">
                <Bot className="h-3.5 w-3.5" />
                Live: {liveEvents[0]}
              </span>
            )}
            <button
              onClick={() => setShowSessions((v) => !v)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Security & Sessions
            </button>
            <button
              onClick={handleLogout}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 lg:hidden"
            >
              Sign Out
            </button>
          </div>
        </header>

        {showSessions && (
          <div className="border-b border-slate-200 bg-amber-50/60 px-6 py-3 text-xs text-slate-700">
            Active Session ID: <code className="font-mono">{session.sessionId}</code> • Role:{" "}
            <strong>{session.user.role}</strong> • Tenant Isolation:{" "}
            <strong>{session.user.tenantId ?? "PLATFORM_HQ"}</strong>
          </div>
        )}

        <main className="flex-1 space-y-6 p-6">{children}</main>
      </div>
    </div>
  );
}
