import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  nama: text('nama').notNull().default(''),
  jabatan: text('jabatan').notNull().default(''),
  role: text('role').notNull().default('operator'), // 'admin' | 'operator' | 'viewer'
  aktif: boolean('aktif').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastLoginAt: timestamp('last_login_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  id: serial('id').primaryKey(),
  namaPemda: text('nama_pemda').notNull().default('Pemerintah Daerah'),
  tahunAnggaranAktif: integer('tahun_anggaran_aktif').notNull().default(2026),
  kepalaBpkad: text('kepala_bpkad').notNull().default(''),
  nipKepala: text('nip_kepala').notNull().default(''),
  lokasiPenandatangan: text('lokasi_penandatangan').notNull().default(''),
  batchSizeImport: integer('batch_size_import').notNull().default(500),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const importBatches = pgTable('import_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  namaFile: text('nama_file').notNull(),
  namaSheet: text('nama_sheet').notNull(),
  tahunAnggaran: integer('tahun_anggaran').notNull(),
  ukuranFile: integer('ukuran_file').notNull().default(0),
  totalBarisDibaca: integer('total_baris_dibaca').notNull(),
  jumlahValid: integer('jumlah_valid').notNull(),
  jumlahBermasalah: integer('jumlah_bermasalah').notNull().default(0),
  totalAnggaran: numeric('total_anggaran', { precision: 22, scale: 2 }).notNull().default('0'),
  catatan: text('catatan').notNull().default(''),
  importedByUserId: integer('imported_by_user_id').references(() => users.id),
  importedByEmail: text('imported_by_email').notNull(),
  importedAt: timestamp('imported_at').defaultNow().notNull(),
});

export const anggaranBelanja = pgTable(
  'anggaran_belanja',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .references(() => importBatches.id, { onDelete: 'cascade' })
      .notNull(),
    tahunAnggaran: integer('tahun_anggaran').notNull(),
    noUrut: integer('no_urut'),
    kodePerangkatDaerah: text('kode_perangkat_daerah').notNull(),
    perangkatDaerah: text('perangkat_daerah').notNull(),
    kodeUnit: text('kode_unit').notNull(),
    unit: text('unit').notNull(),
    kodeUrusan: text('kode_urusan').notNull(),
    urusan: text('urusan').notNull(),
    kodeBidangUrusan: text('kode_bidang_urusan').notNull(),
    bidangUrusan: text('bidang_urusan').notNull(),
    kodeProgram: text('kode_program').notNull(),
    program: text('program').notNull(),
    kodeKegiatan: text('kode_kegiatan').notNull(),
    kegiatan: text('kegiatan').notNull(),
    kodeSubKegiatan: text('kode_sub_kegiatan').notNull(),
    subKegiatan: text('sub_kegiatan').notNull(),
    kodeSumberDana: text('kode_sumber_dana').notNull(),
    sumberDana: text('sumber_dana').notNull(),
    kodeAkun: text('kode_akun').notNull(),
    akun: text('akun').notNull(),
    paketKelompok: text('paket_kelompok').notNull(),
    namaPaketKelompok: text('nama_paket_kelompok').notNull(),
    jumlah: numeric('jumlah', { precision: 20, scale: 2 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ab_tahun').on(table.tahunAnggaran),
    index('idx_ab_batch').on(table.batchId),
    index('idx_ab_opd').on(table.kodePerangkatDaerah),
    index('idx_ab_unit').on(table.kodeUnit),
    index('idx_ab_program').on(table.kodeProgram),
    index('idx_ab_sumber_dana').on(table.kodeSumberDana),
    index('idx_ab_akun').on(table.kodeAkun),
    index('idx_ab_paket').on(table.paketKelompok),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  importBatches: many(importBatches),
}));

export const importBatchesRelations = relations(importBatches, ({ one, many }) => ({
  importer: one(users, {
    fields: [importBatches.importedByUserId],
    references: [users.id],
  }),
  rows: many(anggaranBelanja),
}));

export const anggaranBelanjaRelations = relations(anggaranBelanja, ({ one }) => ({
  batch: one(importBatches, {
    fields: [anggaranBelanja.batchId],
    references: [importBatches.id],
  }),
}));

export const realisasiAnggaran = pgTable(
  'realisasi_anggaran',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tahunAnggaran: integer('tahun_anggaran').notNull(),
    dimensi: text('dimensi').notNull(),
    kode: text('kode').notNull().default(''),
    nama: text('nama').notNull(),
    jumlahRealisasi: numeric('jumlah_realisasi', { precision: 20, scale: 2 })
      .notNull()
      .default('0.00'),
    catatan: text('catatan').notNull().default(''),
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    updatedByEmail: text('updated_by_email').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_realisasi_key').on(
      table.tahunAnggaran,
      table.dimensi,
      table.kode,
      table.nama,
    ),
    index('idx_realisasi_tahun_dim').on(table.tahunAnggaran, table.dimensi),
  ],
);
