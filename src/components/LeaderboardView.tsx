"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Award,
  Download,
  Minus,
  Printer,
  Search,
  Trophy,
  X,
} from "lucide-react";
import type { EventDashboardData, StandingRow } from "@/lib/types";

interface Props {
  data: EventDashboardData;
}

function formatScore(val: number, unit: string): string {
  const formatted = val.toFixed(2);
  return unit === "MP%" ? `${formatted}%` : formatted;
}

export default function LeaderboardView({ data }: Props) {
  const [search, setSearch] = useState("");
  const [selectedRow, setSelectedRow] = useState<StandingRow | null>(null);

  const { event, rounds, standings } = data;

  const completedRounds = useMemo(
    () => rounds.filter((r) => r.status === "completed").length,
    [rounds]
  );
  const inProgressRound = useMemo(
    () => rounds.find((r) => r.status === "in_progress"),
    [rounds]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return standings;
    return standings.filter((s) => {
      const text = `${s.pair.pair_no} ${s.pair.player1} ${s.pair.player2} ${s.pair.club}`.toLowerCase();
      return text.includes(q);
    });
  }, [standings, search]);

  const leader = standings[0];
  const boardsPlayed = completedRounds * event.boards_per_round;
  const totalBoards = rounds.length * event.boards_per_round;

  const handleExportCsv = () => {
    const headers = [
      "Rank",
      "No Pasangan",
      "Pemain 1",
      "Pemain 2",
      "Klub/Daerah",
      "Ronde",
      "RR1",
      "RR2",
      "Carryover",
      "Penalti",
      `Total (${event.scoring_unit})`,
      "Rata-rata",
      ...(event.secondary_unit ? [`Sekunder (${event.secondary_unit})`] : []),
    ];
    const rows = standings.map((s) => [
      s.rank,
      s.pair.pair_no,
      `"${s.pair.player1.replace(/"/g, '""')}"`,
      `"${s.pair.player2.replace(/"/g, '""')}"`,
      `"${s.pair.club.replace(/"/g, '""')}"`,
      s.roundsPlayed,
      s.rr1Total.toFixed(2),
      s.rr2Total.toFixed(2),
      s.pair.carryover.toFixed(2),
      s.pair.penalty.toFixed(2),
      s.totalScore.toFixed(2),
      s.averageScore.toFixed(2),
      ...(event.secondary_unit ? [s.secondaryTotal.toFixed(2)] : []),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `klasemen-${event.id}-seleksi-pon.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="print-card rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Progres Ronde
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="tabular-nums text-2xl font-bold text-slate-900">
              {completedRounds}
            </span>
            <span className="text-sm text-slate-500">/ {rounds.length} ronde</span>
          </div>
          <p className="mt-1 text-xs text-emerald-700">
            {inProgressRound
              ? `Berlangsung: ${inProgressRound.label}`
              : completedRounds === rounds.length
                ? "Semua ronde selesai"
                : `${boardsPlayed} / ${totalBoards} papan selesai`}
          </p>
        </div>

        <div className="print-card rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Pemimpin Klasemen
          </p>
          <div className="mt-1 truncate text-base font-bold text-slate-900">
            {leader && leader.roundsPlayed > 0
              ? `#${leader.pair.pair_no} ${leader.pair.player1}`
              : "Belum ada skor"}
          </div>
          <p className="mt-1 truncate text-xs text-slate-500">
            {leader && leader.roundsPlayed > 0
              ? `${leader.pair.player2} • ${formatScore(leader.totalScore, event.scoring_unit)} ${event.scoring_unit}`
              : "Menunggu input ronde pertama"}
          </p>
        </div>

        <div className="print-card rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Sistem Skoring
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-800">
              {event.scoring_unit}
            </span>
            {event.secondary_unit && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                Tie: {event.secondary_unit}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {event.rr_count} RR × {event.rounds_per_rr} ronde @{" "}
            {event.boards_per_round} papan
          </p>
        </div>

        <div className="print-card rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Peserta & Kuota Lolos
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="tabular-nums text-2xl font-bold text-slate-900">
              {standings.length}
            </span>
            <span className="text-sm text-slate-500">pasangan</span>
          </div>
          <p className="mt-1 text-xs text-amber-700">
            {event.qualify_count > 0
              ? `Zona Lolos: Top ${event.qualify_count} Pasangan`
              : "Tanpa batas zona lolos"}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor pasangan, nama pemain, atau klub..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 shadow-xs outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            Cetak
          </button>
        </div>
      </div>

      {/* Standings Table */}
      <div className="print-card overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                <th className="w-16 px-4 py-3.5 text-center">Rank</th>
                <th className="w-16 px-3 py-3.5 text-center">No</th>
                <th className="px-4 py-3.5">Pasangan</th>
                <th className="hidden px-3 py-3.5 text-center md:table-cell">
                  Ronde
                </th>
                <th className="hidden px-3 py-3.5 text-right sm:table-cell">
                  RR 1
                </th>
                <th className="hidden px-3 py-3.5 text-right sm:table-cell">
                  RR 2
                </th>
                <th className="hidden px-3 py-3.5 text-right lg:table-cell">
                  C/O & Pen
                </th>
                <th className="px-4 py-3.5 text-right text-emerald-900">
                  {event.scoring_unit === "MP%"
                    ? "Rata-rata %"
                    : `Total ${event.scoring_unit}`}
                </th>
                <th className="hidden px-3 py-3.5 text-right md:table-cell">
                  Avg/Rd
                </th>
                {event.secondary_unit && (
                  <th className="hidden px-4 py-3.5 text-right lg:table-cell">
                    {event.secondary_unit}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((row) => {
                const netCoPen = row.pair.carryover - row.pair.penalty;
                return (
                  <tr
                    key={row.pair.id}
                    onClick={() => setSelectedRow(row)}
                    className={`cursor-pointer transition hover:bg-emerald-50/50 ${
                      row.isQualifying
                        ? "bg-emerald-50/25"
                        : "bg-white"
                    }`}
                  >
                    <td className="px-4 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                            row.rank === 1
                              ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300"
                              : row.rank === 2
                                ? "bg-slate-200 text-slate-800 ring-1 ring-slate-300"
                                : row.rank === 3
                                  ? "bg-orange-100 text-orange-800 ring-1 ring-orange-300"
                                  : row.isQualifying
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {row.rank}
                        </span>
                        {row.rankDelta !== null && row.rankDelta !== 0 && (
                          <span
                            title={`Sebelumnya Rank #${row.prevRank}`}
                            className={`inline-flex items-center text-[11px] font-semibold tabular-nums ${
                              row.rankDelta > 0
                                ? "text-emerald-600"
                                : "text-rose-600"
                            }`}
                          >
                            {row.rankDelta > 0 ? (
                              <ArrowUp className="h-3 w-3" />
                            ) : (
                              <ArrowDown className="h-3 w-3" />
                            )}
                            {Math.abs(row.rankDelta)}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-3.5 text-center">
                      <span className="inline-flex min-w-8 items-center justify-center rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-700">
                        {row.pair.pair_no}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {row.pair.player1} &amp; {row.pair.player2}
                        </span>
                        {row.isQualifying && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            <Award className="h-3 w-3" />
                            Lolos
                          </span>
                        )}
                      </div>
                      {row.pair.club && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {row.pair.club}
                        </p>
                      )}
                    </td>

                    <td className="hidden px-3 py-3.5 text-center font-mono text-xs text-slate-600 md:table-cell">
                      {row.roundsPlayed}
                    </td>

                    <td className="hidden px-3 py-3.5 text-right font-mono text-sm text-slate-600 tabular-nums sm:table-cell">
                      {row.rr1Total.toFixed(2)}
                    </td>

                    <td className="hidden px-3 py-3.5 text-right font-mono text-sm text-slate-600 tabular-nums sm:table-cell">
                      {row.rr2Total.toFixed(2)}
                    </td>

                    <td className="hidden px-3 py-3.5 text-right font-mono text-xs tabular-nums lg:table-cell">
                      {netCoPen === 0 ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        <span
                          className={
                            netCoPen > 0 ? "text-emerald-700" : "text-rose-600"
                          }
                        >
                          {netCoPen > 0 ? "+" : ""}
                          {netCoPen.toFixed(2)}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <span className="font-mono text-base font-bold text-emerald-950 tabular-nums">
                        {formatScore(row.totalScore, event.scoring_unit)}
                      </span>
                    </td>

                    <td className="hidden px-3 py-3.5 text-right font-mono text-xs text-slate-500 tabular-nums md:table-cell">
                      {row.roundsPlayed > 0
                        ? formatScore(row.averageScore, event.scoring_unit)
                        : "—"}
                    </td>

                    {event.secondary_unit && (
                      <td className="hidden px-4 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums lg:table-cell">
                        {row.secondaryTotal.toFixed(2)}
                      </td>
                    )}
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Tidak ada pasangan yang cocok dengan pencarian &ldquo;{search}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-500">
          <span>
            Klik baris pasangan untuk melihat rincian skor per ronde &amp; grafik performa.
          </span>
          {event.qualify_count > 0 && (
            <span className="inline-flex items-center gap-1.5 text-emerald-800">
              <Trophy className="h-3.5 w-3.5" />
              Highlight hijau menandakan Top {event.qualify_count} Zona Lolos PON
            </span>
          )}
        </div>
      </div>

      {/* Pair Detail Scorecard Modal */}
      {selectedRow && (
        <PairDetailModal
          row={selectedRow}
          data={data}
          onClose={() => setSelectedRow(null)}
        />
      )}
    </div>
  );
}

function PairDetailModal({
  row,
  data,
  onClose,
}: {
  row: StandingRow;
  data: EventDashboardData;
  onClose: () => void;
}) {
  const { event, rounds } = data;
  const playedPoints = rounds
    .map((rd) => ({ rd, res: row.roundMap[rd.round_no] }))
    .filter((x) => x.res !== undefined);

  // Build SVG sparkline points
  const chartWidth = 520;
  const chartHeight = 110;
  const values = playedPoints.map((p) => p.res.net_score);
  const minVal = values.length ? Math.min(...values, 0) : 0;
  const maxVal = values.length ? Math.max(...values, 20) : 20;
  const span = Math.max(maxVal - minVal, 1);

  const svgPoints = playedPoints
    .map((p, idx) => {
      const x =
        playedPoints.length === 1
          ? chartWidth / 2
          : 16 + (idx / (playedPoints.length - 1)) * (chartWidth - 32);
      const y =
        chartHeight -
        18 -
        ((p.res.net_score - minVal) / span) * (chartHeight - 36);
      return { x, y, label: p.rd.label, val: p.res.net_score };
    });

  const polyline = svgPoints.map((pt) => `${pt.x},${pt.y}`).join(" ");

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-900">
                Rank #{row.rank} • Pasangan #{row.pair.pair_no}
              </span>
              {row.isQualifying && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  Zona Lolos
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-lg font-bold text-slate-900">
              {row.pair.player1} &amp; {row.pair.player2}
            </h3>
            {row.pair.club && (
              <p className="text-xs text-slate-500">{row.pair.club}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-[11px] font-medium text-emerald-700 uppercase">
                Total {event.scoring_unit}
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold text-emerald-950 tabular-nums">
                {formatScore(row.totalScore, event.scoring_unit)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                RR 1 / RR 2
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-800 tabular-nums">
                {row.rr1Total.toFixed(2)} / {row.rr2Total.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                Rata-rata / Ronde
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-slate-800 tabular-nums">
                {row.roundsPlayed > 0
                  ? formatScore(row.averageScore, event.scoring_unit)
                  : "—"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                Carryover / Penalti
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-800 tabular-nums">
                +{row.pair.carryover.toFixed(2)} / -{row.pair.penalty.toFixed(2)}
              </p>
            </div>
          </div>

          {/* Trend Sparkline */}
          {svgPoints.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="mb-2 text-xs font-semibold text-slate-600">
                Grafik Skor per Ronde ({event.scoring_unit})
              </p>
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="h-28 w-full overflow-visible"
              >
                <polyline
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polyline}
                />
                {svgPoints.map((pt, i) => (
                  <g key={i}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4"
                      fill="#065f46"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <title>
                      {pt.label}: {pt.val.toFixed(2)}
                    </title>
                  </g>
                ))}
              </svg>
            </div>
          )}

          {/* Per-round Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Ronde</th>
                  <th className="px-3 py-2.5">Hari &amp; Jam</th>
                  <th className="px-3 py-2.5">Papan</th>
                  <th className="px-3 py-2.5 text-right">
                    Skor ({event.scoring_unit})
                  </th>
                  {event.secondary_unit && (
                    <th className="px-3 py-2.5 text-right">
                      {event.secondary_unit}
                    </th>
                  )}
                  <th className="px-3 py-2.5">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rounds.map((rd) => {
                  const res = row.roundMap[rd.round_no];
                  return (
                    <tr key={rd.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono font-semibold text-slate-800">
                        {rd.label}
                      </td>
                      <td className="px-3 py-2 text-slate-500">
                        {rd.day_name}, {rd.start_time}–{rd.end_time}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-600">
                        {rd.board_start}–{rd.board_end}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                        {res ? (
                          <span className="text-emerald-900">
                            {formatScore(res.net_score, event.scoring_unit)}
                          </span>
                        ) : (
                          <Minus className="ml-auto h-3.5 w-3.5 text-slate-300" />
                        )}
                      </td>
                      {event.secondary_unit && (
                        <td className="px-3 py-2 text-right font-mono text-slate-600 tabular-nums">
                          {res?.secondary_score !== null &&
                          res?.secondary_score !== undefined
                            ? res.secondary_score.toFixed(2)
                            : "—"}
                        </td>
                      )}
                      <td className="px-3 py-2 text-slate-500">
                        {res?.note || ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
