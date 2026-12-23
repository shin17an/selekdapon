"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Edit3,
  FileSpreadsheet,
  FileUp,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  boardInfo,
  calculateRawScore,
  computeImpRescore,
  diffToImp,
  isPureNoPlayContract,
  parseCompactContractScore,
  wbfContinuousVp,
  wbfDiscreteVp,
  type ImpScoringMode,
} from "@/lib/bridge";
import {
  generateSampleUsebioXml,
  parseJeffSmithContent,
} from "@/lib/jeffsmith-parser";
import { getSessionForRoundNo, getSessionsForEvent } from "@/lib/sessions";
import CcbaTravellerView from "./CcbaTravellerView";
import type {
  EventDashboardData,
  JeffSmithParseResult,
  PairRow,
  RoundRow,
  ScoringUnit,
  SecondaryUnit,
} from "@/lib/types";

interface Props {
  data: EventDashboardData;
  isAdmin: boolean;
  initialRoundId: number | null;
  onAuthChange: (authed: boolean) => void;
  onDataMutated: (toastMessage: string) => Promise<void>;
}

type AdminTab =
  | "scores"
  | "live_traveller"
  | "imp_rescore"
  | "pairs"
  | "settings"
  | "password"
  | "calculator";
type ScoreInputMode = "file" | "paste" | "manual";

interface EditableScoreRow {
  pairNo: number;
  player1: string;
  player2: string;
  score: string;
  secondaryScore: string;
  adjustment: string;
  note: string;
}

export default function ScorerPanel({
  data,
  isAdmin,
  initialRoundId,
  onAuthChange,
  onDataMutated,
}: Props) {
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<AdminTab>("scores");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || "PIN tidak valid");
      } else {
        setPin("");
        onAuthChange(true);
      }
    } catch {
      setAuthError("Gagal menghubungi server.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    onAuthChange(false);
  };

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-center text-xl font-bold text-slate-900">
          Login Panel Scorer / TD
        </h2>
        <p className="mt-1 text-center text-sm text-slate-500">
          Masukkan Password / PIN Scorer untuk mengimpor hasil dari Jeff Smith /
          Bridgemate, mengedit daftar pasangan, dan mengatur jadwal.
        </p>

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Password / PIN Admin Scorer
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Masukkan password admin..."
                autoFocus
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-[#16447a] focus:ring-2 focus:ring-[#16447a]/20"
              />
            </div>
          </div>

          {authError && (
            <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading || !pin.trim()}
            className="w-full rounded-xl bg-[#16447a] py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#103560] disabled:opacity-50"
          >
            {authLoading ? "Memverifikasi..." : "Masuk Panel Scorer"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Admin sub-nav */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                id: "scores",
                label: "Input & Import Jeff Smith",
                icon: FileUp,
              },
              {
                id: "live_traveller",
                label: "Monitor Traveller Live",
                icon: Layers,
              },
              {
                id: "imp_rescore",
                label: "Simulasi IMP",
                icon: BarChart3,
              },
              { id: "pairs", label: "Kelola Pasangan", icon: Users },
              {
                id: "settings",
                label: "Pengaturan & Jadwal",
                icon: Settings,
              },
              {
                id: "password",
                label: "Password Admin",
                icon: KeyRound,
              },
              {
                id: "calculator",
                label: "Kalkulator Bridge WBF",
                icon: Calculator,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-800 text-white shadow-xs"
                    : "bg-white text-slate-700 hover:bg-emerald-100/60"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
        >
          <LogOut className="h-3.5 w-3.5" />
          Keluar Admin
        </button>
      </div>

      {tab === "scores" && (
        <ScoreImportSection
          data={data}
          initialRoundId={initialRoundId}
          onDataMutated={onDataMutated}
        />
      )}
      {tab === "live_traveller" && (
        <AdminLiveTravellerSection
          data={data}
          onRefresh={() => onDataMutated("Data Traveller live diperbarui.")}
        />
      )}
      {tab === "imp_rescore" && <AdminImpRescoreSection data={data} />}
      {tab === "pairs" && (
        <PairsManagementSection data={data} onDataMutated={onDataMutated} />
      )}
      {tab === "settings" && (
        <EventSettingsSection data={data} onDataMutated={onDataMutated} />
      )}
      {tab === "password" && (
        <AdminPasswordSection onDataMutated={onDataMutated} />
      )}
      {tab === "calculator" && (
        <BridgeCalculatorSection defaultBoards={data.event.boards_per_round} />
      )}
    </div>
  );
}

/* ============================================================================
 * 1. SCORE IMPORT (JEFF SMITH USEBIO XML / HTML / CSV / PASTE) & MANUAL INPUT
 * ========================================================================== */
function ScoreImportSection({
  data,
  initialRoundId,
  onDataMutated,
}: {
  data: EventDashboardData;
  initialRoundId: number | null;
  onDataMutated: (msg: string) => Promise<void>;
}) {
  const { event, pairs, rounds, scores, boardDeals, boardResults, importLogs } = data;
  const sessions = getSessionsForEvent(event.id);

  const defaultRoundId = useMemo(() => {
    if (initialRoundId && rounds.some((r) => r.id === initialRoundId)) {
      return initialRoundId;
    }
    const nextUnfinished = rounds.find((r) => r.status !== "completed");
    return nextUnfinished?.id ?? rounds[0]?.id ?? 0;
  }, [initialRoundId, rounds]);

  const [selectedRoundId, setSelectedRoundId] = useState<number>(defaultRoundId);
  const [mode, setMode] = useState<ScoreInputMode>("file");
  const [roundStatus, setRoundStatus] = useState<"completed" | "in_progress">(
    "completed"
  );
  const [syncNames, setSyncNames] = useState(false);

  // Parsed import state
  const [pasteText, setPasteText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [parseResult, setParseResult] = useState<JeffSmithParseResult | null>(
    null
  );
  const [selectedSessionDayNo, setSelectedSessionDayNo] = useState<number>(2);
  const [rankMode, setRankMode] = useState<"auto" | "cumulative_session" | "single_round">("auto");
  const [uploadingPillar, setUploadingPillar] = useState<"" | "ranks" | "travellers" | "hands" | "bws">("");

  // Editable grid rows (used for both Manual AND Preview/Edit of imported data)
  const [rows, setRows] = useState<EditableScoreRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Mini inline WBF IMP -> VP helper
  const [miniImp, setMiniImp] = useState("10");

  useEffect(() => {
    if (!rounds.some((r) => r.id === selectedRoundId) && rounds[0]) {
      setSelectedRoundId(rounds[0].id);
    }
  }, [rounds, selectedRoundId]);

  useEffect(() => {
    if (initialRoundId && rounds.some((r) => r.id === initialRoundId)) {
      setSelectedRoundId(initialRoundId);
    }
  }, [initialRoundId, rounds]);

  const currentRound = useMemo(
    () => rounds.find((r) => r.id === selectedRoundId),
    [rounds, selectedRoundId]
  );

  // Populate editable grid from existing DB scores for selectedRoundId
  useEffect(() => {
    const existingForRound = new Map<
      number,
      { score: number; sec: number | null; adj: number; note: string }
    >();
    const pairNoById = new Map<number, number>();
    for (const p of pairs) pairNoById.set(p.id, p.pair_no);
    for (const s of scores) {
      if (s.round_id === selectedRoundId) {
        const pNo = pairNoById.get(s.pair_id);
        if (pNo !== undefined) {
          existingForRound.set(pNo, {
            score: s.score,
            sec: s.secondary_score,
            adj: s.adjustment,
            note: s.note,
          });
        }
      }
    }

    const built: EditableScoreRow[] = pairs
      .filter((p) => p.is_active)
      .sort((a, b) => a.pair_no - b.pair_no)
      .map((p) => {
        const ex = existingForRound.get(p.pair_no);
        return {
          pairNo: p.pair_no,
          player1: p.player1,
          player2: p.player2,
          score: ex ? String(ex.score) : "",
          secondaryScore:
            ex && ex.sec !== null ? String(ex.sec) : "",
          adjustment: ex && ex.adj !== 0 ? String(ex.adj) : "0",
          note: ex?.note ?? "",
        };
      });
    setRows(built);
    setParseResult(null);
    setUploadedFileName("");
    setError("");
  }, [selectedRoundId, pairs, scores]);

  const applyParsedToGrid = (
    parsed: JeffSmithParseResult,
    sourceFilename: string
  ) => {
    setParseResult(parsed);
    setUploadedFileName(sourceFilename);
    setError("");

    if (parsed.rows.length === 0) return;

    const existingMap = new Map<number, PairRow>();
    for (const p of pairs) existingMap.set(p.pair_no, p);

    const byPairNo = new Map<number, EditableScoreRow>();
    for (const r of rows) byPairNo.set(r.pairNo, { ...r });

    for (const item of parsed.rows) {
      if (item.pairNo === null || item.pairNo < 1) continue;
      const existingPair = existingMap.get(item.pairNo);
      const current = byPairNo.get(item.pairNo);
      byPairNo.set(item.pairNo, {
        pairNo: item.pairNo,
        player1:
          item.player1 || current?.player1 || existingPair?.player1 || `Pemain ${item.pairNo}A`,
        player2:
          item.player2 || current?.player2 || existingPair?.player2 || `Pemain ${item.pairNo}B`,
        score: item.score !== null ? String(item.score) : current?.score ?? "",
        secondaryScore:
          item.secondaryScore !== null && item.secondaryScore !== undefined
            ? String(item.secondaryScore)
            : current?.secondaryScore ?? "",
        adjustment: current?.adjustment ?? "0",
        note: item.note || current?.note || "",
      });
    }

    setRows(Array.from(byPairNo.values()).sort((a, b) => a.pairNo - b.pairNo));
  };

  // Coverage summary per session (Ranks / Travellers / Hand Records)
  const sessionCoverage = useMemo(() => {
    return sessions.map((s) => {
      const sessRounds = rounds.filter(
        (r) => r.round_no >= s.roundStart && r.round_no <= s.roundEnd
      );
      const completedCount = sessRounds.filter(
        (r) => r.status === "completed"
      ).length;
      const dealBoards = new Set(
        boardDeals.filter((d) => d.day_no === s.dayNo).map((d) => d.board_no)
      ).size;
      const travRows = boardResults.filter((r) => r.day_no === s.dayNo);
      const travBoards = new Set(travRows.map((r) => r.board_no)).size;
      return {
        session: s,
        totalRounds: sessRounds.length,
        completedRounds: completedCount,
        dealBoards,
        travBoards,
        travTables: travRows.length,
      };
    });
  }, [sessions, rounds, boardDeals, boardResults]);

  const handleUploadRanksOrTravellers = async (
    e: React.ChangeEvent<HTMLInputElement>,
    expectedKind: "ranks" | "travellers"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPillar(expectedKind);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("event_id", event.id);
      fd.append("day_no", String(selectedSessionDayNo));
      fd.append("round_id", String(selectedRoundId));
      fd.append("rank_mode", rankMode);
      fd.append("expected_kind", expectedKind);

      const res = await fetch("/api/import/excel", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || `Gagal mengimpor ${expectedKind}.`);
      } else {
        await onDataMutated(json.message || "Berhasil mengimpor Excel!");
      }
    } catch {
      setError("Gagal menghubungi server saat upload Excel.");
    } finally {
      setUploadingPillar("");
      e.target.value = "";
    }
  };

  const handleUploadHandRecords = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPillar("hands");
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("event_id", event.id);
      fd.append("day_no", String(selectedSessionDayNo));

      const res = await fetch("/api/import/hand-records", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal mengimpor file Hand Record.");
      } else {
        await onDataMutated(json.message || "Hand Record berhasil diimpor!");
      }
    } catch {
      setError("Gagal menghubungi server saat upload Hand Record.");
    } finally {
      setUploadingPillar("");
      e.target.value = "";
    }
  };

  const handleUploadBws = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPillar("bws");
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("eventId", event.id);
      fd.append("dayNo", String(selectedSessionDayNo));
      fd.append("autoCompleteRounds", "1");

      const res = await fetch("/api/import/bws", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal memproses file Bridgemate (.bws).");
      } else {
        await onDataMutated(
          json.message || "File Bridgemate (.bws) berhasil disinkronkan!"
        );
      }
    } catch {
      setError("Gagal menghubungi server saat upload Bridgemate (.bws).");
    } finally {
      setUploadingPillar("");
      e.target.value = "";
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseJeffSmithContent(text, file.name);
    applyParsedToGrid(parsed, file.name);
    e.target.value = "";
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) return;
    const parsed = parseJeffSmithContent(pasteText, "paste.tsv");
    applyParsedToGrid(parsed, "copy-paste");
  };

  const handleLoadSampleXml = () => {
    const sample = generateSampleUsebioXml(pairs.length || 10);
    const parsed = parseJeffSmithContent(
      sample,
      `contoh-jeffsmith-${event.id}-${currentRound?.label ?? "RR1-1"}.xml`
    );
    applyParsedToGrid(
      parsed,
      `contoh-jeffsmith-${event.id}-${currentRound?.label ?? "RR1-1"}.xml`
    );
  };

  const updateRowField = (
    pairNo: number,
    field: keyof EditableScoreRow,
    value: string
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.pairNo === pairNo ? { ...r, [field]: value } : r))
    );
  };

  const filledRows = useMemo(
    () =>
      rows.filter(
        (r) => r.score.trim() !== "" && Number.isFinite(Number(r.score.replace(",", ".")))
      ),
    [rows]
  );

  const sumScore = useMemo(() => {
    return filledRows.reduce(
      (acc, r) =>
        acc +
        Number(r.score.replace(",", ".")) +
        (Number(r.adjustment.replace(",", ".")) || 0),
      0
    );
  }, [filledRows]);

  const handleSaveScores = async () => {
    if (!currentRound) return;
    if (filledRows.length === 0) {
      setError("Isi minimal satu skor pasangan sebelum menyimpan.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const entries = filledRows.map((r) => ({
        pair_no: r.pairNo,
        score: Number(r.score.replace(",", ".")),
        secondary_score:
          r.secondaryScore.trim() !== ""
            ? Number(r.secondaryScore.replace(",", "."))
            : null,
        adjustment: Number(r.adjustment.replace(",", ".")) || 0,
        note: r.note,
        player1: r.player1,
        player2: r.player2,
      }));

      const res = await fetch(`/api/rounds/${currentRound.id}/scores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries,
          status: roundStatus,
          source_format: parseResult ? parseResult.format : "manual",
          filename: uploadedFileName,
          sync_names: syncNames,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal menyimpan skor.");
      } else {
        await onDataMutated(
          `Berhasil menyimpan ${json.savedCount} skor untuk ronde ${currentRound.label}!`
        );
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetRound = async () => {
    if (!currentRound) return;
    if (
      !window.confirm(
        `Hapus semua skor pada ronde ${currentRound.label} dan kembalikan status ke Terjadwal?`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/rounds/${currentRound.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onDataMutated(`Skor ronde ${currentRound.label} berhasil direset.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRoundStatus = async (
    nextStatus: "scheduled" | "in_progress" | "completed"
  ) => {
    if (!currentRound) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/rounds/${currentRound.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        setError("Gagal memperbarui status ronde.");
      } else {
        const labelMap = {
          scheduled: "Terjadwal (Papan Terkunci)",
          in_progress: "Berlangsung / Live (Traveller & Hand Record Disembunyikan)",
          completed: "Selesai (Traveller & Hand Record Dibuka ke Publik)",
        };
        await onDataMutated(
          `Status ronde ${currentRound.label} → ${labelMap[nextStatus]}`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickFreezeRanking = async (freezeRound: number | null) => {
    if (
      freezeRound === null &&
      !window.confirm(
        `Yakin ingin MEMBUKA SEMUA RANKING publik ${event.name}? Pastikan sesi Check Score sudah selesai sebelum klasemen akhir dibuka ke publik.`
      )
    ) {
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeze_after_round: freezeRound }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setError(j.error ?? "Gagal mengubah status Tutup Ranking.");
        return;
      }
      await onDataMutated(
        freezeRound
          ? `Ranking publik ${event.name} ditutup setelah Ronde #${freezeRound} (Traveller tetap tampil tanpa MP untuk cek skor).`
          : `Ranking publik ${event.name} dibuka penuh untuk semua ronde!`
      );
    } finally {
      setSaving(false);
    }
  };

  const [miniVpWin, miniVpLose] = wbfContinuousVp(
    Number(miniImp) || 0,
    event.boards_per_round
  );

  return (
    <div className="space-y-5">
      {/* Round Selector + Input Mode */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Pilih Ronde ({event.name})
            </label>
            <select
              value={selectedRoundId}
              onChange={(e) => setSelectedRoundId(Number(e.target.value))}
              className="mt-1.5 w-full max-w-full truncate rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600"
            >
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.round_no} {r.label} ({r.day_name} {r.start_time} • Papan{" "}
                  {r.board_start}-{r.board_end}){" "}
                  {r.status === "completed" ? "✓" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Status Ronde Saat Simpan
            </label>
            <select
              value={roundStatus}
              onChange={(e) =>
                setRoundStatus(e.target.value as "completed" | "in_progress")
              }
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600"
            >
              <option value="completed">Selesai (Final Ronde)</option>
              <option value="in_progress">Berlangsung (Live Sementara)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Metode Input dari Jeff Smith
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              {(
                [
                  { id: "file", label: "Upload File", icon: FileUp },
                  { id: "paste", label: "Paste", icon: ClipboardPaste },
                  { id: "manual", label: "Manual", icon: FileSpreadsheet },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                      mode === m.id
                        ? "bg-emerald-700 text-white shadow-xs"
                        : "text-slate-600 hover:bg-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mode 1: 3-Pilar Upload & Sync Hub (Ranks, Travellers, Hand Records) */}
        {mode === "file" && (
          <div className="mt-4 space-y-4">
            {/* Quick Fair-Play Round Status Control */}
            {currentRound && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-amber-950">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    <strong>Fair-Play Ronde {currentRound.label}:</strong>{" "}
                    Status saat ini{" "}
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-[#16447a]">
                      {currentRound.status === "completed"
                        ? "Selesai (Papan Terbuka)"
                        : currentRound.status === "in_progress"
                          ? "Berlangsung (Papan Disembunyikan)"
                          : "Terjadwal (Papan Terkunci)"}
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving || currentRound.status === "in_progress"}
                    onClick={() => handleQuickRoundStatus("in_progress")}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-45"
                  >
                    Tandai Live (Kunci Papan)
                  </button>
                  <button
                    type="button"
                    disabled={saving || currentRound.status === "completed"}
                    onClick={() => handleQuickRoundStatus("completed")}
                    className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-45"
                  >
                    Tandai Selesai (Buka Papan)
                  </button>
                </div>
              </div>
            )}

            {/* Quick Ranking Freeze / Blackout Control */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-indigo-950">
                <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-700" />
                <span>
                  <strong>Tutup Ranking (Blackout):</strong>{" "}
                  {event.freeze_after_round ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-bold text-amber-950">
                      Ditutup s/d R{event.freeze_after_round} (Traveller tanpa MP)
                    </span>
                  ) : (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono font-bold text-emerald-900">
                      Terbuka Semua Ronde
                    </span>
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(() => {
                  const day2Last =
                    event.id === "putra"
                      ? 16
                      : event.id === "putri"
                        ? 13
                        : Math.max(1, Math.floor((rounds.length || 18) * 0.7));
                  return (
                    <button
                      type="button"
                      disabled={saving || event.freeze_after_round === day2Last}
                      onClick={() => handleQuickFreezeRanking(day2Last)}
                      className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45"
                    >
                      Tutup s/d Akhir Hari 2 (R{day2Last})
                    </button>
                  );
                })()}
                <button
                  type="button"
                  disabled={saving || event.freeze_after_round === null}
                  onClick={() => handleQuickFreezeRanking(null)}
                  className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-45"
                >
                  Buka Semua Ranking
                </button>
              </div>
            </div>

            {/* Session Completeness Overview Table */}
            <div className="overflow-hidden rounded-xl border border-[#c9d7e8] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d7e8] bg-[#e9f1fb] px-4 py-2">
                <span className="text-xs font-bold text-[#102f54]">
                  Status Kelengkapan Data per Sesi ({event.name}) — Klik sesi untuk memilih target upload
                </span>
                <span className="text-[11px] text-slate-600">
                  Skema 3-Pilar: Ranks + Travellers + Hand Record
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Sesi &amp; Ronde</th>
                      <th className="px-3 py-2 text-center">1. Ranks / Skor Ronde</th>
                      <th className="px-3 py-2 text-center">2. Traveller Meja</th>
                      <th className="px-3 py-2 text-center">3. Hand Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sessionCoverage.map((row) => {
                      const selected = row.session.dayNo === selectedSessionDayNo;
                      const ranksFull = row.completedRounds >= row.totalRounds && row.totalRounds > 0;
                      const travFull = row.travBoards >= row.session.expectedBoards;
                      const dealsFull = row.dealBoards >= row.session.expectedBoards;
                      return (
                        <tr
                          key={row.session.dayNo}
                          onClick={() => setSelectedSessionDayNo(row.session.dayNo)}
                          className={`cursor-pointer transition ${
                            selected
                              ? "bg-[#e9f1fb]/80 font-semibold"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${
                                  selected ? "bg-[#16447a]" : "bg-slate-300"
                                }`}
                              />
                              <div>
                                <div className="font-bold text-slate-900">
                                  {row.session.shortLabel}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Ronde {row.session.roundStart}–{row.session.roundEnd} • Target{" "}
                                  {row.session.expectedBoards} papan
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                                ranksFull
                                  ? "bg-emerald-100 text-emerald-800"
                                  : row.completedRounds > 0
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {row.completedRounds}/{row.totalRounds} ronde
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                                travFull
                                  ? "bg-emerald-100 text-emerald-800"
                                  : row.travBoards > 0
                                    ? "bg-amber-100 text-amber-800"
                                    : row.completedRounds > 0
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {row.travBoards > 0
                                ? `${row.travBoards}/${row.session.expectedBoards} papan (${row.travTables} meja)`
                                : "Belum tersedia"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                                dealsFull
                                  ? "bg-emerald-100 text-emerald-800"
                                  : row.dealBoards > 0
                                    ? "bg-amber-100 text-amber-800"
                                    : row.completedRounds > 0 || row.travBoards > 0
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {row.dealBoards > 0
                                ? `${row.dealBoards}/${row.session.expectedBoards} papan`
                                : "Belum tersedia"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Direct Bridgemate .bws Sync Banner (Ranks + Travellers sekaligus!) */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border-2 border-indigo-500/30 bg-indigo-50/60 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <span className="inline-block rounded bg-indigo-700 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  BRIDGEMATE DIRECT • .BWS
                </span>
                <h4 className="mt-1 text-sm font-bold text-indigo-950">
                  Sync Langsung dari File Bridgemate (.bws) — Ranks + Travellers Sekaligus
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-700">
                  Target Sesi aktif:{" "}
                  <strong className="text-indigo-900">
                    {sessions.find((s) => s.dayNo === selectedSessionDayNo)?.shortLabel}
                  </strong>
                  {selectedSessionDayNo >= 3 && (
                    <span className="ml-1.5 inline-block rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-900">
                      Mapping No. Pair RR2 aktif (atur di tab Daftar Pasangan)
                    </span>
                  )}
                  . Menghitung skor &amp; Matchpoints WBF (Neuberg) otomatis dari{" "}
                  <code className="font-mono">ReceivedData</code>. Ronde yang masih
                  berjalan otomatis dikunci (Fair-Play) dan terbuka otomatis saat
                  semua meja selesai.
                </p>
              </div>
              <label className="shrink-0 cursor-pointer rounded-xl bg-indigo-700 px-4 py-2.5 text-center text-xs font-bold text-white shadow-xs transition hover:bg-indigo-800">
                {uploadingPillar === "bws"
                  ? "Menyinkronkan .bws..."
                  : "Upload Bridgemate (.bws)"}
                <input
                  type="file"
                  accept=".bws,.mdb"
                  onChange={handleUploadBws}
                  disabled={uploadingPillar !== ""}
                  className="hidden"
                />
              </label>
            </div>

            {/* 3-Pillar Upload Cards */}
            <div className="grid gap-3 lg:grid-cols-3">
              {/* Pilar 1: Ranks */}
              <div className="flex min-w-0 flex-col justify-between rounded-xl border-2 border-[#16447a]/25 bg-[#f4f8fd] p-4">
                <div>
                  <span className="inline-block rounded bg-[#16447a] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    PILAR 1 • RANKS
                  </span>
                  <h4 className="mt-1.5 text-sm font-bold text-[#102f54]">
                    Upload / Perbarui Ranks
                  </h4>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    File <code className="font-mono">RKPA*.xlsx</code> /{" "}
                    <code className="font-mono">RKPI*.xls</code> dari Jeff Smith.
                    Langsung update Klasemen untuk ronde terpilih di atas (
                    <strong>{currentRound?.label}</strong>).
                  </p>
                  <div className="mt-2.5">
                    <label className="block text-[10px] font-bold text-slate-600 uppercase">
                      Mode Skor File RK
                    </label>
                    <select
                      value={rankMode}
                      onChange={(e) =>
                        setRankMode(
                          e.target.value as
                            | "auto"
                            | "cumulative_session"
                            | "single_round"
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-[#c9d7e8] bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
                    >
                      <option value="auto">
                        Otomatis (deteksi kumulatif sesi)
                      </option>
                      <option value="cumulative_session">
                        Kumulatif Sesi (kurangi ronde sblmnya)
                      </option>
                      <option value="single_round">
                        Skor 1 Ronde Tunggal
                      </option>
                    </select>
                  </div>
                </div>
                <label className="mt-3 block cursor-pointer rounded-xl bg-[#16447a] px-3 py-2 text-center text-xs font-bold text-white shadow-xs transition hover:bg-[#103560]">
                  {uploadingPillar === "ranks"
                    ? "Mengimpor Ranks..."
                    : "Upload Ranks (.xlsx / .xls)"}
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(e) => handleUploadRanksOrTravellers(e, "ranks")}
                    disabled={uploadingPillar !== ""}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Pilar 2: Travellers */}
              <div className="flex flex-col justify-between rounded-xl border-2 border-emerald-600/30 bg-emerald-50/50 p-4">
                <div>
                  <span className="inline-block rounded bg-emerald-700 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    PILAR 2 • TRAVELLERS
                  </span>
                  <h4 className="mt-1.5 text-sm font-bold text-emerald-950">
                    Upload / Perbarui Travellers
                  </h4>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    File <code className="font-mono">Travellers-*.xlsx</code> dari
                    Jeff Smith. Mengisi rincian kontrak tiap meja, Personal
                    Scorecard, dan sinkronisasi ulang MP tiap ronde.
                  </p>
                  <div className="mt-2.5">
                    <label className="block text-[10px] font-bold text-slate-600 uppercase">
                      Target Sesi Papan
                    </label>
                    <select
                      value={selectedSessionDayNo}
                      onChange={(e) =>
                        setSelectedSessionDayNo(Number(e.target.value))
                      }
                      className="mt-1 w-full rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      {sessions.map((s) => (
                        <option key={s.dayNo} value={s.dayNo}>
                          {s.shortLabel} (R{s.roundStart}–R{s.roundEnd})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <label className="mt-3 block cursor-pointer rounded-xl bg-emerald-700 px-3 py-2 text-center text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800">
                  {uploadingPillar === "travellers"
                    ? "Mengimpor Travellers..."
                    : "Upload Travellers (.xlsx / .xls)"}
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(e) =>
                      handleUploadRanksOrTravellers(e, "travellers")
                    }
                    disabled={uploadingPillar !== ""}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Pilar 3: Hand Records */}
              <div className="flex flex-col justify-between rounded-xl border-2 border-amber-500/35 bg-amber-50/50 p-4">
                <div>
                  <span className="inline-block rounded bg-amber-700 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    PILAR 3 • HAND RECORD
                  </span>
                  <h4 className="mt-1.5 text-sm font-bold text-amber-950">
                    Upload / Perbarui Hand Record
                  </h4>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    File <strong className="font-mono">BOS PDF (.pdf)</strong>,{" "}
                    <strong className="font-mono">PBN (.pbn)</strong>, atau{" "}
                    <strong className="font-mono">JSON (.json)</strong>. Otomatis
                    ekstrak 4 tangan, HCP, Double Dummy, Opt Par &amp; cek 52 kartu.
                  </p>
                  <div className="mt-2.5">
                    <label className="block text-[10px] font-bold text-slate-600 uppercase">
                      Target Sesi Papan
                    </label>
                    <select
                      value={selectedSessionDayNo}
                      onChange={(e) =>
                        setSelectedSessionDayNo(Number(e.target.value))
                      }
                      className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      {sessions.map((s) => (
                        <option key={s.dayNo} value={s.dayNo}>
                          {s.shortLabel} (Target {s.expectedBoards} papan)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <label className="mt-3 block cursor-pointer rounded-xl bg-amber-700 px-3 py-2 text-center text-xs font-bold text-white shadow-xs transition hover:bg-amber-800">
                  {uploadingPillar === "hands"
                    ? "Memproses Hand Record..."
                    : "Upload Hand Record (.pdf / .pbn / .json)"}
                  <input
                    type="file"
                    accept=".pdf,.pbn,.json"
                    onChange={handleUploadHandRecords}
                    disabled={uploadingPillar !== ""}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Secondary USEBIO XML / HTML / CSV fallback */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-2.5 text-xs">
              <span className="text-slate-600">
                Format alternatif per ronde:{" "}
                <strong className="font-mono">USEBIO XML / HTML / CSV</strong>
              </span>
              <div className="flex items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  Pilih XML / HTML / CSV
                  <input
                    type="file"
                    accept=".xml,.htm,.html,.csv,.tsv,.txt"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleLoadSampleXml}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Contoh XML
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Paste from Jeff Smith / Excel */}
        {mode === "paste" && (
          <div className="mt-4 space-y-2.5">
            <label className="block text-xs font-medium text-slate-600">
              Copy tabel hasil langsung dari jendela Jeff Smith / Excel lalu
              paste di sini (format bebas: No Pasangan, Nama, Skor, Sekunder —
              pisahkan dengan Tab, Koma, atau Titik Koma):
            </label>
            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Contoh:\nPair\tPlayers\tVP\tIMP\n1\tBudi & Andi\t15.83\t15\n2\tCitra & Dewi\t4.17\t-15`}
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleParsePaste}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Baca &amp; Masukkan ke Tabel Preview
              </button>
            </div>
          </div>
        )}

        {/* Mode 3: Mini WBF helper bar when in manual mode */}
        {mode === "manual" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <span className="font-medium text-slate-700">
              Bantu Konversi Cepat IMP → VP WBF 20–0 ({event.boards_per_round}{" "}
              papan):
            </span>
            <div className="flex items-center gap-2">
              <label className="text-slate-500">Selisih IMP:</label>
              <input
                type="number"
                value={miniImp}
                onChange={(e) => setMiniImp(e.target.value)}
                className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-900"
              />
              <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-mono font-bold text-emerald-900">
                {miniVpWin.toFixed(2)} – {miniVpLose.toFixed(2)} VP
              </span>
            </div>
          </div>
        )}

        {/* Parse banner */}
        {parseResult && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              <span>
                Terbaca <strong>{parseResult.rows.length} baris</strong> dari{" "}
                <code className="font-mono">{uploadedFileName}</code> (Format:{" "}
                <strong>{parseResult.format}</strong>
                {parseResult.detectedScoringMethod
                  ? ` • ${parseResult.detectedScoringMethod}`
                  : ""}
                )
              </span>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-emerald-900">
              <input
                type="checkbox"
                checked={syncNames}
                onChange={(e) => setSyncNames(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-700"
              />
              Sinkronkan nama pemain dari file Jeff Smith
            </label>
          </div>
        )}

        {parseResult?.warnings && parseResult.warnings.length > 0 && (
          <div className="mt-3 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
            {parseResult.warnings.map((w, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {w}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Editable Preview / Entry Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Tabel Skor Ronde {currentRound?.label} (Papan{" "}
              {currentRound?.board_start}–{currentRound?.board_end})
            </h3>
            <p className="text-xs text-slate-500">
              Terisi: <strong>{filledRows.length}</strong> / {rows.length}{" "}
              pasangan • Jumlah Skor:{" "}
              <strong className="font-mono">{sumScore.toFixed(2)}</strong> •
              Rata-rata:{" "}
              <strong className="font-mono">
                {filledRows.length > 0
                  ? (sumScore / filledRows.length).toFixed(2)
                  : "0.00"}
              </strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetRound}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Ronde
            </button>
            <button
              type="button"
              onClick={handleSaveScores}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Menyimpan..." : `Simpan Skor ${currentRound?.label}`}
            </button>
          </div>
        </div>

        {error && (
          <div className="border-b border-rose-100 bg-rose-50 px-5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-slate-500 uppercase">
              <tr>
                <th className="w-16 px-4 py-2.5 text-center">No</th>
                <th className="px-4 py-2.5">Pasangan</th>
                <th className="w-32 px-3 py-2.5 text-right">
                  Skor ({event.scoring_unit})
                </th>
                <th className="w-32 px-3 py-2.5 text-right">
                  {event.secondary_unit || "Sekunder"} (Ops)
                </th>
                <th className="w-24 px-3 py-2.5 text-right">Adj/Pen</th>
                <th className="px-3 py-2.5">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => (
                <tr key={r.pairNo} className="hover:bg-slate-50/80">
                  <td className="px-4 py-2 text-center font-mono font-bold text-slate-700">
                    #{r.pairNo}
                  </td>
                  <td className="px-4 py-2 font-medium text-slate-900">
                    {r.player1} &amp; {r.player2}
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.score}
                      onChange={(e) =>
                        updateRowField(r.pairNo, "score", e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const next = document.getElementById(
                            `score-input-${idx + 1}`
                          );
                          next?.focus();
                        }
                      }}
                      id={`score-input-${idx}`}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.secondaryScore}
                      onChange={(e) =>
                        updateRowField(
                          r.pairNo,
                          "secondaryScore",
                          e.target.value
                        )
                      }
                      placeholder="—"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-slate-700 outline-none focus:border-emerald-600"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.adjustment}
                      onChange={(e) =>
                        updateRowField(r.pairNo, "adjustment", e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-slate-600 outline-none focus:border-emerald-600"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      value={r.note}
                      onChange={(e) =>
                        updateRowField(r.pairNo, "note", e.target.value)
                      }
                      placeholder="BYE / Late / dll"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 outline-none focus:border-emerald-600"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Import Logs */}
      {importLogs.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h4 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Riwayat Input &amp; Import Terakhir
          </h4>
          <div className="mt-2.5 divide-y divide-slate-100 text-xs">
            {importLogs.slice(0, 8).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {log.round_label || "—"}
                  </span>
                  <span className="font-medium text-slate-800">
                    {log.summary}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] text-emerald-800">
                    {log.source_type}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {new Date(log.created_at).toLocaleString("id-ID")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. PAIRS MANAGEMENT & BULK IMPORT
 * ========================================================================== */
function PairsManagementSection({
  data,
  onDataMutated,
}: {
  data: EventDashboardData;
  onDataMutated: (msg: string) => Promise<void>;
}) {
  const { event, pairs, standings } = data;
  const [editing, setEditing] = useState<Record<number, PairRow>>({});
  const [newPairNo, setNewPairNo] = useState(
    String((pairs[pairs.length - 1]?.pair_no ?? 0) + 1)
  );
  const [newP1, setNewP1] = useState("");
  const [newP2, setNewP2] = useState("");
  const [newClub, setNewClub] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [busy, setBusy] = useState(false);
  const [rr2Error, setRr2Error] = useState("");

  useEffect(() => {
    const map: Record<number, PairRow> = {};
    for (const p of pairs) map[p.id] = { ...p };
    setEditing(map);
    setNewPairNo(String((pairs[pairs.length - 1]?.pair_no ?? 0) + 1));
    setRr2Error("");
  }, [pairs]);

  const dirtyRr2Count = useMemo(() => {
    let count = 0;
    for (const orig of pairs) {
      const ed = editing[orig.id];
      if (!ed) continue;
      const origEff = orig.rr2_pair_no ?? orig.pair_no;
      const edEff = ed.rr2_pair_no ?? ed.pair_no;
      if (origEff !== edEff) count++;
    }
    return count;
  }, [pairs, editing]);

  const updateLocal = (
    id: number,
    field: keyof PairRow,
    value: string | number | boolean | null
  ) => {
    setEditing((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  };

  const handleAutoSeedRr2ByStanding = () => {
    setRr2Error("");
    setEditing((prev) => {
      const next = { ...prev };
      standings.forEach((st, idx) => {
        const cur = next[st.pair.id] ?? st.pair;
        next[st.pair.id] = { ...cur, rr2_pair_no: idx + 1 };
      });
      return next;
    });
  };

  const handleResetRr2SameAsRr1 = () => {
    setRr2Error("");
    setEditing((prev) => {
      const next = { ...prev };
      for (const orig of pairs) {
        const cur = next[orig.id] ?? orig;
        next[orig.id] = { ...cur, rr2_pair_no: orig.pair_no };
      }
      return next;
    });
  };

  const handleSaveAllRr2Numbers = async () => {
    setBusy(true);
    setRr2Error("");
    try {
      const mappings = pairs.map((orig) => {
        const ed = editing[orig.id] ?? orig;
        const val = ed.rr2_pair_no ?? ed.pair_no;
        return { id: orig.id, rr2_pair_no: Number(val) };
      });
      const res = await fetch("/api/pairs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rr2_mappings: mappings }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setRr2Error(json.error ?? "Gagal menyimpan nomor pair RR2.");
        return;
      }
      await onDataMutated(
        `Nomor Pair RR2 (${mappings.length} pasangan ${event.name}) berhasil disimpan. Sync Sesi 3–4 otomatis mengikuti nomor baru.`
      );
    } catch {
      setRr2Error("Gagal menghubungi server saat menyimpan nomor pair RR2.");
    } finally {
      setBusy(false);
    }
  };

  const handleSavePair = async (id: number) => {
    const p = editing[id];
    if (!p) return;
    setBusy(true);
    setRr2Error("");
    try {
      const res = await fetch("/api/pairs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: p.id,
          pair_no: Number(p.pair_no),
          rr2_pair_no:
            p.rr2_pair_no !== null && p.rr2_pair_no !== undefined
              ? Number(p.rr2_pair_no)
              : null,
          player1: p.player1,
          player2: p.player2,
          club: p.club,
          carryover: Number(p.carryover) || 0,
          penalty: Number(p.penalty) || 0,
          notes: p.notes,
        }),
      });
      if (res.ok) {
        await onDataMutated(`Pasangan #${p.pair_no} diperbarui.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddPair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newP1.trim() || !newP2.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/pairs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: event.id,
          pair: {
            pair_no: Number(newPairNo),
            player1: newP1,
            player2: newP2,
            club: newClub,
          },
        }),
      });
      if (res.ok) {
        setNewP1("");
        setNewP2("");
        setNewClub("");
        await onDataMutated(`Pasangan #${newPairNo} ditambahkan.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePair = async (p: PairRow) => {
    if (
      !window.confirm(
        `Hapus Pasangan #${p.pair_no} (${p.player1} & ${p.player2}) beserta seluruh skornya?`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/pairs?id=${p.id}`, { method: "DELETE" });
      if (res.ok) {
        await onDataMutated(`Pasangan #${p.pair_no} dihapus.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBulkImport = async () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsedPairs = lines
      .map((line, idx) => {
        const delim = line.includes("\t")
          ? "\t"
          : line.includes(";")
            ? ";"
            : ",";
        const cols = line.split(delim).map((c) => c.trim());
        const maybeNo = parseInt(cols[0], 10);
        if (Number.isFinite(maybeNo) && cols.length >= 3) {
          return {
            pair_no: maybeNo,
            player1: cols[1],
            player2: cols[2],
            club: cols[3] || "",
          };
        }
        return {
          pair_no: idx + 1,
          player1: cols[0] || `Pemain ${idx + 1}A`,
          player2: cols[1] || `Pemain ${idx + 1}B`,
          club: cols[2] || "",
        };
      })
      .filter((p) => p.pair_no >= 1);

    if (parsedPairs.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch("/api/pairs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: event.id, pairs: parsedPairs }),
      });
      if (res.ok) {
        setBulkText("");
        await onDataMutated(
          `${parsedPairs.length} pasangan berhasil diimpor / diperbarui.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Add single + Bulk import */}
      <div className="grid gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleAddPair}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="text-sm font-bold text-slate-900">
            Tambah / Upsert Pasangan ({event.name})
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                No Pasangan
              </label>
              <input
                type="number"
                min={1}
                value={newPairNo}
                onChange={(e) => setNewPairNo(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                Klub / Daerah
              </label>
              <input
                type="text"
                value={newClub}
                onChange={(e) => setNewClub(e.target.value)}
                placeholder="Contoh: Pengcab Bandung"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                Pemain 1
              </label>
              <input
                type="text"
                value={newP1}
                onChange={(e) => setNewP1(e.target.value)}
                placeholder="Nama Pemain 1"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase">
                Pemain 2
              </label>
              <input
                type="text"
                value={newP2}
                onChange={(e) => setNewP2(e.target.value)}
                placeholder="Nama Pemain 2"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Simpan Pasangan
          </button>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">
            Import Massal Daftar Pasangan (Excel / CSV)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Format per baris: <code className="font-mono">No, Pemain 1, Pemain 2, Klub</code>{" "}
            (cocokkan nomor dengan Bridgemate / Jeff Smith).
          </p>
          <textarea
            rows={4}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`1, Budi Santoso, Andi Wijaya, Kota A\n2, Dedi Pratama, Eko Saputra, Kota B`}
            className="mt-2.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs outline-none focus:border-emerald-600 focus:bg-white"
          />
          <button
            type="button"
            onClick={handleBulkImport}
            disabled={busy || !bulkText.trim()}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <FileUp className="h-3.5 w-3.5" />
            Import Daftar Pasangan
          </button>
        </div>
      </div>

      {/* Pairs Editable Table + RR2 Pair Number Mapping */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50/70 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-sm font-bold text-indigo-950">
              Daftar Pasangan &amp; Mapping Nomor Pair RR2 (Sesi 3–4)
            </h3>
            <p className="text-[11px] text-indigo-900/80">
              Jika nomor pasangan diundi/seeding ulang untuk{" "}
              <strong>RR2 (Sesi 3 &amp; 4)</strong>, isi kolom{" "}
              <strong>No. RR2</strong> lalu klik{" "}
              <strong>Simpan Nomor Pair RR2</strong>. Skor Bridgemate (.bws) &amp;
              Excel RR2 otomatis masuk ke pemain yang benar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleAutoSeedRr2ByStanding}
              disabled={busy || standings.length === 0}
              className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
            >
              Isi No. RR2 = Ranking RR1
            </button>
            <button
              type="button"
              onClick={handleResetRr2SameAsRr1}
              disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Samakan dgn RR1
            </button>
            <button
              type="button"
              onClick={handleSaveAllRr2Numbers}
              disabled={busy}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 ${
                dirtyRr2Count > 0
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-indigo-700 hover:bg-indigo-800"
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {dirtyRr2Count > 0
                ? `Simpan Nomor Pair RR2 (${dirtyRr2Count} diubah)`
                : "Simpan Nomor Pair RR2"}
            </button>
          </div>
        </div>

        {rr2Error && (
          <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 sm:px-5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{rr2Error}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="w-16 px-3 py-3 text-center">No RR1</th>
                <th className="w-24 bg-indigo-50/70 px-2 py-3 text-center text-indigo-900">
                  No RR2
                </th>
                <th className="px-3 py-3">Pemain 1</th>
                <th className="px-3 py-3">Pemain 2</th>
                <th className="px-3 py-3">Klub / Daerah</th>
                <th className="w-24 px-2 py-3 text-right">Carryover</th>
                <th className="w-24 px-2 py-3 text-right">Penalti</th>
                <th className="w-28 px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pairs.map((orig) => {
                const p = editing[orig.id] ?? orig;
                const rr2Val = p.rr2_pair_no ?? p.pair_no;
                const rr2Changed =
                  (orig.rr2_pair_no ?? orig.pair_no) !== rr2Val;
                return (
                  <tr
                    key={orig.id}
                    className={
                      rr2Changed ? "bg-amber-50/50" : "hover:bg-slate-50/70"
                    }
                  >
                    <td className="px-3 py-2 text-center font-mono font-bold text-slate-700">
                      #{p.pair_no}
                    </td>
                    <td className="bg-indigo-50/40 px-2 py-1.5 text-center">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={rr2Val}
                        onChange={(e) =>
                          updateLocal(
                            orig.id,
                            "rr2_pair_no",
                            e.target.value === ""
                              ? null
                              : Number(e.target.value)
                          )
                        }
                        className={`w-16 rounded-lg border px-2 py-1.5 text-center font-mono font-bold outline-none focus:border-indigo-600 ${
                          rr2Changed
                            ? "border-amber-400 bg-amber-50 text-amber-950"
                            : "border-indigo-200 bg-white text-indigo-900"
                        }`}
                        title="Nomor pasangan yang digunakan pada RR2 (Sesi 3 & 4)"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        value={p.player1}
                        onChange={(e) =>
                          updateLocal(orig.id, "player1", e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-900 focus:border-emerald-600"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        value={p.player2}
                        onChange={(e) =>
                          updateLocal(orig.id, "player2", e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-900 focus:border-emerald-600"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        value={p.club}
                        onChange={(e) =>
                          updateLocal(orig.id, "club", e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 focus:border-emerald-600"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={p.carryover}
                        onChange={(e) =>
                          updateLocal(
                            orig.id,
                            "carryover",
                            Number(e.target.value)
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right font-mono"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={p.penalty}
                        onChange={(e) =>
                          updateLocal(
                            orig.id,
                            "penalty",
                            Number(e.target.value)
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right font-mono"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSavePair(orig.id)}
                          disabled={busy}
                          className="rounded-lg bg-emerald-700 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-800"
                          title="Simpan"
                        >
                          <Save className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePair(orig)}
                          disabled={busy}
                          className="rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-rose-600 hover:bg-rose-50"
                          title="Hapus"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. EVENT SETTINGS & SCHEDULE EDITOR
 * ========================================================================== */
function EventSettingsSection({
  data,
  onDataMutated,
}: {
  data: EventDashboardData;
  onDataMutated: (msg: string) => Promise<void>;
}) {
  const { event, rounds } = data;
  const [name, setName] = useState(event.name);
  const [subtitle, setSubtitle] = useState(event.subtitle);
  const [scoringUnit, setScoringUnit] = useState<ScoringUnit>(
    event.scoring_unit
  );
  const [secondaryUnit, setSecondaryUnit] = useState<SecondaryUnit>(
    event.secondary_unit
  );
  const [qualifyCount, setQualifyCount] = useState(event.qualify_count);
  const [boardsPerRound, setBoardsPerRound] = useState(event.boards_per_round);
  const [hideLiveBoards, setHideLiveBoards] = useState(event.hide_live_boards);
  const [freezeAfterRound, setFreezeAfterRound] = useState<string>(
    event.freeze_after_round ? String(event.freeze_after_round) : ""
  );
  const [saving, setSaving] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState("");

  const [roundEdits, setRoundEdits] = useState<Record<number, RoundRow>>({});

  useEffect(() => {
    setName(event.name);
    setSubtitle(event.subtitle);
    setScoringUnit(event.scoring_unit);
    setSecondaryUnit(event.secondary_unit);
    setQualifyCount(event.qualify_count);
    setBoardsPerRound(event.boards_per_round);
    setHideLiveBoards(event.hide_live_boards);
    setFreezeAfterRound(
      event.freeze_after_round ? String(event.freeze_after_round) : ""
    );
    const rm: Record<number, RoundRow> = {};
    for (const r of rounds) rm[r.id] = { ...r };
    setRoundEdits(rm);
    setScheduleError("");
  }, [event, rounds]);

  const dirtyRoundIds = useMemo(() => {
    const ids: number[] = [];
    for (const orig of rounds) {
      const r = roundEdits[orig.id];
      if (!r) continue;
      if (
        r.day_name !== orig.day_name ||
        r.start_time !== orig.start_time ||
        r.end_time !== orig.end_time ||
        Number(r.board_start) !== Number(orig.board_start) ||
        Number(r.board_end) !== Number(orig.board_end) ||
        r.status !== orig.status
      ) {
        ids.push(orig.id);
      }
    }
    return ids;
  }, [rounds, roundEdits]);

  const dirtySet = useMemo(() => new Set(dirtyRoundIds), [dirtyRoundIds]);

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          subtitle,
          scoring_unit: scoringUnit,
          secondary_unit: secondaryUnit,
          qualify_count: Number(qualifyCount),
          boards_per_round: Number(boardsPerRound),
          hide_live_boards: hideLiveBoards,
          freeze_after_round:
            freezeAfterRound.trim() === "" ? null : Number(freezeAfterRound),
        }),
      });
      if (res.ok) {
        await onDataMutated(`Pengaturan ${name} berhasil disimpan.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRoundRow = async (id: number) => {
    const r = roundEdits[id];
    if (!r) return;
    setSavingSchedule(true);
    setScheduleError("");
    try {
      const res = await fetch(`/api/rounds/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day_name: r.day_name,
          start_time: r.start_time,
          end_time: r.end_time,
          board_start: Number(r.board_start),
          board_end: Number(r.board_end),
          status: r.status,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setScheduleError(json.error ?? `Gagal menyimpan ronde ${r.label}.`);
        return;
      }
      await onDataMutated(`Jadwal ronde ${r.label} berhasil disimpan.`);
    } catch {
      setScheduleError(`Gagal menghubungi server saat menyimpan ronde ${r.label}.`);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSaveAllDirtyRounds = async () => {
    if (dirtyRoundIds.length === 0) return;
    setSavingSchedule(true);
    setScheduleError("");
    try {
      const results = await Promise.all(
        dirtyRoundIds.map(async (id) => {
          const r = roundEdits[id];
          if (!r) return { ok: true, label: String(id) };
          const res = await fetch(`/api/rounds/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              day_name: r.day_name,
              start_time: r.start_time,
              end_time: r.end_time,
              board_start: Number(r.board_start),
              board_end: Number(r.board_end),
              status: r.status,
            }),
          });
          const json = (await res.json()) as { error?: string };
          return {
            ok: res.ok,
            label: r.label,
            error: json.error,
          };
        })
      );
      const failed = results.filter((x) => !x.ok);
      if (failed.length > 0) {
        setScheduleError(
          `Sebagian gagal disimpan (${failed.map((f) => f.label).join(", ")}): ${failed[0].error ?? "Error"}`
        );
      }
      const okCount = results.length - failed.length;
      if (okCount > 0) {
        await onDataMutated(
          `${okCount} perubahan jadwal ronde berhasil disimpan.`
        );
      }
    } catch {
      setScheduleError("Gagal menghubungi server saat menyimpan perubahan jadwal.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleResetScheduleEdits = () => {
    const rm: Record<number, RoundRow> = {};
    for (const r of rounds) rm[r.id] = { ...r };
    setRoundEdits(rm);
    setScheduleError("");
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSaveEvent}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <h3 className="text-sm font-bold text-slate-900">
          Pengaturan Sistem Skoring — {event.name}
        </h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Nama Kategori
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Subjudul Event
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Satuan Skor Utama (dari Jeff Smith)
            </label>
            <select
              value={scoringUnit}
              onChange={(e) => setScoringUnit(e.target.value as ScoringUnit)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
            >
              <option value="VP">VP (Akumulasi Victory Points)</option>
              <option value="IMP">IMP (Akumulasi IMP / Butler)</option>
              <option value="Cross-IMP">Cross-IMP (Akumulasi Cross-IMP)</option>
              <option value="MP%">MP% (Rata-rata Persentase Matchpoints)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase">
              Skor Sekunder / Tie-Breaker
            </label>
            <select
              value={secondaryUnit}
              onChange={(e) =>
                setSecondaryUnit(e.target.value as SecondaryUnit)
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="IMP">IMP</option>
              <option value="VP">VP</option>
              <option value="MP">MP</option>
              <option value="MP%">MP%</option>
              <option value="">Tidak digunakan</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                Kuota Lolos
              </label>
              <input
                type="number"
                min={0}
                value={qualifyCount}
                onChange={(e) => setQualifyCount(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">
                Papan/Ronde
              </label>
              <input
                type="number"
                min={1}
                value={boardsPerRound}
                onChange={(e) => setBoardsPerRound(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
          <input
            type="checkbox"
            checked={hideLiveBoards}
            onChange={(e) => setHideLiveBoards(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[#16447a]"
          />
          <span>
            <strong>
              Mode Fair-Play: Sembunyikan Traveller &amp; Hand Record untuk
              ronde yang sedang berjalan / belum selesai
            </strong>
            <span className="mt-0.5 block text-[11px] text-amber-900/80">
              Ditegakkan langsung di level server &amp; database RLS Supabase.
              Anda bisa mengunggah Hand Record 1 hari penuh di pagi hari dengan
              aman; publik baru dapat melihat papan setelah ronde ditandai{" "}
              <strong>Selesai</strong>.
            </span>
          </span>
        </label>

        <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs text-indigo-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>
                Tutup Ranking / Blackout Ronde Akhir (Cek Skor Tanpa MP)
              </strong>
              <p className="mt-0.5 text-[11px] text-indigo-900/80">
                Jika diaktifkan, publik hanya melihat Klasemen &amp; MP sampai
                ronde terpilih. Untuk ronde setelah batas yang sudah selesai,
                Traveller tetap menampilkan{" "}
                <strong>Kontrak, Declarer, &amp; Skor Mentah</strong> untuk cek
                skor tanpa menampilkan MP &amp; %.
              </p>
            </div>
            <select
              value={freezeAfterRound}
              onChange={(e) => setFreezeAfterRound(e.target.value)}
              className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 font-mono text-xs font-bold text-indigo-950"
            >
              <option value="">Terbuka Semua Ronde (Normal)</option>
              {rounds.map((r) => (
                <option key={r.id} value={String(r.round_no)}>
                  Tutup setelah R{r.round_no} ({r.label} — {r.day_name})
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          Simpan Pengaturan Event
        </button>
      </form>

      {/* Schedule Editor */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Edit Rundown Jadwal &amp; Nomor Papan ({rounds.length} Ronde)
            </h3>
            <p className="text-[11px] text-slate-500">
              Ubah hari, jam, papan, atau status lalu klik{" "}
              <strong>Simpan Perubahan Jadwal</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dirtyRoundIds.length > 0 && (
              <button
                type="button"
                onClick={handleResetScheduleEdits}
                disabled={savingSchedule}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveAllDirtyRounds}
              disabled={savingSchedule || dirtyRoundIds.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                dirtyRoundIds.length > 0
                  ? "bg-emerald-700 shadow-xs hover:bg-emerald-800"
                  : "bg-slate-400"
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {savingSchedule
                ? "Menyimpan..."
                : dirtyRoundIds.length > 0
                  ? `Simpan Perubahan Jadwal (${dirtyRoundIds.length})`
                  : "Simpan Perubahan Jadwal"}
            </button>
          </div>
        </div>

        {scheduleError && (
          <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 sm:px-5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{scheduleError}</span>
          </div>
        )}

        <div className="max-h-[30rem] overflow-x-auto overflow-y-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 uppercase shadow-2xs">
              <tr>
                <th className="px-3 py-2">Ronde</th>
                <th className="px-3 py-2">Hari</th>
                <th className="px-3 py-2">Mulai</th>
                <th className="px-3 py-2">Selesai</th>
                <th className="px-3 py-2">Papan Awal</th>
                <th className="px-3 py-2">Papan Akhir</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Simpan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rounds.map((orig) => {
                const r = roundEdits[orig.id] ?? orig;
                const isDirty = dirtySet.has(orig.id);
                return (
                  <tr
                    key={orig.id}
                    className={isDirty ? "bg-amber-50/60" : undefined}
                  >
                    <td className="whitespace-nowrap px-3 py-1.5 font-mono font-bold text-slate-800">
                      #{r.round_no} {r.label}
                      {isDirty && (
                        <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" />
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <select
                        value={r.day_name}
                        onChange={(e) =>
                          setRoundEdits((p) => ({
                            ...p,
                            [orig.id]: { ...r, day_name: e.target.value },
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1"
                      >
                        <option value="Jumat">Jumat</option>
                        <option value="Sabtu">Sabtu</option>
                        <option value="Minggu">Minggu</option>
                      </select>
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        value={r.start_time}
                        onChange={(e) =>
                          setRoundEdits((p) => ({
                            ...p,
                            [orig.id]: { ...r, start_time: e.target.value },
                          }))
                        }
                        className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        value={r.end_time}
                        onChange={(e) =>
                          setRoundEdits((p) => ({
                            ...p,
                            [orig.id]: { ...r, end_time: e.target.value },
                          }))
                        }
                        className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        value={r.board_start}
                        onChange={(e) =>
                          setRoundEdits((p) => ({
                            ...p,
                            [orig.id]: {
                              ...r,
                              board_start: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        value={r.board_end}
                        onChange={(e) =>
                          setRoundEdits((p) => ({
                            ...p,
                            [orig.id]: {
                              ...r,
                              board_end: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <select
                        value={r.status}
                        onChange={(e) =>
                          setRoundEdits((p) => ({
                            ...p,
                            [orig.id]: {
                              ...r,
                              status: e.target.value as RoundRow["status"],
                            },
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                      >
                        <option value="scheduled">Jadwal (Kunci)</option>
                        <option value="in_progress">Live (Kunci)</option>
                        <option value="completed">Selesai (Buka)</option>
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSaveRoundRow(orig.id)}
                        disabled={savingSchedule}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-white transition disabled:opacity-50 ${
                          isDirty
                            ? "bg-emerald-700 hover:bg-emerald-800"
                            : "bg-slate-700 hover:bg-emerald-700"
                        }`}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Simpan
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 sm:px-5">
          <span className="text-[11px] text-slate-600">
            {dirtyRoundIds.length > 0 ? (
              <>
                <strong className="text-amber-700">
                  {dirtyRoundIds.length} ronde
                </strong>{" "}
                memiliki perubahan belum disimpan.
              </>
            ) : (
              "Semua jadwal sudah tersimpan. Geser tabel ke kanan jika di layar kecil."
            )}
          </span>
          <button
            type="button"
            onClick={handleSaveAllDirtyRounds}
            disabled={savingSchedule || dirtyRoundIds.length === 0}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
              dirtyRoundIds.length > 0
                ? "bg-emerald-700 hover:bg-emerald-800"
                : "bg-slate-400"
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {savingSchedule
              ? "Menyimpan..."
              : dirtyRoundIds.length > 0
                ? `Simpan Semua Perubahan Jadwal (${dirtyRoundIds.length})`
                : "Simpan Semua Perubahan Jadwal"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3B. DEDICATED ADMIN PASSWORD SETTING TAB
 * ========================================================================== */
function AdminPasswordSection({
  onDataMutated,
}: {
  onDataMutated: (msg: string) => Promise<void>;
}) {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (newPin.trim().length < 6) {
      setPwError("Password Admin baru minimal 6 karakter.");
      return;
    }
    if (newPin !== confirmPin) {
      setPwError("Konfirmasi password baru tidak sama.");
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPin, newPin }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPwError(json.error || "Gagal mengubah password admin.");
      } else {
        setCurrentPin("");
        setNewPin("");
        setConfirmPin("");
        setPwSuccess("Password Admin berhasil diubah dan langsung aktif!");
        await onDataMutated("Password / PIN Admin berhasil diperbarui!");
      }
    } catch {
      setPwError("Kesalahan jaringan saat menyimpan password.");
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-xl rounded-2xl border border-[#c9d7e8] bg-white p-6 shadow-xs"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e9f1fb] text-[#16447a]">
          <KeyRound className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Setting Password Admin Scorer
          </h3>
          <p className="text-xs text-slate-500">
            Password disimpan terenkripsi (scrypt) di Supabase dan langsung
            berlaku secara live di Vercel.
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 uppercase">
            Password Saat Ini
          </label>
          <input
            type="password"
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value)}
            placeholder="Masukkan password saat ini"
            required
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16447a] focus:ring-2 focus:ring-[#16447a]/15"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 uppercase">
            Password Baru
          </label>
          <input
            type="password"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
            placeholder="Minimal 6 karakter"
            required
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16447a] focus:ring-2 focus:ring-[#16447a]/15"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 uppercase">
            Konfirmasi Password Baru
          </label>
          <input
            type="password"
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value)}
            placeholder="Ketik ulang password baru"
            required
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16447a] focus:ring-2 focus:ring-[#16447a]/15"
          />
        </div>
      </div>

      {pwError && (
        <div className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {pwError}
        </div>
      )}

      {pwSuccess && (
        <div className="mt-4 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
          {pwSuccess}
        </div>
      )}

      <button
        type="submit"
        disabled={pwBusy || !currentPin || !newPin || !confirmPin}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#16447a] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#103560] disabled:opacity-50"
      >
        <Save className="h-4 w-4" />
        {pwBusy ? "Menyimpan..." : "Simpan Password Baru"}
      </button>
    </form>
  );
}

/* ============================================================================
 * 4. BUILT-IN WBF BRIDGE CALCULATOR (TD UTILITY)
 * ========================================================================== */
function BridgeCalculatorSection({ defaultBoards }: { defaultBoards: number }) {
  const [level, setLevel] = useState(4);
  const [strain, setStrain] = useState<"C" | "D" | "H" | "S" | "NT">("S");
  const [doubled, setDoubled] = useState<0 | 1 | 2>(0);
  const [vul, setVul] = useState(false);
  const [tricks, setTricks] = useState(10);

  const [rawDiff, setRawDiff] = useState(420);
  const [impMargin, setImpMargin] = useState(12);
  const [vpBoards, setVpBoards] = useState(defaultBoards);
  const [boardNum, setBoardNum] = useState(1);

  const rawResult = calculateRawScore({
    level,
    strain,
    doubled,
    vulnerable: vul,
    tricksMade: tricks,
  });
  const impResult = diffToImp(rawDiff);
  const [contA, contB] = wbfContinuousVp(impMargin, vpBoards);
  const [discA, discB] = wbfDiscreteVp(impMargin, vpBoards);
  const bInfo = boardInfo(boardNum);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Contract Raw Score */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Kalkulator Raw Score Kontrak (WBF)
        </h3>
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          <div>
            <label className="font-semibold text-slate-500">Level</label>
            <select
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
            >
              <option value={0}>Passed Out</option>
              {[1, 2, 3, 4, 5, 6, 7].map((l) => (
                <option key={l} value={l}>
                  Level {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-500">Suit / NT</label>
            <select
              value={strain}
              onChange={(e) =>
                setStrain(e.target.value as "C" | "D" | "H" | "S" | "NT")
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
            >
              <option value="C">♣ Clubs</option>
              <option value="D">♦ Diamonds</option>
              <option value="H">♥ Hearts</option>
              <option value="S">♠ Spades</option>
              <option value="NT">NT No Trump</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-500">Double</label>
            <select
              value={doubled}
              onChange={(e) => setDoubled(Number(e.target.value) as 0 | 1 | 2)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
            >
              <option value={0}>Undoubled</option>
              <option value={1}>X (Doubled)</option>
              <option value={2}>XX (Redoubled)</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-500">Vulnerability</label>
            <select
              value={vul ? "vul" : "nv"}
              onChange={(e) => setVul(e.target.value === "vul")}
              className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2"
            >
              <option value="nv">Non-Vulnerable</option>
              <option value="vul">Vulnerable</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-500">
              Total Trik (0–13)
            </label>
            <input
              type="number"
              min={0}
              max={13}
              value={tricks}
              onChange={(e) => setTricks(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
            />
          </div>
          <div className="flex flex-col justify-end">
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase">
                Skor Declarer
              </div>
              <div className="font-mono text-lg font-bold text-emerald-950">
                {rawResult > 0 ? `+${rawResult}` : rawResult}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* WBF IMP & VP Converter + Board Info */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Konversi IMP, WBF 20–0 VP Scale &amp; Info Papan
        </h3>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-500">
              Selisih Raw Poin → IMP
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="number"
                step={10}
                value={rawDiff}
                onChange={(e) => setRawDiff(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
              />
              <span className="shrink-0 rounded-xl bg-slate-100 px-3 py-2 font-mono font-bold text-slate-900">
                {impResult > 0 ? `+${impResult}` : impResult} IMP
              </span>
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-500">
              Cek Papan (Dealer &amp; Vul)
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="number"
                min={1}
                value={boardNum}
                onChange={(e) => setBoardNum(Number(e.target.value))}
                className="w-20 rounded-xl border border-slate-300 px-2.5 py-2 font-mono"
              />
              <span className="flex-1 rounded-xl bg-slate-100 px-3 py-2 font-mono text-xs font-bold text-slate-800">
                Dlr: {bInfo.dealer} • Vul: {bInfo.vulnerability}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="font-semibold text-emerald-900">
                Selisih IMP:
              </label>
              <input
                type="number"
                value={impMargin}
                onChange={(e) => setImpMargin(Number(e.target.value))}
                className="ml-2 w-20 rounded-lg border border-emerald-300 bg-white px-2 py-1 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-emerald-900">
                Jumlah Papan:
              </label>
              <select
                value={vpBoards}
                onChange={(e) => setVpBoards(Number(e.target.value))}
                className="ml-2 rounded-lg border border-emerald-300 bg-white px-2 py-1 font-mono font-bold"
              >
                {[6, 8, 10, 12, 14, 16, 20].map((b) => (
                  <option key={b} value={b}>
                    {b} papan
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-3 font-mono">
            <span className="rounded-lg bg-white px-3 py-1.5 font-bold text-emerald-950 shadow-2xs">
              Continuous VP: {contA.toFixed(2)} – {contB.toFixed(2)}
            </span>
            <span className="rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-700 shadow-2xs">
              Discrete VP: {discA} – {discB}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. ADMIN LIVE TRAVELLER & HAND RECORD MONITOR (INCLUDES IN-PROGRESS BOARDS)
 * ========================================================================== */
function AdminLiveTravellerSection({
  data,
  onRefresh,
}: {
  data: EventDashboardData;
  onRefresh: () => Promise<void>;
}) {
  const { event, pairs, rounds, boardResults } = data;
  const activeTables = Math.max(
    1,
    Math.floor(pairs.filter((p) => p.is_active).length / 2)
  );
  const expectedPerRound = activeTables * event.boards_per_round;

  const liveRounds = useMemo(
    () => rounds.filter((r) => r.status === "in_progress"),
    [rounds]
  );

  // Default to the active live round's session & first board (or latest completed session)
  const initialFocus = useMemo(() => {
    const focusRound =
      liveRounds[liveRounds.length - 1] ??
      rounds.filter((r) => r.status === "completed").slice(-1)[0] ??
      rounds[0];
    if (!focusRound) return { dayNo: 1, boardNo: 1 };
    const sess = getSessionForRoundNo(event.id, focusRound.round_no);
    const liveBoard = boardResults
      .filter(
        (br) =>
          br.day_no === sess.dayNo &&
          br.board_no >= focusRound.board_start &&
          br.board_no <= focusRound.board_end
      )
      .sort((a, b) => b.board_no - a.board_no)[0];
    return {
      dayNo: sess.dayNo,
      boardNo: liveBoard?.board_no ?? focusRound.board_start,
    };
  }, [event.id, liveRounds, rounds, boardResults]);

  const [selectedDayNo, setSelectedDayNo] = useState<number>(initialFocus.dayNo);
  const [selectedBoardNo, setSelectedBoardNo] = useState<number>(
    initialFocus.boardNo
  );
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Inline Traveller Score Editor state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editMode, setEditMode] = useState<
    "normal" | "no_play" | "mp_fix" | "pct_adj" | "arrow_switch"
  >("normal");
  const [noPlayType, setNoPlayType] = useState<"pure" | "artificial">("pure");
  const [applyNoPlayEntireRound, setApplyNoPlayEntireRound] = useState(false);
  const [editContract, setEditContract] = useState("");
  const [editDeclarer, setEditDeclarer] = useState("N");
  const [editLead, setEditLead] = useState("");
  const [useManualScore, setUseManualScore] = useState(false);
  const [editNsScore, setEditNsScore] = useState("0");
  const [editMpNs, setEditMpNs] = useState("5");
  const [editMpEw, setEditMpEw] = useState("5");
  const [editPctNs, setEditPctNs] = useState("50");
  const [editPctEw, setEditPctEw] = useState("50");
  const [swapEntireRound, setSwapEntireRound] = useState(false);
  const [flipDeclarerCompass, setFlipDeclarerCompass] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");

  // Add Missing Table Row (No Play / TD Adj / Normal) state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addNsPairId, setAddNsPairId] = useState<number>(0);
  const [addEwPairId, setAddEwPairId] = useState<number>(0);
  const [addMode, setAddMode] = useState<"no_play" | "pct_adj" | "normal">(
    "no_play"
  );
  const [addNpType, setAddNpType] = useState<"pure" | "artificial">("pure");
  const [addPctNs, setAddPctNs] = useState("50");
  const [addPctEw, setAddPctEw] = useState("50");
  const [addContract, setAddContract] = useState("");
  const [addDeclarer, setAddDeclarer] = useState("N");
  const [addLead, setAddLead] = useState("");
  const [addEntireRound, setAddEntireRound] = useState(false);
  const [addBusy, setAddBusy] = useState(false);

  // Reset focus cleanly when switching between Putra and Putri
  useEffect(() => {
    setSelectedDayNo(initialFocus.dayNo);
    setSelectedBoardNo(initialFocus.boardNo);
    setEditingId(null);
    setShowAddForm(false);
    setEditError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  // Optional 10-second live refresh inside this monitoring tab only (paused while editing/adding!)
  useEffect(() => {
    if (!autoRefresh || editingId !== null || showAddForm) return;
    const id = setInterval(() => {
      onRefresh().catch(() => {});
    }, 10000);
    return () => clearInterval(id);
  }, [autoRefresh, editingId, showAddForm, onRefresh]);

  const pairById = useMemo(
    () => new Map(pairs.map((p) => [p.id, p])),
    [pairs]
  );

  const selectedBoardRows = useMemo(
    () =>
      boardResults
        .filter(
          (br) => br.day_no === selectedDayNo && br.board_no === selectedBoardNo
        )
        .sort((a, b) => b.ns_score - a.ns_score || a.ns_pair_no - b.ns_pair_no),
    [boardResults, selectedDayNo, selectedBoardNo]
  );

  // Jeff Smith Simple MP preview Top:
  // - Pure No Play reduces effectiveTables (e.g. 5->4 => Top 6)
  // - Artificial TD Adj (40%/40%, MP Fix, NP xx%/yy%) keeps effectiveTables (Top 8/10)
  const expectedTablesCount = Math.max(
    1,
    Math.floor(pairs.filter((p) => p.is_active).length / 2)
  );

  const previewAdjBoardTop = useMemo(() => {
    const otherPureNp = selectedBoardRows.filter(
      (r) => r.id !== editingId && isPureNoPlayContract(r.contract)
    ).length;
    const isEditingToPureNp = editMode === "no_play" && noPlayType === "pure";
    const totalPureNp = otherPureNp + (isEditingToPureNp ? 1 : 0);
    const eff = Math.max(1, expectedTablesCount - totalPureNp);
    return totalPureNp > 0 && eff >= 2 ? (eff - 1) * 2 : event.neuberg_top;
  }, [
    selectedBoardRows,
    editingId,
    editMode,
    noPlayType,
    expectedTablesCount,
    event.neuberg_top,
  ]);

  const addAdjBoardTop = useMemo(() => {
    const existingPureNp = selectedBoardRows.filter((r) =>
      isPureNoPlayContract(r.contract)
    ).length;
    const isAddingPureNp = addMode === "no_play" && addNpType === "pure";
    const totalPureNp = existingPureNp + (isAddingPureNp ? 1 : 0);
    const eff = Math.max(1, expectedTablesCount - totalPureNp);
    return totalPureNp > 0 && eff >= 2 ? (eff - 1) * 2 : event.neuberg_top;
  }, [
    selectedBoardRows,
    addMode,
    addNpType,
    expectedTablesCount,
    event.neuberg_top,
  ]);

  const activePairsSortedForSession = useMemo(() => {
    const getDispNo = (p: (typeof pairs)[number]) =>
      selectedDayNo >= 3 && p.rr2_pair_no ? p.rr2_pair_no : p.pair_no;
    return pairs
      .filter((p) => p.is_active)
      .sort((a, b) => getDispNo(a) - getDispNo(b));
  }, [pairs, selectedDayNo]);

  const missingPairsOnBoard = useMemo(() => {
    const presentIds = new Set<number>();
    for (const r of selectedBoardRows) {
      presentIds.add(r.ns_pair_id);
      presentIds.add(r.ew_pair_id);
    }
    return activePairsSortedForSession.filter((p) => !presentIds.has(p.id));
  }, [activePairsSortedForSession, selectedBoardRows]);

  const openAddNoPlayForm = () => {
    setEditingId(null);
    setEditError("");
    const pool =
      missingPairsOnBoard.length >= 2
        ? missingPairsOnBoard
        : activePairsSortedForSession;
    setAddNsPairId(pool[0]?.id ?? 0);
    setAddEwPairId(pool[1]?.id ?? 0);
    setAddMode("no_play");
    setAddNpType("pure");
    setAddPctNs("50");
    setAddPctEw("50");
    setAddContract("");
    setAddDeclarer("N");
    setAddLead("");
    setAddEntireRound(false);
    setShowAddForm(true);
  };

  const handleSaveNewRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addNsPairId || !addEwPairId || addNsPairId === addEwPairId) {
      setEditError("Pilih dua pasangan NS dan EW yang berbeda.");
      return;
    }
    setAddBusy(true);
    setEditError("");
    try {
      const res = await fetch("/api/board-results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: event.id,
          day_no: selectedDayNo,
          board_no: selectedBoardNo,
          ns_pair_id: addNsPairId,
          ew_pair_id: addEwPairId,
          adj_mode: addMode,
          no_play_type: addNpType,
          apply_entire_round: addMode !== "normal" && addEntireRound,
          contract: addContract,
          declarer: addDeclarer,
          lead_card: addLead,
          pct_ns: Number(addPctNs.replace(",", ".")),
          pct_ew: Number(addPctEw.replace(",", ".")),
        }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setEditError(json.error ?? "Gagal menambahkan baris traveller.");
        return;
      }
      setShowAddForm(false);
      await onRefresh();
    } catch {
      setEditError("Gagal menghubungi server saat menambahkan baris meja.");
    } finally {
      setAddBusy(false);
    }
  };

  const liveCalcPreview = useMemo(
    () => parseCompactContractScore(selectedBoardNo, editContract, editDeclarer),
    [selectedBoardNo, editContract, editDeclarer]
  );

  const startEditRow = (row: (typeof boardResults)[number]) => {
    const upper = row.contract.trim().toUpperCase();
    const isPureNp = isPureNoPlayContract(upper);
    const mNpPct = upper.match(/^NP\s+(\d+(?:\.\d+)?)%\/(\d+(?:\.\d+)?)%$/);
    const isPctAdj = /^\d+(\.\d+)?%\/\d+(\.\d+)?%$/.test(upper);
    const isMpAdj = upper === "ADJ" || upper.startsWith("ADJ ") || upper.startsWith("PEN");

    setShowAddForm(false);
    setEditingId(row.id);
    if (isPureNp) {
      setEditMode("no_play");
      setNoPlayType("pure");
      setEditPctNs("50");
      setEditPctEw("50");
    } else if (mNpPct) {
      setEditMode("no_play");
      setNoPlayType("artificial");
      setEditPctNs(mNpPct[1]);
      setEditPctEw(mNpPct[2]);
    } else {
      setEditMode(isPctAdj ? "pct_adj" : isMpAdj ? "mp_fix" : "normal");
      setNoPlayType("pure");
      setEditPctNs(String(row.pct_ns ?? 50));
      setEditPctEw(String(row.pct_ew ?? 50));
    }
    setApplyNoPlayEntireRound(false);
    setEditContract(row.contract);
    setEditDeclarer(row.declarer || "N");
    setEditLead(row.lead_card || "");
    setUseManualScore(false);
    setEditNsScore(String(row.ns_score));
    setEditMpNs(String(row.mp_ns ?? 0));
    setEditMpEw(String(row.mp_ew ?? 0));
    setSwapEntireRound(false);
    setFlipDeclarerCompass(false);
    setEditError("");
  };

  const handleSaveEditedRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId === null) return;
    setEditBusy(true);
    setEditError("");
    try {
      const res = await fetch(`/api/board-results/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adj_mode: editMode,
          no_play_type: editMode === "no_play" ? noPlayType : undefined,
          apply_entire_round:
            editMode === "no_play" && applyNoPlayEntireRound,
          contract:
            editMode === "mp_fix" ? editContract.trim() || "ADJ" : editContract,
          declarer: editDeclarer,
          lead_card: editLead,
          use_manual_score: editMode === "normal" && useManualScore,
          ns_score: Number(editNsScore),
          mp_ns: Number(editMpNs.replace(",", ".")),
          mp_ew: Number(editMpEw.replace(",", ".")),
          pct_ns: Number(editPctNs.replace(",", ".")),
          pct_ew: Number(editPctEw.replace(",", ".")),
          swap_ns_ew: editMode === "arrow_switch",
          swap_entire_round: editMode === "arrow_switch" && swapEntireRound,
          flip_declarer_compass:
            editMode === "arrow_switch" && flipDeclarerCompass,
        }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setEditError(json.error ?? "Gagal menyimpan perubahan skor meja.");
        return;
      }
      setEditingId(null);
      await onRefresh();
    } catch {
      setEditError("Gagal menghubungi server saat menyimpan skor meja.");
    } finally {
      setEditBusy(false);
    }
  };

  const handleDeleteRow = async (row: (typeof boardResults)[number]) => {
    if (
      !window.confirm(
        `Hapus hasil meja Board ${row.board_no} (NS #${row.ns_pair_no} vs EW #${row.ew_pair_no}, ${row.contract}) dan hitung ulang MP meja lainnya?`
      )
    ) {
      return;
    }
    setEditBusy(true);
    setEditError("");
    try {
      const res = await fetch(`/api/board-results/${row.id}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setEditError(json.error ?? "Gagal menghapus baris traveller.");
        return;
      }
      if (editingId === row.id) setEditingId(null);
      await onRefresh();
    } catch {
      setEditError("Gagal menghubungi server saat menghapus baris traveller.");
    } finally {
      setEditBusy(false);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const liveProgressByRound = useMemo(() => {
    return liveRounds.map((rd) => {
      const sess = getSessionForRoundNo(event.id, rd.round_no);
      const rows = boardResults.filter(
        (br) =>
          br.day_no === sess.dayNo &&
          br.board_no >= rd.board_start &&
          br.board_no <= rd.board_end
      );
      const byBoard = new Map<number, number>();
      for (let b = rd.board_start; b <= rd.board_end; b++) byBoard.set(b, 0);
      for (const r of rows) {
        byBoard.set(r.board_no, (byBoard.get(r.board_no) ?? 0) + 1);
      }
      return {
        round: rd,
        dayNo: sess.dayNo,
        entered: rows.length,
        expected: expectedPerRound,
        boards: Array.from(byBoard.entries()),
      };
    });
  }, [liveRounds, boardResults, event.id, expectedPerRound]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
            <Lock className="h-3.5 w-3.5 text-indigo-700" />
            <span>
              Tampilan Khusus Admin / TD — Menampilkan Semua Traveller &amp; Hand
              Record Live
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-indigo-900/80">
            Papan dari ronde yang masih berjalan tetap{" "}
            <strong>tersembunyi di web publik</strong> sampai ronde selesai, tetapi
            Anda dapat memantau seluruh inputan meja secara real-time di sini.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="h-3.5 w-3.5 accent-indigo-700"
            />
            Auto-refresh 10 dtk
          </label>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh Live
          </button>
        </div>
      </div>

      {liveProgressByRound.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          {liveProgressByRound.map((item) => (
            <div key={item.round.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-emerald-950">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  <span>
                    Ronde Berjalan: {item.round.label} (Papan{" "}
                    {item.round.board_start}–{item.round.board_end})
                  </span>
                </div>
                <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  {item.entered} / {item.expected} hasil meja masuk
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {item.boards.map(([bNo, cnt]) => {
                  const full = cnt >= activeTables;
                  const active =
                    selectedDayNo === item.dayNo && selectedBoardNo === bNo;
                  return (
                    <button
                      key={bNo}
                      type="button"
                      onClick={() => {
                        setSelectedDayNo(item.dayNo);
                        setSelectedBoardNo(bNo);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold transition ${
                        active
                          ? "border-[#16447a] bg-[#16447a] text-white"
                          : full
                            ? "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100"
                            : cnt > 0
                              ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              : "border-slate-200 bg-white/80 text-slate-400 hover:bg-white"
                      }`}
                    >
                      <span>B{bNo}</span>
                      <span className="text-[10px] opacity-80">
                        {cnt}/{activeTables}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <CcbaTravellerView
        data={data}
        selectedDayNo={selectedDayNo}
        selectedBoardNo={selectedBoardNo}
        onSelectSessionBoard={(dayNo, boardNo) => {
          setSelectedDayNo(dayNo);
          setSelectedBoardNo(boardNo);
          setEditingId(null);
          setEditError("");
        }}
        onSelectPair={() => {}}
      />

      {/* Admin Inline Score Editor for Selected Board */}
      <div className="overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50/70 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-indigo-950">
              Edit / Koreksi Skor Meja — Board {selectedBoardNo} (Sesi{" "}
              {selectedDayNo} • Vul: {boardInfo(selectedBoardNo).vulnerability})
            </h3>
            <p className="text-[11px] text-indigo-900/80">
              Ubah kontrak, declarer, atau skor NS/MP secara langsung — sistem
              otomatis menghitung ulang Matchpoints semua meja pada papan ini &amp;
              memperbarui klasemen.{" "}
              <span className="font-semibold">
                Catatan: jika sesi ini masih aktif di-auto-sync lewat{" "}
                <code>.bws</code>, samakan juga koreksi di Bridgemate/BCS agar
                tidak tertimpa saat file <code>.bws</code> berubah.
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(editingId !== null || showAddForm) && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                Auto-refresh dijeda
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                showAddForm ? setShowAddForm(false) : openAddNoPlayForm()
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-900"
            >
              {showAddForm ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  Tutup Form Tambah
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  Tambah No Play / Skor Meja
                </>
              )}
            </button>
          </div>
        </div>

        {/* Inline Add Missing Table Row (No Play / TD Adj / Normal) */}
        {showAddForm && (
          <form
            onSubmit={handleSaveNewRow}
            className="space-y-3 border-b border-indigo-200 bg-slate-50/90 px-4 py-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900">
                  Tambah Baris Meja — Board {selectedBoardNo} (Sesi {selectedDayNo})
                </div>
                <p className="text-[11px] text-slate-600">
                  Gunakan saat meja tidak menginput papan di Bridgemate (mis.{" "}
                  <strong>No Play</strong> / waktu habis / WO) atau input manual TD.
                </p>
              </div>
              {missingPairsOnBoard.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900">
                  Belum ada di Board {selectedBoardNo}:{" "}
                  <strong>
                    {missingPairsOnBoard
                      .map((p) =>
                        `#${selectedDayNo >= 3 && p.rr2_pair_no ? p.rr2_pair_no : p.pair_no}`
                      )
                      .join(", ")}
                  </strong>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase">
                  Pasangan NS {selectedDayNo >= 3 ? "(No. RR2)" : "(No. RR1)"}
                </label>
                <select
                  value={addNsPairId}
                  onChange={(e) => setAddNsPairId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  required
                >
                  <option value={0}>— Pilih NS —</option>
                  {activePairsSortedForSession.map((p) => {
                    const dNo =
                      selectedDayNo >= 3 && p.rr2_pair_no
                        ? p.rr2_pair_no
                        : p.pair_no;
                    const isMissing = missingPairsOnBoard.some(
                      (m) => m.id === p.id
                    );
                    return (
                      <option key={p.id} value={p.id}>
                        #{dNo} {p.player1} / {p.player2}
                        {isMissing ? " (belum ada)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase">
                  Pasangan EW {selectedDayNo >= 3 ? "(No. RR2)" : "(No. RR1)"}
                </label>
                <select
                  value={addEwPairId}
                  onChange={(e) => setAddEwPairId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  required
                >
                  <option value={0}>— Pilih EW —</option>
                  {activePairsSortedForSession.map((p) => {
                    const dNo =
                      selectedDayNo >= 3 && p.rr2_pair_no
                        ? p.rr2_pair_no
                        : p.pair_no;
                    const isMissing = missingPairsOnBoard.some(
                      (m) => m.id === p.id
                    );
                    return (
                      <option key={p.id} value={p.id}>
                        #{dNo} {p.player1} / {p.player2}
                        {isMissing ? " (belum ada)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase">
                  Jenis Input
                </label>
                <select
                  value={addMode}
                  onChange={(e) =>
                    setAddMode(
                      e.target.value as "no_play" | "pct_adj" | "normal"
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-950"
                >
                  <option value="no_play">No Play (NP)</option>
                  <option value="pct_adj">TD Adj: Persen (%)</option>
                  <option value="normal">Kontrak Normal</option>
                </select>
              </div>
            </div>

            {addMode === "no_play" && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddNpType("pure")}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      addNpType === "pure"
                        ? "border-slate-800 bg-slate-800 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    NP Murni (Tidak Dihitung / Exclude Papan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddNpType("artificial")}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      addNpType === "artificial"
                        ? "border-amber-700 bg-amber-700 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-amber-50"
                    }`}
                  >
                    NP + Skor Artifisial WBF (Law 12C2)
                  </button>
                </div>

                {addNpType === "pure" ? (
                  <p className="text-[11px] text-slate-600">
                    Papan dicatat sebagai <strong>NO PLAY (NP)</strong> dan{" "}
                    <strong>tidak dihitung ke jumlah papan &amp; Max MP</strong>{" "}
                    kedua pasangan. Top papan otomatis menyesuaikan jumlah meja yang
                    bermain (<strong>Top {addAdjBoardTop}</strong>, Neuberg OFF).
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Preset Law 12C2:
                      </span>
                      {[
                        [50, 50, "Ave/Ave"],
                        [40, 40, "Ave-/Ave-"],
                        [60, 40, "Ave+/Ave-"],
                        [40, 60, "Ave-/Ave+"],
                        [50, 40, "Ave/Ave-"],
                        [40, 50, "Ave-/Ave"],
                        [0, 0, "0/0"],
                      ].map(([nsP, ewP, lbl]) => (
                        <button
                          key={`${nsP}-${ewP}`}
                          type="button"
                          onClick={() => {
                            setAddPctNs(String(nsP));
                            setAddPctEw(String(ewP));
                          }}
                          className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                        >
                          {nsP}%/{ewP}% ({lbl})
                        </button>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase">
                          NS (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          value={addPctNs}
                          onChange={(e) => setAddPctNs(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase">
                          EW (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          value={addPctEw}
                          onChange={(e) => setAddPctEw(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase">
                          Konversi MP (Top {addAdjBoardTop})
                        </label>
                        <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-900">
                          NS{" "}
                          {(
                            ((Number(addPctNs) || 0) / 100) *
                            addAdjBoardTop
                          ).toFixed(2)}{" "}
                          • EW{" "}
                          {(
                            ((Number(addPctEw) || 0) / 100) *
                            addAdjBoardTop
                          ).toFixed(2)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {addMode === "pct_adj" && (
              <div className="grid gap-3 rounded-xl border border-amber-200 bg-white p-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase">
                    Persentase NS (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={addPctNs}
                    onChange={(e) => setAddPctNs(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase">
                    Persentase EW (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={addPctEw}
                    onChange={(e) => setAddPctEw(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                    required
                  />
                </div>
              </div>
            )}

            {addMode === "normal" && (
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase">
                    Kontrak &amp; Hasil
                  </label>
                  <input
                    type="text"
                    value={addContract}
                    onChange={(e) => setAddContract(e.target.value)}
                    placeholder="4S=, 3NT+1, PASS"
                    className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase">
                    Declarer
                  </label>
                  <select
                    value={addDeclarer}
                    onChange={(e) => setAddDeclarer(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                  >
                    <option value="N">N</option>
                    <option value="S">S</option>
                    <option value="E">E</option>
                    <option value="W">W</option>
                    <option value="">—</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase">
                    Lead (Opsional)
                  </label>
                  <input
                    type="text"
                    value={addLead}
                    onChange={(e) => setAddLead(e.target.value)}
                    placeholder="HK, S2"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            {addMode !== "normal" && (
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={addEntireRound}
                  onChange={(e) => setAddEntireRound(e.target.checked)}
                  className="h-3.5 w-3.5 accent-indigo-700"
                />
                Terapkan ke semua {event.boards_per_round} papan pada ronde ini
                sekaligus (mis. 1 ronde penuh tidak dimainkan / WO)
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                disabled={addBusy}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={addBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {addBusy ? "Menyimpan..." : "Simpan Baris & Hitung Ulang MP"}
              </button>
            </div>
          </form>
        )}

        {editError && (
          <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{editError}</span>
          </div>
        )}

        {selectedBoardRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada hasil meja masuk pada Board {selectedBoardNo} (Sesi{" "}
            {selectedDayNo}).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2">Pasangan (NS vs EW)</th>
                  <th className="px-3 py-2">Kontrak</th>
                  <th className="px-2 py-2 text-center">By</th>
                  <th className="px-2 py-2 text-center">Lead</th>
                  <th className="px-3 py-2 text-right">NS Score</th>
                  <th className="px-3 py-2 text-right">MP NS / EW</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedBoardRows.map((row) => {
                  const ns = pairById.get(row.ns_pair_id);
                  const ew = pairById.get(row.ew_pair_id);
                  const dispNs =
                    selectedDayNo >= 3 && ns?.rr2_pair_no
                      ? ns.rr2_pair_no
                      : row.ns_pair_no;
                  const dispEw =
                    selectedDayNo >= 3 && ew?.rr2_pair_no
                      ? ew.rr2_pair_no
                      : row.ew_pair_no;
                  const isEditing = editingId === row.id;

                  return (
                    <React.Fragment key={row.id}>
                      <tr
                        className={
                          isEditing ? "bg-indigo-50/70" : "hover:bg-slate-50"
                        }
                      >
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#16447a]">
                            NS #{dispNs}{" "}
                            <span className="font-normal text-slate-700">
                              {ns ? `${ns.player1} / ${ns.player2}` : ""}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            EW #{dispEw}{" "}
                            {ew ? `${ew.player1} / ${ew.player2}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-slate-900">
                          {isPureNoPlayContract(row.contract) ? (
                            <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                              NO PLAY (NP)
                            </span>
                          ) : /^NP\s+/i.test(row.contract) ? (
                            <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">
                              {row.contract}
                            </span>
                          ) : (
                            row.contract
                          )}
                        </td>
                        <td className="px-2 py-2 text-center font-mono font-bold text-slate-700">
                          {row.declarer || "—"}
                        </td>
                        <td className="px-2 py-2 text-center font-mono text-slate-600">
                          {row.lead_card || "—"}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                            isPureNoPlayContract(row.contract)
                              ? "text-slate-400"
                              : row.ns_score > 0
                                ? "text-emerald-700"
                                : row.ns_score < 0
                                  ? "text-rose-700"
                                  : "text-slate-600"
                          }`}
                        >
                          {isPureNoPlayContract(row.contract)
                            ? "—"
                            : row.ns_score > 0
                              ? `+${row.ns_score}`
                              : row.ns_score}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-800 tabular-nums">
                          {isPureNoPlayContract(row.contract) ? (
                            <span className="text-[11px] font-semibold text-slate-500">
                              NP (Exclude)
                            </span>
                          ) : (
                            `${row.mp_ns} / ${row.mp_ew}`
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingId(null)
                                  : startEditRow(row)
                              }
                              disabled={editBusy}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                            >
                              {isEditing ? (
                                <>
                                  <X className="h-3 w-3" />
                                  Tutup
                                </>
                              ) : (
                                <>
                                  <Edit3 className="h-3 w-3" />
                                  Edit Skor
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row)}
                              disabled={editBusy}
                              className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                              title="Hapus hasil meja ini"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isEditing && (
                        <tr className="bg-amber-50/60">
                          <td colSpan={7} className="px-4 py-3">
                            <form
                              onSubmit={handleSaveEditedRow}
                              className="space-y-3"
                            >
                              {/* 5-Mode Selector: Normal | No Play | TD Adj Persen | TD Adj MP Fix | Arrow Switch */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mr-1 text-[10px] font-bold text-slate-600 uppercase">
                                  Mode Edit:
                                </span>
                                {(
                                  [
                                    { id: "normal", label: "Skor Kontrak Normal" },
                                    { id: "no_play", label: "No Play (NP)" },
                                    { id: "pct_adj", label: "TD Adj: Persen (%) / Penalti" },
                                    { id: "mp_fix", label: "TD Adj: MP Fix" },
                                    {
                                      id: "arrow_switch",
                                      label: "Arrow Switch (Tukar NS ↔ EW)",
                                    },
                                  ] as const
                                ).map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => {
                                      setEditMode(m.id);
                                      setEditError("");
                                      if (m.id === "mp_fix" && !/^(ADJ|PEN)/i.test(editContract)) {
                                        setEditContract("ADJ");
                                      }
                                    }}
                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                      editMode === m.id
                                        ? "border-indigo-700 bg-indigo-700 text-white"
                                        : "border-slate-300 bg-white text-slate-700 hover:bg-indigo-50"
                                    }`}
                                  >
                                    {m.label}
                                  </button>
                                ))}
                              </div>

                              {editMode === "normal" && (
                                <>
                                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Kontrak &amp; Hasil
                                      </label>
                                      <input
                                        type="text"
                                        value={editContract}
                                        onChange={(e) =>
                                          setEditContract(e.target.value)
                                        }
                                        placeholder="Contoh: 4S=, 3NT+1, 4Cx-2, PASS"
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                        required
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Declarer (By)
                                      </label>
                                      <select
                                        value={editDeclarer}
                                        onChange={(e) =>
                                          setEditDeclarer(e.target.value)
                                        }
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                      >
                                        <option value="N">N (North)</option>
                                        <option value="S">S (South)</option>
                                        <option value="E">E (East)</option>
                                        <option value="W">W (West)</option>
                                        <option value="">— (PASS / Adj)</option>
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Lead (Opsional)
                                      </label>
                                      <input
                                        type="text"
                                        value={editLead}
                                        onChange={(e) =>
                                          setEditLead(e.target.value)
                                        }
                                        placeholder="Misal: HK, S2"
                                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Hasil Hitung Otomatis (WBF)
                                      </label>
                                      <div className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs">
                                        {liveCalcPreview.valid ? (
                                          liveCalcPreview.adjusted ? (
                                            <span className="font-bold text-amber-800">
                                              Adj: {liveCalcPreview.adjusted.nsPct}%
                                              {" / "}
                                              {liveCalcPreview.adjusted.ewPct}%
                                            </span>
                                          ) : (
                                            <span
                                              className={`font-bold ${
                                                liveCalcPreview.nsScore > 0
                                                  ? "text-emerald-700"
                                                  : liveCalcPreview.nsScore < 0
                                                    ? "text-rose-700"
                                                    : "text-slate-700"
                                              }`}
                                            >
                                              NS:{" "}
                                              {liveCalcPreview.nsScore > 0
                                                ? `+${liveCalcPreview.nsScore}`
                                                : liveCalcPreview.nsScore}{" "}
                                              ({liveCalcPreview.normalizedContract})
                                            </span>
                                          )
                                        ) : (
                                          <span className="text-rose-600">
                                            Format kontrak belum valid
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-3 border-t border-amber-200/80 pt-2.5 text-[11px]">
                                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
                                      <input
                                        type="checkbox"
                                        checked={useManualScore}
                                        onChange={(e) =>
                                          setUseManualScore(e.target.checked)
                                        }
                                        className="h-3.5 w-3.5 accent-indigo-700"
                                      />
                                      Override NS Score Manual
                                    </label>
                                    {useManualScore && (
                                      <input
                                        type="number"
                                        step="10"
                                        value={editNsScore}
                                        onChange={(e) =>
                                          setEditNsScore(e.target.value)
                                        }
                                        className="w-24 rounded-lg border border-amber-400 bg-white px-2 py-1 font-mono text-xs font-bold"
                                        placeholder="+420 / -100"
                                      />
                                    )}
                                  </div>
                                </>
                              )}

                              {editMode === "no_play" && (
                                <div className="space-y-3 rounded-xl border border-slate-300 bg-white p-3.5 text-xs">
                                  <div>
                                    <div className="font-bold text-slate-900">
                                      TD Adjustment — Skema No Play (Papan Tidak Dimainkan)
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-slate-600">
                                      Pilih apakah papan dikecualikan murni dari jumlah papan kedua pasangan (
                                      <strong>NP Murni</strong>) atau diberikan{" "}
                                      <strong>Skor Artifisial WBF Law 12C2</strong>. Top papan otomatis menyesuaikan
                                      jumlah meja yang bermain (<strong>Top {previewAdjBoardTop}</strong>, Neuberg OFF).
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setNoPlayType("pure")}
                                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                        noPlayType === "pure"
                                          ? "border-slate-800 bg-slate-800 text-white"
                                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                      }`}
                                    >
                                      NP Murni (Exclude Papan / Rata-rata Sendiri)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setNoPlayType("artificial")}
                                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                        noPlayType === "artificial"
                                          ? "border-amber-700 bg-amber-700 text-white"
                                          : "border-slate-300 bg-white text-slate-700 hover:bg-amber-50"
                                      }`}
                                    >
                                      NP + Skor Artifisial WBF (Law 12C2)
                                    </button>
                                  </div>

                                  {noPlayType === "pure" ? (
                                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                                      Tersimpan sebagai <strong>NO PLAY (NP)</strong>. Jumlah papan dimainkan (
                                      <code className="font-mono">boards_played</code>) &amp;{" "}
                                      <code className="font-mono">Max MP</code> pasangan NS &amp; EW berkurang 1 papan
                                      sehingga persentase akhir mereka dihitung murni dari papan yang benar-benar
                                      dimainkan.
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                                          Preset Law 12C2:
                                        </span>
                                        {[
                                          [50, 50, "Ave/Ave"],
                                          [40, 40, "Ave-/Ave-"],
                                          [60, 40, "Ave+/Ave-"],
                                          [40, 60, "Ave-/Ave+"],
                                          [50, 40, "Ave/Ave-"],
                                          [40, 50, "Ave-/Ave"],
                                          [0, 0, "0/0"],
                                        ].map(([nsP, ewP, lbl]) => (
                                          <button
                                            key={`${nsP}-${ewP}`}
                                            type="button"
                                            onClick={() => {
                                              setEditPctNs(String(nsP));
                                              setEditPctEw(String(ewP));
                                            }}
                                            className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                                          >
                                            {nsP}%/{ewP}% ({lbl})
                                          </button>
                                        ))}
                                      </div>

                                      <div className="grid gap-3 sm:grid-cols-3">
                                        <div>
                                          <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                            Persentase NS (%)
                                          </label>
                                          <input
                                            type="number"
                                            step="0.01"
                                            min={0}
                                            max={100}
                                            value={editPctNs}
                                            onChange={(e) => setEditPctNs(e.target.value)}
                                            className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                            required
                                          />
                                        </div>
                                        <div>
                                          <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                            Persentase EW (%)
                                          </label>
                                          <input
                                            type="number"
                                            step="0.01"
                                            min={0}
                                            max={100}
                                            value={editPctEw}
                                            onChange={(e) => setEditPctEw(e.target.value)}
                                            className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                            required
                                          />
                                        </div>
                                        <div>
                                          <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                            Konversi Otomatis (Top {previewAdjBoardTop})
                                          </label>
                                          <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-900">
                                            NS{" "}
                                            {(
                                              ((Number(editPctNs) || 0) / 100) *
                                              previewAdjBoardTop
                                            ).toFixed(2)}{" "}
                                            MP • EW{" "}
                                            {(
                                              ((Number(editPctEw) || 0) / 100) *
                                              previewAdjBoardTop
                                            ).toFixed(2)}{" "}
                                            MP
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  <div className="border-t border-slate-200 pt-2.5 text-[11px]">
                                    <label className="flex cursor-pointer items-start gap-2 font-semibold text-slate-800">
                                      <input
                                        type="checkbox"
                                        checked={applyNoPlayEntireRound}
                                        onChange={(e) =>
                                          setApplyNoPlayEntireRound(e.target.checked)
                                        }
                                        className="mt-0.5 h-3.5 w-3.5 accent-indigo-700"
                                      />
                                      <span>
                                        Terapkan No Play ke <strong>semua papan</strong>{" "}
                                        pertemuan pasangan ini pada ronde ini sekaligus
                                        <span className="block font-normal text-slate-500">
                                          Centang jika kedua pasangan tidak memainkan seluruh ronde ini (WO / mundur).
                                        </span>
                                      </span>
                                    </label>
                                  </div>
                                </div>
                              )}

                              {editMode === "pct_adj" && (
                                <div className="space-y-2.5 rounded-xl border border-amber-200 bg-white p-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[10px] font-bold text-slate-500 uppercase">
                                      Preset Cepat TD:
                                    </span>
                                    {[
                                      [40, 40],
                                      [50, 50],
                                      [60, 40],
                                      [40, 60],
                                      [60, 50],
                                      [50, 40],
                                      [40, 50],
                                    ].map(([nsP, ewP]) => (
                                      <button
                                        key={`${nsP}-${ewP}`}
                                        type="button"
                                        onClick={() => {
                                          setEditPctNs(String(nsP));
                                          setEditPctEw(String(ewP));
                                        }}
                                        className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                                      >
                                        {nsP}% / {ewP}%
                                      </button>
                                    ))}
                                  </div>

                                  <div className="grid gap-3 sm:grid-cols-3">
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Persentase NS (%)
                                      </label>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        max={100}
                                        value={editPctNs}
                                        onChange={(e) =>
                                          setEditPctNs(e.target.value)
                                        }
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                        required
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Persentase EW (%)
                                      </label>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        max={100}
                                        value={editPctEw}
                                        onChange={(e) =>
                                          setEditPctEw(e.target.value)
                                        }
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                        required
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Konversi Otomatis (Top {previewAdjBoardTop})
                                      </label>
                                      <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-900">
                                        NS{" "}
                                        {(
                                          ((Number(editPctNs) || 0) / 100) *
                                          previewAdjBoardTop
                                        ).toFixed(2)}{" "}
                                        MP • EW{" "}
                                        {(
                                          ((Number(editPctEw) || 0) / 100) *
                                          previewAdjBoardTop
                                        ).toFixed(2)}{" "}
                                        MP
                                      </div>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    Skema <strong>Simple MP (Jeff Smith)</strong>: Top
                                    papan tetap <strong>Top {previewAdjBoardTop}</strong>{" "}
                                    dan setiap meja lain yang bermain mendapat{" "}
                                    <strong>+1 MP</strong> terhadap meja adjustment ini.
                                  </p>
                                </div>
                              )}

                              {editMode === "mp_fix" && (
                                <div className="space-y-2.5 rounded-xl border border-amber-200 bg-white p-3">
                                  <div className="grid gap-3 sm:grid-cols-4">
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Label Keterangan
                                      </label>
                                      <input
                                        type="text"
                                        value={editContract}
                                        onChange={(e) =>
                                          setEditContract(e.target.value)
                                        }
                                        placeholder="ADJ / PEN"
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        MP Fix NS (Top {previewAdjBoardTop})
                                      </label>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        max={previewAdjBoardTop}
                                        value={editMpNs}
                                        onChange={(e) =>
                                          setEditMpNs(e.target.value)
                                        }
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                        required
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        MP Fix EW (Top {previewAdjBoardTop})
                                      </label>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        max={previewAdjBoardTop}
                                        value={editMpEw}
                                        onChange={(e) =>
                                          setEditMpEw(e.target.value)
                                        }
                                        className="mt-1 w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                                        required
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Setara Persentase
                                      </label>
                                      <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-900">
                                        NS{" "}
                                        {previewAdjBoardTop > 0
                                          ? (
                                              ((Number(editMpNs) || 0) /
                                                previewAdjBoardTop) *
                                              100
                                            ).toFixed(1)
                                          : "0.0"}
                                        % • EW{" "}
                                        {previewAdjBoardTop > 0
                                          ? (
                                              ((Number(editMpEw) || 0) /
                                                previewAdjBoardTop) *
                                              100
                                            ).toFixed(1)
                                          : "0.0"}
                                        %
                                      </div>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    Mendukung angka desimal seperti{" "}
                                    <code className="font-mono">3.2</code> /{" "}
                                    <code className="font-mono">3.2</code> MP
                                    (40%/40% dari Top 8). Meja lain pada papan ini
                                    otomatis dihitung dengan skema Simple MP (+1 MP per meja Adj).
                                  </p>
                                </div>
                              )}

                              {editMode === "arrow_switch" && (
                                <div className="space-y-3 rounded-xl border border-indigo-200 bg-white p-3.5 text-xs">
                                  <div>
                                    <div className="font-bold text-indigo-950">
                                      Arrow Switch — Pemain Duduk Tertukar (NS ↔ EW)
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-slate-600">
                                      Menukar posisi pasangan NS dan EW sehingga pasangan yang
                                      sebenarnya memegang kartu NS menerima skor &amp; MP NS,
                                      dan pasangan yang memegang kartu EW menerima skor &amp; MP EW.
                                    </p>
                                  </div>

                                  <div className="grid gap-2 sm:grid-cols-2">
                                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                                      <div className="text-[10px] font-bold text-slate-500 uppercase">
                                        Sebelum (Saat Ini)
                                      </div>
                                      <div className="mt-1 font-semibold text-[#16447a]">
                                        NS #{dispNs}{" "}
                                        <span className="font-normal text-slate-700">
                                          {ns ? `${ns.player1} / ${ns.player2}` : ""}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-600">
                                        EW #{dispEw}{" "}
                                        {ew ? `${ew.player1} / ${ew.player2}` : ""}
                                      </div>
                                    </div>

                                    <div className="rounded-lg border border-emerald-300 bg-emerald-50/70 px-3 py-2">
                                      <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                        Sesudah Arrow Switch
                                      </div>
                                      <div className="mt-1 font-semibold text-emerald-900">
                                        NS #{dispEw}{" "}
                                        <span className="font-normal text-slate-800">
                                          {ew ? `${ew.player1} / ${ew.player2}` : ""}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-700">
                                        EW #{dispNs}{" "}
                                        {ns ? `${ns.player1} / ${ns.player2}` : ""}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-1.5 border-t border-slate-200 pt-2.5 text-[11px]">
                                    <label className="flex cursor-pointer items-start gap-2 font-semibold text-slate-800">
                                      <input
                                        type="checkbox"
                                        checked={swapEntireRound}
                                        onChange={(e) =>
                                          setSwapEntireRound(e.target.checked)
                                        }
                                        className="mt-0.5 h-3.5 w-3.5 accent-indigo-700"
                                      />
                                      <span>
                                        Terapkan ke <strong>semua papan</strong>{" "}
                                        pertemuan pasangan ini pada ronde ini sekaligus
                                        <span className="block font-normal text-slate-500">
                                          Centang jika kedua pasangan duduk tertukar
                                          sepanjang ronde (bukan hanya 1 papan ini).
                                        </span>
                                      </span>
                                    </label>

                                    <label className="flex cursor-pointer items-start gap-2 font-semibold text-slate-800">
                                      <input
                                        type="checkbox"
                                        checked={flipDeclarerCompass}
                                        onChange={(e) =>
                                          setFlipDeclarerCompass(e.target.checked)
                                        }
                                        className="mt-0.5 h-3.5 w-3.5 accent-indigo-700"
                                      />
                                      <span>
                                        Sekaligus putar arah Declarer (
                                        <code className="font-mono">
                                          N↔E, S↔W
                                        </code>
                                        ) &amp; hitung ulang skor sesuai arah baru
                                        <span className="block font-normal text-slate-500">
                                          Biarkan tidak dicentang jika input Declarer di
                                          Bridgemate sudah mengikuti arah kartu/papan
                                          (kasus Arrow Switch normal).
                                        </span>
                                      </span>
                                    </label>
                                  </div>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  disabled={editBusy}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  Batal
                                </button>
                                <button
                                  type="submit"
                                  disabled={editBusy}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  <Save className="h-3.5 w-3.5" />
                                  {editBusy
                                    ? "Menyimpan..."
                                    : "Simpan & Hitung Ulang MP"}
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. ADMIN-ONLY READ-ONLY IMP RESCORING (CROSS-IMP & BUTLER IMP)
 * ========================================================================== */
function AdminImpRescoreSection({ data }: { data: EventDashboardData }) {
  const { event, pairs, rounds, boardResults, standings: mpStandings } = data;
  const [impMode, setImpMode] = useState<ImpScoringMode>("cross_imp");
  const [rrFilter, setRrFilter] = useState<"all" | 1 | 2>("all");
  const [onlyCompleted, setOnlyCompleted] = useState<boolean>(true);

  const roundByNo = useMemo(
    () => new Map(rounds.map((r) => [r.round_no, r])),
    [rounds]
  );

  const filteredBoardResults = useMemo(() => {
    if (!onlyCompleted) return boardResults;
    const completedIds = new Set(
      rounds.filter((r) => r.status === "completed").map((r) => r.id)
    );
    return boardResults.filter(
      (br) => br.round_id !== null && completedIds.has(br.round_id)
    );
  }, [boardResults, rounds, onlyCompleted]);

  const result = useMemo(
    () =>
      computeImpRescore({
        event,
        pairs,
        rounds,
        boardResults: filteredBoardResults,
        mpStandings,
        mode: impMode,
        rrFilter,
      }),
    [event, pairs, rounds, filteredBoardResults, mpStandings, impMode, rrFilter]
  );

  const isRr2Active = useMemo(
    () => rounds.some((r) => r.rr_number === 2 && r.status !== "scheduled"),
    [rounds]
  );

  const formatSigned = (val: number, decimals = 2) => {
    const fixed = val.toFixed(decimals);
    if (val > 0) return `+${fixed}`;
    return fixed;
  };

  const modeMeta: Record<
    ImpScoringMode,
    { title: string; subtitle: string; totalHeader: string }
  > = {
    cross_imp: {
      title: "Cross-IMP (Standar WBF / GABSI)",
      subtitle:
        "Membandingkan tiap meja 1-lawan-1 terhadap semua meja lain pada papan yang sama, lalu dirata-rata per pembanding (Σ IMP / (N−1)).",
      totalHeader: "Avg Cross-IMP",
    },
    butler_standard: {
      title: "Butler IMP (Standard Datum)",
      subtitle:
        "Datum = rata-rata skor NS seluruh meja (dibulatkan ke kelipatan 10 terdekat), lalu tiap meja dihitung diffToImp(skor − datum).",
      totalHeader: "Total Butler IMP",
    },
    butler_trimmed: {
      title: "Butler IMP (Trimmed Datum)",
      subtitle:
        "Datum = rata-rata skor NS setelah membuang 1 skor tertinggi & 1 skor terendah (jika ≥ 4 meja), dibulatkan ke kelipatan 10 terdekat.",
      totalHeader: "Total Butler IMP",
    },
  };

  const handleExportCsv = () => {
    const headers = [
      "Rank_IMP",
      "Rank_MP_Resmi",
      "Selisih_Rank",
      "Pair_RR1",
      "Pair_RR2",
      "Pasangan",
      "Boards",
      ...result.scoredRoundNos.map(
        (rNo) => roundByNo.get(rNo)?.label ?? `R${rNo}`
      ),
      "IMP_Per_Board",
      ...(impMode === "cross_imp" ? ["Raw_Cross_IMP"] : []),
      impMode === "cross_imp" ? "Avg_Cross_IMP" : "Total_Butler_IMP",
      "MP_Pct_Resmi",
    ];

    const rows = result.standings.map((s) => [
      s.isTied ? `${s.rank}=` : s.rank,
      s.mpRank ?? "",
      s.rankDiff !== null
        ? s.rankDiff > 0
          ? `+${s.rankDiff}`
          : s.rankDiff
        : "",
      s.pair.pair_no,
      s.pair.rr2_pair_no ?? s.pair.pair_no,
      `"${s.pair.player1} & ${s.pair.player2}"`,
      s.boardsPlayed,
      ...result.scoredRoundNos.map((rNo) =>
        s.roundImp[rNo] !== undefined ? s.roundImp[rNo].toFixed(2) : ""
      ),
      s.impPerBoard.toFixed(2),
      ...(impMode === "cross_imp" ? [s.rawCrossTotal.toFixed(0)] : []),
      s.totalImp.toFixed(2),
      s.mpPct !== null ? s.mpPct.toFixed(2) : "",
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `simulasi-${impMode}-${event.id}-${rrFilter === "all" ? "total" : `RR${rrFilter}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Control Banner */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
              <BarChart3 className="h-4 w-4 text-indigo-700" />
              <span>
                Simulasi Penskoran Ulang IMP — Khusus Panel Admin ({event.name})
              </span>
            </div>
            <p className="mt-1 text-[11px] text-indigo-900/80">
              Dihitung <strong>100% read-only</strong> dari data mentah Traveller
              di database — <strong>tidak mengubah</strong> skor resmi Matchpoints
              (MP%) maupun tampilan web publik.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={result.standings.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV ({impMode === "cross_imp" ? "Cross-IMP" : "Butler"})
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-indigo-200/80 pt-3">
          {/* IMP Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "cross_imp", label: "Cross-IMP (WBF)" },
                { id: "butler_standard", label: "Butler IMP (Standard Datum)" },
                { id: "butler_trimmed", label: "Butler IMP (Trimmed Datum)" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setImpMode(m.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  impMode === m.id
                    ? "border-indigo-700 bg-indigo-700 text-white shadow-2xs"
                    : "border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-100"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* RR & Completed Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-indigo-200 bg-white p-0.5 text-xs">
              {(
                [
                  { id: "all", label: "Semua (RR1+RR2)" },
                  { id: 1, label: "RR1 Saja" },
                  { id: 2, label: "RR2 Saja" },
                ] as const
              ).map((f) => (
                <button
                  key={String(f.id)}
                  type="button"
                  onClick={() => setRrFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 font-semibold ${
                    rrFilter === f.id
                      ? "bg-[#16447a] text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={onlyCompleted}
                onChange={(e) => setOnlyCompleted(e.target.checked)}
                className="h-3.5 w-3.5 accent-indigo-700"
              />
              Hanya ronde selesai
            </label>
          </div>
        </div>
      </div>

      {/* Main IMP Standings Comparison Table */}
      <div className="overflow-hidden rounded-2xl border border-[#c9d7e8] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d7e8] bg-[#e9f1fb] px-4 py-2.5">
          <div>
            <h3 className="text-sm font-bold text-[#102f54]">
              {modeMeta[impMode].title} — {event.name} (
              {result.scoredRoundNos.length} Ronde • {result.boardsScored} Papan)
            </h3>
            <p className="text-[11px] text-slate-600">
              {modeMeta[impMode].subtitle}
              {result.adjustedSkipped > 0
                ? ` (${result.adjustedSkipped} baris TD Adjustment dikecualikan dari pembanding IMP.)`
                : ""}
            </p>
          </div>
          <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#16447a]">
            Kuota Lolos: Top {event.qualify_count}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#b9cde4] bg-[#16447a] text-[11px] font-bold text-white uppercase">
                <th className="w-14 px-2.5 py-2.5 text-center">Rank</th>
                <th className="w-24 px-2 py-2.5 text-center">vs MP Resmi</th>
                <th className="w-16 px-2 py-2.5 text-center">Pair</th>
                <th className="min-w-48 px-3 py-2.5">Pasangan</th>
                <th className="w-12 px-2 py-2.5 text-center">Bds</th>
                {result.scoredRoundNos.map((rNo) => (
                  <th
                    key={rNo}
                    className="px-2 py-2.5 text-center font-mono whitespace-nowrap"
                    title={roundByNo.get(rNo)?.label ?? `R${rNo}`}
                  >
                    R{rNo}
                  </th>
                ))}
                <th className="w-20 px-2.5 py-2.5 text-right whitespace-nowrap">
                  IMP/Bd
                </th>
                {impMode === "cross_imp" && (
                  <th className="w-24 px-2.5 py-2.5 text-right whitespace-nowrap">
                    Raw Cross
                  </th>
                )}
                <th className="w-28 bg-[#0f335d] px-3 py-2.5 text-right whitespace-nowrap">
                  {modeMeta[impMode].totalHeader}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {result.standings.map((row, idx) => {
                const isQual =
                  event.qualify_count > 0 && row.rank <= event.qualify_count;
                const rowBg = isQual
                  ? idx % 2 === 0
                    ? "bg-[#f2f8ff]"
                    : "bg-[#eaf3fe]"
                  : idx % 2 === 0
                    ? "bg-white"
                    : "bg-slate-50/70";
                const activePairNo =
                  (rrFilter === 2 || (rrFilter === "all" && isRr2Active)) &&
                  row.pair.rr2_pair_no
                    ? row.pair.rr2_pair_no
                    : row.pair.pair_no;
                return (
                  <tr key={row.pair.id} className={rowBg}>
                    <td className="px-2.5 py-2.5 text-center font-mono font-bold tabular-nums">
                      <span
                        className={`inline-flex min-w-7 items-center justify-center rounded px-1.5 py-0.5 text-xs ${
                          row.rank === 1
                            ? "bg-amber-400 text-amber-950"
                            : row.rank === 2
                              ? "bg-slate-300 text-slate-900"
                              : row.rank === 3
                                ? "bg-orange-300 text-orange-950"
                                : "text-slate-800"
                        }`}
                      >
                        {row.rank}
                        {row.isTied ? "=" : ""}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono text-[11px] tabular-nums whitespace-nowrap">
                      {row.mpRank !== null ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="text-slate-600">MP #{row.mpRank}</span>
                          {row.rankDiff !== null && row.rankDiff !== 0 && (
                            <span
                              className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                                row.rankDiff > 0
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              {row.rankDiff > 0
                                ? `+${row.rankDiff}`
                                : row.rankDiff}
                            </span>
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <span className="inline-flex min-w-7 items-center justify-center rounded border border-[#c9d7e8] bg-white px-1.5 py-0.5 font-mono text-xs font-bold text-[#16447a]">
                        #{activePairNo}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">
                        {row.pair.player1} &amp; {row.pair.player2}
                      </div>
                      {row.mpPct !== null && (
                        <div className="font-mono text-[10px] text-slate-500">
                          MP Resmi: {row.mpPct.toFixed(2)}%
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono text-slate-600 tabular-nums">
                      {row.boardsPlayed}
                    </td>
                    {result.scoredRoundNos.map((rNo) => {
                      const v = row.roundImp[rNo];
                      return (
                        <td
                          key={rNo}
                          className={`px-2 py-2.5 text-center font-mono tabular-nums whitespace-nowrap ${
                            v === undefined
                              ? "text-slate-300"
                              : v > 0
                                ? "font-semibold text-emerald-700"
                                : v < 0
                                  ? "text-rose-600"
                                  : "text-slate-600"
                          }`}
                        >
                          {v !== undefined
                            ? formatSigned(v, impMode === "cross_imp" ? 1 : 0)
                            : "—"}
                        </td>
                      );
                    })}
                    <td
                      className={`px-2.5 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        row.impPerBoard > 0
                          ? "text-emerald-700"
                          : row.impPerBoard < 0
                            ? "text-rose-600"
                            : "text-slate-600"
                      }`}
                    >
                      {formatSigned(row.impPerBoard, 2)}
                    </td>
                    {impMode === "cross_imp" && (
                      <td
                        className={`px-2.5 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          row.rawCrossTotal > 0
                            ? "text-emerald-700"
                            : row.rawCrossTotal < 0
                              ? "text-rose-600"
                              : "text-slate-700"
                        }`}
                      >
                        {formatSigned(row.rawCrossTotal, 0)}
                      </td>
                    )}
                    <td
                      className={`bg-[#eaf2fc]/60 px-3 py-2.5 text-right font-mono text-sm font-extrabold tabular-nums whitespace-nowrap ${
                        row.totalImp > 0
                          ? "text-emerald-800"
                          : row.totalImp < 0
                            ? "text-rose-700"
                            : "text-[#102f54]"
                      }`}
                    >
                      {formatSigned(
                        row.totalImp,
                        impMode === "cross_imp" ? 2 : 0
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
