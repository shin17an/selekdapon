import BridgeTournamentApp from "@/components/BridgeTournamentApp";
import { isAdminAuthenticated } from "@/lib/auth";
import { getEventDashboard } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const sp = await searchParams;
  const eventId = sp.event === "putri" ? "putri" : "putra";

  const [initialData, initialIsAdmin] = await Promise.all([
    getEventDashboard(eventId),
    isAdminAuthenticated(),
  ]);

  return (
    <BridgeTournamentApp
      initialData={initialData}
      initialIsAdmin={initialIsAdmin}
    />
  );
}
