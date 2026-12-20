import { NextRequest, NextResponse } from "next/server";
import { getEventDashboard } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const event = request.nextUrl.searchParams.get("event") || "putra";
    const scorerScope = request.nextUrl.searchParams.get("scope") === "scorer";
    const data = await getEventDashboard(event, { scorerScope });
    // Public dashboard responses are identical for all visitors (Fair-Play + Blackout enforced)
    // so Vercel Edge CDN can cache them for 15s (cuts Fast Origin Transfer & DB reads by ~90%+).
    // Admin /scorer scope MUST remain strictly private & uncached.
    const cacheHeader = scorerScope
      ? "private, no-store, max-age=0"
      : "public, max-age=0, s-maxage=15, stale-while-revalidate=30";
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": cacheHeader,
        ...(scorerScope ? {} : { "CDN-Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }),
      },
    });
  } catch (err) {
    console.error("GET /api/dashboard error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data" },
      { status: 500 }
    );
  }
}
