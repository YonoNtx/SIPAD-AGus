import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import type * as XLSXType from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/supabase.ts';
import {
  EXCEL_22_COLUMNS,
  type ImportBatchRecord,
} from '../types/budget.ts';
import {
  parseSheetRows,
  readWorkbookInfo,
  type SheetParseResult,
} from '../utils/excelParser.ts';
import { downloadExcelTemplate22 } from '../utils/exporters.ts';
import { formatAngka, formatRupiah, formatTanggalWaktu } from '../utils/format.ts';

interface ImportExcelViewProps {
  defaultYear: number;
  defaultBatchSize: number;
  userRole: string;
  currentUserId: number;
  onImportSuccess: () => void;
}

export function ImportExcelView({
  defaultYear,
  defaultBatchSize,
  userRole,
  currentUserId,
  onImportSuccess,
}: ImportExcelViewProps) {
  const canImport = userRole === 'admin' || userRole === 'operator';
  const isAdmin = userRole === 'admin';

  const [file, setFile] = useState<File | null>(null);
  const [workbook, setWorkbook] = useState<XLSXType.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [manualHeaderRow, setManualHeaderRow] = useState<string>('');
  const [tahunAnggaran, setTahunAnggaran] = useState<number>(defaultYear);
  const [catatan, setCatatan] = useState('');
  const [parseResult, setParseResult] = useState<SheetParseResult | null>(null);
  const [parsing, setParsing] = useState(false);

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, batchIndex: 0, batchTotal: 0 });
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const [batches, setBatches] = useState<ImportBatchRecord[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [batchesError, setBatchesError] = useState('');
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'valid' | 'errors'>('valid');

  useEffect(() => {
    if (!file) {
      setTahunAnggaran(defaultYear);
    }
  }, [defaultYear, file]);

  const fetchBatches = async () => {
    setLoadingBatches(true);
    setBatchesError('');
    try {
      const res = await authFetch('/api/batches');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat riwayat impor Excel.');
      }
      const json = (await res.json()) as { batches: ImportBatchRecord[] };
      setBatches(json.batches);
    } catch (err) {
      setBatchesError(
        err instanceof Error ? err.message : 'Gagal memuat riwayat impor berkas Excel.',
      );
    } finally {
      setLoadingBatches(false);
    }
  };

  useEffect(() => {
    void fetchBatches();
  }, []);

  const processFile = async (targetFile: File) => {
    setStatusMessage(null);
    setParsing(true);
    try {
      const buffer = await targetFile.arrayBuffer();
      const info = readWorkbookInfo(buffer);
      setFile(targetFile);
      setWorkbook(info.workbook);
      setSheetNames(info.sheetNames);
      const firstSheet = info.sheetNames[0] ?? '';
      setSelectedSheet(firstSheet);
      setManualHeaderRow('');
      if (firstSheet) {
        const result = parseSheetRows(info.workbook, firstSheet);
        setParseResult(result);
        setPreviewTab(result.issues.length > 0 && result.validRows.length === 0 ? 'errors' : 'valid');
      }
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca berkas Excel.',
      });
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) void processFile(picked);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) void processFile(dropped);
  };

  const handleSheetChange = (sheet: string, headerOverride?: string) => {
    setSelectedSheet(sheet);
    if (!workbook || !sheet) return;
    const hVal = headerOverride !== undefined ? headerOverride : manualHeaderRow;
    const parsedIdx = hVal.trim() !== '' ? Number(hVal) - 1 : undefined;
    const result = parseSheetRows(workbook, sheet, parsedIdx);
    setParseResult(result);
    setPreviewTab(result.issues.length > 0 && result.validRows.length === 0 ? 'errors' : 'valid');
  };

  const handleImportToDatabase = async () => {
    if (!file || !parseResult || parseResult.validRows.length === 0) return;
    if (!canImport) {
      setStatusMessage({
        type: 'err',
        text: 'Peran Anda hanya Viewer. Hubungi Admin untuk izin impor data.',
      });
      return;
    }

    setImporting(true);
    setStatusMessage(null);
    const chunkSize = Math.max(defaultBatchSize || 500, 100);
    const totalValid = parseResult.validRows.length;
    const totalBatches = Math.ceil(totalValid / chunkSize);

    try {
      const startRes = await authFetch('/api/import/start', {
        method: 'POST',
        body: JSON.stringify({
          namaFile: file.name,
          namaSheet: parseResult.sheetName,
          tahunAnggaran,
          ukuranFile: file.size,
          totalBarisDibaca: parseResult.totalRowsRead,
          jumlahValid: parseResult.validRows.length,
          jumlahBermasalah: parseResult.invalidRowIndices.length,
          catatan,
        }),
      });
      if (!startRes.ok) {
        const errBody = await startRes.json().catch(() => ({}));
        throw new Error(errBody.error || 'Gagal memulai sesi impor.');
      }
      const { batch } = (await startRes.json()) as { batch: ImportBatchRecord };

      for (let i = 0; i < totalBatches; i++) {
        const start = i * chunkSize;
        const end = Math.min(start + chunkSize, totalValid);
        const slice = parseResult.validRows.slice(start, end);

        setProgress({
          current: end,
          total: totalValid,
          batchIndex: i + 1,
          batchTotal: totalBatches,
        });

        const batchRes = await authFetch('/api/import/batch', {
          method: 'POST',
          body: JSON.stringify({
            batchId: batch.id,
            tahunAnggaran,
            rows: slice,
          }),
        });
        if (!batchRes.ok) {
          const errBody = await batchRes.json().catch(() => ({}));
          throw new Error(errBody.error || `Gagal menyimpan batch ke-${i + 1}.`);
        }
      }

      const finishRes = await authFetch('/api/import/finish', {
        method: 'POST',
        body: JSON.stringify({ batchId: batch.id }),
      });
      if (!finishRes.ok) {
        throw new Error('Gagal menyelesaikan finalisasi batch.');
      }

      setStatusMessage({
        type: 'ok',
        text: `Berhasil mengimpor ${formatAngka(totalValid)} baris valid ke database PostgreSQL (${totalBatches} batch).`,
      });
      setFile(null);
      setWorkbook(null);
      setParseResult(null);
      setSheetNames([]);
      setCatatan('');
      await fetchBatches();
      onImportSuccess();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan ke database.',
      });
    } finally {
      setImporting(false);
      setProgress({ current: 0, total: 0, batchIndex: 0, batchTotal: 0 });
    }
  };

  const handleDeleteBatch = async (batchId: string, namaFile: string) => {
    if (!canImport) return;
    setDeletingBatchId(batchId);
    try {
      const res = await authFetch(`/api/batches/${batchId}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal menghapus batch.');
      }
      setConfirmDeleteBatchId(null);
      setStatusMessage({
        type: 'ok',
        text: `Batch "${namaFile}" beserta seluruh baris anggarannya telah dihapus.`,
      });
      await fetchBatches();
      onImportSuccess();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus batch.',
      });
    } finally {
      setDeletingBatchId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Import Data Excel (22 Kolom)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Mendukung berkas .xlsx dan .xls multi-sheet dengan deteksi header otomatis dan simpan batch
          </p>
        </div>
        <button
          type="button"
          onClick={() => void downloadExcelTemplate22()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Unduh Template 22 Kolom (.xlsx)</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg border p-4 text-xs flex items-start gap-2.5 ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMessage.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Panel Upload & Konfigurasi */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">1. Pilih Berkas & Pengaturan Impor</h2>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-teal-600 rounded-lg p-6 text-center cursor-pointer transition-colors bg-slate-50/50"
          >
            <Upload className="w-7 h-7 text-teal-700 mb-2" />
            <span className="text-xs font-semibold text-slate-800">
              {file ? file.name : 'Klik atau seret berkas Excel (.xlsx / .xls) ke sini'}
            </span>
            <span className="text-[11px] text-slate-500 mt-1">
              {file
                ? `${(file.size / 1024).toFixed(1)} KB · Siap diproses`
                : 'Mendukung jumlah baris besar (ribuan hingga puluhan ribu baris)'}
            </span>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tahun Anggaran
              </label>
              <input
                type="number"
                min={2000}
                max={2100}
                value={tahunAnggaran}
                onChange={(e) => setTahunAnggaran(Number(e.target.value) || defaultYear)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pilih Sheet Excel
              </label>
              <select
                value={selectedSheet}
                disabled={sheetNames.length === 0}
                onChange={(e) => handleSheetChange(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md disabled:bg-slate-100 focus:outline-none focus:border-teal-600"
              >
                {sheetNames.length === 0 ? (
                  <option value="">Belum ada berkas</option>
                ) : (
                  sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Baris Header Manual (Opsional)
              </label>
              <input
                type="number"
                min={1}
                placeholder={
                  parseResult ? `Otomatis (Baris ${parseResult.headerRowIndex + 1})` : 'Otomatis'
                }
                value={manualHeaderRow}
                disabled={!workbook}
                onChange={(e) => {
                  setManualHeaderRow(e.target.value);
                  if (selectedSheet) handleSheetChange(selectedSheet, e.target.value);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md disabled:bg-slate-100 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan Impor (Opsional)
              </label>
              <input
                type="text"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Mis. APBD Murni / Perubahan"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {importing && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>
                  Menyimpan Batch {progress.batchIndex} / {progress.batchTotal}
                </span>
                <span className="font-mono tabular-nums">
                  {formatAngka(progress.current)} / {formatAngka(progress.total)} baris
                </span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-700 transition-all"
                  style={{
                    width: `${
                      progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={
              !canImport ||
              importing ||
              parsing ||
              !parseResult ||
              !parseResult.headerValid ||
              parseResult.validRows.length === 0
            }
            onClick={() => void handleImportToDatabase()}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors"
          >
            {importing
              ? 'Sedang Mengimpor ke PostgreSQL...'
              : parseResult
                ? `Simpan ${formatAngka(parseResult.validRows.length)} Data Valid ke Database`
                : 'Pilih File Excel untuk Memulai'}
          </button>
        </div>

        {/* Ringkasan Validasi 22 Kolom */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              2. Hasil Validasi Struktur 22 Kolom
            </h2>
            {parseResult && (
              <span className="text-xs text-slate-500">
                Header terdeteksi di baris ke-{parseResult.headerRowIndex + 1}
              </span>
            )}
          </div>

          {parsing ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Membaca dan memvalidasi isi lembar kerja Excel...
            </div>
          ) : !parseResult ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                Berkas Excel wajib memiliki 22 kolom berikut. Kolom kode dibaca sebagai teks agar
                angka nol di depan tetap terjaga:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] text-slate-700">
                {EXCEL_22_COLUMNS.map((c) => (
                  <div
                    key={c.key}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded truncate"
                  >
                    <span className="font-mono text-slate-400 mr-1.5">
                      {String(c.index + 1).padStart(2, '0')}.
                    </span>
                    {c.label}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div
                className={`p-3 rounded-md border text-xs ${
                  parseResult.headerValid
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <div className="font-semibold">{parseResult.columnMappingNote}</div>
                {parseResult.missingHeaders.length > 0 && (
                  <div className="mt-1 text-[11px]">
                    Kolom hilang: {parseResult.missingHeaders.join(', ')}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Baris Dibaca</div>
                  <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                    {formatAngka(parseResult.totalRowsRead)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Data Valid</div>
                  <div className="text-lg font-mono tabular-nums font-bold text-emerald-700 mt-0.5">
                    {formatAngka(parseResult.validRows.length)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Data Bermasalah</div>
                  <div className="text-lg font-mono tabular-nums font-bold text-red-700 mt-0.5">
                    {formatAngka(parseResult.invalidRowIndices.length)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Total Pagu Valid</div>
                  <div className="text-sm font-mono tabular-nums font-bold text-slate-900 mt-1 truncate">
                    {formatRupiah(parseResult.totalAmountValid)}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Preview Data & Detail Pesan Kesalahan */}
      {parseResult && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setPreviewTab('valid')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  previewTab === 'valid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Preview Data Valid ({formatAngka(parseResult.validRows.length)})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('errors')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  previewTab === 'errors'
                    ? 'bg-white text-red-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pesan Kesalahan ({formatAngka(parseResult.issues.length)})
              </button>
            </div>
            <span className="text-xs text-slate-500">
              Menampilkan maksimal 100 baris pertama untuk pratinjau cepat
            </span>
          </div>

          {previewTab === 'valid' ? (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    {EXCEL_22_COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        className={`px-3 py-2 font-semibold whitespace-nowrap ${
                          col.dataType === 'currency' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parseResult.validRows.slice(0, 100).map((row, idx) => (
                    <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono">{row.noUrut ?? '-'}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {row.kodePerangkatDaerah}
                      </td>
                      <td className="px-3 py-2 min-w-[180px]">{row.perangkatDaerah}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{row.kodeUnit}</td>
                      <td className="px-3 py-2 min-w-[160px]">{row.unit}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{row.kodeUrusan}</td>
                      <td className="px-3 py-2 min-w-[150px]">{row.urusan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {row.kodeBidangUrusan}
                      </td>
                      <td className="px-3 py-2 min-w-[160px]">{row.bidangUrusan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{row.kodeProgram}</td>
                      <td className="px-3 py-2 min-w-[180px]">{row.program}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{row.kodeKegiatan}</td>
                      <td className="px-3 py-2 min-w-[180px]">{row.kegiatan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {row.kodeSubKegiatan}
                      </td>
                      <td className="px-3 py-2 min-w-[200px]">{row.subKegiatan}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">
                        {row.kodeSumberDana}
                      </td>
                      <td className="px-3 py-2 min-w-[150px]">{row.sumberDana}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{row.kodeAkun}</td>
                      <td className="px-3 py-2 min-w-[180px]">{row.akun}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{row.paketKelompok}</td>
                      <td className="px-3 py-2 min-w-[200px]">{row.namaPaketKelompok}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatRupiah(row.jumlah, true)}
                      </td>
                    </tr>
                  ))}
                  {parseResult.validRows.length === 0 && (
                    <tr>
                      <td colSpan={22} className="py-8 text-center text-slate-400">
                        Tidak ada baris valid untuk ditampilkan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-red-50 border-b border-red-200 text-red-900">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold w-28">Baris Excel</th>
                    <th className="px-3 py-2 text-left font-semibold w-52">Nama Kolom</th>
                    <th className="px-3 py-2 text-left font-semibold">Pesan Kesalahan Spesifik</th>
                  </tr>
                </thead>
                <tbody>
                  {parseResult.issues.slice(0, 200).map((issue, idx) => (
                    <tr key={idx} className="border-b border-slate-100">
                      <td className="px-3 py-2 font-mono text-red-700">
                        Baris {issue.excelRowNumber}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800">{issue.columnName}</td>
                      <td className="px-3 py-2 text-slate-700">{issue.message}</td>
                    </tr>
                  ))}
                  {parseResult.issues.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-400">
                        Tidak ada kesalahan data terdeteksi.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Riwayat Impor File */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Riwayat Impor File Excel</h2>
            <p className="text-xs text-slate-500">
              Identitas file, waktu impor, pengguna pengimpor, dan tahun anggaran tersimpan
            </p>
          </div>
          <FileSpreadsheet className="w-4 h-4 text-slate-400" />
        </div>

        {batchesError && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-md p-3 text-xs">
            {batchesError}
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 text-left font-semibold">Nama File & Sheet</th>
                <th className="px-3 py-2.5 text-left font-semibold">TA</th>
                <th className="px-3 py-2.5 text-left font-semibold">Pengimpor & Waktu</th>
                <th className="px-3 py-2.5 text-right font-semibold">Valid / Masalah</th>
                <th className="px-3 py-2.5 text-right font-semibold">Total Anggaran</th>
                {canImport && <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loadingBatches ? (
                <tr>
                  <td colSpan={canImport ? 6 : 5} className="py-8 text-center text-slate-400">
                    Memuat riwayat impor...
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={canImport ? 6 : 5} className="py-8 text-center text-slate-400">
                    Belum ada riwayat impor berkas Excel.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{b.namaFile}</div>
                      <div className="text-[11px] text-slate-500">
                        Sheet: {b.namaSheet}
                        {b.catatan ? ` · ${b.catatan}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{b.tahunAnggaran}</td>
                    <td className="px-3 py-2.5">
                      <div className="text-slate-800">{b.importedByEmail}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatTanggalWaktu(b.importedAt)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      <span className="text-emerald-700 font-semibold">
                        {formatAngka(b.jumlahValid)}
                      </span>
                      <span className="text-slate-400"> / </span>
                      <span className={b.jumlahBermasalah > 0 ? 'text-red-700' : 'text-slate-400'}>
                        {formatAngka(b.jumlahBermasalah)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatRupiah(b.totalAnggaran)}
                    </td>
                    {canImport && (
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {isAdmin || b.importedByUserId === currentUserId ? (
                          confirmDeleteBatchId === b.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingBatchId === b.id}
                                onClick={() => void handleDeleteBatch(b.id, b.namaFile)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded"
                              >
                                {deletingBatchId === b.id ? 'Menghapus...' : 'Konfirmasi'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingBatchId === b.id}
                                onClick={() => setConfirmDeleteBatchId(null)}
                                className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBatchId(b.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 rounded transition-colors"
                              title="Hapus batch impor ini"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400">Milik pengguna lain</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
