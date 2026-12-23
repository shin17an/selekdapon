import type { EventId } from "./types";

export interface BoardSessionDef {
  dayNo: number;
  shortLabel: string;
  label: string;
  dayName: string;
  roundStart: number;
  roundEnd: number;
  roundOffset: number; // roundStart - 1
  expectedBoards: number;
}

export const EVENT_SESSIONS: Record<EventId, BoardSessionDef[]> = {
  putra: [
    {
      dayNo: 1,
      shortLabel: "Sesi 1 (Jumat)",
      label: "Sesi 1 — Hari 1 Jumat (RR1-1 s/d RR1-7 • Papan 1–42)",
      dayName: "Jumat",
      roundStart: 1,
      roundEnd: 7,
      roundOffset: 0,
      expectedBoards: 42,
    },
    {
      dayNo: 2,
      shortLabel: "Sesi 2 (Sabtu Pagi)",
      label: "Sesi 2 — Hari 2 Sabtu Pagi (RR1-8 s/d RR1-11 • Papan 1–24)",
      dayName: "Sabtu",
      roundStart: 8,
      roundEnd: 11,
      roundOffset: 7,
      expectedBoards: 24,
    },
    {
      dayNo: 3,
      shortLabel: "Sesi 3 (Sabtu Siang)",
      label: "Sesi 3 — Hari 2 Sabtu Siang (RR2-1 s/d RR2-5 • Papan 1–30)",
      dayName: "Sabtu",
      roundStart: 12,
      roundEnd: 16,
      roundOffset: 11,
      expectedBoards: 30,
    },
    {
      dayNo: 4,
      shortLabel: "Sesi 4 (Minggu)",
      label: "Sesi 4 — Hari 3 Minggu (RR2-6 s/d RR2-11 • Papan 1–36)",
      dayName: "Minggu",
      roundStart: 17,
      roundEnd: 22,
      roundOffset: 16,
      expectedBoards: 36,
    },
  ],
  putri: [
    {
      dayNo: 1,
      shortLabel: "Sesi 1 (Jumat)",
      label: "Sesi 1 — Hari 1 Jumat (RR1-1 s/d RR1-6 • Papan 1–48)",
      dayName: "Jumat",
      roundStart: 1,
      roundEnd: 6,
      roundOffset: 0,
      expectedBoards: 48,
    },
    {
      dayNo: 2,
      shortLabel: "Sesi 2 (Sabtu Pagi)",
      label: "Sesi 2 — Hari 2 Sabtu Pagi (RR1-7 s/d RR1-9 • Papan 1–24)",
      dayName: "Sabtu",
      roundStart: 7,
      roundEnd: 9,
      roundOffset: 6,
      expectedBoards: 24,
    },
    {
      dayNo: 3,
      shortLabel: "Sesi 3 (Sabtu Siang)",
      label: "Sesi 3 — Hari 2 Sabtu Siang (RR2-1 s/d RR2-4 • Papan 1–32)",
      dayName: "Sabtu",
      roundStart: 10,
      roundEnd: 13,
      roundOffset: 9,
      expectedBoards: 32,
    },
    {
      dayNo: 4,
      shortLabel: "Sesi 4 (Minggu)",
      label: "Sesi 4 — Hari 3 Minggu (RR2-5 s/d RR2-9 • Papan 1–40)",
      dayName: "Minggu",
      roundStart: 14,
      roundEnd: 18,
      roundOffset: 13,
      expectedBoards: 40,
    },
  ],
  campuran: [
    {
      dayNo: 1,
      shortLabel: "Sesi 1 (Jumat)",
      label: "Sesi 1 — Hari 1 Jumat, 8 Jan 2027 (Jadwal Menyusul)",
      dayName: "Jumat",
      roundStart: 1,
      roundEnd: 6,
      roundOffset: 0,
      expectedBoards: 36,
    },
    {
      dayNo: 2,
      shortLabel: "Sesi 2 (Sabtu Pagi)",
      label: "Sesi 2 — Hari 2 Sabtu Pagi, 9 Jan 2027 (Jadwal Menyusul)",
      dayName: "Sabtu",
      roundStart: 7,
      roundEnd: 9,
      roundOffset: 6,
      expectedBoards: 18,
    },
    {
      dayNo: 3,
      shortLabel: "Sesi 3 (Sabtu Siang)",
      label: "Sesi 3 — Hari 2 Sabtu Siang, 9 Jan 2027 (Jadwal Menyusul)",
      dayName: "Sabtu",
      roundStart: 10,
      roundEnd: 13,
      roundOffset: 9,
      expectedBoards: 24,
    },
    {
      dayNo: 4,
      shortLabel: "Sesi 4 (Minggu)",
      label: "Sesi 4 — Hari 3 Minggu, 10 Jan 2027 (Jadwal Menyusul)",
      dayName: "Minggu",
      roundStart: 14,
      roundEnd: 18,
      roundOffset: 13,
      expectedBoards: 30,
    },
  ],
};

export function getSessionsForEvent(eventId: EventId): BoardSessionDef[] {
  return EVENT_SESSIONS[eventId] ?? EVENT_SESSIONS.putra;
}

export function getSessionByDayNo(
  eventId: EventId,
  dayNo: number
): BoardSessionDef {
  const list = getSessionsForEvent(eventId);
  return list.find((s) => s.dayNo === dayNo) ?? list[0];
}

export function getSessionForRoundNo(
  eventId: EventId,
  roundNo: number
): BoardSessionDef {
  const list = getSessionsForEvent(eventId);
  return (
    list.find((s) => roundNo >= s.roundStart && roundNo <= s.roundEnd) ??
    list[0]
  );
}

export function getRoundNoForSessionBoard(
  eventId: EventId,
  dayNo: number,
  boardNo: number,
  boardsPerRound: number
): number {
  const sess = getSessionByDayNo(eventId, dayNo);
  const localRound = Math.floor((boardNo - 1) / boardsPerRound) + 1;
  return sess.roundOffset + localRound;
}
