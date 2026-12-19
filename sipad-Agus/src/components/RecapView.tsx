import { Fragment, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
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
import { exportRecapExcel, exportRecapPdf } from '../utils/exporters.ts';
import { formatAngka, formatFilterSummary, formatRupiah } from '../utils/format.ts';
import { FilterBar } from './FilterBar.tsx';

export const RECAP_DIMENSIONS = [
  {
    id: 'perangkat_daerah',
    label: 'Perangkat Daerah',
    kodeLabel: 'Kode',
    colLabel: 'Perangkat Daerah',
    extra1: 'Unit & Program',
    extra2: 'Sub Kegiatan',
  },
  {
    id: 'nama_paket_kelompok',
    label: 'Paket Pekerjaan',
    kodeLabel: 'Kategori',
    colLabel: 'Nama Paket Pekerjaan / Kelompok',
    extra1: 'Perangkat Daerah',
    extra2: 'Sumber Dana',
  },
  {
    id: 'paket_kelompok',
    label: 'Kelompok Belanja',
    kodeLabel: 'Kode',
    colLabel: 'Kelompok Belanja / Paket',
    extra1: 'Paket Unik',
    extra2: 'Jml OPD',
  },
  {
    id: 'urusan',
    label: 'Urusan',
    kodeLabel: 'Kode',
    colLabel: 'Nama Urusan',
    extra1: 'Bidang Urusan',
    extra2: 'Program',
  },
  {
    id: 'bidang_urusan',
    label: 'Bidang Urusan',
    kodeLabel: 'Kode',
    colLabel: 'Nama Bidang Urusan',
    extra1: 'Urusan',
    extra2: 'Program',
  },
  {
    id: 'program',
    label: 'Program',
    kodeLabel: 'Kode',
    colLabel: 'Nama Program',
    extra1: 'Perangkat Daerah',
    extra2: 'Kegiatan',
  },
  {
    id: 'kegiatan',
    label: 'Kegiatan',
    kodeLabel: 'Kode',
    colLabel: 'Nama Kegiatan',
    extra1: 'Program',
    extra2: 'Sub Kegiatan',
  },
  {
    id: 'sub_kegiatan',
    label: 'Sub Kegiatan',
    kodeLabel: 'Kode',
    colLabel: 'Nama Sub Kegiatan',
    extra1: 'Perangkat Daerah',
    extra2: 'Kegiatan',
  },
  {
    id: 'sumber_dana',
    label: 'Sumber Dana',
    kodeLabel: 'Kode',
    colLabel: 'Sumber Dana',
    extra1: 'Jml OPD',
    extra2: 'Sub Kegiatan',
  },
  {
    id: 'akun',
    label: 'Kode Akun',
    kodeLabel: 'Kode',
    colLabel: 'Rekening Akun',
    extra1: 'Jml OPD',
    extra2: 'Sub Kegiatan',
  },
] as const;

export type RecapDimensionId = (typeof RECAP_DIMENSIONS)[number]['id'];

interface RecapViewProps {
  filters: BudgetFilters;
  filterOptions: FilterOptionsResponse | null;
  settings: AppSettingsRecord | null;
  activeDimension?: RecapDimensionId;
  onChangeDimension?: (dim: RecapDimensionId) => void;
  onChangeFilters: (next: BudgetFilters) => void;
  onResetFilters: () => void;
  refreshTrigger: number;
}

interface RecapGroupItem {
  kode: string;
  nama: string;
  extra1: string;
  extra2: string;
  jumlahRekening: number;
  total: number;
  persentase: number;
}

interface OpdUnitBreakdownItem {
  kodePerangkatDaerah: string;
  perangkatDaerah: string;
  jumlahUnit: number;
  jumlahProgram: number;
  jumlahKegiatan: number;
  jumlahSubKegiatan: number;
  jumlahPaket: number;
  jumlahRekening: number;
  total: number;
  persentase: number;
  units: Array<{
    kodeUnit: string;
    unit: string;
    jumlahProgram: number;
    jumlahSubKegiatan: number;
    jumlahRekening: number;
    total: number;
    persentaseOpd: number;
  }>;
}

function buildQuery(filters: BudgetFilters, extra: Record<string, string | number>): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== '') params.set(k, String(v));
  });
  Object.entries(extra).forEach(([k, v]) => {
    params.set(k, String(v));
  });
  return params.toString();
}

export function RecapView({
  filters,
  filterOptions,
  settings,
  activeDimension,
  onChangeDimension,
  onChangeFilters,
  onResetFilters,
  refreshTrigger,
}: RecapViewProps) {
  const [localDimension, setLocalDimension] = useState<RecapDimensionId>('perangkat_daerah');
  const dimension = activeDimension ?? localDimension;
  const setDimension = (next: RecapDimensionId) => {
    setLocalDimension(next);
    onChangeDimension?.(next);
  };

  const [searchLocal, setSearchLocal] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 500;
  const [totalGroups, setTotalGroups] = useState(0);
  const [items, setItems] = useState<RecapGroupItem[]>([]);
  const [grandTotal, setGrandTotal] = useState(0);
  const [opdItems, setOpdItems] = useState<OpdUnitBreakdownItem[]>([]);
  const [expandedOpd, setExpandedOpd] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Drill-down modal state
  const [drillTitle, setDrillTitle] = useState('');
  const [drillRows, setDrillRows] = useState<BudgetRowRecord[]>([]);
  const [loadingDrill, setLoadingDrill] = useState(false);
  const [drillError, setDrillError] = useState('');

  useEffect(() => {
    setSearchLocal('');
    setPage(1);
  }, [dimension]);

  useEffect(() => {
    setPage(1);
  }, [filters]);

  useEffect(() => {
    if (!drillTitle) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrillTitle('');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drillTitle]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        if (dimension === 'perangkat_daerah') {
          const qs = buildQuery(filters, {});
          const res = await authFetch(`/api/recap/opd${qs ? `?${qs}` : ''}`);
          if (!res.ok) throw new Error('Gagal memuat rekapitulasi perangkat daerah.');
          const json = (await res.json()) as {
            items: OpdUnitBreakdownItem[];
            grandTotal: number;
          };
          setOpdItems(json.items);
          setTotalGroups(json.items.length);
          setGrandTotal(json.grandTotal);
        } else {
          const qs = buildQuery(filters, {
            dimension,
            page,
            pageSize,
          });
          const res = await authFetch(`/api/recap?${qs}`);
          if (!res.ok) throw new Error('Gagal memuat data rekapitulasi.');
          const json = (await res.json()) as {
            items: RecapGroupItem[];
            totalGroups?: number;
            grandTotal: number;
          };
          setItems(json.items);
          setTotalGroups(json.totalGroups ?? json.items.length);
          setGrandTotal(json.grandTotal);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [dimension, filters, page, refreshTrigger]);

  const activeDimMeta =
    RECAP_DIMENSIONS.find((d) => d.id === dimension) ?? RECAP_DIMENSIONS[0];

  const filteredItems = items.filter((it) => {
    if (!searchLocal.trim()) return true;
    const q = searchLocal.toLowerCase();
    return (
      it.kode.toLowerCase().includes(q) ||
      it.nama.toLowerCase().includes(q) ||
      it.extra1.toLowerCase().includes(q) ||
      it.extra2.toLowerCase().includes(q)
    );
  });

  const filteredOpdItems = opdItems.filter((opd) => {
    if (!searchLocal.trim()) return true;
    const q = searchLocal.toLowerCase();
    return (
      opd.kodePerangkatDaerah.toLowerCase().includes(q) ||
      opd.perangkatDaerah.toLowerCase().includes(q) ||
      opd.units.some((u) => u.unit.toLowerCase().includes(q))
    );
  });

  const openDrillDown = async (title: string, extraFilters: Partial<BudgetFilters>) => {
    setDrillTitle(title);
    setLoadingDrill(true);
    setDrillError('');
    setDrillRows([]);
    try {
      const merged: BudgetFilters = { ...filters, ...extraFilters };
      const qs = buildQuery(merged, { page: 1, pageSize: 100, sortBy: 'jumlah', sortDir: 'desc' });
      const res = await authFetch(`/api/budget/rows?${qs}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat rincian rekening.');
      }
      const json = (await res.json()) as { rows: BudgetRowRecord[] };
      setDrillRows(json.rows);
    } catch (err) {
      setDrillError(err instanceof Error ? err.message : 'Gagal memuat rincian rekening.');
    } finally {
      setLoadingDrill(false);
    }
  };

  const handleExportRecap = async (format: 'xlsx' | 'pdf') => {
    const filterLabel = formatFilterSummary(filters);
    const title = `Rekapitulasi Anggaran — ${activeDimMeta.label}`;
    setError('');

    try {
      if (dimension === 'perangkat_daerah') {
        const mapped = filteredOpdItems.map((o) => ({
          kode: o.kodePerangkatDaerah,
          nama: o.perangkatDaerah,
          extra1: `${o.jumlahUnit} Unit · ${o.jumlahProgram} Prog`,
          extra2: `${o.jumlahSubKegiatan} Sub Keg`,
          jumlahRekening: o.jumlahRekening,
          total: o.total,
          persentase: o.persentase,
        }));
        if (format === 'xlsx') {
          await exportRecapExcel({
            items: mapped,
            title,
            dimensionLabel: activeDimMeta.colLabel,
            extra1Label: activeDimMeta.extra1,
            extra2Label: activeDimMeta.extra2,
            filterSummary: filterLabel,
            settings,
            filename: `Rekap_Perangkat_Daerah_${Date.now()}.xlsx`,
          });
        } else {
          exportRecapPdf({
            items: mapped,
            title,
            dimensionLabel: activeDimMeta.colLabel,
            extra1Label: activeDimMeta.extra1,
            filterSummary: filterLabel,
            settings,
            filename: `Rekap_Perangkat_Daerah_${Date.now()}.pdf`,
          });
        }
        return;
      }

      if (format === 'xlsx') {
        await exportRecapExcel({
          items: filteredItems,
          title,
          dimensionLabel: activeDimMeta.colLabel,
          extra1Label: activeDimMeta.extra1,
          extra2Label: activeDimMeta.extra2,
          filterSummary: filterLabel,
          settings,
          filename: `Rekap_${dimension}_${Date.now()}.xlsx`,
        });
      } else {
        exportRecapPdf({
          items: filteredItems,
          title,
          dimensionLabel: activeDimMeta.colLabel,
          extra1Label: activeDimMeta.extra1,
          filterSummary: filterLabel,
          settings,
          filename: `Rekap_${dimension}_${Date.now()}.pdf`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor data rekapitulasi.');
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalGroups / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Rekapitulasi Anggaran</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pengelompokan anggaran menurut perangkat daerah, paket pekerjaan, kelompok belanja, urusan, program, kegiatan, sumber dana, dan akun
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportRecap('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportRecap('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        options={filterOptions}
        onChange={onChangeFilters}
        onReset={onResetFilters}
      />

      {/* Tab Pengelompokan Terpadu */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-2">
        {RECAP_DIMENSIONS.map((dim) => (
          <button
            key={dim.id}
            type="button"
            onClick={() => setDimension(dim.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              dimension === dim.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {dim.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
          {error}
        </div>
      )}

      {/* Search & Total Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchLocal}
            onChange={(e) => setSearchLocal(e.target.value)}
            placeholder={`Cari ${activeDimMeta.label.toLowerCase()}...`}
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
          />
        </div>
        <div className="text-xs text-slate-600">
          Total Anggaran:{' '}
          <span className="font-mono tabular-nums font-bold text-slate-900">
            {formatRupiah(grandTotal, true)}
          </span>
        </div>
      </div>

      {/* Tab Perangkat Daerah (Hierarki OPD -> Unit Kerja) */}
      {dimension === 'perangkat_daerah' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold w-10"></th>
                  <th className="px-3 py-2.5 text-left font-semibold">Kode & Perangkat Daerah</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unit</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Program</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Sub Keg</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Rekening</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total Anggaran (Rp)</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Porsi</th>
                  <th className="px-3 py-2.5 text-center font-semibold w-14">Rincian</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Menyusun rekapitulasi perangkat daerah...
                    </td>
                  </tr>
                ) : filteredOpdItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Tidak ada data perangkat daerah untuk ditampilkan.
                    </td>
                  </tr>
                ) : (
                  filteredOpdItems.map((opd) => {
                    const isOpen = !!expandedOpd[opd.kodePerangkatDaerah];
                    return (
                      <Fragment key={opd.kodePerangkatDaerah}>
                        <tr className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOpd((prev) => ({
                                  ...prev,
                                  [opd.kodePerangkatDaerah]: !prev[opd.kodePerangkatDaerah],
                                }))
                              }
                              className="p-1 text-slate-500 hover:text-slate-900 rounded"
                            >
                              {isOpen ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono text-[11px] text-slate-500">
                              {opd.kodePerangkatDaerah}
                            </div>
                            <div className="font-semibold text-slate-900">
                              {opd.perangkatDaerah}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatAngka(opd.jumlahUnit)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatAngka(opd.jumlahProgram)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatAngka(opd.jumlahSubKegiatan)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatAngka(opd.jumlahRekening)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatRupiah(opd.total, true)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-teal-800">
                            {opd.persentase.toFixed(2)}%
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                void openDrillDown(
                                  `${opd.kodePerangkatDaerah} — ${opd.perangkatDaerah}`,
                                  { kodePerangkatDaerah: opd.kodePerangkatDaerah },
                                )
                              }
                              className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded"
                              title="Lihat rincian rekening OPD"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                        {isOpen &&
                          opd.units.map((u) => (
                            <tr
                              key={`${opd.kodePerangkatDaerah}-${u.kodeUnit}`}
                              className="border-b border-slate-100 bg-slate-50/70 text-[11px]"
                            >
                              <td className="px-3 py-2"></td>
                              <td className="px-3 py-2 pl-7">
                                <span className="font-mono text-slate-500 mr-2">{u.kodeUnit}</span>
                                <span className="text-slate-800 font-medium">{u.unit}</span>
                              </td>
                              <td className="px-3 py-2 text-right text-slate-400">-</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatAngka(u.jumlahProgram)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatAngka(u.jumlahSubKegiatan)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatAngka(u.jumlahRekening)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                                {formatRupiah(u.total, true)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                                {u.persentaseOpd.toFixed(1)}% OPD
                              </td>
                              <td className="px-3 py-2 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openDrillDown(`${u.kodeUnit} — ${u.unit}`, {
                                      kodePerangkatDaerah: opd.kodePerangkatDaerah,
                                      kodeUnit: u.kodeUnit,
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded"
                                  title="Lihat rincian rekening unit"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Table Rekapitulasi Paket Pekerjaan, Kelompok Belanja, Urusan, Program, Kegiatan, Sumber Dana, Akun */
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold w-10">No</th>
                  <th className="px-3 py-2.5 text-left font-semibold">{activeDimMeta.kodeLabel}</th>
                  <th className="px-3 py-2.5 text-left font-semibold">{activeDimMeta.colLabel}</th>
                  <th className="px-3 py-2.5 text-left font-semibold">{activeDimMeta.extra1}</th>
                  <th className="px-3 py-2.5 text-left font-semibold">{activeDimMeta.extra2}</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Rekening</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total Anggaran (Rp)</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Porsi</th>
                  <th className="px-3 py-2.5 text-center font-semibold w-14">Rincian</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Menyusun data rekapitulasi...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Tidak ada data yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => (
                    <tr
                      key={`${item.kode}-${item.nama}-${idx}`}
                      className="border-b border-slate-100 hover:bg-slate-50"
                    >
                      <td className="px-3 py-2.5 font-mono text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {item.kode || '-'}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 min-w-[220px]">
                        {item.nama}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{item.extra1}</td>
                      <td className="px-3 py-2.5 text-slate-600">{item.extra2}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {formatAngka(item.jumlahRekening)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatRupiah(item.total, true)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-teal-800">
                        {item.persentase.toFixed(2)}%
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            const extra: Partial<BudgetFilters> = {};
                            if (dimension === 'program') extra.kodeProgram = item.kode;
                            else if (dimension === 'kegiatan') extra.kodeKegiatan = item.kode;
                            else if (dimension === 'sub_kegiatan')
                              extra.kodeSubKegiatan = item.kode;
                            else if (dimension === 'sumber_dana') extra.kodeSumberDana = item.kode;
                            else if (dimension === 'akun') extra.kodeAkun = item.kode;
                            else if (dimension === 'urusan') extra.kodeUrusan = item.kode;
                            else if (dimension === 'bidang_urusan')
                              extra.kodeBidangUrusan = item.kode;
                            else if (dimension === 'paket_kelompok')
                              extra.paketKelompok = item.nama;
                            else if (dimension === 'nama_paket_kelompok')
                              extra.search = item.nama;
                            void openDrillDown(`${item.kode} — ${item.nama}`, extra);
                          }}
                          className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded"
                          title="Lihat rincian rekening"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Menampilkan halaman <span className="font-semibold">{page}</span> dari{' '}
                <span className="font-semibold">{totalPages}</span> ({formatAngka(totalGroups)}{' '}
                kelompok)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Drill-down Rincian Rekening */}
      {drillTitle && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDrillTitle('')}
        >
          <div
            className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Rincian Rekening: {drillTitle}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Menampilkan hingga 100 baris rekening terbesar dalam kelompok ini
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillTitle('')}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto p-4">
              {loadingDrill ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Memuat rincian rekening...
                </div>
              ) : drillError ? (
                <div className="bg-red-50 border border-red-200 text-red-800 rounded-md p-3 text-xs">
                  {drillError}
                </div>
              ) : drillRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Tidak ada baris rekening pada kelompok ini.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-2 text-left">OPD</th>
                      <th className="px-2.5 py-2 text-left">Sub Kegiatan</th>
                      <th className="px-2.5 py-2 text-left">Akun</th>
                      <th className="px-2.5 py-2 text-left">Nama Paket</th>
                      <th className="px-2.5 py-2 text-right">Jumlah (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drillRows.map((r) => (
                      <tr key={r.id} className="border-b border-slate-100">
                        <td className="px-2.5 py-2">{r.perangkatDaerah}</td>
                        <td className="px-2.5 py-2">{r.subKegiatan}</td>
                        <td className="px-2.5 py-2">
                          <span className="font-mono text-[11px] text-slate-500 mr-1">
                            {r.kodeAkun}
                          </span>
                          {r.akun}
                        </td>
                        <td className="px-2.5 py-2">{r.namaPaketKelompok}</td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatRupiah(r.jumlah, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
