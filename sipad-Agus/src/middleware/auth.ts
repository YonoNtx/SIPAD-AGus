import type { Request, Response, NextFunction } from 'express';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { getSupabaseServerClient, isSupabaseServerConfigured } from '../lib/supabase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  nama: string;
  jabatan: string;
  role: string;
  aktif: boolean;
}

export interface AuthRequest extends Request {
  user?: SupabaseUser;
  dbUser?: DbUserRecord;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses ditolak: token autentikasi tidak ditemukan.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Akses ditolak: token autentikasi kosong.' });
    return;
  }

  if (!isSupabaseServerConfigured()) {
    res.status(503).json({
      error:
        'Konfigurasi Supabase server belum lengkap. Isi SUPABASE_URL dan SUPABASE_ANON_KEY di file .env.',
    });
    return;
  }

  try {
    const supabaseServer = getSupabaseServerClient();
    const { data, error } = await supabaseServer.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Token tidak valid atau sesi telah berakhir.' });
      return;
    }

    const user = data.user;
    req.user = user;
    const displayName =
      typeof user.user_metadata?.nama === 'string' && user.user_metadata.nama.trim()
        ? user.user_metadata.nama.trim()
        : typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
          ? user.user_metadata.full_name.trim()
          : '';

    const dbUser = await getOrCreateUser(user.id, user.email ?? '', displayName);
    if (!dbUser.aktif) {
      res.status(403).json({ error: 'Akun Anda dinonaktifkan oleh administrator.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying Supabase access token:', error);
    res.status(500).json({ error: 'Gagal memverifikasi sesi pengguna di server.' });
  }
};

export const requireRole = (allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser || !allowedRoles.includes(req.dbUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
};
