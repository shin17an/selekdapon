import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSql, toNum } from "@/lib/db";

const VALID_STATUS = new Set(["scheduled", "in_progress", "completed"]);

export async function PATCH(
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
      day_name?: string;
      start_time?: string;
      end_time?: string;
      board_start?: number;
      board_end?: number;
      status?: string;
      notes?: string;
    };

    if (body.status && !VALID_STATUS.has(body.status)) {
      return NextResponse.json({ error: "Status ronde tidak valid" }, { status: 400 });
    }

    const sql = getSql();
    await sql`
      UPDATE rounds
      SET
        day_name = COALESCE(${body.day_name ?? null}, day_name),
        start_time = COALESCE(${body.start_time ?? null}, start_time),
        end_time = COALESCE(${body.end_time ?? null}, end_time),
        board_start = COALESCE(${body.board_start ?? null}, board_start),
        board_end = COALESCE(${body.board_end ?? null}, board_end),
        status = COALESCE(${body.status ?? null}, status),
        notes = COALESCE(${body.notes ?? null}, notes)
      WHERE id = ${id}
    `;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/rounds/[roundId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal update ronde" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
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

    const sql = getSql();
    await sql`DELETE FROM round_scores WHERE round_id = ${id}`;
    await sql`
      UPDATE rounds
      SET status = 'scheduled', source_format = NULL, imported_at = NULL
      WHERE id = ${id}
    `;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/rounds/[roundId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal reset skor ronde" },
      { status: 500 }
    );
  }
}
