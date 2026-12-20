import crypto from "node:crypto";
import zlib from "node:zlib";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { parseBridgemateBwsBuffer } from "@/lib/bws-parser";
import { getAdminSupabase, toNum } from "@/lib/db";
import { getSessionByDayNo } from "@/lib/sessions";
import type { EventId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BWS_BYTES = 10 * 1024 * 1024; // 10 MB

function isValidSyncToken(request: NextRequest): boolean {
  const expected = process.env.BWS_SYNC_KEY?.trim();
  if (!expected || expected.length < 16) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerKey = (request.headers.get("x-bws-sync-key") ?? "").trim();
  const provided = bearer || headerKey;
  if (!provided) return false;

  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const authedViaCookie = await isAdminAuthenticated();
  const authedViaToken = !authedViaCookie && isValidSyncToken(request);
  if (!authedViaCookie && !authedViaToken) {
    return NextResponse.json(
      { error: "Unauthorized — login Scorer atau sertakan Sync Key yang valid." },
      { status: 401 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawEventId = String(formData.get("eventId") ?? "putra").trim();
    const eventId: EventId = rawEventId === "putri" ? "putri" : "putra";
    const dayNo = Math.min(4, Math.max(1, Math.floor(toNum(formData.get("dayNo"), 1))));
    const autoComplete =
      String(formData.get("autoCompleteRounds") ?? "1").trim() !== "0";
    const skipIfSameCount =
      String(formData.get("silentLog") ?? "0").trim() === "1";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File .bws belum dipilih." },
        { status: 400 }
      );
    }
    if (file.size === 0) {
      return NextResponse.json(
        { error: "File .bws kosong (0 bytes)." },
        { status: 400 }
      );
    }
    if (file.size > MAX_BWS_BYTES) {
      return NextResponse.json(
        { error: "Ukuran file terlalu besar (maksimal 10 MB)." },
        { status: 413 }
      );
    }

    const supabase = await getAdminSupabase();

    // Load event, pairs, and rounds
    const [evRes, pairsRes, roundsRes] = await Promise.all([
      supabase.from("events").select("*").eq("id", eventId).maybeSingle(),
      supabase
        .from("pairs")
        .select("id, pair_no, rr2_pair_no, is_active")
        .eq("event_id", eventId),
      supabase
        .from("rounds")
        .select("id, round_no, label, status, board_start, board_end")
        .eq("event_id", eventId)
        .order("round_no", { ascending: true }),
    ]);

    if (evRes.error || !evRes.data) {
      return NextResponse.json(
        { error: `Kategori '${eventId}' tidak ditemukan.` },
        { status: 404 }
      );
    }
    if (pairsRes.error) throw new Error(pairsRes.error.message);
    if (roundsRes.error) throw new Error(roundsRes.error.message);

    const boardsPerRound = toNum(evRes.data.boards_per_round, 6);
    const neubergTop = toNum(evRes.data.neuberg_top, 10);
    const activePairs = (pairsRes.data ?? []).filter((p) => p.is_active);
    const expectedTables = Math.max(1, Math.floor(activePairs.length / 2));

    const isRr2Session = dayNo >= 3;
    const pairIdByNo = new Map<number, number>();
    let hasCustomRr2Mapping = false;
    for (const p of pairsRes.data ?? []) {
      const rr1No = toNum(p.pair_no);
      const rr2No =
        p.rr2_pair_no !== null && p.rr2_pair_no !== undefined
          ? toNum(p.rr2_pair_no, rr1No)
          : rr1No;
      if (rr2No !== rr1No) hasCustomRr2Mapping = true;
      const effectiveNo = isRr2Session ? rr2No : rr1No;
      pairIdByNo.set(effectiveNo, toNum(p.id));
    }

    const roundByNo = new Map<
      number,
      { id: number; round_no: number; label: string; status: string }
    >();
    const roundNoById = new Map<number, number>();
    for (const r of roundsRes.data ?? []) {
      const rNo = toNum(r.round_no);
      const rId = toNum(r.id);
      roundByNo.set(rNo, {
        id: rId,
        round_no: rNo,
        label: String(r.label),
        status: String(r.status),
      });
      roundNoById.set(rId, rNo);
    }

    const arrayBuffer = await file.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);
    const isGzip =
      (rawBuffer.length >= 2 && rawBuffer[0] === 0x1f && rawBuffer[1] === 0x8b) ||
      String(formData.get("compressed") ?? "").trim().toLowerCase() === "gzip";
    const buffer = isGzip
      ? zlib.gunzipSync(rawBuffer, { maxOutputLength: MAX_BWS_BYTES })
      : rawBuffer;

    const parsed = parseBridgemateBwsBuffer(buffer, {
      expectedTables,
      boardsPerRound,
      neubergTop,
    });

    // Safety guard: prevent accidentally syncing Putri .bws (5 tables) into Putra (6 tables) or vice versa!
    if (
      parsed.sectionTables > 0 &&
      parsed.sectionTables !== expectedTables
    ) {
      return NextResponse.json(
        {
          error: `Jumlah meja di file .bws (${parsed.sectionTables} meja — "${parsed.sessionName || parsed.sectionDescription}") tidak cocok dengan kategori ${evRes.data.name} (${expectedTables} meja). Pastikan file .bws sesuai kategorinya!`,
        },
        { status: 400 }
      );
    }

    const session = getSessionByDayNo(eventId, dayNo);
    const roundOffset = session.roundOffset;
    const nowIso = new Date().toISOString();

    // 1. Upsert all Traveller rows (board_results) into Supabase.
    // Note: Fair-Play RLS on board_results strictly hides any row whose round is NOT 'completed'!
    const brRows: Record<string, unknown>[] = [];
    for (const t of parsed.travellers) {
      const nsPairId = pairIdByNo.get(t.nsPairNo);
      const ewPairId = pairIdByNo.get(t.ewPairNo);
      if (!nsPairId || !ewPairId) continue;

      const overallRoundNo = roundOffset + t.localRound;
      const roundObj = roundByNo.get(overallRoundNo);
      if (!roundObj) continue;

      brRows.push({
        event_id: eventId,
        round_id: roundObj.id,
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
    }

    for (let i = 0; i < brRows.length; i += 250) {
      const chunk = brRows.slice(i, i + 250);
      const up = await supabase
        .from("board_results")
        .upsert(chunk, { onConflict: "event_id,day_no,board_no,ns_pair_id,ew_pair_id" });
      if (up.error) throw new Error(up.error.message);
    }

    // Determine which session rounds are actually present in this .bws file.
    // This protects earlier completed/in-progress rounds when syncing a mid-session
    // continuation .bws file (e.g. starting at board 25 for RR2-8 & RR2-9, or initially 0 rows).
    const seenSessionRoundNos = new Set<number>();
    for (const summary of parsed.roundSummaries) {
      const overallRoundNo = roundOffset + summary.localRound;
      if (roundByNo.has(overallRoundNo)) {
        seenSessionRoundNos.add(overallRoundNo);
      }
    }

    // 1b. Remove any stale/erased board_results ONLY within rounds present in this .bws file.
    // Never delete rows belonging to rounds absent from the incoming .bws (safe for continuation .bws).
    if (seenSessionRoundNos.size > 0) {
      const activeKeys = new Set(
        brRows.map(
          (r) => `${r.board_no}:${r.ns_pair_id}:${r.ew_pair_id}`
        )
      );
      const existingBrRes = await supabase
        .from("board_results")
        .select("id, round_id, board_no, ns_pair_id, ew_pair_id, contract")
        .eq("event_id", eventId)
        .eq("day_no", dayNo);
      if (!existingBrRes.error && existingBrRes.data) {
        const staleIds = existingBrRes.data
          .filter((row) => {
            const rowRoundNo =
              roundNoById.get(toNum(row.round_id)) ??
              roundOffset +
                Math.floor((toNum(row.board_no) - 1) / boardsPerRound) +
                1;
            if (!seenSessionRoundNos.has(rowRoundNo)) return false;
            // Preserve admin-recorded No Play / TD Adjustment rows that do not exist in Bridgemate
            const cUpper = String(row.contract ?? "").trim().toUpperCase();
            if (
              cUpper === "NP" ||
              cUpper === "NO PLAY" ||
              cUpper.startsWith("NP ") ||
              cUpper === "ADJ" ||
              cUpper.startsWith("ADJ ") ||
              cUpper.startsWith("PEN")
            ) {
              return false;
            }
            return !activeKeys.has(
              `${row.board_no}:${row.ns_pair_id}:${row.ew_pair_id}`
            );
          })
          .map((row) => toNum(row.id))
          .filter((id) => id > 0);
        if (staleIds.length > 0) {
          const delStale = await supabase
            .from("board_results")
            .delete()
            .in("id", staleIds);
          if (delStale.error) throw new Error(delStale.error.message);
        }
      }
    }

    // 2. Load existing round_scores for this session so we preserve manual TD adjustments
    //    and remove stale live scores if boards were erased in Bridgemate.
    const sessionRoundIds: number[] = [];
    for (let rNo = session.roundStart; rNo <= session.roundEnd; rNo++) {
      const ro = roundByNo.get(rNo);
      if (ro) sessionRoundIds.push(ro.id);
    }

    const existingAdjByKey = new Map<string, number>();
    const existingRsByRound = new Map<number, { id: number; pair_id: number }[]>();
    if (sessionRoundIds.length > 0) {
      const exRsRes = await supabase
        .from("round_scores")
        .select("id, round_id, pair_id, adjustment")
        .in("round_id", sessionRoundIds);
      if (!exRsRes.error && exRsRes.data) {
        for (const row of exRsRes.data) {
          const rid = toNum(row.round_id);
          const pid = toNum(row.pair_id);
          existingAdjByKey.set(`${rid}:${pid}`, toNum(row.adjustment, 0));
          const list = existingRsByRound.get(rid) ?? [];
          list.push({ id: toNum(row.id), pair_id: pid });
          existingRsByRound.set(rid, list);
        }
      }
    }

    // 3. Update Round statuses & upsert live per-board round_scores (both completed & in_progress!)
    const completedRoundLabels: string[] = [];
    const inProgressRoundLabels: string[] = [];
    const rsRowsAll: Record<string, unknown>[] = [];
    const staleRsIds: number[] = [];

    for (const summary of parsed.roundSummaries) {
      const overallRoundNo = roundOffset + summary.localRound;
      const roundObj = roundByNo.get(overallRoundNo);
      if (!roundObj) continue;

      const activePairIdsInRound = new Set<number>();

      if (summary.receivedCount > 0) {
        for (const ps of summary.pairScores) {
          const pairId = pairIdByNo.get(ps.pairNo);
          if (!pairId) continue;
          activePairIdsInRound.add(pairId);
          const prevAdj = existingAdjByKey.get(`${roundObj.id}:${pairId}`) ?? 0;
          rsRowsAll.push({
            round_id: roundObj.id,
            pair_id: pairId,
            score: ps.pctScore,
            secondary_score: ps.totalMp,
            boards_played: ps.boardsPlayed,
            max_mp: ps.maxMp,
            adjustment: prevAdj,
            rank_in_round: ps.rankInRound,
            note: summary.isComplete
              ? ""
              : `LIVE (${ps.boardsPlayed}/${boardsPerRound} bd)`,
            updated_at: nowIso,
          });
        }

        // Remove any stale pair score rows in this round whose boards were erased in Bridgemate
        for (const ex of existingRsByRound.get(roundObj.id) ?? []) {
          if (!activePairIdsInRound.has(ex.pair_id)) {
            staleRsIds.push(ex.id);
          }
        }
      }

      if (summary.isComplete) {
        completedRoundLabels.push(roundObj.label);

        if (autoComplete || roundObj.status === "completed") {
          const upd = await supabase
            .from("rounds")
            .update({
              status: "completed",
              source_format: "bridgemate_bws",
              imported_at: nowIso,
            })
            .eq("id", roundObj.id);
          if (upd.error) throw new Error(upd.error.message);
        }
      } else if (summary.receivedCount > 0) {
        inProgressRoundLabels.push(
          `${roundObj.label} (${summary.receivedCount}/${summary.expectedCount})`
        );
        // Promote scheduled -> in_progress (keeps Fair-Play lock active on Travellers & Hand Records)
        if (roundObj.status === "scheduled") {
          const upd = await supabase
            .from("rounds")
            .update({
              status: "in_progress",
              source_format: "bridgemate_bws",
              imported_at: nowIso,
            })
            .eq("id", roundObj.id);
          if (upd.error) throw new Error(upd.error.message);
        } else if (roundObj.status === "in_progress") {
          await supabase
            .from("rounds")
            .update({ imported_at: nowIso })
            .eq("id", roundObj.id);
        }
      }
    }

    // Note: Rounds in this session that do NOT appear in `seenSessionRoundNos`
    // are intentionally left untouched so mid-session continuation .bws files
    // (starting at a later board range or initially 0 rows) never wipe earlier rounds.

    if (staleRsIds.length > 0) {
      const delRs = await supabase
        .from("round_scores")
        .delete()
        .in("id", staleRsIds);
      if (delRs.error) throw new Error(delRs.error.message);
    }

    if (rsRowsAll.length > 0) {
      const upRs = await supabase
        .from("round_scores")
        .upsert(rsRowsAll, { onConflict: "round_id,pair_id" });
      if (upRs.error) throw new Error(upRs.error.message);
    }

    // 3. Log sync (skip noisy log on background auto-sync if requested and nothing new completed)
    if (!skipIfSameCount || completedRoundLabels.length > 0 || authedViaCookie) {
      await supabase.from("import_logs").insert({
        event_id: eventId,
        round_id: null,
        source_type: authedViaToken ? "bridgemate_bws_auto" : "bridgemate_bws_manual",
        filename: file.name.slice(0, 180),
        rows_imported: brRows.length,
        summary: `Bridgemate .bws ${session.shortLabel}: ${brRows.length} hasil meja (${parsed.uniqueBoards} papan) • Selesai: ${completedRoundLabels.length} ronde • Live: ${inProgressRoundLabels.length} ronde`,
      });
    }

    await supabase
      .from("events")
      .update({ updated_at: nowIso })
      .eq("id", eventId);

    const parts: string[] = [
      `${brRows.length} hasil meja (${parsed.uniqueBoards} papan) dari ${file.name} tersinkron ke ${session.shortLabel}${
        isRr2Session && hasCustomRr2Mapping ? " (Mapping No. Pair RR2 aktif)" : ""
      }`,
    ];
    if (completedRoundLabels.length > 0) {
      parts.push(`Ronde selesai & ranking diperbarui: ${completedRoundLabels.join(", ")}`);
    }
    if (inProgressRoundLabels.length > 0) {
      parts.push(`Ronde live (Fair-Play terkunci): ${inProgressRoundLabels.join(", ")}`);
    }

    return NextResponse.json({
      ok: true,
      eventId,
      dayNo,
      sessionName: parsed.sessionName,
      tables: parsed.sectionTables,
      rowsImported: brRows.length,
      uniqueBoards: parsed.uniqueBoards,
      completedRounds: completedRoundLabels,
      inProgressRounds: inProgressRoundLabels,
      message: `${parts.join(". ")}.`,
    });
  } catch (err) {
    console.error("POST /api/import/bws error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memproses file Bridgemate (.bws)",
      },
      { status: 500 }
    );
  }
}
