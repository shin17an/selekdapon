export type EventId = "putra" | "putri" | "campuran";

export const VALID_EVENT_IDS: readonly EventId[] = [
  "putra",
  "putri",
  "campuran",
] as const;

export function isValidEventId(raw: unknown): raw is EventId {
  return raw === "putra" || raw === "putri" || raw === "campuran";
}

export function parseEventId(raw: string | null | undefined): EventId {
  const v = String(raw ?? "").trim().toLowerCase();
  if (v === "putri") return "putri";
  if (v === "campuran") return "campuran";
  return "putra";
}
export type ScoringUnit = "VP" | "IMP" | "MP%" | "Cross-IMP";
export type SecondaryUnit = "" | "VP" | "IMP" | "MP" | "MP%";
export type RoundStatus = "scheduled" | "in_progress" | "completed";

export interface EventConfig {
  id: EventId;
  name: string;
  subtitle: string;
  venue: string;
  organizer: string;
  rr_count: number;
  rounds_per_rr: number;
  boards_per_round: number;
  neuberg_top: number;
  max_mp_per_round: number;
  scoring_unit: ScoringUnit;
  secondary_unit: SecondaryUnit;
  higher_is_better: boolean;
  qualify_count: number;
  hide_live_boards: boolean;
  freeze_after_round: number | null;
  updated_at: string;
}

export interface PairRow {
  id: number;
  event_id: EventId;
  pair_no: number;
  rr2_pair_no: number | null;
  player1: string;
  player2: string;
  club: string;
  carryover: number;
  penalty: number;
  notes: string;
  is_active: boolean;
}

export interface RoundRow {
  id: number;
  event_id: EventId;
  round_no: number;
  rr_number: number;
  rr_round: number;
  label: string;
  day_name: string;
  start_time: string;
  end_time: string;
  board_start: number;
  board_end: number;
  status: RoundStatus;
  source_format: string | null;
  imported_at: string | null;
  notes: string;
}

export interface RoundScoreRow {
  id: number;
  round_id: number;
  pair_id: number;
  score: number;
  secondary_score: number | null;
  boards_played: number | null;
  max_mp?: number | null;
  adjustment: number;
  rank_in_round: number | null;
  note: string;
  updated_at: string;
}

export type SeatKey = "N" | "S" | "E" | "W";
export type StrainKey = "NT" | "S" | "H" | "D" | "C";
export type DDMakeables = Record<SeatKey, Partial<Record<StrainKey, number>>>;

export interface BoardDealRow {
  id: number;
  event_id: EventId;
  day_no: number;
  board_no: number;
  dealer: SeatKey;
  vulnerability: "None" | "NS" | "EW" | "Both";
  north_s: string;
  north_h: string;
  north_d: string;
  north_c: string;
  east_s: string;
  east_h: string;
  east_d: string;
  east_c: string;
  south_s: string;
  south_h: string;
  south_d: string;
  south_c: string;
  west_s: string;
  west_h: string;
  west_d: string;
  west_c: string;
  hcp_n: number;
  hcp_e: number;
  hcp_s: number;
  hcp_w: number;
  dd_makeables: DDMakeables;
  opt_result: string;
}

export interface BoardResultRow {
  id: number;
  event_id: EventId;
  round_id: number | null;
  day_no: number;
  board_no: number;
  ns_pair_id: number;
  ew_pair_id: number;
  ns_pair_no: number;
  ew_pair_no: number;
  contract: string;
  declarer: string;
  lead_card: string;
  ns_score: number;
  mp_ns: number | null;
  mp_ew: number | null;
  pct_ns: number | null;
  pct_ew: number | null;
  mp_hidden?: boolean;
  neuberg_top: number;
}

export interface ImportLogRow {
  id: number;
  event_id: EventId;
  round_id: number | null;
  round_label?: string | null;
  source_type: string;
  filename: string;
  rows_imported: number;
  summary: string;
  created_at: string;
}

export interface PairRoundResult {
  round_id: number;
  round_no: number;
  label: string;
  rr_number: number;
  score: number;
  secondary_score: number | null;
  boards_played: number | null;
  max_mp?: number | null;
  adjustment: number;
  net_score: number;
  rank_in_round: number | null;
  note: string;
}

export interface StandingRow {
  rank: number;
  isTied: boolean;
  prevRank: number | null;
  rankDelta: number | null;
  pair: PairRow;
  rr1Total: number;
  rr2Total: number;
  roundsPlayed: number;
  boardsPlayed: number;
  maxMp: number;
  rawTotal: number;
  totalScore: number; // %Score in MP% mode; cumulative sum otherwise
  averageScore: number;
  secondaryTotal: number; // Total MPs in MP% mode
  bestRound: number | null;
  isQualifying: boolean;
  roundMap: Record<number, PairRoundResult>; // keyed by round_no
}

export interface EventDashboardData {
  event: EventConfig;
  allEvents: EventConfig[];
  pairs: PairRow[];
  rounds: RoundRow[];
  scores: RoundScoreRow[];
  standings: StandingRow[];
  boardDeals: BoardDealRow[];
  boardResults: BoardResultRow[];
  importLogs: ImportLogRow[];
  lastUpdated: string;
}

export interface ParsedJeffSmithRow {
  pairNo: number | null;
  player1?: string;
  player2?: string;
  rawNames?: string;
  score: number | null;
  secondaryScore?: number | null;
  rankInRound?: number | null;
  note?: string;
}

export interface JeffSmithParseResult {
  format: "usebio_xml" | "jeffsmith_html" | "csv_tsv";
  detectedScoringMethod?: string;
  rows: ParsedJeffSmithRow[];
  warnings: string[];
  rawHeaders?: string[];
  rawGrid?: string[][];
}
