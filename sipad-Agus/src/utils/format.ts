import type { BudgetFilters } from '../types/budget.ts';

export function formatRupiah(value: number | string, withDecimals = false): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: withDecimals ? 2 : 0,
    maximumFractionDigits: withDecimals ? 2 : 0,
  }).format(num);
}

export function formatRupiahCompact(value: number): string {
  if (!Number.isFinite(value)) return 'Rp 0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000_000).toFixed(2).replace('.', ',')} T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  return formatRupiah(value);
}

export function formatAngka(value: number | string): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('id-ID').format(num);
}

export function formatTanggalWaktu(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function truncateLabel(text: string, max = 32): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function formatFilterSummary(filters: BudgetFilters): string {
  const parts: string[] = [];
  if (filters.tahunAnggaran) parts.push(`TA ${filters.tahunAnggaran}`);
  if (filters.kodePerangkatDaerah) parts.push(`OPD ${filters.kodePerangkatDaerah}`);
  if (filters.kodeUnit) parts.push(`Unit ${filters.kodeUnit}`);
  if (filters.kodeUrusan) parts.push(`Urusan ${filters.kodeUrusan}`);
  if (filters.kodeBidangUrusan) parts.push(`Bidang ${filters.kodeBidangUrusan}`);
  if (filters.kodeProgram) parts.push(`Program ${filters.kodeProgram}`);
  if (filters.kodeKegiatan) parts.push(`Kegiatan ${filters.kodeKegiatan}`);
  if (filters.kodeSubKegiatan) parts.push(`Sub Keg ${filters.kodeSubKegiatan}`);
  if (filters.kodeSumberDana) parts.push(`Sumber Dana ${filters.kodeSumberDana}`);
  if (filters.kodeAkun) parts.push(`Akun ${filters.kodeAkun}`);
  if (filters.paketKelompok) parts.push(`Kelompok ${filters.paketKelompok}`);
  if (filters.search) parts.push(`Cari "${filters.search}"`);
  return parts.length > 0 ? parts.join(' · ') : 'Semua Data Anggaran';
}

