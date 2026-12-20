"use client";

import React, { useMemo } from "react";
import { ChevronLeft, ChevronRight, FileQuestion } from "lucide-react";
import { isPureNoPlayContract } from "@/lib/bridge";
import { getSessionByDayNo, getSessionsForEvent } from "@/lib/sessions";
import type { EventDashboardData } from "@/lib/types";
import { ContractDisplay, HandDiagramCard } from "./SuitHelpers";

interface Props {
  data: EventDashboardData;
  selectedDayNo: number;
  selectedBoardNo: number;
  onSelectSessionBoard: (dayNo: number, boardNo: number) => void;
  onSelectPair: (pairNo: number) => void;
}

export default function CcbaTravellerView({
  data,
  selectedDayNo,
  selectedBoardNo,
  onSelectSessionBoard,
  onSelectPair,
}: Props) {
  const { event, pairs, boardDeals, boardResults } = data;
  const sessions = getSessionsForEvent(event.id);
  const activeSession = getSessionByDayNo(event.id, selectedDayNo);

  const pairByNo = useMemo(
    () => new Map(pairs.map((p) => [p.pair_no, p])),
    [pairs]
  );

  // Count coverage per session for badges
  const sessionStats = useMemo(() => {
    const map = new Map<number, { deals: number; travBoards: number }>();
    for (const s of sessions) {
      const dSet = new Set(
        boardDeals.filter((d) => d.day_no === s.dayNo).map((d) => d.board_no)
      );
      const tSet = new Set(
        boardResults.filter((r) => r.day_no === s.dayNo).map((r) => r.board_no)
      );
      map.set(s.dayNo, { deals: dSet.size, travBoards: tSet.size });
    }
    return map;
  }, [sessions, boardDeals, boardResults]);

  const sessionDeals = useMemo(
    () => boardDeals.filter((d) => d.day_no === activeSession.dayNo),
    [boardDeals, activeSession.dayNo]
  );
  const sessionResults = useMemo(
    () => boardResults.filter((r) => r.day_no === activeSession.dayNo),
    [boardResults, activeSession.dayNo]
  );

  const availableBoards = useMemo(() => {
    const set = new Set<number>();
    for (const d of sessionDeals) set.add(d.board_no);
    for (const r of sessionResults) set.add(r.board_no);
    return Array.from(set).sort((a, b) => a - b);
  }, [sessionDeals, sessionResults]);

  const activeBoardNo = availableBoards.includes(selectedBoardNo)
    ? selectedBoardNo
    : availableBoards[0] ?? 1;

  const currentIdx = availableBoards.indexOf(activeBoardNo);
  const prevBoard = currentIdx > 0 ? availableBoards[currentIdx - 1] : null;
  const nextBoard =
    currentIdx >= 0 && currentIdx < availableBoards.length - 1
      ? availableBoards[currentIdx + 1]
      : null;

  const deal = useMemo(
    () => sessionDeals.find((d) => d.board_no === activeBoardNo) ?? null,
    [sessionDeals, activeBoardNo]
  );

  const travellerRows = useMemo(() => {
    const filtered = sessionResults.filter((r) => r.board_no === activeBoardNo);
    const anyHidden = filtered.some((r) => r.mp_hidden || r.mp_ns === null);
    if (anyHidden) {
      return filtered.sort((a, b) => a.ns_pair_no - b.ns_pair_no);
    }
    return filtered.sort(
      (a, b) => b.ns_score - a.ns_score || a.ns_pair_no - b.ns_pair_no
    );
  }, [sessionResults, activeBoardNo]);

  const isBoardMpHidden = useMemo(
    () => travellerRows.some((r) => r.mp_hidden || r.mp_ns === null),
    [travellerRows]
  );

  const boardsByRound = useMemo(() => {
    const groups: { roundNo: number; boards: number[] }[] = [];
    for (const b of availableBoards) {
      const localRd = Math.floor((b - 1) / event.boards_per_round) + 1;
      const overallRd = activeSession.roundOffset + localRd;
      let grp = groups.find((g) => g.roundNo === overallRd);
      if (!grp) {
        grp = { roundNo: overallRd, boards: [] };
        groups.push(grp);
      }
      grp.boards.push(b);
    }
    return groups;
  }, [availableBoards, event.boards_per_round, activeSession.roundOffset]);

  const contractStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of travellerRows) {
      const base = r.contract.replace(/[+-]\d+|=$/, "") || r.contract;
      const key = `${base} (${r.declarer || "-"})`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [travellerRows]);

  const avgNsScore = useMemo(() => {
    const scored = travellerRows.filter(
      (r) =>
        !isPureNoPlayContract(r.contract) &&
        !/^(NP\s|ADJ|PEN|AVE|A[+=-]|\d+(?:\.\d+)?%\/)/i.test(
          r.contract.trim()
        )
    );
    if (scored.length === 0) return 0;
    return Math.round(
      scored.reduce((acc, r) => acc + r.ns_score, 0) / scored.length
    );
  }, [travellerRows]);

  return (
    <div className="space-y-4">
      {/* Multi-Session Selector Bar */}
      <div className="no-print flex flex-wrap items-center gap-1.5 rounded-lg border border-[#c9d7e8] bg-white px-3.5 py-2.5 shadow-2xs">
        <span className="mr-1 text-xs font-bold tracking-wide text-[#16447a] uppercase">
          Sesi Papan:
        </span>
        {sessions.map((s) => {
          const st = sessionStats.get(s.dayNo) ?? { deals: 0, travBoards: 0 };
          const active = s.dayNo === activeSession.dayNo;
          const hasData = st.deals > 0 || st.travBoards > 0;
          return (
            <button
              key={s.dayNo}
              type="button"
              onClick={() => onSelectSessionBoard(s.dayNo, 1)}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-bold transition ${
                active
                  ? "bg-[#16447a] text-white"
                  : hasData
                    ? "bg-[#edf3fa] text-[#16447a] hover:bg-[#dce8f7]"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200/70"
              }`}
            >
              <span>{s.shortLabel}</span>
              <span
                className={`rounded px-1 py-0 font-mono text-[10px] ${
                  active
                    ? "bg-white/20 text-white"
                    : hasData
                      ? "bg-white text-[#16447a]"
                      : "bg-white/70 text-slate-400"
                }`}
              >
                H:{st.deals} • T:{st.travBoards}
              </span>
            </button>
          );
        })}
      </div>

      {availableBoards.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
          <FileQuestion className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            Traveller &amp; Hand Record untuk {activeSession.shortLabel} belum
            diunggah
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeSession.label}. Jika ronde sesi ini baru diunggah lewat file
            Ranks, peringkat sementara tetap dapat dilihat pada tab{" "}
            <strong>Ranking / Peringkat</strong>.
          </p>
        </div>
      ) : (
        <>
          {/* Board Grid Navigator */}
          <div className="no-print rounded-lg border border-[#c9d7e8] bg-white p-3 shadow-2xs">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wide text-[#16447a] uppercase">
                {activeSession.label}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={prevBoard === null}
                  onClick={() =>
                    prevBoard !== null &&
                    onSelectSessionBoard(activeSession.dayNo, prevBoard)
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-white px-2.5 py-1 text-xs font-semibold text-[#16447a] hover:bg-[#edf3fa] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="rounded bg-[#16447a] px-2.5 py-1 font-mono text-xs font-bold text-white">
                  Board {activeBoardNo}
                </span>
                <button
                  type="button"
                  disabled={nextBoard === null}
                  onClick={() =>
                    nextBoard !== null &&
                    onSelectSessionBoard(activeSession.dayNo, nextBoard)
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-white px-2.5 py-1 text-xs font-semibold text-[#16447a] hover:bg-[#edf3fa] disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {boardsByRound.map((grp) => (
                <div
                  key={grp.roundNo}
                  className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50/80 px-2 py-1"
                >
                  <span className="mr-0.5 font-mono text-[10px] font-bold text-slate-500">
                    R{grp.roundNo}:
                  </span>
                  {grp.boards.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() =>
                        onSelectSessionBoard(activeSession.dayNo, b)
                      }
                      className={`h-6 min-w-6 rounded px-1 font-mono text-[11px] font-bold transition ${
                        b === activeBoardNo
                          ? "bg-[#16447a] text-white shadow-2xs"
                          : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-[#dce8f7] hover:text-[#16447a]"
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Main Split View */}
          <div className="grid gap-4 lg:min-h-[540px] lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">
              {deal ? (
                <HandDiagramCard deal={deal} />
              ) : (
                <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-6 text-center text-xs text-amber-900">
                  <p className="font-bold">
                    Hand Record Board {activeBoardNo} ({activeSession.shortLabel})
                    belum diunggah
                  </p>
                  <p className="mt-1 text-amber-800/80">
                    Scorer dapat mengunggah file BOS PDF (`.pdf`) atau PBN
                    (`.pbn`) melalui <strong>Panel Scorer → Upload Hand Record</strong>.
                  </p>
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-4 lg:col-span-7">
              <div className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d7e8] bg-[#e9f1fb] px-4 py-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#102f54]">
                      Traveller Board {activeBoardNo} — {activeSession.shortLabel}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      {travellerRows.length > 0 ? (
                        isBoardMpHidden ? (
                          <>
                            {travellerRows.length} Meja •{" "}
                            <strong className="text-amber-800">
                              Mode Cek Skor (MP &amp; % disembunyikan)
                            </strong>
                          </>
                        ) : (
                          <>
                            {travellerRows.length} Meja •{" "}
                            {(travellerRows[0]?.neuberg_top ?? event.neuberg_top) <
                            event.neuberg_top
                              ? `Top ${travellerRows[0]?.neuberg_top} (Skala No Play)`
                              : `Neuberg Top ${travellerRows[0]?.neuberg_top ?? event.neuberg_top}`}{" "}
                            • Rata-rata NS Score:{" "}
                            <strong className="font-mono">
                              {avgNsScore > 0 ? `+${avgNsScore}` : avgNsScore}
                            </strong>
                          </>
                        )
                      ) : (
                        "Traveller meja belum diunggah"
                      )}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Klik nomor NS / EW untuk buka Scorecard
                  </span>
                </div>

                {travellerRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Data Traveller meja untuk Board {activeBoardNo} ({activeSession.shortLabel})
                    belum tersedia. Unggah file <code>Travellers-*.xlsx</code> di Panel Scorer.
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#b9cde4] bg-[#16447a] text-[11px] font-bold text-white uppercase">
                            <th className="px-2.5 py-2 text-center">NS</th>
                            <th className="px-2.5 py-2 text-center">EW</th>
                            <th className="px-3 py-2">Contract</th>
                            <th className="px-2 py-2 text-center">By</th>
                            <th className="px-2.5 py-2 text-right">NS+</th>
                            <th className="px-2.5 py-2 text-right">NS−</th>
                            {!isBoardMpHidden && (
                              <>
                                <th className="px-2.5 py-2 text-right">MP NS</th>
                                <th className="px-2.5 py-2 text-right">MP EW</th>
                                <th className="hidden px-2.5 py-2 text-right sm:table-cell">
                                  % NS
                                </th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80">
                          {travellerRows.map((row, idx) => {
                            const nsPair = pairByNo.get(row.ns_pair_no);
                            const ewPair = pairByNo.get(row.ew_pair_no);
                            const displayNsNo =
                              activeSession.dayNo >= 3 && nsPair?.rr2_pair_no
                                ? nsPair.rr2_pair_no
                                : row.ns_pair_no;
                            const displayEwNo =
                              activeSession.dayNo >= 3 && ewPair?.rr2_pair_no
                                ? ewPair.rr2_pair_no
                                : row.ew_pair_no;
                            const isPureNp = isPureNoPlayContract(row.contract);
                            const isTopNs =
                              !isBoardMpHidden &&
                              !isPureNp &&
                              row.pct_ns !== null &&
                              row.pct_ns >= 80;
                            const isTopEw =
                              !isBoardMpHidden &&
                              !isPureNp &&
                              row.pct_ew !== null &&
                              row.pct_ew >= 80;
                            return (
                              <tr
                                key={row.id}
                                className={
                                  idx % 2 === 0
                                    ? "bg-white hover:bg-blue-50/50"
                                    : "bg-slate-50/60 hover:bg-blue-50/50"
                                }
                              >
                                <td className="px-2.5 py-2 text-center">
                                  <button
                                    onClick={() => onSelectPair(row.ns_pair_no)}
                                    className="rounded border border-[#c9d7e8] bg-white px-1.5 py-0.5 font-mono font-bold text-[#16447a] hover:bg-[#16447a] hover:text-white"
                                    title={
                                      nsPair
                                        ? `NS #${displayNsNo}${
                                            displayNsNo !== nsPair.pair_no
                                              ? ` (RR1 #${nsPair.pair_no})`
                                              : ""
                                          }: ${nsPair.player1} & ${nsPair.player2}`
                                        : ""
                                    }
                                  >
                                    {displayNsNo}
                                  </button>
                                </td>
                                <td className="px-2.5 py-2 text-center">
                                  <button
                                    onClick={() => onSelectPair(row.ew_pair_no)}
                                    className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono font-bold text-slate-700 hover:bg-[#16447a] hover:text-white"
                                    title={
                                      ewPair
                                        ? `EW #${displayEwNo}${
                                            displayEwNo !== ewPair.pair_no
                                              ? ` (RR1 #${ewPair.pair_no})`
                                              : ""
                                          }: ${ewPair.player1} & ${ewPair.player2}`
                                        : ""
                                    }
                                  >
                                    {displayEwNo}
                                  </button>
                                </td>
                                <td className="px-3 py-2">
                                  <ContractDisplay contract={row.contract} />
                                </td>
                                <td className="px-2 py-2 text-center font-mono font-bold text-slate-700">
                                  {row.declarer || "—"}
                                </td>
                                <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                                  {row.ns_score > 0 ? row.ns_score : ""}
                                </td>
                                <td className="px-2.5 py-2 text-right font-mono font-bold text-rose-600 tabular-nums">
                                  {row.ns_score < 0 ? Math.abs(row.ns_score) : ""}
                                </td>
                                {!isBoardMpHidden && (
                                  <>
                                    <td
                                      className={`px-2.5 py-2 text-right font-mono font-bold tabular-nums ${
                                        isTopNs
                                          ? "bg-emerald-50 text-emerald-800"
                                          : isPureNp
                                            ? "text-slate-400"
                                            : "text-slate-900"
                                      }`}
                                    >
                                      {isPureNp ? "—" : (row.mp_ns ?? "—")}
                                    </td>
                                    <td
                                      className={`px-2.5 py-2 text-right font-mono font-bold tabular-nums ${
                                        isTopEw
                                          ? "bg-emerald-50 text-emerald-800"
                                          : isPureNp
                                            ? "text-slate-400"
                                            : "text-slate-900"
                                      }`}
                                    >
                                      {isPureNp ? "—" : (row.mp_ew ?? "—")}
                                    </td>
                                    <td className="hidden px-2.5 py-2 text-right font-mono text-slate-600 tabular-nums sm:table-cell">
                                      {isPureNp
                                        ? "NP"
                                        : row.pct_ns !== null
                                          ? `${row.pct_ns.toFixed(1)}%`
                                          : "—"}
                                    </td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="border-t border-slate-200 bg-[#f7fafd] px-4 py-2.5">
                      <div className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
                        Distribusi Kontrak Board {activeBoardNo}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {contractStats.map(([label, cnt]) => (
                          <span
                            key={label}
                            className="rounded border border-[#c9d7e8] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700"
                          >
                            {label}:{" "}
                            <strong className="text-[#16447a]">{cnt}×</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {travellerRows.length > 0 && (
                <div className="min-w-0 overflow-hidden rounded-lg border border-[#c9d7e8] bg-white p-3.5 shadow-2xs">
                  <div className="mb-2 text-[11px] font-bold tracking-wide text-[#16447a] uppercase">
                    Susunan Pasangan Meja (Board {activeBoardNo})
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    {travellerRows.map((row) => {
                      const ns = pairByNo.get(row.ns_pair_no);
                      const ew = pairByNo.get(row.ew_pair_no);
                      const dispNsNo =
                        activeSession.dayNo >= 3 && ns?.rr2_pair_no
                          ? ns.rr2_pair_no
                          : row.ns_pair_no;
                      const dispEwNo =
                        activeSession.dayNo >= 3 && ew?.rr2_pair_no
                          ? ew.rr2_pair_no
                          : row.ew_pair_no;
                      return (
                        <div
                          key={row.id}
                          className="min-w-0 overflow-hidden rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center justify-between gap-2">
                            <button
                              onClick={() => onSelectPair(row.ns_pair_no)}
                              className="min-w-0 flex-1 truncate text-left font-semibold text-[#16447a] hover:underline"
                              title={`NS #${dispNsNo} ${ns?.player1 ?? ""} / ${ns?.player2 ?? ""}`}
                            >
                              NS #{dispNsNo} {ns?.player1} / {ns?.player2}
                            </button>
                            {!isBoardMpHidden && (
                              <span className="shrink-0 font-mono font-bold text-emerald-700 tabular-nums">
                                {row.mp_ns} MP
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex min-w-0 items-center justify-between gap-2">
                            <button
                              onClick={() => onSelectPair(row.ew_pair_no)}
                              className="min-w-0 flex-1 truncate text-left text-slate-600 hover:text-[#16447a] hover:underline"
                              title={`EW #${dispEwNo} ${ew?.player1 ?? ""} / ${ew?.player2 ?? ""}`}
                            >
                              EW #{dispEwNo} {ew?.player1} / {ew?.player2}
                            </button>
                            {!isBoardMpHidden && (
                              <span className="shrink-0 font-mono font-semibold text-slate-700 tabular-nums">
                                {row.mp_ew} MP
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
