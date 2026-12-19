import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import { listAllUsers, updateUserById } from './src/db/users.ts';
import { getOrCreateSettings, updateAppSettings } from './src/db/settings.ts';
import {
  createImportBatchRecord,
  deleteImportBatchById,
  deleteRealisasiEntry,
  finalizeImportBatchRecord,
  getBudgetAnalysis,
  getDashboardSummary,
  getExportDetailRows,
  getFilterOptions,
  getImportBatchById,
  getOpdUnitBreakdown,
  getRealisasiReport,
  getRecapByDimension,
  getTwoYearComparisonAnalysis,
  insertBudgetRowsChunk,
  listImportBatches,
  queryBudgetRows,
  upsertRealisasiEntry,
  type ComparisonDimension,
  type RealisasiDimension,
  type RecapDimension,
} from './src/db/budget.ts';
import type { BudgetFilters, BudgetRowInput } from './src/types/budget.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseFiltersFromQuery(q: Request['query']): BudgetFilters {
  const str = (key: string) => {
    const val = q[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
  };
  const num = (key: string) => {
    const val = q[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      const parsed = Number(val);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    }
    return undefined;
  };

  return {
    tahunAnggaran: num('tahunAnggaran'),
    kodePerangkatDaerah: str('kodePerangkatDaerah'),
    kodeUnit: str('kodeUnit'),
    kodeUrusan: str('kodeUrusan'),
    kodeBidangUrusan: str('kodeBidangUrusan'),
    kodeProgram: str('kodeProgram'),
    kodeKegiatan: str('kodeKegiatan'),
    kodeSubKegiatan: str('kodeSubKegiatan'),
    kodeSumberDana: str('kodeSumberDana'),
    kodeAkun: str('kodeAkun'),
    paketKelompok: str('paketKelompok'),
    search: str('search'),
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

async function startServer() {
  const app = express();
  const port = 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Profil pengguna & pengaturan awal
  app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const settings = await getOrCreateSettings();
      res.json({ user: req.dbUser, settings });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat profil.';
      res.status(500).json({ error: message });
    }
  });

  // Pengaturan aplikasi
  app.get('/api/settings', requireAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const settings = await getOrCreateSettings();
      res.json({ settings });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat pengaturan.';
      res.status(500).json({ error: message });
    }
  });

  app.put(
    '/api/settings',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const namaPemda = String(body.namaPemda ?? 'Pemerintah Daerah').trim().slice(0, 200);
        const tahunAnggaranAktif = Number(body.tahunAnggaranAktif ?? 2026);
        const kepalaBpkad = String(body.kepalaBpkad ?? '').trim().slice(0, 150);
        const nipKepala = String(body.nipKepala ?? '').trim().slice(0, 60);
        const lokasiPenandatangan = String(body.lokasiPenandatangan ?? '').trim().slice(0, 100);
        const rawBatchSize = Number(body.batchSizeImport ?? 500);
        const batchSizeImport = Number.isFinite(rawBatchSize)
          ? Math.min(Math.max(Math.trunc(rawBatchSize), 100), 2000)
          : 500;

        if (
          !namaPemda ||
          !Number.isInteger(tahunAnggaranAktif) ||
          tahunAnggaranAktif < 2000 ||
          tahunAnggaranAktif > 2100
        ) {
          res.status(400).json({
            error: 'Nama pemerintah daerah wajib diisi dan tahun anggaran harus antara 2000–2100.',
          });
          return;
        }

        const settings = await updateAppSettings({
          namaPemda,
          tahunAnggaranAktif,
          kepalaBpkad,
          nipKepala,
          lokasiPenandatangan,
          batchSizeImport,
        });
        res.json({ settings });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.';
        res.status(500).json({ error: message });
      }
    },
  );

  // Manajemen pengguna (khusus Admin)
  app.get(
    '/api/users',
    requireAuth,
    requireRole(['admin']),
    async (_req: AuthRequest, res: Response) => {
      try {
        const usersList = await listAllUsers();
        res.json({ users: usersList });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal memuat pengguna.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res: Response) => {
      try {
        const userId = Number(req.params.id);
        if (!Number.isInteger(userId) || userId <= 0) {
          res.status(400).json({ error: 'ID pengguna tidak valid.' });
          return;
        }

        const body = req.body as Record<string, unknown>;
        const allowedRoles = ['admin', 'operator', 'viewer'];
        if (body.role !== undefined && (typeof body.role !== 'string' || !allowedRoles.includes(body.role))) {
          res.status(400).json({ error: 'Peran pengguna tidak valid.' });
          return;
        }
        const role = typeof body.role === 'string' ? body.role : undefined;
        const aktif = typeof body.aktif === 'boolean' ? body.aktif : undefined;
        const nama = typeof body.nama === 'string' ? body.nama.trim().slice(0, 120) : undefined;
        const jabatan = typeof body.jabatan === 'string' ? body.jabatan.trim().slice(0, 120) : undefined;

        if (req.dbUser?.id === userId && aktif === false) {
          res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
          return;
        }
        if (req.dbUser?.id === userId && role !== undefined && role !== 'admin') {
          res.status(400).json({ error: 'Anda tidak dapat menurunkan hak akses admin akun Anda sendiri.' });
          return;
        }
        if (role === undefined && aktif === undefined && nama === undefined && jabatan === undefined) {
          res.status(400).json({ error: 'Tidak ada perubahan data pengguna yang valid.' });
          return;
        }

        const updated = await updateUserById(userId, { role, aktif, nama, jabatan });
        if (!updated) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        res.json({ user: updated });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal memperbarui pengguna.';
        res.status(500).json({ error: message });
      }
    },
  );

  // Import Excel (Start -> Batch chunks -> Finish)
  app.post(
    '/api/import/start',
    requireAuth,
    requireRole(['admin', 'operator']),
    async (req: AuthRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const namaFile = String(body.namaFile ?? '').trim().slice(0, 255);
        const namaSheet = String(body.namaSheet ?? '').trim().slice(0, 120);
        const tahunAnggaran = Number(body.tahunAnggaran);
        const ukuranFile = Number(body.ukuranFile ?? 0);
        const totalBarisDibaca = Number(body.totalBarisDibaca ?? 0);
        const jumlahValid = Number(body.jumlahValid ?? 0);
        const jumlahBermasalah = Number(body.jumlahBermasalah ?? 0);
        const catatan = String(body.catatan ?? '').trim().slice(0, 500);

        if (
          !namaFile ||
          !namaSheet ||
          !Number.isInteger(tahunAnggaran) ||
          tahunAnggaran < 2000 ||
          tahunAnggaran > 2100
        ) {
          res.status(400).json({
            error: 'Identitas file, nama sheet, dan tahun anggaran (2000–2100) wajib valid.',
          });
          return;
        }

        if (
          !Number.isInteger(totalBarisDibaca) ||
          totalBarisDibaca < 0 ||
          !Number.isInteger(jumlahValid) ||
          jumlahValid < 0 ||
          !Number.isInteger(jumlahBermasalah) ||
          jumlahBermasalah < 0
        ) {
          res.status(400).json({ error: 'Jumlah baris impor tidak valid.' });
          return;
        }

        const safeFileSize =
          Number.isFinite(ukuranFile) && ukuranFile >= 0 ? Math.trunc(ukuranFile) : 0;

        const batch = await createImportBatchRecord({
          namaFile,
          namaSheet,
          tahunAnggaran,
          ukuranFile: safeFileSize,
          totalBarisDibaca,
          jumlahValid,
          jumlahBermasalah,
          catatan,
          importedByUserId: req.dbUser!.id,
          importedByEmail: req.dbUser!.email,
        });

        res.json({ batch });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal memulai impor.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.post(
    '/api/import/batch',
    requireAuth,
    requireRole(['admin', 'operator']),
    async (req: AuthRequest, res: Response) => {
      try {
        const body = req.body as {
          batchId?: string;
          tahunAnggaran?: number;
          rows?: BudgetRowInput[];
        };

        if (
          !isValidUuid(body.batchId) ||
          !Number.isInteger(body.tahunAnggaran) ||
          body.tahunAnggaran! < 2000 ||
          body.tahunAnggaran! > 2100 ||
          !Array.isArray(body.rows)
        ) {
          res.status(400).json({ error: 'Payload batch impor tidak valid.' });
          return;
        }
        if (body.rows.length > 2500) {
          res.status(400).json({ error: 'Ukuran satu batch maksimal 2.500 baris.' });
          return;
        }

        const batchId = body.batchId.trim();
        const existingBatch = await getImportBatchById(batchId);
        if (!existingBatch) {
          res.status(404).json({ error: 'Batch impor tidak ditemukan.' });
          return;
        }
        if (
          req.dbUser!.role !== 'admin' &&
          existingBatch.importedByUserId !== req.dbUser!.id
        ) {
          res.status(403).json({
            error: 'Anda tidak memiliki izin menambahkan baris ke batch milik pengguna lain.',
          });
          return;
        }
        if (existingBatch.tahunAnggaran !== body.tahunAnggaran) {
          res.status(400).json({
            error: 'Tahun anggaran pada chunk tidak sesuai dengan metadata batch impor.',
          });
          return;
        }

        const sanitizedRows: BudgetRowInput[] = [];
        for (let idx = 0; idx < body.rows.length; idx++) {
          const row = body.rows[idx];
          if (!row || typeof row !== 'object') {
            res.status(400).json({ error: `Baris batch ke-${idx + 1} tidak berbentuk objek valid.` });
            return;
          }
          const parsedJumlah = Number(row.jumlah);
          if (!Number.isFinite(parsedJumlah)) {
            res.status(400).json({
              error: `Nilai Jumlah (Rp) pada baris batch ke-${idx + 1} bukan angka valid.`,
            });
            return;
          }
          const parsedNoUrut =
            row.noUrut !== null && row.noUrut !== undefined && Number.isFinite(Number(row.noUrut))
              ? Math.trunc(Number(row.noUrut))
              : null;

          sanitizedRows.push({
            noUrut: parsedNoUrut,
            kodePerangkatDaerah: String(row.kodePerangkatDaerah ?? '').trim(),
            perangkatDaerah: String(row.perangkatDaerah ?? '').trim(),
            kodeUnit: String(row.kodeUnit ?? '').trim(),
            unit: String(row.unit ?? '').trim(),
            kodeUrusan: String(row.kodeUrusan ?? '').trim(),
            urusan: String(row.urusan ?? '').trim(),
            kodeBidangUrusan: String(row.kodeBidangUrusan ?? '').trim(),
            bidangUrusan: String(row.bidangUrusan ?? '').trim(),
            kodeProgram: String(row.kodeProgram ?? '').trim(),
            program: String(row.program ?? '').trim(),
            kodeKegiatan: String(row.kodeKegiatan ?? '').trim(),
            kegiatan: String(row.kegiatan ?? '').trim(),
            kodeSubKegiatan: String(row.kodeSubKegiatan ?? '').trim(),
            subKegiatan: String(row.subKegiatan ?? '').trim(),
            kodeSumberDana: String(row.kodeSumberDana ?? '').trim(),
            sumberDana: String(row.sumberDana ?? '').trim(),
            kodeAkun: String(row.kodeAkun ?? '').trim(),
            akun: String(row.akun ?? '').trim(),
            paketKelompok: String(row.paketKelompok ?? '').trim(),
            namaPaketKelompok: String(row.namaPaketKelompok ?? '').trim(),
            jumlah: parsedJumlah.toFixed(2),
          });
        }

        const result = await insertBudgetRowsChunk(
          batchId,
          body.tahunAnggaran!,
          sanitizedRows,
        );
        res.json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal menyimpan batch impor.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.post(
    '/api/import/finish',
    requireAuth,
    requireRole(['admin', 'operator']),
    async (req: AuthRequest, res: Response) => {
      try {
        const { batchId } = req.body as { batchId?: string };
        if (!isValidUuid(batchId)) {
          res.status(400).json({ error: 'ID batch tidak valid.' });
          return;
        }
        const normalizedId = batchId.trim();
        const existingBatch = await getImportBatchById(normalizedId);
        if (!existingBatch) {
          res.status(404).json({ error: 'Batch impor tidak ditemukan.' });
          return;
        }
        if (
          req.dbUser!.role !== 'admin' &&
          existingBatch.importedByUserId !== req.dbUser!.id
        ) {
          res.status(403).json({
            error: 'Anda tidak memiliki izin menyelesaikan batch milik pengguna lain.',
          });
          return;
        }
        const batch = await finalizeImportBatchRecord(normalizedId);
        res.json({ batch });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal menyelesaikan batch impor.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.get('/api/batches', requireAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const batches = await listImportBatches();
      res.json({ batches });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat riwayat impor.';
      res.status(500).json({ error: message });
    }
  });

  app.delete(
    '/api/batches/:id',
    requireAuth,
    requireRole(['admin', 'operator']),
    async (req: AuthRequest, res: Response) => {
      try {
        const rawId = req.params.id;
        if (!isValidUuid(rawId)) {
          res.status(400).json({ error: 'Format ID batch tidak valid.' });
          return;
        }
        const batchId = rawId.trim();
        const existingBatch = await getImportBatchById(batchId);
        if (!existingBatch) {
          res.status(404).json({ error: 'Batch impor tidak ditemukan.' });
          return;
        }
        if (
          req.dbUser!.role !== 'admin' &&
          existingBatch.importedByUserId !== req.dbUser!.id
        ) {
          res.status(403).json({
            error: 'Operator hanya dapat menghapus batch impor yang diunggahnya sendiri.',
          });
          return;
        }

        const deleted = await deleteImportBatchById(batchId);
        if (!deleted) {
          res.status(404).json({ error: 'Batch impor tidak ditemukan.' });
          return;
        }
        res.json({ deleted });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal menghapus batch impor.';
        res.status(500).json({ error: message });
      }
    },
  );

  // Filter options, Dashboard, Data Rekening, Rekapitulasi, Analisis & Export
  app.get('/api/filters', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const options = await getFilterOptions(filters);
      res.json(options);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat opsi filter.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const summary = await getDashboardSummary(filters);
      res.json(summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat ringkasan dashboard.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/budget/rows', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const rawPage = Number(req.query.page ?? 1);
      const rawPageSize = Number(req.query.pageSize ?? 25);
      const page = Number.isFinite(rawPage) ? Math.max(Math.trunc(rawPage), 1) : 1;
      const pageSize = Number.isFinite(rawPageSize)
        ? Math.min(Math.max(Math.trunc(rawPageSize), 10), 200)
        : 25;
      const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'noUrut';
      const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

      const result = await queryBudgetRows({ filters, page, pageSize, sortBy, sortDir });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat data rekening.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/recap', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const allowedDimensions: RecapDimension[] = [
        'perangkat_daerah',
        'unit',
        'urusan',
        'bidang_urusan',
        'program',
        'kegiatan',
        'sub_kegiatan',
        'sumber_dana',
        'akun',
        'paket_kelompok',
        'nama_paket_kelompok',
      ];
      const rawDim = typeof req.query.dimension === 'string' ? req.query.dimension : 'program';
      const dimension: RecapDimension = allowedDimensions.includes(rawDim as RecapDimension)
        ? (rawDim as RecapDimension)
        : 'program';
      const rawPage = Number(req.query.page ?? 1);
      const rawPageSize = Number(req.query.pageSize ?? 50);
      const page = Number.isFinite(rawPage) ? Math.max(Math.trunc(rawPage), 1) : 1;
      const pageSize = Number.isFinite(rawPageSize)
        ? Math.min(Math.max(Math.trunc(rawPageSize), 10), 500)
        : 50;
      const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

      const result = await getRecapByDimension(dimension, filters, { page, pageSize, sortDir });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menyusun rekapitulasi.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/recap/opd', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const result = await getOpdUnitBreakdown(filters);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat rekap OPD.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/analysis', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const result = await getBudgetAnalysis(filters);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat analisis anggaran.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/analysis/comparison', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { tahunAnggaran: _ignoredYear, ...nonYearFilters } = parseFiltersFromQuery(req.query);
      const allowedDims: ComparisonDimension[] = [
        'perangkat_daerah',
        'program',
        'kegiatan',
        'sub_kegiatan',
        'sumber_dana',
        'akun',
        'paket_kelompok',
      ];
      const rawDim =
        typeof req.query.dimension === 'string' ? req.query.dimension : 'perangkat_daerah';
      const dimension: ComparisonDimension = allowedDims.includes(rawDim as ComparisonDimension)
        ? (rawDim as ComparisonDimension)
        : 'perangkat_daerah';

      const t1 = Number(req.query.tahun1);
      const t2 = Number(req.query.tahun2);

      const result = await getTwoYearComparisonAnalysis({
        filters: nonYearFilters,
        tahunDasar: Number.isInteger(t1) && t1 > 0 ? t1 : undefined,
        tahunPembanding: Number.isInteger(t2) && t2 > 0 ? t2 : undefined,
        dimension,
      });
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal memuat analisis perbandingan 2 tahun.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/export/data', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const mode = typeof req.query.mode === 'string' ? req.query.mode : 'detail';
      if (mode === 'detail') {
        const rows = await getExportDetailRows(filters, 15000);
        res.json({ rows });
        return;
      }
      const allowedDimensions: RecapDimension[] = [
        'perangkat_daerah',
        'unit',
        'urusan',
        'bidang_urusan',
        'program',
        'kegiatan',
        'sub_kegiatan',
        'sumber_dana',
        'akun',
        'paket_kelompok',
        'nama_paket_kelompok',
      ];
      const dimension: RecapDimension = allowedDimensions.includes(mode as RecapDimension)
        ? (mode as RecapDimension)
        : 'perangkat_daerah';
      const recap = await getRecapByDimension(dimension, filters, {
        page: 1,
        pageSize: 5000,
        sortDir: 'desc',
      });
      res.json(recap);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menyiapkan data ekspor.';
      res.status(500).json({ error: message });
    }
  });

  // Submenu Realisasi Anggaran (GET untuk semua user terautentikasi, PUT/DELETE untuk admin & operator)
  const ALLOWED_REALISASI_DIMENSIONS: RealisasiDimension[] = [
    'perangkat_daerah',
    'program',
    'kegiatan',
    'sub_kegiatan',
    'sumber_dana',
    'akun',
    'nama_paket_kelompok',
  ];

  app.get('/api/realisasi', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const filters = parseFiltersFromQuery(req.query);
      const rawDim =
        typeof req.query.dimension === 'string' ? req.query.dimension : 'perangkat_daerah';
      const dimension: RealisasiDimension = ALLOWED_REALISASI_DIMENSIONS.includes(
        rawDim as RealisasiDimension,
      )
        ? (rawDim as RealisasiDimension)
        : 'perangkat_daerah';
      const settings = await getOrCreateSettings();
      const report = await getRealisasiReport({
        dimension,
        filters,
        fallbackYear: settings.tahunAnggaranAktif,
      });
      res.json(report);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memuat realisasi anggaran.';
      res.status(500).json({ error: message });
    }
  });

  app.put(
    '/api/realisasi',
    requireAuth,
    requireRole(['admin', 'operator']),
    async (req: AuthRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const tahunAnggaran = Number(body.tahunAnggaran);
        const dimensi = typeof body.dimensi === 'string' ? body.dimensi : '';
        const kode = String(body.kode ?? '').trim().slice(0, 120);
        const nama = String(body.nama ?? '').trim().slice(0, 500);
        const jumlahNum = Number(body.jumlahRealisasi);
        const catatan = String(body.catatan ?? '').trim().slice(0, 300);

        if (!Number.isInteger(tahunAnggaran) || tahunAnggaran < 2000 || tahunAnggaran > 2100) {
          res.status(400).json({ error: 'Tahun anggaran realisasi tidak valid (2000–2100).' });
          return;
        }
        if (!ALLOWED_REALISASI_DIMENSIONS.includes(dimensi as RealisasiDimension)) {
          res.status(400).json({ error: 'Dimensi realisasi anggaran tidak valid.' });
          return;
        }
        if (!nama) {
          res.status(400).json({ error: 'Nama uraian anggaran wajib diisi.' });
          return;
        }
        if (!Number.isFinite(jumlahNum) || jumlahNum < 0) {
          res.status(400).json({ error: 'Nilai realisasi harus berupa angka >= 0.' });
          return;
        }

        const entry = await upsertRealisasiEntry({
          tahunAnggaran,
          dimensi: dimensi as RealisasiDimension,
          kode,
          nama,
          jumlahRealisasi: jumlahNum.toFixed(2),
          catatan,
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
        });
        res.json({ entry });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Gagal menyimpan realisasi anggaran.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.delete(
    '/api/realisasi',
    requireAuth,
    requireRole(['admin', 'operator']),
    async (req: AuthRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const tahunAnggaran = Number(body.tahunAnggaran);
        const dimensi = typeof body.dimensi === 'string' ? body.dimensi : '';
        const kode = String(body.kode ?? '').trim().slice(0, 120);
        const nama = String(body.nama ?? '').trim().slice(0, 500);

        if (
          !Number.isInteger(tahunAnggaran) ||
          tahunAnggaran < 2000 ||
          tahunAnggaran > 2100 ||
          !ALLOWED_REALISASI_DIMENSIONS.includes(dimensi as RealisasiDimension) ||
          !nama
        ) {
          res.status(400).json({ error: 'Parameter reset realisasi tidak valid.' });
          return;
        }

        const deleted = await deleteRealisasiEntry({
          tahunAnggaran,
          dimensi: dimensi as RealisasiDimension,
          kode,
          nama,
        });
        res.json({ deleted });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Gagal mereset data realisasi anggaran.';
        res.status(500).json({ error: message });
      }
    },
  );

  // Pastikan endpoint /api/* yang tidak dikenal selalu mengembalikan JSON 404, bukan HTML SPA
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Penanganan payload JSON rusak atau error middleware API agar tidak membocorkan stack trace
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Format JSON pada permintaan tidak valid.' });
      return;
    }
    if (req.path.startsWith('/api')) {
      console.error('Unhandled API error:', err);
      res.status(500).json({ error: 'Terjadi kesalahan internal pada server API.' });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
