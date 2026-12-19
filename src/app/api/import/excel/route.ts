import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase, toNum } from "@/lib/db";
import {
  detectJeffSmithExcelKind,
  parseJeffSmithRanksBuffer,
  parseJeffSmithTravellersBuffer,
} from "@/lib/jeffsmith-excel";
import { getSessionByDayNo, getSessionForRoundNo } from "@/lib/sessions";
import type { EventId } from "@/lib/types";

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const rawEventId = String(formData.get("event_id") || "putra");
    const dayNo = Math.max(1, Math.min(4, Number(formData.get("day_no") || 1)));
    const targetRoundId = Number(formData.get("round_id") || 0);
    const rankMode = String(formData.get("rank_mode") || "auto"); // auto | cumulative_session | single_round
    const expectedKind = String(formData.get("expected_kind") || ""); // optional: 'ranks' | 'travellers'

    if (!file) {
      return NextResponse.json(
        { error: "File Excel (.xlsx / .xls) wajib diunggah." },
        { status: 400 }
      );
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Ukuran file maksimal 10 MB." },
        { status: 413 }
      );
    }
    if (rawEventId !== "putra" && rawEventId !== "putri") {
      return NextResponse.json(
        { error: "event_id tidak valid." },
        { status: 400 }
      );
    }
    const eventId: EventId = rawEventId;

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
    if (expectedKind && expectedKind !== kind) {
      return NextResponse.json(
        {
          error: `File terdeteksi sebagai '${kind}', bukan '${expectedKind}'. Unggah pada kotak yang sesuai.`,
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
      supabase
        .from("pairs")
        .select("id, pair_no, rr2_pair_no")
        .eq("event_id", eventId),
      supabase
        .from("rounds")
        .select("id, round_no, rr_number, label")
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

    const pairIdByRr1No = new Map<number, number>();
    const pairIdByRr2No = new Map<number, number>();
    for (const p of (pairsRes.data ?? []) as {
      id: number;
      pair_no: number;
      rr2_pair_no: number | null;
    }[]) {
      const pid = toNum(p.id);
      const rr1No = toNum(p.pair_no);
      const rr2No =
        p.rr2_pair_no !== null && p.rr2_pair_no !== undefined
          ? toNum(p.rr2_pair_no, rr1No)
          : rr1No;
      pairIdByRr1No.set(rr1No, pid);
      pairIdByRr2No.set(rr2No, pid);
    }
    const roundByNo = new Map<number, { id: number; rrNumber: number; label: string }>(
      (roundsRes.data ?? []).map(
        (r: { id: number; round_no: number; rr_number: number; label: string }) => [
          toNum(r.round_no),
          { id: toNum(r.id), rrNumber: toNum(r.rr_number, 1), label: String(r.label) },
        ]
      )
    );
    const roundById = new Map<number, { roundNo: number; rrNumber: number; label: string }>(
      (roundsRes.data ?? []).map(
        (r: { id: number; round_no: number; rr_number: number; label: string }) => [
          toNum(r.id),
          { roundNo: toNum(r.round_no), rrNumber: toNum(r.rr_number, 1), label: String(r.label) },
        ]
      )
    );

    if (kind === "ranks") {
      const parsed = parseJeffSmithRanksBuffer(arrayBuffer);
      const targetInfo = targetRoundId > 0 ? roundById.get(targetRoundId) : undefined;
      const isRr2Rank = targetInfo ? targetInfo.rrNumber === 2 : dayNo >= 3;
      const pairIdByNo = isRr2Rank ? pairIdByRr2No : pairIdByRr1No;

      // Only auto-upsert pair names during RR1 so RR2 renumbering never overwrites RR1 pair names
      if (!isRr2Rank) {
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
          pairIdByRr1No.set(toNum(p.pair_no), toNum(p.id));
        }
      }

      let modeUsed = "single_round";
      let targetLabel = "";

      if (targetRoundId > 0) {
        targetLabel = targetInfo?.label ?? "";

        // Detect if Jeff Smith Ranks file is cumulative across the session (Bds > boardsPerRound)
        const sampleBoards = parsed.rows[0]?.boards ?? boardsPerRound;
        const isCumulative =
          rankMode === "cumulative_session" ||
          (rankMode === "auto" && sampleBoards > boardsPerRound);

        const prevMpByPairId = new Map<number, number>();
        if (isCumulative && targetInfo) {
          modeUsed = "cumulative_session";
          const sess = getSessionForRoundNo(eventId, targetInfo.roundNo);
          const prevRoundIds: number[] = [];
          for (let rn = sess.roundStart; rn < targetInfo.roundNo; rn++) {
            const pr = roundByNo.get(rn);
            if (pr) prevRoundIds.push(pr.id);
          }
          if (prevRoundIds.length > 0) {
            const prevRes = await supabase
              .from("round_scores")
              .select("pair_id, secondary_score")
              .in("round_id", prevRoundIds);
            if (prevRes.error) throw new Error(prevRes.error.message);
            for (const row of (prevRes.data ?? []) as {
              pair_id: number;
              secondary_score: number | null;
            }[]) {
              const pid = toNum(row.pair_id);
              prevMpByPairId.set(
                pid,
                (prevMpByPairId.get(pid) ?? 0) + toNum(row.secondary_score, 0)
              );
            }
          }
        }

        const computed = parsed.rows
          .map((r) => {
            const pairId = pairIdByNo.get(r.pairNo);
            if (!pairId) return null;
            const prevMp = prevMpByPairId.get(pairId) ?? 0;
            const roundMp =
              modeUsed === "cumulative_session"
                ? Math.round((r.totalMp - prevMp) * 100) / 100
                : r.totalMp;
            const roundPct =
              modeUsed === "cumulative_session"
                ? Math.round((roundMp / maxMpPerRound) * 10000) / 100
                : r.pctScore;
            return {
              pairId,
              roundMp,
              roundPct,
              rank: r.rank,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);

        // Compute rank within this single round
        const sorted = [...computed].sort((a, b) => b.roundMp - a.roundMp);
        const rankMap = new Map<number, number>();
        sorted.forEach((e, idx) => {
          const prev = idx > 0 ? sorted[idx - 1] : null;
          rankMap.set(
            e.pairId,
            prev && prev.roundMp === e.roundMp
              ? rankMap.get(prev.pairId)!
              : idx + 1
          );
        });

        const rsRows = computed.map((c) => ({
          round_id: targetRoundId,
          pair_id: c.pairId,
          score: c.roundPct,
          secondary_score: c.roundMp,
          adjustment: 0,
          rank_in_round: rankMap.get(c.pairId) ?? c.rank,
          note: "",
          updated_at: nowIso,
        }));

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
        summary: `Import Ranks ${targetLabel || ""} (${parsed.rows.length} pasangan • mode ${modeUsed})`,
      });

      await supabase
        .from("events")
        .update({ updated_at: nowIso })
        .eq("id", eventId);

      return NextResponse.json({
        ok: true,
        kind: "ranks",
        modeUsed,
        rowsImported: parsed.rows.length,
        message: `Berhasil mengimpor Ranks ${targetLabel} (${parsed.rows.length} pasangan${
          modeUsed === "cumulative_session"
            ? ", otomatis hitung selisih MP dari ronde sebelumnya di sesi ini"
            : ""
        }) dari ${file.name}.`,
      });
    }

    // kind === "travellers"
    const session = getSessionByDayNo(eventId, dayNo);
    const roundOffset = session.roundOffset;
    const pairIdByNo = dayNo >= 3 ? pairIdByRr2No : pairIdByRr1No;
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
      summary: `Import Travellers ${session.shortLabel}: ${parsed.boards.length} papan, ${parsed.rows.length} hasil meja (${affectedRounds.size} ronde tersinkron)`,
    });

    await supabase
      .from("events")
      .update({ updated_at: nowIso })
      .eq("id", eventId);

    return NextResponse.json({
      ok: true,
      kind: "travellers",
      dayNo,
      boardsImported: parsed.boards.length,
      rowsImported: parsed.rows.length,
      roundsUpdated: affectedRounds.size,
      message: `Berhasil mengimpor Travellers ${session.shortLabel}: ${parsed.boards.length} papan (${parsed.rows.length} hasil meja, ${affectedRounds.size} ronde tersinkron) dari ${file.name}.`,
    });
  } catch (err) {
    console.error("POST /api/import/excel error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal import Excel" },
      { status: 500 }
    );
  }
}
