import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase, toNum } from "@/lib/db";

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
      return NextResponse.json(
        { error: "Status ronde tidak valid" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (body.day_name !== undefined) patch.day_name = body.day_name;
    if (body.start_time !== undefined) patch.start_time = body.start_time;
    if (body.end_time !== undefined) patch.end_time = body.end_time;
    if (body.board_start !== undefined) patch.board_start = body.board_start;
    if (body.board_end !== undefined) patch.board_end = body.board_end;
    if (body.status !== undefined) patch.status = body.status;
    if (body.notes !== undefined) patch.notes = body.notes;

    const supabase = await getAdminSupabase();
    const { error } = await supabase.from("rounds").update(patch).eq("id", id);
    if (error) throw new Error(error.message);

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

    const supabase = await getAdminSupabase();
    const delScores = await supabase
      .from("round_scores")
      .delete()
      .eq("round_id", id);
    if (delScores.error) throw new Error(delScores.error.message);

    const updRound = await supabase
      .from("rounds")
      .update({ status: "scheduled", source_format: null, imported_at: null })
      .eq("id", id);
    if (updRound.error) throw new Error(updRound.error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/rounds/[roundId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal reset skor ronde" },
      { status: 500 }
    );
  }
}
