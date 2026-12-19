import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { appSettings } from './schema.ts';

export async function getOrCreateSettings() {
  try {
    const existing = await db.select().from(appSettings).limit(1);
    if (existing.length > 0) {
      return existing[0];
    }
    const inserted = await db
      .insert(appSettings)
      .values({
        namaPemda: 'Pemerintah Daerah',
        tahunAnggaranAktif: 2026,
        kepalaBpkad: '',
        nipKepala: '',
        lokasiPenandatangan: '',
        batchSizeImport: 500,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to get or create app settings:', error);
    throw new Error('Gagal memuat pengaturan aplikasi.', { cause: error });
  }
}

export async function updateAppSettings(data: {
  namaPemda: string;
  tahunAnggaranAktif: number;
  kepalaBpkad: string;
  nipKepala: string;
  lokasiPenandatangan: string;
  batchSizeImport: number;
}) {
  try {
    const current = await getOrCreateSettings();
    const updated = await db
      .update(appSettings)
      .set({
        namaPemda: data.namaPemda,
        tahunAnggaranAktif: data.tahunAnggaranAktif,
        kepalaBpkad: data.kepalaBpkad,
        nipKepala: data.nipKepala,
        lokasiPenandatangan: data.lokasiPenandatangan,
        batchSizeImport: data.batchSizeImport,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, current.id))
      .returning();
    return updated[0];
  } catch (error) {
    console.error('Failed to update app settings:', error);
    throw new Error('Gagal menyimpan pengaturan aplikasi.', { cause: error });
  }
}
