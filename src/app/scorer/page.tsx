import type { Metadata } from "next";
import ScorerPageClient from "@/components/ScorerPageClient";
import { isAdminAuthenticated } from "@/lib/auth";
import { getEventDashboard } from "@/lib/data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Panel Scorer / TD — Seleksi Pra PON Jatim 2026",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ScorerPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string; roundId?: string }>;
}) {
  const sp = await searchParams;
  const eventId = sp.event === "putri" ? "putri" : "putra";
  const roundId = sp.roundId ? Number(sp.roundId) : null;

  const [initialData, initialIsAdmin] = await Promise.all([
    getEventDashboard(eventId, { scorerScope: true }),
    isAdminAuthenticated(),
  ]);

  return (
    <ScorerPageClient
      initialData={initialData}
      initialIsAdmin={initialIsAdmin}
      initialRoundId={roundId && Number.isFinite(roundId) ? roundId : null}
    />
  );
}
