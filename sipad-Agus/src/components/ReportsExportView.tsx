import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileOutput,
  FileSpreadsheet,
  FileText,
  Pencil,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/supabase.ts';
import type {
  AppSettingsRecord,
  BudgetFilters,
  BudgetRowRecord,
  FilterOptionsResponse,
} from '../types/budget.ts';
import {
  exportDetailExcel,
  exportDetailPdf,
  exportRealisasiExcel,
  exportRealisasiPdf,
  exportRecapExcel,
  exportRecapPdf,
  type RecapExportItem,
} from '../utils/exporters.ts';
import { parseCurrencyCell } from '../utils/excelParser.ts';
import { formatAngka, formatFilterSummary, formatRupiah } from '../utils/format.ts';
import { FilterBar } from './FilterBar.tsx';

export type LaporanSubmenuId = 'export' | 'realisasi';

interface ReportsExportViewProps {
  filters: BudgetFilters;
  filterOptions: FilterOptionsResponse | null;
  settings: AppSettingsRecord | null;
  userRole?: string;
  activeSubmenu?: LaporanSubmenuId;
  onChangeSubmenu?: (sub: LaporanSubmenuId) => void;
  onChangeFilters: (next: BudgetFilters) => void;
  onResetFilters: () => void;
  refreshTrigger: number;
}

const REPORT_TYPES = [
  { id: 'perangkat_daerah', label: 'Rekapitulasi Perangkat Daerah', extra1: 'Unit Kerja', extra2: 'Program' },
  { id: 'program', label: 'Rekapitulasi Program', extra1: 'Perangkat Daerah', extra2: 'Kegiatan' },
  { id: 'kegiatan', label: 'Rekapitulasi Kegiatan', extra1: 'Program', extra2: 'Sub Kegiatan' },
  { id: 'sub_kegiatan', label: 'Rekapitulasi Sub Kegiatan', extra1: 'Perangkat Daerah', extra2: 'Kegiatan' },
  { id: 'sumber_dana', label: 'Rekapitulasi Sumber Dana', extra1: 'Jml OPD', extra2: 'Sub Kegiatan' },
  { id: 'akun', label: 'Rekapitulasi Rekening Akun', extra1: 'Jml OPD', extra2: 'Sub Kegiatan' },
  { id: 'nama_paket_kelompok', label: 'Rekapitulasi Paket Pekerjaan & Kelompok', extra1: 'Perangkat Daerah', extra2: 'Sumber Dana' },
  { id: 'detail', label: 'Laporan Rincian Lengkap 22 Kolom', extra1: 'Sub Kegiatan', extra2: 'Sumber Dana' },
] as const;

const REALISASI_DIMENSIONS = [
  { id: 'perangkat_daerah', label: 'Perangkat Daerah' },
  { id: 'program', label: 'Program' },
  { id: 'kegiatan', label: 'Kegiatan' },
  { id: 'sub_kegiatan', label: 'Sub Kegiatan' },
  { id: 'sumber_dana', label: 'Sumber Dana' },
  { id: 'akun', label: 'Rekening Akun' },
  { id: 'nama_paket_kelompok', label: 'Paket Pekerjaan & Kelompok' },
] as const;

interface RealisasiItem {
  kode: string;
  nama: string;
  jumlahRekening: number;
  pagu: number;
  realisasi: number;
  sisa: number;
  persenSerapan: number;
  catatan: string;
  updatedByEmail: string;
  updatedAt: string | null;
}

interface RealisasiResponse {
  tahunAnggaran: number;
  dimension: string;
  ringkasan: {
    totalPagu: number;
    totalRealisasi: number;
    totalSisa: number;
    persenSerapanTotal: number;
    jumlahItem: number;
    jumlahTerealisasi: number;
  };
  items: RealisasiItem[];
}

export function ReportsExportView({
  filters,
  filterOptions,
  settings,
  userRole = 'viewer',
  activeSubmenu: controlledSubmenu,
  onChangeSubmenu,
  onChangeFilters,
  onResetFilters,
  refreshTrigger,
}: ReportsExportViewProps) {
  const [localSubmenu, setLocalSubmenu] = useState<LaporanSubmenuId>('export');
  const activeSubmenu = controlledSubmenu ?? localSubmenu;
  const setActiveSubmenu = (next: LaporanSubmenuId) => {
    setLocalSubmenu(next);
    onChangeSubmenu?.(next);
  };

  // State Submenu 1: Laporan & Export Anggaran
  const [reportType, setReportType] = useState<string>('perangkat_daerah');
  const [previewRecap, setPreviewRecap] = useState<RecapExportItem[]>([]);
  const [previewRows, setPreviewRows] = useState<BudgetRowRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  // State Submenu 2: Realisasi Anggaran
  const canEditRealisasi = userRole === 'admin' || userRole === 'operator';
  const [realisasiDim, setRealisasiDim] = useState<string>('perangkat_daerah');
  const [realisasiData, setRealisasiData] = useState<RealisasiResponse | null>(null);
  const [loadingRealisasi, setLoadingRealisasi] = useState(false);
  const [realisasiError, setRealisasiError] = useState('');
  const [realisasiNotice, setRealisasiNotice] = useState('');
  const [realisasiSearch, setRealisasiSearch] = useState('');
  const [realisasiStatusFilter, setRealisasiStatusFilter] = useState<
    'all' | 'sudah' | 'belum' | 'rendah'
  >('all');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [editCatatan, setEditCatatan] = useState<string>('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [exportingRealisasi, setExportingRealisasi] = useState(false);
  const [realisasiPage, setRealisasiPage] = useState(1);

  const buildFilterSummary = () => formatFilterSummary(filters);

  useEffect(() => {
    if (activeSubmenu !== 'export') return;
    const loadPreview = async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([k, v]) => {
          if (v !== undefined && v !== '') params.set(k, String(v));
        });
        params.set('mode', reportType);
        const res = await authFetch(`/api/export/data?${params.toString()}`);
        if (!res.ok) throw new Error('Gagal memuat pratinjau laporan.');
        const json = (await res.json()) as {
          items?: RecapExportItem[];
          rows?: BudgetRowRecord[];
        };
        if (reportType === 'detail') {
          setPreviewRows(json.rows ?? []);
          setPreviewRecap([]);
        } else {
          setPreviewRecap(json.items ?? []);
          setPreviewRows([]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat laporan.');
      } finally {
        setLoading(false);
      }
    };
    void loadPreview();
  }, [activeSubmenu, reportType, filters, refreshTrigger]);

  const loadRealisasi = useCallback(async () => {
    setLoadingRealisasi(true);
    setRealisasiError('');
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      params.set('dimension', realisasiDim);
      const res = await authFetch(`/api/realisasi?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat laporan realisasi anggaran.');
      }
      const json = (await res.json()) as RealisasiResponse;
      setRealisasiData(json);
      setRealisasiPage(1);
    } catch (err) {
      setRealisasiError(err instanceof Error ? err.message : 'Gagal memuat data realisasi.');
    } finally {
      setLoadingRealisasi(false);
    }
  }, [filters, realisasiDim]);

  useEffect(() => {
    if (activeSubmenu === 'realisasi') {
      void loadRealisasi();
    }
  }, [activeSubmenu, loadRealisasi, refreshTrigger]);

  const activeMeta = REPORT_TYPES.find((r) => r.id === reportType) ?? REPORT_TYPES[0];
  const activeRealisasiDimLabel =
    REALISASI_DIMENSIONS.find((d) => d.id === realisasiDim)?.label ?? 'Perangkat Daerah';

  const handleExportExcel = async () => {
    setExporting(true);
    setError('');
    try {
      const summary = buildFilterSummary();
      if (reportType === 'detail') {
        await exportDetailExcel({
          rows: previewRows,
          title: activeMeta.label,
          filterSummary: summary,
          settings,
          filename: `Laporan_Rincian_Anggaran_${Date.now()}.xlsx`,
        });
      } else {
        await exportRecapExcel({
          items: previewRecap,
          title: activeMeta.label,
          dimensionLabel: activeMeta.label.replace('Rekapitulasi ', ''),
          extra1Label: activeMeta.extra1,
          extra2Label: activeMeta.extra2,
          filterSummary: summary,
          settings,
          filename: `Laporan_${reportType}_${Date.now()}.xlsx`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor laporan Excel.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = () => {
    setError('');
    try {
      const summary = buildFilterSummary();
      if (reportType === 'detail') {
        exportDetailPdf({
          rows: previewRows,
          title: activeMeta.label,
          filterSummary: summary,
          settings,
          filename: `Laporan_Rincian_Anggaran_${Date.now()}.pdf`,
        });
      } else {
        exportRecapPdf({
          items: previewRecap,
          title: activeMeta.label,
          dimensionLabel: activeMeta.label.replace('Rekapitulasi ', ''),
          extra1Label: activeMeta.extra1,
          filterSummary: summary,
          settings,
          filename: `Laporan_${reportType}_${Date.now()}.pdf`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor laporan PDF.');
    }
  };

  const filteredRealisasiItems = useMemo(() => {
    const list = realisasiData?.items ?? [];
    const term = realisasiSearch.trim().toLowerCase();
    return list.filter((it) => {
      if (realisasiStatusFilter === 'sudah' && it.realisasi <= 0) return false;
      if (realisasiStatusFilter === 'belum' && it.realisasi > 0) return false;
      if (realisasiStatusFilter === 'rendah' && it.persenSerapan >= 50) return false;
      if (!term) return true;
      return (
        it.kode.toLowerCase().includes(term) ||
        it.nama.toLowerCase().includes(term) ||
        it.catatan.toLowerCase().includes(term)
      );
    });
  }, [realisasiData, realisasiSearch, realisasiStatusFilter]);

  const realisasiPageSize = 50;
  const totalRealisasiPages = Math.max(1, Math.ceil(filteredRealisasiItems.length / realisasiPageSize));
  const pagedRealisasiItems = useMemo(() => {
    const start = (realisasiPage - 1) * realisasiPageSize;
    return filteredRealisasiItems.slice(start, start + realisasiPageSize);
  }, [filteredRealisasiItems, realisasiPage]);

  const startEditRow = (it: RealisasiItem) => {
    const key = `${it.kode}::${it.nama}`;
    setEditingKey(key);
    setEditAmount(it.realisasi > 0 ? String(it.realisasi) : '');
    setEditCatatan(it.catatan);
    setRealisasiError('');
    setRealisasiNotice('');
  };

  const handleSaveRealisasi = async (it: RealisasiItem) => {
    if (!realisasiData || !canEditRealisasi) return;
    const key = `${it.kode}::${it.nama}`;
    let numericVal = 0;
    if (editAmount.trim() !== '') {
      const parsed = parseCurrencyCell(editAmount.trim());
      if (!parsed.ok || parsed.numeric < 0) {
        setRealisasiError('Nominal realisasi harus berupa angka 0 atau lebih besar.');
        return;
      }
      numericVal = parsed.numeric;
    }

    setSavingKey(key);
    setRealisasiError('');
    setRealisasiNotice('');
    try {
      const res = await authFetch('/api/realisasi', {
        method: 'PUT',
        body: JSON.stringify({
          tahunAnggaran: realisasiData.tahunAnggaran,
          dimensi: realisasiDim,
          kode: it.kode,
          nama: it.nama,
          jumlahRealisasi: numericVal,
          catatan: editCatatan.trim(),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal menyimpan realisasi anggaran.');
      }
      setEditingKey(null);
      setRealisasiNotice(`Realisasi untuk "${it.nama}" berhasil disimpan ke PostgreSQL.`);
      await loadRealisasi();
    } catch (err) {
      setRealisasiError(err instanceof Error ? err.message : 'Gagal menyimpan realisasi.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleResetRealisasi = async (it: RealisasiItem) => {
    if (!realisasiData || !canEditRealisasi) return;
    const key = `${it.kode}::${it.nama}`;
    setSavingKey(key);
    setRealisasiError('');
    setRealisasiNotice('');
    try {
      const res = await authFetch('/api/realisasi', {
        method: 'DELETE',
        body: JSON.stringify({
          tahunAnggaran: realisasiData.tahunAnggaran,
          dimensi: realisasiDim,
          kode: it.kode,
          nama: it.nama,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal mereset realisasi.');
      }
      setEditingKey(null);
      setRealisasiNotice(`Realisasi "${it.nama}" telah direset ke Rp 0.`);
      await loadRealisasi();
    } catch (err) {
      setRealisasiError(err instanceof Error ? err.message : 'Gagal mereset realisasi.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleExportRealisasiExcel = async () => {
    if (!realisasiData) return;
    setExportingRealisasi(true);
    setRealisasiError('');
    try {
      await exportRealisasiExcel({
        items: filteredRealisasiItems,
        tahunAnggaran: realisasiData.tahunAnggaran,
        dimensionLabel: activeRealisasiDimLabel,
        filterSummary: buildFilterSummary(),
        settings,
        filename: `Laporan_Realisasi_${realisasiDim}_TA_${realisasiData.tahunAnggaran}.xlsx`,
      });
    } catch (err) {
      setRealisasiError(
        err instanceof Error ? err.message : 'Gagal mengekspor Excel realisasi anggaran.',
      );
    } finally {
      setExportingRealisasi(false);
    }
  };

  const handleExportRealisasiPdf = () => {
    if (!realisasiData) return;
    setRealisasiError('');
    try {
      exportRealisasiPdf({
        items: filteredRealisasiItems,
        tahunAnggaran: realisasiData.tahunAnggaran,
        dimensionLabel: activeRealisasiDimLabel,
        filterSummary: buildFilterSummary(),
        settings,
        filename: `Laporan_Realisasi_${realisasiDim}_TA_${realisasiData.tahunAnggaran}.pdf`,
      });
    } catch (err) {
      setRealisasiError(
        err instanceof Error ? err.message : 'Gagal mengekspor PDF realisasi anggaran.',
      );
    }
  };

  const totalCount = reportType === 'detail' ? previewRows.length : previewRecap.length;
  const totalAmount =
    reportType === 'detail'
      ? previewRows.reduce((s, r) => s + (Number(r.jumlah) || 0), 0)
      : previewRecap.reduce((s, r) => s + r.total, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Laporan dan Export</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cetak laporan anggaran terformat (.xlsx / PDF) dan pantau realisasi belanja terhadap pagu
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveSubmenu('export')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubmenu === 'export'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileOutput className="w-3.5 h-3.5" />
            <span>Laporan & Export</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubmenu('realisasi')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubmenu === 'realisasi'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Realisasi Anggaran</span>
          </button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        options={filterOptions}
        onChange={onChangeFilters}
        onReset={onResetFilters}
      />

      {activeSubmenu === 'export' ? (
        <>
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
              {error}
            </div>
          )}

          {/* Pilihan Jenis Laporan & Tombol Export */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pilih Jenis Laporan
                </label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                >
                  {REPORT_TYPES.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-6 flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={loading || exporting || totalCount === 0}
                  onClick={() => void handleExportExcel()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Export Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  disabled={loading || exporting || totalCount === 0}
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="w-4 h-4" />
                  <span>Export PDF Siap Cetak</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div>
                Kop Laporan:{' '}
                <span className="font-semibold text-slate-900">
                  {settings?.namaPemda || 'Pemerintah Daerah'}
                </span>{' '}
                · Baris: <span className="font-mono font-semibold">{formatAngka(totalCount)}</span>
              </div>
              <div>
                Total Nilai Laporan:{' '}
                <span className="font-mono tabular-nums font-bold text-teal-800">
                  {formatRupiah(totalAmount, true)}
                </span>
              </div>
            </div>
          </div>

          {/* Pratinjau Cetak */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Pratinjau Data Laporan ({activeMeta.label})
              </span>
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                <Download className="w-3.5 h-3.5" />
                Maksimal 100 baris ditampilkan pada pratinjau
              </span>
            </div>

            <div className="overflow-x-auto">
              {loading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Menyiapkan data laporan...
                </div>
              ) : totalCount === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Tidak ada data anggaran untuk dicetak sesuai filter saat ini.
                </div>
              ) : reportType === 'detail' ? (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">No</th>
                      <th className="px-3 py-2 text-left">Perangkat Daerah</th>
                      <th className="px-3 py-2 text-left">Sub Kegiatan</th>
                      <th className="px-3 py-2 text-left">Akun</th>
                      <th className="px-3 py-2 text-left">Paket / Kelompok</th>
                      <th className="px-3 py-2 text-right">Jumlah (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 100).map((r, i) => (
                      <tr key={r.id} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono text-slate-400">{r.noUrut ?? i + 1}</td>
                        <td className="px-3 py-2">{r.perangkatDaerah}</td>
                        <td className="px-3 py-2">{r.subKegiatan}</td>
                        <td className="px-3 py-2">
                          <span className="font-mono text-[11px] text-slate-500 mr-1">
                            {r.kodeAkun}
                          </span>
                          {r.akun}
                        </td>
                        <td className="px-3 py-2">{r.namaPaketKelompok}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatRupiah(r.jumlah, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left w-10">No</th>
                      <th className="px-3 py-2 text-left">Kode</th>
                      <th className="px-3 py-2 text-left">Uraian</th>
                      <th className="px-3 py-2 text-left">{activeMeta.extra1}</th>
                      <th className="px-3 py-2 text-right">Rekening</th>
                      <th className="px-3 py-2 text-right">Anggaran (Rp)</th>
                      <th className="px-3 py-2 text-right">Porsi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRecap.slice(0, 100).map((item, idx) => (
                      <tr key={`${item.kode}-${idx}`} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono text-slate-400">{idx + 1}</td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{item.kode || '-'}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{item.nama}</td>
                        <td className="px-3 py-2 text-slate-600">{item.extra1 || '-'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatAngka(item.jumlahRekening)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatRupiah(item.total, true)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-teal-800">
                          {item.persentase.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      ) : (
        /* Submenu 2: Realisasi Anggaran */
        <div className="space-y-5">
          {realisasiError && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
              {realisasiError}
            </div>
          )}

          {realisasiNotice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{realisasiNotice}</span>
            </div>
          )}

          {/* Kartu Ringkasan Realisasi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-medium text-slate-500">
                Total Pagu Anggaran · TA {realisasiData?.tahunAnggaran ?? filters.tahunAnggaran ?? settings?.tahunAnggaranAktif ?? 2026}
              </div>
              <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatRupiah(realisasiData?.ringkasan.totalPagu ?? 0)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {formatAngka(realisasiData?.ringkasan.jumlahItem ?? 0)} uraian {activeRealisasiDimLabel.toLowerCase()}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-medium text-slate-500">Total Realisasi Belanja</div>
              <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-teal-800">
                {formatRupiah(realisasiData?.ringkasan.totalRealisasi ?? 0)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {formatAngka(realisasiData?.ringkasan.jumlahTerealisasi ?? 0)} pos sudah terealisasi
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-medium text-slate-500">Sisa Pagu Anggaran</div>
              <div
                className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
                  (realisasiData?.ringkasan.totalSisa ?? 0) < 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {formatRupiah(realisasiData?.ringkasan.totalSisa ?? 0)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Selisih Pagu dikurangi Realisasi
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-medium text-slate-500">Persentase Serapan Total</div>
              <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                {(realisasiData?.ringkasan.persenSerapanTotal ?? 0).toFixed(2)}%
              </div>
              <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    (realisasiData?.ringkasan.persenSerapanTotal ?? 0) > 100
                      ? 'bg-red-600'
                      : 'bg-teal-700'
                  }`}
                  style={{
                    width: `${Math.min(Math.max(realisasiData?.ringkasan.persenSerapanTotal ?? 0, 0), 100)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Panel Kontrol Realisasi & Export LRA */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dimensi Laporan Realisasi
                </label>
                <select
                  value={realisasiDim}
                  onChange={(e) => {
                    setRealisasiDim(e.target.value);
                    setEditingKey(null);
                  }}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                >
                  {REALISASI_DIMENSIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status Serapan
                </label>
                <select
                  value={realisasiStatusFilter}
                  onChange={(e) => {
                    setRealisasiStatusFilter(
                      e.target.value as 'all' | 'sudah' | 'belum' | 'rendah',
                    );
                    setRealisasiPage(1);
                  }}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                >
                  <option value="all">Semua Uraian</option>
                  <option value="sudah">Sudah Ada Realisasi (&gt; Rp 0)</option>
                  <option value="belum">Belum Terealisasi (Rp 0)</option>
                  <option value="rendah">Serapan Rendah (&lt; 50%)</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Cari Kode / Uraian / Catatan
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={realisasiSearch}
                    onChange={(e) => {
                      setRealisasiSearch(e.target.value);
                      setRealisasiPage(1);
                    }}
                    placeholder="Ketik kata kunci..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="lg:col-span-3 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={loadingRealisasi || exportingRealisasi || filteredRealisasiItems.length === 0}
                  onClick={() => void handleExportRealisasiExcel()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel LRA</span>
                </button>
                <button
                  type="button"
                  disabled={loadingRealisasi || exportingRealisasi || filteredRealisasiItems.length === 0}
                  onClick={handleExportRealisasiPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF LRA</span>
                </button>
              </div>
            </div>

            {!canEditRealisasi && (
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Anda masuk sebagai Viewer. Input dan pembaruan angka realisasi anggaran hanya dapat dilakukan oleh Admin atau Operator.
              </div>
            )}
          </div>

          {/* Tabel Laporan Realisasi Anggaran */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Laporan Realisasi Anggaran — {activeRealisasiDimLabel} (TA {realisasiData?.tahunAnggaran ?? '-'})
              </span>
              <span className="text-[11px] text-slate-500">
                Menampilkan {formatAngka(filteredRealisasiItems.length)} uraian · Klik Ubah untuk mencatat realisasi
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-10">No</th>
                    <th className="px-3 py-2.5 text-left">Kode</th>
                    <th className="px-3 py-2.5 text-left">{activeRealisasiDimLabel}</th>
                    <th className="px-3 py-2.5 text-right">Pagu Anggaran</th>
                    <th className="px-3 py-2.5 text-right">Realisasi</th>
                    <th className="px-3 py-2.5 text-right">Sisa Pagu</th>
                    <th className="px-3 py-2.5 text-right w-28">Serapan</th>
                    <th className="px-3 py-2.5 text-left">Catatan / No. SP2D</th>
                    {canEditRealisasi && <th className="px-3 py-2.5 text-right w-36">Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {loadingRealisasi ? (
                    <tr>
                      <td colSpan={canEditRealisasi ? 9 : 8} className="py-12 text-center text-slate-400">
                        Memuat data pagu dan realisasi anggaran...
                      </td>
                    </tr>
                  ) : pagedRealisasiItems.length === 0 ? (
                    <tr>
                      <td colSpan={canEditRealisasi ? 9 : 8} className="py-12 text-center text-slate-400">
                        Tidak ada pos anggaran yang sesuai filter untuk tahun anggaran ini.
                      </td>
                    </tr>
                  ) : (
                    pagedRealisasiItems.map((it, idx) => {
                      const rowKey = `${it.kode}::${it.nama}`;
                      const isEditing = editingKey === rowKey;
                      const isSaving = savingKey === rowKey;
                      const rowNo = (realisasiPage - 1) * realisasiPageSize + idx + 1;

                      return (
                        <tr key={rowKey} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-mono text-slate-400">{rowNo}</td>
                          <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-600">
                            {it.kode || '-'}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900">{it.nama}</div>
                            <div className="text-[11px] text-slate-400">
                              {formatAngka(it.jumlahRekening)} rekening
                              {it.updatedByEmail ? ` · Diperbarui oleh ${it.updatedByEmail}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                            {formatRupiah(it.pagu)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editAmount}
                                onChange={(e) => setEditAmount(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveRealisasi(it);
                                  if (e.key === 'Escape') setEditingKey(null);
                                }}
                                placeholder="0"
                                className="w-36 px-2 py-1 text-right text-xs font-mono border border-teal-600 rounded bg-white focus:outline-none"
                              />
                            ) : (
                              <span
                                className={
                                  it.realisasi > 0 ? 'font-semibold text-teal-800' : 'text-slate-400'
                                }
                              >
                                {formatRupiah(it.realisasi)}
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                              it.sisa < 0 ? 'text-red-700 font-semibold' : 'text-slate-700'
                            }`}
                          >
                            {formatRupiah(it.sisa)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="font-mono tabular-nums font-semibold text-slate-800">
                              {it.persenSerapan.toFixed(1)}%
                            </div>
                            <div className="mt-1 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  it.persenSerapan > 100
                                    ? 'bg-red-600'
                                    : it.persenSerapan >= 75
                                      ? 'bg-emerald-600'
                                      : it.persenSerapan > 0
                                        ? 'bg-teal-600'
                                        : 'bg-slate-200'
                                }`}
                                style={{ width: `${Math.min(Math.max(it.persenSerapan, 0), 100)}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editCatatan}
                                onChange={(e) => setEditCatatan(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveRealisasi(it);
                                  if (e.key === 'Escape') setEditingKey(null);
                                }}
                                placeholder="No. SP2D / keterangan..."
                                maxLength={300}
                                className="w-44 px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:border-teal-600"
                              />
                            ) : (
                              <span className="text-[11px]">{it.catatan || '-'}</span>
                            )}
                          </td>
                          {canEditRealisasi && (
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => void handleSaveRealisasi(it)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded"
                                    title="Simpan realisasi"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>Simpan</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => setEditingKey(null)}
                                    className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded"
                                    title="Batal"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => startEditRow(it)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 border border-teal-200 rounded transition-colors"
                                    title="Input atau ubah realisasi"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Ubah</span>
                                  </button>
                                  {it.realisasi > 0 && (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => void handleResetRealisasi(it)}
                                      className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                      title="Reset realisasi ke Rp 0"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalRealisasiPages > 1 && (
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Halaman <span className="font-semibold">{realisasiPage}</span> dari{' '}
                  <span className="font-semibold">{totalRealisasiPages}</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={realisasiPage <= 1}
                    onClick={() => setRealisasiPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={realisasiPage >= totalRealisasiPages}
                    onClick={() => setRealisasiPage((p) => Math.min(totalRealisasiPages, p + 1))}
                    className="px-3 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
