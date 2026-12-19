import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Save,
  Settings,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/supabase.ts';
import type {
  AppSettingsRecord,
  ImportBatchRecord,
  UserProfileRecord,
} from '../types/budget.ts';
import { formatAngka, formatRupiah, formatTanggalWaktu } from '../utils/format.ts';
import { ImportExcelView } from './ImportExcelView.tsx';

export type PengaturanSubmenuId = 'umum' | 'import';

export function UsersManagementView({ currentUser }: { currentUser: UserProfileRecord }) {
  const [usersList, setUsersList] = useState<UserProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const isAdmin = currentUser.role === 'admin';

  const loadUsers = async () => {
    if (!isAdmin) {
      setUsersList([currentUser]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch('/api/users');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat daftar pengguna.');
      }
      const json = (await res.json()) as { users: UserProfileRecord[] };
      setUsersList(json.users);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat pengguna.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, [isAdmin]);

  const handleUpdateUser = async (
    id: number,
    payload: { role?: string; aktif?: boolean; jabatan?: string },
  ) => {
    setMessage(null);
    try {
      const res = await authFetch(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui pengguna.');
      setUsersList((prev) => prev.map((u) => (u.id === id ? json.user : u)));
      setMessage({ type: 'ok', text: 'Perubahan hak akses pengguna berhasil disimpan.' });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan perubahan.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Manajemen Pengguna</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola peran akses pengguna (Admin, Operator Impor, Viewer) dalam database PostgreSQL
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Shield className="w-4 h-4 text-teal-700" />
          <span>Peran Anda: </span>
          <span className="font-semibold text-slate-900 uppercase">{currentUser.role}</span>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-lg border p-3 text-xs ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {!isAdmin && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3 text-xs">
          Daftar lengkap akun pengguna dan pengaturan peran hanya dapat diakses oleh Admin. Di bawah ini adalah informasi akun Anda sendiri.
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-800">
          <Users className="w-4 h-4 text-slate-500" />
          <span>{isAdmin ? `Daftar Akun Terdaftar (${usersList.length})` : 'Profil Akun Anda'}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 text-left font-semibold">Nama & Email</th>
                <th className="px-3 py-2.5 text-left font-semibold">Jabatan</th>
                <th className="px-3 py-2.5 text-left font-semibold">Peran</th>
                <th className="px-3 py-2.5 text-left font-semibold">Status</th>
                <th className="px-3 py-2.5 text-left font-semibold">Login Terakhir</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Memuat daftar pengguna...
                  </td>
                </tr>
              ) : (
                usersList.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{u.nama || '-'}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{u.jabatan || '-'}</td>
                    <td className="px-3 py-2.5">
                      {isAdmin ? (
                        <select
                          value={u.role}
                          onChange={(e) => void handleUpdateUser(u.id, { role: e.target.value })}
                          className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                        >
                          <option value="admin">Admin</option>
                          <option value="operator">Operator</option>
                          <option value="viewer">Viewer</option>
                        </select>
                      ) : (
                        <span className="font-medium capitalize text-slate-800">{u.role}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {isAdmin && u.id !== currentUser.id ? (
                        <button
                          type="button"
                          onClick={() => void handleUpdateUser(u.id, { aktif: !u.aktif })}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                            u.aktif
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-slate-100 border-slate-200 text-slate-600'
                          }`}
                        >
                          {u.aktif ? 'Aktif' : 'Nonaktif'}
                        </button>
                      ) : (
                        <span className={u.aktif ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                          {u.aktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500">
                      {formatTanggalWaktu(u.lastLoginAt)}
                    </td>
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

export function SettingsView({
  settings,
  userRole,
  currentUserId,
  initialTab = 'umum',
  activeTab: controlledTab,
  onChangeTab,
  onSettingsUpdated,
  onDataChanged,
}: {
  settings: AppSettingsRecord | null;
  userRole: string;
  currentUserId: number;
  initialTab?: PengaturanSubmenuId;
  activeTab?: PengaturanSubmenuId;
  onChangeTab?: (tab: PengaturanSubmenuId) => void;
  onSettingsUpdated: (next: AppSettingsRecord) => void;
  onDataChanged: () => void;
}) {
  const isAdmin = userRole === 'admin';
  const [localTab, setLocalTab] = useState<PengaturanSubmenuId>(initialTab);
  const activeTab = controlledTab ?? localTab;
  const setActiveTab = (next: PengaturanSubmenuId) => {
    setLocalTab(next);
    onChangeTab?.(next);
  };

  const [namaPemda, setNamaPemda] = useState(settings?.namaPemda ?? 'Pemerintah Daerah');
  const [tahunAnggaranAktif, setTahunAnggaranAktif] = useState(
    settings?.tahunAnggaranAktif ?? 2026,
  );
  const [kepalaBpkad, setKepalaBpkad] = useState(settings?.kepalaBpkad ?? '');
  const [nipKepala, setNipKepala] = useState(settings?.nipKepala ?? '');
  const [lokasiPenandatangan, setLokasiPenandatangan] = useState(
    settings?.lokasiPenandatangan ?? '',
  );
  const [batchSizeImport, setBatchSizeImport] = useState(settings?.batchSizeImport ?? 500);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [batches, setBatches] = useState<ImportBatchRecord[]>([]);
  const [batchesError, setBatchesError] = useState('');
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);

  useEffect(() => {
    setLocalTab(initialTab);
  }, [initialTab]);

  const loadBatches = async () => {
    setBatchesError('');
    try {
      const res = await authFetch('/api/batches');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat daftar dataset tersimpan.');
      }
      const json = (await res.json()) as { batches: ImportBatchRecord[] };
      setBatches(json.batches);
    } catch (err) {
      setBatchesError(
        err instanceof Error ? err.message : 'Gagal memuat daftar dataset tersimpan.',
      );
    }
  };

  useEffect(() => {
    if (activeTab === 'umum') {
      void loadBatches();
    }
  }, [activeTab]);

  useEffect(() => {
    if (settings) {
      setNamaPemda(settings.namaPemda);
      setTahunAnggaranAktif(settings.tahunAnggaranAktif);
      setKepalaBpkad(settings.kepalaBpkad);
      setNipKepala(settings.nipKepala);
      setLokasiPenandatangan(settings.lokasiPenandatangan);
      setBatchSizeImport(settings.batchSizeImport);
    }
  }, [settings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          namaPemda,
          tahunAnggaranAktif,
          kepalaBpkad,
          nipKepala,
          lokasiPenandatangan,
          batchSizeImport,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan pengaturan.');
      onSettingsUpdated(json.settings);
      setMsg({ type: 'ok', text: 'Pengaturan aplikasi berhasil disimpan ke database.' });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBatch = async (id: string, namaFile: string) => {
    if (!isAdmin) return;
    setDeletingBatchId(id);
    setMsg(null);
    try {
      const res = await authFetch(`/api/batches/${id}`, { method: 'DELETE' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Gagal menghapus dataset Excel.');
      }
      setConfirmDeleteBatchId(null);
      setMsg({
        type: 'ok',
        text: `Dataset "${namaFile}" beserta seluruh baris anggarannya telah dihapus.`,
      });
      await loadBatches();
      onDataChanged();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus dataset.',
      });
    } finally {
      setDeletingBatchId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Pengaturan</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Konfigurasi sistem, impor data Excel 22 kolom, dan pengelolaan dataset anggaran
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('umum')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'umum'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Pengaturan Sistem</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'import'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Import Data Excel</span>
          </button>
        </div>
      </div>

      {activeTab === 'import' ? (
        <ImportExcelView
          defaultYear={settings?.tahunAnggaranAktif ?? 2026}
          defaultBatchSize={settings?.batchSizeImport ?? 500}
          userRole={userRole}
          currentUserId={currentUserId}
          onImportSuccess={() => {
            void loadBatches();
            onDataChanged();
          }}
        />
      ) : (
        <>
      {msg && (
        <div
          className={`rounded-lg border p-3 text-xs flex items-center gap-2 ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {msg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-w-3xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Pemerintah Daerah (Kop Laporan)
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={namaPemda}
              onChange={(e) => setNamaPemda(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tahun Anggaran Default
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              value={tahunAnggaranAktif}
              onChange={(e) => setTahunAnggaranAktif(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ukuran Batch Impor Excel (Baris / Request)
            </label>
            <select
              disabled={!isAdmin}
              value={batchSizeImport}
              onChange={(e) => setBatchSizeImport(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
            >
              <option value={250}>250 baris per batch</option>
              <option value={500}>500 baris per batch (Disarankan)</option>
              <option value={1000}>1.000 baris per batch</option>
              <option value={1500}>1.500 baris per batch</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Pejabat Penandatangan Laporan
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={kepalaBpkad}
              onChange={(e) => setKepalaBpkad(e.target.value)}
              placeholder="Contoh: Drs. Ahmad Subarjo, M.Si"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              NIP Pejabat Penandatangan
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={nipKepala}
              onChange={(e) => setNipKepala(e.target.value)}
              placeholder="Contoh: 19750101 200003 1 001"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kota / Lokasi Penandatangan
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={lokasiPenandatangan}
              onChange={(e) => setLokasiPenandatangan(e.target.value)}
              placeholder="Contoh: Semarang"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {isAdmin && (
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        )}
      </form>

      {/* Manajemen Dataset Impor */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Dataset File Excel Tersimpan ({batches.length})
        </h2>
        {batchesError && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-md p-3 text-xs">
            {batchesError}
          </div>
        )}
        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">File & Sheet</th>
                <th className="px-3 py-2 text-left">TA</th>
                <th className="px-3 py-2 text-right">Baris Valid</th>
                <th className="px-3 py-2 text-right">Total Nilai</th>
                <th className="px-3 py-2 text-left">Waktu Impor</th>
                {isAdmin && <th className="px-3 py-2 text-right">Hapus</th>}
              </tr>
            </thead>
            <tbody>
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-6 text-center text-slate-400">
                    Belum ada dataset tersimpan.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {b.namaFile} <span className="text-slate-400">({b.namaSheet})</span>
                    </td>
                    <td className="px-3 py-2 font-mono">{b.tahunAnggaran}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatAngka(b.jumlahValid)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {formatRupiah(b.totalAnggaran)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {formatTanggalWaktu(b.importedAt)}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {confirmDeleteBatchId === b.id ? (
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
                            className="p-1 text-red-700 hover:bg-red-50 rounded"
                            title="Hapus dataset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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
        </>
      )}
    </div>
  );
}
