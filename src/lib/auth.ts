import crypto from "crypto";
import { cookies } from "next/headers";
import { getAdminSupabase } from "./db";

export const ADMIN_COOKIE_NAME = "pon_bridge_admin";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const PIN_SETTING_KEY = "admin_pin_hash";

function getSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  // Never fall back to a public literal string in source code.
  // Derive deterministically from server-only credentials if SESSION_SECRET is unset.
  const adminPw = process.env.SUPABASE_ADMIN_PASSWORD || "";
  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  if (adminPw && sbUrl) {
    return crypto
      .createHash("sha256")
      .update(`pon-session-key::${sbUrl}::${adminPw}`)
      .digest("hex");
  }
  throw new Error(
    "SESSION_SECRET belum dikonfigurasi pada environment variables server."
  );
}

function getEnvAdminPin(): string {
  return (process.env.ADMIN_PIN || "").trim();
}

function signToken(payload: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("hex");
}

export function createAdminSessionToken(): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `admin.${exp}`;
  const sig = signToken(payload);
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [role, expStr, sig] = parts;
  if (role !== "admin") return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  try {
    const expected = signToken(`${role}.${expStr}`);
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

export function hashAdminPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin.trim(), salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyHashedPin(inputPin: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(inputPin.trim(), salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPin(inputPin: string): boolean {
  const expected = getEnvAdminPin();
  if (!expected) return false;
  const a = Buffer.from(inputPin.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verify admin password against Supabase scrypt hash (app_settings).
 * Fails CLOSED if Supabase is unreachable when credentials exist, and only falls back
 * to ADMIN_PIN env var if no DB password hash has been stored yet.
 */
export async function verifyAdminPinAsync(inputPin: string): Promise<boolean> {
  const cleaned = inputPin.trim();
  if (!cleaned) return false;

  const hasSupabaseAdminCreds = Boolean(
    process.env.SUPABASE_ADMIN_EMAIL && process.env.SUPABASE_ADMIN_PASSWORD
  );

  if (!hasSupabaseAdminCreds) {
    if (!getEnvAdminPin()) {
      throw new Error(
        "Konfigurasi server belum lengkap: tambahkan SUPABASE_ADMIN_EMAIL, SUPABASE_ADMIN_PASSWORD, dan SESSION_SECRET di Vercel Environment Variables lalu Redeploy."
      );
    }
    return verifyEnvPin(cleaned);
  }

  const supabase = await getAdminSupabase();
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", PIN_SETTING_KEY)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memverifikasi password di database: ${error.message}`);
  }
  if (data?.value) {
    return verifyHashedPin(cleaned, String(data.value));
  }

  return verifyEnvPin(cleaned);
}

export async function updateAdminPin(newPin: string): Promise<void> {
  const trimmed = newPin.trim();
  if (trimmed.length < 6) {
    throw new Error("Password Admin baru minimal 6 karakter.");
  }
  const hashed = hashAdminPin(trimmed);
  const supabase = await getAdminSupabase();
  const { error } = await supabase.from("app_settings").upsert(
    {
      key: PIN_SETTING_KEY,
      value: hashed,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );
  if (error) {
    throw new Error(`Gagal menyimpan password admin: ${error.message}`);
  }
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}
