import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/db";
import {
  parseBosPdfBuffer,
  parseJsonHandRecords,
  parsePbnText,
  type ParsedHandDeal,
} from "@/lib/hand-record-parser";
import { getSessionByDayNo } from "@/lib/sessions";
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

    if (!file) {
      return NextResponse.json(
        { error: "File Hand Record (.pdf BOS, .pbn, atau .json) wajib diunggah." },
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
    const ext = file.name.toLowerCase().split(".").pop() || "";

    let deals: ParsedHandDeal[] = [];
    let sourceType = "hand_records_pbn";

    if (ext === "pdf") {
      const bytes = new Uint8Array(await file.arrayBuffer());
      deals = await parseBosPdfBuffer(bytes);
      sourceType = "hand_records_pdf";
    } else if (ext === "pbn") {
      const text = await file.text();
      deals = parsePbnText(text);
      sourceType = "hand_records_pbn";
    } else if (ext === "json") {
      const text = await file.text();
      deals = parseJsonHandRecords(text);
      sourceType = "hand_records_json";
    } else {
      return NextResponse.json(
        {
          error:
            "Format file tidak didukung. Gunakan file BOS PDF (.pdf), PBN (.pbn), atau JSON (.json).",
        },
        { status: 400 }
      );
    }

    if (deals.length === 0) {
      return NextResponse.json(
        {
          error:
            "Tidak ada papan hand record yang berhasil dibaca dari file ini. Pastikan format BOS PDF / PBN valid.",
        },
        { status: 400 }
      );
    }

    const supabase = await getAdminSupabase();
    const session = getSessionByDayNo(eventId, dayNo);

    const rows = deals.map((d) => ({
      event_id: eventId,
      day_no: dayNo,
      board_no: d.board_no,
      dealer: d.dealer,
      vulnerability: d.vulnerability,
      north_s: d.hands.N.S,
      north_h: d.hands.N.H,
      north_d: d.hands.N.D,
      north_c: d.hands.N.C,
      east_s: d.hands.E.S,
      east_h: d.hands.E.H,
      east_d: d.hands.E.D,
      east_c: d.hands.E.C,
      south_s: d.hands.S.S,
      south_h: d.hands.S.H,
      south_d: d.hands.S.D,
      south_c: d.hands.S.C,
      west_s: d.hands.W.S,
      west_h: d.hands.W.H,
      west_d: d.hands.W.D,
      west_c: d.hands.W.C,
      hcp_n: d.hcp.N,
      hcp_e: d.hcp.E,
      hcp_s: d.hcp.S,
      hcp_w: d.hcp.W,
      dd_makeables: d.dd_makeables,
      opt_result: d.opt_result,
    }));

    const up = await supabase
      .from("board_deals")
      .upsert(rows, { onConflict: "event_id,day_no,board_no" });
    if (up.error) throw new Error(up.error.message);

    const minB = deals[0].board_no;
    const maxB = deals[deals.length - 1].board_no;

    await supabase.from("import_logs").insert({
      event_id: eventId,
      round_id: null,
      source_type: sourceType,
      filename: file.name.slice(0, 180),
      rows_imported: deals.length,
      summary: `Upload Hand Record ${session.shortLabel}: ${deals.length} papan (B${minB}–B${maxB}, lolos checksum 52 kartu)`,
    });

    await supabase
      .from("events")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", eventId);

    return NextResponse.json({
      ok: true,
      dayNo,
      boardsImported: deals.length,
      boardRange: `${minB}-${maxB}`,
      message: `Berhasil mengimpor ${deals.length} Hand Record (Papan ${minB}–${maxB}) untuk ${session.shortLabel} dari ${file.name} (terverifikasi 52 kartu/papan).`,
    });
  } catch (err) {
    console.error("POST /api/import/hand-records error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengimpor file Hand Record.",
      },
      { status: 500 }
    );
  }
}
