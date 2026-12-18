"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Grid3X3,
  Layers,
  Radio,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import CcbaCrossTableView from "./CcbaCrossTableView";
import CcbaRankingView from "./CcbaRankingView";
import CcbaScorecardView from "./CcbaScorecardView";
import CcbaTravellerView from "./CcbaTravellerView";
import ScheduleView from "./ScheduleView";
import ScorerPanel from "./ScorerPanel";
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
  | "schedule"
  | "scorer";

export default function BridgeTournamentApp({
  initialData,
  initialIsAdmin,
}: Props) {
  const [eventId, setEventId] = useState<EventId>(initialData.event.id);
  const [data, setData] = useState<EventDashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<MainTab>("ranking");
  const [selectedPairNo, setSelectedPairNo] = useState<number>(
    initialData.standings[0]?.pair.pair_no ?? 1
  );
  const [selectedDayNo, setSelectedDayNo] = useState<number>(1);
  const [selectedBoardNo, setSelectedBoardNo] = useState<number>(1);
  const [isAdmin, setIsAdmin] = useState<boolean>(initialIsAdmin);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [jumpRoundId, setJumpRoundId] = useState<number | null>(null);
  const [toast, setToast] = useState<string>("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? "" : curr));
    }, 4000);
  }, []);

  const fetchDashboard = useCallback(
    async (targetEvent: EventId, silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch(`/api/dashboard?event=${targetEvent}`, {
          cache: "no-store",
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
    setJumpRoundId(null);
    const loaded = await fetchDashboard(nextEvent);
    if (loaded) {
      setSelectedPairNo(loaded.standings[0]?.pair.pair_no ?? 1);
      setSelectedDayNo(loaded.boardDeals[0]?.day_no ?? 1);
      setSelectedBoardNo(loaded.boardDeals[0]?.board_no ?? 1);
    }
  };

  useEffect(() => {
    if (!autoRefresh || activeTab === "scorer") return;
    const timer = setInterval(() => {
      fetchDashboard(eventId, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [autoRefresh, activeTab, eventId, fetchDashboard]);

  const handleSelectPair = (pairNo: number) => {
    setSelectedPairNo(pairNo);
    setActiveTab("scorecard");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectSessionBoard = (dayNo: number, boardNo: number) => {
    setSelectedDayNo(dayNo);
    setSelectedBoardNo(boardNo);
    setActiveTab("traveller");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDataMutated = async (msg: string) => {
    await fetchDashboard(eventId);
    showToast(msg);
  };

  const handleJumpToScoreRound = (roundId: number) => {
    setJumpRoundId(roundId);
    setActiveTab("scorer");
  };

  const completedRoundsCount = data.rounds.filter(
    (r) => r.status === "completed"
  ).length;
  const leader = data.standings[0];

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
                    Surabaya, 18-20 Desember 2026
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

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setAutoRefresh((v) => !v)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:flex-none sm:py-2 ${
                    autoRefresh
                      ? "bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40"
                      : "bg-white/10 text-blue-200/80"
                  }`}
                >
                  <Radio
                    className={`h-3.5 w-3.5 ${autoRefresh ? "animate-pulse text-emerald-300" : ""}`}
                  />
                  {autoRefresh ? "Live 15s" : "Live Off"}
                </button>

                <button
                  onClick={() => fetchDashboard(eventId)}
                  disabled={refreshing}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 sm:flex-none sm:py-2"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                  />
                  Sync
                </button>
              </div>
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
                  #{leader.pair.pair_no} {leader.pair.player1} &amp;{" "}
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
                  label: "Papan & Hand Diagram",
                  icon: Layers,
                },
                { id: "crosstable", label: "Matriks Ronde", icon: Grid3X3 },
                { id: "schedule", label: "Jadwal", icon: CalendarDays },
                {
                  id: "scorer",
                  label: isAdmin ? "Scorer (Aktif)" : "Panel Scorer",
                  icon: ShieldCheck,
                },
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
            isAdmin={isAdmin}
            onJumpToScoreRound={handleJumpToScoreRound}
          />
        )}
        {activeTab === "scorer" && (
          <ScorerPanel
            data={data}
            isAdmin={isAdmin}
            initialRoundId={jumpRoundId}
            onAuthChange={setIsAdmin}
            onDataMutated={handleDataMutated}
          />
        )}
      </main>

      <footer className="no-print mx-auto mt-10 max-w-7xl border-t border-slate-300/70 px-4 pt-4 text-center text-[11px] text-slate-500 sm:px-6">
        {data.event.organizer} • Surabaya, 18-20 Desember 2026 • Bridgemate +
        Jeff Smith PairsScorer 8.1.4 • Sinkronisasi terakhir:{" "}
        <span className="font-mono">
          {new Date(data.lastUpdated).toLocaleTimeString("id-ID")}
        </span>
      </footer>

      {toast && (
        <div className="no-print fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg bg-[#0e2d52] px-4 py-3 text-xs font-semibold text-white shadow-xl ring-1 ring-white/20">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
