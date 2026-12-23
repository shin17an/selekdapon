import { isAdminAuthenticated } from "./auth";
import { computeStandings } from "./bridge";
import { getAdminSupabase, getPublicSupabase, toNullableNum, toNum } from "./db";
import { getRoundNoForSessionBoard } from "./sessions";
import {
  parseEventId,
  type BoardDealRow,
  type BoardResultRow,
  type DDMakeables,
  type EventConfig,
  type EventDashboardData,
  type EventId,
  type ImportLogRow,
  type PairRow,
  type RoundRow,
  type RoundScoreRow,
  type RoundStatus,
  type ScoringUnit,
  type SeatKey,
  type SecondaryUnit,
} from "./types";

function mapEvent(row: Record<string, unknown>): EventConfig {
  return {
    id: String(row.id) as EventId,
    name: String(row.name),
    subtitle: String(row.subtitle ?? ""),
    venue: String(row.venue ?? "Surabaya, 18-20 Desember 2026"),
    organizer: String(
      row.organizer ?? "GABSI Jawa Timur • Seleksi Pra PON Jatim 2026"
    ),
    rr_count: toNum(row.rr_count, 2),
    rounds_per_rr: toNum(row.rounds_per_rr, 13),
    boards_per_round: toNum(row.boards_per_round, 6),
    neuberg_top: toNum(row.neuberg_top, 10),
    max_mp_per_round: toNum(row.max_mp_per_round, 60),
    scoring_unit: String(row.scoring_unit) as ScoringUnit,
    secondary_unit: String(row.secondary_unit ?? "") as SecondaryUnit,
    higher_is_better: Boolean(row.higher_is_better),
    qualify_count: toNum(row.qualify_count, 4),
    hide_live_boards:
      row.hide_live_boards === undefined ? true : Boolean(row.hide_live_boards),
    freeze_after_round: toNullableNum(row.freeze_after_round),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function getEventDashboard(
  rawEventId: string,
  options?: { scorerScope?: boolean }
): Promise<EventDashboardData> {
  const eventId: EventId = parseEventId(rawEventId);
  const adminAuthed = await isAdminAuthenticated();
  // Only the dedicated /scorer panel (when authenticated) sees live/pre-uploaded hidden boards.
  // The public "/" page ALWAYS enforces Fair-Play (even on the scorer's logged-in laptop/projector!).
  const allowAdminBoardView = Boolean(options?.scorerScope) && adminAuthed;
  const supabase = allowAdminBoardView
    ? await getAdminSupabase()
    : getPublicSupabase();

  const [
    eventsRes,
    pairsRes,
    roundsRes,
    dealsRes,
    boardResultsRes,
  ] = await Promise.all([
    supabase.from("events").select("*"),
    supabase
      .from("pairs")
      .select("*")
      .eq("event_id", eventId)
      .order("pair_no", { ascending: true }),
    supabase
      .from("rounds")
      .select("*")
      .eq("event_id", eventId)
      .order("round_no", { ascending: true }),
    supabase
      .from("board_deals")
      .select("*")
      .eq("event_id", eventId)
      .order("day_no", { ascending: true })
      .order("board_no", { ascending: true }),
    supabase
      .from("board_results")
      .select("*")
      .eq("event_id", eventId)
      .order("day_no", { ascending: true })
      .order("board_no", { ascending: true })
      .order("mp_ns", { ascending: false }),
  ]);

  if (eventsRes.error) throw new Error(eventsRes.error.message);
  if (pairsRes.error) throw new Error(pairsRes.error.message);
  if (roundsRes.error) throw new Error(roundsRes.error.message);
  if (dealsRes.error) throw new Error(dealsRes.error.message);
  if (boardResultsRes.error) throw new Error(boardResultsRes.error.message);

  // Only fetch admin audit import_logs in authenticated /scorer scope
  let logsData: Record<string, unknown>[] = [];
  if (allowAdminBoardView) {
    try {
      const adminSb = await getAdminSupabase();
      const logsRes = await adminSb
        .from("import_logs")
        .select("*")
        .eq("event_id", eventId)
        .order("created_at", { ascending: false })
        .limit(25);
      if (!logsRes.error && logsRes.data) {
        logsData = logsRes.data as Record<string, unknown>[];
      }
    } catch {
      logsData = [];
    }
  }

  const eventOrder: Record<string, number> = {
    putra: 1,
    putri: 2,
    campuran: 3,
  };
  const allEvents = (eventsRes.data as Record<string, unknown>[])
    .map(mapEvent)
    .sort((a, b) => (eventOrder[a.id] ?? 9) - (eventOrder[b.id] ?? 9));

  const event = allEvents.find((e) => e.id === eventId) ?? allEvents[0];
  if (!event) {
    throw new Error(`Event '${eventId}' tidak ditemukan di Supabase.`);
  }

  const pairs: PairRow[] = (pairsRes.data as Record<string, unknown>[]).map(
    (r) => ({
      id: toNum(r.id),
      event_id: String(r.event_id) as EventId,
      pair_no: toNum(r.pair_no),
      rr2_pair_no: toNullableNum(r.rr2_pair_no),
      player1: String(r.player1),
      player2: String(r.player2),
      club: String(r.club ?? ""),
      carryover: toNum(r.carryover, 0),
      penalty: toNum(r.penalty, 0),
      notes: String(r.notes ?? ""),
      is_active: Boolean(r.is_active),
    })
  );

  const rounds: RoundRow[] = (roundsRes.data as Record<string, unknown>[]).map(
    (r) => ({
      id: toNum(r.id),
      event_id: String(r.event_id) as EventId,
      round_no: toNum(r.round_no),
      rr_number: toNum(r.rr_number),
      rr_round: toNum(r.rr_round),
      label: String(r.label),
      day_name: String(r.day_name),
      start_time: String(r.start_time),
      end_time: String(r.end_time),
      board_start: toNum(r.board_start),
      board_end: toNum(r.board_end),
      status: String(r.status) as RoundStatus,
      source_format: r.source_format ? String(r.source_format) : null,
      imported_at: r.imported_at ? String(r.imported_at) : null,
      notes: String(r.notes ?? ""),
    })
  );

  const roundIds = rounds.map((r) => r.id);
  const roundLabelById = new Map(rounds.map((r) => [r.id, r.label]));
  const pairNoById = new Map(pairs.map((p) => [p.id, p.pair_no]));

  let scores: RoundScoreRow[] = [];
  if (roundIds.length > 0) {
    const scoresRes = await supabase
      .from("round_scores")
      .select("*")
      .in("round_id", roundIds)
      .order("round_id", { ascending: true })
      .order("pair_id", { ascending: true });
    if (scoresRes.error) throw new Error(scoresRes.error.message);
    scores = (scoresRes.data as Record<string, unknown>[]).map((r) => ({
      id: toNum(r.id),
      round_id: toNum(r.round_id),
      pair_id: toNum(r.pair_id),
      score: toNum(r.score, 0),
      secondary_score: toNullableNum(r.secondary_score),
      boards_played: toNullableNum(r.boards_played),
      max_mp: toNullableNum(r.max_mp),
      adjustment: toNum(r.adjustment, 0),
      rank_in_round: toNullableNum(r.rank_in_round),
      note: String(r.note ?? ""),
      updated_at: String(r.updated_at ?? ""),
    }));
  }

  const boardDeals: BoardDealRow[] = (
    dealsRes.data as Record<string, unknown>[]
  ).map((r) => ({
    id: toNum(r.id),
    event_id: String(r.event_id) as EventId,
    day_no: toNum(r.day_no, 1),
    board_no: toNum(r.board_no),
    dealer: String(r.dealer) as SeatKey,
    vulnerability: String(r.vulnerability) as BoardDealRow["vulnerability"],
    north_s: String(r.north_s ?? "-"),
    north_h: String(r.north_h ?? "-"),
    north_d: String(r.north_d ?? "-"),
    north_c: String(r.north_c ?? "-"),
    east_s: String(r.east_s ?? "-"),
    east_h: String(r.east_h ?? "-"),
    east_d: String(r.east_d ?? "-"),
    east_c: String(r.east_c ?? "-"),
    south_s: String(r.south_s ?? "-"),
    south_h: String(r.south_h ?? "-"),
    south_d: String(r.south_d ?? "-"),
    south_c: String(r.south_c ?? "-"),
    west_s: String(r.west_s ?? "-"),
    west_h: String(r.west_h ?? "-"),
    west_d: String(r.west_d ?? "-"),
    west_c: String(r.west_c ?? "-"),
    hcp_n: toNum(r.hcp_n),
    hcp_e: toNum(r.hcp_e),
    hcp_s: toNum(r.hcp_s),
    hcp_w: toNum(r.hcp_w),
    dd_makeables: (r.dd_makeables ?? { N: {}, S: {}, E: {}, W: {} }) as DDMakeables,
    opt_result: String(r.opt_result ?? ""),
  }));

  const boardResults: BoardResultRow[] = (
    boardResultsRes.data as Record<string, unknown>[]
  ).map((r) => {
    const nsPairId = toNum(r.ns_pair_id);
    const ewPairId = toNum(r.ew_pair_id);
    return {
      id: toNum(r.id),
      event_id: String(r.event_id) as EventId,
      round_id: toNullableNum(r.round_id),
      day_no: toNum(r.day_no, 1),
      board_no: toNum(r.board_no),
      ns_pair_id: nsPairId,
      ew_pair_id: ewPairId,
      ns_pair_no: pairNoById.get(nsPairId) ?? 0,
      ew_pair_no: pairNoById.get(ewPairId) ?? 0,
      contract: String(r.contract ?? ""),
      declarer: String(r.declarer ?? ""),
      lead_card: String(r.lead_card ?? ""),
      ns_score: toNum(r.ns_score, 0),
      mp_ns: toNum(r.mp_ns, 0),
      mp_ew: toNum(r.mp_ew, 0),
      pct_ns: toNum(r.pct_ns, 0),
      pct_ew: toNum(r.pct_ew, 0),
      neuberg_top: toNum(r.neuberg_top, event.neuberg_top),
    };
  });

  const importLogs: ImportLogRow[] = logsData.map((r) => {
    const rid = toNullableNum(r.round_id);
    return {
      id: toNum(r.id),
      event_id: String(r.event_id) as EventId,
      round_id: rid,
      round_label: rid !== null ? (roundLabelById.get(rid) ?? null) : null,
      source_type: String(r.source_type),
      filename: String(r.filename ?? ""),
      rows_imported: toNum(r.rows_imported, 0),
      summary: String(r.summary ?? ""),
      created_at: String(r.created_at ?? ""),
    };
  });

  // Server-side Ranking Blackout / Freeze Guard (public only):
  // When freeze_after_round is set (e.g., 16 for Putra / 13 for Putri),
  // freeze public Ranking/Standings at that round and strip MP/% from Travellers
  // of later rounds so players can check Contracts & Raw Scores without seeing MP.
  const freezeLimit =
    !allowAdminBoardView &&
    event.freeze_after_round !== null &&
    event.freeze_after_round > 0
      ? event.freeze_after_round
      : null;

  const roundNoById = new Map<number, number>(
    rounds.map((r) => [r.id, r.round_no])
  );

  const visibleScores =
    freezeLimit !== null
      ? scores.filter((sc) => {
          const rNo = roundNoById.get(sc.round_id);
          return rNo !== undefined && rNo <= freezeLimit;
        })
      : scores;

  const standings = computeStandings(event, pairs, rounds, visibleScores);

  // Server-side Fair-Play Guard:
  // For non-admin public viewers, physically strip Hand Records & Board Travellers
  // belonging to any round that is NOT yet 'completed' (i.e. 'in_progress' or 'scheduled').
  // This prevents players from peeking at live/upcoming boards even via raw /api/dashboard JSON.
  let visibleBoardDeals = boardDeals;
  let visibleBoardResults = boardResults;

  if (event.hide_live_boards && !allowAdminBoardView) {
    const completedRoundNos = new Set<number>(
      rounds.filter((r) => r.status === "completed").map((r) => r.round_no)
    );
    visibleBoardDeals = boardDeals.filter((d) => {
      const rNo = getRoundNoForSessionBoard(
        event.id,
        d.day_no,
        d.board_no,
        event.boards_per_round
      );
      return completedRoundNos.has(rNo);
    });
    visibleBoardResults = boardResults.filter((br) => {
      const rNo = getRoundNoForSessionBoard(
        event.id,
        br.day_no,
        br.board_no,
        event.boards_per_round
      );
      return completedRoundNos.has(rNo);
    });
  }

  // Strip MP & % from Travellers of frozen rounds (> freeze_after_round) for public viewers
  if (freezeLimit !== null) {
    visibleBoardResults = visibleBoardResults.map((br) => {
      const rNo = getRoundNoForSessionBoard(
        event.id,
        br.day_no,
        br.board_no,
        event.boards_per_round
      );
      if (rNo > freezeLimit) {
        return {
          ...br,
          mp_ns: null,
          mp_ew: null,
          pct_ns: null,
          pct_ew: null,
          mp_hidden: true,
        };
      }
      return br;
    });
  }

  return {
    event,
    allEvents,
    pairs,
    rounds,
    scores: visibleScores,
    standings,
    boardDeals: visibleBoardDeals,
    boardResults: visibleBoardResults,
    importLogs,
    lastUpdated: new Date().toISOString(),
  };
}
