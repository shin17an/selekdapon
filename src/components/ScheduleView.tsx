"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Layers,
  Radio,
  Table2,
  X,
} from "lucide-react";
import { howellRoundRobin } from "@/lib/bridge";
import type { EventDashboardData, RoundRow } from "@/lib/types";

interface Props {
  data: EventDashboardData;
  isAdmin: boolean;
  onJumpToScoreRound: (roundId: number) => void;
}

export default function ScheduleView({
  data,
  isAdmin,
  onJumpToScoreRound,
}: Props) {
  const { event, pairs, rounds, scores } = data;
  const [selectedRound, setSelectedRound] = useState<RoundRow | null>(null);
  const [showBerger, setShowBerger] = useState(false);

  const groupedByDay = useMemo(() => {
    const order = ["Jumat", "Sabtu", "Minggu"];
    const map = new Map<string, RoundRow[]>();
    for (const r of rounds) {
      const list = map.get(r.day_name) ?? [];
      list.push(r);
      map.set(r.day_name, list);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [rounds]);

  const scoresCountByRound = useMemo(() => {
    const map = new Map<number, number>();
    for (const sc of scores) {
      map.set(sc.round_id, (map.get(sc.round_id) ?? 0) + 1);
    }
    return map;
  }, [scores]);

  const pairById = useMemo(() => {
    const m = new Map<number, (typeof pairs)[number]>();
    for (const p of pairs) m.set(p.id, p);
    return m;
  }, [pairs]);

  const pairByNo = useMemo(() => {
    const m = new Map<number, (typeof pairs)[number]>();
    for (const p of pairs) m.set(p.pair_no, p);
    return m;
  }, [pairs]);

  const pairByRr2No = useMemo(() => {
    const m = new Map<number, (typeof pairs)[number]>();
    for (const p of pairs) m.set(p.rr2_pair_no ?? p.pair_no, p);
    return m;
  }, [pairs]);

  const bergerSchedule = useMemo(() => {
    const activePairs = pairs.filter((p) => p.is_active);
    const rr1Nos = activePairs.map((p) => p.pair_no).sort((a, b) => a - b);
    const rr2Nos = activePairs
      .map((p) => p.rr2_pair_no ?? p.pair_no)
      .sort((a, b) => a - b);
    const rr1Only = howellRoundRobin(rr1Nos, false, 1);
    if (event.rr_count < 2) return rr1Only;
    // Generate RR2 Complete Howell pairings using RR2 pair numbers (1..N)
    const rr2Only = howellRoundRobin(rr2Nos, false, 2).map((r, idx) => ({
      ...r,
      rr: 2,
      overallRound: rr1Only.length + idx + 1,
    }));
    return [...rr1Only, ...rr2Only];
  }, [pairs, event.rr_count]);

  const selectedRoundScores = useMemo(() => {
    if (!selectedRound) return [];
    const list = scores
      .filter((s) => s.round_id === selectedRound.id)
      .map((s) => ({
        ...s,
        net: s.score + s.adjustment,
        pair: pairById.get(s.pair_id),
      }))
      .sort((a, b) =>
        event.higher_is_better ? b.net - a.net : a.net - b.net
      );
    return list;
  }, [selectedRound, scores, pairById, event.higher_is_better]);

  const selectedBergerRound = useMemo(() => {
    if (!selectedRound) return null;
    return (
      bergerSchedule.find((b) => b.overallRound === selectedRound.round_no) ??
      null
    );
  }, [selectedRound, bergerSchedule]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Rundown Jadwal — {event.name}
          </h2>
          <p className="text-xs text-slate-500">
            {event.rr_count} Round Robin • {event.rounds_per_rr} ronde per RR @{" "}
            {event.boards_per_round} papan • Total {rounds.length} ronde
          </p>
        </div>
        <button
          onClick={() => setShowBerger((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
            showBerger
              ? "border-emerald-600 bg-emerald-50 text-emerald-800"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Table2 className="h-4 w-4" />
          {showBerger ? "Sembunyikan Referensi Meja Howell" : "Lihat Referensi Meja (Howell 2 RR)"}
        </button>
      </div>

      {showBerger && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
          <p className="text-xs font-semibold text-emerald-900">
            Referensi Pertemuan Howell Movement ({pairs.filter((p) => p.is_active).length} Pasangan • 2 RR)
          </p>
          <p className="mt-0.5 text-xs text-emerald-800/80">
            Sesuai movement resmi Bridgemate / Jeff Smith PairsScorer. Klik ronde di bawah untuk melihat daftar meja NS vs EW secara lengkap.
          </p>
        </div>
      )}

      {/* Day cards */}
      <div className="grid gap-5 lg:grid-cols-3">
        {groupedByDay.map(([day, dayRounds]) => (
          <div
            key={day}
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-emerald-700" />
                <h3 className="font-bold text-slate-900">{day}</h3>
              </div>
              <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {dayRounds.length} ronde
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {dayRounds.map((rd) => {
                const count = scoresCountByRound.get(rd.id) ?? 0;
                const bergerRd = showBerger
                  ? bergerSchedule.find((b) => b.overallRound === rd.round_no)
                  : null;
                return (
                  <div
                    key={rd.id}
                    onClick={() => setSelectedRound(rd)}
                    className="cursor-pointer px-4 py-3 transition hover:bg-emerald-50/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-bold text-slate-700">
                          {rd.round_no}
                        </span>
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {rd.label}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          Papan {rd.board_start}–{rd.board_end}
                        </span>
                      </div>

                      {rd.status === "completed" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Selesai
                        </span>
                      ) : rd.status === "in_progress" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Radio className="h-3 w-3 animate-pulse" />
                          Live
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                          Jadwal
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="h-3 w-3" />
                        {rd.start_time} – {rd.end_time}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3 w-3" />
                        {count > 0 ? `${count} skor masuk` : "Belum ada skor"}
                      </span>
                    </div>

                    {bergerRd && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {bergerRd.matches.map((m) => (
                          <span
                            key={m.table}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                          >
                            M{m.table}: {m.ns}v{m.ew}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Round Detail Modal */}
      {selectedRound && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 backdrop-blur-xs sm:p-4"
          onClick={() => setSelectedRound(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-x-hidden overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-900">
                    Ronde #{selectedRound.round_no} • {selectedRound.label}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                    Papan {selectedRound.board_start}–{selectedRound.board_end}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900 sm:text-lg">
                  {selectedRound.day_name}, {selectedRound.start_time} –{" "}
                  {selectedRound.end_time}
                </h3>
                {selectedRound.source_format && (
                  <p className="text-xs text-slate-500">
                    Sumber data: {selectedRound.source_format}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {isAdmin && (
                  <button
                    onClick={() => {
                      const id = selectedRound.id;
                      setSelectedRound(null);
                      onJumpToScoreRound(id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 sm:px-3"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Input / Edit Skor</span>
                    <span className="sm:hidden">Edit</span>
                  </button>
                )}
                <button
                  onClick={() => setSelectedRound(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-5 p-4 sm:p-6">
              {/* Round Results */}
              <div className="min-w-0">
                <h4 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  Hasil Skor Ronde ({event.scoring_unit})
                </h4>
                {selectedRoundScores.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                    Belum ada skor yang diinput untuk ronde {selectedRound.label}.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px] text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 uppercase">
                          <tr>
                            <th className="w-9 px-2 py-2 text-center">#</th>
                            <th className="w-10 px-2 py-2 text-center">No</th>
                            <th className="px-2.5 py-2">Pasangan</th>
                            <th className="whitespace-nowrap px-2.5 py-2 text-right">
                              {event.scoring_unit}
                            </th>
                            {event.secondary_unit && (
                              <th className="whitespace-nowrap px-2.5 py-2 text-right">
                                {event.secondary_unit}
                              </th>
                            )}
                            <th className="hidden px-2.5 py-2 sm:table-cell">
                              Catatan
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedRoundScores.map((s, idx) => (
                            <tr key={s.id} className="hover:bg-slate-50">
                              <td className="px-2 py-2 text-center font-mono font-bold text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="px-2 py-2 text-center font-mono font-semibold text-slate-700">
                                {selectedRound.rr_number === 2 &&
                                s.pair?.rr2_pair_no
                                  ? s.pair.rr2_pair_no
                                  : (s.pair?.pair_no ?? "?")}
                              </td>
                              <td className="px-2.5 py-2 font-medium text-slate-900">
                                {s.pair
                                  ? `${s.pair.player1} & ${s.pair.player2}`
                                  : `Pair #${s.pair_id}`}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2 text-right font-mono font-bold text-emerald-900 tabular-nums">
                                {s.net.toFixed(2)}
                                {event.scoring_unit === "MP%" ? "%" : ""}
                              </td>
                              {event.secondary_unit && (
                                <td className="whitespace-nowrap px-2.5 py-2 text-right font-mono text-slate-600 tabular-nums">
                                  {s.secondary_score !== null
                                    ? s.secondary_score.toFixed(2)
                                    : "—"}
                                </td>
                              )}
                              <td className="hidden px-2.5 py-2 text-slate-500 sm:table-cell">
                                {s.note}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Howell Movement pairing reference */}
              {selectedBergerRound && (
                <div className="min-w-0">
                  <h4 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                    Referensi Pertemuan Meja (Howell Movement —{" "}
                    {selectedRound.rr_number === 2
                      ? "Nomor Pasangan RR2"
                      : "Nomor Pasangan RR1"}
                    )
                  </h4>
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    {selectedBergerRound.matches.map((m) => {
                      const activePairLookup =
                        selectedRound.rr_number === 2 ? pairByRr2No : pairByNo;
                      const pNs =
                        typeof m.ns === "number"
                          ? activePairLookup.get(m.ns)
                          : null;
                      const pEw =
                        typeof m.ew === "number"
                          ? activePairLookup.get(m.ew)
                          : null;
                      return (
                        <div
                          key={m.table}
                          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                        >
                          <div className="font-mono text-[11px] font-bold text-emerald-800">
                            Meja {m.table}
                          </div>
                          <div className="mt-1.5 space-y-1">
                            <div
                              className="flex min-w-0 items-center gap-1.5"
                              title={
                                pNs ? `NS #${m.ns} ${pNs.player1} & ${pNs.player2}` : ""
                              }
                            >
                              <span className="shrink-0 rounded bg-[#e9f1fb] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#16447a]">
                                NS #{m.ns}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-800">
                                {pNs ? `${pNs.player1} / ${pNs.player2}` : "BYE"}
                              </span>
                            </div>
                            <div
                              className="flex min-w-0 items-center gap-1.5"
                              title={
                                pEw ? `EW #${m.ew} ${pEw.player1} & ${pEw.player2}` : ""
                              }
                            >
                              <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                EW #{m.ew}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600">
                                {pEw ? `${pEw.player1} / ${pEw.player2}` : "BYE"}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
