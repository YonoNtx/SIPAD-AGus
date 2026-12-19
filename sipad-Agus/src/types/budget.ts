export interface ExcelColumnSpec {
  index: number;
  key: keyof BudgetRowInput;
  label: string;
  dataType: 'number' | 'text' | 'currency';
  required: boolean;
}

export const EXCEL_22_COLUMNS: ExcelColumnSpec[] = [
  { index: 0, key: 'noUrut', label: 'No', dataType: 'number', required: false },
  { index: 1, key: 'kodePerangkatDaerah', label: 'Kode Perangkat Daerah', dataType: 'text', required: true },
  { index: 2, key: 'perangkatDaerah', label: 'Perangkat Daerah', dataType: 'text', required: true },
  { index: 3, key: 'kodeUnit', label: 'Kode Unit', dataType: 'text', required: true },
  { index: 4, key: 'unit', label: 'Unit', dataType: 'text', required: true },
  { index: 5, key: 'kodeUrusan', label: 'Kode Urusan', dataType: 'text', required: true },
  { index: 6, key: 'urusan', label: 'Urusan', dataType: 'text', required: true },
  { index: 7, key: 'kodeBidangUrusan', label: 'Kode Bidang Urusan', dataType: 'text', required: true },
  { index: 8, key: 'bidangUrusan', label: 'Bidang Urusan', dataType: 'text', required: true },
  { index: 9, key: 'kodeProgram', label: 'Kode Program', dataType: 'text', required: true },
  { index: 10, key: 'program', label: 'Program', dataType: 'text', required: true },
  { index: 11, key: 'kodeKegiatan', label: 'Kode Kegiatan', dataType: 'text', required: true },
  { index: 12, key: 'kegiatan', label: 'Kegiatan', dataType: 'text', required: true },
  { index: 13, key: 'kodeSubKegiatan', label: 'Kode Sub Kegiatan', dataType: 'text', required: true },
  { index: 14, key: 'subKegiatan', label: 'Sub Kegiatan', dataType: 'text', required: true },
  { index: 15, key: 'kodeSumberDana', label: 'Kode Sumber Dana', dataType: 'text', required: true },
  { index: 16, key: 'sumberDana', label: 'Sumber Dana', dataType: 'text', required: true },
  { index: 17, key: 'kodeAkun', label: 'Kode Akun', dataType: 'text', required: true },
  { index: 18, key: 'akun', label: 'Akun', dataType: 'text', required: true },
  { index: 19, key: 'paketKelompok', label: 'Paket/Kelompok', dataType: 'text', required: true },
  { index: 20, key: 'namaPaketKelompok', label: 'Nama Paket/Kelompok', dataType: 'text', required: true },
  { index: 21, key: 'jumlah', label: 'Jumlah (Rp)', dataType: 'currency', required: true },
];

export interface BudgetRowInput {
  noUrut: number | null;
  kodePerangkatDaerah: string;
  perangkatDaerah: string;
  kodeUnit: string;
  unit: string;
  kodeUrusan: string;
  urusan: string;
  kodeBidangUrusan: string;
  bidangUrusan: string;
  kodeProgram: string;
  program: string;
  kodeKegiatan: string;
  kegiatan: string;
  kodeSubKegiatan: string;
  subKegiatan: string;
  kodeSumberDana: string;
  sumberDana: string;
  kodeAkun: string;
  akun: string;
  paketKelompok: string;
  namaPaketKelompok: string;
  jumlah: string; // String decimal representation for exact numeric precision
}

export interface BudgetRowRecord extends BudgetRowInput {
  id: string;
  batchId: string;
  tahunAnggaran: number;
  createdAt: string;
  namaFile?: string;
  importedByEmail?: string;
  importedAt?: string;
}

export interface BudgetFilters {
  tahunAnggaran?: number;
  kodePerangkatDaerah?: string;
  kodeUnit?: string;
  kodeUrusan?: string;
  kodeBidangUrusan?: string;
  kodeProgram?: string;
  kodeKegiatan?: string;
  kodeSubKegiatan?: string;
  kodeSumberDana?: string;
  kodeAkun?: string;
  paketKelompok?: string;
  search?: string;
}

export interface FilterOptionItem {
  value: string;
  label: string;
}

export interface FilterOptionsResponse {
  tahunAnggaran: number[];
  perangkatDaerah: FilterOptionItem[];
  unit: FilterOptionItem[];
  urusan: FilterOptionItem[];
  bidangUrusan: FilterOptionItem[];
  program: FilterOptionItem[];
  kegiatan: FilterOptionItem[];
  subKegiatan: FilterOptionItem[];
  sumberDana: FilterOptionItem[];
  akun: FilterOptionItem[];
  paketKelompok: FilterOptionItem[];
}

export interface DashboardSummaryResponse {
  stats: {
    totalAnggaran: number;
    jumlahPerangkatDaerah: number;
    jumlahUnit: number;
    jumlahProgram: number;
    jumlahKegiatan: number;
    jumlahSubKegiatan: number;
    jumlahPaketKelompokUnik: number;
    jumlahRekening: number;
  };
  charts: {
    byPerangkatDaerah: Array<{ kode: string; nama: string; total: number; count: number }>;
    byProgram: Array<{ kode: string; nama: string; total: number; count: number }>;
    bySumberDana: Array<{ kode: string; nama: string; total: number; count: number }>;
    byPaketKelompok: Array<{ nama: string; total: number; count: number }>;
    top10Paket: Array<{ nama: string; kategori: string; opd: string; total: number; count: number }>;
  };
}

export interface ImportBatchRecord {
  id: string;
  namaFile: string;
  namaSheet: string;
  tahunAnggaran: number;
  ukuranFile: number;
  totalBarisDibaca: number;
  jumlahValid: number;
  jumlahBermasalah: number;
  totalAnggaran: string;
  catatan: string;
  importedByUserId?: number | null;
  importedByEmail: string;
  importedAt: string;
}

export interface AppSettingsRecord {
  id: number;
  namaPemda: string;
  tahunAnggaranAktif: number;
  kepalaBpkad: string;
  nipKepala: string;
  lokasiPenandatangan: string;
  batchSizeImport: number;
  updatedAt: string;
}

export interface UserProfileRecord {
  id: number;
  uid: string;
  email: string;
  nama: string;
  jabatan: string;
  role: 'admin' | 'operator' | 'viewer';
  aktif: boolean;
  createdAt: string;
  lastLoginAt: string;
}
