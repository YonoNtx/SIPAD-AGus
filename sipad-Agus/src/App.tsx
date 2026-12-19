import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FileOutput,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  TableProperties,
  Users,
  X,
} from 'lucide-react';
import {
  authFetch,
  isSupabaseConfigured,
  logOut,
  signInWithEmail,
  signUpWithEmail,
  supabase,
} from './lib/supabase.ts';
import type {
  AppSettingsRecord,
  BudgetFilters,
  FilterOptionsResponse,
  UserProfileRecord,
} from './types/budget.ts';
import { DashboardView } from './components/DashboardView.tsx';
import { DataTableView } from './components/DataTableView.tsx';
import {
  RECAP_DIMENSIONS,
  RecapView,
  type RecapDimensionId,
} from './components/RecapView.tsx';
import { AnalysisView, type AnalisisSubmenuId } from './components/AnalysisView.tsx';
import {
  ReportsExportView,
  type LaporanSubmenuId,
} from './components/ReportsExportView.tsx';
import {
  SettingsView,
  UsersManagementView,
  type PengaturanSubmenuId,
} from './components/UsersSettingsView.tsx';

type MenuId =
  | 'dashboard'
  | 'rekening'
  | 'rekap_anggaran'
  | 'analisis'
  | 'laporan'
  | 'pengguna'
  | 'pengaturan';

interface SubmenuOption {
  id: string;
  label: string;
}

const MENU_ITEMS: Array<{
  id: MenuId;
  label: string;
  icon: typeof LayoutDashboard;
  submenus?: readonly SubmenuOption[];
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'rekening', label: 'Data Rekening Belanja', icon: TableProperties },
  {
    id: 'rekap_anggaran',
    label: 'Rekapitulasi Anggaran',
    icon: Layers,
    submenus: RECAP_DIMENSIONS.map((d) => ({ id: d.id, label: d.label })),
  },
  {
    id: 'analisis',
    label: 'Analisis Anggaran',
    icon: BarChart3,
    submenus: [
      { id: 'ringkasan', label: 'Ringkasan & Kualitas Data' },
      { id: 'perbandingan', label: 'Perbandingan 2 Tahun & Estimasi' },
    ],
  },
  {
    id: 'laporan',
    label: 'Laporan dan Export',
    icon: FileOutput,
    submenus: [
      { id: 'export', label: 'Laporan & Export' },
      { id: 'realisasi', label: 'Realisasi Anggaran' },
    ],
  },
  { id: 'pengguna', label: 'Manajemen Pengguna', icon: Users },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    icon: Settings,
    submenus: [
      { id: 'umum', label: 'Pengaturan Sistem' },
      { id: 'import', label: 'Import Data Excel' },
    ],
  },
];

export default function App() {
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  const [dbUser, setDbUser] = useState<UserProfileRecord | null>(null);
  const [settings, setSettings] = useState<AppSettingsRecord | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [activeMenu, setActiveMenu] = useState<MenuId>('dashboard');
  const [expandedMenu, setExpandedMenu] = useState<MenuId | null>(null);
  const [rekapDimension, setRekapDimension] = useState<RecapDimensionId>('perangkat_daerah');
  const [analisisTab, setAnalisisTab] = useState<AnalisisSubmenuId>('ringkasan');
  const [laporanTab, setLaporanTab] = useState<LaporanSubmenuId>('export');
  const [pengaturanTab, setPengaturanTab] = useState<PengaturanSubmenuId>('umum');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [filters, setFilters] = useState<BudgetFilters>({});
  const [filterOptions, setFilterOptions] = useState<FilterOptionsResponse | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sessionUser = data.session?.user ?? null;
      setAuthUser(sessionUser);
      setAuthReady(true);
      if (!sessionUser) {
        setDbUser(null);
        setSettings(null);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setAuthUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setDbUser(null);
        setSettings(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const loadUserProfile = useCallback(async () => {
    if (!authUser) return;
    setProfileLoading(true);
    setAuthError('');
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memverifikasi akun di server.');
      }
      const json = (await res.json()) as {
        user: UserProfileRecord;
        settings: AppSettingsRecord;
      };
      setDbUser(json.user);
      setSettings(json.settings);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
    } finally {
      setProfileLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    if (authUser) {
      void loadUserProfile();
    }
  }, [authUser, loadUserProfile]);

  const loadFilterOptions = useCallback(async () => {
    if (!dbUser) return;
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && k !== 'search') {
          params.set(k, String(v));
        }
      });
      const qs = params.toString();
      const res = await authFetch(`/api/filters${qs ? `?${qs}` : ''}`);
      if (res.ok) {
        const json = (await res.json()) as FilterOptionsResponse;
        setFilterOptions(json);
      }
    } catch {
      // silent refresh error
    }
  }, [dbUser, filters]);

  useEffect(() => {
    if (dbUser) {
      void loadFilterOptions();
    }
  }, [dbUser, loadFilterOptions, refreshTrigger]);

  const handleAuthSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError('');
    setAuthSuccess('');
    try {
      const trimmedEmail = email.trim();
      if (authMode === 'login') {
        const { error } = await signInWithEmail(trimmedEmail, password);
        if (error) {
          throw new Error(
            error.message === 'Invalid login credentials'
              ? 'Email atau kata sandi tidak valid.'
              : error.message,
          );
        }
      } else {
        const { data, error } = await signUpWithEmail(trimmedEmail, password, fullName);
        if (error) {
          throw new Error(error.message);
        }
        if (!data.session) {
          setAuthSuccess(
            'Pendaftaran berhasil. Silakan periksa email Anda untuk verifikasi sebelum masuk.',
          );
          setAuthMode('login');
          setPassword('');
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Proses autentikasi gagal.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setDbUser(null);
    setSettings(null);
    setFilters({});
    setEmail('');
    setPassword('');
    setFullName('');
    setAuthError('');
    setAuthSuccess('');
    setActiveMenu('dashboard');
    setRekapDimension('perangkat_daerah');
    setAnalisisTab('ringkasan');
    setLaporanTab('export');
    setPengaturanTab('umum');
  };

  const handleSelectMenu = (id: MenuId) => {
    setActiveMenu(id);
    const hasSubmenus = MENU_ITEMS.some((m) => m.id === id && m.submenus && m.submenus.length > 0);
    setExpandedMenu(hasSubmenus ? id : null);
    setMobileMenuOpen(false);
  };

  const handleSelectSubmenu = (menuId: MenuId, subId: string) => {
    setActiveMenu(menuId);
    setExpandedMenu(menuId);
    if (menuId === 'rekap_anggaran') {
      setRekapDimension(subId as RecapDimensionId);
    } else if (menuId === 'analisis') {
      setAnalisisTab(subId as AnalisisSubmenuId);
    } else if (menuId === 'laporan') {
      setLaporanTab(subId as LaporanSubmenuId);
    } else if (menuId === 'pengaturan') {
      setPengaturanTab(subId as PengaturanSubmenuId);
    }
    setMobileMenuOpen(false);
  };

  const getActiveSubmenuId = (menuId: MenuId): string | null => {
    if (menuId === 'rekap_anggaran') return rekapDimension;
    if (menuId === 'analisis') return analisisTab;
    if (menuId === 'laporan') return laporanTab;
    if (menuId === 'pengaturan') return pengaturanTab;
    return null;
  };

  const triggerGlobalRefresh = () => {
    setRefreshTrigger((n) => n + 1);
  };

  if (!authReady || (authUser && profileLoading && !dbUser)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center mx-auto">
            <Landmark className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-700">Memuat SIPAD-Anggaran...</p>
        </div>
      </div>
    );
  }

  if (!authUser || !dbUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              SIPAD-Anggaran
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sistem Pengelolaan, Pengelompokan, Analisis, dan Rekapitulasi Anggaran Belanja
              Pemerintah Daerah berbasis data Excel 22 kolom dan Supabase PostgreSQL.
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-md p-3 text-xs leading-relaxed">
              Konfigurasi Supabase belum diisi. Tambahkan <code className="font-mono">VITE_SUPABASE_URL</code>{' '}
              dan <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> pada file{' '}
              <code className="font-mono">.env</code> lalu mulai ulang server.
            </div>
          )}

          {authError && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-md p-3 text-xs">
              {authError}
            </div>
          )}

          {authSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-md p-3 text-xs">
              {authSuccess}
            </div>
          )}

          <div className="flex border border-slate-200 rounded-md p-1 bg-slate-50 gap-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                authMode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                authMode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4">
            {authMode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-700">
                  Nama Lengkap
                </label>
                <input
                  id="auth-fullname"
                  name="fullname"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                Email
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@instansi.go.id"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  enterKeyHint="done"
                  minLength={6}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn || !isSupabaseConfigured}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2.5"
            >
              <span>
                {signingIn
                  ? authMode === 'login'
                    ? 'Memverifikasi Akun...'
                    : 'Mendaftarkan Akun...'
                  : authMode === 'login'
                    ? 'Masuk'
                    : 'Buat Akun'}
              </span>
            </button>
          </form>

          {authUser && !dbUser && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full py-2 px-4 text-xs text-slate-600 hover:text-slate-900"
            >
              Keluar & Ganti Akun
            </button>
          )}

          <div className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-slate-100">
            Akses terautentikasi melalui Supabase melindungi impor file Excel berskala besar,
            analisis rekening belanja, dan pencetakan laporan Excel & PDF.
          </div>
        </div>
      </div>
    );
  }

  const activeMenuObj = MENU_ITEMS.find((m) => m.id === activeMenu) ?? MENU_ITEMS[0];
  const activeSubmenuId = getActiveSubmenuId(activeMenu);
  const activeSubmenuLabel = activeMenuObj.submenus?.find(
    (s) => s.id === activeSubmenuId,
  )?.label;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className="px-5 py-5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">SIPAD-Anggaran</div>
            <div className="text-[11px] text-slate-400 truncate">
              Dinas Kesehatan
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
          aria-label="Tutup navigasi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeMenu === item.id;
          const hasSubmenus = Boolean(item.submenus && item.submenus.length > 0);
          const isExpanded = expandedMenu === item.id;
          const currentSubId = getActiveSubmenuId(item.id);

          return (
            <div key={item.id}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleSelectMenu(item.id)}
                  className={`flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors text-left whitespace-nowrap ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
                {hasSubmenus && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMenu((prev) => (prev === item.id ? null : item.id))
                    }
                    className={`p-2 rounded-md transition-colors shrink-0 ${
                      active
                        ? 'text-teal-200 hover:bg-teal-800'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    }`}
                    aria-label={`Tampilkan submenu ${item.label}`}
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              {hasSubmenus && isExpanded && item.submenus && (
                <div className="mt-1 ml-4 pl-3 border-l border-slate-700/80 space-y-0.5">
                  {item.submenus.map((sub) => {
                    const subActive = active && currentSubId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectSubmenu(item.id, sub.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-[11px] transition-colors truncate whitespace-nowrap ${
                          subActive
                            ? 'bg-slate-800 text-teal-300 font-semibold'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                        }`}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="px-4 py-3.5 border-t border-slate-800 text-xs">
        <div className="font-medium text-white truncate">{dbUser.nama || dbUser.email}</div>
        <div className="text-[11px] text-slate-400 truncate">
          {dbUser.email} · <span className="capitalize">{dbUser.role}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{SidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="hidden sm:inline font-medium text-slate-700 whitespace-nowrap">
                {settings?.namaPemda || 'Pemerintah Daerah'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span
                className={`${
                  activeSubmenuLabel ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'
                } truncate`}
              >
                {activeMenuObj.label}
              </span>
              {activeSubmenuLabel && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-semibold text-slate-900 truncate">
                    {activeSubmenuLabel}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {dbUser.nama || dbUser.email} · TA {settings?.tahunAnggaranAktif ?? 2026}
            </span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeMenu === 'dashboard' && (
            <DashboardView
              filters={filters}
              filterOptions={filterOptions}
              userRole={dbUser.role}
              onChangeFilters={setFilters}
              onResetFilters={() => setFilters({})}
              onNavigateToImport={() => {
                setPengaturanTab('import');
                setExpandedMenu('pengaturan');
                setActiveMenu('pengaturan');
              }}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeMenu === 'rekening' && (
            <DataTableView
              filters={filters}
              filterOptions={filterOptions}
              settings={settings}
              onChangeFilters={setFilters}
              onResetFilters={() => setFilters({})}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeMenu === 'rekap_anggaran' && (
            <RecapView
              filters={filters}
              filterOptions={filterOptions}
              settings={settings}
              activeDimension={rekapDimension}
              onChangeDimension={setRekapDimension}
              onChangeFilters={setFilters}
              onResetFilters={() => setFilters({})}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeMenu === 'analisis' && (
            <AnalysisView
              filters={filters}
              filterOptions={filterOptions}
              settings={settings}
              activeTab={analisisTab}
              onChangeTab={setAnalisisTab}
              onChangeFilters={setFilters}
              onResetFilters={() => setFilters({})}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeMenu === 'laporan' && (
            <ReportsExportView
              filters={filters}
              filterOptions={filterOptions}
              settings={settings}
              userRole={dbUser.role}
              activeSubmenu={laporanTab}
              onChangeSubmenu={setLaporanTab}
              onChangeFilters={setFilters}
              onResetFilters={() => setFilters({})}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeMenu === 'pengguna' && <UsersManagementView currentUser={dbUser} />}

          {activeMenu === 'pengaturan' && (
            <SettingsView
              settings={settings}
              userRole={dbUser.role}
              currentUserId={dbUser.id}
              activeTab={pengaturanTab}
              onChangeTab={setPengaturanTab}
              onSettingsUpdated={setSettings}
              onDataChanged={triggerGlobalRefresh}
            />
          )}
        </main>
      </div>
    </div>
  );
}
