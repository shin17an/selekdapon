import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  recalculateBoardAndRound,
  type BoardResultDbRow,
} from "@/lib/board-recalc";
import { parseCompactContractScore, roundHalfUp } from "@/lib/bridge";
import { getAdminSupabase, toNum } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
      adj_mode?: "normal" | "mp_fix" | "pct_adj" | "arrow_switch" | "no_play";
      no_play_type?: "pure" | "artificial";
      apply_entire_round?: boolean;
      contract?: string;
      declarer?: string;
      lead_card?: string;
      ns_score?: number;
      use_manual_score?: boolean;
      mp_ns?: number;
      mp_ew?: number;
      pct_ns?: number;
      pct_ew?: number;
      use_manual_mp?: boolean;
      swap_ns_ew?: boolean;
      swap_entire_round?: boolean;
      flip_declarer_compass?: boolean;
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
    const adjMode =
      body.adj_mode ??
      (body.swap_ns_ew
        ? "arrow_switch"
        : body.use_manual_mp
          ? "mp_fix"
          : "normal");

    // Dedicated No Play handler: Pure NP (exclude from boards_played) or Artificial NP (WBF Law 12C2)
    if (adjMode === "no_play") {
      const npType = body.no_play_type === "artificial" ? "artificial" : "pure";
      const applyEntireRound = Boolean(body.apply_entire_round);

      let finalContract = "NP";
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
            {
              error:
                "Persentase No Play Artifisial NS & EW harus antara 0% sampai 100%.",
            },
            { status: 400 }
          );
        }
        const cleanNsPct = roundHalfUp(pctNsVal, 2);
        const cleanEwPct = roundHalfUp(pctEwVal, 2);
        finalContract = `NP ${cleanNsPct}%/${cleanEwPct}%`;
      }

      let targetRows: BoardResultDbRow[] = [existing];
      if (applyEntireRound && existing.round_id) {
        const sameMatchRes = await supabase
          .from("board_results")
          .select("*")
          .eq("event_id", existing.event_id)
          .eq("day_no", existing.day_no)
          .eq("round_id", existing.round_id)
          .eq("ns_pair_id", existing.ns_pair_id)
          .eq("ew_pair_id", existing.ew_pair_id);
        if (sameMatchRes.error) throw new Error(sameMatchRes.error.message);
        if (sameMatchRes.data && sameMatchRes.data.length > 0) {
          targetRows = sameMatchRes.data as BoardResultDbRow[];
        }
      }

      const affectedBoards = new Set<number>();
      for (const row of targetRows) {
        const upd = await supabase
          .from("board_results")
          .update({
            contract: finalContract,
            declarer: "",
            lead_card: "",
            ns_score: 0,
          })
          .eq("id", row.id);
        if (upd.error) throw new Error(upd.error.message);
        affectedBoards.add(toNum(row.board_no));
      }

      const sortedBoards = Array.from(affectedBoards).sort((a, b) => a - b);
      for (const bNo of sortedBoards) {
        await recalculateBoardAndRound({
          eventId: existing.event_id,
          dayNo: toNum(existing.day_no, 1),
          boardNo: bNo,
          roundId: existing.round_id ? toNum(existing.round_id) : null,
        });
      }

      await supabase.from("import_logs").insert({
        event_id: existing.event_id,
        round_id: existing.round_id,
        source_type: "admin_no_play",
        filename: `No Play B${sortedBoards[0]}${sortedBoards.length > 1 ? `–B${sortedBoards[sortedBoards.length - 1]}` : ""} (Sesi ${existing.day_no})`,
        rows_imported: targetRows.length,
        summary: `TD Adjustment No Play (${finalContract}) pada ${targetRows.length} papan (B${sortedBoards.join(", B")}) • Neuberg & klasemen dihitung ulang`,
      });

      return NextResponse.json({
        ok: true,
        message:
          npType === "pure"
            ? `No Play Murni (NP — tidak dihitung ke jumlah papan) diterapkan pada ${targetRows.length} papan (Board ${sortedBoards.join(", ")}). Meja lain otomatis dihitung ulang dengan Neuberg.`
            : `No Play Artifisial (${finalContract}) diterapkan pada ${targetRows.length} papan (Board ${sortedBoards.join(", ")}). Meja lain otomatis dihitung ulang dengan Neuberg.`,
      });
    }

    // Dedicated Arrow Switch handler: swap ns_pair_id <-> ew_pair_id (1 board or entire table's round!)
    if (adjMode === "arrow_switch") {
      const swapEntireRound = Boolean(body.swap_entire_round);
      const flipCompass = Boolean(body.flip_declarer_compass);
      const compassMap: Record<string, string> = {
        N: "E",
        E: "N",
        S: "W",
        W: "S",
      };

      let targetRows: BoardResultDbRow[] = [existing];
      if (swapEntireRound && existing.round_id) {
        const sameMatchRes = await supabase
          .from("board_results")
          .select("*")
          .eq("event_id", existing.event_id)
          .eq("day_no", existing.day_no)
          .eq("round_id", existing.round_id)
          .eq("ns_pair_id", existing.ns_pair_id)
          .eq("ew_pair_id", existing.ew_pair_id);
        if (sameMatchRes.error) throw new Error(sameMatchRes.error.message);
        if (sameMatchRes.data && sameMatchRes.data.length > 0) {
          targetRows = sameMatchRes.data as BoardResultDbRow[];
        }
      }

      const affectedBoards = new Set<number>();
      for (const row of targetRows) {
        const newNsId = toNum(row.ew_pair_id);
        const newEwId = toNum(row.ns_pair_id);

        // Guard against duplicate swapped row on same board
        const dupRes = await supabase
          .from("board_results")
          .select("id")
          .eq("event_id", row.event_id)
          .eq("day_no", row.day_no)
          .eq("board_no", row.board_no)
          .eq("ns_pair_id", newNsId)
          .eq("ew_pair_id", newEwId)
          .neq("id", row.id)
          .maybeSingle();
        if (dupRes.data) {
          return NextResponse.json(
            {
              error: `Board ${row.board_no} sudah memiliki baris dengan posisi NS/EW tertukar tersebut.`,
            },
            { status: 409 }
          );
        }

        const updatePayload: Record<string, unknown> = {
          ns_pair_id: newNsId,
          ew_pair_id: newEwId,
        };

        if (flipCompass && row.declarer && compassMap[row.declarer.toUpperCase()]) {
          const flippedDir = compassMap[row.declarer.toUpperCase()];
          const recalc = parseCompactContractScore(
            toNum(row.board_no),
            row.contract,
            flippedDir
          );
          if (recalc.valid && !recalc.adjusted && !recalc.isNoPlay) {
            updatePayload.declarer = recalc.normalizedDeclarer;
            updatePayload.ns_score = recalc.nsScore;
          } else {
            updatePayload.declarer = flippedDir;
            updatePayload.ns_score = -toNum(row.ns_score, 0);
          }
        }

        const upd = await supabase
          .from("board_results")
          .update(updatePayload)
          .eq("id", row.id);
        if (upd.error) throw new Error(upd.error.message);
        affectedBoards.add(toNum(row.board_no));
      }

      const sortedBoards = Array.from(affectedBoards).sort((a, b) => a - b);
      for (const bNo of sortedBoards) {
        await recalculateBoardAndRound({
          eventId: existing.event_id,
          dayNo: toNum(existing.day_no, 1),
          boardNo: bNo,
          roundId: existing.round_id ? toNum(existing.round_id) : null,
        });
      }

      await supabase.from("import_logs").insert({
        event_id: existing.event_id,
        round_id: existing.round_id,
        source_type: "admin_arrow_switch",
        filename: `Arrow Switch B${sortedBoards[0]}${sortedBoards.length > 1 ? `–B${sortedBoards[sortedBoards.length - 1]}` : ""} (Sesi ${existing.day_no})`,
        rows_imported: targetRows.length,
        summary: `Arrow Switch NS↔EW pada ${targetRows.length} papan (B${sortedBoards.join(", B")})${flipCompass ? " + putar Declarer N↔E/S↔W" : ""} • MP & klasemen dihitung ulang`,
      });

      return NextResponse.json({
        ok: true,
        message: `Arrow Switch (tukar NS ↔ EW) berhasil diterapkan pada ${targetRows.length} papan (Board ${sortedBoards.join(", ")}) dan seluruh MP + klasemen otomatis dihitung ulang.`,
      });
    }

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

    let finalContract = contractInput;
    let finalDeclarer = declarerInput;
    let finalNsScore = existing.ns_score;
    let manualMpOverride: { resultId: number; mpNs: number; mpEw: number } | null =
      null;

    if (adjMode === "mp_fix") {
      const mpNsVal = Number(body.mp_ns);
      const mpEwVal = Number(body.mp_ew);
      if (!Number.isFinite(mpNsVal) || !Number.isFinite(mpEwVal) || mpNsVal < 0 || mpEwVal < 0) {
        return NextResponse.json(
          { error: "Nilai MP Fix NS & EW harus berupa angka >= 0." },
          { status: 400 }
        );
      }
      finalContract = contractInput || "ADJ";
      if (!/^(ADJ|PEN|AVE|A[+=-])/i.test(finalContract)) {
        finalContract = `ADJ (${finalContract})`;
      }
      finalDeclarer = "";
      finalNsScore = 0;
      manualMpOverride = {
        resultId: id,
        mpNs: roundHalfUp(mpNsVal, 2),
        mpEw: roundHalfUp(mpEwVal, 2),
      };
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
          { error: "Persentase TD Adjustment NS & EW harus antara 0% sampai 100%." },
          { status: 400 }
        );
      }
      const evRes = await supabase
        .from("events")
        .select("neuberg_top")
        .eq("id", existing.event_id)
        .single();
      const topMp = toNum(evRes.data?.neuberg_top, existing.neuberg_top || 10);
      const cleanNsPct = roundHalfUp(pctNsVal, 2);
      const cleanEwPct = roundHalfUp(pctEwVal, 2);
      finalContract = `${cleanNsPct}%/${cleanEwPct}%`;
      finalDeclarer = "";
      finalNsScore = 0;
      manualMpOverride = {
        resultId: id,
        mpNs: roundHalfUp((cleanNsPct / 100) * topMp, 2),
        mpEw: roundHalfUp((cleanEwPct / 100) * topMp, 2),
      };
    } else {
      const parsed = parseCompactContractScore(
        existing.board_no,
        contractInput,
        declarerInput
      );

      finalContract = parsed.valid ? parsed.normalizedContract : contractInput;
      finalDeclarer = parsed.valid ? parsed.normalizedDeclarer : declarerInput;
      finalNsScore = parsed.nsScore;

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
              "Format kontrak tidak dikenali. Contoh valid: 4S=, 3NT+1, 4Cx-2, PASS, NP, A+, A=, A-, 40%/40% — atau pilih mode No Play / TD Adj.",
          },
          { status: 400 }
        );
      }

      if (finalContract === "PASS" || parsed.adjusted || parsed.isNoPlay) {
        finalDeclarer = "";
      }

      if (
        body.use_manual_mp &&
        body.mp_ns !== undefined &&
        body.mp_ew !== undefined &&
        Number.isFinite(Number(body.mp_ns)) &&
        Number.isFinite(Number(body.mp_ew))
      ) {
        manualMpOverride = {
          resultId: id,
          mpNs: roundHalfUp(Number(body.mp_ns), 2),
          mpEw: roundHalfUp(Number(body.mp_ew), 2),
        };
      }
    }

    const updRow = await supabase
      .from("board_results")
      .update({
        contract: finalContract,
        declarer: finalDeclarer,
        lead_card: adjMode === "normal" ? leadCard : "",
        ns_score: finalNsScore,
      })
      .eq("id", id);

    if (updRow.error) throw new Error(updRow.error.message);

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
      summary: `Edit skor Board ${existing.board_no} (${adjMode}): ${existing.contract} ${existing.declarer} -> ${finalContract}${
        manualMpOverride
          ? ` [MP ${manualMpOverride.mpNs}/${manualMpOverride.mpEw}]`
          : ` [NS ${finalNsScore}]`
      } • Hitung ulang ${recalculatedTables} meja`,
    });

    return NextResponse.json({
      ok: true,
      message: manualMpOverride
        ? `TD Adjustment Board ${existing.board_no} (${finalContract} • MP ${manualMpOverride.mpNs} / ${manualMpOverride.mpEw}) disimpan & ${recalculatedTables} meja + klasemen dihitung ulang.`
        : `Skor Board ${existing.board_no} diperbarui (${finalContract}${finalDeclarer ? ` oleh ${finalDeclarer}` : ""}, NS ${finalNsScore >= 0 ? `+${finalNsScore}` : finalNsScore}) dan MP ${recalculatedTables} meja + klasemen otomatis dihitung ulang.`,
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
