import {
  isPureNoPlayContract,
  parseCompactContractScore,
  roundHalfUp,
} from "@/lib/bridge";
import { getAdminSupabase, toNum } from "@/lib/db";
import type { EventId } from "@/lib/types";

export interface BoardResultDbRow {
  id: number;
  event_id: EventId;
  round_id: number | null;
  day_no: number;
  board_no: number;
  ns_pair_id: number;
  ew_pair_id: number;
  contract: string;
  declarer: string;
  lead_card: string;
  ns_score: number;
  mp_ns: number;
  mp_ew: number;
  pct_ns: number;
  pct_ew: number;
  neuberg_top: number;
}

/**
 * Recompute WBF 2-1-0 Matchpoints (with Neuberg adjustment when partial or when
 * any table has Pure No Play / TD Adjustment) for ALL tables on a board, then
 * recalculate round_scores for the affected round while preserving manual TD adjustments.
 */
export async function recalculateBoardAndRound(params: {
  eventId: EventId;
  dayNo: number;
  boardNo: number;
  roundId: number | null;
  manualMpOverride?: { resultId: number; mpNs: number; mpEw: number } | null;
}) {
  const { eventId, dayNo, boardNo, roundId, manualMpOverride } = params;
  const supabase = await getAdminSupabase();

  const [evRes, pairsRes, boardRowsRes] = await Promise.all([
    supabase.from("events").select("*").eq("id", eventId).single(),
    supabase
      .from("pairs")
      .select("id, is_active")
      .eq("event_id", eventId),
    supabase
      .from("board_results")
      .select("*")
      .eq("event_id", eventId)
      .eq("day_no", dayNo)
      .eq("board_no", boardNo),
  ]);

  if (evRes.error || !evRes.data) {
    throw new Error(evRes.error?.message ?? "Event tidak ditemukan");
  }
  if (pairsRes.error) throw new Error(pairsRes.error.message);
  if (boardRowsRes.error) throw new Error(boardRowsRes.error.message);

  const boardsPerRound = toNum(evRes.data.boards_per_round, 6);
  const neubergTop = toNum(evRes.data.neuberg_top, 10);
  const activePairs = (pairsRes.data ?? []).filter((p) => p.is_active);
  const expectedTables = Math.max(1, Math.floor(activePairs.length / 2));
  const topMp = neubergTop > 0 ? neubergTop : (expectedTables - 1) * 2;

  const boardRows = (boardRowsRes.data ?? []) as BoardResultDbRow[];

  // Identify Pure No Play rows, Artificial/Fixed Adjusted rows, vs normally played rows
  const parsedEntries = boardRows.map((row) => {
    const isPureNoPlay = isPureNoPlayContract(row.contract);
    const parsed = parseCompactContractScore(
      row.board_no,
      row.contract,
      row.declarer
    );
    const upperContract = String(row.contract ?? "").trim().toUpperCase();
    const isFixedAdjLabel =
      !isPureNoPlay &&
      (upperContract === "ADJ" ||
        upperContract.startsWith("ADJ ") ||
        upperContract.startsWith("PEN"));
    const isManualOverride =
      manualMpOverride && manualMpOverride.resultId === toNum(row.id);
    return {
      row,
      isPureNoPlay,
      adjusted: parsed.adjusted,
      isFixedAdjLabel,
      isManualOverride,
    };
  });

  const pureNpCount = parsedEntries.filter((e) => e.isPureNoPlay).length;
  const effectiveTables = Math.max(1, expectedTables - pureNpCount);
  // Jeff Smith PairsScorer "Simple MP" mode:
  // - Pure No Play (NP) removes table(s) from the board, dropping Top to (effectiveTables - 1) * 2 (e.g. 5->4 => Top 6).
  // - Artificial TD Adjustments (e.g. 40%/40%) keep Top at (effectiveTables - 1) * 2 (e.g. Top 8) and award
  //   each normally played table +1 MP (tie / half-point) for every non-played adjusted table (unplayedFactor = effectiveTables - nPlayed).
  const boardTop =
    pureNpCount > 0 && effectiveTables >= 2
      ? (effectiveTables - 1) * 2
      : topMp;

  const played = parsedEntries.filter(
    (e) =>
      !e.isPureNoPlay &&
      !e.adjusted &&
      !e.isFixedAdjLabel &&
      !e.isManualOverride
  );
  const nPlayed = played.length;
  const tieBonus = Math.max(0, effectiveTables - nPlayed);

  const updatedBoardRows = parsedEntries.map((entry) => {
    let mpNs = 0;
    let mpEw = 0;

    if (entry.isPureNoPlay) {
      mpNs = 0;
      mpEw = 0;
    } else if (entry.isManualOverride && manualMpOverride) {
      mpNs = roundHalfUp(manualMpOverride.mpNs, 2);
      mpEw = roundHalfUp(manualMpOverride.mpEw, 2);
    } else if (entry.isFixedAdjLabel) {
      // Preserve previously saved fixed TD MP adjustment when another table on this board is edited
      mpNs = roundHalfUp(toNum(entry.row.mp_ns, boardTop / 2), 2);
      mpEw = roundHalfUp(toNum(entry.row.mp_ew, boardTop / 2), 2);
    } else if (entry.adjusted) {
      mpNs = roundHalfUp((entry.adjusted.nsPct / 100) * boardTop, 2);
      mpEw = roundHalfUp((entry.adjusted.ewPct / 100) * boardTop, 2);
    } else {
      let rawMp = 0;
      for (const other of played) {
        if (other === entry) continue;
        if (entry.row.ns_score > other.row.ns_score) rawMp += 2;
        else if (entry.row.ns_score === other.row.ns_score) rawMp += 1;
      }
      mpNs = roundHalfUp(rawMp + tieBonus, 2);
      mpEw = roundHalfUp(boardTop - mpNs, 2);
    }

    const pctNs = entry.isPureNoPlay
      ? 0
      : boardTop > 0
        ? roundHalfUp((mpNs / boardTop) * 100, 2)
        : 50;
    const pctEw = entry.isPureNoPlay
      ? 0
      : boardTop > 0
        ? roundHalfUp((mpEw / boardTop) * 100, 2)
        : 50;

    return {
      id: toNum(entry.row.id),
      mp_ns: mpNs,
      mp_ew: mpEw,
      pct_ns: pctNs,
      pct_ew: pctEw,
      neuberg_top: boardTop,
    };
  });

  await Promise.all(
    updatedBoardRows.map(async (u) => {
      const upd = await supabase
        .from("board_results")
        .update({
          mp_ns: u.mp_ns,
          mp_ew: u.mp_ew,
          pct_ns: u.pct_ns,
          pct_ew: u.pct_ew,
          neuberg_top: u.neuberg_top,
        })
        .eq("id", u.id);
      if (upd.error) throw new Error(upd.error.message);
    })
  );

  // Recalculate round_scores for this round so Ranking & Scorecard stay 100% in sync
  if (roundId && roundId > 0) {
    const [roundRes, roundBrRes, exRsRes] = await Promise.all([
      supabase
        .from("rounds")
        .select("id, status, label")
        .eq("id", roundId)
        .maybeSingle(),
      supabase
        .from("board_results")
        .select("contract, ns_pair_id, ew_pair_id, mp_ns, mp_ew, neuberg_top")
        .eq("round_id", roundId),
      supabase
        .from("round_scores")
        .select("id, pair_id, adjustment")
        .eq("round_id", roundId),
    ]);

    if (roundBrRes.error) throw new Error(roundBrRes.error.message);
    if (exRsRes.error) throw new Error(exRsRes.error.message);

    const existingAdj = new Map<number, number>();
    for (const row of exRsRes.data ?? []) {
      existingAdj.set(toNum(row.pair_id), toNum(row.adjustment, 0));
    }

    const pairAcc = new Map<
      number,
      { mp: number; maxMp: number; boards: number; npCount: number }
    >();
    for (const br of roundBrRes.data ?? []) {
      const nsId = toNum(br.ns_pair_id);
      const ewId = toNum(br.ew_pair_id);
      const pureNp = isPureNoPlayContract(br.contract);
      const brTop = toNum(br.neuberg_top, topMp);

      const ns = pairAcc.get(nsId) ?? { mp: 0, maxMp: 0, boards: 0, npCount: 0 };
      const ew = pairAcc.get(ewId) ?? { mp: 0, maxMp: 0, boards: 0, npCount: 0 };
      if (pureNp) {
        ns.npCount += 1;
        ew.npCount += 1;
      } else {
        ns.mp += toNum(br.mp_ns, 0);
        ns.maxMp += brTop;
        ns.boards += 1;
        ew.mp += toNum(br.mp_ew, 0);
        ew.maxMp += brTop;
        ew.boards += 1;
      }
      pairAcc.set(nsId, ns);
      pairAcc.set(ewId, ew);
    }

    const nowIso = new Date().toISOString();
    const isComplete =
      roundRes.data?.status === "completed" ||
      (roundBrRes.data?.length ?? 0) >= expectedTables * boardsPerRound;

    const entries = Array.from(pairAcc.entries()).map(([pairId, acc]) => {
      const totalMp = roundHalfUp(acc.mp, 2);
      const pairMax = roundHalfUp(acc.maxMp, 2);
      const pctScore =
        pairMax > 0 ? roundHalfUp((totalMp / pairMax) * 100, 2) : 0;
      return {
        pairId,
        boardsPlayed: acc.boards,
        npCount: acc.npCount,
        totalMp,
        maxMp: pairMax,
        pctScore,
      };
    });

    const sorted = [...entries].sort(
      (a, b) => b.pctScore - a.pctScore || b.totalMp - a.totalMp || a.pairId - b.pairId
    );
    const rankMap = new Map<number, number>();
    sorted.forEach((p, idx) => {
      const prev = idx > 0 ? sorted[idx - 1] : null;
      rankMap.set(
        p.pairId,
        prev && Math.abs(prev.pctScore - p.pctScore) < 1e-6
          ? rankMap.get(prev.pairId)!
          : idx + 1
      );
    });

    const activePairIds = new Set(entries.map((e) => e.pairId));
    const staleRsIds = (exRsRes.data ?? [])
      .filter((r) => !activePairIds.has(toNum(r.pair_id)))
      .map((r) => toNum(r.id));

    if (staleRsIds.length > 0) {
      await supabase.from("round_scores").delete().in("id", staleRsIds);
    }

    if (entries.length > 0) {
      const rsRows = entries.map((e) => {
        const npNote = e.npCount > 0 ? `${e.npCount} NP` : "";
        const liveNote = isComplete
          ? npNote
          : `LIVE (${e.boardsPlayed}/${boardsPerRound} bd${npNote ? ` • ${npNote}` : ""})`;
        return {
          round_id: roundId,
          pair_id: e.pairId,
          score: e.pctScore,
          secondary_score: e.totalMp,
          boards_played: e.boardsPlayed,
          max_mp: e.maxMp,
          adjustment: existingAdj.get(e.pairId) ?? 0,
          rank_in_round: rankMap.get(e.pairId) ?? 1,
          note: liveNote,
          updated_at: nowIso,
        };
      });
      const upRs = await supabase
        .from("round_scores")
        .upsert(rsRows, { onConflict: "round_id,pair_id" });
      if (upRs.error) throw new Error(upRs.error.message);
    }
  }

  await supabase
    .from("events")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", eventId);

  return { recalculatedTables: updatedBoardRows.length };
}
