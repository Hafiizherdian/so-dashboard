'use client';
import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx-js-style';
import {
  Search, Filter, RefreshCw, X, ChevronUp, ChevronDown, AlertCircle, Download
} from 'lucide-react';
import { Theme, tk, FONT_MONO } from '@/lib/theme';
import { apiJson } from '@/lib/apiFetch';

interface Props { theme: Theme; }

// KONTRAK DATA (/api/po-kertas/outstanding)
// Satu baris = satu pivot (tanggal PO + estimasi terima + produk + PO + ukuran + nama job),
// kolom sisa sudah dijumlahkan backend.
export interface PoRow {
  tanggal_po: string;                       // 'YYYY-MM-DD'
  estimasi_tanggal_terima: string | null;   // 'YYYY-MM-DD'
  supplier: string | null; 
  produk: string | null;
  no_po: string;
  ukuran: string | null;
  nama_job: string | null;
  sisa_pcs: number;
  sisa_lbr: number;
  sisa_rim: number;
  sisa_ton: number;
  order_ton: number;
  persen_sisa: number | null;               // sisa_ton / order_ton * 100
  harga_per_kg: number;
  value: number;
}

interface MonthRow { bulan: number | null; po_count: number; sisa_ton: number; value: number; }
interface Options { no_po: string[]; suppliers: string[]; jenis_kertas: string[]; ukuran: string[]; }
interface FilterState { no_po: string; supplier: string; jenis_kertas: string; ukuran: string; bulan: string; }

type SortKey =
  | 'tanggal_po' | 'estimasi_tanggal_terima' | 'supplier' | 'produk' | 'no_po' | 'ukuran' | 'nama_job'
  | 'order_ton' | 'sisa_pcs' | 'sisa_lbr' | 'sisa_rim' | 'sisa_ton' | 'persen_sisa' | 'harga_per_kg' | 'value';
type SortDir = 'asc' | 'desc';

const FILTER_INIT: FilterState = { no_po: 'all', supplier: 'all', jenis_kertas: 'all', ukuran: 'all', bulan: 'all' };
const EMPTY_OPTS: Options = { no_po: [], suppliers: [], jenis_kertas: [], ukuran: []  };

const BULAN_NAMA = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

// Kolom tabel, urutan sesuai Excel. Dua kolom pertama di-sticky (kiri).
const COLUMNS: { key: SortKey; label: string; right?: boolean }[] = [
  { key: 'tanggal_po',              label: 'Tanggal PO' },
  { key: 'estimasi_tanggal_terima', label: 'Est Tanggal Terima' },
  { key: 'supplier',                label: 'Supplier' },
  { key: 'produk',                  label: 'Produk' },
  { key: 'no_po',                   label: 'PO' },
  { key: 'ukuran',                  label: 'Ukuran' },
  { key: 'nama_job',                label: 'Nama Job' },
  { key: 'order_ton',           label: 'Order Ton',      right: true },
  { key: 'sisa_pcs',                label: 'Sum of Sisa Pcs', right: true },
  { key: 'sisa_lbr',                label: 'Sum of Sisa Lbr', right: true },
  { key: 'sisa_rim',                label: 'Sum of Sisa Rim', right: true },
  { key: 'sisa_ton',                label: 'Sum of Sisa Ton', right: true },
  { key: 'persen_sisa',           label: '% Sisa',        right: true },
  { key: 'harga_per_kg',            label: 'Harga per Kg',    right: true },
  { key: 'value',                   label: 'Sum of Value',    right: true },
];

const STICKY: Partial<Record<SortKey, { left: number; width: number }>> = {
  tanggal_po:              { left: 0,   width: 105 },
  estimasi_tanggal_terima: { left: 105, width: 130 },
};
const LAST_STICKY: SortKey = 'estimasi_tanggal_terima';

const DECIMALS: Partial<Record<SortKey, number>> = { sisa_pcs: 0, sisa_lbr: 0, sisa_rim: 2, sisa_ton: 2, value: 0 };

// HELPERS
function fmtNum(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || isNaN(n)) return '—';
  return n.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
function fmtPct(n: number | null | undefined): string {
  return n === null || n === undefined || isNaN(n) ? '—' : `${fmtNum(n, 1)}%`;
}
function fmtRb(n: number): string {
    return `${(n / 10_000).toLocaleString('id-ID', { maximumFractionDigits: 1})}`
}
function fmtJt(n: number): string {
  return `${(n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
}
function fmtM(n: number): string {
    return `Rp ${(n / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1})} M`;
}
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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

// COMPONENT
export default function OutstandingPoKertasTab({ theme }: Props) {
  const t = tk[theme];
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const isTablet = bp === 'tablet';

  const [rows, setRows] = useState<PoRow[]>([]);
  const [monthly, setMonthly] = useState<MonthRow[]>([]);
  const [opts, setOpts] = useState<Options>(EMPTY_OPTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [filters, setFilters] = useState<FilterState>(FILTER_INIT);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [sortKey, setSortKey] = useState<SortKey>('estimasi_tanggal_terima');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<PoRow | null>(null);

  // Ambil data setiap filter (server-side) berubah / tombol refresh ditekan
useEffect(() => {
  let cancelled = false;
  setLoading(true);
  setError('');

  const p = new URLSearchParams();
  (Object.keys(filters) as (keyof FilterState)[]).forEach(k => {
    if (filters[k] !== 'all') p.set(k, filters[k]);
  });

  apiJson(`/api/po-kertas/outstanding?${p}`)
    .then(r => {
      if (cancelled) return;
      if (r.success) {
        setRows(r.data.rows ?? []);
        setMonthly(r.data.monthly ?? []);
        setOpts(r.data.options ?? EMPTY_OPTS);
      } else {
        setError(r.error || 'Gagal memuat data');
      }
    })
    .catch(() => { if (!cancelled) setError('Gagal memuat data'); })
    .finally(() => { if (!cancelled) setLoading(false); });

  return () => { cancelled = true; };
}, [filters, reloadKey]);

// Reset filter yang nilainya sudah tidak tersedia setelah filter lain berubah
useEffect(() => {
  if (loading) return;
  const invalid: Partial<FilterState> = {};
  const check = (key: keyof FilterState, list: string[]) => {
    if (filters[key] !== 'all' && !list.includes(filters[key])) invalid[key] = 'all';
  };
  check('no_po', opts.no_po);
  check('supplier', opts.suppliers);
  check('jenis_kertas', opts.jenis_kertas);
  check('ukuran', opts.ukuran);
  check('bulan', monthly.filter(m => m.bulan !== null).map(m => String(m.bulan)));

  if (Object.keys(invalid).length) setFilters(f => ({ ...f, ...invalid }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [opts, monthly, loading]);

  const setF = (key: keyof FilterState) => (v: string) => setFilters(f => ({ ...f, [key]: v }));
  const activeCount = (Object.keys(filters) as (keyof FilterState)[]).filter(k => filters[k] !== 'all').length;
  const resetFilters = () => { setFilters(FILTER_INIT); setSearchInput(''); setSearch(''); };

  // Pencarian client-side (produk / PO / ukuran / nama job)
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(r =>
      [r.supplier,r.produk, r.no_po, r.ukuran, r.nama_job].some(v => (v ?? '').toLowerCase().includes(q)),
    );
  }, [rows, search]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const av = a[sortKey] as string | number | null;
      const bv = b[sortKey] as string | number | null;
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
  }, [filtered, sortKey, sortDir]);

  const toggleSort = (k: SortKey) => {
    if (k === sortKey) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(k); setSortDir('asc'); }
  };

  const today = todayIso();
  const isOverdue = (r: PoRow) => !!r.estimasi_tanggal_terima && r.estimasi_tanggal_terima < today;

  const totals = useMemo(() => {
    const sum = (key: keyof PoRow) => sorted.reduce((s, r) => s + (Number(r[key]) || 0), 0);
    const order_ton = sum('order_ton');
    const sisa_ton = sum('sisa_ton');
    return {
      order_ton,
      persen_sisa: order_ton > 0 ? (sisa_ton / order_ton) * 100 : null,
      sisa_pcs: sum('sisa_pcs'), sisa_lbr: sum('sisa_lbr'), sisa_rim: sum('sisa_rim'),
      sisa_ton: sum('sisa_ton'), value: sum('value'),
      harga_per_kg: sum('harga_per_kg')
    };
  }, [sorted]);

  // KPI
  const totalRows = sorted.length;
  const totalPo = useMemo(() => new Set(sorted.map(r => r.no_po)).size, [sorted]);
  const overdueCount = sorted.filter(isOverdue).length;

  const kpiCards = [
    { label: 'Row PO',         value: fmtNum(totalRows),                    sub: 'row',                                            color: t.card2text, bg: t.card2bg, border: t.card2border },
    { label: 'Total No PO',    value: fmtNum(totalPo),                      sub: 'Nomor PO',                                       color: t.card1text, bg: t.card1bg, border: t.card1border },
    { label: 'Total Sisa Ton', value: fmtNum(totals.sisa_ton, 2),           sub: `${fmtNum(totals.sisa_rim, 2)} rim`,              color: t.card2text, bg: t.card2bg, border: t.card2border },
    { label: 'Total Value',    value: 'Rp ' + fmtNum(totals.value),         sub: fmtM(totals.value),                               color: t.card3text, bg: t.card3bg, border: t.card3border },
    { label: 'Lewat Estimasi', value: fmtNum(overdueCount) + ' PO',         sub: 'melewati estimasi tanggal terima',               color: '#ef4444', bg: t.card4bg, border: t.card4border },
  ];

  // Bersihkan teks filter agar aman jadi nama file
  const slug = (s: string) =>
    s.trim()
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 30);

  const buildExportFileName = () => {
    const parts = ['Outstanding_PO_Kertas'];

    if (filters.no_po !== 'all')        parts.push(`PO-${slug(filters.no_po)}`);
    if (filters.supplier !== 'all')     parts.push(slug(filters.supplier));
    if (filters.jenis_kertas !== 'all') parts.push(slug(filters.jenis_kertas));
    if (filters.ukuran !== 'all')       parts.push(slug(filters.ukuran));
    if (filters.bulan !== 'all')        parts.push(BULAN_NAMA[Number(filters.bulan) - 1]);
    if (search.trim())                  parts.push(`Cari-${slug(search)}`);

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
    const cHead   = hex(t.infoBg);          // warna header & footer di aplikasi
    const numFmt  = (key: SortKey) => ((DECIMALS[key] ?? 0) > 0 ? '#,##0.00' : '#,##0');

    const headStyle = {
        font: { bold: true, color: { rgb: cText } },
        fill: { patternType: 'solid', fgColor: { rgb: cHead } },
        alignment: { vertical: 'center', horizontal: 'left' },
        border: border(cBorder),
    };

    const header = COLUMNS.map(c => ({
        t: 's',
        v: c.label.toUpperCase(),
        s: { ...headStyle, alignment: { vertical: 'center', horizontal: c.right ? 'right' : 'left' } },
    }));

    const body = sorted.map((row, i) => {
        const bg = hex(i % 2 === 1 ? t.tableAlt : t.cardbg);
        const overdue = isOverdue(row);

        return COLUMNS.map(c => {
        const isNum = ['sisa_pcs', 'sisa_lbr', 'sisa_rim', 'sisa_ton', 'value'].includes(c.key);
        const red = c.key === 'estimasi_tanggal_terima' && overdue;
        const bold = red || c.key === 'sisa_ton' || c.key === 'value';

        const s = {
            font: { bold, color: { rgb: red ? 'EF4444' : cText } },
            fill: { patternType: 'solid', fgColor: { rgb: bg } },
            alignment: { vertical: 'top', horizontal: c.right ? 'right' : 'left', wrapText: c.key === 'nama_job' },
            border: border(cBorder),
        };

        if (c.key === 'persen_sisa') {
            return row.persen_sisa === null
                ? { t: 's', v: '—', s }
                : { t: 'n', v: row.persen_sisa / 100, z: '0.0%', s };
        }
        if (isNum) return { t: 'n', v: Number(row[c.key as keyof PoRow]) || 0, z: numFmt(c.key), s };
        if (c.key === 'tanggal_po' || c.key === 'estimasi_tanggal_terima') {
            return { t: 's', v: fmtDate(row[c.key]), s };   // teks bahasa Indonesia, sama dengan di aplikasi
        }
        return { t: 's', v: (row[c.key] as string | null) ?? '—', s };
        });
    });

    // Footer TOTAL: sama seperti tfoot di aplikasi
    const footStyle = {
        ...headStyle,
        border: {
        ...border(cBorder),
        top: { style: 'medium', color: { rgb: hex(t.borderInput) } },
        },
    };
    const footer = COLUMNS.map(c => {
        switch (c.key) {
        case 'tanggal_po':
            return { t: 's', v: 'TOTAL', s: footStyle };
        case 'estimasi_tanggal_terima':
            return { t: 's', v: `${fmtNum(totalRows)} baris`, s: footStyle };
        case 'sisa_pcs': case 'sisa_lbr': case 'sisa_rim': case 'sisa_ton': case 'value':
            return {
            t: 'n', v: totals[c.key], z: numFmt(c.key),
            s: { ...footStyle, alignment: { vertical: 'center', horizontal: 'right' } },
            };
        case 'persen_sisa': {
            const s = { ...footStyle, alignment: { vertical: 'center', horizontal: 'right' } };
            return totals.persen_sisa === null
                ? { t: 's', v: '—', s }
                : { t: 'n', v: totals.persen_sisa / 100, z: '0.0%', s };
        }
        default:
            return { t: 's', v: '', s: footStyle };
        }
    });

    const ws = XLSX.utils.aoa_to_sheet([header, ...body, footer]);

    ws['!cols'] = COLUMNS.map(c => ({
        wch: c.key === 'nama_job' ? 40 : c.key === 'supplier' || c.key === 'produk' ? 28 : c.right ? 16 : 18,
    }));
    ws['!rows'] = [{ hpt: 22 }];
    ws['!autofilter'] = {
        ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: body.length, c: COLUMNS.length - 1 } }),
    };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Outstanding PO Kertas');

    XLSX.writeFile(wb, buildExportFileName());
    };

  // styles
  const thS: React.CSSProperties = {
    position: 'sticky', top: 0, zIndex: 1,
    padding: '7px 10px', fontSize: 9, fontWeight: 800, textTransform: 'uppercase',
    letterSpacing: '0.07em', color: t.text, borderBottom: `1px solid ${t.border}`,
    fontFamily: FONT_MONO, background: t.tableHead, whiteSpace: 'nowrap', cursor: 'pointer',
  };
  const tdS: React.CSSProperties = {
    padding: '7px 10px', fontFamily: FONT_MONO, fontSize: 11,
    borderBottom: `1px solid ${t.border}`, whiteSpace: 'nowrap',
  };
  const tfS: React.CSSProperties = {
    position: 'sticky', bottom: 0, zIndex: 2,
    padding: '8px 10px', fontFamily: FONT_MONO, fontSize: 11, fontWeight: 800,
    color: t.text, background: t.tableHead, borderTop: `2px solid ${t.borderInput}`,
    whiteSpace: 'nowrap',
  };
  const inputS: React.CSSProperties = {
    height: 28, paddingLeft: 26, paddingRight: 28, fontSize: 11, borderRadius: 6,
    background: t.inputBg, border: `1px solid ${t.borderInput}`, color: t.text,
    outline: 'none', width: 220, fontFamily: FONT_MONO,
  };
  const selectS: React.CSSProperties = {
    height: 28, padding: '0 28px 0 10px', borderRadius: 6, background: t.filterbg,
    border: `1px solid ${t.borderInput}`, color: t.text, outline: 'none',
    fontSize: 11, fontFamily: FONT_MONO, cursor: 'pointer',
  };

  const getStickyTh = (key: SortKey): React.CSSProperties => {
    const s = STICKY[key];
    if (!s) return {};
    return {
      position: 'sticky', top: 0, left: s.left, minWidth: s.width, maxWidth: s.width, zIndex: 2,
      background: t.tableHead, borderRight: key === LAST_STICKY ? `2px solid ${t.borderInput}` : undefined,
    };
  };
  const getStickyTd = (key: SortKey, bg: string): React.CSSProperties => {
    const s = STICKY[key];
    if (!s) return {};
    return {
      position: 'sticky', left: s.left, minWidth: s.width, maxWidth: s.width, zIndex: 1,
      background: bg, borderRight: key === LAST_STICKY ? `2px solid ${t.borderInput}` : undefined,
    };
  };
  const getStickyTf = (key: SortKey): React.CSSProperties => {
    const s = STICKY[key];
    if (!s) return {};
    return {
      position: 'sticky', left: s.left, bottom: 0, minWidth: s.width, maxWidth: s.width, zIndex: 3,
      background: t.tableHead, borderRight: key === LAST_STICKY ? `2px solid ${t.borderInput}` : undefined,
    };
  };

  const SortIcon = ({ k }: { k: SortKey }) => sortKey === k
    ? (sortDir === 'asc' ? <ChevronUp size={9} color="#6366f1" /> : <ChevronDown size={9} color="#6366f1" />)
    : <ChevronUp size={9} color={t.text} />;

  // Toolbar
  const SearchBox = (
    <div style={{ position: 'relative', flex: isMobile ? 1 : undefined }}>
      <Search size={11} color={t.textMuted} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }} />
      <input
        type="text" placeholder="Cari produk / PO / ukuran / job…" value={searchInput}
        onChange={e => setSearchInput(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') setSearch(searchInput); }}
        style={{ ...inputS, width: isMobile ? '100%' : 220 }}
      />
      {searchInput && (
        <button onClick={() => { setSearchInput(''); setSearch(''); }} style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: t.textMuted, display: 'flex', padding: 0 }}>
          <X size={10} />
        </button>
      )}
    </div>
  );

  const NoPoFilter = (
    <select value={filters.no_po} onChange={e => setF('no_po')(e.target.value)} style={selectS}>
        <option value="all">Semua No PO</option>
        {opts.no_po.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
    );
  const SupplierFilter = (
    <select value={filters.supplier} onChange={e => setF('supplier')(e.target.value)} style={selectS}>
      <option value="all">Semua Supplier</option>
      {opts.suppliers.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const JenisKertasFilter = (
    <select value={filters.jenis_kertas} onChange={e => setF('jenis_kertas')(e.target.value)} style={selectS}>
      <option value="all">Semua Jenis Kertas</option>
      {opts.jenis_kertas.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const UkuranFilter = (
    <select value={filters.ukuran} onChange={e => setF('ukuran')(e.target.value)} style={selectS}>
      <option value="all">Semua Ukuran</option>
      {opts.ukuran.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const availableMonths = new Set(monthly.filter(m => m.bulan !== null).map(m => m.bulan as number));

    const BulanFilter = (
    <select value={filters.bulan} onChange={e => setF('bulan')(e.target.value)} style={selectS}>
        <option value="all">Semua Bulan</option>
        {BULAN_NAMA.map((l, i) => availableMonths.has(i + 1) && (
        <option key={l} value={String(i + 1)}>{l}</option>
        ))}
    </select>
    );

  const ResetBtn = (activeCount > 0 || search) ? (
    <button onClick={resetFilters} style={{ height: 28, padding: '0 10px', borderRadius: 6, fontSize: 11, fontFamily: FONT_MONO, background: 'transparent', border: `1px solid ${t.borderInput}`, color: t.textMuted, cursor: 'pointer', flexShrink: 0 }}>
      Reset
    </button>
  ) : null;

  const ExportBtn = (
    <button
        onClick={handleExport}
        disabled={loading || sorted.length === 0}
        title="Export ke Excel"
        style={{
        height: 28, padding: '0 10px', borderRadius: 6, fontSize: 11, fontWeight: 700,
        fontFamily: FONT_MONO, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0,
        background: 'transparent', border: `1px solid ${t.borderInput}`, color: t.text,
        cursor: loading || sorted.length === 0 ? 'not-allowed' : 'pointer',
        opacity: loading || sorted.length === 0 ? 0.5 : 1,
        }}
    >
        <Download size={12} /> Export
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
        <span onClick={e => e.stopPropagation()}>{ExportBtn}</span>
        <button onClick={e => { e.stopPropagation(); setReloadKey(k => k + 1); }} style={{ height: 26, width: 26, borderRadius: 6, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: t.text }}>
          <RefreshCw size={11} />
        </button>
      </div>

      {filterOpen && (
        <div style={{ padding: '12px 14px', borderTop: `1px solid ${t.border}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {NoPoFilter}
            {SupplierFilter}
            {JenisKertasFilter}
            {UkuranFilter}
            {BulanFilter}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {SearchBox}
            <button onClick={() => setSearch(searchInput)} style={{ height: 28, padding: '0 12px', borderRadius: 6, fontSize: 11, fontWeight: 700, background: '#6366f1', border: 'none', color: '#fff', cursor: 'pointer', fontFamily: FONT_MONO, flexShrink: 0 }}>
              Cari
            </button>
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
      {NoPoFilter}
      {SupplierFilter}
      {JenisKertasFilter}
      {UkuranFilter}
      {BulanFilter}
      {SearchBox}
      <button onClick={() => setSearch(searchInput)} style={{ height: 28, padding: '0 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, background: '#6366f1', border: 'none', color: '#fff', cursor: 'pointer', fontFamily: FONT_MONO }}>Cari</button>
      {ResetBtn}
      {ExportBtn}
      <button onClick={() => setReloadKey(k => k + 1)} style={{ height: 28, width: 28, borderRadius: 6, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: t.textMuted }}>
        <RefreshCw size={12} />
      </button>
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

  // Total per bulan (klik untuk memfilter)
  const MonthlyCard = (
    <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 13, padding: '10px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: t.text }}>Total per Bulan</span>
        <span style={{ fontSize: 10, fontFamily: FONT_MONO, color: t.textMuted }}>klik bulan untuk memfilter tabel</span>
      </div>
      {monthly.length === 0 ? (
        <div style={{ fontSize: 11, fontFamily: FONT_MONO, color: t.textMuted }}>Tidak ada data.</div>
      ) : (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
          {monthly.map(m => {
            const clickable = m.bulan !== null;
            const active = clickable && filters.bulan === String(m.bulan);
            return (
              <button
                key={m.bulan ?? 'none'}
                disabled={!clickable}
                onClick={() => setFilters(f => ({ ...f, bulan: active ? 'all' : String(m.bulan) }))}
                style={{
                  flexShrink: 0, minWidth: 108, textAlign: 'left', padding: '8px 10px', borderRadius: 8,
                  border: `1px solid ${active ? '#6366f1' : t.borderInput}`,
                  background: active ? 'rgba(99,102,241,0.12)' : t.inputBg,
                  cursor: clickable ? 'pointer' : 'default', fontFamily: FONT_MONO,
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 700, color: active ? '#818cf8' : t.textSub }}>
                  {m.bulan ? BULAN_SHORT[m.bulan - 1] : 'Tanpa bulan'}
                </div>
                <div style={{ fontSize: 13, fontWeight: 800, color: t.text, marginTop: 2 }}>
                  {fmtNum(m.sisa_ton, 2)} <span style={{ fontSize: 9, fontWeight: 600, color: t.textMuted }}>ton</span>
                </div>
                <div style={{ fontSize: 9, color: t.textMuted, marginTop: 1 }}>{'Rp '+fmtJt(m.value)} · {m.po_count} PO</div>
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
      {/* CSS native untuk hover pada tabel yang memiliki kolom sticky */}
      <style>{`
        .po-hover-row:hover td:not(.po-sticky-col) {
          background-color: ${t.rowHover} !important;
        }
        .po-hover-row:hover td.po-sticky-col {
          background-color: ${t.tableHead} !important;
          background-image: linear-gradient(to right, ${t.rowHover}, ${t.rowHover}) !important;
        }
      `}</style>

      <table style={{ borderCollapse: 'collapse', fontSize: 12, minWidth: '100%' }}>
        <thead>
          <tr>
            {COLUMNS.map(c => (
              <th key={c.key} style={{ ...thS, ...getStickyTh(c.key), textAlign: c.right ? 'right' : 'left', background: t.infoBg }} onClick={() => toggleSort(c.key)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  {c.label} <SortIcon k={c.key} />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => {
            const isAlt = i % 2 === 1;
            const rowBg = isAlt ? t.tableAlt : 'transparent';
            const stickyBg = isAlt ? t.tableAlt : t.cardbg; // kolom sticky tidak boleh transparan
            const overdue = isOverdue(row);

            return (
              <tr key={`${row.no_po}-${i}`} className="po-hover-row" style={{ background: rowBg }}>
                {COLUMNS.map(c => {
                  const sticky = !!STICKY[c.key];
                  let content: React.ReactNode;
                  let color: string = t.text;
                  let extra: React.CSSProperties = {};

                  switch (c.key) {
                    case 'tanggal_po':
                      content = fmtDate(row.tanggal_po);
                      break;
                    case 'estimasi_tanggal_terima':
                      content = fmtDate(row.estimasi_tanggal_terima);
                      if (overdue) { color = '#ef4444'; extra = { fontWeight: 700 }; }
                      break;
                    case 'nama_job':
                      content = row.nama_job ?? '—';
                      extra = { whiteSpace: 'normal', minWidth: 220, maxWidth: 320, lineHeight: 1.5 };
                      break;
                    case 'sisa_pcs': case 'sisa_lbr': case 'sisa_rim': case 'sisa_ton': case 'value': case 'harga_per_kg':
                      content = fmtNum(row[c.key], DECIMALS[c.key] ?? 0);
                      if (c.key === 'sisa_ton' || c.key === 'value') extra = { fontWeight: 700 };
                      break;
                    case 'persen_sisa':
                      content = fmtPct(row.persen_sisa);
                      break;
                    default:
                      content = (row[c.key] as string | null) ?? '—';
                  }

                  return (
                    <td
                      key={c.key}
                      className={sticky ? 'po-sticky-col' : undefined}
                      title={c.key === 'estimasi_tanggal_terima' && overdue ? 'Melewati estimasi terima' : undefined}
                      style={{
                        ...tdS, ...getStickyTd(c.key, stickyBg), color,
                        textAlign: c.right ? 'right' : 'left', ...extra,
                      }}
                    >
                      {content}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td style={{ ...tfS, ...getStickyTf('tanggal_po'), background: t.infoBg }}>TOTAL</td>
            <td style={{ ...tfS, ...getStickyTf('estimasi_tanggal_terima'), fontSize: 10, background: t.infoBg }}>{fmtNum(totalRows)} baris</td>
            <td colSpan={5} style={{ ...tfS, background: t.infoBg }} />
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.order_ton, 2)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.sisa_pcs)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.sisa_lbr)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.sisa_rim, 2)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.sisa_ton, 2)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtPct(totals.persen_sisa)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.harga_per_kg, 2)}</td>
            <td style={{ ...tfS, textAlign: 'right', background: t.infoBg }}>{fmtNum(totals.value)}</td>
          </tr>
        </tfoot>
      </table>
    </>
  );

  const MobileList = (
    <div style={{ padding: '4px 0' }}>
      {sorted.map((row, i) => {
        const overdue = isOverdue(row);
        return (
          <div
            key={`${row.no_po}-${i}`}
            onClick={() => setSelectedRow(row)}
            style={{ padding: '10px 14px', borderBottom: `1px solid ${t.border}`, background: i % 2 === 1 ? t.tableAlt : 'transparent', cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: t.text, fontFamily: FONT_MONO, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.no_po}</span>
              <span style={{ fontSize: 11, fontWeight: overdue ? 700 : 400, color: overdue ? '#ef4444' : t.text, fontFamily: FONT_MONO, flexShrink: 0 }}>
                {fmtDate(row.estimasi_tanggal_terima)}
              </span>
            </div>
            <div style={{ fontSize: 10, color: t.textSub, fontFamily: FONT_MONO, marginBottom: 2 }}>
              {row.supplier ?? '—'}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: t.text, fontFamily: FONT_MONO, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 2 }}>
              {row.produk ?? '—'} {row.ukuran ? `~ ${row.ukuran}` : ''}
            </div>
            <div style={{ fontSize: 10, color: t.textSub, fontFamily: FONT_MONO, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 6 }}>
              {row.nama_job ?? '—'}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ display: 'flex', flex: 1, flexDirection: 'column', gap: 1, padding: '4px 6px', borderRadius: 6, background: t.warnBg }}>
                <span style={{ fontSize: 10, color: t.text, fontFamily: FONT_MONO }}>SISA TON</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>{fmtNum(row.sisa_ton, 2)}</span>
              </div>
              <div style={{ display: 'flex', flex: 1, flexDirection: 'column', gap: 1, padding: '4px 6px', borderRadius: 6, background: t.warnBg }}>
                <span style={{ fontSize: 10, color: t.text, fontFamily: FONT_MONO }}>% SISA</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>{fmtPct(row.persen_sisa)}</span>
              </div>
              <div style={{ display: 'flex', flex: 1, flexDirection: 'column', gap: 1, padding: '4px 6px', borderRadius: 6, background: t.warnBg }}>
                <span style={{ fontSize: 10, color: t.text, fontFamily: FONT_MONO }}>VALUE</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>{fmtNum(row.value)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  const detailRow = (label: string, value: React.ReactNode, color?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: `1px dashed ${t.border}` }}>
      <span style={{ fontSize: 10, color: t.text, fontFamily: FONT_MONO, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 700, color: color ?? t.text, fontFamily: FONT_MONO, textAlign: 'right' }}>{value}</span>
    </div>
  );

  const DetailModal = selectedRow && (
    <div
      onClick={() => setSelectedRow(null)}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.3)',
        backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(2px)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: '16px 16px 0 0',
          width: '100%', maxWidth: 480, maxHeight: '85vh', overflowY: 'auto',
          padding: '14px 16px 24px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: t.text, fontFamily: FONT_MONO, wordBreak: 'break-all' }}>{selectedRow.no_po}</div>
            <div style={{ fontSize: 11, color: t.text, fontFamily: FONT_MONO, marginTop: 2 }}>{selectedRow.produk ?? '—'}</div>
          </div>
          <button
            onClick={() => setSelectedRow(null)}
            style={{ background: t.inputBg, border: `1px solid ${t.borderInput}`, borderRadius: 6, width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: t.textMuted, flexShrink: 0 }}
          >
            <X size={13} />
          </button>
        </div>

        {/* Highlight sisa */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <div style={{ flex: 1, padding: '8px 10px', borderRadius: 8, background: t.inputBg, textAlign: 'center' }}>
            <div style={{ fontSize: 9, color: t.text, fontFamily: FONT_MONO, marginBottom: 2 }}>SISA TON</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>{fmtNum(selectedRow.sisa_ton, 2)}</div>
          </div>
          <div style={{ flex: 1, padding: '8px 10px', borderRadius: 8, background: t.inputBg, textAlign: 'center' }}>
            <div style={{ fontSize: 9, color: t.text, fontFamily: FONT_MONO, marginBottom: 2 }}>VALUE</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: t.text, fontFamily: FONT_MONO }}>{fmtNum(selectedRow.value)}</div>
          </div>
        </div>

        {/* Detail lengkap, sama seperti kolom tabel desktop */}
        {detailRow('Tanggal PO', fmtDate(selectedRow.tanggal_po))}
        {detailRow('Estimasi Tanggal Terima', fmtDate(selectedRow.estimasi_tanggal_terima), isOverdue(selectedRow) ? '#ef4444' : undefined)}
        {detailRow('Supplier', selectedRow.supplier ?? '—')}
        {detailRow('Produk', selectedRow.produk ?? '—')}
        {detailRow('Ukuran', selectedRow.ukuran ?? '—')}
        {detailRow('Nama Job', selectedRow.nama_job ?? '—')}
        {detailRow('Order Ton', fmtNum(selectedRow.order_ton, 2))}
        {detailRow('Sisa Pcs', fmtNum(selectedRow.sisa_pcs))}
        {detailRow('Sisa Lbr', fmtNum(selectedRow.sisa_lbr))}
        {detailRow('Sisa Rim', fmtNum(selectedRow.sisa_rim, 2))}
        {detailRow('Sisa Ton', fmtNum(selectedRow.sisa_ton, 2))}
        {detailRow('% Sisa', fmtPct(selectedRow.persen_sisa))}
        {detailRow('Harga Per Kg', fmtNum(selectedRow.harga_per_kg))}
        {detailRow('Value', fmtNum(selectedRow.value))}
        <div style={{ height: 40 }} />
      </div>
    </div>
  );

  const TableCard = (
    <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 13, overflow: 'hidden' }}>
      {/* Header Section */}
      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${t.border}`, display: 'flex', alignItems: 'center' }}>
        <div style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: t.text }}>
            Outstanding PO Kertas{filters.bulan !== 'all' ? ` - ${BULAN_NAMA[Number(filters.bulan) - 1]}` : ''}
          </div>
        </div>
      </div>

      {/* Body Section */}
      <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '80vh', WebkitOverflowScrolling: 'touch' }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: 'center', color: t.text, fontFamily: FONT_MONO, fontSize: 11 }}>Memuat data…</div>
        ) : sorted.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: t.textMuted, fontFamily: FONT_MONO, fontSize: 12 }}>Tidak ada PO outstanding untuk filter ini</div>
        ) : isMobile ? MobileList : DesktopTable}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 10 : 12 }}>
      {Toolbar}

      {error && (
        <div style={{ padding: '10px 13px', borderRadius: 8, background: t.negBg, border: `1px solid ${t.negBorder}`, color: t.negText, fontSize: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
          <AlertCircle size={12} />{error}
        </div>
      )}

      {KpiRow}
      {MonthlyCard}
      {TableCard}
      {DetailModal}
    </div>
  );
}