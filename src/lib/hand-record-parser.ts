import { boardInfo } from "./bridge";
import type { DDMakeables, SeatKey, StrainKey } from "./types";

export interface ParsedHandDeal {
  board_no: number;
  dealer: SeatKey;
  vulnerability: "None" | "NS" | "EW" | "Both";
  hands: Record<SeatKey, Record<"S" | "H" | "D" | "C", string>>;
  hcp: Record<SeatKey, number>;
  dd_makeables: DDMakeables;
  opt_result: string;
}

const SUITS = ["S", "H", "D", "C"] as const;
const SEATS: SeatKey[] = ["N", "E", "S", "W"];
const VALID_RANKS = new Set("AKQJT98765432".split(""));
const HCP_VAL: Record<string, number> = { A: 4, K: 3, Q: 2, J: 1 };

function normalizeHolding(raw: string | undefined): string {
  const s = (raw ?? "")
    .toUpperCase()
    .replace(/10/g, "T")
    .replace(/[^AKQJT98765432]/g, "");
  return s.length > 0 ? s : "-";
}

function calcHcp(hand: Record<"S" | "H" | "D" | "C", string>): number {
  let total = 0;
  for (const su of SUITS) {
    for (const ch of hand[su]) {
      total += HCP_VAL[ch] ?? 0;
    }
  }
  return total;
}

export function validateDeal52(deal: ParsedHandDeal): void {
  const seen = new Set<string>();
  for (const seat of SEATS) {
    let count = 0;
    for (const su of SUITS) {
      const h = deal.hands[seat][su];
      if (h === "-") continue;
      for (const ch of h) {
        if (!VALID_RANKS.has(ch)) {
          throw new Error(
            `Board ${deal.board_no} (${seat} ${su}): kartu tidak valid '${ch}'`
          );
        }
        const key = `${su}${ch}`;
        if (seen.has(key)) {
          throw new Error(
            `Board ${deal.board_no}: kartu duplikat ${key} pada posisi ${seat}`
          );
        }
        seen.add(key);
        count++;
      }
    }
    if (count !== 13) {
      throw new Error(
        `Board ${deal.board_no} (${seat}): jumlah kartu ${count}, seharusnya 13`
      );
    }
  }
  if (seen.size !== 52) {
    throw new Error(
      `Board ${deal.board_no}: total kartu unik ${seen.size}, seharusnya 52`
    );
  }
}

/**
 * Parse Portable Bridge Notation (.pbn) exported from BOS, Duplimate, DealMaster, or BBO.
 */
export function parsePbnText(text: string): ParsedHandDeal[] {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n(?=\[Event\s|\[Board\s)/i)
    .map((b) => b.trim())
    .filter((b) => /\[Deal\s+"/i.test(b));

  const deals: ParsedHandDeal[] = [];
  let fallbackBoard = 1;

  for (const block of blocks) {
    const getTag = (tag: string): string => {
      const m = block.match(new RegExp(`\\[${tag}\\s+"([^"]*)"\\]`, "i"));
      return m ? m[1].trim() : "";
    };

    const boardStr = getTag("Board");
    const boardNo = parseInt(boardStr, 10) || fallbackBoard;
    fallbackBoard = boardNo + 1;

    const dealStr = getTag("Deal");
    if (!dealStr) continue;

    // Format: "N:972.9.AK.AJT7432 AJ3.Q654.96542.K QT84.KJT32.Q.Q96 K65.A87.JT873.85"
    const colonIdx = dealStr.indexOf(":");
    const firstSeat = (
      colonIdx >= 0 ? dealStr.slice(0, colonIdx).trim().toUpperCase() : "N"
    ) as SeatKey;
    const body = colonIdx >= 0 ? dealStr.slice(colonIdx + 1).trim() : dealStr;
    const seatTokens = body.split(/\s+/).filter(Boolean);
    if (seatTokens.length < 4) {
      throw new Error(`Board ${boardNo}: format tag [Deal] PBN kurang dari 4 tangan.`);
    }

    const startIdx = Math.max(0, SEATS.indexOf(firstSeat));
    const hands = {
      N: { S: "-", H: "-", D: "-", C: "-" },
      E: { S: "-", H: "-", D: "-", C: "-" },
      S: { S: "-", H: "-", D: "-", C: "-" },
      W: { S: "-", H: "-", D: "-", C: "-" },
    };

    for (let i = 0; i < 4; i++) {
      const seat = SEATS[(startIdx + i) % 4];
      const suits = seatTokens[i].split(".");
      if (suits.length !== 4) {
        throw new Error(`Board ${boardNo} (${seat}): format suit PBN tidak valid.`);
      }
      hands[seat] = {
        S: normalizeHolding(suits[0]),
        H: normalizeHolding(suits[1]),
        D: normalizeHolding(suits[2]),
        C: normalizeHolding(suits[3]),
      };
    }

    const std = boardInfo(boardNo);
    const dealerTag = getTag("Dealer").toUpperCase();
    const dealer: SeatKey = (
      ["N", "E", "S", "W"].includes(dealerTag) ? dealerTag : std.dealer
    ) as SeatKey;

    const vulTag = getTag("Vulnerable").toUpperCase();
    let vul: "None" | "NS" | "EW" | "Both" = std.vulnerability;
    if (vulTag === "NONE" || vulTag === "-" || vulTag === "LOVE") vul = "None";
    else if (vulTag === "NS") vul = "NS";
    else if (vulTag === "EW") vul = "EW";
    else if (vulTag === "ALL" || vulTag === "BOTH") vul = "Both";

    // Parse optional [OptimumResultTable] lines like "N NT 10" or "N  S 9"
    const dd: DDMakeables = { N: {}, S: {}, E: {}, W: {} };
    const ortMatch = block.match(/\[OptimumResultTable[^\]]*\]([\s\S]*?)(?=\n\[|$)/i);
    if (ortMatch) {
      for (const line of ortMatch[1].split("\n")) {
        const m = line.trim().match(/^([NESW])\s+(NT|N|S|H|D|C)\s+(\d{1,2})/i);
        if (m) {
          const st = m[1].toUpperCase() as SeatKey;
          const strain = (m[2].toUpperCase() === "N" ? "NT" : m[2].toUpperCase()) as StrainKey;
          const tricks = parseInt(m[3], 10);
          if (tricks >= 7 && tricks <= 13) {
            dd[st][strain] = tricks - 6;
          }
        }
      }
    }

    const optScore = getTag("OptimumScore");
    const optContract = getTag("OptimumContract");
    const optResult = [optContract, optScore].filter(Boolean).join("; ");

    const deal: ParsedHandDeal = {
      board_no: boardNo,
      dealer,
      vulnerability: vul,
      hands,
      hcp: {
        N: calcHcp(hands.N),
        E: calcHcp(hands.E),
        S: calcHcp(hands.S),
        W: calcHcp(hands.W),
      },
      dd_makeables: dd,
      opt_result: optResult,
    };
    validateDeal52(deal);
    deals.push(deal);
  }

  return deals.sort((a, b) => a.board_no - b.board_no);
}

/**
 * Parse BOS-generated PDF hand records (3x4 board grid layout, A4 portrait)
 * natively in serverless Node.js via unpdf.
 */
export async function parseBosPdfBuffer(
  buffer: Uint8Array
): Promise<ParsedHandDeal[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(buffer);
  const deals: ParsedHandDeal[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();

    interface SpanItem {
      text: string;
      x: number;
      y: number;
      w: number;
      h: number;
      cx: number;
      cy: number;
    }

    const items: SpanItem[] = [];
    for (const raw of tc.items as Array<{
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
    }>) {
      const text = (raw.str ?? "").trim();
      if (!text || !raw.transform) continue;
      const x = raw.transform[4];
      const yBottom = vp.height - raw.transform[5];
      const h = raw.height || Math.abs(raw.transform[3]) || 10;
      const w = raw.width || text.length * h * 0.5;
      items.push({
        text,
        x,
        y: yBottom - h,
        w,
        h,
        cx: x + w / 2,
        cy: yBottom - h / 2,
      });
    }

    // BOS board numbers are printed in large bold font (h >= 17pt)
    const boardAnchors = items
      .filter((it) => it.h >= 17 && /^\d{1,2}$/.test(it.text))
      .map((it) => ({ boardNo: parseInt(it.text, 10), cx: it.cx, cy: it.cy }))
      .sort((a, b) => a.boardNo - b.boardNo);

    if (boardAnchors.length === 0) continue;

    // BOS standard 3-col x 4-row A4 grid proportions (scaled cleanly to viewport)
    // Exact BOS A4 lines: X=[28.6, 207.8, 387.0, 566.2], Y=[70.7, 245.7, 420.7, 595.7, 770.7]
    const sx = vp.width / 595.28;
    const sy = vp.height / 841.89;
    const colBounds = [28.6 * sx, 207.8 * sx, 387.0 * sx, 566.2 * sx];
    const rowBounds = [
      70.7 * sy,
      245.7 * sy,
      420.7 * sy,
      595.7 * sy,
      770.7 * sy,
    ];

    const cells: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        cells.push({
          x0: colBounds[c],
          y0: rowBounds[r],
          x1: colBounds[c + 1],
          y1: rowBounds[r + 1],
        });
      }
    }

    const suitMap: Record<string, "S" | "H" | "D" | "C"> = {
      "♠": "S",
      "♥": "H",
      "♦": "D",
      "♣": "C",
    };

    for (const anchor of boardAnchors) {
      const rect = cells.find(
        (c) =>
          anchor.cx >= c.x0 &&
          anchor.cx <= c.x1 &&
          anchor.cy >= c.y0 &&
          anchor.cy <= c.y1
      );
      if (!rect) continue;

      const cellItems = items.filter(
        (it) =>
          it.cx >= rect.x0 + 0.5 &&
          it.cx <= rect.x1 - 0.5 &&
          it.cy >= rect.y0 + 0.5 &&
          it.cy <= rect.y1 - 0.5
      );

      // Extract Opt res
      const optParts = cellItems
        .filter((it) => it.cy > rect.y1 - 22 && it.x > rect.x0 + 45)
        .sort((a, b) => a.x - b.x)
        .map((it) => it.text);
      const optJoined = optParts.join(" ");
      const optMatch = optJoined.match(/Opt\s*res:\s*(.+)/i);
      const optResult = optMatch
        ? optMatch[1].replace(/\u2212/g, "-").trim()
        : "";

      // Locate suit symbols
      const suitItems: { suit: "S" | "H" | "D" | "C"; item: SpanItem }[] = [];
      for (const it of cellItems) {
        const first = it.text[0];
        if (suitMap[first]) {
          suitItems.push({ suit: suitMap[first], item: it });
        }
      }

      const spades = suitItems
        .filter((s) => s.suit === "S")
        .map((s) => s.item);
      if (spades.length !== 4) {
        throw new Error(
          `Board ${anchor.boardNo}: gagal mendeteksi 4 tangan (ditemukan ${spades.length} simbol ♠).`
        );
      }

      const byY = [...spades].sort((a, b) => a.cy - b.cy);
      const nSp = byY[0];
      const sSp = byY[3];
      const mid = [byY[1], byY[2]].sort((a, b) => a.cx - b.cx);
      const seatAnchors: Record<SeatKey, SpanItem> = {
        N: nSp,
        W: mid[0],
        E: mid[1],
        S: sSp,
      };

      const hands: Record<SeatKey, Record<"S" | "H" | "D" | "C", string>> = {
        N: { S: "-", H: "-", D: "-", C: "-" },
        E: { S: "-", H: "-", D: "-", C: "-" },
        S: { S: "-", H: "-", D: "-", C: "-" },
        W: { S: "-", H: "-", D: "-", C: "-" },
      };

      for (const seat of SEATS) {
        const sp = seatAnchors[seat];
        for (const { suit, item: sym } of suitItems) {
          if (
            Math.abs(sym.cx - sp.cx) <= 8 &&
            sym.cy >= sp.cy - 3 &&
            sym.cy <= sp.cy + 52
          ) {
            let holding = "";
            if (sym.text.length > 1) {
              holding = sym.text.slice(1).trim();
            } else {
              const cands = cellItems
                .filter(
                  (c) =>
                    c !== sym &&
                    Math.abs(c.cy - sym.cy) <= 5 &&
                    c.x >= sym.x + sym.w - 4 &&
                    c.x <= sym.x + sym.w + 22 &&
                    /^[AKQJT98765432\-]+$/i.test(c.text)
                )
                .sort((a, b) => a.x - b.x);
              holding = cands[0]?.text ?? "-";
            }
            hands[seat][suit] = normalizeHolding(holding);
          }
        }
      }

      // Extract Double Dummy Makeables from left mini-table
      const dd: DDMakeables = { N: {}, S: {}, E: {}, W: {} };
      const leftItems = cellItems
        .filter((it) => it.x < rect.x0 + 50 && it.h < 10.5)
        .sort((a, b) => a.cy - b.cy || a.x - b.x);

      const lines: SpanItem[][] = [];
      for (const it of leftItems) {
        if (!lines.length || Math.abs(it.cy - lines[lines.length - 1][0].cy) > 3.5) {
          lines.push([it]);
        } else {
          lines[lines.length - 1].push(it);
        }
      }

      let curSide: "NS" | "EW" | null = null;
      let colPos: [number, number] | null = null;
      for (const line of lines) {
        line.sort((a, b) => a.x - b.x);
        const tokens = line.map((l) => l.text);
        const joined = tokens.join(" ");
        if (joined === "N S") {
          curSide = "NS";
          colPos =
            line.length >= 2
              ? [line[0].cx, line[1].cx]
              : [line[0].x + 4, line[0].x + 14];
          continue;
        }
        if (joined === "E W") {
          curSide = "EW";
          colPos =
            line.length >= 2
              ? [line[0].cx, line[1].cx]
              : [line[0].x + 4, line[0].x + 14];
          continue;
        }
        if (curSide && tokens.length >= 2 && ["N", "S", "H", "D", "C"].includes(tokens[0])) {
          const strain = (tokens[0] === "N" ? "NT" : tokens[0]) as StrainKey;
          const digitTokens: { val: number; cx: number }[] = [];
          for (const item of line.slice(1)) {
            for (const part of item.text.split(/\s+/)) {
              if (/^[1-7]$/.test(part)) {
                digitTokens.push({ val: parseInt(part, 10), cx: item.cx });
              }
            }
          }
          if (digitTokens.length >= 2) {
            if (curSide === "NS") {
              dd.N[strain] = digitTokens[0].val;
              dd.S[strain] = digitTokens[1].val;
            } else {
              dd.E[strain] = digitTokens[0].val;
              dd.W[strain] = digitTokens[1].val;
            }
          } else if (digitTokens.length === 1 && colPos) {
            const d0 = Math.abs(digitTokens[0].cx - colPos[0]);
            const d1 = Math.abs(digitTokens[0].cx - colPos[1]);
            if (curSide === "NS") {
              dd[d0 <= d1 ? "N" : "S"][strain] = digitTokens[0].val;
            } else {
              dd[d0 <= d1 ? "E" : "W"][strain] = digitTokens[0].val;
            }
          }
        }
      }

      const std = boardInfo(anchor.boardNo);
      const deal: ParsedHandDeal = {
        board_no: anchor.boardNo,
        dealer: std.dealer,
        vulnerability: std.vulnerability,
        hands,
        hcp: {
          N: calcHcp(hands.N),
          E: calcHcp(hands.E),
          S: calcHcp(hands.S),
          W: calcHcp(hands.W),
        },
        dd_makeables: dd,
        opt_result: optResult,
      };
      validateDeal52(deal);
      deals.push(deal);
    }
  }

  return deals.sort((a, b) => a.board_no - b.board_no);
}

/**
 * Parse JSON hand records (array of ParsedHandDeal or { deals: [...] }).
 */
export function parseJsonHandRecords(text: string): ParsedHandDeal[] {
  const parsed = JSON.parse(text);
  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.deals)
      ? parsed.deals
      : [];
  const deals: ParsedHandDeal[] = [];
  for (const item of arr) {
    const boardNo = Number(item.board_no);
    if (!Number.isFinite(boardNo) || boardNo < 1) continue;
    const std = boardInfo(boardNo);
    const hands = {
      N: {
        S: normalizeHolding(item.hands?.N?.S ?? item.north_s),
        H: normalizeHolding(item.hands?.N?.H ?? item.north_h),
        D: normalizeHolding(item.hands?.N?.D ?? item.north_d),
        C: normalizeHolding(item.hands?.N?.C ?? item.north_c),
      },
      E: {
        S: normalizeHolding(item.hands?.E?.S ?? item.east_s),
        H: normalizeHolding(item.hands?.E?.H ?? item.east_h),
        D: normalizeHolding(item.hands?.E?.D ?? item.east_d),
        C: normalizeHolding(item.hands?.E?.C ?? item.east_c),
      },
      S: {
        S: normalizeHolding(item.hands?.S?.S ?? item.south_s),
        H: normalizeHolding(item.hands?.S?.H ?? item.south_h),
        D: normalizeHolding(item.hands?.S?.D ?? item.south_d),
        C: normalizeHolding(item.hands?.S?.C ?? item.south_c),
      },
      W: {
        S: normalizeHolding(item.hands?.W?.S ?? item.west_s),
        H: normalizeHolding(item.hands?.W?.H ?? item.west_h),
        D: normalizeHolding(item.hands?.W?.D ?? item.west_d),
        C: normalizeHolding(item.hands?.W?.C ?? item.west_c),
      },
    };
    const deal: ParsedHandDeal = {
      board_no: boardNo,
      dealer: (item.dealer || std.dealer) as SeatKey,
      vulnerability: item.vulnerability || std.vulnerability,
      hands,
      hcp: {
        N: calcHcp(hands.N),
        E: calcHcp(hands.E),
        S: calcHcp(hands.S),
        W: calcHcp(hands.W),
      },
      dd_makeables: item.dd_makeables ?? { N: {}, S: {}, E: {}, W: {} },
      opt_result: String(item.opt_result ?? ""),
    };
    validateDeal52(deal);
    deals.push(deal);
  }
  return deals.sort((a, b) => a.board_no - b.board_no);
}
