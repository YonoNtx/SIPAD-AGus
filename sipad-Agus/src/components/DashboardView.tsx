import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileSpreadsheet, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/supabase.ts';
import type {
  BudgetFilters,
  DashboardSummaryResponse,
  FilterOptionsResponse,
} from '../types/budget.ts';
import {
  formatAngka,
  formatRupiah,
  formatRupiahCompact,
  truncateLabel,
} from '../utils/format.ts';
import { FilterBar } from './FilterBar.tsx';

interface DashboardViewProps {
  filters: BudgetFilters;
  filterOptions: FilterOptionsResponse | null;
  userRole?: string;
  onChangeFilters: (next: BudgetFilters) => void;
  onResetFilters: () => void;
  onNavigateToImport: () => void;
  refreshTrigger: number;
}

const CHART_COLORS = [
  '#0F766E',
  '#0284C7',
  '#1D4ED8',
  '#0D9488',
  '#0369A1',
  '#334155',
  '#D97706',
  '#475569',
];

function buildQueryString(filters: BudgetFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== '') params.set(k, String(v));
  });
  return params.toString();
}

export function DashboardView({
  filters,
  filterOptions,
  userRole = 'viewer',
  onChangeFilters,
  onResetFilters,
  onNavigateToImport,
  refreshTrigger,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = buildQueryString(filters);
      const res = await authFetch(`/api/dashboard${qs ? `?${qs}` : ''}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat data dashboard.');
      }
      const json = (await res.json()) as DashboardSummaryResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan memuat dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, [filters, refreshTrigger]);

  const statCards = [
    {
      label: 'Total Anggaran Belanja',
      value: data ? formatRupiah(data.stats.totalAnggaran) : 'Rp 0',
      sub: data ? formatRupiahCompact(data.stats.totalAnggaran) : '-',
      highlight: true,
    },
    {
      label: 'Jumlah Perangkat Daerah',
      value: formatAngka(data?.stats.jumlahPerangkatDaerah ?? 0),
      sub: 'OPD aktif pada filter',
    },
    {
      label: 'Jumlah Unit Kerja',
      value: formatAngka(data?.stats.jumlahUnit ?? 0),
      sub: 'Unit organisasi',
    },
    {
      label: 'Jumlah Program',
      value: formatAngka(data?.stats.jumlahProgram ?? 0),
      sub: 'Program belanja daerah',
    },
    {
      label: 'Jumlah Kegiatan',
      value: formatAngka(data?.stats.jumlahKegiatan ?? 0),
      sub: 'Kegiatan teranggarkan',
    },
    {
      label: 'Jumlah Sub Kegiatan',
      value: formatAngka(data?.stats.jumlahSubKegiatan ?? 0),
      sub: 'Sub kegiatan operasional',
    },
    {
      label: 'Jumlah Paket/Kelompok Unik',
      value: formatAngka(data?.stats.jumlahPaketKelompokUnik ?? 0),
      sub: 'Kombinasi paket & kelompok',
    },
    {
      label: 'Jumlah Rekening Belanja',
      value: formatAngka(data?.stats.jumlahRekening ?? 0),
      sub: 'Total baris rincian anggaran',
    },
  ];

  const isDatabaseEmpty = !loading && data && data.stats.jumlahRekening === 0 && Object.values(filters).every((v) => !v);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Dashboard Anggaran Belanja Daerah</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ringkasan real-time seluruh data anggaran yang tersimpan di database PostgreSQL
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      <FilterBar
        filters={filters}
        options={filterOptions}
        onChange={onChangeFilters}
        onReset={onResetFilters}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-4 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="px-2.5 py-1 bg-white border border-red-200 hover:bg-red-100 text-red-800 font-medium rounded"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {isDatabaseEmpty ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <div className="w-12 h-12 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center mx-auto mb-3">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Belum Ada Data Anggaran di Database
          </h2>
          <p className="text-sm text-slate-500 max-w-lg mx-auto mt-1.5">
            Seluruh perhitungan di dashboard dihitung murni dari data Excel yang diimpor. Silakan
            unggah file Excel (.xlsx / .xls) dengan struktur 22 kolom untuk mulai menganalisis.
          </p>
          {userRole === 'admin' || userRole === 'operator' ? (
            <button
              type="button"
              onClick={onNavigateToImport}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Import Data Excel Sekarang</span>
            </button>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              Anda masuk sebagai Viewer. Hubungi Admin atau Operator untuk mengimpor data anggaran Excel.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* 8 Kartu Statistik Utama */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {statCards.map((card) => (
              <div
                key={card.label}
                className={`rounded-lg border p-4 ${
                  card.highlight
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}
              >
                <div
                  className={`text-xs font-medium ${
                    card.highlight ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {card.label}
                </div>
                <div
                  className={`mt-2 font-mono tabular-nums font-bold tracking-tight ${
                    card.highlight ? 'text-lg sm:text-xl text-white' : 'text-2xl text-slate-900'
                  }`}
                >
                  {loading ? '...' : card.value}
                </div>
                <div
                  className={`mt-1 text-xs ${
                    card.highlight ? 'text-teal-300 font-mono tabular-nums' : 'text-slate-400'
                  }`}
                >
                  {card.sub}
                </div>
              </div>
            ))}
          </div>

          {/* 5 Grafik Interaktif */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Grafik Perangkat Daerah */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Anggaran Berdasarkan Perangkat Daerah
                </h3>
                <p className="text-xs text-slate-500">
                  12 perangkat daerah dengan pagu belanja terbesar sesuai filter
                </p>
              </div>
              <div className="h-80">
                {data && data.charts.byPerangkatDaerah.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.charts.byPerangkatDaerah.map((d) => ({
                        ...d,
                        shortName: truncateLabel(d.nama, 26),
                      }))}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis
                        type="number"
                        tickFormatter={(val) => formatRupiahCompact(Number(val))}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        width={165}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val) => [formatRupiah(Number(val)), 'Anggaran']}
                        labelFormatter={(_label, payload) =>
                          payload?.[0]?.payload
                            ? `${payload[0].payload.kode} — ${payload[0].payload.nama}`
                            : ''
                        }
                        contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                      />
                      <Bar dataKey="total" fill="#0F766E" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyChartMessage loading={loading} />
                )}
              </div>
            </div>

            {/* 2. Grafik Program */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Anggaran Berdasarkan Program
                </h3>
                <p className="text-xs text-slate-500">
                  12 program dengan alokasi anggaran tertinggi
                </p>
              </div>
              <div className="h-80">
                {data && data.charts.byProgram.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.charts.byProgram.map((d) => ({
                        ...d,
                        shortName: truncateLabel(d.nama, 26),
                      }))}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis
                        type="number"
                        tickFormatter={(val) => formatRupiahCompact(Number(val))}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        width={165}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val) => [formatRupiah(Number(val)), 'Anggaran']}
                        labelFormatter={(_label, payload) =>
                          payload?.[0]?.payload
                            ? `${payload[0].payload.kode} — ${payload[0].payload.nama}`
                            : ''
                        }
                        contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                      />
                      <Bar dataKey="total" fill="#0284C7" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyChartMessage loading={loading} />
                )}
              </div>
            </div>

            {/* 3. Grafik Sumber Dana */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Anggaran Berdasarkan Sumber Dana
                </h3>
                <p className="text-xs text-slate-500">
                  Proporsi pembiayaan berdasarkan sumber dana
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="h-64">
                  {data && data.charts.bySumberDana.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.charts.bySumberDana}
                          dataKey="total"
                          nameKey="nama"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {data.charts.bySumberDana.map((entry, idx) => (
                            <Cell
                              key={entry.kode + entry.nama}
                              fill={CHART_COLORS[idx % CHART_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => [formatRupiah(Number(val)), 'Anggaran']}
                          contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <EmptyChartMessage loading={loading} />
                  )}
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {(data?.charts.bySumberDana ?? []).map((item, idx) => (
                    <div
                      key={item.kode + item.nama}
                      className="flex items-start justify-between gap-2 text-xs border-b border-slate-100 pb-1.5"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm mt-1 shrink-0"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 truncate">{item.nama}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {item.kode} · {formatAngka(item.count)} rek
                          </div>
                        </div>
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {formatRupiahCompact(item.total)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. Grafik Paket atau Kelompok Belanja */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Anggaran Berdasarkan Paket / Kelompok Belanja
                </h3>
                <p className="text-xs text-slate-500">
                  Perbandingan total pagu menurut kategori Paket/Kelompok
                </p>
              </div>
              <div className="h-64">
                {data && data.charts.byPaketKelompok.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.charts.byPaketKelompok}
                      margin={{ top: 8, right: 16, left: 10, bottom: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="nama"
                        tick={{ fontSize: 11, fill: '#334155' }}
                        interval={0}
                      />
                      <YAxis
                        tickFormatter={(val) => formatRupiahCompact(Number(val))}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                      />
                      <Tooltip
                        formatter={(val) => [formatRupiah(Number(val)), 'Total Anggaran']}
                        contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                      />
                      <Bar dataKey="total" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyChartMessage loading={loading} />
                )}
              </div>
            </div>
          </div>

          {/* 5. Grafik 10 Paket/Kelompok dengan Anggaran Terbesar */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-slate-900">
                10 Paket / Kelompok dengan Anggaran Terbesar
              </h3>
              <p className="text-xs text-slate-500">
                Peringkat 10 nama paket pekerjaan atau kelompok belanja bernilai pagu tertinggi
              </p>
            </div>
            {data && data.charts.top10Paket.length > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-7 h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.charts.top10Paket.map((d) => ({
                        ...d,
                        shortName: truncateLabel(d.nama, 32),
                      }))}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis
                        type="number"
                        tickFormatter={(val) => formatRupiahCompact(Number(val))}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        width={200}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val) => [formatRupiah(Number(val)), 'Nilai Anggaran']}
                        labelFormatter={(_l, payload) =>
                          payload?.[0]?.payload
                            ? `${payload[0].payload.nama} (${payload[0].payload.kategori})`
                            : ''
                        }
                        contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                      />
                      <Bar dataKey="total" fill="#0F172A" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="lg:col-span-5 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 text-left font-medium w-8">#</th>
                        <th className="py-2 text-left font-medium">Nama Paket / Kelompok</th>
                        <th className="py-2 text-right font-medium">Anggaran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.charts.top10Paket.map((item, idx) => (
                        <tr
                          key={`${item.kategori}-${item.nama}-${idx}`}
                          className="border-b border-slate-100 hover:bg-slate-50"
                        >
                          <td className="py-2 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2 pr-3">
                            <div className="font-medium text-slate-800 line-clamp-1">
                              {item.nama}
                            </div>
                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {item.kategori} · {item.opd}
                            </div>
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatRupiah(item.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="h-48">
                <EmptyChartMessage loading={loading} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function EmptyChartMessage({ loading }: { loading: boolean }) {
  return (
    <div className="h-full flex items-center justify-center text-xs text-slate-400">
      {loading ? 'Memuat visualisasi anggaran...' : 'Tidak ada data yang sesuai dengan filter.'}
    </div>
  );
}
