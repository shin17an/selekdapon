import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSql } from "@/lib/db";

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
    if (eventId !== "putra" && eventId !== "putri") {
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

    const sql = getSql();
    await sql`
      UPDATE events
      SET
        name = COALESCE(${body.name ?? null}, name),
        subtitle = COALESCE(${body.subtitle ?? null}, subtitle),
        scoring_unit = COALESCE(${body.scoring_unit ?? null}, scoring_unit),
        secondary_unit = COALESCE(${body.secondary_unit ?? null}, secondary_unit),
        higher_is_better = COALESCE(${body.higher_is_better ?? null}, higher_is_better),
        qualify_count = COALESCE(${body.qualify_count ?? null}, qualify_count),
        boards_per_round = COALESCE(${body.boards_per_round ?? null}, boards_per_round),
        updated_at = now()
      WHERE id = ${eventId}
    `;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/events/[eventId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal update event" },
      { status: 500 }
    );
  }
}
