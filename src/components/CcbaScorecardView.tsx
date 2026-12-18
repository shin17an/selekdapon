"use client";

import React, { useMemo } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { EventDashboardData } from "@/lib/types";
import { ContractDisplay, VulBadge } from "./SuitHelpers";

interface Props {
  data: EventDashboardData;
  selectedPairNo: number;
  onSelectPair: (pairNo: number) => void;
  onSelectBoard: (boardNo: number) => void;
  onBackToRanking: () => void;
}

export default function CcbaScorecardView({
  data,
  selectedPairNo,
  onSelectPair,
  onSelectBoard,
  onBackToRanking,
}: Props) {
  const { event, pairs, rounds, standings, boardResults, boardDeals } = data;

  const pairById = useMemo(
    () => new Map(pairs.map((p) => [p.id, p])),
    [pairs]
  );
  const dealByBoard = useMemo(
    () => new Map(boardDeals.map((d) => [d.board_no, d])),
    [boardDeals]
  );

  const activeStanding =
    standings.find((s) => s.pair.pair_no === selectedPairNo) ?? standings[0];
  const pair = activeStanding?.pair;

  // Group all board_results involving this pair by round
  const roundGroups = useMemo(() => {
    if (!pair) return [];
    const myBoards = boardResults
      .filter((br) => br.ns_pair_id === pair.id || br.ew_pair_id === pair.id)
      .sort((a, b) => a.board_no - b.board_no);

    const byRound = new Map<
      number,
      {
        roundNo: number;
        label: string;
        oppPairNo: number;
        oppNames: string;
        dir: "NS" | "EW";
        totalMp: number;
        maxMp: number;
        boards: {
          boardNo: number;
          vul: string;
          dir: "NS" | "EW";
          contract: string;
          declarer: string;
          lead: string;
          pairScore: number;
          mp: number;
          pct: number;
          neubergTop: number;
          optResult: string;
        }[];
      }
    >();

    for (const br of myBoards) {
      const roundNo = Math.floor((br.board_no - 1) / event.boards_per_round) + 1;
      const rd = rounds.find((r) => r.round_no === roundNo);
      const isNs = br.ns_pair_id === pair.id;
      const oppId = isNs ? br.ew_pair_id : br.ns_pair_id;
      const oppPair = pairById.get(oppId);
      const deal = dealByBoard.get(br.board_no);

      if (!byRound.has(roundNo)) {
        byRound.set(roundNo, {
          roundNo,
          label: rd?.label ?? `R${roundNo}`,
          oppPairNo: isNs ? br.ew_pair_no : br.ns_pair_no,
          oppNames: oppPair
            ? `${oppPair.player1} & ${oppPair.player2}`
            : `Pair #${isNs ? br.ew_pair_no : br.ns_pair_no}`,
          dir: isNs ? "NS" : "EW",
          totalMp: 0,
          maxMp: 0,
          boards: [],
        });
      }

      const grp = byRound.get(roundNo)!;
      const mp = isNs ? br.mp_ns : br.mp_ew;
      const pct = isNs ? br.pct_ns : br.pct_ew;
      const pairScore = isNs ? br.ns_score : -br.ns_score;

      grp.totalMp += mp;
      grp.maxMp += br.neuberg_top;
      grp.boards.push({
        boardNo: br.board_no,
        vul: deal?.vulnerability ?? "None",
        dir: isNs ? "NS" : "EW",
        contract: br.contract,
        declarer: br.declarer,
        lead: br.lead_card,
        pairScore,
        mp,
        pct,
        neubergTop: br.neuberg_top,
        optResult: deal?.opt_result ?? "",
      });
    }

    return Array.from(byRound.values()).sort((a, b) => a.roundNo - b.roundNo);
  }, [pair, boardResults, event.boards_per_round, rounds, pairById, dealByBoard]);

  if (!pair || !activeStanding) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Belum ada data pasangan.
      </div>
    );
  }

  // Round-by-round % sparkline
  const chartW = 460;
  const chartH = 74;
  const pts = roundGroups.map((g, idx) => {
    const pct = g.maxMp > 0 ? (g.totalMp / g.maxMp) * 100 : 50;
    const x =
      roundGroups.length <= 1
        ? chartW / 2
        : 20 + (idx / (roundGroups.length - 1)) * (chartW - 40);
    const y = chartH - 12 - (Math.min(100, Math.max(0, pct)) / 100) * (chartH - 24);
    return { x, y, pct, label: g.label };
  });

  return (
    <div className="space-y-4">
      {/* Pair Quick-Picker Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#c9d7e8] bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={onBackToRanking}
            className="mr-1 inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-[#edf3fa] px-2.5 py-1 text-xs font-bold text-[#16447a] hover:bg-[#dce8f7]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Ranking
          </button>
          <span className="text-xs font-bold text-slate-500">Pilih Pair:</span>
          {pairs
            .filter((p) => p.is_active)
            .map((p) => (
              <button
                key={p.id}
                onClick={() => onSelectPair(p.pair_no)}
                className={`rounded px-2 py-1 font-mono text-xs font-bold transition ${
                  p.pair_no === pair.pair_no
                    ? "bg-[#16447a] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-[#dce8f7] hover:text-[#16447a]"
                }`}
                title={`${p.player1} & ${p.player2}`}
              >
                #{p.pair_no}
              </button>
            ))}
        </div>

        <select
          value={pair.pair_no}
          onChange={(e) => onSelectPair(Number(e.target.value))}
          className="rounded border border-[#c9d7e8] bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-[#16447a]"
        >
          {standings.map((s) => (
            <option key={s.pair.id} value={s.pair.pair_no}>
              Rank #{s.rank} • Pair #{s.pair.pair_no} — {s.pair.player1} &amp;{" "}
              {s.pair.player2} ({s.totalScore.toFixed(2)}%)
            </option>
          ))}
        </select>
      </div>

      {/* Pair Header Banner (CCBA Style) */}
      <div className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
        <div className="bg-gradient-to-r from-[#16447a] to-[#1e5799] px-4 py-3.5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-blue-200">
                <span className="rounded bg-white/15 px-2 py-0.5 font-mono font-bold text-white">
                  PAIR #{pair.pair_no}
                </span>
                <span>•</span>
                <span>{event.name}</span>
                <span>•</span>
                <span>
                  Rank #{activeStanding.rank}
                  {activeStanding.isTied ? "=" : ""} dari {standings.length}
                </span>
              </div>
              <h2 className="mt-1 text-lg font-extrabold tracking-tight">
                {pair.player1} &amp; {pair.player2}
              </h2>
            </div>

            <div className="flex items-center gap-4 text-right font-mono">
              <div>
                <div className="text-[10px] tracking-wider text-blue-200 uppercase">
                  Total MPs
                </div>
                <div className="text-lg font-bold tabular-nums">
                  {activeStanding.secondaryTotal} / {activeStanding.maxMp}
                </div>
              </div>
              <div className="rounded-lg bg-white px-3.5 py-1.5 text-[#102f54]">
                <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  % Score
                </div>
                <div className="text-xl font-extrabold tabular-nums">
                  {activeStanding.totalScore.toFixed(2)}%
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Round summary chips + SVG trendline */}
        {roundGroups.length > 0 && (
          <div className="grid items-center gap-4 border-b border-slate-200 bg-[#f7fafd] px-4 py-3 lg:grid-cols-2">
            <div className="flex flex-wrap gap-1.5">
              {roundGroups.map((g) => {
                const pct = g.maxMp > 0 ? (g.totalMp / g.maxMp) * 100 : 0;
                return (
                  <div
                    key={g.roundNo}
                    className={`rounded border px-2 py-1 text-center font-mono text-[11px] ${
                      pct >= 55
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : pct <= 42
                          ? "border-rose-200 bg-rose-50 text-rose-800"
                          : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <div className="font-bold">{g.label}</div>
                    <div className="tabular-nums">
                      {g.totalMp} ({pct.toFixed(0)}%)
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded border border-slate-200 bg-white px-3 py-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                <span>Tren % per Ronde (garis putus = 50%)</span>
                <span className="font-mono">{roundGroups.length} ronde</span>
              </div>
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-16 w-full">
                {/* 50% baseline */}
                <line
                  x1="12"
                  y1={chartH / 2}
                  x2={chartW - 12}
                  y2={chartH / 2}
                  stroke="#cbd5e1"
                  strokeDasharray="4 3"
                  strokeWidth="1"
                />
                <polyline
                  fill="none"
                  stroke="#16447a"
                  strokeWidth="2"
                  points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
                />
                {pts.map((p, i) => (
                  <g key={i}>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="3.5"
                      fill={p.pct >= 50 ? "#059669" : "#dc2626"}
                      stroke="#ffffff"
                      strokeWidth="1.2"
                    />
                    <title>
                      {p.label}: {p.pct.toFixed(2)}%
                    </title>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Round-by-Round Detailed Scorecard Tables */}
      {roundGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Belum ada catatan papan (Traveller) untuk pasangan ini.
        </div>
      ) : (
        <div className="space-y-4">
          {roundGroups.map((grp) => {
            const roundPct =
              grp.maxMp > 0 ? (grp.totalMp / grp.maxMp) * 100 : 0;
            return (
              <div
                key={grp.roundNo}
                className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d7e8] bg-[#e9f1fb] px-4 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#16447a] px-2 py-0.5 font-mono font-bold text-white">
                      {grp.label}
                    </span>
                    <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {grp.dir}
                    </span>
                    <span className="text-slate-700">
                      vs{" "}
                      <button
                        onClick={() => onSelectPair(grp.oppPairNo)}
                        className="font-bold text-[#16447a] hover:underline"
                      >
                        #{grp.oppPairNo} {grp.oppNames}
                      </button>
                    </span>
                  </div>
                  <div className="font-mono font-bold text-[#102f54] tabular-nums">
                    Subtotal: {grp.totalMp} / {grp.maxMp} MP ({roundPct.toFixed(2)}%)
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                        <th className="w-16 px-3 py-2 text-center">Bd</th>
                        <th className="w-14 px-2 py-2 text-center">Vul</th>
                        <th className="w-12 px-2 py-2 text-center">Dir</th>
                        <th className="w-24 px-3 py-2">Contract</th>
                        <th className="w-12 px-2 py-2 text-center">By</th>
                        <th className="w-20 px-3 py-2 text-right">Score</th>
                        <th className="w-16 px-3 py-2 text-right">MP</th>
                        <th className="w-28 px-3 py-2 text-right">%</th>
                        <th className="hidden px-3 py-2 sm:table-cell">
                          Optimum (DD)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {grp.boards.map((b) => (
                        <tr
                          key={b.boardNo}
                          onClick={() => onSelectBoard(b.boardNo)}
                          className="cursor-pointer transition hover:bg-[#edf4fc]"
                        >
                          <td className="px-3 py-2 text-center">
                            <span className="inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-[#f4f8fd] px-2 py-0.5 font-mono font-bold text-[#16447a]">
                              {b.boardNo}
                              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                            </span>
                          </td>
                          <td className="px-2 py-2 text-center">
                            <VulBadge vul={b.vul} compact />
                          </td>
                          <td className="px-2 py-2 text-center font-mono font-semibold text-slate-600">
                            {b.dir}
                          </td>
                          <td className="px-3 py-2">
                            <ContractDisplay contract={b.contract} />
                          </td>
                          <td className="px-2 py-2 text-center font-mono font-bold text-slate-700">
                            {b.declarer || "—"}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                              b.pairScore > 0
                                ? "text-emerald-700"
                                : b.pairScore < 0
                                  ? "text-rose-600"
                                  : "text-slate-500"
                            }`}
                          >
                            {b.pairScore > 0 ? `+${b.pairScore}` : b.pairScore}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                            {b.mp}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 sm:block">
                                <div
                                  className={`h-full ${
                                    b.pct >= 60
                                      ? "bg-emerald-600"
                                      : b.pct <= 40
                                        ? "bg-rose-500"
                                        : "bg-[#16447a]"
                                  }`}
                                  style={{ width: `${Math.min(100, b.pct)}%` }}
                                />
                              </div>
                              <span
                                className={`w-12 font-mono font-bold tabular-nums ${
                                  b.pct >= 65
                                    ? "text-emerald-700"
                                    : b.pct <= 35
                                      ? "text-rose-600"
                                      : "text-slate-800"
                                }`}
                              >
                                {b.pct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                          <td className="hidden px-3 py-2 font-mono text-[11px] text-slate-500 sm:table-cell">
                            {b.optResult || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
