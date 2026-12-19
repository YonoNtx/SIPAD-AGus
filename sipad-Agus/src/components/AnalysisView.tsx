import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calculator,
  Download,
  FileText,
  GitCompareArrows,
  PieChart as PieChartIcon,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/supabase.ts';
import type {
  AppSettingsRecord,
  BudgetFilters,
  FilterOptionsResponse,
} from '../types/budget.ts';
import { exportComparisonExcel, exportComparisonPdf } from '../utils/exporters.ts';
import { formatAngka, formatRupiah, formatRupiahCompact, truncateLabel } from '../utils/format.ts';
import { FilterBar } from './FilterBar.tsx';

export type AnalisisSubmenuId = 'ringkasan' | 'perbandingan';

interface AnalysisViewProps {
  filters: BudgetFilters;
  filterOptions: FilterOptionsResponse | null;
  settings: AppSettingsRecord | null;
  activeTab?: AnalisisSubmenuId;
  onChangeTab?: (tab: AnalisisSubmenuId) => void;
  onChangeFilters: (next: BudgetFilters) => void;
  onResetFilters: () => void;
  refreshTrigger: number;
}

interface AnalysisResponse {
  ringkasan: {
    totalAnggaran: number;
    totalRekening: number;
    rataRataPerRekening: number;
    nilaiRekeningTertinggi: number;
    konsentrasiTop5OpdPersen: number;
    konsentrasiTop10PaketPersen: number;
  };
  jenisBelanja: Array<{
    kategori: string;
    jumlahRekening: number;
    total: number;
    persentase: number;
  }>;
  top5Opd: Array<{ kode: string; nama: string; total: number; persentase: number }>;
  top10Paket: Array<{ nama: string; kategori: string; opd: string; total: number; persentase: number }>;
  anomaliNolNegatif: Array<{
    id: string;
    noUrut: number | null;
    perangkatDaerah: string;
    subKegiatan: string;
    kodeAkun: string;
    namaPaketKelompok: string;
    jumlah: number;
  }>;
  indikasiDuplikat: Array<{
    kodePerangkatDaerah: string;
    perangkatDaerah: string;
    kodeSubKegiatan: string;
    kodeAkun: string;
    namaPaketKelompok: string;
    frekuensi: number;
    total: number;
  }>;
  matriksSumberDana: Array<{
    perangkatDaerah: string;
    sumberDana: string;
    total: number;
    count: number;
  }>;
}

interface ComparisonItem {
  kode: string;
  nama: string;
  totalTahun1: number;
  totalTahun2: number;
  rekeningTahun1: number;
  rekeningTahun2: number;
  selisih: number;
  pertumbuhanPersen: number | null;
  status: 'meningkat' | 'menurun' | 'tetap' | 'baru' | 'berhenti' | 'baseline';
  estimasiYoY: number;
}

interface ComparisonResponse {
  availableYears: number[];
  tahun1: number | null;
  tahun2: number | null;
  tahunEstimasi: number | null;
  ringkasan: {
    totalTahun1: number;
    totalTahun2: number;
    rekeningTahun1: number;
    rekeningTahun2: number;
    selisihNominal: number;
    pertumbuhanPersen: number | null;
    estimasiOtomatis: number;
  };
  jenisBelanja: Array<{
    kategori: string;
    totalTahun1: number;
    totalTahun2: number;
    selisih: number;
    pertumbuhanPersen: number | null;
  }>;
  items: ComparisonItem[];
}

type EstimationMethod = 'yoy' | 'custom_pct' | 'avg_2yr';

const COMPARISON_DIMENSIONS = [
  { id: 'perangkat_daerah', label: 'Perangkat Daerah' },
  { id: 'program', label: 'Program' },
  { id: 'kegiatan', label: 'Kegiatan' },
  { id: 'sub_kegiatan', label: 'Sub Kegiatan' },
  { id: 'sumber_dana', label: 'Sumber Dana' },
  { id: 'akun', label: 'Kode Akun' },
  { id: 'paket_kelompok', label: 'Paket / Kelompok' },
] as const;

const COLORS = ['#0F766E', '#0284C7', '#D97706', '#1D4ED8', '#475569'];

export function AnalysisView({
  filters,
  filterOptions,
  settings,
  activeTab: controlledTab,
  onChangeTab,
  onChangeFilters,
  onResetFilters,
  refreshTrigger,
}: AnalysisViewProps) {
  const [localTab, setLocalTab] = useState<AnalisisSubmenuId>('ringkasan');
  const activeTab = controlledTab ?? localTab;
  const setActiveTab = (next: AnalisisSubmenuId) => {
    setLocalTab(next);
    onChangeTab?.(next);
  };

  // State untuk Tab Ringkasan & Kualitas Data
  const [data, setData] = useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // State untuk Tab Perbandingan 2 Tahun & Estimasi
  const [compDim, setCompDim] = useState<string>('perangkat_daerah');
  const [selectedTahun1, setSelectedTahun1] = useState<number | ''>('');
  const [selectedTahun2, setSelectedTahun2] = useState<number | ''>('');
  const [compData, setCompData] = useState<ComparisonResponse | null>(null);
  const [compLoading, setCompLoading] = useState(false);
  const [compError, setCompError] = useState('');
  const [compSearch, setCompSearch] = useState('');

  // State Kalkulator Estimasi Tahun Berikutnya
  const [estMethod, setEstMethod] = useState<EstimationMethod>('yoy');
  const [globalGrowthPct, setGlobalGrowthPct] = useState<number>(5);
  const [rowAdjustments, setRowAdjustments] = useState<Record<string, string>>({});

  useEffect(() => {
    if (activeTab !== 'ringkasan') return;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([k, v]) => {
          if (v !== undefined && v !== '') params.set(k, String(v));
        });
        const qs = params.toString();
        const res = await authFetch(`/api/analysis${qs ? `?${qs}` : ''}`);
        if (!res.ok) throw new Error('Gagal memuat analisis anggaran.');
        const json = (await res.json()) as AnalysisResponse;
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat analisis.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [activeTab, filters, refreshTrigger]);

  useEffect(() => {
    if (activeTab !== 'perbandingan') return;
    const loadComparison = async () => {
      setCompLoading(true);
      setCompError('');
      try {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([k, v]) => {
          if (k !== 'tahunAnggaran' && v !== undefined && v !== '') {
            params.set(k, String(v));
          }
        });
        params.set('dimension', compDim);
        if (selectedTahun1) params.set('tahun1', String(selectedTahun1));
        if (selectedTahun2) params.set('tahun2', String(selectedTahun2));

        const res = await authFetch(`/api/analysis/comparison?${params.toString()}`);
        if (!res.ok) {
          const b = await res.json().catch(() => ({}));
          throw new Error(b.error || 'Gagal memuat perbandingan anggaran.');
        }
        const json = (await res.json()) as ComparisonResponse;
        setCompData(json);
        setRowAdjustments({});
        if (selectedTahun1 !== '' && !json.availableYears.includes(Number(selectedTahun1))) {
          setSelectedTahun1('');
        }
        if (selectedTahun2 !== '' && !json.availableYears.includes(Number(selectedTahun2))) {
          setSelectedTahun2('');
        }
      } catch (err) {
        setCompError(
          err instanceof Error ? err.message : 'Gagal memuat analisis perbandingan 2 tahun.',
        );
      } finally {
        setCompLoading(false);
      }
    };
    void loadComparison();
  }, [activeTab, filters, compDim, selectedTahun1, selectedTahun2, refreshTrigger]);

  // Hitung estimasi tahun berikutnya secara reaktif per baris sesuai metode + koreksi manual
  const computedComparisonItems = useMemo(() => {
    if (!compData) return [];
    return compData.items.map((item) => {
      const rowKey = item.kode || item.nama;
      const overrideRaw = rowAdjustments[rowKey];
      const hasOverride = overrideRaw !== undefined && overrideRaw.trim() !== '';
      const overridePct = hasOverride ? Number(overrideRaw) : null;

      let baseEstimate = item.estimasiYoY;
      if (estMethod === 'custom_pct') {
        const baseVal = item.totalTahun2 > 0 ? item.totalTahun2 : item.totalTahun1;
        baseEstimate = Math.max(0, baseVal * (1 + globalGrowthPct / 100));
      } else if (estMethod === 'avg_2yr') {
        baseEstimate =
          compData.tahun1 !== null
            ? (item.totalTahun1 + item.totalTahun2) / 2
            : item.totalTahun2;
      }

      const estimasiTahunBerikut =
        overridePct !== null && Number.isFinite(overridePct)
          ? Math.max(
              0,
              (item.totalTahun2 > 0 ? item.totalTahun2 : item.totalTahun1) *
                (1 + overridePct / 100),
            )
          : baseEstimate;

      return {
        ...item,
        rowKey,
        estimasiTahunBerikut,
      };
    });
  }, [compData, estMethod, globalGrowthPct, rowAdjustments]);

  const filteredCompItems = useMemo(() => {
    if (!compSearch.trim()) return computedComparisonItems;
    const q = compSearch.toLowerCase();
    return computedComparisonItems.filter(
      (it) => it.kode.toLowerCase().includes(q) || it.nama.toLowerCase().includes(q),
    );
  }, [computedComparisonItems, compSearch]);

  const totalEstimasiProyeksi = useMemo(
    () => computedComparisonItems.reduce((sum, it) => sum + it.estimasiTahunBerikut, 0),
    [computedComparisonItems],
  );

  const metodeLabel =
    estMethod === 'yoy'
      ? 'Pertumbuhan Historis (YoY)'
      : estMethod === 'custom_pct'
        ? `Penyesuaian Global (${globalGrowthPct >= 0 ? '+' : ''}${globalGrowthPct}%)`
        : 'Rata-Rata 2 Tahun (Moving Average)';

  const activeDimLabel =
    COMPARISON_DIMENSIONS.find((d) => d.id === compDim)?.label ?? 'Perangkat Daerah';

  const handleExportComparison = async (format: 'xlsx' | 'pdf') => {
    if (!compData || !compData.tahun2 || !compData.tahunEstimasi) return;
    setCompError('');
    try {
      const payload = {
        items: filteredCompItems.map((it) => ({
          kode: it.kode,
          nama: it.nama,
          totalTahun1: it.totalTahun1,
          totalTahun2: it.totalTahun2,
          selisih: it.selisih,
          pertumbuhanPersen: it.pertumbuhanPersen,
          estimasiTahunBerikut: it.estimasiTahunBerikut,
        })),
        tahun1: compData.tahun1,
        tahun2: compData.tahun2,
        tahunEstimasi: compData.tahunEstimasi,
        dimensionLabel: activeDimLabel,
        metodeLabel,
        settings,
      };

      if (format === 'xlsx') {
        await exportComparisonExcel({
          ...payload,
          filename: `Perbandingan_Estimasi_TA_${compData.tahunEstimasi}.xlsx`,
        });
      } else {
        exportComparisonPdf({
          ...payload,
          filename: `Perbandingan_Estimasi_TA_${compData.tahunEstimasi}.pdf`,
        });
      }
    } catch (err) {
      setCompError(
        err instanceof Error ? err.message : 'Gagal mengekspor laporan perbandingan anggaran.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Analisis Anggaran Belanja</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Komposisi belanja, pemeriksaan kualitas data, serta perbandingan 2 tahun dan estimasi tahun berikutnya
          </p>
        </div>

        {/* Sub-menu Tab Analisis Anggaran */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('ringkasan')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'ringkasan'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PieChartIcon className="w-3.5 h-3.5" />
            <span>Ringkasan & Kualitas Data</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('perbandingan')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'perbandingan'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>Perbandingan 2 Tahun & Estimasi</span>
          </button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        options={filterOptions}
        onChange={onChangeFilters}
        onReset={onResetFilters}
        yearDisabled={activeTab === 'perbandingan'}
        yearHelperText="Otomatis membandingkan 2 tahun lintas anggaran"
      />

      {activeTab === 'ringkasan' ? (
        <>
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
              {error}
            </div>
          )}

          {/* Metrik Konsentrasi & Statistik */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Rata-Rata Nilai per Rekening</div>
              <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1.5">
                {loading ? '...' : formatRupiah(data?.ringkasan.rataRataPerRekening ?? 0)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Rekening Bernilai Tertinggi</div>
              <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1.5">
                {loading ? '...' : formatRupiah(data?.ringkasan.nilaiRekeningTertinggi ?? 0)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Konsentrasi 5 OPD Terbesar</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-teal-800 mt-1">
                {loading ? '...' : `${(data?.ringkasan.konsentrasiTop5OpdPersen ?? 0).toFixed(1)}%`}
              </div>
              <div className="text-[11px] text-slate-400">dari total pagu terfilter</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Konsentrasi 10 Paket Terbesar</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-sky-700 mt-1">
                {loading ? '...' : `${(data?.ringkasan.konsentrasiTop10PaketPersen ?? 0).toFixed(1)}%`}
              </div>
              <div className="text-[11px] text-slate-400">dari total pagu terfilter</div>
            </div>
          </div>

          {/* Komposisi Jenis Belanja (Kode Akun 5.1 - 5.4) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">
                Komposisi Kelompok Jenis Belanja
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Klasifikasi berdasarkan struktur awalan Kode Akun (5.1, 5.2, 5.3, 5.4)
              </p>
              <div className="h-64">
                {data && data.jenisBelanja.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.jenisBelanja}
                        dataKey="total"
                        nameKey="kategori"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={80}
                        paddingAngle={2}
                      >
                        {data.jenisBelanja.map((item, i) => (
                          <Cell key={item.kategori} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => [formatRupiah(Number(val)), 'Anggaran']}
                        contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    {loading ? 'Memuat...' : 'Belum ada data.'}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">
                Rincian Struktur Belanja per Kelompok Akun
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold">Kelompok Belanja</th>
                      <th className="px-3 py-2 text-right font-semibold">Jml Rekening</th>
                      <th className="px-3 py-2 text-right font-semibold">Total Anggaran (Rp)</th>
                      <th className="px-3 py-2 text-right font-semibold">Porsi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.jenisBelanja ?? []).map((row, idx) => (
                      <tr key={row.kategori} className="border-b border-slate-100">
                        <td className="px-3 py-2.5 font-medium text-slate-900 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                          />
                          <span>{row.kategori}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatAngka(row.jumlahRekening)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatRupiah(row.total, true)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-teal-800">
                          {row.persentase.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Matriks Sumber Dana per OPD */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Distribusi Sumber Dana Terbesar per Perangkat Daerah
              </h2>
              <p className="text-xs text-slate-500">
                25 pasangan Perangkat Daerah dan Sumber Dana dengan alokasi anggaran tertinggi
              </p>
            </div>
            <div className="h-64">
              {data && data.matriksSumberDana.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.matriksSumberDana.slice(0, 10).map((m) => ({
                      label: `${m.perangkatDaerah.slice(0, 18)} (${m.sumberDana.slice(0, 12)})`,
                      total: m.total,
                      fullOpd: m.perangkatDaerah,
                      fullSumber: m.sumberDana,
                    }))}
                    margin={{ top: 8, right: 16, left: 10, bottom: 24 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis
                      tickFormatter={(v) => formatRupiahCompact(Number(v))}
                      tick={{ fontSize: 10, fill: '#64748B' }}
                    />
                    <Tooltip
                      formatter={(v) => [formatRupiah(Number(v)), 'Anggaran']}
                      labelFormatter={(_l, p) =>
                        p?.[0]?.payload
                          ? `${p[0].payload.fullOpd} — ${p[0].payload.fullSumber}`
                          : ''
                      }
                      contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                    />
                    <Bar dataKey="total" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  {loading ? 'Memuat...' : 'Belum ada data.'}
                </div>
              )}
            </div>
          </div>

          {/* Pemeriksaan Kualitas Data */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Rekening Bernilai Nol atau Negatif ({data?.anomaliNolNegatif.length ?? 0})
              </h2>
              <p className="text-xs text-slate-500">
                Baris dengan kolom Jumlah (Rp) bernilai &le; 0 untuk verifikasi ulang
              </p>
              <div className="overflow-x-auto max-h-72 border border-slate-200 rounded-md">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">OPD</th>
                      <th className="px-3 py-2 text-left">Akun & Paket</th>
                      <th className="px-3 py-2 text-right">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.anomaliNolNegatif ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-400">
                          Tidak ditemukan rekening bernilai nol atau negatif.
                        </td>
                      </tr>
                    ) : (
                      data!.anomaliNolNegatif.map((r) => (
                        <tr key={r.id} className="border-b border-slate-100">
                          <td className="px-3 py-2">{r.perangkatDaerah}</td>
                          <td className="px-3 py-2">
                            <span className="font-mono text-[11px] text-slate-500 mr-1">
                              {r.kodeAkun}
                            </span>
                            {r.namaPaketKelompok}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-700 font-semibold">
                            {formatRupiah(r.jumlah, true)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Kombinasi Akun & Paket Berulang ({data?.indikasiDuplikat.length ?? 0})
              </h2>
              <p className="text-xs text-slate-500">
                Kombinasi identik OPD, Sub Kegiatan, Kode Akun, dan Nama Paket yang muncul lebih dari 1 kali
              </p>
              <div className="overflow-x-auto max-h-72 border border-slate-200 rounded-md">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">OPD & Paket</th>
                      <th className="px-3 py-2 text-right">Frekuensi</th>
                      <th className="px-3 py-2 text-right">Total (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.indikasiDuplikat ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-400">
                          Tidak ditemukan kombinasi berulang pada data terfilter.
                        </td>
                      </tr>
                    ) : (
                      data!.indikasiDuplikat.map((d, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-800">{d.namaPaketKelompok}</div>
                            <div className="text-[11px] text-slate-500">
                              {d.perangkatDaerah} · <span className="font-mono">{d.kodeAkun}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                            {d.frekuensi}x
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatRupiah(d.total, true)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* TAB PERBANDINGAN 2 TAHUN TERAKHIR & ESTIMASI TAHUN BERIKUTNYA */
        <div className="space-y-6">
          {compError && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
              {compError}
            </div>
          )}

          {/* Panel Kontrol Tahun Pembanding, Dimensi, & Metode Proyeksi */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Calculator className="w-4 h-4 text-teal-700" />
                <span>Parameter Perbandingan 2 Tahun & Proyeksi Anggaran</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={compLoading || !compData || filteredCompItems.length === 0}
                  onClick={() => void handleExportComparison('xlsx')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-md whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  disabled={compLoading || !compData || filteredCompItems.length === 0}
                  onClick={() => void handleExportComparison('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 rounded-md whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Export PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tahun Dasar (Pembanding 1)
                </label>
                <select
                  value={selectedTahun1 || (compData?.tahun1 ?? '')}
                  disabled={!compData || compData.availableYears.length < 2}
                  onChange={(e) =>
                    setSelectedTahun1(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md disabled:bg-slate-100 focus:outline-none focus:border-teal-600"
                >
                  {compData && compData.availableYears.length < 2 ? (
                    <option value="">Hanya 1 tahun tersedia</option>
                  ) : (
                    (compData?.availableYears ?? []).map((th) => (
                      <option key={th} value={th}>
                        TA {th}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tahun Terbaru (Pembanding 2)
                </label>
                <select
                  value={selectedTahun2 || (compData?.tahun2 ?? '')}
                  disabled={!compData || compData.availableYears.length === 0}
                  onChange={(e) =>
                    setSelectedTahun2(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md disabled:bg-slate-100 focus:outline-none focus:border-teal-600"
                >
                  {(compData?.availableYears ?? []).map((th) => (
                    <option key={th} value={th}>
                      TA {th}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Dimensi Pengelompokan
                </label>
                <select
                  value={compDim}
                  onChange={(e) => setCompDim(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                >
                  {COMPARISON_DIMENSIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Metode Estimasi TA {compData?.tahunEstimasi ?? 'Berikutnya'}
                </label>
                <select
                  value={estMethod}
                  onChange={(e) => setEstMethod(e.target.value as EstimationMethod)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                >
                  <option value="yoy">Pertumbuhan Historis (YoY)</option>
                  <option value="custom_pct">Persentase Kustom (%)</option>
                  <option value="avg_2yr">Rata-Rata 2 Tahun</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {estMethod === 'custom_pct'
                    ? 'Asumsi Kenaikan / Penurunan (%)'
                    : 'Reset Penyesuaian Baris'}
                </label>
                {estMethod === 'custom_pct' ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min={-90}
                      max={300}
                      value={globalGrowthPct}
                      onChange={(e) => setGlobalGrowthPct(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                    />
                    <span className="text-xs font-mono text-slate-500">%</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={Object.keys(rowAdjustments).length === 0}
                    onClick={() => setRowAdjustments({})}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Penyesuaian</span>
                  </button>
                )}
              </div>
            </div>

            {compData && compData.availableYears.length === 1 && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-md p-3 text-xs">
                Database baru memiliki data untuk <span className="font-semibold">TA {compData.tahun2}</span>.
                Impor 1 tahun anggaran tambahan di menu <span className="font-semibold">Pengaturan &rarr; Import Data Excel</span> untuk melihat selisih pertumbuhan historis 2 tahun penuh. Sementara ini, estimasi tahun {compData.tahunEstimasi} tetap dapat dihitung dari pagu TA {compData.tahun2}.
              </div>
            )}
          </div>

          {!compData || compData.tahun2 === null ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
              {compLoading
                ? 'Menghitung perbandingan anggaran 2 tahun...'
                : 'Belum ada data anggaran tersimpan untuk dibandingkan.'}
            </div>
          ) : (
            <>
              {/* 4 Kartu Ringkasan 2 Tahun + Estimasi */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    {compData.tahun1 ? `Realisasi / Pagu TA ${compData.tahun1}` : 'Tahun Sebelumnya'}
                  </div>
                  <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1.5">
                    {compLoading ? '...' : formatRupiah(compData.ringkasan.totalTahun1)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {formatAngka(compData.ringkasan.rekeningTahun1)} rekening
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Pagu TA {compData.tahun2}</div>
                  <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1.5">
                    {compLoading ? '...' : formatRupiah(compData.ringkasan.totalTahun2)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {formatAngka(compData.ringkasan.rekeningTahun2)} rekening
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Perubahan YoY (2 Tahun)</div>
                  <div
                    className={`text-lg font-mono tabular-nums font-bold mt-1.5 ${
                      compData.ringkasan.selisihNominal > 0
                        ? 'text-emerald-700'
                        : compData.ringkasan.selisihNominal < 0
                          ? 'text-red-700'
                          : 'text-slate-900'
                    }`}
                  >
                    {compLoading
                      ? '...'
                      : `${compData.ringkasan.selisihNominal > 0 ? '+' : ''}${formatRupiahCompact(
                          compData.ringkasan.selisihNominal,
                        )}`}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {compData.ringkasan.pertumbuhanPersen !== null
                      ? `${compData.ringkasan.pertumbuhanPersen >= 0 ? '+' : ''}${compData.ringkasan.pertumbuhanPersen.toFixed(2)}% YoY`
                      : 'Menunggu data tahun pembanding'}
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-900 text-white rounded-lg p-4">
                  <div className="text-xs text-slate-300">
                    Estimasi Anggaran TA {compData.tahunEstimasi}
                  </div>
                  <div className="text-lg font-mono tabular-nums font-bold text-white mt-1.5">
                    {compLoading ? '...' : formatRupiah(totalEstimasiProyeksi)}
                  </div>
                  <div className="text-[11px] text-teal-300 mt-0.5 truncate">{metodeLabel}</div>
                </div>
              </div>

              {/* Grafik Perbandingan + Proyeksi Top 10 & Jenis Belanja */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
                  <div className="mb-4">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Grafik Perbandingan 2 Tahun & Proyeksi TA {compData.tahunEstimasi}
                    </h2>
                    <p className="text-xs text-slate-500">
                      10 {activeDimLabel} dengan alokasi terbesar beserta estimasi tahun berikutnya
                    </p>
                  </div>
                  <div className="h-72">
                    {computedComparisonItems.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={computedComparisonItems.slice(0, 8).map((it) => ({
                            name: truncateLabel(it.nama, 18),
                            fullName: it.nama,
                            tahun1Val: it.totalTahun1,
                            tahun2Val: it.totalTahun2,
                            estimasiVal: Math.round(it.estimasiTahunBerikut),
                          }))}
                          margin={{ top: 8, right: 12, left: 8, bottom: 20 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                          <YAxis
                            tickFormatter={(v) => formatRupiahCompact(Number(v))}
                            tick={{ fontSize: 10, fill: '#64748B' }}
                          />
                          <Tooltip
                            formatter={(v) => formatRupiah(Number(v))}
                            labelFormatter={(_l, p) => p?.[0]?.payload?.fullName ?? ''}
                            contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                          />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          {compData.tahun1 && (
                            <Bar
                              dataKey="tahun1Val"
                              name={`TA ${compData.tahun1}`}
                              fill="#94A3B8"
                              radius={[3, 3, 0, 0]}
                            />
                          )}
                          <Bar
                            dataKey="tahun2Val"
                            name={`TA ${compData.tahun2}`}
                            fill="#0284C7"
                            radius={[3, 3, 0, 0]}
                          />
                          <Bar
                            dataKey="estimasiVal"
                            name={`Est. TA ${compData.tahunEstimasi ?? ''}`}
                            fill="#0F766E"
                            radius={[3, 3, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">
                        Tidak ada data untuk grafik.
                      </div>
                    )}
                  </div>
                </div>

                {/* Komparasi Jenis Belanja 5.1 - 5.4 Lintas 2 Tahun */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
                  <div className="mb-3">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Pergeseran Struktur Belanja (5.1 – 5.4)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Perbandingan kelompok jenis belanja antar 2 tahun terakhir
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-2.5 py-2 text-left font-semibold">Jenis Belanja</th>
                          {compData.tahun1 && (
                            <th className="px-2.5 py-2 text-right font-semibold">
                              TA {compData.tahun1}
                            </th>
                          )}
                          <th className="px-2.5 py-2 text-right font-semibold">
                            TA {compData.tahun2}
                          </th>
                          <th className="px-2.5 py-2 text-right font-semibold">YoY %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compData.jenisBelanja.map((j) => (
                          <tr key={j.kategori} className="border-b border-slate-100">
                            <td className="px-2.5 py-2.5 font-medium text-slate-900">
                              {j.kategori}
                            </td>
                            {compData.tahun1 && (
                              <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {formatRupiahCompact(j.totalTahun1)}
                              </td>
                            )}
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {formatRupiahCompact(j.totalTahun2)}
                            </td>
                            <td
                              className={`px-2.5 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                j.pertumbuhanPersen === null
                                  ? 'text-slate-400'
                                  : j.pertumbuhanPersen >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {j.pertumbuhanPersen !== null
                                ? `${j.pertumbuhanPersen >= 0 ? '+' : ''}${j.pertumbuhanPersen.toFixed(1)}%`
                                : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Tabel Interaktif Perbandingan & Simulasi Estimasi */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Tabel Perbandingan & Simulasi Estimasi TA {compData.tahunEstimasi}
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Ubah persentase penyesuaian (%) pada baris tertentu jika ingin menyusun proyeksi manual
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={compSearch}
                      onChange={(e) => setCompSearch(e.target.value)}
                      placeholder={`Cari kode atau nama ${activeDimLabel.toLowerCase()}...`}
                      className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                    />
                    {compSearch && (
                      <button
                        type="button"
                        onClick={() => setCompSearch('')}
                        className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 rounded"
                        aria-label="Bersihkan pencarian"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-semibold w-10">No</th>
                        <th className="px-3 py-2.5 text-left font-semibold">
                          Kode & {activeDimLabel}
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          {compData.tahun1 ? `TA ${compData.tahun1} (Rp)` : 'TA Sebelumnya'}
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          TA {compData.tahun2} (Rp)
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          Selisih YoY (Rp)
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          YoY %
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap w-28">
                          Koreksi (%)
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          Estimasi TA {compData.tahunEstimasi} (Rp)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCompItems.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-slate-400">
                            Tidak ada item perbandingan yang sesuai pencarian.
                          </td>
                        </tr>
                      ) : (
                        filteredCompItems.map((it, idx) => {
                          const statusText =
                            it.status === 'baru'
                              ? 'Baru'
                              : it.status === 'berhenti'
                                ? 'Tidak dianggarkan lagi'
                                : it.status === 'meningkat'
                                  ? 'Naik'
                                  : it.status === 'menurun'
                                    ? 'Turun'
                                    : it.status === 'tetap'
                                      ? 'Tetap'
                                      : 'Dasar proyeksi';

                          return (
                            <tr
                              key={`${it.rowKey}-${idx}`}
                              className="border-b border-slate-100 hover:bg-slate-50"
                            >
                              <td className="px-3 py-2.5 font-mono text-slate-400">{idx + 1}</td>
                              <td className="px-3 py-2.5 min-w-[240px]">
                                <div className="font-mono text-[11px] text-slate-500">
                                  {it.kode || '-'} · {statusText}
                                </div>
                                <div className="font-medium text-slate-900">{it.nama}</div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {formatRupiah(it.totalTahun1)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                                {formatRupiah(it.totalTahun2)}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                  it.selisih > 0
                                    ? 'text-emerald-700'
                                    : it.selisih < 0
                                      ? 'text-red-700'
                                      : 'text-slate-500'
                                }`}
                              >
                                {it.selisih > 0 ? '+' : ''}
                                {formatRupiah(it.selisih)}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                  it.pertumbuhanPersen === null
                                    ? 'text-slate-400'
                                    : it.pertumbuhanPersen >= 0
                                      ? 'text-emerald-700'
                                      : 'text-red-700'
                                }`}
                              >
                                {it.pertumbuhanPersen !== null
                                  ? `${it.pertumbuhanPersen >= 0 ? '+' : ''}${it.pertumbuhanPersen.toFixed(1)}%`
                                  : '-'}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <input
                                  type="number"
                                  step="0.5"
                                  min={-100}
                                  max={500}
                                  placeholder="Auto"
                                  value={rowAdjustments[it.rowKey] ?? ''}
                                  onChange={(e) =>
                                    setRowAdjustments((prev) => ({
                                      ...prev,
                                      [it.rowKey]: e.target.value,
                                    }))
                                  }
                                  className="w-20 px-2 py-1 text-right text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600"
                                />
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-teal-800 whitespace-nowrap">
                                {formatRupiah(Math.round(it.estimasiTahunBerikut))}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
