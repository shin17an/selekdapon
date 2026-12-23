import BridgeTournamentApp from "@/components/BridgeTournamentApp";
import { isAdminAuthenticated } from "@/lib/auth";
import { getEventDashboard } from "@/lib/data";
import { parseEventId } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const sp = await searchParams;
  const eventId = parseEventId(sp.event);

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
