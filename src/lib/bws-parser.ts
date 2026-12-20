import MDBReader from "mdb-reader";
import {
  calculateRawScore,
  isPureNoPlayContract,
  isVulnerable,
  roundHalfUp,
} from "./bridge";

export interface BwsTravellerRow {
  boardNo: number;
  localRound: number;
  tableNo: number;
  nsPairNo: number;
  ewPairNo: number;
  contract: string;
  declarer: string;
  leadCard: string;
  nsScore: number;
  mpNs: number;
  mpEw: number;
  pctNs: number;
  pctEw: number;
  neubergTop: number;
  isAdjusted: boolean;
  isNoPlay?: boolean;
}

export interface BwsRoundSummary {
  localRound: number;
  boardStart: number;
  boardEnd: number;
  receivedCount: number;
  expectedCount: number;
  isComplete: boolean;
  pairScores: {
    pairNo: number;
    boardsPlayed: number;
    totalMp: number;
    maxMp: number;
    pctScore: number;
    rankInRound: number;
  }[];
}

export interface BwsParseResult {
  sessionName: string;
  sectionDescription: string;
  sectionTables: number;
  totalRawRows: number;
  dedupedRows: number;
  uniqueBoards: number;
  travellers: BwsTravellerRow[];
  roundSummaries: BwsRoundSummary[];
}

interface RawBwsReceived {
  ID?: number;
  Section?: number;
  Table?: number;
  Round?: number;
  Board?: number;
  PairNS?: number;
  PairEW?: number;
  Declarer?: number;
  "NS/EW"?: string;
  Contract?: string;
  Result?: string;
  LeadCard?: string;
  Remarks?: string;
  Erased?: boolean;
}

function normalizeLeadCard(lead: unknown): string {
  const raw = String(lead ?? "").trim().toUpperCase();
  if (!raw || raw === "-") return "";
  return raw.replace(/\s+/g, "");
}

function parseAdjustedPct(text: string): { nsPct: number; ewPct: number } | null {
  const t = text.trim().toUpperCase().replace(/\s+/g, "");
  if (!t) return null;
  if (t === "A+" || t === "AVE+" || t === "AVG+") return { nsPct: 60, ewPct: 40 };
  if (t === "A=" || t === "AVE=" || t === "AVG=" || t === "AVE") {
    return { nsPct: 50, ewPct: 50 };
  }
  if (t === "A-" || t === "AVE-" || t === "AVG-") return { nsPct: 40, ewPct: 60 };
  // Split artificial scores like "60/40", "60%/40%", "60-40", "A+/A-", "AVE+/AVE="
  const mPct = t.match(/^(\d{1,3})%?[/-](\d{1,3})%?$/);
  if (mPct) {
    const a = Number(mPct[1]);
    const b = Number(mPct[2]);
    if (a <= 100 && b <= 100) return { nsPct: a, ewPct: b };
  }
  const mSinglePct = t.match(/^(\d{1,3})%$/);
  if (mSinglePct) {
    const a = Number(mSinglePct[1]);
    if (a <= 100) return { nsPct: a, ewPct: 100 - a };
  }
  const mAvg = t.match(/^(?:AVE|AVG|A)([+=-])[/-](?:AVE|AVG|A)([+=-])$/);
  if (mAvg) {
    const toPct = (code: string) =>
      code === "+" ? 60 : code === "-" ? 40 : 50;
    return { nsPct: toPct(mAvg[1]), ewPct: toPct(mAvg[2]) };
  }
  return null;
}

function parseContractAndScore(
  boardNo: number,
  contractRawInput: unknown,
  resultRawInput: unknown,
  dirRawInput: unknown,
  remarksRawInput: unknown
): {
  contract: string;
  declarer: string;
  nsScore: number;
  adjusted: { nsPct: number; ewPct: number } | null;
  isNoPlay?: boolean;
} {
  const contractRaw = String(contractRawInput ?? "").trim().toUpperCase();
  const resultRaw = String(resultRawInput ?? "").trim().toUpperCase();
  const dir = String(dirRawInput ?? "").trim().toUpperCase();
  const remarks = String(remarksRawInput ?? "").trim();

  // Check adjusted / artificial score first (in Contract or Result or Remarks)
  const adj =
    parseAdjustedPct(contractRaw) ??
    parseAdjustedPct(resultRaw) ??
    parseAdjustedPct(remarks);
  if (adj) {
    return {
      contract: contractRaw || resultRaw || "AVE",
      declarer: "",
      nsScore: 0,
      adjusted: adj,
    };
  }

  // Pure No Play (Not Played in Bridgemate with no artificial % assigned)
  if (
    isPureNoPlayContract(contractRaw) ||
    isPureNoPlayContract(resultRaw) ||
    remarks.toUpperCase().includes("NOT PLAYED") ||
    remarks.toUpperCase().includes("NO PLAY")
  ) {
    return {
      contract: "NP",
      declarer: "",
      nsScore: 0,
      adjusted: null,
      isNoPlay: true,
    };
  }

  // Passed out board
  if (
    contractRaw === "PASS" ||
    contractRaw === "AP" ||
    contractRaw === "PO" ||
    contractRaw === "P" ||
    contractRaw === "ALL PASS"
  ) {
    return {
      contract: "PASS",
      declarer: "",
      nsScore: 0,
      adjusted: null,
    };
  }

  // Standard Bridgemate contract: e.g. "4 S", "3 NT", "4 C x", "6 H xx"
  const m = contractRaw.match(/^([1-7])\s*(C|D|H|S|NT|N)\s*(XX|X)?$/);
  if (!m) {
    // Fallback: treat unparseable contract safely as 50/50 adjusted rather than crashing live sync
    return {
      contract: contractRaw || "ADJ",
      declarer: dir,
      nsScore: 0,
      adjusted: { nsPct: 50, ewPct: 50 },
    };
  }

  const level = Number(m[1]);
  const strain = (m[2] === "N" ? "NT" : m[2]) as "C" | "D" | "H" | "S" | "NT";
  const doubled: 0 | 1 | 2 = m[3] === "XX" ? 2 : m[3] === "X" ? 1 : 0;
  const target = 6 + level;

  let tricksMade = target;
  let resultSuffix = "=";
  if (resultRaw === "=" || resultRaw === "" || resultRaw === "0") {
    tricksMade = target;
    resultSuffix = "=";
  } else if (resultRaw.startsWith("+")) {
    const over = Number(resultRaw.slice(1));
    if (Number.isFinite(over)) {
      tricksMade = target + over;
      resultSuffix = `+${over}`;
    }
  } else if (resultRaw.startsWith("-")) {
    const down = Number(resultRaw.slice(1));
    if (Number.isFinite(down)) {
      tricksMade = target - down;
      resultSuffix = `-${down}`;
    }
  } else if (/^\d+$/.test(resultRaw)) {
    // Some BCS configs store total tricks made (e.g. 10)
    const n = Number(resultRaw);
    tricksMade = n;
    const diff = n - target;
    resultSuffix = diff === 0 ? "=" : diff > 0 ? `+${diff}` : `${diff}`;
  }

  const safeDir = ["N", "S", "E", "W"].includes(dir) ? dir : "N";
  const vul = isVulnerable(boardNo, safeDir);
  const rawDeclarerScore = calculateRawScore({
    level,
    strain,
    doubled,
    vulnerable: vul,
    tricksMade,
  });
  const nsScore =
    safeDir === "N" || safeDir === "S" ? rawDeclarerScore : -rawDeclarerScore;

  const dblStr = doubled === 2 ? "xx" : doubled === 1 ? "x" : "";
  const compactContract = `${level}${strain}${dblStr}${resultSuffix}`;

  return {
    contract: compactContract,
    declarer: safeDir,
    nsScore,
    adjusted: null,
  };
}

export function parseBridgemateBwsBuffer(
  buffer: Buffer,
  options: {
    expectedTables: number;
    boardsPerRound: number;
    neubergTop: number;
    sectionFilter?: number | null;
  }
): BwsParseResult {
  const { expectedTables, boardsPerRound, neubergTop, sectionFilter } = options;
  const reader = new MDBReader(buffer);
  const tableNames = new Set(reader.getTableNames());

  if (!tableNames.has("ReceivedData")) {
    throw new Error(
      "File .bws tidak memiliki tabel ReceivedData (bukan database Bridgemate yang valid)."
    );
  }

  const sessionRows = tableNames.has("Session")
    ? (reader.getTable("Session").getData() as Record<string, unknown>[])
    : [];
  const sectionRows = tableNames.has("Section")
    ? (reader.getTable("Section").getData() as Record<string, unknown>[])
    : [];
  const receivedRows = reader
    .getTable("ReceivedData")
    .getData() as RawBwsReceived[];

  const sessionName = String(sessionRows[0]?.Name ?? "").trim();
  const targetSection =
    sectionFilter !== undefined && sectionFilter !== null
      ? sectionRows.find((s) => Number(s.ID) === sectionFilter) ?? sectionRows[0]
      : sectionRows[0];
  const sectionId = targetSection ? Number(targetSection.ID ?? 1) : 1;
  const sectionDescription = String(targetSection?.Description ?? "").trim();
  const sectionTables = Number(targetSection?.Tables ?? expectedTables);

  // Filter non-erased rows for target section and deduplicate by (Board, PairNS, PairEW) keeping highest ID
  const dedupMap = new Map<string, RawBwsReceived>();
  for (const row of receivedRows) {
    if (row.Erased) continue;
    if (
      sectionRows.length > 1 &&
      row.Section !== undefined &&
      Number(row.Section) !== sectionId
    ) {
      continue;
    }
    const boardNo = Number(row.Board ?? 0);
    const ns = Number(row.PairNS ?? 0);
    const ew = Number(row.PairEW ?? 0);
    if (boardNo < 1 || ns < 1 || ew < 1) continue;

    const key = `${boardNo}-${ns}-${ew}`;
    const prev = dedupMap.get(key);
    const currId = Number(row.ID ?? 0);
    const prevId = Number(prev?.ID ?? -1);
    if (!prev || currId >= prevId) {
      dedupMap.set(key, row);
    }
  }

  // Group by board number to compute WBF 2-1-0 Matchpoints with Neuberg adjustment
  const byBoard = new Map<
    number,
    {
      raw: RawBwsReceived;
      parsed: ReturnType<typeof parseContractAndScore>;
    }[]
  >();

  for (const raw of dedupMap.values()) {
    const boardNo = Number(raw.Board);
    const parsed = parseContractAndScore(
      boardNo,
      raw.Contract,
      raw.Result,
      raw["NS/EW"],
      raw.Remarks
    );
    const list = byBoard.get(boardNo) ?? [];
    list.push({ raw, parsed });
    byBoard.set(boardNo, list);
  }

  const topMp = neubergTop > 0 ? neubergTop : (expectedTables - 1) * 2;
  const travellers: BwsTravellerRow[] = [];

  for (const [boardNo, entries] of byBoard.entries()) {
    const pureNpCount = entries.filter((e) => e.parsed.isNoPlay).length;
    const effectiveTables = Math.max(1, expectedTables - pureNpCount);
    // Jeff Smith PairsScorer "Simple MP":
    // - Pure No Play drops board top to (effectiveTables - 1) * 2 (e.g. Top 6 for 4 of 5 tables)
    // - Artificial Adj (e.g. 40%/40%) keeps Top 8/10 and adds +1 tie MP per adjusted/unplayed table
    const boardTop =
      pureNpCount > 0 && effectiveTables >= 2
        ? (effectiveTables - 1) * 2
        : topMp;

    const played = entries.filter(
      (e) => !e.parsed.adjusted && !e.parsed.isNoPlay
    );
    const nPlayed = played.length;
    const tieBonus = Math.max(0, effectiveTables - nPlayed);
    const localRound = Math.floor((boardNo - 1) / boardsPerRound) + 1;

    for (const entry of entries) {
      const nsPairNo = Number(entry.raw.PairNS);
      const ewPairNo = Number(entry.raw.PairEW);
      const tableNo = Number(entry.raw.Table ?? 0);
      const leadCard = normalizeLeadCard(entry.raw.LeadCard);

      let mpNs = 0;
      let mpEw = 0;

      if (entry.parsed.isNoPlay) {
        mpNs = 0;
        mpEw = 0;
      } else if (entry.parsed.adjusted) {
        mpNs = roundHalfUp((entry.parsed.adjusted.nsPct / 100) * boardTop, 2);
        mpEw = roundHalfUp((entry.parsed.adjusted.ewPct / 100) * boardTop, 2);
      } else {
        let rawMp = 0;
        for (const other of played) {
          if (other === entry) continue;
          if (entry.parsed.nsScore > other.parsed.nsScore) rawMp += 2;
          else if (entry.parsed.nsScore === other.parsed.nsScore) rawMp += 1;
        }
        mpNs = roundHalfUp(rawMp + tieBonus, 2);
        mpEw = roundHalfUp(boardTop - mpNs, 2);
      }

      const pctNs = entry.parsed.isNoPlay
        ? 0
        : boardTop > 0
          ? roundHalfUp((mpNs / boardTop) * 100, 2)
          : 50;
      const pctEw = entry.parsed.isNoPlay
        ? 0
        : boardTop > 0
          ? roundHalfUp((mpEw / boardTop) * 100, 2)
          : 50;

      travellers.push({
        boardNo,
        localRound,
        tableNo,
        nsPairNo,
        ewPairNo,
        contract: entry.parsed.contract,
        declarer: entry.parsed.declarer,
        leadCard,
        nsScore: entry.parsed.nsScore,
        mpNs,
        mpEw,
        pctNs,
        pctEw,
        neubergTop: boardTop,
        isAdjusted: Boolean(entry.parsed.adjusted),
        isNoPlay: Boolean(entry.parsed.isNoPlay),
      });
    }
  }

  travellers.sort(
    (a, b) =>
      a.boardNo - b.boardNo ||
      b.nsScore - a.nsScore ||
      a.nsPairNo - b.nsPairNo
  );

  // Build per-round summaries
  const byLocalRound = new Map<number, BwsTravellerRow[]>();
  for (const t of travellers) {
    const list = byLocalRound.get(t.localRound) ?? [];
    list.push(t);
    byLocalRound.set(t.localRound, list);
  }

  const expectedPerRound = expectedTables * boardsPerRound;
  const maxMpPerRound = boardsPerRound * topMp;
  const roundSummaries: BwsRoundSummary[] = [];

  for (const [localRound, rTravs] of Array.from(byLocalRound.entries()).sort(
    (a, b) => a[0] - b[0]
  )) {
    const boardStart = (localRound - 1) * boardsPerRound + 1;
    const boardEnd = localRound * boardsPerRound;
    const pairAcc = new Map<number, { mp: number; maxMp: number; boards: number }>();

    for (const t of rTravs) {
      const pNs = pairAcc.get(t.nsPairNo) ?? { mp: 0, maxMp: 0, boards: 0 };
      const pEw = pairAcc.get(t.ewPairNo) ?? { mp: 0, maxMp: 0, boards: 0 };
      if (!t.isNoPlay) {
        pNs.mp += t.mpNs;
        pNs.maxMp += t.neubergTop;
        pNs.boards += 1;
        pEw.mp += t.mpEw;
        pEw.maxMp += t.neubergTop;
        pEw.boards += 1;
      }
      pairAcc.set(t.nsPairNo, pNs);
      pairAcc.set(t.ewPairNo, pEw);
    }

    const pairScoresRaw = Array.from(pairAcc.entries()).map(
      ([pairNo, acc]) => {
        const pairMax = roundHalfUp(acc.maxMp, 2);
        const totalMp = roundHalfUp(acc.mp, 2);
        const pctScore =
          pairMax > 0 ? roundHalfUp((totalMp / pairMax) * 100, 2) : 0;
        return {
          pairNo,
          boardsPlayed: acc.boards,
          totalMp,
          maxMp: pairMax > 0 ? pairMax : roundHalfUp(maxMpPerRound, 2),
          pctScore,
        };
      }
    );

    const sorted = [...pairScoresRaw].sort(
      (a, b) => b.pctScore - a.pctScore || b.totalMp - a.totalMp || a.pairNo - b.pairNo
    );
    const rankMap = new Map<number, number>();
    sorted.forEach((p, idx) => {
      const prev = idx > 0 ? sorted[idx - 1] : null;
      rankMap.set(
        p.pairNo,
        prev && Math.abs(prev.totalMp - p.totalMp) < 1e-6
          ? rankMap.get(prev.pairNo)!
          : idx + 1
      );
    });

    const isComplete = rTravs.length >= expectedPerRound;

    roundSummaries.push({
      localRound,
      boardStart,
      boardEnd,
      receivedCount: rTravs.length,
      expectedCount: expectedPerRound,
      isComplete,
      pairScores: sorted.map((p) => ({
        ...p,
        rankInRound: rankMap.get(p.pairNo) ?? 1,
      })),
    });
  }

  return {
    sessionName,
    sectionDescription,
    sectionTables,
    totalRawRows: receivedRows.length,
    dedupedRows: travellers.length,
    uniqueBoards: byBoard.size,
    travellers,
    roundSummaries,
  };
}
