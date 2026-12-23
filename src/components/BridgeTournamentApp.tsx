"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  Grid3X3,
  Layers,
  RefreshCw,
  Trophy,
} from "lucide-react";
import CcbaCrossTableView from "./CcbaCrossTableView";
import CcbaRankingView from "./CcbaRankingView";
import CcbaScorecardView from "./CcbaScorecardView";
import CcbaTravellerView from "./CcbaTravellerView";
import ScheduleView from "./ScheduleView";
import type { EventDashboardData, EventId } from "@/lib/types";

interface Props {
  initialData: EventDashboardData;
  initialIsAdmin: boolean;
}

type MainTab =
  | "ranking"
  | "scorecard"
  | "traveller"
  | "crosstable"
  | "schedule";

export default function BridgeTournamentApp({
  initialData,
  initialIsAdmin,
}: Props) {
  const router = useRouter();
  const [eventId, setEventId] = useState<EventId>(initialData.event.id);
  const [data, setData] = useState<EventDashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<MainTab>("ranking");
  const [selectedPairNo, setSelectedPairNo] = useState<number>(
    initialData.standings[0]?.pair.pair_no ?? 1
  );
  const [selectedDayNo, setSelectedDayNo] = useState<number>(1);
  const [selectedBoardNo, setSelectedBoardNo] = useState<number>(1);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const fetchDashboard = useCallback(
    async (targetEvent: EventId, silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch(`/api/dashboard?event=${targetEvent}`, {
          cache: silent ? "default" : "no-cache",
        });
        if (res.ok) {
          const json = (await res.json()) as EventDashboardData;
          setData(json);
          return json;
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
      return null;
    },
    []
  );

  const handleSwitchEvent = async (nextEvent: EventId) => {
    if (nextEvent === eventId) return;
    setEventId(nextEvent);
    const loaded = await fetchDashboard(nextEvent);
    if (loaded) {
      setSelectedPairNo(loaded.standings[0]?.pair.pair_no ?? 1);
      setSelectedDayNo(loaded.boardDeals[0]?.day_no ?? 1);
      setSelectedBoardNo(loaded.boardDeals[0]?.board_no ?? 1);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchDashboard(eventId, true);
    }, 30000);
    const onVisible = () => {
      if (!document.hidden) {
        fetchDashboard(eventId, true);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [eventId, fetchDashboard]);

  const handleSelectPair = (pairNo: number) => {
    const savedY = typeof window !== "undefined" ? window.scrollY : 0;
    setSelectedPairNo(pairNo);
    if (activeTab !== "scorecard") {
      setActiveTab("scorecard");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (typeof window !== "undefined") {
      requestAnimationFrame(() => window.scrollTo(0, savedY));
    }
  };

  const handleSelectSessionBoard = (dayNo: number, boardNo: number) => {
    const savedY = typeof window !== "undefined" ? window.scrollY : 0;
    setSelectedDayNo(dayNo);
    setSelectedBoardNo(boardNo);
    if (activeTab !== "traveller") {
      setActiveTab("traveller");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (typeof window !== "undefined") {
      requestAnimationFrame(() => window.scrollTo(0, savedY));
    }
  };

  const handleJumpToScoreRound = (roundId: number) => {
    router.push(`/scorer?event=${eventId}&roundId=${roundId}`);
  };

  const completedRoundsCount = data.rounds.filter(
    (r) => r.status === "completed"
  ).length;
  const isRr2Active = data.rounds.some(
    (r) => r.rr_number === 2 && r.status !== "scheduled"
  );
  const leader = data.standings[0];
  const leaderPairNo = leader
    ? isRr2Active && leader.pair.rr2_pair_no
      ? leader.pair.rr2_pair_no
      : leader.pair.pair_no
    : 0;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#eef2f7] pb-14">
      {/* CCBA-Style Royal Blue Tournament Header */}
      <header className="w-full border-b-4 border-[#d4a017] bg-gradient-to-r from-[#0e2d52] via-[#16447a] to-[#1e5799] text-white shadow-md">
        <div className="mx-auto max-w-7xl px-3 py-3.5 sm:px-6 sm:py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-md ring-1 ring-white/40 sm:h-[72px] sm:w-[60px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-gabsi-jatim.png"
                  alt="Logo GABSI Jawa Timur"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-bold tracking-wider text-blue-200 uppercase sm:text-[11px]">
                  <span>{data.event.organizer}</span>
                  <span className="hidden sm:inline">•</span>
                  <span className="text-amber-300">
                    {data.event.venue || "Surabaya, 18-20 Desember 2026"}
                  </span>
                </div>
                <h1 className="mt-0.5 text-lg font-extrabold tracking-tight sm:text-2xl">
                  {data.event.name}
                </h1>
                <p className="mt-0.5 text-[11px] leading-snug text-blue-100/90 sm:text-xs">
                  {data.event.subtitle}
                </p>
              </div>
            </div>

            {/* Category Switcher + Live Refresh */}
            <div className="no-print flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <div className="grid w-full grid-cols-2 gap-1 rounded-lg bg-black/25 p-1 sm:inline-flex sm:w-auto">
                {(
                  [
                    {
                      id: "putra",
                      label: "Pasangan Putra",
                      sub: "12 Pair • 42 Bd (H1)",
                    },
                    {
                      id: "putri",
                      label: "Pasangan Putri",
                      sub: "10 Pair • 48 Bd (H1)",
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

              <button
                onClick={() => fetchDashboard(eventId)}
                disabled={refreshing}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 sm:py-2"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                Sync
              </button>
            </div>
          </div>

          {/* Compact Tournament Telemetry Bar */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/15 pt-2.5 text-[11px] text-blue-100">
            <span>
              Ronde:{" "}
              <strong className="font-mono text-white">
                {completedRoundsCount}/{data.rounds.length}
              </strong>
            </span>
            <span>
              Hand:{" "}
              <strong className="font-mono text-white">
                {data.boardDeals.length} papan
              </strong>
            </span>
            <span>
              Traveller:{" "}
              <strong className="font-mono text-white">
                {data.boardResults.length} meja
              </strong>
            </span>
            {leader && leader.roundsPlayed > 0 && (
              <span className="min-w-0 max-w-full break-words">
                Pemimpin:{" "}
                <strong className="text-amber-300">
                  #{leaderPairNo} {leader.pair.player1} &amp;{" "}
                  {leader.pair.player2} ({leader.totalScore.toFixed(2)}%)
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* CCBA Horizontal Navigation Bar */}
        <div className="no-print border-t border-white/15 bg-[#0d2747]">
          <nav className="no-scrollbar mx-auto flex max-w-7xl gap-0.5 overflow-x-auto px-2 sm:gap-1 sm:px-6">
            {(
              [
                { id: "ranking", label: "Ranking / Peringkat", icon: Trophy },
                {
                  id: "scorecard",
                  label: "Personal Scorecard",
                  icon: ClipboardList,
                },
                {
                  id: "traveller",
                  label: "Papan & Hand Record",
                  icon: Layers,
                },
                { id: "crosstable", label: "Matriks Ronde", icon: Grid3X3 },
                { id: "schedule", label: "Jadwal", icon: CalendarDays },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-bold transition ${
                    active
                      ? "border-[#f5c84c] bg-white/10 text-white"
                      : "border-transparent text-blue-200 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Standby Banner when viewing Pasangan Campuran (8-10 Jan 2027) */}
      {eventId === "campuran" && (
        <div className="mx-auto w-full max-w-7xl px-3 pt-4 sm:px-6">
          <div className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-extrabold text-amber-950">
                Laman Cadangan — Seleksi Pasangan Campuran ({data.event.venue})
              </div>
              <p className="mt-0.5 text-[11px] text-amber-900/90">
                {data.pairs.length === 0 && data.rounds.length === 0
                  ? "Daftar pasangan & rundown jadwal menyusul. Sistem skoring (Simple MP) dan live Bridgemate (.bws) sudah siap."
                  : "Laman persiapan event Pasangan Campuran (8–10 Januari 2027)."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSwitchEvent("putra")}
              className="shrink-0 rounded-lg bg-[#16447a] px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-[#103560]"
            >
              Kembali ke Hasil Putra &amp; Putri (18–20 Des 2026)
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl px-3 pt-4 sm:px-6 sm:pt-5">
        {activeTab === "ranking" && (
          <CcbaRankingView data={data} onSelectPair={handleSelectPair} />
        )}
        {activeTab === "scorecard" && (
          <CcbaScorecardView
            data={data}
            selectedPairNo={selectedPairNo}
            onSelectPair={setSelectedPairNo}
            onSelectSessionBoard={handleSelectSessionBoard}
            onBackToRanking={() => setActiveTab("ranking")}
          />
        )}
        {activeTab === "traveller" && (
          <CcbaTravellerView
            data={data}
            selectedDayNo={selectedDayNo}
            selectedBoardNo={selectedBoardNo}
            onSelectSessionBoard={handleSelectSessionBoard}
            onSelectPair={handleSelectPair}
          />
        )}
        {activeTab === "crosstable" && (
          <CcbaCrossTableView data={data} onSelectPair={handleSelectPair} />
        )}
        {activeTab === "schedule" && (
          <ScheduleView
            data={data}
            isAdmin={initialIsAdmin}
            onJumpToScoreRound={handleJumpToScoreRound}
          />
        )}
      </main>

      <footer className="no-print mx-auto mt-10 max-w-7xl border-t border-slate-300/70 px-4 pt-4 text-center text-[11px] text-slate-500 sm:px-6">
        <div>
          {data.event.organizer} • {data.event.venue || "Surabaya, 18-20 Desember 2026"} • Bridgemate +
          Jeff Smith PairsScorer 8.1.4 • Sinkronisasi terakhir:{" "}
          <span className="font-mono">
            {new Date(data.lastUpdated).toLocaleTimeString("id-ID")}
          </span>
        </div>
        {eventId !== "campuran" && (
          <div className="mt-1.5">
            <button
              type="button"
              onClick={() => handleSwitchEvent("campuran")}
              className="text-[11px] font-semibold text-[#16447a] underline-offset-2 hover:underline"
            >
              Laman Cadangan: Pasangan Campuran (8–10 Januari 2027) →
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
