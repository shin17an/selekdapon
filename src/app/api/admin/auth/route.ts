import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  isAdminAuthenticated,
  verifyAdminPinAsync,
} from "@/lib/auth";

// Sliding-window brute-force limiter per client IP (max 5 failed attempts / 15 minutes)
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const failedAttempts = new Map<string, number[]>();

function getClientIp(request: NextRequest): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

function getRecentFailures(ip: string, now: number): number[] {
  const list = (failedAttempts.get(ip) ?? []).filter((ts) => now - ts < WINDOW_MS);
  if (list.length === 0) failedAttempts.delete(ip);
  else failedAttempts.set(ip, list);
  return list;
}

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  return NextResponse.json({ authenticated });
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const now = Date.now();
  const recent = getRecentFailures(ip, now);

  if (recent.length >= MAX_FAILS) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(
          retryAfterSec / 60
        )} menit.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      }
    );
  }

  try {
    const body = (await request.json()) as { pin?: string };
    const pin = String(body.pin ?? "");
    const valid = await verifyAdminPinAsync(pin);
    if (!valid) {
      recent.push(now);
      failedAttempts.set(ip, recent);
      // Small delay to slow down automated guessing
      await new Promise((r) => setTimeout(r, 350));
      return NextResponse.json(
        { error: "Password / PIN Scorer salah." },
        { status: 401 }
      );
    }

    failedAttempts.delete(ip);
    const token = createAdminSessionToken();
    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Payload tidak valid",
      },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
