"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Award,
  Download,
  Printer,
  Search,
} from "lucide-react";
import { computeStandings } from "@/lib/bridge";
import type { EventDashboardData } from "@/lib/types";

interface Props {
  data: EventDashboardData;
  onSelectPair: (pairNo: number) => void;
}

export default function CcbaRankingView({ data, onSelectPair }: Props) {
  const { event, pairs, rounds, scores } = data;
  const [asOfRoundNo, setAsOfRoundNo] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [cellDisplay, setCellDisplay] = useState<"mp" | "pct">("mp");

  const scoredRoundIds = useMemo(
    () => new Set(scores.map((s) => s.round_id)),
    [scores]
  );

  const completedRounds = useMemo(
    () =>
      rounds.filter(
        (r) =>
          scoredRoundIds.has(r.id) &&
          (r.status === "completed" || r.status === "in_progress")
      ),
    [rounds, scoredRoundIds]
  );

  const isRankingFrozen = useMemo(() => {
    if (!event.freeze_after_round) return false;
    return rounds.some(
      (r) =>
        r.round_no > event.freeze_after_round! && r.status !== "scheduled"
    );
  }, [event.freeze_after_round, rounds]);

  const liveRounds = useMemo(
    () => completedRounds.filter((r) => r.status === "in_progress"),
    [completedRounds]
  );

  // Recompute standings dynamically when user clicks any historical round pill (R1..R7)
  const activeStandings = useMemo(() => {
    if (asOfRoundNo === null) return data.standings;
    return computeStandings(event, pairs, rounds, scores, asOfRoundNo);
  }, [asOfRoundNo, data.standings, event, pairs, rounds, scores]);

  const visibleCompletedRounds = useMemo(() => {
    if (asOfRoundNo === null) return completedRounds;
    return completedRounds.filter((r) => r.round_no <= asOfRoundNo);
  }, [completedRounds, asOfRoundNo]);

  // Show RR2 pair number only when RR2 is active/viewed; during RR1 show RR1 pair number
  const isRr2View = useMemo(() => {
    const latestVisible =
      visibleCompletedRounds[visibleCompletedRounds.length - 1];
    if (latestVisible) return latestVisible.rr_number === 2;
    return rounds.some((r) => r.rr_number === 2 && r.status !== "scheduled");
  }, [visibleCompletedRounds, rounds]);

  const getDisplayPairNo = (p: { pair_no: number; rr2_pair_no: number | null }) =>
    isRr2View && p.rr2_pair_no ? p.rr2_pair_no : p.pair_no;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeStandings;
    return activeStandings.filter((s) =>
      `${s.pair.pair_no} ${s.pair.rr2_pair_no ?? ""} ${s.pair.player1} ${s.pair.player2} ${s.pair.club}`
        .toLowerCase()
        .includes(q)
    );
  }, [activeStandings, search]);

  const isMpMode = event.scoring_unit === "MP%";
  const latestRoundNo =
    completedRounds.length > 0
      ? completedRounds[completedRounds.length - 1].round_no
      : 0;
  const activeLabel =
    asOfRoundNo === null
      ? liveRounds.length > 0
        ? `Klasemen Live (Ronde ${liveRounds.map((r) => r.label).join(", ")} Berjalan)`
        : `Kumulatif Akhir (${completedRounds.length} Ronde)`
      : `Kumulatif s/d Ronde ${asOfRoundNo} (${
          rounds.find((r) => r.round_no === asOfRoundNo)?.label ?? ""
        })`;

  const handleExportCsv = () => {
    const headers = [
      "Rank",
      "Pair",
      "Players",
      "Bds",
      ...visibleCompletedRounds.map((r) => `${r.label}_MP`),
      "Total_MP",
      "Max_MP",
      "Pct_Score",
    ];
    const rows = activeStandings.map((s) => [
      s.isTied ? `${s.rank}=` : s.rank,
      getDisplayPairNo(s.pair),
      `"${s.pair.player1} & ${s.pair.player2}"`,
      s.boardsPlayed,
      ...visibleCompletedRounds.map((r) => {
        const res = s.roundMap[r.round_no];
        return res?.secondary_score !== null && res?.secondary_score !== undefined
          ? res.secondary_score.toFixed(1)
          : "";
      }),
      s.secondaryTotal.toFixed(2),
      s.maxMp.toFixed(0),
      s.totalScore.toFixed(2),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ranking-${event.id}-${asOfRoundNo ? `R${asOfRoundNo}` : "total"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* CCBA Round Selector Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#c9d7e8] bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-bold tracking-wide text-[#16447a] uppercase">
            Peringkat s/d:
          </span>
          <button
            onClick={() => setAsOfRoundNo(null)}
            className={`rounded px-2.5 py-1 text-xs font-bold transition ${
              asOfRoundNo === null
                ? "bg-[#16447a] text-white"
                : "bg-[#edf3fa] text-[#16447a] hover:bg-[#dce8f7]"
            }`}
          >
            Terbaru (R{latestRoundNo})
          </button>
          {completedRounds.map((rd) => {
            const isLive = rd.status === "in_progress";
            return (
              <button
                key={rd.id}
                onClick={() => setAsOfRoundNo(rd.round_no)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-xs font-semibold transition ${
                  asOfRoundNo === rd.round_no
                    ? "bg-[#16447a] text-white"
                    : isLive
                      ? "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "bg-slate-100 text-slate-700 hover:bg-[#dce8f7] hover:text-[#16447a]"
                }`}
                title={`${rd.label}${isLive ? " (LIVE berjalan)" : ""} (${rd.day_name} ${rd.start_time} • Papan ${rd.board_start}-${rd.board_end})`}
              >
                {isLive && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                )}
                R{rd.round_no}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {isMpMode && (
            <div className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              <button
                onClick={() => setCellDisplay("mp")}
                className={`rounded px-2 py-0.5 font-semibold ${
                  cellDisplay === "mp"
                    ? "bg-[#16447a] text-white"
                    : "text-slate-600"
                }`}
              >
                MP/Rd
              </button>
              <button
                onClick={() => setCellDisplay("pct")}
                className={`rounded px-2 py-0.5 font-semibold ${
                  cellDisplay === "pct"
                    ? "bg-[#16447a] text-white"
                    : "text-slate-600"
                }`}
              >
                %/Rd
              </button>
            </div>
          )}
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-white px-2.5 py-1 text-xs font-semibold text-[#16447a] hover:bg-[#edf3fa]"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded border border-[#c9d7e8] bg-white px-2.5 py-1 text-xs font-semibold text-[#16447a] hover:bg-[#edf3fa]"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak
          </button>
        </div>
      </div>

      {/* Main CCBA Ranking Card */}
      <div className="print-card overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d7e8] bg-[#e9f1fb] px-4 py-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#102f54]">
              {event.name} — {activeLabel}
              {isRankingFrozen && asOfRoundNo === null && (
                <span className="ml-2 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  Klasemen ditutup s/d R{event.freeze_after_round} • Cek skor di tab Papan &amp; Hand Record
                </span>
              )}
            </h2>
            <p className="text-[11px] text-slate-600">
              {pairs.filter((p) => p.is_active).length} Pasangan •{" "}
              {Math.max(0, ...activeStandings.map((s) => s.boardsPlayed))} Papan
              Dimainkan • Neuberg Top {event.neuberg_top} ({event.max_mp_per_round}{" "}
              MP/Ronde) • Klik pasangan untuk membuka Personal Scorecard
            </p>
          </div>
          <div className="no-print relative w-full sm:w-60">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter nomor / nama pemain..."
              className="w-full rounded border border-[#c9d7e8] bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-[#16447a]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#b9cde4] bg-[#16447a] text-[11px] font-bold tracking-wide text-white uppercase">
                <th className="w-14 px-2.5 py-2.5 text-center">Rank</th>
                <th className="w-10 px-1.5 py-2.5 text-center">Δ</th>
                <th className="w-12 px-2 py-2.5 text-center">Pair</th>
                <th className="min-w-44 px-3 py-2.5 sm:min-w-60">Players (Pasangan)</th>
                <th className="w-12 px-2 py-2.5 text-center">Bds</th>
                {visibleCompletedRounds.map((rd) => {
                  const isLive = rd.status === "in_progress";
                  return (
                    <th
                      key={rd.id}
                      onClick={() => setAsOfRoundNo(rd.round_no)}
                      className={`hidden cursor-pointer px-2 py-2.5 text-center font-mono hover:bg-[#1e5694] md:table-cell ${
                        isLive ? "bg-emerald-800/80 text-emerald-100" : ""
                      }`}
                      title={`Klik untuk lihat ranking s/d ${rd.label}${isLive ? " (LIVE berjalan)" : ""} (Papan ${rd.board_start}-${rd.board_end})`}
                    >
                      <span className="inline-flex items-center justify-center gap-1">
                        {isLive && (
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
                        )}
                        R{rd.round_no}
                      </span>
                    </th>
                  );
                })}
                {isMpMode && (
                  <>
                    <th className="w-16 px-2.5 py-2.5 text-right">Total</th>
                    <th className="hidden w-14 px-2 py-2.5 text-right sm:table-cell">
                      Max
                    </th>
                  </>
                )}
                <th className="w-24 bg-[#0f335d] px-3 py-2.5 text-right">
                  {isMpMode ? "% Score" : `Total ${event.scoring_unit}`}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {filtered.map((row, idx) => {
                const isTop3 = row.rank <= 3;
                const rowBg = row.isQualifying
                  ? idx % 2 === 0
                    ? "bg-[#f2f8ff]"
                    : "bg-[#eaf3fe]"
                  : idx % 2 === 0
                    ? "bg-white"
                    : "bg-slate-50/70";
                return (
                  <tr
                    key={row.pair.id}
                    onClick={() => onSelectPair(row.pair.pair_no)}
                    className={`cursor-pointer transition hover:bg-[#dceafc] ${rowBg}`}
                  >
                    <td className="px-2.5 py-2.5 text-center font-mono font-bold tabular-nums">
                      <span
                        className={`inline-flex min-w-7 items-center justify-center rounded px-1.5 py-0.5 text-xs ${
                          row.rank === 1
                            ? "bg-amber-400 text-amber-950"
                            : row.rank === 2
                              ? "bg-slate-300 text-slate-900"
                              : row.rank === 3
                                ? "bg-orange-300 text-orange-950"
                                : isTop3
                                  ? "bg-blue-100 text-blue-900"
                                  : "text-slate-800"
                        }`}
                      >
                        {row.rank}
                        {row.isTied ? "=" : ""}
                      </span>
                    </td>

                    <td className="px-1.5 py-2.5 text-center font-mono text-[11px] font-bold tabular-nums">
                      {row.rankDelta !== null && row.rankDelta !== 0 ? (
                        <span
                          className={`inline-flex items-center ${
                            row.rankDelta > 0
                              ? "text-emerald-700"
                              : "text-rose-600"
                          }`}
                          title={`Sebelumnya #${row.prevRank}`}
                        >
                          {row.rankDelta > 0 ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : (
                            <ArrowDown className="h-3 w-3" />
                          )}
                          {Math.abs(row.rankDelta)}
                        </span>
                      ) : (
                        <span className="text-slate-300">–</span>
                      )}
                    </td>

                    <td className="px-2 py-2.5 text-center">
                      <span className="inline-flex min-w-7 items-center justify-center rounded border border-[#c9d7e8] bg-white px-1.5 py-0.5 font-mono text-xs font-bold text-[#16447a]">
                        {getDisplayPairNo(row.pair)}
                      </span>
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 hover:text-[#16447a] hover:underline">
                          {row.pair.player1} &amp; {row.pair.player2}
                        </span>
                        {row.isQualifying && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            <Award className="h-2.5 w-2.5" />
                            Q
                          </span>
                        )}
                      </div>
                      {row.pair.club && (
                        <div className="text-[11px] text-slate-500">
                          {row.pair.club}
                        </div>
                      )}
                    </td>

                    <td className="px-2 py-2.5 text-center font-mono text-slate-600 tabular-nums">
                      {row.boardsPlayed}
                    </td>

                    {visibleCompletedRounds.map((rd) => {
                      const res = row.roundMap[rd.round_no];
                      const mp = res?.secondary_score;
                      const pct = res?.net_score;
                      const bPlayed = res?.boards_played;
                      const isLiveCell =
                        rd.status === "in_progress" &&
                        bPlayed !== null &&
                        bPlayed !== undefined &&
                        bPlayed < event.boards_per_round;
                      const val =
                        cellDisplay === "mp" && mp !== null && mp !== undefined
                          ? mp
                          : pct;
                      const good = pct !== undefined && pct >= 55;
                      const poor = pct !== undefined && pct <= 42;
                      return (
                        <td
                          key={rd.id}
                          className={`hidden px-2 py-2.5 text-center font-mono tabular-nums md:table-cell ${
                            rd.status === "in_progress" ? "bg-emerald-50/40" : ""
                          } ${
                            good
                              ? "font-bold text-emerald-700"
                              : poor
                                ? "text-rose-600"
                                : "text-slate-700"
                          }`}
                          title={
                            res
                              ? `${rd.label}: ${mp?.toFixed(1) ?? "-"} MP (${pct?.toFixed(2)}%)${
                                  isLiveCell
                                    ? ` • ${bPlayed}/${event.boards_per_round} papan live`
                                    : ""
                                }`
                              : ""
                          }
                        >
                          {val !== undefined ? (
                            <div className="leading-tight">
                              <div>
                                {cellDisplay === "mp"
                                  ? Number.isInteger(val)
                                    ? val
                                    : val.toFixed(1)
                                  : `${val.toFixed(1)}%`}
                              </div>
                              {isLiveCell && (
                                <div className="text-[9px] font-semibold text-emerald-700">
                                  {bPlayed}/{event.boards_per_round} bd
                                </div>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}

                    {isMpMode && (
                      <>
                        <td className="px-2.5 py-2.5 text-right font-mono font-bold text-slate-800 tabular-nums">
                          {Number.isInteger(row.secondaryTotal)
                            ? row.secondaryTotal
                            : row.secondaryTotal.toFixed(1)}
                        </td>
                        <td className="hidden px-2 py-2.5 text-right font-mono text-slate-500 tabular-nums sm:table-cell">
                          {row.maxMp}
                        </td>
                      </>
                    )}

                    <td className="bg-[#eaf2fc]/60 px-3 py-2.5 text-right font-mono text-sm font-extrabold text-[#102f54] tabular-nums">
                      {row.totalScore.toFixed(2)}
                      {isMpMode ? "%" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#c9d7e8] bg-[#f7fafd] px-4 py-2 text-[11px] text-slate-600">
          <span>
            Sumber: Jeff Smith PairsScorer 8.1.4 • {event.organizer} ({event.venue})
          </span>
          {event.qualify_count > 0 && (
            <span className="font-semibold text-[#16447a]">
              [Q] Highlight biru muda = Top {event.qualify_count} Zona Lolos
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
