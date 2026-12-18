"use client";

import React, { useMemo, useState } from "react";
import type { EventDashboardData } from "@/lib/types";

interface Props {
  data: EventDashboardData;
}

export default function MatrixView({ data }: Props) {
  const { event, rounds, standings } = data;
  const [filterRr, setFilterRr] = useState<"all" | 1 | 2>(1);

  const visibleRounds = useMemo(() => {
    if (filterRr === "all") return rounds;
    return rounds.filter((r) => r.rr_number === filterRr);
  }, [rounds, filterRr]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Matriks Skor per Ronde ({event.scoring_unit})
          </h2>
          <p className="text-xs text-slate-500">
            Rekap lengkap skor setiap pasangan dari Ronde 1 hingga Ronde{" "}
            {rounds.length}
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          {(
            [
              { id: 1, label: "Round Robin 1" },
              { id: 2, label: "Round Robin 2" },
              { id: "all", label: "Semua Ronde" },
            ] as const
          ).map((tab) => (
            <button
              key={String(tab.id)}
              onClick={() => setFilterRr(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filterRr === tab.id
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                <th className="sticky left-0 z-20 min-w-52 border-r border-slate-200 bg-slate-50 px-3 py-3 text-left">
                  Rank • Pasangan
                </th>
                {visibleRounds.map((rd) => (
                  <th
                    key={rd.id}
                    className="min-w-16 px-2 py-3 text-center font-mono"
                    title={`${rd.day_name} ${rd.start_time}-${rd.end_time} (Papan ${rd.board_start}-${rd.board_end})`}
                  >
                    <div>{rd.label}</div>
                    <div className="text-[10px] font-normal text-slate-400">
                      B{rd.board_start}-{rd.board_end}
                    </div>
                  </th>
                ))}
                <th className="min-w-20 border-l border-slate-200 bg-emerald-50/80 px-3 py-3 text-right font-bold text-emerald-950">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {standings.map((row) => (
                <tr key={row.pair.id} className="hover:bg-emerald-50/30">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                          row.isQualifying
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {row.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">
                          #{row.pair.pair_no} {row.pair.player1} /{" "}
                          {row.pair.player2}
                        </div>
                      </div>
                    </div>
                  </td>

                  {visibleRounds.map((rd) => {
                    const res = row.roundMap[rd.round_no];
                    const val = res?.net_score;
                    let cellTone = "text-slate-700";
                    if (val !== undefined) {
                      if (event.scoring_unit === "VP") {
                        cellTone =
                          val >= 14
                            ? "bg-emerald-50/70 font-semibold text-emerald-800"
                            : val <= 6
                              ? "bg-rose-50/60 text-rose-700"
                              : "text-slate-700";
                      } else if (
                        event.scoring_unit === "IMP" ||
                        event.scoring_unit === "Cross-IMP"
                      ) {
                        cellTone =
                          val > 0
                            ? "bg-emerald-50/60 font-semibold text-emerald-800"
                            : val < 0
                              ? "bg-rose-50/50 text-rose-700"
                              : "text-slate-600";
                      } else if (event.scoring_unit === "MP%") {
                        cellTone =
                          val >= 55
                            ? "bg-emerald-50/70 font-semibold text-emerald-800"
                            : val <= 45
                              ? "bg-rose-50/50 text-rose-700"
                              : "text-slate-700";
                      }
                    }

                    return (
                      <td
                        key={rd.id}
                        className={`px-2 py-2.5 text-center font-mono tabular-nums ${cellTone}`}
                      >
                        {val !== undefined ? val.toFixed(2) : "—"}
                      </td>
                    );
                  })}

                  <td className="border-l border-slate-200 bg-emerald-50/40 px-3 py-2.5 text-right font-mono font-bold text-emerald-950 tabular-nums">
                    {row.totalScore.toFixed(2)}
                    {event.scoring_unit === "MP%" ? "%" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
