import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSql, toNum } from "@/lib/db";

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
    if (eventId !== "putra" && eventId !== "putri") {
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

    const sql = getSql();
    for (const p of list) {
      const pairNo = Math.floor(toNum(p.pair_no, 0));
      if (pairNo < 1) continue;
      const p1 = (p.player1 || `Pemain ${pairNo}A`).trim();
      const p2 = (p.player2 || `Pemain ${pairNo}B`).trim();
      const club = (p.club || "").trim();
      const carryover = toNum(p.carryover, 0);
      const penalty = toNum(p.penalty, 0);
      const notes = (p.notes || "").trim();

      await sql`
        INSERT INTO pairs (event_id, pair_no, player1, player2, club, carryover, penalty, notes, is_active)
        VALUES (${eventId}, ${pairNo}, ${p1}, ${p2}, ${club}, ${carryover}, ${penalty}, ${notes}, true)
        ON CONFLICT (event_id, pair_no)
        DO UPDATE SET
          player1 = EXCLUDED.player1,
          player2 = EXCLUDED.player2,
          club = CASE WHEN EXCLUDED.club <> '' THEN EXCLUDED.club ELSE pairs.club END,
          carryover = EXCLUDED.carryover,
          penalty = EXCLUDED.penalty,
          notes = EXCLUDED.notes,
          is_active = true,
          updated_at = now()
      `;
    }

    return NextResponse.json({ ok: true, count: list.length });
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
      id: number;
      pair_no?: number;
      player1?: string;
      player2?: string;
      club?: string;
      carryover?: number;
      penalty?: number;
      notes?: string;
      is_active?: boolean;
    };

    const id = Math.floor(toNum(body.id, 0));
    if (id < 1) {
      return NextResponse.json({ error: "ID pasangan tidak valid" }, { status: 400 });
    }

    const sql = getSql();
    await sql`
      UPDATE pairs
      SET
        pair_no = COALESCE(${body.pair_no ?? null}, pair_no),
        player1 = COALESCE(${body.player1?.trim() ?? null}, player1),
        player2 = COALESCE(${body.player2?.trim() ?? null}, player2),
        club = COALESCE(${body.club !== undefined ? body.club.trim() : null}, club),
        carryover = COALESCE(${body.carryover ?? null}, carryover),
        penalty = COALESCE(${body.penalty ?? null}, penalty),
        notes = COALESCE(${body.notes !== undefined ? body.notes.trim() : null}, notes),
        is_active = COALESCE(${body.is_active ?? null}, is_active),
        updated_at = now()
      WHERE id = ${id}
    `;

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
      return NextResponse.json({ error: "ID pasangan tidak valid" }, { status: 400 });
    }
    const sql = getSql();
    await sql`DELETE FROM pairs WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/pairs error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus pasangan" },
      { status: 500 }
    );
  }
}
