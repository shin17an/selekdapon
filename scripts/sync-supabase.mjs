import fs from "fs";
import path from "path";
import XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      const key = m[1].trim();
      const val = m[2].trim().replace(/^"|"$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false } }
);

function toNum(v, fb = 0) {
  if (typeof v === "number") return Number.isFinite(v) ? v : fb;
  const s = String(v ?? "").trim().replace(",", ".");
  if (!s) return fb;
  const n = Number(s);
  return Number.isFinite(n) ? n : fb;
}

function splitNames(raw) {
  const cleaned = String(raw ?? "").trim();
  const parts = cleaned.split(/\s*&\s*|\s*\/\s*|\s+-\s+/);
  if (parts.length >= 2) {
    return { player1: parts[0].trim(), player2: parts.slice(1).join(" & ").trim() };
  }
  return { player1: cleaned, player2: "" };
}

function parseRanksFile(filePath) {
  const wb = XLSX.readFile(filePath);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const headerIdx = grid.findIndex((r) => String(r[0] ?? "").trim().toLowerCase() === "rank");
  const rows = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const r = grid[i];
    const rankStr = String(r[0] ?? "").trim();
    const pairNo = Math.floor(toNum(r[1], 0));
    if (!rankStr || rankStr.startsWith("(") || pairNo < 1) continue;
    const { player1, player2 } = splitNames(r[2]);
    rows.push({
      rank: parseInt(rankStr.replace(/[^\d]/g, ""), 10),
      pairNo,
      player1,
      player2,
      boards: Math.floor(toNum(r[3], 0)),
      totalMp: toNum(r[4], 0),
      maxMp: toNum(r[5], 0),
      pctScore: toNum(r[6], 0),
    });
  }
  return rows;
}

function parseTravellersFile(filePath, defaultTop) {
  const wb = XLSX.readFile(filePath);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const entries = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? "").replace(/\u00a0/g, " ").trim();
      const m = cell.match(/^Board\s+(\d+)\b/i);
      if (!m) continue;
      const boardNo = parseInt(m[1], 10);
      let hr = r + 1;
      while (hr < grid.length && String(grid[hr]?.[c] ?? "").trim().toUpperCase() !== "NS") hr++;
      for (let dr = hr + 1; dr < grid.length; dr++) {
        const drow = grid[dr];
        const nsVal = drow?.[c];
        const ewVal = drow?.[c + 1];
        if (nsVal === "" || ewVal === "" || nsVal === undefined || ewVal === undefined) break;
        const nsPairNo = Math.floor(toNum(nsVal, 0));
        const ewPairNo = Math.floor(toNum(ewVal, 0));
        if (nsPairNo < 1 || ewPairNo < 1) break;
        const contract = String(drow[c + 2] ?? "").trim() || "PASS";
        const declarer = String(drow[c + 3] ?? "").trim();
        const leadCard = String(drow[c + 4] ?? "").trim();
        const nsPlusRaw = String(drow[c + 5] ?? "").trim();
        const nsMinusRaw = String(drow[c + 6] ?? "").trim();
        let nsScore = 0;
        if (nsPlusRaw && nsPlusRaw.toLowerCase() !== "pass") nsScore = Math.round(toNum(nsPlusRaw, 0));
        else if (nsMinusRaw && nsMinusRaw.toLowerCase() !== "pass") nsScore = -Math.round(toNum(nsMinusRaw, 0));
        const mpNs = toNum(drow[c + 7], 0);
        const mpEw = toNum(drow[c + 8], 0);
        const top = mpNs + mpEw > 0 ? mpNs + mpEw : defaultTop;
        entries.push({
          boardNo,
          nsPairNo,
          ewPairNo,
          contract,
          declarer,
          leadCard,
          nsScore,
          mpNs,
          mpEw,
          pctNs: Math.round((mpNs / top) * 10000) / 100,
          pctEw: Math.round((mpEw / top) * 10000) / 100,
          neubergTop: top,
        });
      }
    }
  }
  return entries;
}

const PUTRA_ROUNDS = [
  [1, 1, 1, "RR1-1", "Jumat", "08:45", "09:30", 1, 6],
  [2, 1, 2, "RR1-2", "Jumat", "09:40", "10:25", 7, 12],
  [3, 1, 3, "RR1-3", "Jumat", "10:35", "11:20", 13, 18],
  [4, 1, 4, "RR1-4", "Jumat", "13:00", "13:45", 19, 24],
  [5, 1, 5, "RR1-5", "Jumat", "13:55", "14:40", 25, 30],
  [6, 1, 6, "RR1-6", "Jumat", "15:10", "15:55", 31, 36],
  [7, 1, 7, "RR1-7", "Jumat", "16:05", "16:50", 37, 42],
  [8, 1, 8, "RR1-8", "Jumat", "17:00", "17:45", 43, 48],
  [9, 1, 9, "RR1-9", "Sabtu", "08:00", "08:45", 1, 6],
  [10, 1, 10, "RR1-10", "Sabtu", "08:55", "09:40", 7, 12],
  [11, 1, 11, "RR1-11", "Sabtu", "09:50", "10:35", 13, 18],
  [12, 1, 12, "RR1-12", "Sabtu", "10:45", "11:30", 19, 24],
  [13, 1, 13, "RR1-13", "Sabtu", "11:40", "12:25", 25, 30],
  [14, 2, 1, "RR2-1", "Sabtu", "13:15", "14:00", 1, 6],
  [15, 2, 2, "RR2-2", "Sabtu", "14:10", "14:55", 7, 12],
  [16, 2, 3, "RR2-3", "Sabtu", "15:25", "16:10", 13, 18],
  [17, 2, 4, "RR2-4", "Sabtu", "16:20", "17:05", 19, 24],
  [18, 2, 5, "RR2-5", "Sabtu", "17:15", "18:00", 25, 30],
  [19, 2, 6, "RR2-6", "Minggu", "08:00", "08:45", 1, 6],
  [20, 2, 7, "RR2-7", "Minggu", "08:55", "09:40", 7, 12],
  [21, 2, 8, "RR2-8", "Minggu", "09:50", "10:35", 13, 18],
  [22, 2, 9, "RR2-9", "Minggu", "10:45", "11:30", 19, 24],
  [23, 2, 10, "RR2-10", "Minggu", "11:40", "12:25", 25, 30],
  [24, 2, 11, "RR2-11", "Minggu", "13:15", "14:00", 31, 36],
  [25, 2, 12, "RR2-12", "Minggu", "14:10", "14:55", 37, 42],
  [26, 2, 13, "RR2-13", "Minggu", "15:05", "15:50", 43, 48],
];

const PUTRI_ROUNDS = [
  [1, 1, 1, "RR1-1", "Jumat", "09:00", "10:00", 1, 8],
  [2, 1, 2, "RR1-2", "Jumat", "10:10", "11:10", 9, 16],
  [3, 1, 3, "RR1-3", "Jumat", "13:00", "14:00", 17, 24],
  [4, 1, 4, "RR1-4", "Jumat", "14:10", "15:10", 25, 32],
  [5, 1, 5, "RR1-5", "Jumat", "15:40", "16:40", 33, 40],
  [6, 1, 6, "RR1-6", "Jumat", "16:50", "17:50", 41, 48],
  [7, 1, 7, "RR1-7", "Sabtu", "08:00", "09:00", 1, 8],
  [8, 1, 8, "RR1-8", "Sabtu", "09:10", "10:10", 9, 16],
  [9, 1, 9, "RR1-9", "Sabtu", "10:20", "11:20", 17, 24],
  [10, 2, 1, "RR2-1", "Sabtu", "11:30", "12:30", 1, 8],
  [11, 2, 2, "RR2-2", "Sabtu", "13:20", "14:20", 9, 16],
  [12, 2, 3, "RR2-3", "Sabtu", "14:30", "15:30", 17, 24],
  [13, 2, 4, "RR2-4", "Sabtu", "16:00", "17:00", 25, 32],
  [14, 2, 5, "RR2-5", "Minggu", "08:30", "09:30", 1, 8],
  [15, 2, 6, "RR2-6", "Minggu", "09:40", "10:40", 9, 16],
  [16, 2, 7, "RR2-7", "Minggu", "10:50", "11:50", 17, 24],
  [17, 2, 8, "RR2-8", "Minggu", "12:50", "13:50", 25, 32],
  [18, 2, 9, "RR2-9", "Minggu", "14:00", "15:00", 33, 40],
];

function must(res, label) {
  if (res.error) throw new Error(`${label}: ${res.error.message}`);
  return res.data;
}

async function syncEvent(cfg) {
  const { eventId, name, subtitle, roundsPerRr, boardsPerRound, neubergTop, maxMpPerRound, scheduleRows, rkFiles, travellerFile, deals } = cfg;
  console.log(`\n=== SYNCING ${eventId.toUpperCase()} TO SUPABASE ===`);

  // 1. Upsert event
  must(
    await supabase.from("events").upsert({
      id: eventId,
      name,
      subtitle,
      venue: "Surabaya, 18-20 Desember 2026",
      organizer: "GABSI Jawa Timur • Seleksi Pra PON Jatim 2026",
      rr_count: 2,
      rounds_per_rr: roundsPerRr,
      boards_per_round: boardsPerRound,
      neuberg_top: neubergTop,
      max_mp_per_round: maxMpPerRound,
      scoring_unit: "MP%",
      secondary_unit: "MP",
      higher_is_better: true,
      qualify_count: 4,
      updated_at: new Date().toISOString(),
    }),
    "upsert event"
  );

  // 2. Upsert schedule rounds
  must(
    await supabase.from("rounds").upsert(
      scheduleRows.map(([round_no, rr_number, rr_round, label, day_name, start_time, end_time, board_start, board_end]) => ({
        event_id: eventId,
        round_no,
        rr_number,
        rr_round,
        label,
        day_name,
        start_time,
        end_time,
        board_start,
        board_end,
      })),
      { onConflict: "event_id,round_no" }
    ),
    "upsert rounds"
  );

  // 3. Upsert pairs from final RK file
  const finalRanks = parseRanksFile(rkFiles[rkFiles.length - 1]);
  must(
    await supabase.from("pairs").upsert(
      finalRanks.map((r) => ({
        event_id: eventId,
        pair_no: r.pairNo,
        player1: r.player1,
        player2: r.player2,
        club: "",
        is_active: true,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "event_id,pair_no" }
    ),
    "upsert pairs"
  );

  const dbPairs = must(await supabase.from("pairs").select("id, pair_no").eq("event_id", eventId), "select pairs");
  const pairIdByNo = new Map(dbPairs.map((p) => [Number(p.pair_no), Number(p.id)]));

  const dbRounds = must(await supabase.from("rounds").select("id, round_no, label").eq("event_id", eventId), "select rounds");
  const roundByNo = new Map(dbRounds.map((r) => [Number(r.round_no), r]));

  // 4. Bulk upsert board_deals
  must(
    await supabase.from("board_deals").upsert(
      deals.map((d) => ({
        event_id: eventId,
        day_no: 1,
        board_no: d.board_no,
        dealer: d.dealer,
        vulnerability: d.vulnerability,
        north_s: d.hands.N.S,
        north_h: d.hands.N.H,
        north_d: d.hands.N.D,
        north_c: d.hands.N.C,
        east_s: d.hands.E.S,
        east_h: d.hands.E.H,
        east_d: d.hands.E.D,
        east_c: d.hands.E.C,
        south_s: d.hands.S.S,
        south_h: d.hands.S.H,
        south_d: d.hands.S.D,
        south_c: d.hands.S.C,
        west_s: d.hands.W.S,
        west_h: d.hands.W.H,
        west_d: d.hands.W.D,
        west_c: d.hands.W.C,
        hcp_n: d.hcp.N,
        hcp_e: d.hcp.E,
        hcp_s: d.hcp.S,
        hcp_w: d.hcp.W,
        dd_makeables: d.dd_makeables,
        opt_result: d.opt_result,
      })),
      { onConflict: "event_id,day_no,board_no" }
    ),
    "upsert board_deals"
  );

  // 5. Bulk upsert board_results (Travellers)
  const travellers = parseTravellersFile(travellerFile, neubergTop);
  const roundPairMp = new Map();
  const brRows = travellers.map((t) => {
    const rNo = Math.floor((t.boardNo - 1) / boardsPerRound) + 1;
    const rd = roundByNo.get(rNo);
    const kNs = `${rNo}:${t.nsPairNo}`;
    const kEw = `${rNo}:${t.ewPairNo}`;
    roundPairMp.set(kNs, (roundPairMp.get(kNs) ?? 0) + t.mpNs);
    roundPairMp.set(kEw, (roundPairMp.get(kEw) ?? 0) + t.mpEw);
    return {
      event_id: eventId,
      round_id: rd ? Number(rd.id) : null,
      day_no: 1,
      board_no: t.boardNo,
      ns_pair_id: pairIdByNo.get(t.nsPairNo),
      ew_pair_id: pairIdByNo.get(t.ewPairNo),
      contract: t.contract,
      declarer: t.declarer,
      lead_card: t.leadCard,
      ns_score: t.nsScore,
      mp_ns: t.mpNs,
      mp_ew: t.mpEw,
      pct_ns: t.pctNs,
      pct_ew: t.pctEw,
      neuberg_top: t.neubergTop,
    };
  });

  must(
    await supabase.from("board_results").upsert(brRows, {
      onConflict: "event_id,day_no,board_no,ns_pair_id,ew_pair_id",
    }),
    "upsert board_results"
  );

  // 6. Bulk upsert round_scores & mark completed rounds
  const allScoreRows = [];
  const totalDay1Rounds = rkFiles.length;
  for (let rNo = 1; rNo <= totalDay1Rounds; rNo++) {
    const rkRows = parseRanksFile(rkFiles[rNo - 1]);
    const rd = roundByNo.get(rNo);
    const entries = rkRows.map((rk) => {
      const mp = Math.round((roundPairMp.get(`${rNo}:${rk.pairNo}`) ?? 0) * 100) / 100;
      const pct = Math.round((mp / maxMpPerRound) * 10000) / 100;
      return { pairNo: rk.pairNo, pairId: pairIdByNo.get(rk.pairNo), mp, pct };
    });
    const sorted = [...entries].sort((a, b) => b.mp - a.mp);
    const rankMap = new Map();
    sorted.forEach((e, idx) => {
      const prev = idx > 0 ? sorted[idx - 1] : null;
      rankMap.set(e.pairNo, prev && prev.mp === e.mp ? rankMap.get(prev.pairNo) : idx + 1);
    });
    for (const e of entries) {
      allScoreRows.push({
        round_id: Number(rd.id),
        pair_id: e.pairId,
        score: e.pct,
        secondary_score: e.mp,
        adjustment: 0,
        rank_in_round: rankMap.get(e.pairNo),
        note: "",
        updated_at: new Date().toISOString(),
      });
    }
    must(
      await supabase
        .from("rounds")
        .update({
          status: "completed",
          source_format: "jeffsmith_excel",
          imported_at: new Date().toISOString(),
        })
        .eq("id", Number(rd.id)),
      `update round ${rNo}`
    );
  }

  must(
    await supabase.from("round_scores").upsert(allScoreRows, { onConflict: "round_id,pair_id" }),
    "upsert round_scores"
  );

  must(
    await supabase.from("import_logs").insert({
      event_id: eventId,
      round_id: Number(roundByNo.get(totalDay1Rounds).id),
      source_type: "jeffsmith_excel",
      filename: path.basename(travellerFile),
      rows_imported: travellers.length,
      summary: `Sinkronisasi Hari 1 ke Supabase: ${totalDay1Rounds} ronde, ${deals.length} papan & hand record, ${travellers.length} hasil meja`,
    }),
    "insert import_log"
  );

  console.log(`SYNCED ${eventId.toUpperCase()}: ${finalRanks.length} pairs, ${totalDay1Rounds} rounds, ${deals.length} deals, ${travellers.length} travellers`);
}

async function main() {
  const { error: authErr } = await supabase.auth.signInWithPassword({
    email: process.env.SUPABASE_ADMIN_EMAIL,
    password: process.env.SUPABASE_ADMIN_PASSWORD,
  });
  if (authErr) throw new Error("Supabase admin auth failed: " + authErr.message);

  const handsData = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "scripts", "extracted-hands-day1.json"), "utf8")
  );

  await syncEvent({
    eventId: "putra",
    name: "Pasangan Putra",
    subtitle: "Seleksi Pra PON Jatim 2026 • 6 Meja Howell • 6 Papan/Ronde (Hari 1: RR1-1 s/d RR1-7)",
    roundsPerRr: 13,
    boardsPerRound: 6,
    neubergTop: 10,
    maxMpPerRound: 60,
    scheduleRows: PUTRA_ROUNDS,
    rkFiles: [1, 2, 3, 4, 5, 6, 7].map((n) => path.join(process.cwd(), "Aset", "Putra", `RKPA${n}.xlsx`)),
    travellerFile: path.join(process.cwd(), "Aset", "Putra", "Travellers-putra.xlsx"),
    deals: handsData.putra,
  });

  await syncEvent({
    eventId: "putri",
    name: "Pasangan Putri",
    subtitle: "Seleksi Pra PON Jatim 2026 • 5 Meja Howell • 8 Papan/Ronde (Hari 1: RR1-1 s/d RR1-6)",
    roundsPerRr: 9,
    boardsPerRound: 8,
    neubergTop: 8,
    maxMpPerRound: 64,
    scheduleRows: PUTRI_ROUNDS,
    rkFiles: [
      path.join(process.cwd(), "Aset", "Putri", "RKPI1.xlsx"),
      path.join(process.cwd(), "Aset", "Putri", "RKPI2.xls"),
      path.join(process.cwd(), "Aset", "Putri", "RKPI3.xls"),
      path.join(process.cwd(), "Aset", "Putri", "RKPI4.xls"),
      path.join(process.cwd(), "Aset", "Putri", "RKPI5.xls"),
      path.join(process.cwd(), "Aset", "Putri", "RKPI6.xlsx"),
    ],
    travellerFile: path.join(process.cwd(), "Aset", "Putri", "Travellers-putri.xlsx"),
    deals: handsData.putri,
  });

  console.log("\nALL HARI 1 DATA SYNCED TO SUPABASE!");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
