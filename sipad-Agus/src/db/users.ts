import { count, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, nama = '') {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email,
          lastLoginAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const totalUsersResult = await db.select({ value: count() }).from(users);
    const isFirstUser = Number(totalUsersResult[0]?.value ?? 0) === 0;

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        nama: nama || email.split('@')[0] || 'Pengguna',
        jabatan: isFirstUser ? 'Administrator Sistem' : 'Peninjau Anggaran',
        role: isFirstUser ? 'admin' : 'viewer',
        aktif: true,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          lastLoginAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Gagal memproses data pengguna pada database.', { cause: error });
  }
}

export async function listAllUsers() {
  try {
    return await db.select().from(users).orderBy(desc(users.createdAt));
  } catch (error) {
    console.error('Failed to list users:', error);
    throw new Error('Gagal memuat daftar pengguna.', { cause: error });
  }
}

export async function updateUserById(
  id: number,
  data: { role?: string; aktif?: boolean; nama?: string; jabatan?: string },
) {
  try {
    const updates: Partial<typeof users.$inferInsert> = {};
    if (data.role !== undefined) updates.role = data.role;
    if (data.aktif !== undefined) updates.aktif = data.aktif;
    if (data.nama !== undefined) updates.nama = data.nama;
    if (data.jabatan !== undefined) updates.jabatan = data.jabatan;

    const result = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update user:', error);
    throw new Error('Gagal memperbarui data pengguna.', { cause: error });
  }
}
