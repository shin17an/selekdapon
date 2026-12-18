import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSql, toNullableNum, toNum } from "@/lib/db";

interface ScoreEntryInput {
  pair_no: number;
  score: number;
  secondary_score?: number | null;
  adjustment?: number;
  rank_in_round?: number | null;
  note?: string;
  player1?: string;
  player2?: string;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roundId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { roundId } = await context.params;
    const id = Math.floor(toNum(roundId, 0));
    if (id < 1) {
      return NextResponse.json({ error: "roundId tidak valid" }, { status: 400 });
    }

    const body = (await request.json()) as {
      entries: ScoreEntryInput[];
      status?: "in_progress" | "completed";
      source_format?: string;
      filename?: string;
      sync_names?: boolean;
    };

    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada skor yang dikirim" },
        { status: 400 }
      );
    }

    const sql = getSql();
    const roundRows = (await sql`SELECT id, event_id, label FROM rounds WHERE id = ${id}`) as {
      id: number;
      event_id: string;
      label: string;
    }[];
    if (roundRows.length === 0) {
      return NextResponse.json({ error: "Ronde tidak ditemukan" }, { status: 404 });
    }
    const round = roundRows[0];

    // Load existing pairs for this event
    const existingPairs = (await sql`
      SELECT id, pair_no, player1, player2 FROM pairs WHERE event_id = ${round.event_id}
    `) as { id: number; pair_no: number; player1: string; player2: string }[];
    const pairMap = new Map<number, { id: number; player1: string; player2: string }>();
    for (const p of existingPairs) {
      pairMap.set(toNum(p.pair_no), {
        id: toNum(p.id),
        player1: p.player1,
        player2: p.player2,
      });
    }

    let savedCount = 0;
    for (const entry of entries) {
      const pairNo = Math.floor(toNum(entry.pair_no, 0));
      if (pairNo < 1) continue;
      if (entry.score === null || entry.score === undefined || !Number.isFinite(Number(entry.score))) {
        continue;
      }

      let pairInfo = pairMap.get(pairNo);
      // Auto-create pair if Jeff Smith file contains a new pair number
      if (!pairInfo) {
        const p1 = (entry.player1 || `Pemain ${pairNo}A`).trim();
        const p2 = (entry.player2 || `Pemain ${pairNo}B`).trim();
        const inserted = (await sql`
          INSERT INTO pairs (event_id, pair_no, player1, player2)
          VALUES (${round.event_id}, ${pairNo}, ${p1}, ${p2})
          ON CONFLICT (event_id, pair_no) DO UPDATE SET updated_at = now()
          RETURNING id, player1, player2
        `) as { id: number; player1: string; player2: string }[];
        pairInfo = {
          id: toNum(inserted[0].id),
          player1: inserted[0].player1,
          player2: inserted[0].player2,
        };
        pairMap.set(pairNo, pairInfo);
      } else if (body.sync_names && entry.player1) {
        const p1 = entry.player1.trim();
        const p2 = (entry.player2 || pairInfo.player2).trim();
        if (p1) {
          await sql`
            UPDATE pairs
            SET player1 = ${p1}, player2 = ${p2}, updated_at = now()
            WHERE id = ${pairInfo.id}
          `;
        }
      }

      const scoreVal = Number(entry.score);
      const secVal = toNullableNum(entry.secondary_score);
      const adjVal = toNum(entry.adjustment, 0);
      const rankVal = toNullableNum(entry.rank_in_round);
      const noteVal = (entry.note || "").trim();

      await sql`
        INSERT INTO round_scores (round_id, pair_id, score, secondary_score, adjustment, rank_in_round, note, updated_at)
        VALUES (${id}, ${pairInfo.id}, ${scoreVal}, ${secVal}, ${adjVal}, ${rankVal}, ${noteVal}, now())
        ON CONFLICT (round_id, pair_id)
        DO UPDATE SET
          score = EXCLUDED.score,
          secondary_score = EXCLUDED.secondary_score,
          adjustment = EXCLUDED.adjustment,
          rank_in_round = EXCLUDED.rank_in_round,
          note = EXCLUDED.note,
          updated_at = now()
      `;
      savedCount++;
    }

    const nextStatus = body.status === "in_progress" ? "in_progress" : "completed";
    const sourceFmt = (body.source_format || "manual").slice(0, 40);

    await sql`
      UPDATE rounds
      SET status = ${nextStatus}, source_format = ${sourceFmt}, imported_at = now()
      WHERE id = ${id}
    `;

    await sql`
      INSERT INTO import_logs (event_id, round_id, source_type, filename, rows_imported, summary)
      VALUES (
        ${round.event_id},
        ${id},
        ${sourceFmt},
        ${(body.filename || "").slice(0, 180)},
        ${savedCount},
        ${`Simpan ${savedCount} skor pasangan untuk ronde ${round.label}`}
      )
    `;

    await sql`UPDATE events SET updated_at = now() WHERE id = ${round.event_id}`;

    return NextResponse.json({ ok: true, savedCount });
  } catch (err) {
    console.error("POST /api/rounds/[roundId]/scores error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan skor" },
      { status: 500 }
    );
  }
}
