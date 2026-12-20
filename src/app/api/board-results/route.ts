import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { recalculateBoardAndRound } from "@/lib/board-recalc";
import { parseCompactContractScore, roundHalfUp } from "@/lib/bridge";
import { getAdminSupabase, toNum } from "@/lib/db";
import { getRoundNoForSessionBoard } from "@/lib/sessions";
import type { EventId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/board-results
 * Admin endpoint to insert a missing Traveller row (e.g. a No Play table that was
 * never entered into Bridgemate, or manual TD Adjustment / contract entry), for either
 * 1 board or all boards of that round.
 */
export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      event_id?: EventId;
      day_no?: number;
      board_no?: number;
      ns_pair_id?: number;
      ew_pair_id?: number;
      adj_mode?: "no_play" | "pct_adj" | "normal";
      no_play_type?: "pure" | "artificial";
      apply_entire_round?: boolean;
      contract?: string;
      declarer?: string;
      lead_card?: string;
      pct_ns?: number;
      pct_ew?: number;
    };

    const eventId = body.event_id;
    const dayNo = Math.floor(toNum(body.day_no, 0));
    const boardNo = Math.floor(toNum(body.board_no, 0));
    const nsPairId = Math.floor(toNum(body.ns_pair_id, 0));
    const ewPairId = Math.floor(toNum(body.ew_pair_id, 0));

    if (eventId !== "putra" && eventId !== "putri") {
      return NextResponse.json(
        { error: "Kategori event tidak valid." },
        { status: 400 }
      );
    }
    if (dayNo < 1 || dayNo > 4 || boardNo < 1) {
      return NextResponse.json(
        { error: "Nomor sesi atau nomor papan tidak valid." },
        { status: 400 }
      );
    }
    if (nsPairId < 1 || ewPairId < 1 || nsPairId === ewPairId) {
      return NextResponse.json(
        { error: "Pilih dua pasangan NS dan EW yang berbeda." },
        { status: 400 }
      );
    }

    const supabase = await getAdminSupabase();
    const evRes = await supabase
      .from("events")
      .select("id, boards_per_round, neuberg_top")
      .eq("id", eventId)
      .single();
    if (evRes.error || !evRes.data) {
      return NextResponse.json(
        { error: "Event tidak ditemukan." },
        { status: 404 }
      );
    }

    const boardsPerRound = toNum(evRes.data.boards_per_round, 6);
    const topMp = toNum(evRes.data.neuberg_top, 10);
    const overallRoundNo = getRoundNoForSessionBoard(
      eventId,
      dayNo,
      boardNo,
      boardsPerRound
    );

    const roundRes = await supabase
      .from("rounds")
      .select("id, label, status")
      .eq("event_id", eventId)
      .eq("round_no", overallRoundNo)
      .maybeSingle();
    if (roundRes.error) throw new Error(roundRes.error.message);
    const roundId = roundRes.data ? toNum(roundRes.data.id) : null;

    const adjMode = body.adj_mode ?? "no_play";
    const applyEntireRound =
      Boolean(body.apply_entire_round) && adjMode !== "normal";

    let finalContract = "NP";
    let finalDeclarer = "";
    let finalLead = "";
    let finalNsScore = 0;

    if (adjMode === "no_play") {
      const npType = body.no_play_type === "artificial" ? "artificial" : "pure";
      if (npType === "artificial") {
        const pctNsVal = Number(body.pct_ns);
        const pctEwVal = Number(body.pct_ew);
        if (
          !Number.isFinite(pctNsVal) ||
          !Number.isFinite(pctEwVal) ||
          pctNsVal < 0 ||
          pctNsVal > 100 ||
          pctEwVal < 0 ||
          pctEwVal > 100
        ) {
          return NextResponse.json(
            { error: "Persentase No Play Artifisial harus antara 0%–100%." },
            { status: 400 }
          );
        }
        finalContract = `NP ${roundHalfUp(pctNsVal, 2)}%/${roundHalfUp(pctEwVal, 2)}%`;
      } else {
        finalContract = "NP";
      }
    } else if (adjMode === "pct_adj") {
      const pctNsVal = Number(body.pct_ns);
      const pctEwVal = Number(body.pct_ew);
      if (
        !Number.isFinite(pctNsVal) ||
        !Number.isFinite(pctEwVal) ||
        pctNsVal < 0 ||
        pctNsVal > 100 ||
        pctEwVal < 0 ||
        pctEwVal > 100
      ) {
        return NextResponse.json(
          { error: "Persentase TD Adjustment harus antara 0%–100%." },
          { status: 400 }
        );
      }
      finalContract = `${roundHalfUp(pctNsVal, 2)}%/${roundHalfUp(pctEwVal, 2)}%`;
    } else {
      const parsed = parseCompactContractScore(
        boardNo,
        String(body.contract ?? ""),
        String(body.declarer ?? "N")
      );
      if (!parsed.valid) {
        return NextResponse.json(
          {
            error:
              "Format kontrak tidak dikenali. Contoh: 4S=, 3NT+1, 4Cx-2, PASS, NP.",
          },
          { status: 400 }
        );
      }
      finalContract = parsed.normalizedContract;
      finalDeclarer =
        parsed.adjusted || parsed.isNoPlay || finalContract === "PASS"
          ? ""
          : parsed.normalizedDeclarer;
      finalLead = String(body.lead_card ?? "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");
      finalNsScore = parsed.nsScore;
    }

    // Target board numbers: either single board or entire local round (e.g. 6 or 8 boards)
    const localRoundIdx = Math.floor((boardNo - 1) / boardsPerRound);
    const targetBoards: number[] = applyEntireRound
      ? Array.from(
          { length: boardsPerRound },
          (_, i) => localRoundIdx * boardsPerRound + i + 1
        )
      : [boardNo];

    const upsertRows = targetBoards.map((bNo) => ({
      event_id: eventId,
      round_id: roundId,
      day_no: dayNo,
      board_no: bNo,
      ns_pair_id: nsPairId,
      ew_pair_id: ewPairId,
      contract: finalContract,
      declarer: finalDeclarer,
      lead_card: finalLead,
      ns_score: finalNsScore,
      mp_ns: 0,
      mp_ew: 0,
      pct_ns: 0,
      pct_ew: 0,
      neuberg_top: topMp,
    }));

    const up = await supabase
      .from("board_results")
      .upsert(upsertRows, {
        onConflict: "event_id,day_no,board_no,ns_pair_id,ew_pair_id",
      });
    if (up.error) throw new Error(up.error.message);

    for (const bNo of targetBoards) {
      await recalculateBoardAndRound({
        eventId,
        dayNo,
        boardNo: bNo,
        roundId,
      });
    }

    await supabase.from("import_logs").insert({
      event_id: eventId,
      round_id: roundId,
      source_type: adjMode === "no_play" ? "admin_no_play" : "admin_traveller_add",
      filename: `Tambah ${finalContract} B${targetBoards[0]}${targetBoards.length > 1 ? `–B${targetBoards[targetBoards.length - 1]}` : ""} (Sesi ${dayNo})`,
      rows_imported: targetBoards.length,
      summary: `Tambah baris meja (${finalContract}) pada Board ${targetBoards.join(", ")} • Neuberg & klasemen otomatis dihitung ulang`,
    });

    return NextResponse.json({
      ok: true,
      message: `Baris meja (${finalContract}) berhasil ditambahkan pada ${targetBoards.length} papan (Board ${targetBoards.join(", ")}) dan seluruh MP Neuberg + klasemen otomatis dihitung ulang.`,
    });
  } catch (err) {
    console.error("POST /api/board-results error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menambahkan baris traveller.",
      },
      { status: 500 }
    );
  }
}
