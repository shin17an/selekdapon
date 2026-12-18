import type { JeffSmithParseResult, ParsedJeffSmithRow } from "./types";

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseLocaleNumber(raw: string | undefined | null): number | null {
  if (!raw) return null;
  let cleaned = raw.trim().replace(/%/g, "").replace(/\s+/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "—") return null;
  // Support Indonesian decimal comma (e.g. "12,45") if no dot is present
  if (cleaned.includes(",") && !cleaned.includes(".")) {
    cleaned = cleaned.replace(",", ".");
  } else if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned = cleaned.replace(/,/g, "");
  }
  const match = cleaned.match(/^[+-]?\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function splitPairNames(raw: string): { player1?: string; player2?: string } {
  const cleaned = decodeEntities(raw).replace(/^Pair\s*\d+\s*[:.-]?\s*/i, "");
  if (!cleaned) return {};
  const separators = [/\s+&\s+/, /\s*\/\s*/, /\s+-\s+/, /\s+dan\s+/i, /\s+\+\s+/];
  for (const sep of separators) {
    const parts = cleaned.split(sep).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return { player1: parts[0], player2: parts.slice(1).join(" / ") };
    }
  }
  return { player1: cleaned };
}

function getXmlTagValue(block: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? decodeEntities(m[1].replace(/<[^>]+>/g, " ")) : null;
}

function getAllXmlBlocks(xml: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>`, "gi");
  return xml.match(re) ?? [];
}

/**
 * Parse USEBIO XML exported from Jeff Smith PairsScorer / EBUScore.
 */
export function parseUsebioXml(xml: string): JeffSmithParseResult {
  const warnings: string[] = [];
  const method =
    getXmlTagValue(xml, "SCORING_METHOD") ||
    getXmlTagValue(xml, "PAIRWISE_SCORING_METHOD") ||
    undefined;

  const pairBlocks = getAllXmlBlocks(xml, "PAIR");
  const rows: ParsedJeffSmithRow[] = [];

  for (const block of pairBlocks) {
    const pairNoRaw =
      getXmlTagValue(block, "PAIR_NUMBER") ||
      getXmlTagValue(block, "PAIR_ID") ||
      getXmlTagValue(block, "NUMBER");
    const pairNo = pairNoRaw ? parseInt(pairNoRaw.replace(/[^\d]/g, ""), 10) : NaN;

    const playerBlocks = getAllXmlBlocks(block, "PLAYER");
    const playerNames: string[] = [];
    for (const pb of playerBlocks) {
      const pname =
        getXmlTagValue(pb, "PLAYER_NAME") ||
        getXmlTagValue(pb, "NAME");
      if (pname) playerNames.push(pname);
    }

    const pct = parseLocaleNumber(getXmlTagValue(block, "PERCENTAGE"));
    const totalScore = parseLocaleNumber(getXmlTagValue(block, "TOTAL_SCORE"));
    const vps = parseLocaleNumber(
      getXmlTagValue(block, "VPS") ||
        getXmlTagValue(block, "VICTORY_POINTS") ||
        getXmlTagValue(block, "VP")
    );
    const imps = parseLocaleNumber(
      getXmlTagValue(block, "IMPS") || getXmlTagValue(block, "CROSS_IMPS")
    );
    const placeRaw =
      getXmlTagValue(block, "PLACE") || getXmlTagValue(block, "RANK");
    const rankInRound = placeRaw
      ? parseInt(placeRaw.replace(/[^\d]/g, ""), 10)
      : null;

    // Prioritize VP -> IMP -> Percentage -> Total Score depending on method & available tags
    let primary: number | null = null;
    let secondary: number | null = null;

    const methodUpper = (method || "").toUpperCase();
    if (vps !== null) {
      primary = vps;
      secondary = imps ?? totalScore ?? pct;
    } else if (methodUpper.includes("IMP") || imps !== null) {
      primary = imps ?? totalScore;
      secondary = pct;
    } else if (methodUpper.includes("VP")) {
      primary = totalScore ?? pct;
      secondary = imps;
    } else if (pct !== null) {
      primary = pct;
      secondary = totalScore;
    } else {
      primary = totalScore;
    }

    if (Number.isFinite(pairNo) || primary !== null) {
      rows.push({
        pairNo: Number.isFinite(pairNo) ? pairNo : null,
        player1: playerNames[0],
        player2: playerNames[1],
        rawNames: playerNames.join(" & "),
        score: primary,
        secondaryScore: secondary,
        rankInRound:
          rankInRound !== null && Number.isFinite(rankInRound)
            ? rankInRound
            : null,
      });
    }
  }

  if (rows.length === 0) {
    warnings.push(
      "Tidak ditemukan elemen <PAIR> di dalam file USEBIO XML. Pastikan file merupakan export hasil sesi dari Jeff Smith / EBUScore."
    );
  }

  return {
    format: "usebio_xml",
    detectedScoringMethod: method,
    rows,
    warnings,
  };
}

/**
 * Parse HTML results table exported by Jeff Smith PairsScorer / EBUScore.
 */
export function parseJeffSmithHtml(html: string): JeffSmithParseResult {
  const warnings: string[] = [];
  const tables = html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) ?? [];

  let bestGrid: string[][] = [];
  for (const tbl of tables) {
    const trMatches = tbl.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
    const grid: string[][] = [];
    for (const tr of trMatches) {
      const cells = tr.match(/<(?:td|th)\b[^>]*>[\s\S]*?<\/(?:td|th)>/gi) ?? [];
      const row = cells.map((c) => decodeEntities(c.replace(/<[^>]+>/g, " ")));
      if (row.some((cell) => cell.length > 0)) {
        grid.push(row);
      }
    }
    if (grid.length > bestGrid.length) {
      bestGrid = grid;
    }
  }

  if (bestGrid.length === 0) {
    return {
      format: "jeffsmith_html",
      rows: [],
      warnings: ["Tidak ditemukan tabel HTML (<table>) pada file yang diunggah."],
    };
  }

  const parsed = parseGridRows(bestGrid);
  return {
    ...parsed,
    format: "jeffsmith_html",
    warnings: [...warnings, ...parsed.warnings],
  };
}

/**
 * Parse CSV, TSV, or free-text copy-paste directly from Jeff Smith / Excel.
 */
export function parseTabularText(text: string): JeffSmithParseResult {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      format: "csv_tsv",
      rows: [],
      warnings: ["Teks kosong."],
    };
  }

  // Detect delimiter from first 5 lines
  const sample = lines.slice(0, 5).join("\n");
  let delimiter: RegExp | string = "\t";
  if (sample.includes("\t")) {
    delimiter = "\t";
  } else if (sample.includes(";")) {
    delimiter = ";";
  } else if (sample.includes(",")) {
    delimiter = ",";
  } else {
    delimiter = /\s{2,}|\s+/;
  }

  const grid: string[][] = lines.map((line) => {
    if (delimiter === ",") {
      // Handle basic quoted CSV fields
      const cells: string[] = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === "," && !inQuotes) {
          cells.push(current.trim());
          current = "";
        } else {
          current += ch;
        }
      }
      cells.push(current.trim());
      return cells;
    }
    return line.split(delimiter).map((c) => c.replace(/^"|"$/g, "").trim());
  });

  return parseGridRows(grid);
}

function parseGridRows(grid: string[][]): JeffSmithParseResult {
  const warnings: string[] = [];
  if (grid.length === 0) {
    return { format: "csv_tsv", rows: [], warnings: ["Tabel kosong."] };
  }

  // Check if first row looks like header
  const firstRow = grid[0];
  const headerKeywords =
    /^(pos|rank|rk|no|pair|pair\s*no|pasangan|nomor|name|names|player|pemain|score|skor|vp|vps|imp|imps|cross|butler|%|pct|percent|mp|mps|total)$/i;
  const hasHeader =
    firstRow.some((c) => headerKeywords.test(c.trim())) ||
    firstRow.every((c) => parseLocaleNumber(c) === null);

  const headers = hasHeader
    ? firstRow.map((h) => h.trim())
    : firstRow.map((_, idx) => `Kolom ${idx + 1}`);
  const dataRows = hasHeader ? grid.slice(1) : grid;

  // Detect column indices
  let pairCol = -1;
  let rankCol = -1;
  let nameCol = -1;
  let name2Col = -1;
  let scoreCol = -1;
  let secondaryCol = -1;

  if (hasHeader) {
    headers.forEach((h, i) => {
      const hl = h.toLowerCase();
      if (pairCol === -1 && /(pair|pasangan|no\.?\s*pas|nomor|pr\b|^no$)/.test(hl)) {
        pairCol = i;
      } else if (rankCol === -1 && /(pos|rank|rk|peringkat)/.test(hl)) {
        rankCol = i;
      } else if (nameCol === -1 && /(player\s*1|pemain\s*1|names?|players?|pasangan)/.test(hl)) {
        nameCol = i;
      } else if (name2Col === -1 && /(player\s*2|pemain\s*2)/.test(hl)) {
        name2Col = i;
      } else if (
        scoreCol === -1 &&
        /(^vp$|vps|score|skor|total|%|pct|percent|cross|butler|^imp$|imps)/.test(hl)
      ) {
        scoreCol = i;
      } else if (
        secondaryCol === -1 &&
        /(imp|imps|mp|mps|score|skor|%|sec|tie)/.test(hl) &&
        i !== scoreCol
      ) {
        secondaryCol = i;
      }
    });
  }

  // Heuristic fallback when no header or columns not matched
  const colCount = Math.max(...dataRows.map((r) => r.length), headers.length);
  if (pairCol === -1) {
    if (colCount === 2) {
      pairCol = 0;
      scoreCol = 1;
    } else if (colCount >= 3) {
      // Check if col 0 is integer pair no or rank, and find text column for names
      const textCols: number[] = [];
      const numCols: number[] = [];
      for (let c = 0; c < colCount; c++) {
        const vals = dataRows.map((r) => r[c] ?? "").filter(Boolean);
        const numHits = vals.filter((v) => parseLocaleNumber(v) !== null).length;
        if (numHits >= vals.length * 0.6 && vals.length > 0) numCols.push(c);
        else if (vals.length > 0) textCols.push(c);
      }

      if (textCols.length > 0 && nameCol === -1) {
        nameCol = textCols[0];
        if (textCols.length > 1 && name2Col === -1) name2Col = textCols[1];
      }

      // If two integer columns precede nameCol (e.g. Pos, Pair, Names, Score)
      const preNameNums = numCols.filter((c) => (nameCol === -1 ? true : c < nameCol));
      const postNameNums = numCols.filter((c) => (nameCol === -1 ? false : c > nameCol));

      if (preNameNums.length >= 2) {
        rankCol = preNameNums[0];
        pairCol = preNameNums[1];
      } else if (preNameNums.length === 1) {
        pairCol = preNameNums[0];
      } else if (numCols.length > 0) {
        pairCol = numCols[0];
      }

      if (scoreCol === -1) {
        if (postNameNums.length >= 1) {
          scoreCol = postNameNums[0];
          if (postNameNums.length >= 2 && secondaryCol === -1) {
            secondaryCol = postNameNums[1];
          }
        } else {
          const remaining = numCols.filter((c) => c !== pairCol && c !== rankCol);
          if (remaining.length >= 1) scoreCol = remaining[0];
          if (remaining.length >= 2 && secondaryCol === -1) {
            secondaryCol = remaining[1];
          }
        }
      }
    }
  }

  if (scoreCol === -1 && colCount >= 2) {
    scoreCol = colCount - 1;
  }

  const rows: ParsedJeffSmithRow[] = [];
  for (const r of dataRows) {
    if (r.every((c) => !c)) continue;
    const rawPair = pairCol >= 0 ? r[pairCol] : "";
    const pairNum = rawPair ? parseInt(rawPair.replace(/[^\d]/g, ""), 10) : NaN;
    const score = scoreCol >= 0 ? parseLocaleNumber(r[scoreCol]) : null;
    const secondary =
      secondaryCol >= 0 ? parseLocaleNumber(r[secondaryCol]) : null;
    const rankRaw = rankCol >= 0 ? r[rankCol] : "";
    const rank = rankRaw ? parseInt(rankRaw.replace(/[^\d]/g, ""), 10) : null;

    let player1: string | undefined;
    let player2: string | undefined;
    let rawNames: string | undefined;
    if (nameCol >= 0 && r[nameCol]) {
      if (name2Col >= 0 && r[name2Col]) {
        player1 = r[nameCol];
        player2 = r[name2Col];
        rawNames = `${player1} & ${player2}`;
      } else {
        rawNames = r[nameCol];
        const split = splitPairNames(r[nameCol]);
        player1 = split.player1;
        player2 = split.player2;
      }
    }

    if (Number.isFinite(pairNum) || score !== null) {
      rows.push({
        pairNo: Number.isFinite(pairNum) ? pairNum : null,
        player1,
        player2,
        rawNames,
        score,
        secondaryScore: secondary,
        rankInRound: rank !== null && Number.isFinite(rank) ? rank : null,
      });
    }
  }

  if (rows.length === 0) {
    warnings.push(
      "Tidak ada baris skor yang terbaca. Pastikan format memiliki kolom Nomor Pasangan dan Skor."
    );
  }

  return {
    format: "csv_tsv",
    rows,
    warnings,
    rawHeaders: headers,
    rawGrid: dataRows,
  };
}

/**
 * Auto-detect file format (USEBIO XML, Jeff Smith HTML, or CSV/TSV/Text) and parse.
 */
export function parseJeffSmithContent(
  content: string,
  filename = ""
): JeffSmithParseResult {
  const trimmed = content.trim();
  const ext = filename.toLowerCase().split(".").pop() || "";

  if (
    ext === "xml" ||
    trimmed.startsWith("<?xml") ||
    /<USEBIO\b/i.test(trimmed) ||
    /<PARTICIPANTS\b/i.test(trimmed)
  ) {
    return parseUsebioXml(trimmed);
  }

  if (
    ext === "html" ||
    ext === "htm" ||
    /<html\b/i.test(trimmed) ||
    /<table\b/i.test(trimmed)
  ) {
    return parseJeffSmithHtml(trimmed);
  }

  return parseTabularText(trimmed);
}

export function generateSampleUsebioXml(pairCount = 14): string {
  const sampleVps = [
    16.46, 15.23, 14.25, 13.12, 12.05, 11.46, 10.5, 9.5, 8.54, 7.95, 6.88, 5.75,
    4.77, 3.54,
  ];
  const sampleImps = [20, 15, 10, 8, 5, 3, 1, -1, -3, -5, -8, -10, -15, -20];

  const pairsXml = Array.from({ length: pairCount }, (_, i) => {
    const no = i + 1;
    const vp = sampleVps[i % sampleVps.length];
    const imp = sampleImps[i % sampleImps.length];
    return `      <PAIR>
        <PAIR_NUMBER>${no}</PAIR_NUMBER>
        <PLACE>${no}</PLACE>
        <VPS>${vp.toFixed(2)}</VPS>
        <IMPS>${imp}</IMPS>
        <TOTAL_SCORE>${vp.toFixed(2)}</TOTAL_SCORE>
        <PLAYER><PLAYER_NAME>Atlet ${no}A</PLAYER_NAME></PLAYER>
        <PLAYER><PLAYER_NAME>Atlet ${no}B</PLAYER_NAME></PLAYER>
      </PAIR>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<USEBIO Version="1.2">
  <EVENT EVENT_TYPE="PAIRS">
    <EVENT_DESCRIPTION>Seleksi PON Bridge - Contoh Export Jeff Smith</EVENT_DESCRIPTION>
    <SCORING_METHOD>VPS</SCORING_METHOD>
    <PARTICIPANTS>
${pairsXml}
    </PARTICIPANTS>
  </EVENT>
</USEBIO>`;
}
