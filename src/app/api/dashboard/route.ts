import { NextRequest, NextResponse } from "next/server";
import { getEventDashboard } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const event = request.nextUrl.searchParams.get("event") || "putra";
    const scorerScope = request.nextUrl.searchParams.get("scope") === "scorer";
    const data = await getEventDashboard(event, { scorerScope });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err) {
    console.error("GET /api/dashboard error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data" },
      { status: 500 }
    );
  }
}
