'use client';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx-js-style';
import {
  Search, Filter, RefreshCw, X, ChevronUp, ChevronDown, AlertCircle, Download,
  Trash2, Pencil, Check, Plus,
} from 'lucide-react';
import { Theme, tk, FONT_MONO } from '@/lib/theme';
import { apiJson } from '@/lib/apiFetch';

interface Props { theme: Theme; }

interface KertasRow {
  id: string;
  produk: string;
  jenis_kertas: string;
  gramasi: number;
  merk: string;
  ukuran_kertas: string;
  lebar: number;
  panjang: number;
  unit: string;
  saldo_awal: number;
  masuk: number;
  keluar: number;
  saldo_akhir: number;
  periode_awal: string;
  periode_akhir: string;
  periode_label: string;
  keterangan?: string;
  created_at: string;
}

interface PeriodeOption { periode_akhir: string; label: string; }

// Hanya dipakai untuk opsi dropdown; angka KPI dihitung dari baris yang tampil.
interface KertasOptions {
  jenis_list: string[];
  merk_list: string[];
  ukuran_list: string[];     // "79 x 109" (lebar x panjang)
  gramasi_list: number[];
  periode_options: PeriodeOption[];
}

const EMPTY_OPTS: KertasOptions = {
  jenis_list: [], merk_list: [], ukuran_list: [], gramasi_list: [], periode_options: [],
};

interface FilterState {
  periode: string;   // '' = data terbaru (default), 'all' = semua periode, atau periode_akhir
  jenis: string;
  merk: string;
  gramasi: string;
  ukuran: string;
}
const FILTER_INIT: FilterState = { periode: '', jenis: 'all', merk: 'all', gramasi: 'all', ukuran: 'all' };

type SortKey =
  | 'merk' | 'jenis_kertas' | 'gramasi' | 'ukuran' | 'unit' | 'periode_akhir'
  | 'saldo_awal' | 'masuk' | 'keluar' | 'saldo_akhir';
type SortDir = 'asc' | 'desc';

// Dua kolom pertama di-sticky (kiri).
const COLUMNS: { key: SortKey; label: string; right?: boolean }[] = [
  { key: 'merk',          label: 'Merk' },
  { key: 'jenis_kertas',  label: 'Jenis' },
  { key: 'gramasi',       label: 'Gramasi',       right: true },
  { key: 'ukuran',        label: 'Ukuran (L×P)',  right: true },
  { key: 'unit',          label: 'Unit' },
  { key: 'periode_akhir', label: 'Periode' },
  { key: 'saldo_awal',    label: 'Saldo Awal',    right: true },
  { key: 'masuk',         label: 'Masuk',         right: true },
  { key: 'keluar',        label: 'Keluar',        right: true },
  { key: 'saldo_akhir',   label: 'Saldo Akhir',   right: true },
];

const STICKY: Partial<Record<SortKey, { left: number; width: number }>> = {
  merk:         { left: 0,   width: 120 },
  jenis_kertas: { left: 120, width: 170 },
};
const LAST_STICKY: SortKey = 'jenis_kertas';

// HELPERS
function fmtNum(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || isNaN(n)) return '—';
  return n.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(decimals, 3) });
}
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const ukuranText = (r: KertasRow) => `${r.lebar} × ${r.panjang}`;
const isLowStock = (r: KertasRow) => r.saldo_awal > 0 && r.saldo_akhir < r.saldo_awal * 0.2;
const sumOf = (list: KertasRow[], key: 'saldo_awal' | 'masuk' | 'keluar' | 'saldo_akhir') =>
  list.reduce((s, r) => s + r[key], 0);

// Kolom NUMERIC dari PostgreSQL bisa datang sebagai string
function normalizeRow(r: KertasRow): KertasRow {
  return {
    ...r,
    gramasi: Number(r.gramasi) || 0,
    lebar: Number(r.lebar) || 0,
    panjang: Number(r.panjang) || 0,
    saldo_awal: Number(r.saldo_awal) || 0,
    masuk: Number(r.masuk) || 0,
    keluar: Number(r.keluar) || 0,
    saldo_akhir: Number(r.saldo_akhir) || 0,
  };
}

function useBreakpoint() {
  const [bp, setBp] = useState<'mobile' | 'tablet' | 'desktop'>('desktop');
  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      setBp(w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop');
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  return bp;
}

// Form Modal
interface FormData {
  produk: string; jenis_kertas: string; gramasi: string; merk: string;
  lebar: string; panjang: string; unit: string;
  saldo_awal: string; masuk: string; keluar: string;
  periode: string; keterangan: string;
}

const EMPTY_FORM: FormData = {
  produk: '', jenis_kertas: '', gramasi: '', merk: '',
  lebar: '', panjang: '', unit: 'lbr',
  saldo_awal: '0', masuk: '0', keluar: '0',
  periode: new Date().toISOString().slice(0, 7),
  keterangan: '',
};

const UNIT_OPTIONS  = ['lbr', 'rim', 'kg', 'rol'];

function FormModal({
  theme, mode, initial, onClose, onSaved,
}: {
  theme: Theme; mode: 'create' | 'edit';
  initial?: KertasRow; onClose: () => void; onSaved: () => void;
}) {
  const t = tk[theme];
  const [form, setForm] = useState<FormData>(() =>
    initial ? {
      produk: initial.produk, jenis_kertas: initial.jenis_kertas,
      gramasi: String(initial.gramasi), merk: initial.merk,
      lebar: String(initial.lebar), panjang: String(initial.panjang),
      unit: initial.unit, saldo_awal: String(initial.saldo_awal),
      masuk: String(initial.masuk), keluar: String(initial.keluar),
      periode: (initial.periode_akhir || '').slice(0, 7) || new Date().toISOString().slice(0, 7),
      keterangan: initial.keterangan || '',
    } : EMPTY_FORM
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [jenisList, setJenisList] = useState<string[]>([]);

  // Saran jenis kertas diambil dari semua data, tidak terpengaruh filter tabel
  useEffect(() => {
    apiJson('/api/kertas/summary?periode_akhir=all')
      .then(r => { if (r.success) setJenisList(r.data.jenis_list ?? []); })
      .catch(() => {});
  }, []);

  const inp: React.CSSProperties = {
    width: '100%', padding: '8px 10px', fontSize: 12, borderRadius: 7,
    background: t.inputBg, border: `1px solid ${t.borderInput}`,
    color: t.text, outline: 'none', fontFamily: FONT_MONO,
    boxSizing: 'border-box',
  };
  const sel: React.CSSProperties = { ...inp, cursor: 'pointer' };
  const lbl: React.CSSProperties = {
    fontSize: 9, fontWeight: 700, color: t.textMuted,
    fontFamily: FONT_MONO, textTransform: 'uppercase',
    letterSpacing: '0.08em', display: 'block', marginBottom: 4,
  };

  useEffect(() => {
    if (mode === 'create' && form.jenis_kertas && form.gramasi && form.merk && form.lebar && form.panjang) {
      const name = `KERTAS ${form.jenis_kertas.toUpperCase()} ${form.merk.toUpperCase()} ${form.gramasi}GR × ${form.lebar}CM × ${form.panjang}CM`;
      setForm(f => ({ ...f, produk: name }));
    }
  }, [form.jenis_kertas, form.gramasi, form.merk, form.lebar, form.panjang, mode]);

  const handleSave = async () => {
    if (!form.produk || !form.jenis_kertas || !form.gramasi || !form.periode) {
      setErr('Produk, jenis kertas, gramasi, dan periode wajib diisi'); return;
    }
    setSaving(true); setErr('');
    try {
      const body = {
        ...form,
        gramasi: Number(form.gramasi), lebar: Number(form.lebar),
        panjang: Number(form.panjang), saldo_awal: Number(form.saldo_awal),
        masuk: Number(form.masuk), keluar: Number(form.keluar),
      };
      const url    = mode === 'edit' ? `/api/kertas?id=${initial!.id}` : '/api/kertas';
      const method = mode === 'edit' ? 'PUT' : 'POST';
      const r = await apiJson(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.success) { onSaved(); onClose(); }
      else setErr(r.error || 'Gagal menyimpan');
    } catch { setErr('Koneksi gagal'); }
    finally { setSaving(false); }
  };

  return (
    <div onClick={e => e.target === e.currentTarget && onClose()} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, backdropFilter: 'blur(4px)' }}>
      <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 16, padding: 22, width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: t.text, fontFamily: FONT_MONO }}>
            {mode === 'create' ? '+ Tambah Stok Kertas' : `Edit — ${initial?.produk?.slice(0, 30)}…`}
          </div>
          <button onClick={onClose} style={{ width: 26, height: 26, borderRadius: 7, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: t.textMuted }}>
            <X size={12} />
          </button>
        </div>

        {err && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 10px', borderRadius: 7, marginBottom: 14, background: t.negBg, border: `1px solid ${t.negBorder}`, color: t.negText, fontSize: 11, fontFamily: FONT_MONO }}>
            <AlertCircle size={12} />{err}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 0.8fr 1fr', gap: 10 }}>
            <div>
              <label style={lbl}>Jenis Kertas *</label>
              <input style={inp} type="text" list="kertas-jenis-list" placeholder="Pilih atau ketik…" value={form.jenis_kertas} onChange={e => setForm(f => ({ ...f, jenis_kertas: e.target.value.toUpperCase() }))} />
              <datalist id="kertas-jenis-list">
                {jenisList.map(j => <option key={j} value={j} />)}
              </datalist>
            </div>
            <div>
              <label style={lbl}>Gramasi *</label>
              <input style={inp} type="number" placeholder="230" value={form.gramasi} onChange={e => setForm(f => ({ ...f, gramasi: e.target.value }))} />
            </div>
            <div>
              <label style={lbl}>Merk *</label>
              <input style={inp} type="text" placeholder="Pindodeli" value={form.merk} onChange={e => setForm(f => ({ ...f, merk: e.target.value }))} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.7fr', gap: 10 }}>
            <div>
              <label style={lbl}>Lebar (cm)</label>
              <input style={inp} type="number" step="0.01" placeholder="79" value={form.lebar} onChange={e => setForm(f => ({ ...f, lebar: e.target.value }))} />
            </div>
            <div>
              <label style={lbl}>Panjang (cm)</label>
              <input style={inp} type="number" step="0.01" placeholder="109" value={form.panjang} onChange={e => setForm(f => ({ ...f, panjang: e.target.value }))} />
            </div>
            <div>
              <label style={lbl}>Unit</label>
              <select style={sel} value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
                {UNIT_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label style={lbl}>Nama Produk *</label>
            <input style={inp} type="text" placeholder="Nama produk otomatis atau isi manual" value={form.produk} onChange={e => setForm(f => ({ ...f, produk: e.target.value }))} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <div>
              <label style={lbl}>Saldo Awal</label>
              <input style={inp} type="number" value={form.saldo_awal} onChange={e => setForm(f => ({ ...f, saldo_awal: e.target.value }))} />
            </div>
            <div>
              <label style={lbl}>Masuk</label>
              <input style={inp} type="number" value={form.masuk} onChange={e => setForm(f => ({ ...f, masuk: e.target.value }))} />
            </div>
            <div>
              <label style={lbl}>Keluar</label>
              <input style={inp} type="number" value={form.keluar} onChange={e => setForm(f => ({ ...f, keluar: e.target.value }))} />
            </div>
          </div>

          <div style={{ padding: '8px 12px', borderRadius: 8, background: t.card2bg, border: `1px solid ${t.card2border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: t.textSub, fontFamily: FONT_MONO }}>Saldo Akhir (otomatis)</span>
            <span style={{ fontSize: 14, fontWeight: 800, color: t.card2text, fontFamily: FONT_MONO }}>
              {(Number(form.saldo_awal) + Number(form.masuk) - Number(form.keluar)).toLocaleString('id-ID')} {form.unit}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
            <div>
              <label style={lbl}>Periode *</label>
              <input style={inp} type="month" value={form.periode} onChange={e => setForm(f => ({ ...f, periode: e.target.value }))} />
            </div>
            <div>
              <label style={lbl}>Keterangan</label>
              <input style={inp} type="text" placeholder="Opsional…" value={form.keterangan} onChange={e => setForm(f => ({ ...f, keterangan: e.target.value }))} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button onClick={onClose} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 600, background: t.inputBg, color: t.textSub, border: `1px solid ${t.borderInput}`, cursor: 'pointer' }}>Batal</button>
          <button onClick={handleSave} disabled={saving} style={{ padding: '8px 20px', borderRadius: 8, fontSize: 12, fontWeight: 700, border: 'none', background: saving ? t.inputBg : '#6366f1', color: saving ? t.textMuted : '#fff', cursor: saving ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            {saving ? 'Menyimpan…' : <><Check size={12} />Simpan</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// Main Component
export default function KertasTab({ theme }: Props) {
  const t = tk[theme];
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const isTablet = bp === 'tablet';

  const [rows, setRows] = useState<KertasRow[]>([]);
  const [jenisRows, setJenisRows] = useState<KertasRow[]>([]); // untuk kartu per jenis (tanpa filter jenis)
  const [opts, setOpts] = useState<KertasOptions>(EMPTY_OPTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [filters, setFilters] = useState<FilterState>(FILTER_INIT);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [sortKey, setSortKey] = useState<SortKey>('merk');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [filterOpen, setFilterOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<KertasRow | null>(null);

  const [modal, setModal] = useState<'create' | 'edit' | 'delete' | null>(null);
  const [selected, setSelected] = useState<KertasRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = (type: 'ok' | 'err', text: string) => {
    clearTimeout(toastTimer.current);
    setToast({ type, text });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  };
  const reload = () => setReloadKey(k => k + 1);

  // Ambil data setiap filter (server-side) berubah / tombol refresh ditekan
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const p = new URLSearchParams();
    if (filters.jenis   !== 'all') p.set('jenis_kertas', filters.jenis);
    if (filters.merk    !== 'all') p.set('merk',         filters.merk);
    if (filters.ukuran  !== 'all') p.set('ukuran',       filters.ukuran);
    if (filters.gramasi !== 'all') p.set('gramasi',      filters.gramasi);
    if (filters.periode)           p.set('periode_akhir', filters.periode); // kosong = backend pilih data terbaru

    const noJenis = new URLSearchParams(p);
    noJenis.delete('jenis_kertas');

    Promise.all([
      apiJson(`/api/kertas?${p}`),
      apiJson(`/api/kertas/summary?${p}`),
      filters.jenis !== 'all' ? apiJson(`/api/kertas?${noJenis}`) : Promise.resolve(null),
    ])
      .then(([dataRes, sumRes, allRes]) => {
        if (cancelled) return;
        if (!dataRes.success || !sumRes.success) {
          setError(dataRes.error || sumRes.error || 'Gagal memuat data');
          return;
        }
        const data: KertasRow[] = (dataRes.data ?? []).map(normalizeRow);
        setRows(data);
        setJenisRows(allRes?.success ? (allRes.data ?? []).map(normalizeRow) : data);
        setOpts({ ...EMPTY_OPTS, ...sumRes.data });
      })
      .catch(() => { if (!cancelled) setError('Gagal memuat data'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [filters, reloadKey]);

  // Reset filter yang nilainya sudah tidak tersedia setelah filter lain berubah
  useEffect(() => {
    if (loading || error) return;
    const invalid: Partial<FilterState> = {};
    const check = (key: keyof FilterState, list: string[]) => {
      if (filters[key] !== 'all' && !list.includes(filters[key])) invalid[key] = 'all';
    };
    check('jenis', opts.jenis_list);
    check('merk', opts.merk_list);
    check('ukuran', opts.ukuran_list);
    check('gramasi', opts.gramasi_list.map(String));

    if (Object.keys(invalid).length) setFilters(f => ({ ...f, ...invalid }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts, loading]);

  const setF = (key: keyof FilterState) => (v: string) => setFilters(f => ({ ...f, [key]: v }));
  const activeCount = (['jenis', 'merk', 'gramasi', 'ukuran'] as const).filter(k => filters[k] !== 'all').length;
  const resetFilters = () => {
    setFilters(f => ({ ...FILTER_INIT, periode: f.periode }));
    setSearchInput(''); setSearch('');
  };

  const matchSearch = (r: KertasRow) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.produk, r.merk, r.jenis_kertas, ukuranText(r)].some(v => (v ?? '').toLowerCase().includes(q));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => rows.filter(matchSearch), [rows, search]);

  const sorted = useMemo(() => {
    const val = (r: KertasRow): string | number =>
      sortKey === 'ukuran' ? r.lebar * 100000 + r.panjang : (r[sortKey] ?? '');
    return [...filtered].sort((a, b) => {
      const av = val(a);
      const bv = val(b);
      const cmp = typeof av === 'string' ? av.localeCompare(String(bv)) : av - Number(bv);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir]);

  const toggleSort = (k: SortKey) => {
    if (k === sortKey) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(k); setSortDir('asc'); }
  };

  // Kolom Periode hanya relevan saat melihat semua periode
  const columns = filters.periode === 'all' ? COLUMNS : COLUMNS.filter(c => c.key !== 'periode_akhir');

  const periodeLabel =
    filters.periode === 'all' ? 'Semua Periode'
    : filters.periode ? opts.periode_options.find(o => o.periode_akhir === filters.periode)?.label
    : rows[0]?.periode_label;

  const totals = {
    saldo_awal: sumOf(sorted, 'saldo_awal'),
    masuk: sumOf(sorted, 'masuk'),
    keluar: sumOf(sorted, 'keluar'),
    saldo_akhir: sumOf(sorted, 'saldo_akhir'),
  };

  // KPI
  const units = [...new Set(sorted.map(r => r.unit))];
  const unitLabel = units.length === 0 ? '—' : units.length === 1 ? units[0] : `gabungan ${units.join(' + ')}`;
  const lowCount = sorted.filter(isLowStock).length;
  const jenisCount = new Set(sorted.map(r => r.jenis_kertas)).size;

  const kpiCards = [
    { label: 'Total Produk', value: fmtNum(sorted.length),      sub: `${fmtNum(jenisCount)} jenis kertas`, color: t.card2text, bg: t.card2bg, border: t.card2border },
    { label: 'Total Saldo',  value: fmtNum(totals.saldo_akhir), sub: unitLabel,                            color: t.card1text, bg: t.card1bg, border: t.card1border },
    { label: 'Total Masuk',  value: fmtNum(totals.masuk),       sub: unitLabel,                            color: '#10b981',   bg: t.card2bg, border: t.card2border },
    { label: 'Total Keluar', value: fmtNum(totals.keluar),      sub: unitLabel,                            color: t.card3text, bg: t.card3bg, border: t.card3border },
    { label: 'Stok Menipis', value: fmtNum(lowCount),           sub: 'sisa < 20% dari saldo awal',         color: '#ef4444',   bg: t.card4bg, border: t.card4border },
  ];

  // Ringkasan per jenis (ikut pencarian, tidak ikut filter jenis)
  const perJenis = useMemo(() => {
    const list = jenisRows.filter(matchSearch);
    return [...new Set(list.map(r => r.jenis_kertas))]
      .map(jenis => {
        const items = list.filter(r => r.jenis_kertas === jenis);
        return {
          jenis, count: items.length,
          saldo: sumOf(items, 'saldo_akhir'), masuk: sumOf(items, 'masuk'), keluar: sumOf(items, 'keluar'),
        };
      })
      .sort((a, b) => b.saldo - a.saldo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jenisRows, search]);

  const handleDelete = async () => {
    if (!selected) return;
    setDeleting(true);
    try {
      const r = await apiJson(`/api/kertas?id=${selected.id}`, { method: 'DELETE' });
      if (r.success) { showToast('ok', 'Data berhasil dihapus'); setModal(null); reload(); }
      else showToast('err', r.error || 'Gagal menghapus');
    } catch { showToast('err', 'Koneksi gagal'); }
    finally { setDeleting(false); }
  };

  const openEdit = (row: KertasRow) => { setDetailTarget(null); setSelected(row); setModal('edit'); };
  const openDelete = (row: KertasRow) => { setDetailTarget(null); setSelected(row); setModal('delete'); };

  // Bersihkan teks filter agar aman jadi nama file
  const slug = (s: string) =>
    s.trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30);

  const buildExportFileName = () => {
    const parts = ['Alokasi_Kertas'];
    if (periodeLabel)              parts.push(slug(periodeLabel));
    if (filters.jenis !== 'all')   parts.push(slug(filters.jenis));
    if (filters.merk !== 'all')    parts.push(slug(filters.merk));
    if (filters.gramasi !== 'all') parts.push(`${slug(filters.gramasi)}gr`);
    if (filters.ukuran !== 'all')  parts.push(slug(filters.ukuran));
    if (search.trim())             parts.push(`Cari-${slug(search)}`);
    parts.push(todayIso());
    return `${parts.join('_')}.xlsx`;
  };

  const handleExport = () => {
    if (sorted.length === 0) return;

    const hex = (c: string) => c.replace('#', '').toUpperCase();
    const border = (color: string) => ({
      top:    { style: 'thin', color: { rgb: color } },
      bottom: { style: 'thin', color: { rgb: color } },
      left:   { style: 'thin', color: { rgb: color } },
      right:  { style: 'thin', color: { rgb: color } },
    });

    const cBorder = hex(t.border);
    const cText   = hex(t.text);
    const cHead   = hex(t.infoBg);
    const numeric: string[] = ['gramasi', 'saldo_awal', 'masuk', 'keluar', 'saldo_akhir'];
    const numFmt = (n: number) => (Number.isInteger(n) ? '#,##0' : '#,##0.00');

    // Di Excel, Nama Produk dan Periode selalu disertakan
    const exportCols: { key: SortKey | 'produk'; label: string; right?: boolean }[] =
      [{ key: 'produk', label: 'Nama Produk' }, ...COLUMNS];

    const headStyle = {
      font: { bold: true, color: { rgb: cText } },
      fill: { patternType: 'solid', fgColor: { rgb: cHead } },
      alignment: { vertical: 'center', horizontal: 'left' },
      border: border(cBorder),
    };

    const header = exportCols.map(c => ({
      t: 's',
      v: c.label.toUpperCase(),
      s: { ...headStyle, alignment: { vertical: 'center', horizontal: c.right ? 'right' : 'left' } },
    }));

    const body = sorted.map((row, i) => {
      const bg = hex(i % 2 === 1 ? t.tableAlt : t.cardbg);
      return exportCols.map(c => {
        const red = c.key === 'saldo_akhir' && isLowStock(row);
        const s = {
          font: { bold: c.key === 'saldo_akhir', color: { rgb: red ? 'EF4444' : cText } },
          fill: { patternType: 'solid', fgColor: { rgb: bg } },
          alignment: { vertical: 'top', horizontal: c.right ? 'right' : 'left' },
          border: border(cBorder),
        };
        if (numeric.includes(c.key)) {
          const n = Number(row[c.key as keyof KertasRow]) || 0;
          return { t: 'n', v: n, z: numFmt(n), s };
        }
        if (c.key === 'ukuran') return { t: 's', v: ukuranText(row), s };
        if (c.key === 'periode_akhir') return { t: 's', v: row.periode_label ?? '—', s };
        return { t: 's', v: String(row[c.key as keyof KertasRow] ?? '—'), s };
      });
    });

    const footStyle = {
      ...headStyle,
      border: { ...border(cBorder), top: { style: 'medium', color: { rgb: hex(t.borderInput) } } },
    };
    const footer = exportCols.map(c => {
      if (c.key === 'produk') return { t: 's', v: `TOTAL (${fmtNum(sorted.length)} baris)`, s: footStyle };
      if (c.key === 'saldo_awal' || c.key === 'masuk' || c.key === 'keluar' || c.key === 'saldo_akhir') {
        const n = totals[c.key];
        return { t: 'n', v: n, z: numFmt(n), s: { ...footStyle, alignment: { vertical: 'center', horizontal: 'right' } } };
      }
      return { t: 's', v: '', s: footStyle };
    });

    const ws = XLSX.utils.aoa_to_sheet([header, ...body, footer]);
    ws['!cols'] = exportCols.map(c => ({ wch: c.key === 'produk' ? 52 : c.key === 'jenis_kertas' ? 24 : 16 }));
    ws['!rows'] = [{ hpt: 22 }];
    ws['!autofilter'] = {
      ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: body.length, c: exportCols.length - 1 } }),
    };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Alokasi Kertas');
    XLSX.writeFile(wb, buildExportFileName());
  };

  // styles
  const thS: React.CSSProperties = {
    position: 'sticky', top: 0, zIndex: 1,
    padding: '7px 10px', fontSize: 9, fontWeight: 800, textTransform: 'uppercase',
    letterSpacing: '0.07em', color: t.text, borderBottom: `1px solid ${t.border}`,
    fontFamily: FONT_MONO, background: t.infoBg, whiteSpace: 'nowrap', cursor: 'pointer',
  };
  const tdS: React.CSSProperties = {
    padding: '7px 10px', fontFamily: FONT_MONO, fontSize: 11,
    borderBottom: `1px solid ${t.border}`, whiteSpace: 'nowrap',
  };
  const tfS: React.CSSProperties = {
    position: 'sticky', bottom: 0, zIndex: 2,
    padding: '8px 10px', fontFamily: FONT_MONO, fontSize: 11, fontWeight: 800,
    color: t.text, background: t.infoBg, borderTop: `2px solid ${t.borderInput}`,
    whiteSpace: 'nowrap',
  };
  const inputS: React.CSSProperties = {
    height: 28, paddingLeft: 26, paddingRight: 28, fontSize: 11, borderRadius: 6,
    background: t.inputBg, border: `1px solid ${t.borderInput}`, color: t.text,
    outline: 'none', width: 200, fontFamily: FONT_MONO,
  };
  const selectS: React.CSSProperties = {
    height: 28, padding: '0 28px 0 10px', borderRadius: 6, background: t.filterbg,
    border: `1px solid ${t.borderInput}`, color: t.text, outline: 'none',
    fontSize: 11, fontFamily: FONT_MONO, cursor: 'pointer',
  };
  const iconBtnS: React.CSSProperties = {
    height: 28, width: 28, borderRadius: 6, background: t.inputBg, border: `1px solid ${t.borderInput}`,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    color: t.textMuted, flexShrink: 0,
  };
  const actionBtnS = (bg: string, bd: string): React.CSSProperties => ({
    width: 26, height: 26, borderRadius: 6, background: bg, border: `1px solid ${bd}`,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  });

  const stickyBase = (key: SortKey): React.CSSProperties => {
    const s = STICKY[key];
    if (!s) return {};
    return {
      position: 'sticky', left: s.left, minWidth: s.width, maxWidth: s.width,
      borderRight: key === LAST_STICKY ? `2px solid ${t.borderInput}` : undefined,
    };
  };

  const SortIcon = ({ k }: { k: SortKey }) => sortKey === k
    ? (sortDir === 'asc' ? <ChevronUp size={9} color="#6366f1" /> : <ChevronDown size={9} color="#6366f1" />)
    : <ChevronUp size={9} color={t.text} />;

  const JenisBadge = ({ jenis }: { jenis: string }) => (
    <span style={{ padding: '2px 7px', borderRadius: 8, fontSize: 9, fontWeight: 600, fontFamily: FONT_MONO, background: t.inputBg, color: t.text, border: `1px solid ${t.borderInput}`, whiteSpace: 'nowrap' }}>
      {jenis}
    </span>
  );

  // Toolbar
  const SearchBox = (
    <div style={{ position: 'relative', flex: isMobile ? 1 : undefined }}>
      <Search size={11} color={t.textMuted} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }} />
      <input
        type="text" placeholder="Cari produk / merk / ukuran…" value={searchInput}
        onChange={e => setSearchInput(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') setSearch(searchInput); }}
        style={{ ...inputS, width: isMobile ? '100%' : 200 }}
      />
      {searchInput && (
        <button aria-label="Hapus pencarian" onClick={() => { setSearchInput(''); setSearch(''); }} style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: t.textMuted, display: 'flex', padding: 0 }}>
          <X size={10} />
        </button>
      )}
    </div>
  );

  const Selects = (
    <>
      <select value={filters.periode} onChange={e => setF('periode')(e.target.value)} style={selectS}>
        <option value="">Data Terbaru</option>
        <option value="all">Semua Periode</option>
        {opts.periode_options.map(o => <option key={o.periode_akhir} value={o.periode_akhir}>{o.label}</option>)}
      </select>
      <select value={filters.jenis} onChange={e => setF('jenis')(e.target.value)} style={selectS}>
        <option value="all">Semua Jenis</option>
        {opts.jenis_list.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <select value={filters.merk} onChange={e => setF('merk')(e.target.value)} style={selectS}>
        <option value="all">Semua Merk</option>
        {opts.merk_list.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <select value={filters.gramasi} onChange={e => setF('gramasi')(e.target.value)} style={selectS}>
        <option value="all">Semua Gramasi</option>
        {opts.gramasi_list.map(o => <option key={o} value={String(o)}>{o} gr</option>)}
      </select>
      <select value={filters.ukuran} onChange={e => setF('ukuran')(e.target.value)} style={selectS}>
        <option value="all">Semua Ukuran</option>
        {opts.ukuran_list.map(o => <option key={o} value={o}>{o} cm</option>)}
      </select>
    </>
  );

  const SearchBtn = (
    <button onClick={() => setSearch(searchInput)} style={{ height: 28, padding: '0 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, background: '#6366f1', border: 'none', color: '#fff', cursor: 'pointer', fontFamily: FONT_MONO, flexShrink: 0 }}>
      Cari
    </button>
  );

  const ResetBtn = (activeCount > 0 || search) ? (
    <button onClick={resetFilters} style={{ height: 28, padding: '0 10px', borderRadius: 6, fontSize: 11, fontFamily: FONT_MONO, background: 'transparent', border: `1px solid ${t.borderInput}`, color: t.textMuted, cursor: 'pointer', flexShrink: 0 }}>
      Reset
    </button>
  ) : null;

  const exportDisabled = loading || sorted.length === 0;
  const ExportBtn = (
    <button
      onClick={handleExport}
      disabled={exportDisabled}
      title="Export ke Excel"
      style={{
        height: 28, padding: '0 10px', borderRadius: 6, fontSize: 11, fontWeight: 700,
        fontFamily: FONT_MONO, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0,
        background: 'transparent', border: `1px solid ${t.borderInput}`, color: t.text,
        cursor: exportDisabled ? 'not-allowed' : 'pointer', opacity: exportDisabled ? 0.5 : 1,
      }}
    >
      <Download size={12} /> Export
    </button>
  );

  const AddBtn = (
    <button
      onClick={() => { setSelected(null); setModal('create'); }}
      style={{ height: 28, padding: '0 12px', borderRadius: 6, fontSize: 11, fontWeight: 700, background: '#6366f1', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, fontFamily: FONT_MONO, flexShrink: 0 }}
    >
      <Plus size={12} /> Tambah
    </button>
  );

  const Toolbar = isMobile || isTablet ? (
    <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', cursor: 'pointer' }} onClick={() => setFilterOpen(o => !o)}>
        <Filter size={12} color={t.textMuted} />
        <span style={{ fontSize: 11, color: t.text, fontFamily: FONT_MONO, fontWeight: 600, flex: 1 }}>
          Filter{activeCount > 0 ? ` (${activeCount})` : ''}
        </span>
        {filterOpen ? <ChevronUp size={13} color={t.text} /> : <ChevronDown size={13} color={t.text} />}
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 6 }}>
          {AddBtn}
          {ExportBtn}
          <button aria-label="Muat ulang" onClick={reload} style={iconBtnS}><RefreshCw size={11} /></button>
        </div>
      </div>

      {filterOpen && (
        <div style={{ padding: '12px 14px', borderTop: `1px solid ${t.border}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{Selects}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {SearchBox}
            {SearchBtn}
            {ResetBtn}
          </div>
        </div>
      )}
    </div>
  ) : (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 12, padding: '10px 14px' }}>
      <Filter size={11} color={t.textMuted} />
      <span style={{ fontSize: 10, color: t.textMuted, fontFamily: FONT_MONO }}>Filter</span>
      <div style={{ flex: 1 }} />
      {Selects}
      {SearchBox}
      {SearchBtn}
      {ResetBtn}
      {ExportBtn}
      {AddBtn}
      <button aria-label="Muat ulang" onClick={reload} style={iconBtnS}><RefreshCw size={12} /></button>
    </div>
  );

  const KpiRow = (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(5,1fr)', gap: isMobile ? 8 : 12 }}>
      {kpiCards.map((card, i) => (
        <div
          key={card.label}
          style={{
            borderRadius: 13, padding: isMobile ? '10px 11px' : '12px 14px',
            background: card.bg, border: `1px solid ${card.border}`,
            gridColumn: isMobile && i === kpiCards.length - 1 ? '1 / -1' : undefined,
          }}
        >
          <div style={{ fontSize: 9, fontFamily: FONT_MONO, textTransform: 'uppercase', letterSpacing: '0.1em', color: card.color, fontWeight: 700, marginBottom: 5 }}>{card.label}</div>
          <div style={{ fontSize: isMobile ? 17 : 20, fontWeight: 800, color: t.text, fontFamily: FONT_MONO, letterSpacing: '-0.04em', lineHeight: 1 }}>{card.value}</div>
          <div style={{ fontSize: 9, color: t.text, fontFamily: FONT_MONO, marginTop: 4 }}>{card.sub}</div>
        </div>
      ))}
    </div>
  );

  // Saldo per jenis (klik untuk memfilter)
  const JenisCard = (
    <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 13, padding: '10px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: t.text }}>Saldo per Jenis Kertas</span>
        <span style={{ fontSize: 10, fontFamily: FONT_MONO, color: t.textMuted }}>klik jenis untuk memfilter tabel</span>
      </div>
      {perJenis.length === 0 ? (
        <div style={{ fontSize: 11, fontFamily: FONT_MONO, color: t.textMuted }}>Tidak ada data.</div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.ceil(perJenis.length / 2)}, minmax(150px, 1fr))`,
          gap: 8, overflowX: 'auto', paddingBottom: 2,
        }}>
          {perJenis.map(d => {
            const active = filters.jenis === d.jenis;
            return (
              <button
                key={d.jenis}
                aria-pressed={active}
                onClick={() => setF('jenis')(active ? 'all' : d.jenis)}
                style={{
                  minWidth: 0, overflow: 'hidden', textAlign: 'left', padding: '8px 10px', borderRadius: 8,
                  border: `1px solid ${active ? '#6366f1' : t.borderInput}`,
                  background: active ? 'rgba(99,102,241,0.12)' : t.inputBg,
                  cursor: 'pointer', fontFamily: FONT_MONO,
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 700, color: active ? '#818cf8' : t.textSub, whiteSpace: 'nowrap' }}>
                  {d.jenis}
                </div>
                <div style={{ fontSize: 13, fontWeight: 800, color: t.text, marginTop: 2 }}>{fmtNum(d.saldo)}</div>
                <div style={{ fontSize: 9, color: t.textMuted, marginTop: 1, whiteSpace: 'nowrap' }}>
                  <span style={{ color: '#10b981' }}>+{fmtNum(d.masuk)}</span>
                  {' · '}
                  <span style={{ color: '#f43f5e' }}>−{fmtNum(d.keluar)}</span>
                  {' · '}{d.count} item
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // Table (desktop/tablet)
  const DesktopTable = (
    <>
      <style>{`
        .kt-hover-row:hover td:not(.kt-sticky-col) {
          background-color: ${t.rowHover} !important;
        }
        .kt-hover-row:hover td.kt-sticky-col {
          background-color: ${t.tableHead} !important;
          background-image: linear-gradient(to right, ${t.rowHover}, ${t.rowHover}) !important;
        }
      `}</style>

      <table style={{ borderCollapse: 'collapse', fontSize: 12, minWidth: '100%' }}>
        <thead>
          <tr>
            {columns.map(c => (
              <th
                key={c.key}
                style={{ ...thS, ...stickyBase(c.key), ...(STICKY[c.key] ? { zIndex: 3 } : {}), textAlign: c.right ? 'right' : 'left' }}
                onClick={() => toggleSort(c.key)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  {c.label} <SortIcon k={c.key} />
                </span>
              </th>
            ))}
            <th style={{ ...thS, textAlign: 'center', cursor: 'default' }}>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => {
            const isAlt = i % 2 === 1;
            const stickyBg = isAlt ? t.tableAlt : t.cardbg; // kolom sticky tidak boleh transparan
            const low = isLowStock(row);

            return (
              <tr key={row.id} className="kt-hover-row" style={{ background: isAlt ? t.tableAlt : 'transparent' }}>
                {columns.map(c => {
                  const sticky = !!STICKY[c.key];
                  let content: React.ReactNode;
                  let color: string = t.text;
                  let extra: React.CSSProperties = {};

                  switch (c.key) {
                    case 'merk':
                      content = row.merk || '—';
                      extra = { overflow: 'hidden', textOverflow: 'ellipsis' };
                      break;
                    case 'jenis_kertas':
                      content = <JenisBadge jenis={row.jenis_kertas} />;
                      break;
                    case 'gramasi':
                      content = `${row.gramasi} gr`;
                      break;
                    case 'ukuran':
                      content = ukuranText(row);
                      break;
                    case 'unit':
                      content = row.unit;
                      break;
                    case 'periode_akhir':
                      content = row.periode_label ?? '—';
                      break;
                    case 'saldo_awal':
                      content = fmtNum(row.saldo_awal);
                      break;
                    case 'masuk':
                      content = row.masuk !== 0 ? `+${fmtNum(row.masuk)}` : '—';
                      color = row.masuk !== 0 ? '#10b981' : t.textMuted;
                      break;
                    case 'keluar':
                      content = row.keluar !== 0 ? `(${fmtNum(row.keluar)})` : '—';
                      color = row.keluar !== 0 ? '#f43f5e' : t.textMuted;
                      break;
                    case 'saldo_akhir':
                      content = fmtNum(row.saldo_akhir);
                      color = low ? '#ef4444' : t.text;
                      extra = { fontWeight: 700 };
                      break;
                  }

                  return (
                    <td
                      key={c.key}
                      className={sticky ? 'kt-sticky-col' : undefined}
                      title={c.key === 'merk' ? row.produk : c.key === 'saldo_akhir' && low ? 'Stok menipis' : undefined}
                      style={{
                        ...tdS, ...stickyBase(c.key), ...(sticky ? { zIndex: 1, background: stickyBg } : {}),
                        color, textAlign: c.right ? 'right' : 'left', ...extra,
                      }}
                    >
                      {content}
                    </td>
                  );
                })}
                <td style={tdS}>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 4 }}>
                    <button aria-label="Edit" onClick={() => openEdit(row)} style={actionBtnS(t.infoBg, t.infoBorder)}>
                      <Pencil size={10} color={t.infoText} />
                    </button>
                    <button aria-label="Hapus" onClick={() => openDelete(row)} style={actionBtnS(t.negBg, t.negBorder)}>
                      <Trash2 size={10} color={t.negText} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td style={{ ...tfS, ...stickyBase('merk'), zIndex: 3 }}>TOTAL</td>
            <td style={{ ...tfS, ...stickyBase('jenis_kertas'), zIndex: 3, fontSize: 10 }}>{fmtNum(sorted.length)} baris</td>
            {/* gramasi, ukuran, unit, (periode) */}
            <td colSpan={columns.length - 6} style={tfS} />
            <td style={{ ...tfS, textAlign: 'right' }}>{fmtNum(totals.saldo_awal)}</td>
            <td style={{ ...tfS, textAlign: 'right' }}>{fmtNum(totals.masuk)}</td>
            <td style={{ ...tfS, textAlign: 'right' }}>{fmtNum(totals.keluar)}</td>
            <td style={{ ...tfS, textAlign: 'right' }}>{fmtNum(totals.saldo_akhir)}</td>
            <td style={tfS} />
          </tr>
        </tfoot>
      </table>
    </>
  );

  const miniStat = (label: string, value: string, color: string = t.text) => (
    <div style={{ display: 'flex', flex: 1, flexDirection: 'column', gap: 1, padding: '4px 6px', borderRadius: 6, background: t.warnBg }}>
      <span style={{ fontSize: 10, color: t.text, fontFamily: FONT_MONO }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 800, color, fontFamily: FONT_MONO }}>{value}</span>
    </div>
  );

  const MobileList = (
    <div style={{ padding: '4px 0' }}>
      {sorted.map((row, i) => (
        <div
          key={row.id}
          onClick={() => setDetailTarget(row)}
          style={{ padding: '10px 14px', borderBottom: `1px solid ${t.border}`, background: i % 2 === 1 ? t.tableAlt : 'transparent', cursor: 'pointer' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: t.text, fontFamily: FONT_MONO, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.merk || '—'}</span>
            <JenisBadge jenis={row.jenis_kertas} />
          </div>
          <div style={{ fontSize: 10, color: t.textSub, fontFamily: FONT_MONO, marginBottom: 6 }}>
            {row.gramasi} gr · {ukuranText(row)} cm{filters.periode === 'all' ? ` · ${row.periode_label}` : ''}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {miniStat('MASUK', fmtNum(row.masuk), '#10b981')}
            {miniStat('KELUAR', fmtNum(row.keluar), '#f43f5e')}
            {miniStat(`SALDO (${row.unit})`, fmtNum(row.saldo_akhir), isLowStock(row) ? '#ef4444' : t.text)}
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: t.infoBg, fontSize: 11, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>
        <span>TOTAL · {fmtNum(sorted.length)} baris</span>
        <span>{fmtNum(totals.saldo_akhir)}</span>
      </div>
    </div>
  );

  const detailRow = (label: string, value: React.ReactNode, color?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: `1px dashed ${t.border}` }}>
      <span style={{ fontSize: 10, color: t.text, fontFamily: FONT_MONO, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 700, color: color ?? t.text, fontFamily: FONT_MONO, textAlign: 'right' }}>{value}</span>
    </div>
  );

  const DetailModal = detailTarget && (
    <div
      onClick={() => setDetailTarget(null)}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.3)',
        backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(2px)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: '16px 16px 0 0',
          width: '100%', maxWidth: 480, maxHeight: '85vh', overflowY: 'auto', padding: '14px 16px 24px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>{detailTarget.merk || '—'}</div>
            <div style={{ fontSize: 11, color: t.text, fontFamily: FONT_MONO, marginTop: 2 }}>{detailTarget.produk}</div>
          </div>
          <button aria-label="Tutup" onClick={() => setDetailTarget(null)} style={{ ...iconBtnS, width: 26, height: 26 }}>
            <X size={13} />
          </button>
        </div>

        {detailRow('Jenis Kertas', detailTarget.jenis_kertas)}
        {detailRow('Gramasi', `${detailTarget.gramasi} gr`)}
        {detailRow('Ukuran', `${ukuranText(detailTarget)} cm`)}
        {detailRow('Unit', detailTarget.unit)}
        {detailRow('Periode', detailTarget.periode_label ?? '—')}
        {detailRow('Saldo Awal', fmtNum(detailTarget.saldo_awal))}
        {detailRow('Masuk', fmtNum(detailTarget.masuk))}
        {detailRow('Keluar', fmtNum(detailTarget.keluar))}
        {detailRow('Saldo Akhir', fmtNum(detailTarget.saldo_akhir), isLowStock(detailTarget) ? '#ef4444' : undefined)}
        {detailRow('Keterangan', detailTarget.keterangan || '—')}

        <div style={{ display: 'flex', gap: 8, marginTop: 14, marginBottom: 40 }}>
          <button onClick={() => openEdit(detailTarget)} style={{ flex: 1, height: 36, borderRadius: 8, fontSize: 12, fontWeight: 700, background: t.infoBg, border: `1px solid ${t.infoBorder}`, color: t.infoText, cursor: 'pointer', fontFamily: FONT_MONO }}>Edit</button>
          <button onClick={() => openDelete(detailTarget)} style={{ flex: 1, height: 36, borderRadius: 8, fontSize: 12, fontWeight: 700, background: t.negBg, border: `1px solid ${t.negBorder}`, color: t.negText, cursor: 'pointer', fontFamily: FONT_MONO }}>Hapus</button>
        </div>
      </div>
    </div>
  );

  const TableCard = (
    <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 13, overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${t.border}`, textAlign: 'center', fontSize: 11, fontWeight: 700, color: t.text }}>
        Alokasi Kertas{periodeLabel ? ` - ${periodeLabel}` : ''}
      </div>
      <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '80vh', WebkitOverflowScrolling: 'touch' }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: 'center', color: t.text, fontFamily: FONT_MONO, fontSize: 11 }}>Memuat data…</div>
        ) : sorted.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: t.textMuted, fontFamily: FONT_MONO, fontSize: 12 }}>Tidak ada data alokasi kertas untuk filter ini</div>
        ) : isMobile ? MobileList : DesktopTable}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 10 : 12 }}>
      {toast && (
        <div role="status" style={{ position: 'fixed', top: 16, right: 16, zIndex: 9999, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: t.cardbg, border: `1px solid ${toast.type === 'ok' ? t.posBorder : t.negBorder}`, color: toast.type === 'ok' ? t.posText : t.negText, fontSize: 12, fontFamily: FONT_MONO, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
          {toast.type === 'ok' ? <Check size={13} /> : <X size={13} />}{toast.text}
        </div>
      )}

      {Toolbar}

      {error && (
        <div style={{ padding: '10px 13px', borderRadius: 8, background: t.negBg, border: `1px solid ${t.negBorder}`, color: t.negText, fontSize: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
          <AlertCircle size={12} />{error}
        </div>
      )}

      {KpiRow}
      {JenisCard}
      {TableCard}
      {DetailModal}

      {(modal === 'create' || modal === 'edit') && (
        <FormModal
          theme={theme} mode={modal}
          initial={modal === 'edit' ? selected! : undefined}
          onClose={() => setModal(null)}
          onSaved={() => { reload(); showToast('ok', modal === 'create' ? 'Data berhasil ditambahkan' : 'Data berhasil diperbarui'); }}
        />
      )}

      {modal === 'delete' && selected && (
        <div onClick={e => e.target === e.currentTarget && setModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}>
          <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 16, padding: 22, width: '100%', maxWidth: 380 }}>
            <div style={{ display: 'flex', gap: 12, marginBottom: 18 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: t.negBg, border: `1px solid ${t.negBorder}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Trash2 size={16} color={t.negText} /></div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 5 }}>Hapus Data</div>
                <div style={{ fontSize: 11, color: t.textSub, lineHeight: 1.6 }}>Yakin menghapus <strong>&quot;{selected.produk.slice(0, 40)}…&quot;</strong>?</div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setModal(null)} style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, background: t.inputBg, color: t.textSub, border: `1px solid ${t.borderInput}`, cursor: 'pointer' }}>Batal</button>
              <button onClick={handleDelete} disabled={deleting} style={{ padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700, background: '#dc2626', color: '#fff', border: 'none', cursor: deleting ? 'not-allowed' : 'pointer' }}>
                {deleting ? 'Menghapus…' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}