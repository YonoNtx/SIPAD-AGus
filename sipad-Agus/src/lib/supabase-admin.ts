import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function getSupabaseServerConfig() {
  const url = (process.env['SUPABASE_URL'] || process.env['VITE_SUPABASE_URL'] || '').trim();
  const key = (
    process.env['SUPABASE_SERVICE_ROLE_KEY'] ||
    process.env['SUPABASE_ANON_KEY'] ||
    process.env['VITE_SUPABASE_ANON_KEY'] ||
    ''
  ).trim();
  return { url, key };
}

export function isSupabaseServerConfigured(): boolean {
  const { url, key } = getSupabaseServerConfig();
  return Boolean(url && key);
}

export function getSupabaseServerClient(): SupabaseClient {
  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) {
    throw new Error(
      'Konfigurasi Supabase server belum lengkap. Isi SUPABASE_URL dan SUPABASE_ANON_KEY (atau SUPABASE_SERVICE_ROLE_KEY) di file .env.',
    );
  }
  const configKey = `${url}::${key}`;
  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedConfigKey = configKey;
  }
  return cachedClient;
}
