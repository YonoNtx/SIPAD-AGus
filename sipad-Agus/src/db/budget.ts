import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db } from './index.ts';
import { anggaranBelanja, importBatches, realisasiAnggaran } from './schema.ts';
import type { BudgetFilters, BudgetRowInput } from '../types/budget.ts';

function buildFilterWhere(filters: BudgetFilters): SQL | undefined {
  const conditions: SQL[] = [];

  if (filters.tahunAnggaran && Number.isFinite(filters.tahunAnggaran)) {
    conditions.push(eq(anggaranBelanja.tahunAnggaran, filters.tahunAnggaran));
  }
  if (filters.kodePerangkatDaerah) {
    conditions.push(eq(anggaranBelanja.kodePerangkatDaerah, filters.kodePerangkatDaerah));
  }
  if (filters.kodeUnit) {
    conditions.push(eq(anggaranBelanja.kodeUnit, filters.kodeUnit));
  }
  if (filters.kodeUrusan) {
    conditions.push(eq(anggaranBelanja.kodeUrusan, filters.kodeUrusan));
  }
  if (filters.kodeBidangUrusan) {
    conditions.push(eq(anggaranBelanja.kodeBidangUrusan, filters.kodeBidangUrusan));
  }
  if (filters.kodeProgram) {
    conditions.push(eq(anggaranBelanja.kodeProgram, filters.kodeProgram));
  }
  if (filters.kodeKegiatan) {
    conditions.push(eq(anggaranBelanja.kodeKegiatan, filters.kodeKegiatan));
  }
  if (filters.kodeSubKegiatan) {
    conditions.push(eq(anggaranBelanja.kodeSubKegiatan, filters.kodeSubKegiatan));
  }
  if (filters.kodeSumberDana) {
    conditions.push(eq(anggaranBelanja.kodeSumberDana, filters.kodeSumberDana));
  }
  if (filters.kodeAkun) {
    conditions.push(eq(anggaranBelanja.kodeAkun, filters.kodeAkun));
  }
  if (filters.paketKelompok) {
    conditions.push(eq(anggaranBelanja.paketKelompok, filters.paketKelompok));
  }
  if (filters.search && filters.search.trim().length > 0) {
    const cleaned = filters.search.trim().slice(0, 120).replace(/[\\%_]/g, '\\$&');
    const term = `%${cleaned}%`;
    const searchCond = or(
      ilike(anggaranBelanja.kodePerangkatDaerah, term),
      ilike(anggaranBelanja.perangkatDaerah, term),
      ilike(anggaranBelanja.unit, term),
      ilike(anggaranBelanja.kodeProgram, term),
      ilike(anggaranBelanja.program, term),
      ilike(anggaranBelanja.kodeKegiatan, term),
      ilike(anggaranBelanja.kegiatan, term),
      ilike(anggaranBelanja.kodeSubKegiatan, term),
      ilike(anggaranBelanja.subKegiatan, term),
      ilike(anggaranBelanja.kodeAkun, term),
      ilike(anggaranBelanja.akun, term),
      ilike(anggaranBelanja.sumberDana, term),
      ilike(anggaranBelanja.paketKelompok, term),
      ilike(anggaranBelanja.namaPaketKelompok, term),
    );
    if (searchCond) conditions.push(searchCond);
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function createImportBatchRecord(params: {
  namaFile: string;
  namaSheet: string;
  tahunAnggaran: number;
  ukuranFile: number;
  totalBarisDibaca: number;
  jumlahValid: number;
  jumlahBermasalah: number;
  catatan: string;
  importedByUserId: number;
  importedByEmail: string;
}) {
  try {
    const inserted = await db
      .insert(importBatches)
      .values({
        namaFile: params.namaFile,
        namaSheet: params.namaSheet,
        tahunAnggaran: params.tahunAnggaran,
        ukuranFile: params.ukuranFile,
        totalBarisDibaca: params.totalBarisDibaca,
        jumlahValid: params.jumlahValid,
        jumlahBermasalah: params.jumlahBermasalah,
        totalAnggaran: '0',
        catatan: params.catatan,
        importedByUserId: params.importedByUserId,
        importedByEmail: params.importedByEmail,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to create import batch:', error);
    throw new Error('Gagal membuat catatan batch impor.', { cause: error });
  }
}

export async function insertBudgetRowsChunk(
  batchId: string,
  tahunAnggaran: number,
  rows: BudgetRowInput[],
) {
  try {
    if (rows.length === 0) return { insertedCount: 0 };

    const values = rows.map((r) => ({
      batchId,
      tahunAnggaran,
      noUrut: r.noUrut,
      kodePerangkatDaerah: r.kodePerangkatDaerah,
      perangkatDaerah: r.perangkatDaerah,
      kodeUnit: r.kodeUnit,
      unit: r.unit,
      kodeUrusan: r.kodeUrusan,
      urusan: r.urusan,
      kodeBidangUrusan: r.kodeBidangUrusan,
      bidangUrusan: r.bidangUrusan,
      kodeProgram: r.kodeProgram,
      program: r.program,
      kodeKegiatan: r.kodeKegiatan,
      kegiatan: r.kegiatan,
      kodeSubKegiatan: r.kodeSubKegiatan,
      subKegiatan: r.subKegiatan,
      kodeSumberDana: r.kodeSumberDana,
      sumberDana: r.sumberDana,
      kodeAkun: r.kodeAkun,
      akun: r.akun,
      paketKelompok: r.paketKelompok,
      namaPaketKelompok: r.namaPaketKelompok,
      jumlah: r.jumlah,
    }));

    await db.insert(anggaranBelanja).values(values);
    return { insertedCount: values.length };
  } catch (error) {
    console.error('Failed to insert budget rows chunk:', error);
    throw new Error('Gagal menyimpan batch baris anggaran ke database.', { cause: error });
  }
}

export async function finalizeImportBatchRecord(batchId: string) {
  try {
    const sumResult = await db
      .select({
        total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        rowCount: sql<number>`COUNT(*)::int`,
      })
      .from(anggaranBelanja)
      .where(eq(anggaranBelanja.batchId, batchId));

    const totalAnggaran = sumResult[0]?.total ?? '0';
    const jumlahValid = sumResult[0]?.rowCount ?? 0;

    const updated = await db
      .update(importBatches)
      .set({ totalAnggaran, jumlahValid })
      .where(eq(importBatches.id, batchId))
      .returning();

    return updated[0] ?? null;
  } catch (error) {
    console.error('Failed to finalize import batch:', error);
    throw new Error('Gagal menyelesaikan perhitungan total batch impor.', { cause: error });
  }
}

export async function listImportBatches() {
  try {
    return await db
      .select()
      .from(importBatches)
      .orderBy(desc(importBatches.importedAt));
  } catch (error) {
    console.error('Failed to list import batches:', error);
    throw new Error('Gagal memuat riwayat impor Excel.', { cause: error });
  }
}

export async function getImportBatchById(batchId: string) {
  try {
    const rows = await db
      .select()
      .from(importBatches)
      .where(eq(importBatches.id, batchId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to get import batch by id:', error);
    throw new Error('Gagal memeriksa identitas batch impor.', { cause: error });
  }
}

export async function deleteImportBatchById(batchId: string) {
  try {
    const deleted = await db
      .delete(importBatches)
      .where(eq(importBatches.id, batchId))
      .returning();
    return deleted[0] ?? null;
  } catch (error) {
    console.error('Failed to delete import batch:', error);
    throw new Error('Gagal menghapus batch impor.', { cause: error });
  }
}

export async function getFilterOptions(filters: BudgetFilters) {
  try {
    // Tahun selalu diambil seluruhnya dari DB agar user bisa berpindah tahun
    const yearsPromise = db
      .selectDistinct({ tahun: anggaranBelanja.tahunAnggaran })
      .from(anggaranBelanja)
      .orderBy(desc(anggaranBelanja.tahunAnggaran));

    const yearWhere = filters.tahunAnggaran
      ? eq(anggaranBelanja.tahunAnggaran, filters.tahunAnggaran)
      : undefined;

    const opdWhere = buildFilterWhere({ tahunAnggaran: filters.tahunAnggaran });
    const unitWhere = buildFilterWhere({
      tahunAnggaran: filters.tahunAnggaran,
      kodePerangkatDaerah: filters.kodePerangkatDaerah,
    });
    const urusanWhere = yearWhere;
    const bidangWhere = buildFilterWhere({
      tahunAnggaran: filters.tahunAnggaran,
      kodeUrusan: filters.kodeUrusan,
    });
    const programWhere = buildFilterWhere({
      tahunAnggaran: filters.tahunAnggaran,
      kodePerangkatDaerah: filters.kodePerangkatDaerah,
      kodeUnit: filters.kodeUnit,
      kodeUrusan: filters.kodeUrusan,
      kodeBidangUrusan: filters.kodeBidangUrusan,
    });
    const kegiatanWhere = buildFilterWhere({
      tahunAnggaran: filters.tahunAnggaran,
      kodePerangkatDaerah: filters.kodePerangkatDaerah,
      kodeUnit: filters.kodeUnit,
      kodeProgram: filters.kodeProgram,
    });
    const subKegiatanWhere = buildFilterWhere({
      tahunAnggaran: filters.tahunAnggaran,
      kodePerangkatDaerah: filters.kodePerangkatDaerah,
      kodeProgram: filters.kodeProgram,
      kodeKegiatan: filters.kodeKegiatan,
    });

    const [
      years,
      perangkatDaerahRows,
      unitRows,
      urusanRows,
      bidangRows,
      programRows,
      kegiatanRows,
      subKegiatanRows,
      sumberDanaRows,
      akunRows,
      paketRows,
    ] = await Promise.all([
      yearsPromise,
      db
        .selectDistinct({
          value: anggaranBelanja.kodePerangkatDaerah,
          label: anggaranBelanja.perangkatDaerah,
        })
        .from(anggaranBelanja)
        .where(opdWhere)
        .orderBy(asc(anggaranBelanja.kodePerangkatDaerah)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeUnit,
          label: anggaranBelanja.unit,
        })
        .from(anggaranBelanja)
        .where(unitWhere)
        .orderBy(asc(anggaranBelanja.kodeUnit)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeUrusan,
          label: anggaranBelanja.urusan,
        })
        .from(anggaranBelanja)
        .where(urusanWhere)
        .orderBy(asc(anggaranBelanja.kodeUrusan)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeBidangUrusan,
          label: anggaranBelanja.bidangUrusan,
        })
        .from(anggaranBelanja)
        .where(bidangWhere)
        .orderBy(asc(anggaranBelanja.kodeBidangUrusan)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeProgram,
          label: anggaranBelanja.program,
        })
        .from(anggaranBelanja)
        .where(programWhere)
        .orderBy(asc(anggaranBelanja.kodeProgram)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeKegiatan,
          label: anggaranBelanja.kegiatan,
        })
        .from(anggaranBelanja)
        .where(kegiatanWhere)
        .orderBy(asc(anggaranBelanja.kodeKegiatan)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeSubKegiatan,
          label: anggaranBelanja.subKegiatan,
        })
        .from(anggaranBelanja)
        .where(subKegiatanWhere)
        .orderBy(asc(anggaranBelanja.kodeSubKegiatan)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeSumberDana,
          label: anggaranBelanja.sumberDana,
        })
        .from(anggaranBelanja)
        .where(opdWhere)
        .orderBy(asc(anggaranBelanja.kodeSumberDana)),
      db
        .selectDistinct({
          value: anggaranBelanja.kodeAkun,
          label: anggaranBelanja.akun,
        })
        .from(anggaranBelanja)
        .where(opdWhere)
        .orderBy(asc(anggaranBelanja.kodeAkun)),
      db
        .selectDistinct({
          value: anggaranBelanja.paketKelompok,
          label: anggaranBelanja.paketKelompok,
        })
        .from(anggaranBelanja)
        .where(opdWhere)
        .orderBy(asc(anggaranBelanja.paketKelompok)),
    ]);

    return {
      tahunAnggaran: years.map((y) => y.tahun),
      perangkatDaerah: perangkatDaerahRows,
      unit: unitRows,
      urusan: urusanRows,
      bidangUrusan: bidangRows,
      program: programRows,
      kegiatan: kegiatanRows,
      subKegiatan: subKegiatanRows,
      sumberDana: sumberDanaRows,
      akun: akunRows,
      paketKelompok: paketRows,
    };
  } catch (error) {
    console.error('Failed to get filter options:', error);
    throw new Error('Gagal memuat opsi filter anggaran.', { cause: error });
  }
}

export async function getDashboardSummary(filters: BudgetFilters) {
  try {
    const whereClause = buildFilterWhere(filters);

    const [statsResult, byOpd, byProgram, bySumberDana, byPaketKelompok, top10Paket] =
      await Promise.all([
        db
          .select({
            totalAnggaran: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
            jumlahPerangkatDaerah: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodePerangkatDaerah})::int`,
            jumlahUnit: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeUnit})::int`,
            jumlahProgram: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeProgram})::int`,
            jumlahKegiatan: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeKegiatan})::int`,
            jumlahSubKegiatan: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::int`,
            jumlahPaketKelompokUnik: sql<number>`COUNT(DISTINCT (${anggaranBelanja.paketKelompok} || '::' || ${anggaranBelanja.namaPaketKelompok}))::int`,
            jumlahRekening: sql<number>`COUNT(*)::int`,
          })
          .from(anggaranBelanja)
          .where(whereClause),

        db
          .select({
            kode: anggaranBelanja.kodePerangkatDaerah,
            nama: anggaranBelanja.perangkatDaerah,
            total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
            count: sql<number>`COUNT(*)::int`,
          })
          .from(anggaranBelanja)
          .where(whereClause)
          .groupBy(anggaranBelanja.kodePerangkatDaerah, anggaranBelanja.perangkatDaerah)
          .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
          .limit(12),

        db
          .select({
            kode: anggaranBelanja.kodeProgram,
            nama: anggaranBelanja.program,
            total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
            count: sql<number>`COUNT(*)::int`,
          })
          .from(anggaranBelanja)
          .where(whereClause)
          .groupBy(anggaranBelanja.kodeProgram, anggaranBelanja.program)
          .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
          .limit(12),

        db
          .select({
            kode: anggaranBelanja.kodeSumberDana,
            nama: anggaranBelanja.sumberDana,
            total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
            count: sql<number>`COUNT(*)::int`,
          })
          .from(anggaranBelanja)
          .where(whereClause)
          .groupBy(anggaranBelanja.kodeSumberDana, anggaranBelanja.sumberDana)
          .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
          .limit(10),

        db
          .select({
            nama: anggaranBelanja.paketKelompok,
            total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
            count: sql<number>`COUNT(*)::int`,
          })
          .from(anggaranBelanja)
          .where(whereClause)
          .groupBy(anggaranBelanja.paketKelompok)
          .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
          .limit(10),

        db
          .select({
            nama: anggaranBelanja.namaPaketKelompok,
            kategori: anggaranBelanja.paketKelompok,
            opd: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
            total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
            count: sql<number>`COUNT(*)::int`,
          })
          .from(anggaranBelanja)
          .where(whereClause)
          .groupBy(anggaranBelanja.namaPaketKelompok, anggaranBelanja.paketKelompok)
          .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
          .limit(10),
      ]);

    const s = statsResult[0];

    return {
      stats: {
        totalAnggaran: Number(s?.totalAnggaran ?? 0),
        jumlahPerangkatDaerah: s?.jumlahPerangkatDaerah ?? 0,
        jumlahUnit: s?.jumlahUnit ?? 0,
        jumlahProgram: s?.jumlahProgram ?? 0,
        jumlahKegiatan: s?.jumlahKegiatan ?? 0,
        jumlahSubKegiatan: s?.jumlahSubKegiatan ?? 0,
        jumlahPaketKelompokUnik: s?.jumlahPaketKelompokUnik ?? 0,
        jumlahRekening: s?.jumlahRekening ?? 0,
      },
      charts: {
        byPerangkatDaerah: byOpd.map((r) => ({ ...r, total: Number(r.total) })),
        byProgram: byProgram.map((r) => ({ ...r, total: Number(r.total) })),
        bySumberDana: bySumberDana.map((r) => ({ ...r, total: Number(r.total) })),
        byPaketKelompok: byPaketKelompok.map((r) => ({ ...r, total: Number(r.total) })),
        top10Paket: top10Paket.map((r) => ({ ...r, total: Number(r.total) })),
      },
    };
  } catch (error) {
    console.error('Failed to get dashboard summary:', error);
    throw new Error('Gagal menghitung ringkasan dashboard anggaran.', { cause: error });
  }
}

export async function queryBudgetRows(params: {
  filters: BudgetFilters;
  page: number;
  pageSize: number;
  sortBy: string;
  sortDir: 'asc' | 'desc';
}) {
  try {
    const whereClause = buildFilterWhere(params.filters);
    const offset = (params.page - 1) * params.pageSize;

    const sortColumnMap = {
      noUrut: anggaranBelanja.noUrut,
      kodePerangkatDaerah: anggaranBelanja.kodePerangkatDaerah,
      perangkatDaerah: anggaranBelanja.perangkatDaerah,
      kodeProgram: anggaranBelanja.kodeProgram,
      program: anggaranBelanja.program,
      kodeKegiatan: anggaranBelanja.kodeKegiatan,
      kodeSubKegiatan: anggaranBelanja.kodeSubKegiatan,
      kodeSumberDana: anggaranBelanja.kodeSumberDana,
      kodeAkun: anggaranBelanja.kodeAkun,
      akun: anggaranBelanja.akun,
      paketKelompok: anggaranBelanja.paketKelompok,
      namaPaketKelompok: anggaranBelanja.namaPaketKelompok,
      jumlah: anggaranBelanja.jumlah,
      createdAt: anggaranBelanja.createdAt,
    } as const;

    const sortCol =
      sortColumnMap[params.sortBy as keyof typeof sortColumnMap] ?? anggaranBelanja.noUrut;
    const orderExpr = params.sortDir === 'desc' ? desc(sortCol) : asc(sortCol);

    const [totalsResult, rows] = await Promise.all([
      db
        .select({
          totalRows: sql<number>`COUNT(*)::int`,
          totalJumlah: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause),
      db
        .select({
          id: anggaranBelanja.id,
          batchId: anggaranBelanja.batchId,
          tahunAnggaran: anggaranBelanja.tahunAnggaran,
          noUrut: anggaranBelanja.noUrut,
          kodePerangkatDaerah: anggaranBelanja.kodePerangkatDaerah,
          perangkatDaerah: anggaranBelanja.perangkatDaerah,
          kodeUnit: anggaranBelanja.kodeUnit,
          unit: anggaranBelanja.unit,
          kodeUrusan: anggaranBelanja.kodeUrusan,
          urusan: anggaranBelanja.urusan,
          kodeBidangUrusan: anggaranBelanja.kodeBidangUrusan,
          bidangUrusan: anggaranBelanja.bidangUrusan,
          kodeProgram: anggaranBelanja.kodeProgram,
          program: anggaranBelanja.program,
          kodeKegiatan: anggaranBelanja.kodeKegiatan,
          kegiatan: anggaranBelanja.kegiatan,
          kodeSubKegiatan: anggaranBelanja.kodeSubKegiatan,
          subKegiatan: anggaranBelanja.subKegiatan,
          kodeSumberDana: anggaranBelanja.kodeSumberDana,
          sumberDana: anggaranBelanja.sumberDana,
          kodeAkun: anggaranBelanja.kodeAkun,
          akun: anggaranBelanja.akun,
          paketKelompok: anggaranBelanja.paketKelompok,
          namaPaketKelompok: anggaranBelanja.namaPaketKelompok,
          jumlah: anggaranBelanja.jumlah,
          createdAt: anggaranBelanja.createdAt,
          namaFile: importBatches.namaFile,
          importedByEmail: importBatches.importedByEmail,
          importedAt: importBatches.importedAt,
        })
        .from(anggaranBelanja)
        .leftJoin(importBatches, eq(anggaranBelanja.batchId, importBatches.id))
        .where(whereClause)
        .orderBy(orderExpr, asc(anggaranBelanja.id))
        .limit(params.pageSize)
        .offset(offset),
    ]);

    return {
      rows,
      totalRows: totalsResult[0]?.totalRows ?? 0,
      totalJumlah: Number(totalsResult[0]?.totalJumlah ?? 0),
    };
  } catch (error) {
    console.error('Failed to query budget rows:', error);
    throw new Error('Gagal memuat data rekening belanja.', { cause: error });
  }
}

export type RecapDimension =
  | 'perangkat_daerah'
  | 'unit'
  | 'urusan'
  | 'bidang_urusan'
  | 'program'
  | 'kegiatan'
  | 'sub_kegiatan'
  | 'sumber_dana'
  | 'akun'
  | 'paket_kelompok'
  | 'nama_paket_kelompok';

export async function getRecapByDimension(
  dimension: RecapDimension,
  filters: BudgetFilters,
  extra?: { page?: number; pageSize?: number; sortDir?: 'asc' | 'desc' },
) {
  try {
    const whereClause = buildFilterWhere(filters);
    const page = extra?.page ?? 1;
    const pageSize = extra?.pageSize ?? 50;
    const offset = (page - 1) * pageSize;

    const overallTotalRes = await db
      .select({
        totalAnggaran: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
      })
      .from(anggaranBelanja)
      .where(whereClause);
    const grandTotal = Number(overallTotalRes[0]?.totalAnggaran ?? 0);

    const getColumns = () => {
      switch (dimension) {
        case 'perangkat_daerah':
          return {
            kode: anggaranBelanja.kodePerangkatDaerah,
            nama: anggaranBelanja.perangkatDaerah,
            extra1: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeUnit})::text`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeProgram})::text`,
          };
        case 'unit':
          return {
            kode: anggaranBelanja.kodeUnit,
            nama: anggaranBelanja.unit,
            extra1: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::text`,
          };
        case 'urusan':
          return {
            kode: anggaranBelanja.kodeUrusan,
            nama: anggaranBelanja.urusan,
            extra1: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeBidangUrusan})::text`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeProgram})::text`,
          };
        case 'bidang_urusan':
          return {
            kode: anggaranBelanja.kodeBidangUrusan,
            nama: anggaranBelanja.bidangUrusan,
            extra1: sql<string>`MIN(${anggaranBelanja.urusan})`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeProgram})::text`,
          };
        case 'program':
          return {
            kode: anggaranBelanja.kodeProgram,
            nama: anggaranBelanja.program,
            extra1: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeKegiatan})::text`,
          };
        case 'kegiatan':
          return {
            kode: anggaranBelanja.kodeKegiatan,
            nama: anggaranBelanja.kegiatan,
            extra1: sql<string>`MIN(${anggaranBelanja.program})`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::text`,
          };
        case 'sub_kegiatan':
          return {
            kode: anggaranBelanja.kodeSubKegiatan,
            nama: anggaranBelanja.subKegiatan,
            extra1: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
            extra2: sql<string>`MIN(${anggaranBelanja.kegiatan})`,
          };
        case 'sumber_dana':
          return {
            kode: anggaranBelanja.kodeSumberDana,
            nama: anggaranBelanja.sumberDana,
            extra1: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodePerangkatDaerah})::text`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::text`,
          };
        case 'akun':
          return {
            kode: anggaranBelanja.kodeAkun,
            nama: anggaranBelanja.akun,
            extra1: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodePerangkatDaerah})::text`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::text`,
          };
        case 'paket_kelompok':
          return {
            kode: anggaranBelanja.paketKelompok,
            nama: anggaranBelanja.paketKelompok,
            extra1: sql<string>`COUNT(DISTINCT ${anggaranBelanja.namaPaketKelompok})::text`,
            extra2: sql<string>`COUNT(DISTINCT ${anggaranBelanja.kodePerangkatDaerah})::text`,
          };
        case 'nama_paket_kelompok':
          return {
            kode: anggaranBelanja.paketKelompok,
            nama: anggaranBelanja.namaPaketKelompok,
            extra1: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
            extra2: sql<string>`MIN(${anggaranBelanja.sumberDana})`,
          };
      }
    };

    const cols = getColumns();
    const orderByTotal =
      extra?.sortDir === 'asc'
        ? asc(sql`SUM(${anggaranBelanja.jumlah})`)
        : desc(sql`SUM(${anggaranBelanja.jumlah})`);

    const groupedQuery = db
      .select({
        kode: cols.kode,
        nama: cols.nama,
        extra1: cols.extra1,
        extra2: cols.extra2,
        jumlahRekening: sql<number>`COUNT(*)::int`,
        total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
      })
      .from(anggaranBelanja)
      .where(whereClause)
      .groupBy(cols.kode, cols.nama)
      .orderBy(orderByTotal);

    const allGroups = await groupedQuery;
    const totalGroups = allGroups.length;
    const paged = allGroups.slice(offset, offset + pageSize).map((item) => {
      const totalNum = Number(item.total);
      return {
        ...item,
        total: totalNum,
        persentase: grandTotal > 0 ? (totalNum / grandTotal) * 100 : 0,
      };
    });

    return {
      items: paged,
      totalGroups,
      grandTotal,
    };
  } catch (error) {
    console.error('Failed to compute recap:', error);
    throw new Error('Gagal menyusun rekapitulasi anggaran.', { cause: error });
  }
}

export async function getOpdUnitBreakdown(filters: BudgetFilters) {
  try {
    const whereClause = buildFilterWhere(filters);
    const [opds, units] = await Promise.all([
      db
        .select({
          kodePerangkatDaerah: anggaranBelanja.kodePerangkatDaerah,
          perangkatDaerah: anggaranBelanja.perangkatDaerah,
          jumlahUnit: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeUnit})::int`,
          jumlahProgram: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeProgram})::int`,
          jumlahKegiatan: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeKegiatan})::int`,
          jumlahSubKegiatan: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::int`,
          jumlahPaket: sql<number>`COUNT(DISTINCT ${anggaranBelanja.namaPaketKelompok})::int`,
          jumlahRekening: sql<number>`COUNT(*)::int`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(anggaranBelanja.kodePerangkatDaerah, anggaranBelanja.perangkatDaerah)
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`)),

      db
        .select({
          kodePerangkatDaerah: anggaranBelanja.kodePerangkatDaerah,
          kodeUnit: anggaranBelanja.kodeUnit,
          unit: anggaranBelanja.unit,
          jumlahProgram: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeProgram})::int`,
          jumlahSubKegiatan: sql<number>`COUNT(DISTINCT ${anggaranBelanja.kodeSubKegiatan})::int`,
          jumlahRekening: sql<number>`COUNT(*)::int`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(
          anggaranBelanja.kodePerangkatDaerah,
          anggaranBelanja.kodeUnit,
          anggaranBelanja.unit,
        )
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`)),
    ]);

    const grandTotal = opds.reduce((acc, r) => acc + Number(r.total), 0);

    return {
      grandTotal,
      items: opds.map((opd) => {
        const totalNum = Number(opd.total);
        return {
          ...opd,
          total: totalNum,
          persentase: grandTotal > 0 ? (totalNum / grandTotal) * 100 : 0,
          units: units
            .filter((u) => u.kodePerangkatDaerah === opd.kodePerangkatDaerah)
            .map((u) => ({
              ...u,
              total: Number(u.total),
              persentaseOpd: totalNum > 0 ? (Number(u.total) / totalNum) * 100 : 0,
            })),
        };
      }),
    };
  } catch (error) {
    console.error('Failed to load OPD unit breakdown:', error);
    throw new Error('Gagal memuat rekapitulasi perangkat daerah.', { cause: error });
  }
}

export async function getBudgetAnalysis(filters: BudgetFilters) {
  try {
    const whereClause = buildFilterWhere(filters);

    const [
      totalsRes,
      jenisBelanjaRes,
      top5OpdRes,
      top10PaketRes,
      zeroOrNegativeRes,
      duplicateCandidateRes,
      opdSumberDanaRes,
    ] = await Promise.all([
      db
        .select({
          totalAnggaran: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
          totalRekening: sql<number>`COUNT(*)::int`,
          avgRekening: sql<string>`COALESCE(AVG(${anggaranBelanja.jumlah}), 0)::text`,
          maxRekening: sql<string>`COALESCE(MAX(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause),

      // Klasifikasi berdasarkan awalan Kode Akun standar SIPD (5.1, 5.2, 5.3, 5.4)
      db
        .select({
          kelompokKode: sql<string>`CASE
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.1%' THEN '5.1 - Belanja Operasi'
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.2%' THEN '5.2 - Belanja Modal'
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.3%' THEN '5.3 - Belanja Tidak Terduga'
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.4%' THEN '5.4 - Belanja Transfer'
            ELSE 'Lainnya (' || COALESCE(NULLIF(SPLIT_PART(${anggaranBelanja.kodeAkun}, '.', 1), ''), '-') || ')'
          END`,
          jumlahRekening: sql<number>`COUNT(*)::int`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(sql`1`)
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`)),

      db
        .select({
          kode: anggaranBelanja.kodePerangkatDaerah,
          nama: anggaranBelanja.perangkatDaerah,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(anggaranBelanja.kodePerangkatDaerah, anggaranBelanja.perangkatDaerah)
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
        .limit(5),

      db
        .select({
          nama: anggaranBelanja.namaPaketKelompok,
          kategori: anggaranBelanja.paketKelompok,
          opd: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(anggaranBelanja.namaPaketKelompok, anggaranBelanja.paketKelompok)
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
        .limit(10),

      db
        .select({
          id: anggaranBelanja.id,
          noUrut: anggaranBelanja.noUrut,
          perangkatDaerah: anggaranBelanja.perangkatDaerah,
          subKegiatan: anggaranBelanja.subKegiatan,
          kodeAkun: anggaranBelanja.kodeAkun,
          namaPaketKelompok: anggaranBelanja.namaPaketKelompok,
          jumlah: anggaranBelanja.jumlah,
        })
        .from(anggaranBelanja)
        .where(
          whereClause
            ? and(whereClause, sql`${anggaranBelanja.jumlah} <= 0`)
            : sql`${anggaranBelanja.jumlah} <= 0`,
        )
        .limit(25),

      db
        .select({
          kodePerangkatDaerah: anggaranBelanja.kodePerangkatDaerah,
          perangkatDaerah: sql<string>`MIN(${anggaranBelanja.perangkatDaerah})`,
          kodeSubKegiatan: anggaranBelanja.kodeSubKegiatan,
          kodeAkun: anggaranBelanja.kodeAkun,
          namaPaketKelompok: anggaranBelanja.namaPaketKelompok,
          frekuensi: sql<number>`COUNT(*)::int`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(
          anggaranBelanja.kodePerangkatDaerah,
          anggaranBelanja.kodeSubKegiatan,
          anggaranBelanja.kodeAkun,
          anggaranBelanja.namaPaketKelompok,
        )
        .having(sql`COUNT(*) > 1`)
        .orderBy(desc(sql`COUNT(*)`))
        .limit(20),

      db
        .select({
          perangkatDaerah: anggaranBelanja.perangkatDaerah,
          sumberDana: anggaranBelanja.sumberDana,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(anggaranBelanja.perangkatDaerah, anggaranBelanja.sumberDana)
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`))
        .limit(25),
    ]);

    const grandTotal = Number(totalsRes[0]?.totalAnggaran ?? 0);
    const top5OpdTotal = top5OpdRes.reduce((s, r) => s + Number(r.total), 0);
    const top10PaketTotal = top10PaketRes.reduce((s, r) => s + Number(r.total), 0);

    return {
      ringkasan: {
        totalAnggaran: grandTotal,
        totalRekening: totalsRes[0]?.totalRekening ?? 0,
        rataRataPerRekening: Number(totalsRes[0]?.avgRekening ?? 0),
        nilaiRekeningTertinggi: Number(totalsRes[0]?.maxRekening ?? 0),
        konsentrasiTop5OpdPersen: grandTotal > 0 ? (top5OpdTotal / grandTotal) * 100 : 0,
        konsentrasiTop10PaketPersen: grandTotal > 0 ? (top10PaketTotal / grandTotal) * 100 : 0,
      },
      jenisBelanja: jenisBelanjaRes.map((r) => ({
        kategori: r.kelompokKode,
        jumlahRekening: r.jumlahRekening,
        total: Number(r.total),
        persentase: grandTotal > 0 ? (Number(r.total) / grandTotal) * 100 : 0,
      })),
      top5Opd: top5OpdRes.map((r) => ({
        ...r,
        total: Number(r.total),
        persentase: grandTotal > 0 ? (Number(r.total) / grandTotal) * 100 : 0,
      })),
      top10Paket: top10PaketRes.map((r) => ({
        ...r,
        total: Number(r.total),
        persentase: grandTotal > 0 ? (Number(r.total) / grandTotal) * 100 : 0,
      })),
      anomaliNolNegatif: zeroOrNegativeRes.map((r) => ({
        ...r,
        jumlah: Number(r.jumlah),
      })),
      indikasiDuplikat: duplicateCandidateRes.map((r) => ({
        ...r,
        total: Number(r.total),
      })),
      matriksSumberDana: opdSumberDanaRes.map((r) => ({
        ...r,
        total: Number(r.total),
      })),
    };
  } catch (error) {
    console.error('Failed to analyze budget:', error);
    throw new Error('Gagal melakukan analisis anggaran.', { cause: error });
  }
}

export async function getExportDetailRows(filters: BudgetFilters, limit = 15000) {
  try {
    const whereClause = buildFilterWhere(filters);
    return await db
      .select()
      .from(anggaranBelanja)
      .where(whereClause)
      .orderBy(asc(anggaranBelanja.kodePerangkatDaerah), asc(anggaranBelanja.noUrut))
      .limit(limit);
  } catch (error) {
    console.error('Failed to fetch export rows:', error);
    throw new Error('Gagal mengambil data untuk ekspor laporan.', { cause: error });
  }
}

export type ComparisonDimension =
  | 'perangkat_daerah'
  | 'program'
  | 'kegiatan'
  | 'sub_kegiatan'
  | 'sumber_dana'
  | 'akun'
  | 'paket_kelompok';

export async function getTwoYearComparisonAnalysis(params: {
  filters: Omit<BudgetFilters, 'tahunAnggaran'>;
  tahunDasar?: number;
  tahunPembanding?: number;
  dimension: ComparisonDimension;
}) {
  try {
    const baseWhere = buildFilterWhere(params.filters);

    const yearsRows = await db
      .selectDistinct({ tahun: anggaranBelanja.tahunAnggaran })
      .from(anggaranBelanja)
      .where(baseWhere)
      .orderBy(desc(anggaranBelanja.tahunAnggaran));

    const availableYears = yearsRows.map((r) => r.tahun);

    // Default: dua tahun anggaran terakhir yang tersedia di database (Tahun Pembanding = terbaru, Tahun Dasar = sebelumnya)
    const tahun2 =
      params.tahunPembanding && availableYears.includes(params.tahunPembanding)
        ? params.tahunPembanding
        : availableYears[0] ?? null;

    const tahun1 =
      params.tahunDasar && availableYears.includes(params.tahunDasar)
        ? params.tahunDasar
        : availableYears.find((y) => y !== tahun2) ?? null;

    if (!tahun2) {
      return {
        availableYears,
        tahun1: null,
        tahun2: null,
        tahunEstimasi: null,
        ringkasan: {
          totalTahun1: 0,
          totalTahun2: 0,
          rekeningTahun1: 0,
          rekeningTahun2: 0,
          selisihNominal: 0,
          pertumbuhanPersen: null as number | null,
          estimasiOtomatis: 0,
        },
        jenisBelanja: [],
        items: [],
      };
    }

    const getGroupExpr = () => {
      switch (params.dimension) {
        case 'perangkat_daerah':
          return {
            kode: anggaranBelanja.kodePerangkatDaerah,
            nama: anggaranBelanja.perangkatDaerah,
          };
        case 'program':
          return {
            kode: anggaranBelanja.kodeProgram,
            nama: anggaranBelanja.program,
          };
        case 'kegiatan':
          return {
            kode: anggaranBelanja.kodeKegiatan,
            nama: anggaranBelanja.kegiatan,
          };
        case 'sub_kegiatan':
          return {
            kode: anggaranBelanja.kodeSubKegiatan,
            nama: anggaranBelanja.subKegiatan,
          };
        case 'sumber_dana':
          return {
            kode: anggaranBelanja.kodeSumberDana,
            nama: anggaranBelanja.sumberDana,
          };
        case 'akun':
          return {
            kode: anggaranBelanja.kodeAkun,
            nama: anggaranBelanja.akun,
          };
        case 'paket_kelompok':
          return {
            kode: anggaranBelanja.paketKelompok,
            nama: anggaranBelanja.paketKelompok,
          };
      }
    };

    const groupExpr = getGroupExpr();
    const targetYears = tahun1 ? [tahun1, tahun2] : [tahun2];

    const whereWithYears = baseWhere
      ? and(
          baseWhere,
          tahun1
            ? or(
                eq(anggaranBelanja.tahunAnggaran, tahun1),
                eq(anggaranBelanja.tahunAnggaran, tahun2),
              )
            : eq(anggaranBelanja.tahunAnggaran, tahun2),
        )
      : tahun1
        ? or(
            eq(anggaranBelanja.tahunAnggaran, tahun1),
            eq(anggaranBelanja.tahunAnggaran, tahun2),
          )
        : eq(anggaranBelanja.tahunAnggaran, tahun2);

    const [totalsByYear, jenisRows, dimRows] = await Promise.all([
      db
        .select({
          tahun: anggaranBelanja.tahunAnggaran,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
          rekening: sql<number>`COUNT(*)::int`,
        })
        .from(anggaranBelanja)
        .where(whereWithYears)
        .groupBy(anggaranBelanja.tahunAnggaran),

      db
        .select({
          tahun: anggaranBelanja.tahunAnggaran,
          kategori: sql<string>`CASE
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.1%' THEN '5.1 - Belanja Operasi'
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.2%' THEN '5.2 - Belanja Modal'
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.3%' THEN '5.3 - Belanja Tidak Terduga'
            WHEN ${anggaranBelanja.kodeAkun} LIKE '5.4%' THEN '5.4 - Belanja Transfer'
            ELSE 'Lainnya'
          END`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereWithYears)
        .groupBy(anggaranBelanja.tahunAnggaran, sql`2`),

      db
        .select({
          tahun: anggaranBelanja.tahunAnggaran,
          kode: groupExpr.kode,
          nama: sql<string>`MAX(${groupExpr.nama})`,
          total: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
          rekening: sql<number>`COUNT(*)::int`,
        })
        .from(anggaranBelanja)
        .where(whereWithYears)
        .groupBy(anggaranBelanja.tahunAnggaran, groupExpr.kode),
    ]);

    const t1Row = totalsByYear.find((r) => r.tahun === tahun1);
    const t2Row = totalsByYear.find((r) => r.tahun === tahun2);

    const totalTahun1 = Number(t1Row?.total ?? 0);
    const totalTahun2 = Number(t2Row?.total ?? 0);
    const rekeningTahun1 = t1Row?.rekening ?? 0;
    const rekeningTahun2 = t2Row?.rekening ?? 0;
    const selisihNominal = tahun1 ? totalTahun2 - totalTahun1 : 0;
    const pertumbuhanPersen =
      tahun1 && totalTahun1 > 0 ? ((totalTahun2 - totalTahun1) / totalTahun1) * 100 : null;

    // Bangun perbandingan kategori jenis belanja
    const jenisMap = new Map<string, { kategori: string; totalTahun1: number; totalTahun2: number }>();
    for (const r of jenisRows) {
      if (!targetYears.includes(r.tahun)) continue;
      const entry = jenisMap.get(r.kategori) ?? {
        kategori: r.kategori,
        totalTahun1: 0,
        totalTahun2: 0,
      };
      if (r.tahun === tahun1) entry.totalTahun1 += Number(r.total);
      if (r.tahun === tahun2) entry.totalTahun2 += Number(r.total);
      jenisMap.set(r.kategori, entry);
    }

    const jenisBelanja = Array.from(jenisMap.values())
      .map((j) => {
        const selisih = tahun1 ? j.totalTahun2 - j.totalTahun1 : 0;
        const growth =
          tahun1 && j.totalTahun1 > 0 ? ((j.totalTahun2 - j.totalTahun1) / j.totalTahun1) * 100 : null;
        return {
          ...j,
          selisih,
          pertumbuhanPersen: growth,
        };
      })
      .sort((a, b) => b.totalTahun2 - a.totalTahun2);

    // Gabungkan data per dimensi lintas 2 tahun
    const itemMap = new Map<
      string,
      {
        kode: string;
        nama: string;
        totalTahun1: number;
        totalTahun2: number;
        rekeningTahun1: number;
        rekeningTahun2: number;
      }
    >();

    for (const r of dimRows) {
      const key = r.kode || r.nama;
      const entry = itemMap.get(key) ?? {
        kode: r.kode,
        nama: r.nama,
        totalTahun1: 0,
        totalTahun2: 0,
        rekeningTahun1: 0,
        rekeningTahun2: 0,
      };
      if (r.nama) entry.nama = r.nama;
      if (r.tahun === tahun1) {
        entry.totalTahun1 += Number(r.total);
        entry.rekeningTahun1 += r.rekening;
      }
      if (r.tahun === tahun2) {
        entry.totalTahun2 += Number(r.total);
        entry.rekeningTahun2 += r.rekening;
      }
      itemMap.set(key, entry);
    }

    const globalGrowthRate =
      pertumbuhanPersen !== null ? Math.max(-50, Math.min(100, pertumbuhanPersen)) / 100 : 0.05;

    const items = Array.from(itemMap.values())
      .map((it) => {
        const selisih = tahun1 ? it.totalTahun2 - it.totalTahun1 : 0;
        const growth =
          tahun1 && it.totalTahun1 > 0
            ? ((it.totalTahun2 - it.totalTahun1) / it.totalTahun1) * 100
            : null;

        let status: 'meningkat' | 'menurun' | 'tetap' | 'baru' | 'berhenti' | 'baseline' =
          'baseline';
        if (tahun1) {
          if (it.totalTahun1 === 0 && it.totalTahun2 > 0) status = 'baru';
          else if (it.totalTahun1 > 0 && it.totalTahun2 === 0) status = 'berhenti';
          else if (selisih > 0) status = 'meningkat';
          else if (selisih < 0) status = 'menurun';
          else status = 'tetap';
        }

        // Estimasi otomatis tahun berikutnya berbasis tren historis (dibatasi agar anomali ekstrem tidak mendistorsi)
        const effectiveRate =
          growth !== null ? Math.max(-50, Math.min(100, growth)) / 100 : globalGrowthRate;
        const estimasiYoY =
          it.totalTahun2 > 0 ? Math.max(0, it.totalTahun2 * (1 + effectiveRate)) : 0;

        return {
          ...it,
          selisih,
          pertumbuhanPersen: growth,
          status,
          estimasiYoY,
        };
      })
      .sort((a, b) => Math.max(b.totalTahun2, b.totalTahun1) - Math.max(a.totalTahun2, a.totalTahun1));

    const estimasiOtomatis = items.reduce((sum, it) => sum + it.estimasiYoY, 0);

    return {
      availableYears,
      tahun1,
      tahun2,
      tahunEstimasi: tahun2 + 1,
      ringkasan: {
        totalTahun1,
        totalTahun2,
        rekeningTahun1,
        rekeningTahun2,
        selisihNominal,
        pertumbuhanPersen,
        estimasiOtomatis,
      },
      jenisBelanja,
      items,
    };
  } catch (error) {
    console.error('Failed to compute 2-year comparison analysis:', error);
    throw new Error('Gagal menyusun analisis perbandingan anggaran 2 tahun.', { cause: error });
  }
}

export type RealisasiDimension =
  | 'perangkat_daerah'
  | 'program'
  | 'kegiatan'
  | 'sub_kegiatan'
  | 'sumber_dana'
  | 'akun'
  | 'nama_paket_kelompok';

export async function getRealisasiReport(params: {
  dimension: RealisasiDimension;
  filters: BudgetFilters;
  fallbackYear?: number;
}) {
  try {
    let targetYear = params.filters.tahunAnggaran;
    if (!targetYear) {
      const yearsRes = await db
        .selectDistinct({ tahun: anggaranBelanja.tahunAnggaran })
        .from(anggaranBelanja)
        .orderBy(desc(anggaranBelanja.tahunAnggaran))
        .limit(1);
      targetYear = yearsRes[0]?.tahun ?? params.fallbackYear ?? 2026;
    }

    const effectiveFilters: BudgetFilters = {
      ...params.filters,
      tahunAnggaran: targetYear,
    };
    const whereClause = buildFilterWhere(effectiveFilters);

    const getGroupCols = () => {
      switch (params.dimension) {
        case 'perangkat_daerah':
          return {
            kode: anggaranBelanja.kodePerangkatDaerah,
            nama: anggaranBelanja.perangkatDaerah,
          };
        case 'program':
          return {
            kode: anggaranBelanja.kodeProgram,
            nama: anggaranBelanja.program,
          };
        case 'kegiatan':
          return {
            kode: anggaranBelanja.kodeKegiatan,
            nama: anggaranBelanja.kegiatan,
          };
        case 'sub_kegiatan':
          return {
            kode: anggaranBelanja.kodeSubKegiatan,
            nama: anggaranBelanja.subKegiatan,
          };
        case 'sumber_dana':
          return {
            kode: anggaranBelanja.kodeSumberDana,
            nama: anggaranBelanja.sumberDana,
          };
        case 'akun':
          return {
            kode: anggaranBelanja.kodeAkun,
            nama: anggaranBelanja.akun,
          };
        case 'nama_paket_kelompok':
          return {
            kode: anggaranBelanja.paketKelompok,
            nama: anggaranBelanja.namaPaketKelompok,
          };
      }
    };

    const cols = getGroupCols();

    const [paguRows, savedRealisasi] = await Promise.all([
      db
        .select({
          kode: cols.kode,
          nama: cols.nama,
          jumlahRekening: sql<number>`COUNT(*)::int`,
          pagu: sql<string>`COALESCE(SUM(${anggaranBelanja.jumlah}), 0)::text`,
        })
        .from(anggaranBelanja)
        .where(whereClause)
        .groupBy(cols.kode, cols.nama)
        .orderBy(desc(sql`SUM(${anggaranBelanja.jumlah})`)),

      db
        .select()
        .from(realisasiAnggaran)
        .where(
          and(
            eq(realisasiAnggaran.tahunAnggaran, targetYear),
            eq(realisasiAnggaran.dimensi, params.dimension),
          ),
        ),
    ]);

    const realisasiMap = new Map<string, (typeof savedRealisasi)[number]>();
    for (const r of savedRealisasi) {
      realisasiMap.set(`${r.kode}::${r.nama}`, r);
    }

    let totalPagu = 0;
    let totalRealisasi = 0;
    let jumlahTerealisasi = 0;

    const items = paguRows.map((row) => {
      const pagu = Number(row.pagu) || 0;
      const saved = realisasiMap.get(`${row.kode}::${row.nama}`);
      const realisasi = saved ? Number(saved.jumlahRealisasi) || 0 : 0;
      const sisa = pagu - realisasi;
      const persenSerapan = pagu > 0 ? (realisasi / pagu) * 100 : 0;

      totalPagu += pagu;
      totalRealisasi += realisasi;
      if (realisasi > 0) jumlahTerealisasi += 1;

      return {
        kode: row.kode,
        nama: row.nama,
        jumlahRekening: row.jumlahRekening,
        pagu,
        realisasi,
        sisa,
        persenSerapan,
        catatan: saved?.catatan ?? '',
        updatedByEmail: saved?.updatedByEmail ?? '',
        updatedAt: saved?.updatedAt ? saved.updatedAt.toISOString() : null,
      };
    });

    const totalSisa = totalPagu - totalRealisasi;
    const persenSerapanTotal = totalPagu > 0 ? (totalRealisasi / totalPagu) * 100 : 0;

    return {
      tahunAnggaran: targetYear,
      dimension: params.dimension,
      ringkasan: {
        totalPagu,
        totalRealisasi,
        totalSisa,
        persenSerapanTotal,
        jumlahItem: items.length,
        jumlahTerealisasi,
      },
      items,
    };
  } catch (error) {
    console.error('Failed to load realisasi report:', error);
    throw new Error('Gagal memuat laporan realisasi anggaran.', { cause: error });
  }
}

export async function upsertRealisasiEntry(params: {
  tahunAnggaran: number;
  dimensi: RealisasiDimension;
  kode: string;
  nama: string;
  jumlahRealisasi: string;
  catatan: string;
  userId: number;
  userEmail: string;
}) {
  try {
    const result = await db
      .insert(realisasiAnggaran)
      .values({
        tahunAnggaran: params.tahunAnggaran,
        dimensi: params.dimensi,
        kode: params.kode,
        nama: params.nama,
        jumlahRealisasi: params.jumlahRealisasi,
        catatan: params.catatan,
        updatedByUserId: params.userId,
        updatedByEmail: params.userEmail,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          realisasiAnggaran.tahunAnggaran,
          realisasiAnggaran.dimensi,
          realisasiAnggaran.kode,
          realisasiAnggaran.nama,
        ],
        set: {
          jumlahRealisasi: params.jumlahRealisasi,
          catatan: params.catatan,
          updatedByUserId: params.userId,
          updatedByEmail: params.userEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to upsert realisasi entry:', error);
    throw new Error('Gagal menyimpan data realisasi anggaran.', { cause: error });
  }
}

export async function deleteRealisasiEntry(params: {
  tahunAnggaran: number;
  dimensi: RealisasiDimension;
  kode: string;
  nama: string;
}) {
  try {
    const deleted = await db
      .delete(realisasiAnggaran)
      .where(
        and(
          eq(realisasiAnggaran.tahunAnggaran, params.tahunAnggaran),
          eq(realisasiAnggaran.dimensi, params.dimensi),
          eq(realisasiAnggaran.kode, params.kode),
          eq(realisasiAnggaran.nama, params.nama),
        ),
      )
      .returning();
    return deleted[0] ?? null;
  } catch (error) {
    console.error('Failed to delete realisasi entry:', error);
    throw new Error('Gagal mereset entri realisasi anggaran.', { cause: error });
  }
}
