import * as XLSX from "xlsx";

export interface ParsedRankRow {
  rankText: string;
  rank: number;
  pairNo: number;
  player1: string;
  player2: string;
  rawNames: string;
  boards: number;
  totalMp: number;
  maxMp: number;
  pctScore: number;
}

export interface ParsedRanksWorkbook {
  kind: "ranks";
  title: string;
  movementInfo: string;
  rows: ParsedRankRow[];
}

export interface ParsedTravellerRow {
  boardNo: number;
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
}

export interface ParsedTravellersWorkbook {
  kind: "travellers";
  title: string;
  neubergTop: number;
  boards: number[];
  rows: ParsedTravellerRow[];
}

function splitNames(raw: string): { player1: string; player2: string } {
  const cleaned = raw.trim();
  const parts = cleaned.split(/\s*&\s*|\s*\/\s*|\s+-\s+/);
  if (parts.length >= 2) {
    return {
      player1: parts[0].trim(),
      player2: parts.slice(1).join(" & ").trim(),
    };
  }
  return { player1: cleaned, player2: "" };
}

function toNumber(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  const s = String(v ?? "").trim().replace(",", ".");
  if (!s) return fallback;
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

export function parseJeffSmithRanksBuffer(
  buffer: Buffer | Uint8Array | ArrayBuffer
): ParsedRanksWorkbook {
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
  });

  const title =
    String(
      grid.find((r) => String(r[0] ?? "").trim().length > 0)?.[0] ?? ""
    ).trim();
  const movementInfo =
    String(
      grid.find(
        (r) =>
          String(r[0] ?? "").includes("Movement") ||
          String(r[0] ?? "").includes("Received")
      )?.[0] ?? ""
    ).trim();

  const headerIdx = grid.findIndex(
    (r) => String(r[0] ?? "").trim().toLowerCase() === "rank"
  );
  if (headerIdx < 0) {
    throw new Error(
      "Header kolom 'Rank' tidak ditemukan pada file Excel Ranks Jeff Smith."
    );
  }

  const rows: ParsedRankRow[] = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const r = grid[i];
    const rankStr = String(r[0] ?? "").trim();
    const pairNo = Math.floor(toNumber(r[1], 0));
    if (!rankStr || rankStr.startsWith("(") || pairNo < 1) continue;
    const rawNames = String(r[2] ?? "").trim();
    const { player1, player2 } = splitNames(rawNames);
    rows.push({
      rankText: rankStr,
      rank: parseInt(rankStr.replace(/[^\d]/g, ""), 10) || rows.length + 1,
      pairNo,
      player1: player1 || `Pemain ${pairNo}A`,
      player2: player2 || `Pemain ${pairNo}B`,
      rawNames,
      boards: Math.floor(toNumber(r[3], 0)),
      totalMp: toNumber(r[4], 0),
      maxMp: toNumber(r[5], 0),
      pctScore: toNumber(r[6], 0),
    });
  }

  return { kind: "ranks", title, movementInfo, rows };
}

export function parseJeffSmithTravellersBuffer(
  buffer: Buffer | Uint8Array | ArrayBuffer,
  defaultNeubergTop?: number
): ParsedTravellersWorkbook {
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
  });

  const title =
    String(
      grid.find((r) => String(r[0] ?? "").trim().length > 0)?.[0] ?? ""
    ).trim();

  let detectedTop = defaultNeubergTop ?? 0;
  for (let i = 0; i < Math.min(10, grid.length); i++) {
    const text = String(grid[i]?.[0] ?? "");
    const m = text.match(/Neuberg\s+Top\s*=\s*(\d+(?:\.\d+)?)/i);
    if (m) {
      detectedTop = Number(m[1]);
      break;
    }
  }

  const rawRows: Omit<ParsedTravellerRow, "pctNs" | "pctEw" | "neubergTop">[] =
    [];
  const boardSet = new Set<number>();

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? "")
        .replace(/\u00a0/g, " ")
        .trim();
      const match = cell.match(/^Board\s+(\d+)\b/i);
      if (!match) continue;

      const boardNo = parseInt(match[1], 10);
      boardSet.add(boardNo);

      // Locate 'NS' header row underneath
      let hr = r + 1;
      while (
        hr < grid.length &&
        String(grid[hr]?.[c] ?? "").trim().toUpperCase() !== "NS"
      ) {
        hr++;
      }
      if (hr >= grid.length) continue;

      for (let dr = hr + 1; dr < grid.length; dr++) {
        const drow = grid[dr];
        const nsVal = drow?.[c];
        const ewVal = drow?.[c + 1];
        if (
          nsVal === "" ||
          ewVal === "" ||
          nsVal === undefined ||
          ewVal === undefined
        ) {
          break;
        }
        const nsPairNo = Math.floor(toNumber(nsVal, 0));
        const ewPairNo = Math.floor(toNumber(ewVal, 0));
        if (nsPairNo < 1 || ewPairNo < 1) break;

        const contract = String(drow[c + 2] ?? "").trim();
        const declarer = String(drow[c + 3] ?? "").trim();
        const leadCard = String(drow[c + 4] ?? "").trim();
        const nsPlusRaw = String(drow[c + 5] ?? "").trim();
        const nsMinusRaw = String(drow[c + 6] ?? "").trim();

        let nsScore = 0;
        if (nsPlusRaw && nsPlusRaw.toLowerCase() !== "pass") {
          nsScore = Math.round(toNumber(nsPlusRaw, 0));
        } else if (nsMinusRaw && nsMinusRaw.toLowerCase() !== "pass") {
          nsScore = -Math.round(toNumber(nsMinusRaw, 0));
        }

        const mpNs = toNumber(drow[c + 7], 0);
        const mpEw = toNumber(drow[c + 8], 0);

        rawRows.push({
          boardNo,
          nsPairNo,
          ewPairNo,
          contract: contract || "PASS",
          declarer,
          leadCard,
          nsScore,
          mpNs,
          mpEw,
        });
      }
    }
  }

  // Infer Neuberg top from mpNs + mpEw if not explicitly printed in header
  if (!detectedTop && rawRows.length > 0) {
    detectedTop = Math.max(...rawRows.map((x) => x.mpNs + x.mpEw));
  }
  if (!detectedTop) detectedTop = 10;

  const rows: ParsedTravellerRow[] = rawRows.map((x) => {
    const top = x.mpNs + x.mpEw > 0 ? x.mpNs + x.mpEw : detectedTop;
    return {
      ...x,
      neubergTop: top,
      pctNs: Math.round((x.mpNs / top) * 10000) / 100,
      pctEw: Math.round((x.mpEw / top) * 10000) / 100,
    };
  });

  return {
    kind: "travellers",
    title,
    neubergTop: detectedTop,
    boards: Array.from(boardSet).sort((a, b) => a - b),
    rows,
  };
}

export function detectJeffSmithExcelKind(
  buffer: Buffer | Uint8Array | ArrayBuffer
): "ranks" | "travellers" | "unknown" {
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = (wb.SheetNames[0] || "").toLowerCase();
  if (sheetName.includes("traveller")) return "travellers";
  if (sheetName.includes("rank")) return "ranks";

  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
  });
  for (let i = 0; i < Math.min(15, grid.length); i++) {
    const line = grid[i].map((c) => String(c ?? "")).join(" ");
    if (/Board\s+\d+/i.test(line)) return "travellers";
    if (/\bRank\b.*\bPair\b/i.test(line)) return "ranks";
  }
  return "unknown";
}
