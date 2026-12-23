import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/db";
import { isValidEventId } from "@/lib/types";

const VALID_SCORING = new Set(["VP", "IMP", "MP%", "Cross-IMP"]);
const VALID_SECONDARY = new Set(["", "VP", "IMP", "MP", "MP%"]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { eventId } = await context.params;
    if (!isValidEventId(eventId)) {
      return NextResponse.json({ error: "Event tidak valid" }, { status: 400 });
    }
    const body = (await request.json()) as {
      name?: string;
      subtitle?: string;
      scoring_unit?: string;
      secondary_unit?: string;
      higher_is_better?: boolean;
      qualify_count?: number;
      boards_per_round?: number;
      hide_live_boards?: boolean;
      freeze_after_round?: number | null;
    };

    if (body.scoring_unit && !VALID_SCORING.has(body.scoring_unit)) {
      return NextResponse.json(
        { error: "scoring_unit tidak valid" },
        { status: 400 }
      );
    }
    if (
      body.secondary_unit !== undefined &&
      !VALID_SECONDARY.has(body.secondary_unit)
    ) {
      return NextResponse.json(
        { error: "secondary_unit tidak valid" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.name !== undefined) patch.name = body.name;
    if (body.subtitle !== undefined) patch.subtitle = body.subtitle;
    if (body.scoring_unit !== undefined) patch.scoring_unit = body.scoring_unit;
    if (body.secondary_unit !== undefined)
      patch.secondary_unit = body.secondary_unit;
    if (body.higher_is_better !== undefined)
      patch.higher_is_better = body.higher_is_better;
    if (body.qualify_count !== undefined)
      patch.qualify_count = body.qualify_count;
    if (body.boards_per_round !== undefined)
      patch.boards_per_round = body.boards_per_round;
    if (body.hide_live_boards !== undefined)
      patch.hide_live_boards = Boolean(body.hide_live_boards);
    if (body.freeze_after_round !== undefined) {
      if (body.freeze_after_round === null || body.freeze_after_round === 0) {
        patch.freeze_after_round = null;
      } else {
        const n = Math.floor(Number(body.freeze_after_round));
        patch.freeze_after_round = Number.isFinite(n) && n >= 1 ? n : null;
      }
    }

    const supabase = await getAdminSupabase();
    const { error } = await supabase
      .from("events")
      .update(patch)
      .eq("id", eventId);
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/events/[eventId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal update event" },
      { status: 500 }
    );
  }
}
