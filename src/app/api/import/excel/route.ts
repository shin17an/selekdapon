import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSql, toNum } from "@/lib/db";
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

    const sql = getSql();
    const evRows = (await sql`
      SELECT boards_per_round, neuberg_top, max_mp_per_round FROM events WHERE id = ${eventId}
    `) as Record<string, unknown>[];
    const boardsPerRound = toNum(evRows[0]?.boards_per_round, 6);
    const neubergTop = toNum(evRows[0]?.neuberg_top, 10);
    const maxMpPerRound = toNum(
      evRows[0]?.max_mp_per_round,
      boardsPerRound * neubergTop
    );

    const dbPairs = (await sql`
      SELECT id, pair_no FROM pairs WHERE event_id = ${eventId}
    `) as Record<string, unknown>[];
    const pairIdByNo = new Map<number, number>(
      dbPairs.map((p) => [toNum(p.pair_no), toNum(p.id)])
    );

    const dbRounds = (await sql`
      SELECT id, round_no, label FROM rounds WHERE event_id = ${eventId} ORDER BY round_no ASC
    `) as Record<string, unknown>[];
    const roundByNo = new Map<number, { id: number; label: string }>(
      dbRounds.map((r) => [
        toNum(r.round_no),
        { id: toNum(r.id), label: String(r.label) },
      ])
    );

    if (kind === "ranks") {
      const parsed = parseJeffSmithRanksBuffer(arrayBuffer);
      // Upsert pair names
      for (const r of parsed.rows) {
        const res = (await sql`
          INSERT INTO pairs (event_id, pair_no, player1, player2, is_active)
          VALUES (${eventId}, ${r.pairNo}, ${r.player1}, ${r.player2}, true)
          ON CONFLICT (event_id, pair_no)
          DO UPDATE SET
            player1 = EXCLUDED.player1,
            player2 = EXCLUDED.player2,
            is_active = true,
            updated_at = now()
          RETURNING id
        `) as Record<string, unknown>[];
        pairIdByNo.set(r.pairNo, toNum(res[0].id));
      }

      // If targetRoundId specified, also write round_scores
      if (targetRoundId > 0) {
        for (const r of parsed.rows) {
          const pairId = pairIdByNo.get(r.pairNo);
          if (!pairId) continue;
          await sql`
            INSERT INTO round_scores (round_id, pair_id, score, secondary_score, adjustment, rank_in_round, note, updated_at)
            VALUES (${targetRoundId}, ${pairId}, ${r.pctScore}, ${r.totalMp}, 0, ${r.rank}, '', now())
            ON CONFLICT (round_id, pair_id)
            DO UPDATE SET
              score = EXCLUDED.score,
              secondary_score = EXCLUDED.secondary_score,
              rank_in_round = EXCLUDED.rank_in_round,
              updated_at = now()
          `;
        }
        await sql`
          UPDATE rounds
          SET status = 'completed', source_format = 'jeffsmith_excel_ranks', imported_at = now()
          WHERE id = ${targetRoundId}
        `;
      }

      await sql`
        INSERT INTO import_logs (event_id, round_id, source_type, filename, rows_imported, summary)
        VALUES (
          ${eventId},
          ${targetRoundId > 0 ? targetRoundId : null},
          'jeffsmith_excel_ranks',
          ${file.name.slice(0, 180)},
          ${parsed.rows.length},
          ${`Import Excel Ranks (${parsed.rows.length} pasangan)`}
        )
      `;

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

    for (const t of parsed.rows) {
      const nsPairId = pairIdByNo.get(t.nsPairNo);
      const ewPairId = pairIdByNo.get(t.ewPairNo);
      if (!nsPairId || !ewPairId) continue;

      const localRound = Math.floor((t.boardNo - 1) / boardsPerRound) + 1;
      const overallRoundNo = roundOffset + localRound;
      const roundObj = roundByNo.get(overallRoundNo);
      if (roundObj) affectedRounds.add(overallRoundNo);

      await sql`
        INSERT INTO board_results (
          event_id, round_id, day_no, board_no, ns_pair_id, ew_pair_id,
          contract, declarer, lead_card, ns_score, mp_ns, mp_ew, pct_ns, pct_ew, neuberg_top
        ) VALUES (
          ${eventId}, ${roundObj ? roundObj.id : null}, ${dayNo}, ${t.boardNo}, ${nsPairId}, ${ewPairId},
          ${t.contract}, ${t.declarer}, ${t.leadCard}, ${t.nsScore}, ${t.mpNs}, ${t.mpEw}, ${t.pctNs}, ${t.pctEw}, ${t.neubergTop}
        )
        ON CONFLICT (event_id, day_no, board_no, ns_pair_id, ew_pair_id)
        DO UPDATE SET
          round_id = EXCLUDED.round_id,
          contract = EXCLUDED.contract,
          declarer = EXCLUDED.declarer,
          lead_card = EXCLUDED.lead_card,
          ns_score = EXCLUDED.ns_score,
          mp_ns = EXCLUDED.mp_ns,
          mp_ew = EXCLUDED.mp_ew,
          pct_ns = EXCLUDED.pct_ns,
          pct_ew = EXCLUDED.pct_ew,
          neuberg_top = EXCLUDED.neuberg_top
      `;

      const kNs = `${overallRoundNo}:${t.nsPairNo}`;
      const kEw = `${overallRoundNo}:${t.ewPairNo}`;
      roundPairMp.set(kNs, (roundPairMp.get(kNs) ?? 0) + t.mpNs);
      roundPairMp.set(kEw, (roundPairMp.get(kEw) ?? 0) + t.mpEw);
    }

    // Recompute round_scores for all rounds present in this Travellers workbook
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
        await sql`
          INSERT INTO round_scores (round_id, pair_id, score, secondary_score, adjustment, rank_in_round, note, updated_at)
          VALUES (${roundObj.id}, ${e.pairId}, ${e.pct}, ${e.mp}, 0, ${rankMap.get(e.pairNo) ?? null}, '', now())
          ON CONFLICT (round_id, pair_id)
          DO UPDATE SET
            score = EXCLUDED.score,
            secondary_score = EXCLUDED.secondary_score,
            rank_in_round = EXCLUDED.rank_in_round,
            updated_at = now()
        `;
      }

      await sql`
        UPDATE rounds
        SET status = 'completed', source_format = 'jeffsmith_excel_travellers', imported_at = now()
        WHERE id = ${roundObj.id}
      `;
    }

    await sql`
      INSERT INTO import_logs (event_id, round_id, source_type, filename, rows_imported, summary)
      VALUES (
        ${eventId},
        NULL,
        'jeffsmith_excel_travellers',
        ${file.name.slice(0, 180)},
        ${parsed.rows.length},
        ${`Import Travellers Hari ${dayNo}: ${parsed.boards.length} papan, ${parsed.rows.length} hasil meja (${affectedRounds.size} ronde)`}
      )
    `;

    await sql`UPDATE events SET updated_at = now() WHERE id = ${eventId}`;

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
