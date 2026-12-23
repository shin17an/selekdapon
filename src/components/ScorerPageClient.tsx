"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import ScorerPanel from "./ScorerPanel";
import type { EventDashboardData, EventId } from "@/lib/types";

interface Props {
  initialData: EventDashboardData;
  initialIsAdmin: boolean;
  initialRoundId: number | null;
}

export default function ScorerPageClient({
  initialData,
  initialIsAdmin,
  initialRoundId,
}: Props) {
  const [eventId, setEventId] = useState<EventId>(initialData.event.id);
  const [data, setData] = useState<EventDashboardData>(initialData);
  const [isAdmin, setIsAdmin] = useState<boolean>(initialIsAdmin);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [toast, setToast] = useState<string>("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? "" : curr));
    }, 4000);
  }, []);

  const fetchDashboard = useCallback(async (targetEvent: EventId) => {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/dashboard?event=${targetEvent}&scope=scorer`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as EventDashboardData;
        setData(json);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleSwitchEvent = async (nextEvent: EventId) => {
    if (nextEvent === eventId) return;
    setEventId(nextEvent);
    await fetchDashboard(nextEvent);
  };

  const handleDataMutated = async (msg: string) => {
    await fetchDashboard(eventId);
    showToast(msg);
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#eef2f7] pb-14">
      <header className="w-full border-b-4 border-[#d4a017] bg-gradient-to-r from-[#0e2d52] via-[#16447a] to-[#1e5799] text-white shadow-md">
        <div className="mx-auto max-w-7xl px-3 py-3.5 sm:px-6 sm:py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-md ring-1 ring-white/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-gabsi-jatim.png"
                  alt="Logo GABSI Jawa Timur"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase sm:text-[11px]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Panel Scorer / TD • Khusus Panitia</span>
                </div>
                <h1 className="mt-0.5 text-lg font-extrabold tracking-tight sm:text-2xl">
                  {data.event.name} — Manajemen Skor
                </h1>
                <p className="mt-0.5 text-[11px] text-blue-100/90 sm:text-xs">
                  {data.event.organizer} •{" "}
                  {data.event.venue || "Surabaya, 18-20 Desember 2026"}
                </p>
              </div>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <div className="grid w-full grid-cols-3 gap-1 rounded-lg bg-black/25 p-1 sm:inline-flex sm:w-auto">
                {(
                  [
                    { id: "putra", label: "Pasangan Putra", sub: "18–20 Des 2026" },
                    { id: "putri", label: "Pasangan Putri", sub: "18–20 Des 2026" },
                    {
                      id: "campuran",
                      label: "Campuran (Cadangan)",
                      sub: "8–10 Jan 2027",
                    },
                  ] as const
                ).map((ev) => {
                  const selected = eventId === ev.id;
                  return (
                    <button
                      key={ev.id}
                      onClick={() => handleSwitchEvent(ev.id)}
                      className={`min-w-0 rounded-md px-2.5 py-1.5 text-left transition sm:px-3 ${
                        selected
                          ? "bg-white text-[#0e2d52] shadow-xs"
                          : "text-blue-100 hover:bg-white/10"
                      }`}
                    >
                      <div className="truncate text-xs font-extrabold leading-tight">
                        {ev.label}
                      </div>
                      <div
                        className={`truncate text-[10px] ${
                          selected ? "text-[#16447a]" : "text-blue-200/80"
                        }`}
                      >
                        {ev.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => fetchDashboard(eventId)}
                  disabled={refreshing}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 sm:flex-none sm:py-2"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                  />
                  Sync
                </button>
                <Link
                  href={`/?event=${eventId}`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#0e2d52] shadow-xs transition hover:bg-amber-300 sm:flex-none sm:py-2"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Web Publik
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-3 pt-5 sm:px-6">
        <ScorerPanel
          data={data}
          isAdmin={isAdmin}
          initialRoundId={initialRoundId}
          onAuthChange={setIsAdmin}
          onDataMutated={handleDataMutated}
        />
      </main>

      {toast && (
        <div className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg bg-[#0e2d52] px-4 py-3 text-xs font-semibold text-white shadow-xl ring-1 ring-white/20">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
