import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase, toNullableNum, toNum } from "@/lib/db";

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

    const supabase = await getAdminSupabase();
    const roundRes = await supabase
      .from("rounds")
      .select("id, event_id, label")
      .eq("id", id)
      .single();
    if (roundRes.error || !roundRes.data) {
      return NextResponse.json(
        { error: "Ronde tidak ditemukan" },
        { status: 404 }
      );
    }
    const round = roundRes.data as { id: number; event_id: string; label: string };

    const pairsRes = await supabase
      .from("pairs")
      .select("id, pair_no, player1, player2")
      .eq("event_id", round.event_id);
    if (pairsRes.error) throw new Error(pairsRes.error.message);

    const pairMap = new Map<
      number,
      { id: number; player1: string; player2: string }
    >();
    for (const p of (pairsRes.data ?? []) as {
      id: number;
      pair_no: number;
      player1: string;
      player2: string;
    }[]) {
      pairMap.set(toNum(p.pair_no), {
        id: toNum(p.id),
        player1: p.player1,
        player2: p.player2,
      });
    }

    const scoreRowsToUpsert: Record<string, unknown>[] = [];
    const nowIso = new Date().toISOString();

    for (const entry of entries) {
      const pairNo = Math.floor(toNum(entry.pair_no, 0));
      if (pairNo < 1) continue;
      if (
        entry.score === null ||
        entry.score === undefined ||
        !Number.isFinite(Number(entry.score))
      ) {
        continue;
      }

      let pairInfo = pairMap.get(pairNo);
      if (!pairInfo) {
        const p1 = (entry.player1 || `Pemain ${pairNo}A`).trim();
        const p2 = (entry.player2 || `Pemain ${pairNo}B`).trim();
        const ins = await supabase
          .from("pairs")
          .upsert(
            {
              event_id: round.event_id,
              pair_no: pairNo,
              player1: p1,
              player2: p2,
              updated_at: nowIso,
            },
            { onConflict: "event_id,pair_no" }
          )
          .select("id, player1, player2")
          .single();
        if (ins.error || !ins.data) throw new Error(ins.error?.message || "Gagal buat pasangan");
        pairInfo = {
          id: toNum(ins.data.id),
          player1: String(ins.data.player1),
          player2: String(ins.data.player2),
        };
        pairMap.set(pairNo, pairInfo);
      } else if (body.sync_names && entry.player1) {
        const p1 = entry.player1.trim();
        const p2 = (entry.player2 || pairInfo.player2).trim();
        if (p1) {
          await supabase
            .from("pairs")
            .update({ player1: p1, player2: p2, updated_at: nowIso })
            .eq("id", pairInfo.id);
        }
      }

      scoreRowsToUpsert.push({
        round_id: id,
        pair_id: pairInfo.id,
        score: Number(entry.score),
        secondary_score: toNullableNum(entry.secondary_score),
        adjustment: toNum(entry.adjustment, 0),
        rank_in_round: toNullableNum(entry.rank_in_round),
        note: (entry.note || "").trim(),
        updated_at: nowIso,
      });
    }

    if (scoreRowsToUpsert.length > 0) {
      const up = await supabase
        .from("round_scores")
        .upsert(scoreRowsToUpsert, { onConflict: "round_id,pair_id" });
      if (up.error) throw new Error(up.error.message);
    }

    const nextStatus = body.status === "in_progress" ? "in_progress" : "completed";
    const sourceFmt = (body.source_format || "manual").slice(0, 40);

    await supabase
      .from("rounds")
      .update({
        status: nextStatus,
        source_format: sourceFmt,
        imported_at: nowIso,
      })
      .eq("id", id);

    await supabase.from("import_logs").insert({
      event_id: round.event_id,
      round_id: id,
      source_type: sourceFmt,
      filename: (body.filename || "").slice(0, 180),
      rows_imported: scoreRowsToUpsert.length,
      summary: `Simpan ${scoreRowsToUpsert.length} skor pasangan untuk ronde ${round.label}`,
    });

    await supabase
      .from("events")
      .update({ updated_at: nowIso })
      .eq("id", round.event_id);

    return NextResponse.json({ ok: true, savedCount: scoreRowsToUpsert.length });
  } catch (err) {
    console.error("POST /api/rounds/[roundId]/scores error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan skor" },
      { status: 500 }
    );
  }
}
