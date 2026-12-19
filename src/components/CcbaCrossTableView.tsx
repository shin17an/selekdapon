"use client";

import React, { useMemo, useState } from "react";
import { getRoundNoForSessionBoard } from "@/lib/sessions";
import type { EventDashboardData } from "@/lib/types";

interface Props {
  data: EventDashboardData;
  onSelectPair: (pairNo: number) => void;
}

export default function CcbaCrossTableView({ data, onSelectPair }: Props) {
  const { event, pairs, rounds, scores, standings, boardResults } = data;
  const [filterRr, setFilterRr] = useState<"completed" | 1 | 2>("completed");

  const scoredRoundIds = useMemo(
    () => new Set(scores.map((s) => s.round_id)),
    [scores]
  );

  const isRr2Running = useMemo(
    () => rounds.some((r) => r.rr_number === 2 && r.status !== "scheduled"),
    [rounds]
  );
  const useRr2Numbers =
    filterRr === 2 || (filterRr === "completed" && isRr2Running);

  const pairById = useMemo(
    () => new Map(pairs.map((p) => [p.id, p])),
    [pairs]
  );

  const visibleRounds = useMemo(() => {
    if (filterRr === "completed") {
      const active = rounds.filter(
        (r) =>
          scoredRoundIds.has(r.id) &&
          (r.status === "completed" || r.status === "in_progress")
      );
      return active.length > 0 ? active : rounds.slice(0, 8);
    }
    return rounds.filter((r) => r.rr_number === filterRr);
  }, [rounds, filterRr, scoredRoundIds]);

  // Map (pairId, roundNo) -> opponent pairNo & direction from boardResults (multi-session aware)
  const oppLookup = useMemo(() => {
    const map = new Map<string, { oppNo: number; dir: "NS" | "EW" }>();
    for (const br of boardResults) {
      const rNo = getRoundNoForSessionBoard(
        event.id,
        br.day_no,
        br.board_no,
        event.boards_per_round
      );
      const nsPair = pairById.get(br.ns_pair_id);
      const ewPair = pairById.get(br.ew_pair_id);
      const dispNs =
        br.day_no >= 3 && nsPair?.rr2_pair_no ? nsPair.rr2_pair_no : br.ns_pair_no;
      const dispEw =
        br.day_no >= 3 && ewPair?.rr2_pair_no ? ewPair.rr2_pair_no : br.ew_pair_no;
      map.set(`${br.ns_pair_id}:${rNo}`, { oppNo: dispEw, dir: "NS" });
      map.set(`${br.ew_pair_id}:${rNo}`, { oppNo: dispNs, dir: "EW" });
    }
    return map;
  }, [boardResults, event.id, event.boards_per_round, pairById]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#c9d7e8] bg-white px-4 py-2.5 shadow-2xs">
        <div>
          <h2 className="text-sm font-bold text-[#102f54]">
            Matriks Ronde &amp; Lawan (Cross-Table) — {event.name}
          </h2>
          <p className="text-[11px] text-slate-500">
            Menampilkan MP, %, posisi (NS/EW), dan nomor lawan pada tiap ronde
          </p>
        </div>

        <div className="inline-flex rounded border border-[#c9d7e8] bg-slate-50 p-0.5 text-xs">
          {(
            [
              { id: "completed", label: "Ronde Selesai" },
              { id: 1, label: "Round Robin 1" },
              { id: 2, label: "Round Robin 2" },
            ] as const
          ).map((t) => (
            <button
              key={String(t.id)}
              onClick={() => setFilterRr(t.id)}
              className={`rounded px-2.5 py-1 font-semibold ${
                filterRr === t.id
                  ? "bg-[#16447a] text-white"
                  : "text-slate-600 hover:bg-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
        <div className="border-b border-slate-200 bg-[#f7fafd] px-3 py-1.5 text-[10px] font-medium text-slate-500 sm:hidden">
          Geser kolom skor ke kiri / kanan untuk melihat semua ronde &amp; total →
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
            <thead>
              <tr className="bg-[#16447a] text-[11px] font-bold text-white uppercase">
                <th className="sticky left-0 z-20 w-[142px] min-w-[142px] max-w-[142px] border-r border-b border-[#2d62a3] bg-[#16447a] px-2 py-2.5 text-left shadow-[3px_0_6px_-2px_rgba(15,23,42,0.22)] sm:w-[235px] sm:min-w-[235px] sm:max-w-[235px] sm:px-3">
                  Rank • Pasangan
                </th>
                {visibleRounds.map((rd) => {
                  const isLive = rd.status === "in_progress";
                  return (
                    <th
                      key={rd.id}
                      className={`w-[78px] min-w-[78px] border-b border-[#2d62a3] px-1.5 py-2 text-center font-mono sm:w-[86px] sm:min-w-[86px] sm:px-2 ${
                        isLive ? "bg-emerald-800/90 text-emerald-100" : ""
                      }`}
                    >
                      <div className="inline-flex items-center justify-center gap-1">
                        {isLive && (
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
                        )}
                        {rd.label}
                      </div>
                      <div className="text-[9px] font-normal text-blue-200">
                        B{rd.board_start}–{rd.board_end}
                      </div>
                    </th>
                  );
                })}
                <th className="w-[88px] min-w-[88px] border-b border-l border-[#2d62a3] bg-[#0f335d] px-2.5 py-2 text-right sm:w-[98px] sm:min-w-[98px] sm:px-3">
                  Total / %
                </th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row, idx) => {
                const isEven = idx % 2 === 0;
                const rowSolidBg = isEven ? "bg-white" : "bg-[#f8fafc]";
                const dispNo =
                  useRr2Numbers && row.pair.rr2_pair_no
                    ? row.pair.rr2_pair_no
                    : row.pair.pair_no;
                return (
                  <tr key={row.pair.id} className={rowSolidBg}>
                    <td
                      onClick={() => onSelectPair(row.pair.pair_no)}
                      className={`sticky left-0 z-10 w-[142px] min-w-[142px] max-w-[142px] cursor-pointer border-r border-b border-slate-200 px-2 py-2 shadow-[3px_0_6px_-2px_rgba(15,23,42,0.12)] hover:bg-[#dceafc] sm:w-[235px] sm:min-w-[235px] sm:max-w-[235px] sm:px-3 ${rowSolidBg}`}
                      title={`#${dispNo} ${row.pair.player1} & ${row.pair.player2}`}
                    >
                      <div className="flex w-[124px] items-center gap-1.5 overflow-hidden sm:w-[210px] sm:gap-2">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#e9f1fb] font-mono text-[10px] font-bold text-[#16447a]">
                          {row.rank}
                        </span>
                        <div className="min-w-0 flex-1 overflow-hidden leading-tight">
                          <div className="truncate text-[11px] font-semibold text-slate-900 sm:text-xs">
                            <span className="font-mono font-bold text-[#16447a]">
                              #{dispNo}
                            </span>{" "}
                            {row.pair.player1}
                          </div>
                          <div className="truncate text-[10px] text-slate-500 sm:text-[11px]">
                            {row.pair.player2}
                          </div>
                        </div>
                      </div>
                    </td>

                    {visibleRounds.map((rd) => {
                      const res = row.roundMap[rd.round_no];
                      const opp = oppLookup.get(`${row.pair.id}:${rd.round_no}`);
                      const mp = res?.secondary_score;
                      const pct = res?.net_score;
                      const tone =
                        pct === undefined
                          ? "text-slate-300"
                          : pct >= 58
                            ? "bg-emerald-50 text-emerald-900"
                            : pct <= 42
                              ? "bg-rose-50 text-rose-800"
                              : "text-slate-800";

                      return (
                        <td
                          key={rd.id}
                          className={`border-r border-b border-slate-100 px-1.5 py-1.5 text-center font-mono whitespace-nowrap tabular-nums sm:px-2 ${tone}`}
                        >
                          {res ? (
                            <div>
                              <div className="font-bold">
                                {mp !== null && mp !== undefined
                                  ? `${mp}`
                                  : pct?.toFixed(1)}
                                <span className="ml-0.5 text-[10px] font-normal opacity-75">
                                  ({pct?.toFixed(0)}%)
                                </span>
                              </div>
                              {opp && (
                                <div className="text-[9px] text-slate-500">
                                  {opp.dir} v#{opp.oppNo}
                                </div>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}

                    <td className="border-b border-l border-slate-200 bg-[#edf4fc] px-2.5 py-2 text-right font-mono whitespace-nowrap tabular-nums sm:px-3">
                      <div className="font-extrabold text-[#102f54]">
                        {row.totalScore.toFixed(2)}%
                      </div>
                      <div className="text-[10px] text-slate-600">
                        {row.secondaryTotal} / {row.maxMp}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
