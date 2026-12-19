import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type { BudgetFilters, FilterOptionsResponse } from '../types/budget.ts';

interface FilterBarProps {
  filters: BudgetFilters;
  options: FilterOptionsResponse | null;
  onChange: (next: BudgetFilters) => void;
  onReset: () => void;
  showSearch?: boolean;
  yearDisabled?: boolean;
  yearHelperText?: string;
}

export function FilterBar({
  filters,
  options,
  onChange,
  onReset,
  showSearch = false,
  yearDisabled = false,
  yearHelperText,
}: FilterBarProps) {
  const [expanded, setExpanded] = useState(false);

  const activeCount = [
    yearDisabled ? undefined : filters.tahunAnggaran,
    filters.kodePerangkatDaerah,
    filters.kodeUnit,
    filters.kodeUrusan,
    filters.kodeBidangUrusan,
    filters.kodeProgram,
    filters.kodeKegiatan,
    filters.kodeSubKegiatan,
    filters.kodeSumberDana,
    filters.kodeAkun,
    filters.paketKelompok,
    filters.search,
  ].filter(Boolean).length;

  const updateField = (key: keyof BudgetFilters, val: string) => {
    const next: BudgetFilters = { ...filters };
    if (key === 'tahunAnggaran') {
      next.tahunAnggaran = val ? Number(val) : undefined;
    } else {
      (next[key] as string | undefined) = val || undefined;
    }

    // Reset filter turunan jika induk berubah agar kombinasi tetap konsisten
    if (key === 'kodePerangkatDaerah') {
      next.kodeUnit = undefined;
      next.kodeProgram = undefined;
      next.kodeKegiatan = undefined;
      next.kodeSubKegiatan = undefined;
    } else if (key === 'kodeUrusan') {
      next.kodeBidangUrusan = undefined;
      next.kodeProgram = undefined;
      next.kodeKegiatan = undefined;
      next.kodeSubKegiatan = undefined;
    } else if (key === 'kodeBidangUrusan') {
      next.kodeProgram = undefined;
      next.kodeKegiatan = undefined;
      next.kodeSubKegiatan = undefined;
    } else if (key === 'kodeProgram') {
      next.kodeKegiatan = undefined;
      next.kodeSubKegiatan = undefined;
    } else if (key === 'kodeKegiatan') {
      next.kodeSubKegiatan = undefined;
    }

    onChange(next);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <SlidersHorizontal className="w-4 h-4 text-teal-700" />
          <span>Filter Data Anggaran</span>
          {activeCount > 0 && (
            <span className="text-xs font-normal text-slate-500">
              · {activeCount} filter aktif
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filter</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <span>{expanded ? 'Ringkas Filter' : 'Semua Filter (11)'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Baris Filter Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
        {showSearch && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Pencarian Cepat
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filters.search ?? ''}
                onChange={(e) => updateField('search', e.target.value)}
                placeholder="Cari kode, kegiatan, akun, paket..."
                className="w-full pl-8 pr-7 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
              />
              {filters.search && (
                <button
                  type="button"
                  onClick={() => updateField('search', '')}
                  className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 rounded"
                  aria-label="Bersihkan pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tahun Anggaran</label>
          <select
            disabled={yearDisabled}
            value={yearDisabled ? '' : (filters.tahunAnggaran ?? '')}
            onChange={(e) => updateField('tahunAnggaran', e.target.value)}
            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-teal-600"
          >
            <option value="">{yearDisabled ? 'Lintas Tahun (Otomatis)' : 'Semua Tahun'}</option>
            {(options?.tahunAnggaran ?? []).map((th) => (
              <option key={th} value={th}>
                {th}
              </option>
            ))}
          </select>
          {yearDisabled && yearHelperText && (
            <p className="text-[11px] text-slate-500 mt-1">{yearHelperText}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Perangkat Daerah</label>
          <select
            value={filters.kodePerangkatDaerah ?? ''}
            onChange={(e) => updateField('kodePerangkatDaerah', e.target.value)}
            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
          >
            <option value="">Semua Perangkat Daerah</option>
            {(options?.perangkatDaerah ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.value} - {o.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Sumber Dana</label>
          <select
            value={filters.kodeSumberDana ?? ''}
            onChange={(e) => updateField('kodeSumberDana', e.target.value)}
            className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
          >
            <option value="">Semua Sumber Dana</option>
            {(options?.sumberDana ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.value} - {o.label}
              </option>
            ))}
          </select>
        </div>

        {!showSearch && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Paket / Kelompok</label>
            <select
              value={filters.paketKelompok ?? ''}
              onChange={(e) => updateField('paketKelompok', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Paket / Kelompok</option>
              {(options?.paketKelompok ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Filter Lanjutan (Melengkapi seluruh 11 filter wajib) */}
      {expanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100">
          {showSearch && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Paket / Kelompok
              </label>
              <select
                value={filters.paketKelompok ?? ''}
                onChange={(e) => updateField('paketKelompok', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
              >
                <option value="">Semua Paket / Kelompok</option>
                {(options?.paketKelompok ?? []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Unit Kerja</label>
            <select
              value={filters.kodeUnit ?? ''}
              onChange={(e) => updateField('kodeUnit', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Unit Kerja</option>
              {(options?.unit ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Urusan</label>
            <select
              value={filters.kodeUrusan ?? ''}
              onChange={(e) => updateField('kodeUrusan', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Urusan</option>
              {(options?.urusan ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Bidang Urusan</label>
            <select
              value={filters.kodeBidangUrusan ?? ''}
              onChange={(e) => updateField('kodeBidangUrusan', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Bidang Urusan</option>
              {(options?.bidangUrusan ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Program</label>
            <select
              value={filters.kodeProgram ?? ''}
              onChange={(e) => updateField('kodeProgram', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Program</option>
              {(options?.program ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kegiatan</label>
            <select
              value={filters.kodeKegiatan ?? ''}
              onChange={(e) => updateField('kodeKegiatan', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Kegiatan</option>
              {(options?.kegiatan ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Sub Kegiatan</label>
            <select
              value={filters.kodeSubKegiatan ?? ''}
              onChange={(e) => updateField('kodeSubKegiatan', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Sub Kegiatan</option>
              {(options?.subKegiatan ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kode Akun</label>
            <select
              value={filters.kodeAkun ?? ''}
              onChange={(e) => updateField('kodeAkun', e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="">Semua Kode Akun</option>
              {(options?.akun ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value} - {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
