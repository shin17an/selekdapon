"use client";

import React, { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { EventDashboardData } from "@/lib/types";
import { ContractDisplay, HandDiagramCard } from "./SuitHelpers";

interface Props {
  data: EventDashboardData;
  selectedBoardNo: number;
  onSelectBoard: (boardNo: number) => void;
  onSelectPair: (pairNo: number) => void;
}

export default function CcbaTravellerView({
  data,
  selectedBoardNo,
  onSelectBoard,
  onSelectPair,
}: Props) {
  const { event, pairs, boardDeals, boardResults } = data;

  const pairByNo = useMemo(
    () => new Map(pairs.map((p) => [p.pair_no, p])),
    [pairs]
  );

  const availableBoards = useMemo(() => {
    const set = new Set<number>();
    for (const d of boardDeals) set.add(d.board_no);
    for (const r of boardResults) set.add(r.board_no);
    return Array.from(set).sort((a, b) => a - b);
  }, [boardDeals, boardResults]);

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
    () => boardDeals.find((d) => d.board_no === activeBoardNo) ?? null,
    [boardDeals, activeBoardNo]
  );

  const travellerRows = useMemo(
    () =>
      boardResults
        .filter((r) => r.board_no === activeBoardNo)
        .sort((a, b) => b.ns_score - a.ns_score || a.ns_pair_no - b.ns_pair_no),
    [boardResults, activeBoardNo]
  );

  // Group board selector buttons by round
  const boardsByRound = useMemo(() => {
    const groups: { roundNo: number; boards: number[] }[] = [];
    for (const b of availableBoards) {
      const rNo = Math.floor((b - 1) / event.boards_per_round) + 1;
      let grp = groups.find((g) => g.roundNo === rNo);
      if (!grp) {
        grp = { roundNo: rNo, boards: [] };
        groups.push(grp);
      }
      grp.boards.push(b);
    }
    return groups;
  }, [availableBoards, event.boards_per_round]);

  // Contract frequency summary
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
    if (travellerRows.length === 0) return 0;
    return Math.round(
      travellerRows.reduce((acc, r) => acc + r.ns_score, 0) /
        travellerRows.length
    );
  }, [travellerRows]);

  if (availableBoards.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        Belum ada data Papan / Hand Record / Traveller untuk event ini.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* CCBA Board Grid Navigator grouped by Round */}
      <div className="no-print rounded-lg border border-[#c9d7e8] bg-white p-3 shadow-2xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold tracking-wide text-[#16447a] uppercase">
            Pilih Nomor Papan ({availableBoards.length} Papan Hari 1)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              disabled={prevBoard === null}
              onClick={() => prevBoard !== null && onSelectBoard(prevBoard)}
              className="inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-white px-2.5 py-1 text-xs font-semibold text-[#16447a] hover:bg-[#edf3fa] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="rounded bg-[#16447a] px-2.5 py-1 font-mono text-xs font-bold text-white">
              Board {activeBoardNo}
            </span>
            <button
              disabled={nextBoard === null}
              onClick={() => nextBoard !== null && onSelectBoard(nextBoard)}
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
                  onClick={() => onSelectBoard(b)}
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

      {/* Main Split View: Left = Hand Diagram + DD | Right = Full Board Traveller */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {deal ? (
            <HandDiagramCard deal={deal} />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              Hand record belum tersedia untuk Board {activeBoardNo}.
            </div>
          )}
        </div>

        <div className="space-y-4 lg:col-span-7">
          <div className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d7e8] bg-[#e9f1fb] px-4 py-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#102f54]">
                  Traveller Board {activeBoardNo} — {event.name}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {travellerRows.length} Meja • Neuberg Top{" "}
                  {travellerRows[0]?.neuberg_top ?? event.neuberg_top} • Rata-rata
                  NS Score:{" "}
                  <strong className="font-mono">
                    {avgNsScore > 0 ? `+${avgNsScore}` : avgNsScore}
                  </strong>
                </p>
              </div>
              <span className="text-[11px] text-slate-500">
                Klik nomor NS / EW untuk buka Scorecard
              </span>
            </div>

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
                    <th className="px-2.5 py-2 text-right">MP NS</th>
                    <th className="px-2.5 py-2 text-right">MP EW</th>
                    <th className="hidden px-2.5 py-2 text-right sm:table-cell">
                      % NS
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {travellerRows.map((row, idx) => {
                    const nsPair = pairByNo.get(row.ns_pair_no);
                    const ewPair = pairByNo.get(row.ew_pair_no);
                    const isTopNs = row.pct_ns >= 80;
                    const isTopEw = row.pct_ew >= 80;
                    return (
                      <tr
                        key={row.id}
                        className={
                          idx % 2 === 0 ? "bg-white hover:bg-blue-50/50" : "bg-slate-50/60 hover:bg-blue-50/50"
                        }
                      >
                        <td className="px-2.5 py-2 text-center">
                          <button
                            onClick={() => onSelectPair(row.ns_pair_no)}
                            className="rounded border border-[#c9d7e8] bg-white px-1.5 py-0.5 font-mono font-bold text-[#16447a] hover:bg-[#16447a] hover:text-white"
                            title={
                              nsPair
                                ? `NS #${nsPair.pair_no}: ${nsPair.player1} & ${nsPair.player2}`
                                : ""
                            }
                          >
                            {row.ns_pair_no}
                          </button>
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <button
                            onClick={() => onSelectPair(row.ew_pair_no)}
                            className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono font-bold text-slate-700 hover:bg-[#16447a] hover:text-white"
                            title={
                              ewPair
                                ? `EW #${ewPair.pair_no}: ${ewPair.player1} & ${ewPair.player2}`
                                : ""
                            }
                          >
                            {row.ew_pair_no}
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
                        <td
                          className={`px-2.5 py-2 text-right font-mono font-bold tabular-nums ${
                            isTopNs
                              ? "bg-emerald-50 text-emerald-800"
                              : "text-slate-900"
                          }`}
                        >
                          {row.mp_ns}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono font-bold tabular-nums ${
                            isTopEw
                              ? "bg-emerald-50 text-emerald-800"
                              : "text-slate-900"
                          }`}
                        >
                          {row.mp_ew}
                        </td>
                        <td className="hidden px-2.5 py-2 text-right font-mono text-slate-600 tabular-nums sm:table-cell">
                          {row.pct_ns.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pair legend for this board */}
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
                    {label}: <strong className="text-[#16447a]">{cnt}×</strong>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Table matchups with full player names */}
          <div className="rounded-lg border border-[#c9d7e8] bg-white p-3.5 shadow-2xs">
            <div className="mb-2 text-[11px] font-bold tracking-wide text-[#16447a] uppercase">
              Susunan Pasangan Meja (Board {activeBoardNo})
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {travellerRows.map((row) => {
                const ns = pairByNo.get(row.ns_pair_no);
                const ew = pairByNo.get(row.ew_pair_no);
                return (
                  <div
                    key={row.id}
                    className="rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        onClick={() => onSelectPair(row.ns_pair_no)}
                        className="truncate font-semibold text-[#16447a] hover:underline"
                      >
                        NS #{row.ns_pair_no} {ns?.player1} / {ns?.player2}
                      </button>
                      <span className="shrink-0 font-mono font-bold text-emerald-700">
                        {row.mp_ns} MP
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <button
                        onClick={() => onSelectPair(row.ew_pair_no)}
                        className="truncate text-slate-600 hover:text-[#16447a] hover:underline"
                      >
                        EW #{row.ew_pair_no} {ew?.player1} / {ew?.player2}
                      </button>
                      <span className="shrink-0 font-mono font-semibold text-slate-700">
                        {row.mp_ew} MP
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
