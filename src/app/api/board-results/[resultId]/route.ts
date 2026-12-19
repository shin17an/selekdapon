import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { parseCompactContractScore, roundHalfUp } from "@/lib/bridge";
import { getAdminSupabase, toNum } from "@/lib/db";
import type { EventId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface BoardResultDbRow {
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
 * Recompute WBF 2-1-0 Matchpoints (with Neuberg adjustment when partial) for ALL tables
 * on a board, then recalculate round_scores for the affected round while preserving manual TD adjustments.
 */
async function recalculateBoardAndRound(params: {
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

  // Identify adjusted rows vs normally played rows
  const parsedEntries = boardRows.map((row) => {
    const parsed = parseCompactContractScore(
      row.board_no,
      row.contract,
      row.declarer
    );
    const isManualOverride =
      manualMpOverride && manualMpOverride.resultId === toNum(row.id);
    return {
      row,
      adjusted: parsed.adjusted,
      isManualOverride,
    };
  });

  const played = parsedEntries.filter(
    (e) => !e.adjusted && !e.isManualOverride
  );
  const nPlayed = played.length;

  const updatedBoardRows = parsedEntries.map((entry) => {
    let mpNs = 0;
    let mpEw = 0;

    if (entry.isManualOverride && manualMpOverride) {
      mpNs = roundHalfUp(manualMpOverride.mpNs, 2);
      mpEw = roundHalfUp(manualMpOverride.mpEw, 2);
    } else if (entry.adjusted) {
      mpNs = roundHalfUp((entry.adjusted.nsPct / 100) * topMp, 2);
      mpEw = roundHalfUp((entry.adjusted.ewPct / 100) * topMp, 2);
    } else {
      let rawMp = 0;
      for (const other of played) {
        if (other === entry) continue;
        if (entry.row.ns_score > other.row.ns_score) rawMp += 2;
        else if (entry.row.ns_score === other.row.ns_score) rawMp += 1;
      }
      if (nPlayed > 0 && nPlayed < expectedTables) {
        mpNs = roundHalfUp(((rawMp + 1) * expectedTables) / nPlayed - 1, 2);
      } else {
        mpNs = roundHalfUp(rawMp, 2);
      }
      mpEw = roundHalfUp(topMp - mpNs, 2);
    }

    const pctNs = topMp > 0 ? roundHalfUp((mpNs / topMp) * 100, 2) : 50;
    const pctEw = topMp > 0 ? roundHalfUp((mpEw / topMp) * 100, 2) : 50;

    return {
      id: toNum(entry.row.id),
      mp_ns: mpNs,
      mp_ew: mpEw,
      pct_ns: pctNs,
      pct_ew: pctEw,
      neuberg_top: topMp,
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
        .select("ns_pair_id, ew_pair_id, mp_ns, mp_ew")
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

    const pairAcc = new Map<number, { mp: number; boards: number }>();
    for (const br of roundBrRes.data ?? []) {
      const nsId = toNum(br.ns_pair_id);
      const ewId = toNum(br.ew_pair_id);
      const ns = pairAcc.get(nsId) ?? { mp: 0, boards: 0 };
      ns.mp += toNum(br.mp_ns, 0);
      ns.boards += 1;
      pairAcc.set(nsId, ns);

      const ew = pairAcc.get(ewId) ?? { mp: 0, boards: 0 };
      ew.mp += toNum(br.mp_ew, 0);
      ew.boards += 1;
      pairAcc.set(ewId, ew);
    }

    const nowIso = new Date().toISOString();
    const isComplete =
      roundRes.data?.status === "completed" ||
      (roundBrRes.data?.length ?? 0) >= expectedTables * boardsPerRound;

    const entries = Array.from(pairAcc.entries()).map(([pairId, acc]) => {
      const totalMp = roundHalfUp(acc.mp, 2);
      const pairMax = acc.boards * topMp;
      const pctScore =
        pairMax > 0 ? roundHalfUp((totalMp / pairMax) * 100, 2) : 0;
      return {
        pairId,
        boardsPlayed: acc.boards,
        totalMp,
        pctScore,
      };
    });

    const sorted = [...entries].sort(
      (a, b) => b.totalMp - a.totalMp || a.pairId - b.pairId
    );
    const rankMap = new Map<number, number>();
    sorted.forEach((p, idx) => {
      const prev = idx > 0 ? sorted[idx - 1] : null;
      rankMap.set(
        p.pairId,
        prev && Math.abs(prev.totalMp - p.totalMp) < 1e-6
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
      const rsRows = entries.map((e) => ({
        round_id: roundId,
        pair_id: e.pairId,
        score: e.pctScore,
        secondary_score: e.totalMp,
        boards_played: e.boardsPlayed,
        adjustment: existingAdj.get(e.pairId) ?? 0,
        rank_in_round: rankMap.get(e.pairId) ?? 1,
        note: isComplete ? "" : `LIVE (${e.boardsPlayed}/${boardsPerRound} bd)`,
        updated_at: nowIso,
      }));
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ resultId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { resultId } = await context.params;
    const id = Math.floor(toNum(resultId, 0));
    if (id < 1) {
      return NextResponse.json(
        { error: "ID traveller tidak valid." },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      contract?: string;
      declarer?: string;
      lead_card?: string;
      ns_score?: number;
      use_manual_score?: boolean;
      mp_ns?: number;
      mp_ew?: number;
      use_manual_mp?: boolean;
    };

    const supabase = await getAdminSupabase();
    const existingRes = await supabase
      .from("board_results")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (existingRes.error) throw new Error(existingRes.error.message);
    if (!existingRes.data) {
      return NextResponse.json(
        { error: "Baris traveller tidak ditemukan." },
        { status: 404 }
      );
    }

    const existing = existingRes.data as BoardResultDbRow;
    const contractInput =
      body.contract !== undefined ? String(body.contract).trim() : existing.contract;
    const declarerInput =
      body.declarer !== undefined
        ? String(body.declarer).trim().toUpperCase()
        : existing.declarer;
    const leadCard =
      body.lead_card !== undefined
        ? String(body.lead_card).trim().toUpperCase().replace(/\s+/g, "")
        : existing.lead_card;

    const parsed = parseCompactContractScore(
      existing.board_no,
      contractInput,
      declarerInput
    );

    let finalContract = parsed.valid ? parsed.normalizedContract : contractInput;
    let finalDeclarer = parsed.valid ? parsed.normalizedDeclarer : declarerInput;
    let finalNsScore = parsed.nsScore;

    if (body.use_manual_score && body.ns_score !== undefined) {
      const manualScore = Number(body.ns_score);
      if (!Number.isFinite(manualScore)) {
        return NextResponse.json(
          { error: "Nilai NS Score manual tidak valid." },
          { status: 400 }
        );
      }
      finalNsScore = Math.round(manualScore);
    } else if (!parsed.valid) {
      return NextResponse.json(
        {
          error:
            "Format kontrak tidak dikenali. Contoh valid: 4S=, 3NT+1, 4Cx-2, PASS, A+, A=, A-, 60%/40% (atau aktifkan NS Score manual).",
        },
        { status: 400 }
      );
    }

    if (finalContract === "PASS" || parsed.adjusted) {
      finalDeclarer = "";
    }

    const updRow = await supabase
      .from("board_results")
      .update({
        contract: finalContract,
        declarer: finalDeclarer,
        lead_card: leadCard,
        ns_score: finalNsScore,
      })
      .eq("id", id);

    if (updRow.error) throw new Error(updRow.error.message);

    const manualMpOverride =
      body.use_manual_mp &&
      body.mp_ns !== undefined &&
      body.mp_ew !== undefined &&
      Number.isFinite(Number(body.mp_ns)) &&
      Number.isFinite(Number(body.mp_ew))
        ? {
            resultId: id,
            mpNs: Number(body.mp_ns),
            mpEw: Number(body.mp_ew),
          }
        : null;

    const { recalculatedTables } = await recalculateBoardAndRound({
      eventId: existing.event_id,
      dayNo: toNum(existing.day_no, 1),
      boardNo: toNum(existing.board_no, 1),
      roundId: existing.round_id ? toNum(existing.round_id) : null,
      manualMpOverride,
    });

    await supabase.from("import_logs").insert({
      event_id: existing.event_id,
      round_id: existing.round_id,
      source_type: "admin_traveller_edit",
      filename: `Board ${existing.board_no} (Sesi ${existing.day_no})`,
      rows_imported: recalculatedTables,
      summary: `Edit skor Board ${existing.board_no}: ${existing.contract} ${existing.declarer} (${existing.ns_score}) -> ${finalContract} ${finalDeclarer} (${finalNsScore}) • Hitung ulang ${recalculatedTables} meja`,
    });

    return NextResponse.json({
      ok: true,
      message: `Skor Board ${existing.board_no} diperbarui (${finalContract}${finalDeclarer ? ` oleh ${finalDeclarer}` : ""}, NS ${finalNsScore >= 0 ? `+${finalNsScore}` : finalNsScore}) dan MP ${recalculatedTables} meja + klasemen otomatis dihitung ulang.`,
    });
  } catch (err) {
    console.error("PATCH /api/board-results/[resultId] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui skor traveller.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ resultId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { resultId } = await context.params;
    const id = Math.floor(toNum(resultId, 0));
    if (id < 1) {
      return NextResponse.json(
        { error: "ID traveller tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await getAdminSupabase();
    const existingRes = await supabase
      .from("board_results")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (existingRes.error) throw new Error(existingRes.error.message);
    if (!existingRes.data) {
      return NextResponse.json(
        { error: "Baris traveller tidak ditemukan." },
        { status: 404 }
      );
    }

    const existing = existingRes.data as BoardResultDbRow;
    const del = await supabase.from("board_results").delete().eq("id", id);
    if (del.error) throw new Error(del.error.message);

    const { recalculatedTables } = await recalculateBoardAndRound({
      eventId: existing.event_id,
      dayNo: toNum(existing.day_no, 1),
      boardNo: toNum(existing.board_no, 1),
      roundId: existing.round_id ? toNum(existing.round_id) : null,
    });

    await supabase.from("import_logs").insert({
      event_id: existing.event_id,
      round_id: existing.round_id,
      source_type: "admin_traveller_delete",
      filename: `Board ${existing.board_no} (Sesi ${existing.day_no})`,
      rows_imported: recalculatedTables,
      summary: `Hapus 1 hasil meja Board ${existing.board_no} (${existing.contract} ${existing.declarer}) • Hitung ulang ${recalculatedTables} meja tersisa`,
    });

    return NextResponse.json({
      ok: true,
      message: `Hasil meja pada Board ${existing.board_no} dihapus dan MP ${recalculatedTables} meja tersisa otomatis dihitung ulang.`,
    });
  } catch (err) {
    console.error("DELETE /api/board-results/[resultId] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghapus hasil meja traveller.",
      },
      { status: 500 }
    );
  }
}
