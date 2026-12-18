import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY wajib diset."
    );
  }
  return { url, key };
}

/**
 * Stateless public Supabase client for read-only tournament queries (RLS SELECT).
 */
export function getPublicSupabase(): SupabaseClient {
  const { url, key } = getSupabaseEnv();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminExpiresAt = 0;

/**
 * Authenticated server-only Supabase admin client (passes RLS app_metadata.role = 'admin').
 * Always verify `isAdminAuthenticated()` before calling this helper.
 */
export async function getAdminSupabase(): Promise<SupabaseClient> {
  const now = Date.now();
  if (cachedAdminClient && now < cachedAdminExpiresAt - 60_000) {
    return cachedAdminClient;
  }

  const { url, key } = getSupabaseEnv();
  const email = process.env.SUPABASE_ADMIN_EMAIL;
  const password = process.env.SUPABASE_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "SUPABASE_ADMIN_EMAIL dan SUPABASE_ADMIN_PASSWORD belum dikonfigurasi."
    );
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session) {
    throw new Error(
      `Gagal autentikasi admin Supabase: ${error?.message ?? "no session"}`
    );
  }

  cachedAdminClient = client;
  cachedAdminExpiresAt = (data.session.expires_at ?? Math.floor(now / 1000) + 3000) * 1000;
  return client;
}

export function toNum(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function toNullableNum(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}
