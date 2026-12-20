"use client";

import React from "react";
import type { BoardDealRow, SeatKey, StrainKey } from "@/lib/types";

export function ContractDisplay({ contract }: { contract: string }) {
  const c = (contract || "").trim();
  if (!c) return <span className="text-slate-400">—</span>;
  if (/^PASS$/i.test(c)) {
    return (
      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
        PASS
      </span>
    );
  }
  if (/^(NP|NO\s*PLAY|NOT\s*PLAYED)$/i.test(c)) {
    return (
      <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
        NO PLAY
      </span>
    );
  }
  if (/^NP\s+/i.test(c)) {
    return (
      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
        {c}
      </span>
    );
  }

  // Match e.g. 3NT+2, 4S=, 6Hx-1, 2DXX=, 3C+1
  const m = c.match(/^([1-7])(NT|N|S|H|D|C)(.*)$/i);
  if (!m) {
    return <span className="font-mono font-semibold text-slate-800">{c}</span>;
  }

  const level = m[1];
  const rawStrain = m[2].toUpperCase();
  const suffix = m[3] || "";

  let symbol = rawStrain;
  let colorClass = "text-slate-900";
  if (rawStrain === "S") {
    symbol = "♠";
    colorClass = "text-slate-900";
  } else if (rawStrain === "H") {
    symbol = "♥";
    colorClass = "text-red-600";
  } else if (rawStrain === "D") {
    symbol = "♦";
    colorClass = "text-red-600";
  } else if (rawStrain === "C") {
    symbol = "♣";
    colorClass = "text-slate-900";
  } else {
    symbol = "NT";
    colorClass = "text-[#16447a]";
  }

  const isDown = suffix.includes("-");
  const isDbl = /x|\*/i.test(suffix);

  return (
    <span className="inline-flex items-baseline font-mono font-bold whitespace-nowrap">
      <span className="text-slate-900">{level}</span>
      <span className={`mx-0.5 ${colorClass}`}>{symbol}</span>
      {suffix && (
        <span
          className={`text-[11px] ${
            isDown
              ? "text-rose-600"
              : isDbl
                ? "text-amber-700"
                : "text-emerald-700"
          }`}
        >
          {suffix}
        </span>
      )}
    </span>
  );
}

export function VulBadge({
  vul,
  compact = false,
}: {
  vul: string;
  compact?: boolean;
}) {
  const v = (vul || "None").trim();
  const styles: Record<string, string> = {
    None: "bg-slate-100 text-slate-600 border-slate-200",
    "-": "bg-slate-100 text-slate-600 border-slate-200",
    NS: "bg-red-50 text-red-700 border-red-200",
    EW: "bg-amber-50 text-amber-800 border-amber-200",
    Both: "bg-red-600 text-white border-red-700",
    All: "bg-red-600 text-white border-red-700",
  };
  const label = v === "Both" ? "All" : v === "None" ? "None" : v;
  return (
    <span
      className={`inline-block rounded border font-mono font-bold ${
        compact ? "px-1 py-0 text-[10px]" : "px-1.5 py-0.5 text-[11px]"
      } ${styles[v] ?? styles.None}`}
    >
      {label}
    </span>
  );
}

function SeatHandBlock({
  seatLabel,
  spades,
  hearts,
  diamonds,
  clubs,
  hcp,
  isDealer,
}: {
  seatLabel: string;
  spades: string;
  hearts: string;
  diamonds: string;
  clubs: string;
  hcp: number;
  isDealer: boolean;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200/90 bg-white px-2 py-1.5 shadow-2xs sm:px-3 sm:py-2">
      <div className="mb-1 flex items-center justify-between gap-1 border-b border-slate-100 pb-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-[#16447a] uppercase sm:text-[11px]">
          {seatLabel}
          {isDealer && (
            <span className="rounded bg-amber-100 px-1 py-0 text-[8px] font-extrabold text-amber-800 sm:text-[9px]">
              DLR
            </span>
          )}
        </span>
        <span className="shrink-0 font-mono text-[9px] font-semibold text-slate-500 sm:text-[10px]">
          {hcp}
        </span>
      </div>
      <div className="space-y-0.5 font-mono text-[11px] leading-snug tracking-tight sm:text-[13px] sm:tracking-wide">
        <div className="flex items-center gap-1 sm:gap-1.5">
          <span className="w-3 shrink-0 text-center text-slate-900 sm:w-3.5">♠</span>
          <span className="truncate font-semibold text-slate-900">{spades || "—"}</span>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5">
          <span className="w-3 shrink-0 text-center text-red-600 sm:w-3.5">♥</span>
          <span className="truncate font-semibold text-slate-900">{hearts || "—"}</span>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5">
          <span className="w-3 shrink-0 text-center text-red-600 sm:w-3.5">♦</span>
          <span className="truncate font-semibold text-slate-900">
            {diamonds || "—"}
          </span>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5">
          <span className="w-3 shrink-0 text-center text-slate-900 sm:w-3.5">♣</span>
          <span className="truncate font-semibold text-slate-900">{clubs || "—"}</span>
        </div>
      </div>
    </div>
  );
}

const DD_STRAINS: { key: StrainKey; label: string; red?: boolean }[] = [
  { key: "NT", label: "NT" },
  { key: "S", label: "♠" },
  { key: "H", label: "♥", red: true },
  { key: "D", label: "♦", red: true },
  { key: "C", label: "♣" },
];

const DD_SEATS: SeatKey[] = ["N", "S", "E", "W"];

export function HandDiagramCard({ deal }: { deal: BoardDealRow }) {
  const nsVul = deal.vulnerability === "NS" || deal.vulnerability === "Both";
  const ewVul = deal.vulnerability === "EW" || deal.vulnerability === "Both";

  return (
    <div className="overflow-hidden rounded-lg border border-[#c9d7e8] bg-white shadow-2xs">
      {/* CCBA-style blue panel bar */}
      <div className="flex items-center justify-between border-b border-[#c9d7e8] bg-[#e9f1fb] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-[#16447a] px-2 py-0.5 font-mono text-xs font-bold text-white">
            Board {deal.board_no}
          </span>
          <span className="text-xs font-semibold text-slate-700">
            Dealer: <strong className="font-mono text-[#16447a]">{deal.dealer}</strong>
          </span>
          <VulBadge vul={deal.vulnerability} compact />
        </div>
        <span className="font-mono text-[11px] font-semibold text-slate-500">
          HCP {deal.hcp_n}/{deal.hcp_e}/{deal.hcp_s}/{deal.hcp_w}
        </span>
      </div>

      {/* 4-Compass Hand Diagram */}
      <div className="bg-[#f7fafd] p-2 sm:p-3">
        <div className="grid grid-cols-3 items-center gap-1.5 sm:gap-2">
          {/* Top Row: North */}
          <div />
          <SeatHandBlock
            seatLabel="North"
            spades={deal.north_s}
            hearts={deal.north_h}
            diamonds={deal.north_d}
            clubs={deal.north_c}
            hcp={deal.hcp_n}
            isDealer={deal.dealer === "N"}
          />
          <div />

          {/* Middle Row: West | Compass | East */}
          <SeatHandBlock
            seatLabel="West"
            spades={deal.west_s}
            hearts={deal.west_h}
            diamonds={deal.west_d}
            clubs={deal.west_c}
            hcp={deal.hcp_w}
            isDealer={deal.dealer === "W"}
          />

          {/* Center Vulnerability Compass Table */}
          <div className="flex items-center justify-center">
            <div className="relative flex h-20 w-20 flex-col items-center justify-center rounded-lg border-2 border-[#16447a]/30 bg-[#14532d] text-white shadow-inner sm:h-24 sm:w-24">
              {/* North bar */}
              <div
                className={`absolute top-0 right-2 left-2 flex h-4 items-center justify-center rounded-b text-[9px] font-bold ${
                  nsVul ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-950"
                }`}
              >
                N
              </div>
              {/* South bar */}
              <div
                className={`absolute right-2 bottom-0 left-2 flex h-4 items-center justify-center rounded-t text-[9px] font-bold ${
                  nsVul ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-950"
                }`}
              >
                S
              </div>
              {/* West bar */}
              <div
                className={`absolute top-2 bottom-2 left-0 flex w-4 items-center justify-center rounded-r text-[9px] font-bold ${
                  ewVul ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-950"
                }`}
              >
                W
              </div>
              {/* East bar */}
              <div
                className={`absolute top-2 right-0 bottom-2 flex w-4 items-center justify-center rounded-l text-[9px] font-bold ${
                  ewVul ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-950"
                }`}
              >
                E
              </div>
              <div className="font-mono text-lg font-extrabold leading-none">
                {deal.board_no}
              </div>
              <div className="mt-0.5 text-[9px] font-semibold text-emerald-200">
                {deal.dealer}/{deal.vulnerability === "None" ? "-" : deal.vulnerability === "Both" ? "All" : deal.vulnerability}
              </div>
            </div>
          </div>

          <SeatHandBlock
            seatLabel="East"
            spades={deal.east_s}
            hearts={deal.east_h}
            diamonds={deal.east_d}
            clubs={deal.east_c}
            hcp={deal.hcp_e}
            isDealer={deal.dealer === "E"}
          />

          {/* Bottom Row: South */}
          <div />
          <SeatHandBlock
            seatLabel="South"
            spades={deal.south_s}
            hearts={deal.south_h}
            diamonds={deal.south_d}
            clubs={deal.south_c}
            hcp={deal.hcp_s}
            isDealer={deal.dealer === "S"}
          />
          <div />
        </div>
      </div>

      {/* Double Dummy Makeables & Optimum Par */}
      <div className="border-t border-[#c9d7e8] bg-white px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-wide text-slate-600 uppercase">
            Double Dummy Makeable Contracts
          </span>
          {deal.opt_result && (
            <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
              Opt: {deal.opt_result}
            </span>
          )}
        </div>

        <table className="mt-2 w-full border-collapse text-center font-mono text-xs">
          <thead>
            <tr className="border-y border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              <th className="py-1 text-left pl-2">Seat</th>
              {DD_STRAINS.map((st) => (
                <th
                  key={st.key}
                  className={`py-1 font-bold ${st.red ? "text-red-600" : "text-slate-900"}`}
                >
                  {st.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {DD_SEATS.map((seat) => {
              const row = deal.dd_makeables?.[seat] ?? {};
              return (
                <tr key={seat} className="hover:bg-blue-50/40">
                  <td className="py-1 pl-2 text-left font-bold text-[#16447a]">
                    {seat}
                  </td>
                  {DD_STRAINS.map((st) => {
                    const val = row[st.key];
                    return (
                      <td
                        key={st.key}
                        className={`py-1 tabular-nums ${
                          val && val >= 4
                            ? "font-bold text-emerald-700"
                            : val
                              ? "font-semibold text-slate-800"
                              : "text-slate-300"
                        }`}
                      >
                        {val ?? "–"}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
