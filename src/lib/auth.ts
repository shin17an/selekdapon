import crypto from "crypto";
import { cookies } from "next/headers";
import { getAdminSupabase } from "./db";

export const ADMIN_COOKIE_NAME = "pon_bridge_admin";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const PIN_SETTING_KEY = "admin_pin_hash";

function getSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    "pon-bridge-scorer-fallback-secret-set-env-in-prod"
  );
}

export function getAdminPin(): string {
  return (process.env.ADMIN_PIN || "pon2k26").trim();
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
  const expected = signToken(`${role}.${expStr}`);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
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

export function verifyEnvPin(inputPin: string): boolean {
  const expected = getAdminPin();
  const a = Buffer.from(inputPin.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function verifyAdminPinAsync(inputPin: string): Promise<boolean> {
  try {
    const supabase = await getAdminSupabase();
    const { data } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", PIN_SETTING_KEY)
      .maybeSingle();

    if (data?.value) {
      return verifyHashedPin(inputPin, String(data.value));
    }
  } catch (err) {
    console.warn("Fallback to ADMIN_PIN env check:", err);
  }
  return verifyEnvPin(inputPin);
}

export async function updateAdminPin(newPin: string): Promise<void> {
  const trimmed = newPin.trim();
  if (trimmed.length < 4) {
    throw new Error("Password / PIN baru minimal 4 karakter.");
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
