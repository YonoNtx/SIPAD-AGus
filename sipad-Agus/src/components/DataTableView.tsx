import { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/supabase.ts';
import {
  EXCEL_22_COLUMNS,
  type AppSettingsRecord,
  type BudgetFilters,
  type BudgetRowRecord,
  type FilterOptionsResponse,
} from '../types/budget.ts';
import { exportDetailExcel, exportDetailPdf } from '../utils/exporters.ts';
import {
  formatAngka,
  formatFilterSummary,
  formatRupiah,
  formatTanggalWaktu,
} from '../utils/format.ts';
import { FilterBar } from './FilterBar.tsx';

interface DataTableViewProps {
  filters: BudgetFilters;
  filterOptions: FilterOptionsResponse | null;
  settings: AppSettingsRecord | null;
  onChangeFilters: (next: BudgetFilters) => void;
  onResetFilters: () => void;
  refreshTrigger: number;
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

export function DataTableView({
  filters,
  filterOptions,
  settings,
  onChangeFilters,
  onResetFilters,
  refreshTrigger,
}: DataTableViewProps) {
  const [rows, setRows] = useState<BudgetRowRecord[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalJumlah, setTotalJumlah] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState('noUrut');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [viewMode, setViewMode] = useState<'ringkas' | 'lengkap'>('ringkas');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRow, setSelectedRow] = useState<BudgetRowRecord | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [filters, pageSize]);

  useEffect(() => {
    if (!selectedRow) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedRow(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRow]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const qs = buildQuery(filters, { page, pageSize, sortBy, sortDir });
        const res = await authFetch(`/api/budget/rows?${qs}`);
        if (!res.ok) {
          const b = await res.json().catch(() => ({}));
          throw new Error(b.error || 'Gagal memuat data rekening belanja.');
        }
        const json = (await res.json()) as {
          rows: BudgetRowRecord[];
          totalRows: number;
          totalJumlah: number;
        };
        setRows(json.rows);
        setTotalRows(json.totalRows);
        setTotalJumlah(json.totalJumlah);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat data.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [filters, page, pageSize, sortBy, sortDir, refreshTrigger]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const handleExport = async (type: 'xlsx' | 'pdf') => {
    setExporting(true);
    try {
      const qs = buildQuery(filters, { mode: 'detail' });
      const res = await authFetch(`/api/export/data?${qs}`);
      if (!res.ok) throw new Error('Gagal menyiapkan data ekspor.');
      const json = (await res.json()) as { rows: BudgetRowRecord[] };
      const summary = formatFilterSummary(filters);
      if (type === 'xlsx') {
        await exportDetailExcel({
          rows: json.rows,
          title: 'Data Rekening Belanja Daerah',
          filterSummary: summary,
          settings,
          filename: `Data_Rekening_Belanja_${Date.now()}.xlsx`,
        });
      } else {
        exportDetailPdf({
          rows: json.rows,
          title: 'Data Rekening Belanja Daerah',
          filterSummary: summary,
          settings,
          filename: `Data_Rekening_Belanja_${Date.now()}.pdf`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor data.');
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Data Rekening Belanja</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Menampilkan seluruh 22 kolom data anggaran dengan pencarian, pengurutan, dan paginasi server
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('ringkas')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                viewMode === 'ringkas' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Tampilan Ringkas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('lengkap')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                viewMode === 'lengkap' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Semua 22 Kolom
            </button>
          </div>

          <button
            type="button"
            disabled={exporting || totalRows === 0}
            onClick={() => void handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            disabled={exporting || totalRows === 0}
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        options={filterOptions}
        onChange={onChangeFilters}
        onReset={onResetFilters}
        showSearch
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="text-slate-600">
          Ditemukan{' '}
          <span className="font-mono font-semibold text-slate-900">
            {formatAngka(totalRows)}
          </span>{' '}
          baris rekening belanja
        </div>
        <div className="text-slate-600">
          Total Pagu Terfilter:{' '}
          <span className="font-mono tabular-nums font-bold text-teal-800">
            {formatRupiah(totalJumlah, true)}
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {viewMode === 'ringkas' ? (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <SortableTh label="No" col="noUrut" current={sortBy} onClick={toggleSort} />
                  <SortableTh
                    label="Perangkat Daerah"
                    col="kodePerangkatDaerah"
                    current={sortBy}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Program & Sub Kegiatan"
                    col="kodeSubKegiatan"
                    current={sortBy}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Sumber Dana"
                    col="kodeSumberDana"
                    current={sortBy}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Rekening Akun"
                    col="kodeAkun"
                    current={sortBy}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Paket / Kelompok"
                    col="paketKelompok"
                    current={sortBy}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Jumlah (Rp)"
                    col="jumlah"
                    current={sortBy}
                    onClick={toggleSort}
                    align="right"
                  />
                  <th className="px-3 py-2.5 text-center font-semibold w-14">Detail</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      Memuat data rekening belanja...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      Tidak ada baris anggaran yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-mono text-slate-500">
                        {r.noUrut ?? '-'}
                      </td>
                      <td className="px-3 py-2.5 min-w-[200px]">
                        <div className="font-mono text-[11px] text-slate-500">
                          {r.kodePerangkatDaerah} · {r.kodeUnit}
                        </div>
                        <div className="font-medium text-slate-900 line-clamp-1">
                          {r.perangkatDaerah}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{r.unit}</div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[230px]">
                        <div className="font-mono text-[11px] text-slate-500">
                          {r.kodeSubKegiatan}
                        </div>
                        <div className="font-medium text-slate-900 line-clamp-1">
                          {r.subKegiatan}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{r.program}</div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[150px]">
                        <div className="font-mono text-[11px] text-slate-500">
                          {r.kodeSumberDana}
                        </div>
                        <div className="text-slate-800 line-clamp-2">{r.sumberDana}</div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[190px]">
                        <div className="font-mono text-[11px] text-slate-500">{r.kodeAkun}</div>
                        <div className="text-slate-800 line-clamp-2">{r.akun}</div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[200px]">
                        <div className="text-[11px] font-medium text-teal-800">
                          {r.paketKelompok}
                        </div>
                        <div className="text-slate-800 line-clamp-2">{r.namaPaketKelompok}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatRupiah(r.jumlah, true)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedRow(r)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded"
                          title="Lihat detail 22 kolom"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {EXCEL_22_COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      className={`px-3 py-2.5 font-semibold whitespace-nowrap ${
                        c.dataType === 'currency' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={22} className="py-12 text-center text-slate-400">
                      Memuat seluruh 22 kolom data...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={22} className="py-12 text-center text-slate-400">
                      Tidak ada baris anggaran yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRow(r)}
                      className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-3 py-2 font-mono">{r.noUrut ?? '-'}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {r.kodePerangkatDaerah}
                      </td>
                      <td className="px-3 py-2 min-w-[180px]">{r.perangkatDaerah}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{r.kodeUnit}</td>
                      <td className="px-3 py-2 min-w-[160px]">{r.unit}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{r.kodeUrusan}</td>
                      <td className="px-3 py-2 min-w-[150px]">{r.urusan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {r.kodeBidangUrusan}
                      </td>
                      <td className="px-3 py-2 min-w-[160px]">{r.bidangUrusan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{r.kodeProgram}</td>
                      <td className="px-3 py-2 min-w-[180px]">{r.program}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{r.kodeKegiatan}</td>
                      <td className="px-3 py-2 min-w-[180px]">{r.kegiatan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {r.kodeSubKegiatan}
                      </td>
                      <td className="px-3 py-2 min-w-[200px]">{r.subKegiatan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {r.kodeSumberDana}
                      </td>
                      <td className="px-3 py-2 min-w-[150px]">{r.sumberDana}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{r.kodeAkun}</td>
                      <td className="px-3 py-2 min-w-[180px]">{r.akun}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.paketKelompok}</td>
                      <td className="px-3 py-2 min-w-[200px]">{r.namaPaketKelompok}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatRupiah(r.jumlah, true)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <span>Baris per halaman:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="px-2 py-1 bg-white border border-slate-200 rounded text-xs"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-600 font-mono">
              Hal {page} / {totalPages}
            </span>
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
      </div>

      {/* Modal Detail 22 Kolom */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Rincian Lengkap 22 Kolom</h3>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  ID: {selectedRow.id} · TA {selectedRow.tahunAnggaran}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {EXCEL_22_COLUMNS.map((c) => {
                const rawVal = selectedRow[c.key];
                const formatted =
                  c.key === 'jumlah'
                    ? formatRupiah(String(rawVal), true)
                    : rawVal !== null && rawVal !== undefined && String(rawVal) !== ''
                      ? String(rawVal)
                      : '-';
                return (
                  <div key={c.key} className="border-b border-slate-100 pb-2">
                    <div className="text-[11px] text-slate-500">{c.label}</div>
                    <div
                      className={`mt-0.5 font-medium text-slate-900 ${
                        c.dataType !== 'text' || c.key.startsWith('kode') ? 'font-mono' : ''
                      }`}
                    >
                      {formatted}
                    </div>
                  </div>
                );
              })}
              <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-md p-3 text-[11px] text-slate-600">
                Sumber Impor: <span className="font-medium">{selectedRow.namaFile || '-'}</span> ·
                Pengimpor: <span className="font-medium">{selectedRow.importedByEmail || '-'}</span>{' '}
                · Waktu:{' '}
                <span className="font-medium">
                  {selectedRow.importedAt ? formatTanggalWaktu(selectedRow.importedAt) : '-'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SortableTh({
  label,
  col,
  current,
  onClick,
  align = 'left',
}: {
  label: string;
  col: string;
  current: string;
  onClick: (c: string) => void;
  align?: 'left' | 'right';
}) {
  return (
    <th className={`px-3 py-2.5 font-semibold whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => onClick(col)}
        className={`inline-flex items-center gap-1 hover:text-slate-900 ${
          current === col ? 'text-teal-800' : ''
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3" />
      </button>
    </th>
  );
}
