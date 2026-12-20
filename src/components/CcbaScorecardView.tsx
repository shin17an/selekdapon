"use client";

import React, { useMemo } from "react";
import { ArrowLeft, ExternalLink, Info, Lock } from "lucide-react";
import { isPureNoPlayContract } from "@/lib/bridge";
import {
  getRoundNoForSessionBoard,
  getSessionForRoundNo,
} from "@/lib/sessions";
import type { EventDashboardData } from "@/lib/types";
import { ContractDisplay, VulBadge } from "./SuitHelpers";

interface Props {
  data: EventDashboardData;
  selectedPairNo: number;
  onSelectPair: (pairNo: number) => void;
  onSelectSessionBoard: (dayNo: number, boardNo: number) => void;
  onBackToRanking: () => void;
}

export default function CcbaScorecardView({
  data,
  selectedPairNo,
  onSelectPair,
  onSelectSessionBoard,
  onBackToRanking,
}: Props) {
  const { event, pairs, rounds, standings, boardResults, boardDeals } = data;

  const pairById = useMemo(
    () => new Map(pairs.map((p) => [p.id, p])),
    [pairs]
  );
  const dealByKey = useMemo(
    () => new Map(boardDeals.map((d) => [`${d.day_no}:${d.board_no}`, d])),
    [boardDeals]
  );

  const activeStanding =
    standings.find((s) => s.pair.pair_no === selectedPairNo) ?? standings[0];
  const pair = activeStanding?.pair;

  // Merge boardResults AND Ranks-only round_scores so rounds with only Ranks still appear cleanly!
  const roundGroups = useMemo(() => {
    if (!pair || !activeStanding) return [];
    const myBoards = boardResults
      .filter((br) => br.ns_pair_id === pair.id || br.ew_pair_id === pair.id)
      .sort((a, b) => a.day_no - b.day_no || a.board_no - b.board_no);

    type GroupType = {
      roundNo: number;
      dayNo: number;
      sessionShort: string;
      label: string;
      oppPairNo: number | null;
      oppNames: string;
      dir: "NS" | "EW" | null;
      totalMp: number;
      maxMp: number;
      pctOverride: number | null;
      mpHidden: boolean;
      boards: {
        dayNo: number;
        boardNo: number;
        vul: string;
        dir: "NS" | "EW";
        contract: string;
        declarer: string;
        lead: string;
        pairScore: number;
        mp: number | null;
        pct: number | null;
        neubergTop: number;
        optResult: string;
      }[];
    };

    const byRound = new Map<number, GroupType>();

    for (const br of myBoards) {
      const roundNo = getRoundNoForSessionBoard(
        event.id,
        br.day_no,
        br.board_no,
        event.boards_per_round
      );
      const rd = rounds.find((r) => r.round_no === roundNo);
      const sess = getSessionForRoundNo(event.id, roundNo);
      const isNs = br.ns_pair_id === pair.id;
      const oppId = isNs ? br.ew_pair_id : br.ns_pair_id;
      const oppPair = pairById.get(oppId);
      const deal = dealByKey.get(`${br.day_no}:${br.board_no}`);

      if (!byRound.has(roundNo)) {
        byRound.set(roundNo, {
          roundNo,
          dayNo: br.day_no,
          sessionShort: sess.shortLabel,
          label: rd?.label ?? `R${roundNo}`,
          oppPairNo: isNs ? br.ew_pair_no : br.ns_pair_no,
          oppNames: oppPair
            ? `${oppPair.player1} & ${oppPair.player2}`
            : `Pair #${isNs ? br.ew_pair_no : br.ns_pair_no}`,
          dir: isNs ? "NS" : "EW",
          totalMp: 0,
          maxMp: 0,
          pctOverride: null,
          mpHidden: Boolean(br.mp_hidden || br.mp_ns === null),
          boards: [],
        });
      }

      const grp = byRound.get(roundNo)!;
      const isPureNp = isPureNoPlayContract(br.contract);
      const mp = isPureNp ? null : isNs ? br.mp_ns : br.mp_ew;
      const pct = isPureNp ? null : isNs ? br.pct_ns : br.pct_ew;
      const pairScore = isNs ? br.ns_score : -br.ns_score;

      if (br.mp_hidden || (!isPureNp && mp === null)) {
        grp.mpHidden = true;
      } else if (!isPureNp && mp !== null) {
        grp.totalMp += mp;
        grp.maxMp += br.neuberg_top;
      }
      grp.boards.push({
        dayNo: br.day_no,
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

    // Also include rounds that have Rank scores (round_scores) even if Travellers haven't been uploaded yet!
    for (const [rNoStr, res] of Object.entries(activeStanding.roundMap)) {
      const roundNo = Number(rNoStr);
      if (byRound.has(roundNo)) continue;
      const rd = rounds.find((r) => r.round_no === roundNo);
      const sess = getSessionForRoundNo(event.id, roundNo);
      byRound.set(roundNo, {
        roundNo,
        dayNo: sess.dayNo,
        sessionShort: sess.shortLabel,
        label: rd?.label ?? res.label,
        oppPairNo: null,
        oppNames: "",
        dir: null,
        totalMp: res.secondary_score ?? 0,
        maxMp:
          res.max_mp !== null && res.max_mp !== undefined && res.max_mp >= 0
            ? res.max_mp
            : res.boards_played !== null && res.boards_played >= 0
              ? res.boards_played * event.neuberg_top
              : event.max_mp_per_round,
        pctOverride: res.net_score,
        mpHidden: false,
        boards: [],
      });
    }

    // Also show in-progress rounds cleanly as locked cards
    for (const rd of rounds) {
      if (rd.status === "in_progress" && !byRound.has(rd.round_no)) {
        const sess = getSessionForRoundNo(event.id, rd.round_no);
        byRound.set(rd.round_no, {
          roundNo: rd.round_no,
          dayNo: sess.dayNo,
          sessionShort: sess.shortLabel,
          label: rd.label,
          oppPairNo: null,
          oppNames: "",
          dir: null,
          totalMp: 0,
          maxMp: event.max_mp_per_round,
          pctOverride: null,
          mpHidden: false,
          boards: [],
        });
      }
    }

    return Array.from(byRound.values()).sort((a, b) => a.roundNo - b.roundNo);
  }, [
    pair,
    activeStanding,
    boardResults,
    event.id,
    event.boards_per_round,
    event.max_mp_per_round,
    rounds,
    pairById,
    dealByKey,
  ]);

  if (!pair || !activeStanding) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Belum ada data pasangan.
      </div>
    );
  }

  const scoredRoundGroups = roundGroups.filter((g) => !g.mpHidden);
  const chartW = 460;
  const chartH = 74;
  const pts = scoredRoundGroups.map((g, idx) => {
    const pct =
      g.pctOverride !== null
        ? g.pctOverride
        : g.maxMp > 0
          ? (g.totalMp / g.maxMp) * 100
          : 50;
    const x =
      scoredRoundGroups.length <= 1
        ? chartW / 2
        : 20 + (idx / (scoredRoundGroups.length - 1)) * (chartW - 40);
    const y =
      chartH - 12 - (Math.min(100, Math.max(0, pct)) / 100) * (chartH - 24);
    return { x, y, pct, label: g.label };
  });

  const isRr2Active = useMemo(
    () => rounds.some((r) => r.rr_number === 2 && r.status !== "scheduled"),
    [rounds]
  );
  const getActivePairNo = (p: { pair_no: number; rr2_pair_no: number | null }) =>
    isRr2Active && p.rr2_pair_no ? p.rr2_pair_no : p.pair_no;
  const sortedActivePairs = useMemo(
    () =>
      pairs
        .filter((p) => p.is_active)
        .sort((a, b) => getActivePairNo(a) - getActivePairNo(b)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pairs, isRr2Active]
  );

  return (
    <div className="space-y-4">
      {/* Pair Quick-Picker Strip */}
      <div className="no-print flex flex-col gap-2.5 rounded-lg border border-[#c9d7e8] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            onClick={onBackToRanking}
            className="mr-1 inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-[#edf3fa] px-2.5 py-1 text-xs font-bold text-[#16447a] hover:bg-[#dce8f7]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Ranking
          </button>
          <span className="text-xs font-bold text-slate-500">Pilih Pair:</span>
          {sortedActivePairs.map((p) => {
            const dispNo = getActivePairNo(p);
            return (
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
                #{dispNo}
              </button>
            );
          })}
        </div>

        <div className="w-full min-w-0 lg:w-80 lg:shrink-0">
          <select
            value={pair.pair_no}
            onChange={(e) => onSelectPair(Number(e.target.value))}
            className="w-full max-w-full truncate rounded border border-[#c9d7e8] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#16447a]"
          >
            {standings.map((s) => (
              <option key={s.pair.id} value={s.pair.pair_no}>
                #{s.rank} • Pair #{getActivePairNo(s.pair)} — {s.pair.player1} &amp;{" "}
                {s.pair.player2} ({s.totalScore.toFixed(2)}%)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pair Header Banner */}
      <div className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
        <div className="bg-gradient-to-r from-[#16447a] to-[#1e5799] px-3.5 py-3.5 text-white sm:px-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-blue-200 sm:text-xs">
                <span className="rounded bg-white/15 px-2 py-0.5 font-mono font-bold text-white">
                  PAIR #{getActivePairNo(pair)}
                </span>
                <span>•</span>
                <span>{event.name}</span>
                <span>•</span>
                <span>
                  Rank #{activeStanding.rank}
                  {activeStanding.isTied ? "=" : ""} / {standings.length}
                </span>
              </div>
              <h2 className="mt-1 break-words text-base font-extrabold leading-snug tracking-tight sm:text-lg">
                {pair.player1} &amp; {pair.player2}
              </h2>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/15 pt-2.5 font-mono sm:justify-end sm:border-t-0 sm:pt-0">
              <div className="text-left sm:text-right">
                <div className="text-[10px] tracking-wider text-blue-200 uppercase">
                  Total MPs
                </div>
                <div className="text-base font-bold tabular-nums sm:text-lg">
                  {activeStanding.secondaryTotal} / {activeStanding.maxMp}
                </div>
              </div>
              <div className="rounded-lg bg-white px-3 py-1.5 text-right text-[#102f54] sm:px-3.5">
                <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  % Score
                </div>
                <div className="text-lg font-extrabold tabular-nums sm:text-xl">
                  {activeStanding.totalScore.toFixed(2)}%
                </div>
              </div>
            </div>
          </div>
        </div>

        {scoredRoundGroups.length > 0 && (
          <div className="grid items-center gap-3 border-b border-slate-200 bg-[#f7fafd] px-3.5 py-3 sm:px-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {scoredRoundGroups.map((g) => {
                const pct =
                  g.pctOverride !== null
                    ? g.pctOverride
                    : g.maxMp > 0
                      ? (g.totalMp / g.maxMp) * 100
                      : 0;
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

            <div className="min-w-0 rounded border border-slate-200 bg-white px-3 py-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                <span>Tren % per Ronde (garis putus = 50%)</span>
                <span className="font-mono">{roundGroups.length} ronde</span>
              </div>
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-16 w-full max-w-full">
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

      {/* Round-by-Round Scorecard Tables */}
      {roundGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Belum ada catatan skor untuk pasangan ini.
        </div>
      ) : (
        <div className="space-y-4">
          {roundGroups.map((grp) => {
            const roundPct =
              grp.pctOverride !== null
                ? grp.pctOverride
                : grp.maxMp > 0
                  ? (grp.totalMp / grp.maxMp) * 100
                  : 0;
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
                    <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {grp.sessionShort}
                    </span>
                    {grp.dir && (
                      <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                        {grp.dir}
                      </span>
                    )}
                    {grp.oppPairNo !== null ? (
                      <span className="text-slate-700">
                        vs{" "}
                        <button
                          onClick={() => onSelectPair(grp.oppPairNo!)}
                          className="font-bold text-[#16447a] hover:underline"
                        >
                          #
                          {(() => {
                            const op = pairs.find(
                              (x) => x.pair_no === grp.oppPairNo
                            );
                            return grp.dayNo >= 3 && op?.rr2_pair_no
                              ? op.rr2_pair_no
                              : grp.oppPairNo;
                          })()}{" "}
                          {grp.oppNames}
                        </button>
                      </span>
                    ) : (
                      <span className="text-amber-800">
                        (Skor dari Ranks — Traveller belum diunggah)
                      </span>
                    )}
                  </div>
                  <div className="font-mono font-bold text-[#102f54] tabular-nums">
                    {grp.mpHidden ? (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">
                        Cek Skor (MP Ditutup)
                      </span>
                    ) : (
                      <>
                        Subtotal: {grp.totalMp} / {grp.maxMp} MP (
                        {roundPct.toFixed(2)}%)
                      </>
                    )}
                  </div>
                </div>

                {grp.boards.length === 0 ? (
                  rounds.find((r) => r.round_no === grp.roundNo)?.status ===
                  "in_progress" ? (
                    <div className="flex items-center gap-2 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
                      <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                      <span>
                        <strong>Ronde sedang berlangsung:</strong> Rincian papan,
                        kontrak, dan Hand Record disembunyikan otomatis demi
                        fair-play hingga ronde dinyatakan <strong>Selesai</strong>.
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 bg-amber-50/40 px-4 py-3 text-xs text-amber-900">
                      <Info className="h-4 w-4 shrink-0 text-amber-700" />
                      <span>
                        Ronde ini baru memiliki skor rekap dari file{" "}
                        <strong>Ranks</strong>. Rincian papan per papan akan
                        otomatis muncul setelah file{" "}
                        <code>Travellers-*.xlsx</code> &amp;{" "}
                        <code>Hand Record</code> untuk {grp.sessionShort}{" "}
                        diunggah.
                      </span>
                    </div>
                  )
                ) : (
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
                            key={`${b.dayNo}-${b.boardNo}`}
                            onClick={() =>
                              onSelectSessionBoard(b.dayNo, b.boardNo)
                            }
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
                                isPureNoPlayContract(b.contract)
                                  ? "text-slate-400"
                                  : b.pairScore > 0
                                    ? "text-emerald-700"
                                    : b.pairScore < 0
                                      ? "text-rose-600"
                                      : "text-slate-500"
                              }`}
                            >
                              {isPureNoPlayContract(b.contract)
                                ? "—"
                                : b.pairScore > 0
                                  ? `+${b.pairScore}`
                                  : b.pairScore}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                              {isPureNoPlayContract(b.contract)
                                ? "NP"
                                : b.mp !== null
                                  ? b.mp
                                  : "—"}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {b.pct !== null ? (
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
                              ) : (
                                <span className="font-mono text-slate-400">—</span>
                              )}
                            </td>
                            <td className="hidden px-3 py-2 font-mono text-[11px] text-slate-500 sm:table-cell">
                              {b.optResult || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
