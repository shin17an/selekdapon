import { computeStandings } from "./bridge";
import { getSql, toNullableNum, toNum } from "./db";
import type {
  BoardDealRow,
  BoardResultRow,
  DDMakeables,
  EventConfig,
  EventDashboardData,
  EventId,
  ImportLogRow,
  PairRow,
  RoundRow,
  RoundScoreRow,
  RoundStatus,
  ScoringUnit,
  SeatKey,
  SecondaryUnit,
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
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function getEventDashboard(
  rawEventId: string
): Promise<EventDashboardData> {
  const eventId: EventId = rawEventId === "putri" ? "putri" : "putra";
  const sql = getSql();

  const [
    allEventRows,
    pairRows,
    roundRows,
    scoreRows,
    dealRows,
    boardResultRows,
    logRows,
  ] = await Promise.all([
    sql`SELECT * FROM events ORDER BY CASE WHEN id = 'putra' THEN 1 ELSE 2 END`,
    sql`SELECT * FROM pairs WHERE event_id = ${eventId} ORDER BY pair_no ASC`,
    sql`SELECT * FROM rounds WHERE event_id = ${eventId} ORDER BY round_no ASC`,
    sql`
      SELECT rs.*
      FROM round_scores rs
      JOIN rounds r ON r.id = rs.round_id
      WHERE r.event_id = ${eventId}
      ORDER BY rs.round_id ASC, rs.pair_id ASC
    `,
    sql`
      SELECT *
      FROM board_deals
      WHERE event_id = ${eventId}
      ORDER BY day_no ASC, board_no ASC
    `,
    sql`
      SELECT
        br.*,
        pns.pair_no AS ns_pair_no,
        pew.pair_no AS ew_pair_no
      FROM board_results br
      JOIN pairs pns ON pns.id = br.ns_pair_id
      JOIN pairs pew ON pew.id = br.ew_pair_id
      WHERE br.event_id = ${eventId}
      ORDER BY br.day_no ASC, br.board_no ASC, br.mp_ns DESC, pns.pair_no ASC
    `,
    sql`
      SELECT l.*, r.label AS round_label
      FROM import_logs l
      LEFT JOIN rounds r ON r.id = l.round_id
      WHERE l.event_id = ${eventId}
      ORDER BY l.created_at DESC
      LIMIT 25
    `,
  ]);

  const allEvents = (allEventRows as Record<string, unknown>[]).map(mapEvent);
  const event = allEvents.find((e) => e.id === eventId) ?? allEvents[0];
  if (!event) {
    throw new Error(`Event '${eventId}' not found in database.`);
  }

  const pairs: PairRow[] = (pairRows as Record<string, unknown>[]).map((r) => ({
    id: toNum(r.id),
    event_id: String(r.event_id) as EventId,
    pair_no: toNum(r.pair_no),
    player1: String(r.player1),
    player2: String(r.player2),
    club: String(r.club ?? ""),
    carryover: toNum(r.carryover, 0),
    penalty: toNum(r.penalty, 0),
    notes: String(r.notes ?? ""),
    is_active: Boolean(r.is_active),
  }));

  const rounds: RoundRow[] = (roundRows as Record<string, unknown>[]).map(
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

  const scores: RoundScoreRow[] = (scoreRows as Record<string, unknown>[]).map(
    (r) => ({
      id: toNum(r.id),
      round_id: toNum(r.round_id),
      pair_id: toNum(r.pair_id),
      score: toNum(r.score, 0),
      secondary_score: toNullableNum(r.secondary_score),
      adjustment: toNum(r.adjustment, 0),
      rank_in_round: toNullableNum(r.rank_in_round),
      note: String(r.note ?? ""),
      updated_at: String(r.updated_at ?? ""),
    })
  );

  const boardDeals: BoardDealRow[] = (
    dealRows as Record<string, unknown>[]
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
    boardResultRows as Record<string, unknown>[]
  ).map((r) => ({
    id: toNum(r.id),
    event_id: String(r.event_id) as EventId,
    round_id: toNullableNum(r.round_id),
    day_no: toNum(r.day_no, 1),
    board_no: toNum(r.board_no),
    ns_pair_id: toNum(r.ns_pair_id),
    ew_pair_id: toNum(r.ew_pair_id),
    ns_pair_no: toNum(r.ns_pair_no),
    ew_pair_no: toNum(r.ew_pair_no),
    contract: String(r.contract ?? ""),
    declarer: String(r.declarer ?? ""),
    lead_card: String(r.lead_card ?? ""),
    ns_score: toNum(r.ns_score, 0),
    mp_ns: toNum(r.mp_ns, 0),
    mp_ew: toNum(r.mp_ew, 0),
    pct_ns: toNum(r.pct_ns, 0),
    pct_ew: toNum(r.pct_ew, 0),
    neuberg_top: toNum(r.neuberg_top, event.neuberg_top),
  }));

  const importLogs: ImportLogRow[] = (logRows as Record<string, unknown>[]).map(
    (r) => ({
      id: toNum(r.id),
      event_id: String(r.event_id) as EventId,
      round_id: toNullableNum(r.round_id),
      round_label: r.round_label ? String(r.round_label) : null,
      source_type: String(r.source_type),
      filename: String(r.filename ?? ""),
      rows_imported: toNum(r.rows_imported, 0),
      summary: String(r.summary ?? ""),
      created_at: String(r.created_at ?? ""),
    })
  );

  const standings = computeStandings(event, pairs, rounds, scores);

  return {
    event,
    allEvents,
    pairs,
    rounds,
    scores,
    standings,
    boardDeals,
    boardResults,
    importLogs,
    lastUpdated: new Date().toISOString(),
  };
}
