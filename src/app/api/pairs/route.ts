import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase, toNum } from "@/lib/db";
import { isValidEventId } from "@/lib/types";

interface PairInput {
  pair_no: number;
  player1: string;
  player2: string;
  club?: string;
  carryover?: number;
  penalty?: number;
  notes?: string;
}

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      event_id: string;
      pairs?: PairInput[];
      pair?: PairInput;
    };
    const eventId = body.event_id;
    if (!isValidEventId(eventId)) {
      return NextResponse.json({ error: "event_id tidak valid" }, { status: 400 });
    }

    const list: PairInput[] = body.pairs
      ? body.pairs
      : body.pair
        ? [body.pair]
        : [];
    if (list.length === 0) {
      return NextResponse.json(
        { error: "Data pasangan kosong" },
        { status: 400 }
      );
    }

    const rows = list
      .filter((p) => Math.floor(toNum(p.pair_no, 0)) >= 1)
      .map((p) => {
        const pairNo = Math.floor(toNum(p.pair_no, 0));
        return {
          event_id: eventId,
          pair_no: pairNo,
          player1: (p.player1 || `Pemain ${pairNo}A`).trim(),
          player2: (p.player2 || `Pemain ${pairNo}B`).trim(),
          club: (p.club || "").trim(),
          carryover: toNum(p.carryover, 0),
          penalty: toNum(p.penalty, 0),
          notes: (p.notes || "").trim(),
          is_active: true,
          updated_at: new Date().toISOString(),
        };
      });

    const supabase = await getAdminSupabase();
    const { error } = await supabase
      .from("pairs")
      .upsert(rows, { onConflict: "event_id,pair_no" });
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true, count: rows.length });
  } catch (err) {
    console.error("POST /api/pairs error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan pasangan" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      id?: number;
      pair_no?: number;
      rr2_pair_no?: number | null;
      player1?: string;
      player2?: string;
      club?: string;
      carryover?: number;
      penalty?: number;
      notes?: string;
      is_active?: boolean;
      rr2_mappings?: { id: number; rr2_pair_no: number | null }[];
    };

    const supabase = await getAdminSupabase();

    // Bulk RR2 pair-number mapping save with duplicate check
    if (Array.isArray(body.rr2_mappings)) {
      const seen = new Set<number>();
      for (const item of body.rr2_mappings) {
        if (item.rr2_pair_no !== null && item.rr2_pair_no !== undefined) {
          const n = Math.floor(toNum(item.rr2_pair_no, 0));
          if (n < 1) {
            return NextResponse.json(
              { error: "Nomor pair RR2 harus bilangan bulat >= 1." },
              { status: 400 }
            );
          }
          if (seen.has(n)) {
            return NextResponse.json(
              { error: `Nomor pair RR2 #${n} duplikat! Setiap pasangan harus memiliki nomor unik.` },
              { status: 400 }
            );
          }
          seen.add(n);
        }
      }

      const nowIso = new Date().toISOString();
      await Promise.all(
        body.rr2_mappings.map(async (item) => {
          const id = Math.floor(toNum(item.id, 0));
          if (id < 1) return;
          const val =
            item.rr2_pair_no === null || item.rr2_pair_no === undefined
              ? null
              : Math.floor(toNum(item.rr2_pair_no, 0));
          const { error } = await supabase
            .from("pairs")
            .update({ rr2_pair_no: val, updated_at: nowIso })
            .eq("id", id);
          if (error) throw new Error(error.message);
        })
      );

      return NextResponse.json({ ok: true, count: body.rr2_mappings.length });
    }

    const id = Math.floor(toNum(body.id, 0));
    if (id < 1) {
      return NextResponse.json(
        { error: "ID pasangan tidak valid" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.pair_no !== undefined) patch.pair_no = body.pair_no;
    if (body.rr2_pair_no !== undefined) {
      patch.rr2_pair_no =
        body.rr2_pair_no === null ? null : Math.floor(toNum(body.rr2_pair_no, 0));
    }
    if (body.player1 !== undefined) patch.player1 = body.player1.trim();
    if (body.player2 !== undefined) patch.player2 = body.player2.trim();
    if (body.club !== undefined) patch.club = body.club.trim();
    if (body.carryover !== undefined) patch.carryover = body.carryover;
    if (body.penalty !== undefined) patch.penalty = body.penalty;
    if (body.notes !== undefined) patch.notes = body.notes.trim();
    if (body.is_active !== undefined) patch.is_active = body.is_active;

    const { error } = await supabase.from("pairs").update(patch).eq("id", id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/pairs error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengubah pasangan" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const idParam = request.nextUrl.searchParams.get("id");
    const id = Math.floor(toNum(idParam, 0));
    if (id < 1) {
      return NextResponse.json(
        { error: "ID pasangan tidak valid" },
        { status: 400 }
      );
    }
    const supabase = await getAdminSupabase();
    const { error } = await supabase.from("pairs").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/pairs error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus pasangan" },
      { status: 500 }
    );
  }
}
