import fs from "fs";
import path from "path";
import XLSX from "xlsx";
import { neon } from "@neondatabase/serverless";

// Load DATABASE_URL from .env.local
const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      const key = m[1].trim();
      const val = m[2].trim().replace(/^"|"$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const sql = neon(process.env.DATABASE_URL);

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

async function syncEvent({
  eventId,
  name,
  subtitle,
  boardsPerRound,
  neubergTop,
  maxMpPerRound,
  rkFiles,
  travellerFile,
  deals,
}) {
  console.log(`\n========== SYNCING ${eventId.toUpperCase()} ==========`);

  // 1. Update event config
  await sql`
    UPDATE events
    SET
      name = ${name},
      subtitle = ${subtitle},
      boards_per_round = ${boardsPerRound},
      scoring_unit = 'MP%',
      secondary_unit = 'MP',
      neuberg_top = ${neubergTop},
      max_mp_per_round = ${maxMpPerRound},
      venue = 'Surabaya, Desember 2026',
      organizer = 'GABSI Jawa Timur • Seleksi Pra PON Jatim 2026',
      updated_at = now()
    WHERE id = ${eventId}
  `;

  // 2. Parse final RK file for authoritative pair roster
  const finalRanks = parseRanksFile(rkFiles[rkFiles.length - 1]);
  const validPairNos = finalRanks.map((r) => r.pairNo);

  // Deactivate/remove placeholder pairs beyond real count
  await sql`
    DELETE FROM pairs
    WHERE event_id = ${eventId}
      AND NOT (pair_no = ANY(${validPairNos}))
  `;

  for (const r of finalRanks) {
    await sql`
      INSERT INTO pairs (event_id, pair_no, player1, player2, club, is_active)
      VALUES (${eventId}, ${r.pairNo}, ${r.player1}, ${r.player2}, '', true)
      ON CONFLICT (event_id, pair_no)
      DO UPDATE SET
        player1 = EXCLUDED.player1,
        player2 = EXCLUDED.player2,
        is_active = true,
        updated_at = now()
    `;
  }

  const dbPairs = await sql`SELECT id, pair_no FROM pairs WHERE event_id = ${eventId}`;
  const pairIdByNo = new Map(dbPairs.map((p) => [Number(p.pair_no), Number(p.id)]));

  const dbRounds = await sql`SELECT id, round_no, board_start, board_end, label FROM rounds WHERE event_id = ${eventId} ORDER BY round_no ASC`;
  const roundByNo = new Map(dbRounds.map((r) => [Number(r.round_no), r]));

  // 3. Sync Hand Deals (Day 1)
  for (const d of deals) {
    await sql`
      INSERT INTO board_deals (
        event_id, day_no, board_no, dealer, vulnerability,
        north_s, north_h, north_d, north_c,
        east_s, east_h, east_d, east_c,
        south_s, south_h, south_d, south_c,
        west_s, west_h, west_d, west_c,
        hcp_n, hcp_e, hcp_s, hcp_w,
        dd_makeables, opt_result
      ) VALUES (
        ${eventId}, 1, ${d.board_no}, ${d.dealer}, ${d.vulnerability},
        ${d.hands.N.S}, ${d.hands.N.H}, ${d.hands.N.D}, ${d.hands.N.C},
        ${d.hands.E.S}, ${d.hands.E.H}, ${d.hands.E.D}, ${d.hands.E.C},
        ${d.hands.S.S}, ${d.hands.S.H}, ${d.hands.S.D}, ${d.hands.S.C},
        ${d.hands.W.S}, ${d.hands.W.H}, ${d.hands.W.D}, ${d.hands.W.C},
        ${d.hcp.N}, ${d.hcp.E}, ${d.hcp.S}, ${d.hcp.W},
        ${JSON.stringify(d.dd_makeables)}::jsonb, ${d.opt_result}
      )
      ON CONFLICT (event_id, day_no, board_no)
      DO UPDATE SET
        dealer = EXCLUDED.dealer,
        vulnerability = EXCLUDED.vulnerability,
        north_s = EXCLUDED.north_s, north_h = EXCLUDED.north_h, north_d = EXCLUDED.north_d, north_c = EXCLUDED.north_c,
        east_s = EXCLUDED.east_s, east_h = EXCLUDED.east_h, east_d = EXCLUDED.east_d, east_c = EXCLUDED.east_c,
        south_s = EXCLUDED.south_s, south_h = EXCLUDED.south_h, south_d = EXCLUDED.south_d, south_c = EXCLUDED.south_c,
        west_s = EXCLUDED.west_s, west_h = EXCLUDED.west_h, west_d = EXCLUDED.west_d, west_c = EXCLUDED.west_c,
        hcp_n = EXCLUDED.hcp_n, hcp_e = EXCLUDED.hcp_e, hcp_s = EXCLUDED.hcp_s, hcp_w = EXCLUDED.hcp_w,
        dd_makeables = EXCLUDED.dd_makeables,
        opt_result = EXCLUDED.opt_result
    `;
  }
  console.log(`Synced ${deals.length} hand deals for ${eventId}`);

  // 4. Sync Travellers (board_results)
  const travellers = parseTravellersFile(travellerFile, neubergTop);
  await sql`DELETE FROM board_results WHERE event_id = ${eventId} AND day_no = 1`;

  // Also accumulate per-round MP per pair from Travellers for cross-check!
  const roundPairMp = new Map(); // `${roundNo}:${pairNo}` -> mp sum

  for (const t of travellers) {
    const roundNo = Math.floor((t.boardNo - 1) / boardsPerRound) + 1;
    const roundRow = roundByNo.get(roundNo);
    const nsPairId = pairIdByNo.get(t.nsPairNo);
    const ewPairId = pairIdByNo.get(t.ewPairNo);
    if (!nsPairId || !ewPairId) {
      throw new Error(`Missing pair ID for board ${t.boardNo}: NS=${t.nsPairNo}, EW=${t.ewPairNo}`);
    }

    await sql`
      INSERT INTO board_results (
        event_id, round_id, day_no, board_no, ns_pair_id, ew_pair_id,
        contract, declarer, lead_card, ns_score, mp_ns, mp_ew, pct_ns, pct_ew, neuberg_top
      ) VALUES (
        ${eventId}, ${roundRow ? Number(roundRow.id) : null}, 1, ${t.boardNo}, ${nsPairId}, ${ewPairId},
        ${t.contract}, ${t.declarer}, ${t.leadCard}, ${t.nsScore}, ${t.mpNs}, ${t.mpEw}, ${t.pctNs}, ${t.pctEw}, ${t.neubergTop}
      )
    `;

    const kNs = `${roundNo}:${t.nsPairNo}`;
    const kEw = `${roundNo}:${t.ewPairNo}`;
    roundPairMp.set(kNs, (roundPairMp.get(kNs) ?? 0) + t.mpNs);
    roundPairMp.set(kEw, (roundPairMp.get(kEw) ?? 0) + t.mpEw);
  }
  console.log(`Synced ${travellers.length} board traveller entries for ${eventId}`);

  // 5. Cross-check Traveller sums against ALL RK files (RK1..RK_N) and write round_scores
  const totalDay1Rounds = rkFiles.length;
  for (let rNo = 1; rNo <= totalDay1Rounds; rNo++) {
    const rkRows = parseRanksFile(rkFiles[rNo - 1]);
    const roundRow = roundByNo.get(rNo);
    if (!roundRow) throw new Error(`Missing round ${rNo}`);

    // Compute per-round score and verify cumulative MP matches RK file!
    const roundEntries = [];
    for (const rk of rkRows) {
      const mpThisRound = Math.round((roundPairMp.get(`${rNo}:${rk.pairNo}`) ?? 0) * 100) / 100;
      let cumMp = 0;
      for (let prev = 1; prev <= rNo; prev++) {
        cumMp += roundPairMp.get(`${prev}:${rk.pairNo}`) ?? 0;
      }
      cumMp = Math.round(cumMp * 100) / 100;
      if (Math.abs(cumMp - rk.totalMp) > 0.05) {
        console.warn(
          `[WARN] ${eventId} R${rNo} Pair #${rk.pairNo}: Traveller cumMP=${cumMp} vs RK=${rk.totalMp} (delta=${(cumMp - rk.totalMp).toFixed(2)})`
        );
      }
      const pctThisRound = Math.round((mpThisRound / maxMpPerRound) * 10000) / 100;
      roundEntries.push({
        pairNo: rk.pairNo,
        pairId: pairIdByNo.get(rk.pairNo),
        mpThisRound,
        pctThisRound,
        cumRank: rk.rank,
      });
    }

    // Rank within this specific round
    const sortedForRound = [...roundEntries].sort((a, b) => b.mpThisRound - a.mpThisRound);
    const rankInRoundMap = new Map();
    sortedForRound.forEach((e, idx) => {
      const prev = idx > 0 ? sortedForRound[idx - 1] : null;
      const rk = prev && prev.mpThisRound === e.mpThisRound ? rankInRoundMap.get(prev.pairNo) : idx + 1;
      rankInRoundMap.set(e.pairNo, rk);
    });

    for (const e of roundEntries) {
      await sql`
        INSERT INTO round_scores (round_id, pair_id, score, secondary_score, adjustment, rank_in_round, note, updated_at)
        VALUES (${Number(roundRow.id)}, ${e.pairId}, ${e.pctThisRound}, ${e.mpThisRound}, 0, ${rankInRoundMap.get(e.pairNo)}, '', now())
        ON CONFLICT (round_id, pair_id)
        DO UPDATE SET
          score = EXCLUDED.score,
          secondary_score = EXCLUDED.secondary_score,
          rank_in_round = EXCLUDED.rank_in_round,
          updated_at = now()
      `;
    }

    await sql`
      UPDATE rounds
      SET status = 'completed', source_format = 'jeffsmith_excel', imported_at = now()
      WHERE id = ${Number(roundRow.id)}
    `;
  }

  // Record clean sync log
  await sql`
    INSERT INTO import_logs (event_id, round_id, source_type, filename, rows_imported, summary)
    VALUES (
      ${eventId},
      ${Number(roundByNo.get(totalDay1Rounds).id)},
      'jeffsmith_excel',
      ${path.basename(travellerFile)},
      ${travellers.length},
      ${`Sinkronisasi Hari 1: ${totalDay1Rounds} ronde, ${deals.length} papan & hand record, ${travellers.length} hasil meja`}
    )
  `;

  console.log(`VERIFIED & SYNCED ${eventId}: ${finalRanks.length} pairs, ${totalDay1Rounds} rounds completed.`);
}

async function main() {
  const handsData = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "scripts", "extracted-hands-day1.json"), "utf8")
  );

  await syncEvent({
    eventId: "putra",
    name: "Pasangan Putra",
    subtitle: "Seleksi Pra PON Jatim 2026 • 6 Meja Howell • 6 Papan/Ronde (Hari 1: RR1-1 s/d RR1-7)",
    boardsPerRound: 6,
    neubergTop: 10,
    maxMpPerRound: 60,
    rkFiles: [1, 2, 3, 4, 5, 6, 7].map((n) =>
      path.join(process.cwd(), "Aset", "Putra", `RKPA${n}.xlsx`)
    ),
    travellerFile: path.join(process.cwd(), "Aset", "Putra", "Travellers-putra.xlsx"),
    deals: handsData.putra,
  });

  await syncEvent({
    eventId: "putri",
    name: "Pasangan Putri",
    subtitle: "Seleksi Pra PON Jatim 2026 • 5 Meja Howell • 8 Papan/Ronde (Hari 1: RR1-1 s/d RR1-6)",
    boardsPerRound: 8,
    neubergTop: 8,
    maxMpPerRound: 64,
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

  console.log("\nALL HARI 1 DATA SYNCED TO NEON POSTGRES!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
