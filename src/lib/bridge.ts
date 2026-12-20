import { getRoundNoForSessionBoard } from "./sessions";
import type {
  BoardResultRow,
  EventConfig,
  PairRoundResult,
  PairRow,
  RoundRow,
  RoundScoreRow,
  StandingRow,
} from "./types";

const DEALERS = ["N", "E", "S", "W"] as const;
const VULNERABILITIES = ["None", "NS", "EW", "Both"] as const;
const WBF_IMP_UPPER_BOUNDS = [
  10, 40, 80, 120, 160, 210, 260, 310, 360, 420, 490, 590, 740, 890, 1090, 1290,
  1490, 1740, 1990, 2240, 2490, 2990, 3490, 3990,
] as const;
const TAU = (Math.sqrt(5) - 1) / 2;

export function roundHalfUp(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  if (value >= 0) {
    return Math.floor(value * factor + 0.5 + 1e-12) / factor;
  }
  return -Math.floor(-value * factor + 0.5 + 1e-12) / factor;
}

export function boardInfo(boardNum: number): {
  board: number;
  dealer: (typeof DEALERS)[number];
  vulnerability: (typeof VULNERABILITIES)[number];
} {
  const safeBoard = Math.max(1, Math.floor(boardNum));
  const idx = (safeBoard - 1) % 16;
  return {
    board: safeBoard,
    dealer: DEALERS[idx % 4],
    vulnerability: VULNERABILITIES[((idx % 4) + Math.floor(idx / 4)) % 4],
  };
}

export function isVulnerable(boardNum: number, declarer: string): boolean {
  const d = declarer.trim().toUpperCase();
  const vul = boardInfo(boardNum).vulnerability;
  if (vul === "Both") return true;
  if (vul === "None") return false;
  if (vul === "NS") return d === "N" || d === "S";
  return d === "E" || d === "W";
}

export function calculateRawScore(params: {
  level: number;
  strain: "C" | "D" | "H" | "S" | "NT";
  doubled: 0 | 1 | 2;
  vulnerable: boolean;
  tricksMade: number;
}): number {
  const { level, strain, doubled, vulnerable, tricksMade } = params;
  if (level === 0) return 0;

  const target = 6 + level;
  if (tricksMade >= target) {
    const overtricks = tricksMade - target;
    let base = 0;
    if (strain === "C" || strain === "D") base = 20 * level;
    else if (strain === "H" || strain === "S") base = 30 * level;
    else base = 40 + 30 * (level - 1);

    const trickPoints = base * 2 ** doubled;
    const gameBonus = trickPoints >= 100 ? (vulnerable ? 500 : 300) : 50;
    const slamBonus =
      level === 6
        ? vulnerable
          ? 750
          : 500
        : level === 7
          ? vulnerable
            ? 1500
            : 1000
          : 0;
    const insultBonus = 50 * doubled;

    let perOver = 0;
    if (doubled === 0) {
      perOver = strain === "C" || strain === "D" ? 20 : 30;
    } else if (doubled === 1) {
      perOver = vulnerable ? 200 : 100;
    } else {
      perOver = vulnerable ? 400 : 200;
    }
    return trickPoints + gameBonus + slamBonus + insultBonus + overtricks * perOver;
  }

  const down = target - tricksMade;
  if (doubled === 0) {
    return -down * (vulnerable ? 100 : 50);
  }
  const mult = doubled === 1 ? 1 : 2;
  if (vulnerable) {
    return -mult * (200 + 300 * (down - 1));
  }
  if (down === 1) return -mult * 100;
  if (down === 2 || down === 3) return -mult * (100 + 200 * (down - 1));
  return -mult * (100 + 400 + 300 * (down - 3));
}

export function diffToImp(diff: number): number {
  if (diff === 0) return 0;
  const sign = diff > 0 ? 1 : -1;
  const adiff = Math.abs(diff);
  for (let i = 0; i < WBF_IMP_UPPER_BOUNDS.length; i++) {
    if (adiff <= WBF_IMP_UPPER_BOUNDS[i]) return sign * i;
  }
  return sign * 24;
}

export function wbfContinuousVp(
  impDiff: number,
  boards: number
): [number, number] {
  if (boards < 1) return [10, 10];
  if (impDiff === 0) return [10, 10];
  const margin = Math.abs(impDiff);
  const v0 = 15 * Math.sqrt(boards);
  let vpWin: number;
  if (margin >= v0) {
    vpWin = 20;
  } else {
    const raw = 10 + (10 * (1 - TAU ** ((3 * margin) / v0))) / (1 - TAU ** 3);
    vpWin = Math.min(20, roundHalfUp(raw, 2));
  }
  const vpLose = roundHalfUp(20 - vpWin, 2);
  return impDiff > 0 ? [vpWin, vpLose] : [vpLose, vpWin];
}

export function wbfDiscreteVp(impDiff: number, boards: number): [number, number] {
  const [vpA] = wbfContinuousVp(impDiff, boards);
  const intA = Math.round(vpA);
  return [intA, 20 - intA];
}

export interface BergerMatch {
  table: number;
  ns: number | "BYE";
  ew: number | "BYE";
}

export interface BergerRound {
  rr: number;
  roundInRr: number;
  overallRound: number;
  matches: BergerMatch[];
}

export function bergerRoundRobin(
  pairNumbers: number[],
  doubleRr = true
): BergerRound[] {
  if (pairNumbers.length < 2) return [];
  const items: (number | "BYE")[] = [...pairNumbers];
  if (items.length % 2 === 1) items.push("BYE");

  const n = items.length;
  const numRounds = n - 1;
  const fixed = items[n - 1];
  let rotating = items.slice(0, n - 1);

  const rr1: BergerRound[] = [];
  for (let r = 0; r < numRounds; r++) {
    const order = [...rotating, fixed];
    const matches: BergerMatch[] = [];
    for (let i = 0; i < n / 2; i++) {
      let ns = order[i];
      let ew = order[n - 1 - i];
      if (i === 0 && r % 2 === 1) {
        [ns, ew] = [ew, ns];
      }
      matches.push({ table: i + 1, ns, ew });
    }
    rr1.push({
      rr: 1,
      roundInRr: r + 1,
      overallRound: r + 1,
      matches,
    });
    rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
  }

  if (!doubleRr) return rr1;

  const rr2: BergerRound[] = rr1.map((rd, idx) => ({
    rr: 2,
    roundInRr: rd.roundInRr,
    overallRound: numRounds + idx + 1,
    matches: rd.matches.map((m) => ({
      table: m.table,
      ns: m.ew,
      ew: m.ns,
    })),
  }));

  return [...rr1, ...rr2];
}

/**
 * Exact Complete Howell Movement used by Jeff Smith PairsScorer & Bridgemate:
 * - 12 pairs (6 tables, 11 rounds/RR, stationary pair #12 at Table 1 with arrow-switch on R4..R9)
 * - 10 pairs (5 tables, 9 rounds/RR, stationary pair #10 at Table 5)
 * Falls back to Berger Round Robin for any other pair count.
 */
export function howellRoundRobin(
  pairNumbers: number[],
  doubleRr = true,
  rrOverride?: 1 | 2
): BergerRound[] {
  const n = pairNumbers.length;
  const sorted = [...pairNumbers].sort((a, b) => a - b);

  const buildSingleRr = (rr: number, overallOffset: number): BergerRound[] => {
    if (n === 12) {
      // 12-Pair 6-Table Complete Howell (Jeff Smith PairsScorer 8.1.4)
      // RR1 Table 1 arrow-switch: R4..R9; RR2 Table 1 arrow-switch: R4, R5, R8, R9 (per Putra RR2 guide card)
      const p = (idx1Based: number) => sorted[idx1Based - 1];
      const cyc = (base: number, d: number) => p(((base - 1 + d) % 11) + 1);
      const rounds: BergerRound[] = [];
      for (let r = 1; r <= 11; r++) {
        const d = r - 1;
        const movingT1 = cyc(1, d);
        const stationary = p(12);
        const t1ArrowSwitch =
          rr === 2
            ? r === 4 || r === 5 || r === 8 || r === 9
            : r >= 4 && r <= 9;
        rounds.push({
          rr,
          roundInRr: r,
          overallRound: overallOffset + r,
          matches: [
            {
              table: 1,
              ns: t1ArrowSwitch ? movingT1 : stationary,
              ew: t1ArrowSwitch ? stationary : movingT1,
            },
            { table: 2, ns: cyc(6, d), ew: cyc(9, d) },
            { table: 3, ns: cyc(5, d), ew: cyc(3, d) },
            { table: 4, ns: cyc(10, d), ew: cyc(11, d) },
            { table: 5, ns: cyc(4, d), ew: cyc(8, d) },
            { table: 6, ns: cyc(2, d), ew: cyc(7, d) },
          ],
        });
      }
      return rounds;
    }

    if (n === 10) {
      // 10-Pair 5-Table Complete Howell (Jeff Smith PairsScorer 8.1.4)
      const p = (idx1Based: number) => sorted[idx1Based - 1];
      const cyc = (base: number, d: number) => p(((base - 1 + d) % 9) + 1);
      const rounds: BergerRound[] = [];
      for (let r = 1; r <= 9; r++) {
        const d = r - 1;
        rounds.push({
          rr,
          roundInRr: r,
          overallRound: overallOffset + r,
          matches: [
            { table: 1, ns: cyc(7, d), ew: cyc(3, d) },
            { table: 2, ns: cyc(5, d), ew: cyc(2, d) },
            { table: 3, ns: cyc(9, d), ew: cyc(8, d) },
            { table: 4, ns: cyc(4, d), ew: cyc(6, d) },
            { table: 5, ns: p(10), ew: cyc(1, d) },
          ],
        });
      }
      return rounds;
    }

    return bergerRoundRobin(sorted, false).map((rd) => ({
      ...rd,
      rr,
      overallRound: overallOffset + rd.roundInRr,
    }));
  };

  const rr1 = buildSingleRr(rrOverride ?? 1, 0);
  if (!doubleRr) return rr1;
  const rr2 = buildSingleRr(2, rr1.length);
  return [...rr1, ...rr2];
}

type UnrankedStanding = Omit<
  StandingRow,
  "rank" | "isTied" | "prevRank" | "rankDelta" | "isQualifying"
>;

function sortAndAssignRanks(
  rows: UnrankedStanding[],
  higherIsBetter: boolean
): (UnrankedStanding & { rank: number; isTied: boolean })[] {
  const dir = higherIsBetter ? -1 : 1;
  const sorted = [...rows].sort((a, b) => {
    if (Math.abs(a.totalScore - b.totalScore) > 1e-6) {
      return (a.totalScore - b.totalScore) * dir;
    }
    if (Math.abs(a.secondaryTotal - b.secondaryTotal) > 1e-6) {
      return (a.secondaryTotal - b.secondaryTotal) * dir;
    }
    return a.pair.pair_no - b.pair.pair_no;
  });

  // Assign standard competition ranking (1, 2, 3, 4=, 4=, 6)
  const ranks: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (
      i > 0 &&
      Math.abs(sorted[i].totalScore - sorted[i - 1].totalScore) <= 1e-6 &&
      Math.abs(sorted[i].secondaryTotal - sorted[i - 1].secondaryTotal) <= 1e-6 &&
      sorted[i].roundsPlayed > 0
    ) {
      ranks.push(ranks[i - 1]);
    } else {
      ranks.push(i + 1);
    }
  }

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);

  return sorted.map((row, i) => ({
    ...row,
    rank: ranks[i],
    isTied: (counts.get(ranks[i]) ?? 1) > 1,
  }));
}

export function computeStandings(
  event: EventConfig,
  pairs: PairRow[],
  rounds: RoundRow[],
  scores: RoundScoreRow[],
  asOfRoundNo: number | null = null
): StandingRow[] {
  const roundById = new Map<number, RoundRow>();
  for (const r of rounds) roundById.set(r.id, r);

  const scoresByPair = new Map<number, PairRoundResult[]>();
  const scoredRoundNos = new Set<number>();

  for (const sc of scores) {
    const rd = roundById.get(sc.round_id);
    if (!rd) continue;
    if (asOfRoundNo !== null && rd.round_no > asOfRoundNo) continue;
    scoredRoundNos.add(rd.round_no);
    const list = scoresByPair.get(sc.pair_id) ?? [];
    list.push({
      round_id: rd.id,
      round_no: rd.round_no,
      label: rd.label,
      rr_number: rd.rr_number,
      score: sc.score,
      secondary_score: sc.secondary_score,
      boards_played: sc.boards_played ?? null,
      max_mp: sc.max_mp ?? null,
      adjustment: sc.adjustment,
      net_score: roundHalfUp(sc.score + sc.adjustment, 2),
      rank_in_round: sc.rank_in_round,
      note: sc.note,
    });
    scoresByPair.set(sc.pair_id, list);
  }

  const sortedScoredRounds = Array.from(scoredRoundNos).sort((a, b) => a - b);
  const latestRoundNo =
    sortedScoredRounds.length >= 2
      ? sortedScoredRounds[sortedScoredRounds.length - 1]
      : null;

  const isPercentageMode = event.scoring_unit === "MP%";
  const maxMpPerRound = event.max_mp_per_round || event.boards_per_round * event.neuberg_top || 60;

  const buildSnapshot = (maxRoundExclusive: number | null) => {
    const base: UnrankedStanding[] = pairs
      .filter((p) => p.is_active)
      .map((pair) => {
        const pairResults = (scoresByPair.get(pair.id) ?? []).filter(
          (r) => maxRoundExclusive === null || r.round_no < maxRoundExclusive
        );
        let rr1Total = 0;
        let rr2Total = 0;
        let rawTotal = 0;
        let secondaryTotal = 0;
        let hasAllSecondary = pairResults.length > 0;
        let bestRound: number | null = null;
        const roundMap: Record<number, PairRoundResult> = {};

        for (const res of pairResults) {
          roundMap[res.round_no] = res;
          rawTotal += res.net_score;
          if (res.rr_number === 1) rr1Total += res.net_score;
          else rr2Total += res.net_score;
          if (res.secondary_score !== null) {
            secondaryTotal += res.secondary_score;
          } else {
            hasAllSecondary = false;
          }
          if (bestRound === null || res.net_score > bestRound) {
            bestRound = res.net_score;
          }
        }

        const roundsPlayed = pairResults.length;
        const bpr = event.boards_per_round || 6;
        const topPerBoard =
          event.neuberg_top || (bpr > 0 ? maxMpPerRound / bpr : 10);
        let boardsPlayed = 0;
        let maxMpAcc = 0;
        for (const res of pairResults) {
          const roundBoards =
            res.boards_played !== null && res.boards_played >= 0
              ? res.boards_played
              : bpr;
          boardsPlayed += roundBoards;
          const roundMaxMp =
            res.max_mp !== null && res.max_mp !== undefined && res.max_mp >= 0
              ? res.max_mp
              : roundBoards * topPerBoard;
          maxMpAcc += roundMaxMp;
        }
        const maxMp = roundHalfUp(maxMpAcc, 2);

        let totalScore = 0;
        let averageScore = 0;

        if (isPercentageMode) {
          if (roundsPlayed > 0 && hasAllSecondary && maxMp > 0) {
            // Exact Jeff Smith MP% = (Total MPs / Max MPs) * 100
            averageScore = roundHalfUp((secondaryTotal / maxMp) * 100, 2);
          } else if (roundsPlayed > 0) {
            averageScore = roundHalfUp(rawTotal / roundsPlayed, 2);
          }
          totalScore = roundHalfUp(averageScore + pair.carryover - pair.penalty, 2);
        } else {
          averageScore =
            roundsPlayed > 0 ? roundHalfUp(rawTotal / roundsPlayed, 2) : 0;
          totalScore = roundHalfUp(rawTotal + pair.carryover - pair.penalty, 2);
        }

        return {
          pair,
          rr1Total: roundHalfUp(rr1Total, 2),
          rr2Total: roundHalfUp(rr2Total, 2),
          roundsPlayed,
          boardsPlayed,
          maxMp,
          rawTotal: roundHalfUp(rawTotal, 2),
          totalScore,
          averageScore,
          secondaryTotal: roundHalfUp(secondaryTotal, 2),
          bestRound: bestRound === null ? null : roundHalfUp(bestRound, 2),
          roundMap,
        };
      });

    return sortAndAssignRanks(base, event.higher_is_better);
  };

  const currentRanked = buildSnapshot(null);

  const prevRankMap = new Map<number, number>();
  if (latestRoundNo !== null) {
    const prevRanked = buildSnapshot(latestRoundNo);
    prevRanked.forEach((row) => {
      prevRankMap.set(row.pair.id, row.rank);
    });
  }

  return currentRanked.map((row) => {
    const prevRank = prevRankMap.get(row.pair.id) ?? null;
    const rankDelta = prevRank !== null ? prevRank - row.rank : null;
    return {
      ...row,
      prevRank,
      rankDelta,
      isQualifying: event.qualify_count > 0 && row.rank <= event.qualify_count,
    };
  });
}

/**
 * Returns true if the contract represents a Pure No Play (board not played and
 * excluded from the pair's boards_played / max MP, with Neuberg applied to other tables).
 * Note: Artificial No Play such as "NP 50%/50%" or "NP 40%/40%" returns false because
 * those award artificial MPs and count in boards_played per WBF Law 12C2.
 */
export function isPureNoPlayContract(
  contract: string | null | undefined
): boolean {
  const u = String(contract ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  return (
    u === "NP" ||
    u === "NO PLAY" ||
    u === "NOT PLAYED" ||
    u === "NOPLAY" ||
    u === "NOTPLAYED"
  );
}

/**
 * Parse a compact contract string such as "4S=", "3NT+1", "4Cx-2", "PASS",
 * "NP", "NP 40%/40%", "A+", "A=", "A-", or "60%/40%" and calculate the exact NS score using WBF rules.
 */
export function parseCompactContractScore(
  boardNo: number,
  contractInput: string,
  declarerInput: string
): {
  normalizedContract: string;
  normalizedDeclarer: string;
  nsScore: number;
  adjusted: { nsPct: number; ewPct: number } | null;
  isNoPlay?: boolean;
  valid: boolean;
} {
  const raw = contractInput.trim().toUpperCase().replace(/\s+/g, "");
  const dir = declarerInput.trim().toUpperCase();

  if (!raw) {
    return {
      normalizedContract: "",
      normalizedDeclarer: dir,
      nsScore: 0,
      adjusted: null,
      valid: false,
    };
  }

  // Pure No Play (excluded from boards_played & Neuberg pool)
  if (isPureNoPlayContract(contractInput)) {
    return {
      normalizedContract: "NP",
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: null,
      isNoPlay: true,
      valid: true,
    };
  }

  // Adjusted / artificial scores (A+, A=, A-, 60/40, 60%/40%, NP 40%/40%, AVE+/AVE-, ADJ, PEN)
  if (raw === "A+" || raw === "AVE+" || raw === "AVG+") {
    return {
      normalizedContract: "A+",
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: { nsPct: 60, ewPct: 40 },
      valid: true,
    };
  }
  if (raw === "A=" || raw === "AVE=" || raw === "AVG=" || raw === "AVE") {
    return {
      normalizedContract: "A=",
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: { nsPct: 50, ewPct: 50 },
      valid: true,
    };
  }
  if (raw === "A-" || raw === "AVE-" || raw === "AVG-") {
    return {
      normalizedContract: "A-",
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: { nsPct: 40, ewPct: 60 },
      valid: true,
    };
  }
  const mSplitPct = raw.match(
    /^(NP|NOPLAY|NOTPLAYED|ADJ|PEN|AVE|AVG)?\(?(\d+(?:\.\d+)?)%?[/-](\d+(?:\.\d+)?)%?\)?$/
  );
  if (mSplitPct) {
    const prefix = mSplitPct[1] ?? "";
    const a = Number(mSplitPct[2]);
    const b = Number(mSplitPct[3]);
    if (a >= 0 && a <= 100 && b >= 0 && b <= 100) {
      const isNpPrefix =
        prefix === "NP" || prefix === "NOPLAY" || prefix === "NOTPLAYED";
      return {
        normalizedContract: isNpPrefix ? `NP ${a}%/${b}%` : `${a}%/${b}%`,
        normalizedDeclarer: "",
        nsScore: 0,
        adjusted: { nsPct: a, ewPct: b },
        valid: true,
      };
    }
  }
  const mSplitAvg = raw.match(
    /^(NP|NOPLAY|NOTPLAYED)?(?:AVE|AVG|A)([+=-])[/-](?:AVE|AVG|A)([+=-])$/
  );
  if (mSplitAvg) {
    const toPct = (c: string) => (c === "+" ? 60 : c === "-" ? 40 : 50);
    const isNpPrefix = Boolean(mSplitAvg[1]);
    return {
      normalizedContract: isNpPrefix
        ? `NP A${mSplitAvg[2]}/A${mSplitAvg[3]}`
        : `A${mSplitAvg[2]}/A${mSplitAvg[3]}`,
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: { nsPct: toPct(mSplitAvg[2]), ewPct: toPct(mSplitAvg[3]) },
      valid: true,
    };
  }
  if (
    raw === "ADJ" ||
    raw.startsWith("ADJ") ||
    raw.startsWith("PEN")
  ) {
    return {
      normalizedContract: contractInput.trim().toUpperCase() || "ADJ",
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: { nsPct: 50, ewPct: 50 },
      valid: true,
    };
  }

  // Passed out
  if (raw === "PASS" || raw === "AP" || raw === "PO" || raw === "ALLPASS") {
    return {
      normalizedContract: "PASS",
      normalizedDeclarer: "",
      nsScore: 0,
      adjusted: null,
      valid: true,
    };
  }

  // Standard compact contract: e.g. 4S=, 3NT+1, 4CX-2, 6HXX=, 2D-1
  const m = raw.match(/^([1-7])(C|D|H|S|NT|N)(XX|X)?(=|[+-]\d+)?$/);
  if (!m) {
    return {
      normalizedContract: contractInput.trim(),
      normalizedDeclarer: dir,
      nsScore: 0,
      adjusted: null,
      valid: false,
    };
  }

  const level = Number(m[1]);
  const strain = (m[2] === "N" ? "NT" : m[2]) as "C" | "D" | "H" | "S" | "NT";
  const doubled: 0 | 1 | 2 = m[3] === "XX" ? 2 : m[3] === "X" ? 1 : 0;
  const suffix = m[4] || "=";
  const target = 6 + level;
  let tricksMade = target;
  if (suffix.startsWith("+")) tricksMade = target + Number(suffix.slice(1));
  else if (suffix.startsWith("-")) tricksMade = target - Number(suffix.slice(1));

  if (tricksMade < 0 || tricksMade > 13 || !["N", "S", "E", "W"].includes(dir)) {
    return {
      normalizedContract: contractInput.trim(),
      normalizedDeclarer: dir,
      nsScore: 0,
      adjusted: null,
      valid: false,
    };
  }

  const vul = isVulnerable(boardNo, dir);
  const rawDecl = calculateRawScore({
    level,
    strain,
    doubled,
    vulnerable: vul,
    tricksMade,
  });
  const nsScore = dir === "N" || dir === "S" ? rawDecl : -rawDecl;
  const dblStr = doubled === 2 ? "xx" : doubled === 1 ? "x" : "";

  return {
    normalizedContract: `${level}${strain}${dblStr}${suffix}`,
    normalizedDeclarer: dir,
    nsScore,
    adjusted: null,
    valid: true,
  };
}

export type ImpScoringMode =
  | "cross_imp"
  | "butler_standard"
  | "butler_trimmed";

export interface ImpStandingRow {
  rank: number;
  isTied: boolean;
  pair: PairRow;
  mpRank: number | null;
  mpPct: number | null;
  rankDiff: number | null; // mpRank - impRank (> 0 means stronger in IMP than MP)
  boardsPlayed: number;
  totalImp: number; // Cross-IMP average sum OR Butler IMP sum
  rawCrossTotal: number; // Sum of all pairwise IMPs (Cross-IMP mode)
  impPerBoard: number;
  roundImp: Record<number, number>; // keyed by round_no
}

export interface ImpRescoreResult {
  mode: ImpScoringMode;
  boardsScored: number;
  adjustedSkipped: number;
  scoredRoundNos: number[];
  standings: ImpStandingRow[];
}

function isNonPlayedAdjustedRow(br: BoardResultRow): boolean {
  const upper = String(br.contract ?? "").trim().toUpperCase();
  if (
    isPureNoPlayContract(upper) ||
    upper === "ADJ" ||
    upper.startsWith("ADJ ") ||
    upper.startsWith("ADJ(") ||
    upper.startsWith("PEN") ||
    upper.startsWith("NP ")
  ) {
    return true;
  }
  const parsed = parseCompactContractScore(br.board_no, br.contract, br.declarer);
  return Boolean(parsed.isNoPlay || parsed.adjusted !== null);
}

/**
 * Pure read-only IMP rescoring engine (WBF Cross-IMP, Butler Standard Datum,
 * and Butler Trimmed Datum) computed directly from board_results without
 * touching any database records or official Matchpoints standings.
 */
export function computeImpRescore(params: {
  event: EventConfig;
  pairs: PairRow[];
  rounds: RoundRow[];
  boardResults: BoardResultRow[];
  mpStandings: StandingRow[];
  mode: ImpScoringMode;
  rrFilter?: "all" | 1 | 2;
}): ImpRescoreResult {
  const {
    event,
    pairs,
    rounds,
    boardResults,
    mpStandings,
    mode,
    rrFilter = "all",
  } = params;

  const roundByNo = new Map<number, RoundRow>();
  for (const r of rounds) roundByNo.set(r.round_no, r);

  const mpByPairId = new Map<number, { rank: number; pct: number }>();
  for (const s of mpStandings) {
    mpByPairId.set(s.pair.id, { rank: s.rank, pct: s.totalScore });
  }

  // Group board results by (day_no, board_no)
  const byBoard = new Map<string, { roundNo: number; rows: BoardResultRow[] }>();
  const scoredRoundSet = new Set<number>();

  for (const br of boardResults) {
    const rNo = getRoundNoForSessionBoard(
      event.id,
      br.day_no,
      br.board_no,
      event.boards_per_round
    );
    const rd = roundByNo.get(rNo);
    if (rrFilter !== "all" && rd && rd.rr_number !== rrFilter) continue;

    const key = `${br.day_no}:${br.board_no}`;
    let grp = byBoard.get(key);
    if (!grp) {
      grp = { roundNo: rNo, rows: [] };
      byBoard.set(key, grp);
    }
    grp.rows.push(br);
  }

  const accByPair = new Map<
    number,
    {
      totalImp: number;
      rawCrossTotal: number;
      boardsPlayed: number;
      roundImp: Map<number, number>;
    }
  >();

  for (const p of pairs) {
    if (!p.is_active) continue;
    accByPair.set(p.id, {
      totalImp: 0,
      rawCrossTotal: 0,
      boardsPlayed: 0,
      roundImp: new Map<number, number>(),
    });
  }

  let boardsScored = 0;
  let adjustedSkipped = 0;

  for (const grp of byBoard.values()) {
    const played: BoardResultRow[] = [];
    for (const row of grp.rows) {
      if (isNonPlayedAdjustedRow(row)) {
        adjustedSkipped++;
      } else {
        played.push(row);
      }
    }
    const n = played.length;
    if (n < 2) continue;

    boardsScored++;
    scoredRoundSet.add(grp.roundNo);

    if (mode === "cross_imp") {
      const denom = n - 1;
      for (const row of played) {
        let rawSum = 0;
        for (const other of played) {
          if (other === row) continue;
          rawSum += diffToImp(row.ns_score - other.ns_score);
        }
        const avgImp = rawSum / denom;

        const nsAcc = accByPair.get(row.ns_pair_id);
        if (nsAcc) {
          nsAcc.totalImp += avgImp;
          nsAcc.rawCrossTotal += rawSum;
          nsAcc.boardsPlayed += 1;
          nsAcc.roundImp.set(
            grp.roundNo,
            (nsAcc.roundImp.get(grp.roundNo) ?? 0) + avgImp
          );
        }
        const ewAcc = accByPair.get(row.ew_pair_id);
        if (ewAcc) {
          ewAcc.totalImp -= avgImp;
          ewAcc.rawCrossTotal -= rawSum;
          ewAcc.boardsPlayed += 1;
          ewAcc.roundImp.set(
            grp.roundNo,
            (ewAcc.roundImp.get(grp.roundNo) ?? 0) - avgImp
          );
        }
      }
    } else {
      // Butler IMP (Standard Datum or Trimmed Datum)
      const sortedScores = played
        .map((r) => r.ns_score)
        .sort((a, b) => a - b);
      const datumPool =
        mode === "butler_trimmed" && sortedScores.length >= 4
          ? sortedScores.slice(1, sortedScores.length - 1)
          : sortedScores;
      const mean =
        datumPool.reduce((sum, v) => sum + v, 0) / datumPool.length;
      // WBF Datum: rounded to nearest 10 (half-up)
      const datum = roundHalfUp(mean / 10, 0) * 10;

      for (const row of played) {
        const nsImp = diffToImp(row.ns_score - datum);
        const nsAcc = accByPair.get(row.ns_pair_id);
        if (nsAcc) {
          nsAcc.totalImp += nsImp;
          nsAcc.rawCrossTotal += nsImp;
          nsAcc.boardsPlayed += 1;
          nsAcc.roundImp.set(
            grp.roundNo,
            (nsAcc.roundImp.get(grp.roundNo) ?? 0) + nsImp
          );
        }
        const ewAcc = accByPair.get(row.ew_pair_id);
        if (ewAcc) {
          ewAcc.totalImp -= nsImp;
          ewAcc.rawCrossTotal -= nsImp;
          ewAcc.boardsPlayed += 1;
          ewAcc.roundImp.set(
            grp.roundNo,
            (ewAcc.roundImp.get(grp.roundNo) ?? 0) - nsImp
          );
        }
      }
    }
  }

  const rows = pairs
    .filter((p) => p.is_active)
    .map((pair) => {
      const acc = accByPair.get(pair.id)!;
      const totalImp = roundHalfUp(acc.totalImp, 2);
      const rawCrossTotal = roundHalfUp(acc.rawCrossTotal, 0);
      const impPerBoard =
        acc.boardsPlayed > 0
          ? roundHalfUp(acc.totalImp / acc.boardsPlayed, 2)
          : 0;
      const roundImpObj: Record<number, number> = {};
      for (const [rNo, val] of acc.roundImp.entries()) {
        roundImpObj[rNo] = roundHalfUp(val, 2);
      }
      const mpInfo = mpByPairId.get(pair.id);
      return {
        pair,
        mpRank: mpInfo?.rank ?? null,
        mpPct: mpInfo?.pct ?? null,
        boardsPlayed: acc.boardsPlayed,
        totalImp,
        rawCrossTotal,
        impPerBoard,
        roundImp: roundImpObj,
      };
    })
    .sort(
      (a, b) =>
        b.totalImp - a.totalImp ||
        b.rawCrossTotal - a.rawCrossTotal ||
        a.pair.pair_no - b.pair.pair_no
    );

  // Assign standard competition ranking (1, 2, 3, 4=, 4=, 6)
  const ranks: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (
      i > 0 &&
      Math.abs(rows[i].totalImp - rows[i - 1].totalImp) <= 1e-6 &&
      rows[i].boardsPlayed > 0
    ) {
      ranks.push(ranks[i - 1]);
    } else {
      ranks.push(i + 1);
    }
  }
  const rankCounts = new Map<number, number>();
  for (const r of ranks) rankCounts.set(r, (rankCounts.get(r) ?? 0) + 1);

  const standings: ImpStandingRow[] = rows.map((r, i) => {
    const rank = ranks[i];
    return {
      ...r,
      rank,
      isTied: (rankCounts.get(rank) ?? 1) > 1,
      rankDiff: r.mpRank !== null ? r.mpRank - rank : null,
    };
  });

  return {
    mode,
    boardsScored,
    adjustedSkipped,
    scoredRoundNos: Array.from(scoredRoundSet).sort((a, b) => a - b),
    standings,
  };
}
