import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase, toNum } from "@/lib/db";
import {
  detectJeffSmithExcelKind,
  parseJeffSmithRanksBuffer,
  parseJeffSmithTravellersBuffer,
} from "@/lib/jeffsmith-excel";

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const eventId = String(formData.get("event_id") || "putra");
    const dayNo = Math.max(1, Number(formData.get("day_no") || 1));
    const roundOffset = Math.max(0, Number(formData.get("round_offset") || 0));
    const targetRoundId = Number(formData.get("round_id") || 0);

    if (!file) {
      return NextResponse.json(
        { error: "File Excel (.xlsx / .xls) wajib diunggah." },
        { status: 400 }
      );
    }
    if (eventId !== "putra" && eventId !== "putri") {
      return NextResponse.json(
        { error: "event_id tidak valid." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const kind = detectJeffSmithExcelKind(arrayBuffer);
    if (kind === "unknown") {
      return NextResponse.json(
        {
          error:
            "Format Excel Jeff Smith tidak dikenali. Gunakan file export Ranks (RK*.xlsx/.xls) atau Travellers (*.xlsx).",
        },
        { status: 400 }
      );
    }

    const supabase = await getAdminSupabase();
    const nowIso = new Date().toISOString();

    const [evRes, pairsRes, roundsRes] = await Promise.all([
      supabase
        .from("events")
        .select("boards_per_round, neuberg_top, max_mp_per_round")
        .eq("id", eventId)
        .single(),
      supabase.from("pairs").select("id, pair_no").eq("event_id", eventId),
      supabase
        .from("rounds")
        .select("id, round_no, label")
        .eq("event_id", eventId)
        .order("round_no", { ascending: true }),
    ]);

    if (evRes.error) throw new Error(evRes.error.message);
    if (pairsRes.error) throw new Error(pairsRes.error.message);
    if (roundsRes.error) throw new Error(roundsRes.error.message);

    const boardsPerRound = toNum(evRes.data?.boards_per_round, 6);
    const neubergTop = toNum(evRes.data?.neuberg_top, 10);
    const maxMpPerRound = toNum(
      evRes.data?.max_mp_per_round,
      boardsPerRound * neubergTop
    );

    const pairIdByNo = new Map<number, number>(
      (pairsRes.data ?? []).map((p: { id: number; pair_no: number }) => [
        toNum(p.pair_no),
        toNum(p.id),
      ])
    );
    const roundByNo = new Map<number, { id: number; label: string }>(
      (roundsRes.data ?? []).map(
        (r: { id: number; round_no: number; label: string }) => [
          toNum(r.round_no),
          { id: toNum(r.id), label: String(r.label) },
        ]
      )
    );

    if (kind === "ranks") {
      const parsed = parseJeffSmithRanksBuffer(arrayBuffer);
      const upPairs = await supabase
        .from("pairs")
        .upsert(
          parsed.rows.map((r) => ({
            event_id: eventId,
            pair_no: r.pairNo,
            player1: r.player1,
            player2: r.player2,
            is_active: true,
            updated_at: nowIso,
          })),
          { onConflict: "event_id,pair_no" }
        )
        .select("id, pair_no");
      if (upPairs.error) throw new Error(upPairs.error.message);
      for (const p of (upPairs.data ?? []) as { id: number; pair_no: number }[]) {
        pairIdByNo.set(toNum(p.pair_no), toNum(p.id));
      }

      if (targetRoundId > 0) {
        const rsRows = parsed.rows
          .map((r) => {
            const pairId = pairIdByNo.get(r.pairNo);
            if (!pairId) return null;
            return {
              round_id: targetRoundId,
              pair_id: pairId,
              score: r.pctScore,
              secondary_score: r.totalMp,
              adjustment: 0,
              rank_in_round: r.rank,
              note: "",
              updated_at: nowIso,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);
        if (rsRows.length > 0) {
          const upRs = await supabase
            .from("round_scores")
            .upsert(rsRows, { onConflict: "round_id,pair_id" });
          if (upRs.error) throw new Error(upRs.error.message);
        }
        await supabase
          .from("rounds")
          .update({
            status: "completed",
            source_format: "jeffsmith_excel_ranks",
            imported_at: nowIso,
          })
          .eq("id", targetRoundId);
      }

      await supabase.from("import_logs").insert({
        event_id: eventId,
        round_id: targetRoundId > 0 ? targetRoundId : null,
        source_type: "jeffsmith_excel_ranks",
        filename: file.name.slice(0, 180),
        rows_imported: parsed.rows.length,
        summary: `Import Excel Ranks (${parsed.rows.length} pasangan)`,
      });

      return NextResponse.json({
        ok: true,
        kind: "ranks",
        rowsImported: parsed.rows.length,
        message: `Berhasil mengimpor Ranks (${parsed.rows.length} pasangan) dari ${file.name}.`,
      });
    }

    // kind === "travellers"
    const parsed = parseJeffSmithTravellersBuffer(arrayBuffer, neubergTop);
    const affectedRounds = new Set<number>();
    const roundPairMp = new Map<string, number>();
    const brRows: Record<string, unknown>[] = [];

    for (const t of parsed.rows) {
      const nsPairId = pairIdByNo.get(t.nsPairNo);
      const ewPairId = pairIdByNo.get(t.ewPairNo);
      if (!nsPairId || !ewPairId) continue;

      const localRound = Math.floor((t.boardNo - 1) / boardsPerRound) + 1;
      const overallRoundNo = roundOffset + localRound;
      const roundObj = roundByNo.get(overallRoundNo);
      if (roundObj) affectedRounds.add(overallRoundNo);

      brRows.push({
        event_id: eventId,
        round_id: roundObj ? roundObj.id : null,
        day_no: dayNo,
        board_no: t.boardNo,
        ns_pair_id: nsPairId,
        ew_pair_id: ewPairId,
        contract: t.contract,
        declarer: t.declarer,
        lead_card: t.leadCard,
        ns_score: t.nsScore,
        mp_ns: t.mpNs,
        mp_ew: t.mpEw,
        pct_ns: t.pctNs,
        pct_ew: t.pctEw,
        neuberg_top: t.neubergTop,
      });

      const kNs = `${overallRoundNo}:${t.nsPairNo}`;
      const kEw = `${overallRoundNo}:${t.ewPairNo}`;
      roundPairMp.set(kNs, (roundPairMp.get(kNs) ?? 0) + t.mpNs);
      roundPairMp.set(kEw, (roundPairMp.get(kEw) ?? 0) + t.mpEw);
    }

    if (brRows.length > 0) {
      const upBr = await supabase.from("board_results").upsert(brRows, {
        onConflict: "event_id,day_no,board_no,ns_pair_id,ew_pair_id",
      });
      if (upBr.error) throw new Error(upBr.error.message);
    }

    const scoreRows: Record<string, unknown>[] = [];
    for (const rNo of affectedRounds) {
      const roundObj = roundByNo.get(rNo);
      if (!roundObj) continue;

      const entries: { pairNo: number; pairId: number; mp: number; pct: number }[] = [];
      for (const [pNo, pId] of pairIdByNo.entries()) {
        const key = `${rNo}:${pNo}`;
        if (!roundPairMp.has(key)) continue;
        const mp = Math.round((roundPairMp.get(key) ?? 0) * 100) / 100;
        const pct = Math.round((mp / maxMpPerRound) * 10000) / 100;
        entries.push({ pairNo: pNo, pairId: pId, mp, pct });
      }

      const sorted = [...entries].sort((a, b) => b.mp - a.mp);
      const rankMap = new Map<number, number>();
      sorted.forEach((e, idx) => {
        const prev = idx > 0 ? sorted[idx - 1] : null;
        rankMap.set(
          e.pairNo,
          prev && prev.mp === e.mp ? rankMap.get(prev.pairNo)! : idx + 1
        );
      });

      for (const e of entries) {
        scoreRows.push({
          round_id: roundObj.id,
          pair_id: e.pairId,
          score: e.pct,
          secondary_score: e.mp,
          adjustment: 0,
          rank_in_round: rankMap.get(e.pairNo) ?? null,
          note: "",
          updated_at: nowIso,
        });
      }

      await supabase
        .from("rounds")
        .update({
          status: "completed",
          source_format: "jeffsmith_excel_travellers",
          imported_at: nowIso,
        })
        .eq("id", roundObj.id);
    }

    if (scoreRows.length > 0) {
      const upRs = await supabase
        .from("round_scores")
        .upsert(scoreRows, { onConflict: "round_id,pair_id" });
      if (upRs.error) throw new Error(upRs.error.message);
    }

    await supabase.from("import_logs").insert({
      event_id: eventId,
      round_id: null,
      source_type: "jeffsmith_excel_travellers",
      filename: file.name.slice(0, 180),
      rows_imported: parsed.rows.length,
      summary: `Import Travellers Hari ${dayNo}: ${parsed.boards.length} papan, ${parsed.rows.length} hasil meja (${affectedRounds.size} ronde)`,
    });

    await supabase
      .from("events")
      .update({ updated_at: nowIso })
      .eq("id", eventId);

    return NextResponse.json({
      ok: true,
      kind: "travellers",
      boardsImported: parsed.boards.length,
      rowsImported: parsed.rows.length,
      roundsUpdated: affectedRounds.size,
      message: `Berhasil mengimpor ${parsed.boards.length} papan (${parsed.rows.length} hasil meja, ${affectedRounds.size} ronde terupdate) dari ${file.name}.`,
    });
  } catch (err) {
    console.error("POST /api/import/excel error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal import Excel" },
      { status: 500 }
    );
  }
}
