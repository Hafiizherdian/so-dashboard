'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { Filter, RefreshCw, ChevronUp, ChevronDown } from 'lucide-react';
import { Theme, tk, FONT_MONO } from '@/lib/theme';
import { apiJson } from '@/lib/apiFetch';

interface Props { theme: Theme; }

interface MsmrApiRow {
  pabrik: string;
  satuan: string | null;
  area: string | null;
  brand: string | null;
  kode_brand: string | null;
  segmen: string | null;
  bal_per_dos: number | null;
  slop_per_bal: number | null;
  bks_per_slop: number | null;
  batang_per_bks: number | null;
  total_po: number;
  sales_actual: number;
  po_weekly: (number | null)[];
  sales_weekly: (number | null)[];
}
interface MsmrApiResponse {
  success: boolean;
  data: {
    bulan: string;
    bulan_options: string[];
    week_labels: string[];
    week_names: (string | null)[];
    rows: MsmrApiRow[];
  };
}

interface AggRow {
  key: string;
  area: string;
  brand: string;
  kode: string;
  segmen: string;
  po: (number | null)[];
  sales: (number | null)[];
  totalPo: number;
  totalActual: number;
}

const SEGMEN_ORDER = ['SKT', 'SKMM', 'SKMR', 'SPM'];
const BULAN_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

// ===== Konversi satuan =====
// Tangga satuan: DOS (= KARTON di file MSMR) > BAL > SLOP > BKS (bungkus) > BATANG
// Rasio dari master produk (jenis ETIKET): bal_per_dos, slop_per_bal, bks_per_slop, batang_per_bks.
const UNIT_OPTIONS = [
//   { id: 'ASLI',   label: 'Satuan asli' },
  { id: 'DOS',    label: 'Dos' },
  { id: 'BAL',    label: 'Bal' },
  { id: 'SLOP',   label: 'Slop' },
  { id: 'BKS',    label: 'Bungkus' },
  { id: 'BATANG', label: 'Batang' },
] as const;
type UnitId = typeof UNIT_OPTIONS[number]['id'];

const LEVELS = ['DOS', 'BAL', 'SLOP', 'BKS', 'BATANG'] as const;

const normUnit = (s: string | null) => {
  const u = (s ?? '').toUpperCase().trim();
  if (u === 'DOS' || u === 'KARTON') return 'DOS' as const;
  if (u === 'BAL') return 'BAL' as const;
  if (u === 'SLOP') return 'SLOP' as const;
  if (u === 'BKS' || u === 'BUNGKUS') return 'BKS' as const;
  if (u === 'BATANG' || u === 'BTG') return 'BATANG' as const;
  return null;
};

// Faktor pengali dari satuan sumber (r.satuan) ke satuan tujuan; null = data konversi belum lengkap.
function convFactor(r: MsmrApiRow, target: UnitId): number | null {
  const src = normUnit(r.satuan);
  if (!src) return null; // Gagal karena satuan asli tidak dikenali
  
  const i = LEVELS.indexOf(src);
  const j = LEVELS.indexOf(target);
  if (i === j) return 1;
  
  const ratios = [r.bal_per_dos, r.slop_per_bal, r.bks_per_slop, r.batang_per_bks];
  const [lo, hi] = i < j ? [i, j] : [j, i];
  
  let f = 1;
  for (let k = lo; k < hi; k++) {
    const x = ratios[k];
    // Pastikan x valid dan lebih dari 0 untuk menghindari pembagian dengan 0
    if (x === null || x === undefined || x <= 0) return null; 
    f *= x;
  }
  
  return i < j ? f : 1 / f;
}

const scaleArr = (a: (number | null)[], f: number) => a.map(v => (v === null ? null : v * f));

// ===== Formatter =====
const fmtNum = (n: number | null | undefined) =>
  n === null || n === undefined || isNaN(n) ? '—' : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const fmtPct = (n: number | null) =>
  n === null || isNaN(n) ? '—' : `${(n * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
const fmtBulan = (iso: string) => {
  if (!iso) return '—';
  const [y, m] = iso.split('-');
  return `${BULAN_ID[Number(m) - 1]} ${y}`;
};

const addWeekly = (a: (number | null)[], b: (number | null)[]) =>
  a.map((v, i) => {
    const bv = b[i] ?? null;
    return v === null && bv === null ? null : (v ?? 0) + (bv ?? 0);
  });

function sumRows(rows: AggRow[], nW: number, label: { area: string; brand: string; segmen: string }): AggRow {
  const empty = Array.from({ length: nW }, () => null as number | null);
  return rows.reduce<AggRow>(
    (acc, r) => ({
      ...acc,
      po: addWeekly(acc.po, r.po),
      sales: addWeekly(acc.sales, r.sales),
      totalPo: acc.totalPo + r.totalPo,
      totalActual: acc.totalActual + r.totalActual,
    }),
    { key: `sum-${label.brand}`, ...label, kode: '', po: empty, sales: empty, totalPo: 0, totalActual: 0 }
  );
}

function useBreakpoint() {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 1024);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  return isMobile;
}

const STICKY = {
  area:  { left: 0,  width: 90 },
  brand: { left: 90, width: 150 },
};
const HEAD_H = 28; // tinggi baris header pertama (untuk offset baris header kedua)

export default function MsmrTab({ theme }: Props) {
  const t = tk[theme];
  const collapsible = useBreakpoint();

  const [rows, setRows] = useState<MsmrApiRow[]>([]);
  const [weekNames, setWeekNames] = useState<(string | null)[]>([]);
  const [weekLabels, setWeekLabels] = useState<string[]>([]);
  const [bulanOptions, setBulanOptions] = useState<string[]>([]);
  const [bulan, setBulan] = useState('');
  const [loading, setLoading] = useState(true);
  const [filterOpen, setFilterOpen] = useState(false);

  const [areaF, setAreaF] = useState('ALL');
  const [pabrikF, setPabrikF] = useState('ALL');
  const [brandF, setBrandF] = useState('ALL');
  const [segmenF, setSegmenF] = useState('ALL');
  const [unit, setUnit] = useState<UnitId>('DOS');
  const [mingguF, setMingguF] = useState('ALL');
  const [showEmpty, setShowEmpty] = useState(false);

  const loadData = async (b = bulan) => {
    setLoading(true);
    try {
      const r: MsmrApiResponse = await apiJson(`/api/msmr/report${b ? `?bulan=${b}` : ''}`);
      if (r.success) {
        setRows(r.data.rows ?? []);
        setWeekLabels(r.data.week_labels ?? []);
        setWeekNames(r.data.week_names ?? []);
        setBulanOptions(r.data.bulan_options ?? []);
        if (!b) setBulan(r.data.bulan);
      }
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { loadData(bulan)}, [bulan]);

  const nW = weekLabels.length;
  const weekIdx = useMemo(
    () => (mingguF === 'ALL' ? weekLabels.map((_, i) => i) : [Number(mingguF)]),
    [mingguF, weekLabels]
  );

  // opsi filter: ikuti aturan "Baris kosong", supaya sama dengan isi tabel
  const optRows = useMemo(
    () => (showEmpty ? rows : rows.filter(r => r.total_po !== 0 || r.sales_actual !== 0)),
    [rows, showEmpty]
  );
  const uniq = (fn: (r: MsmrApiRow) => string | null) =>
    Array.from(new Set(optRows.map(fn).filter(Boolean) as string[])).sort();
  const areaOpts   = useMemo(() => uniq(r => r.area),   [optRows]);
  const pabrikOpts = useMemo(() => uniq(r => r.pabrik), [optRows]);
  const brandOpts  = useMemo(() => uniq(r => r.brand),  [optRows]);
  const segmenOpts = useMemo(() => uniq(r => r.segmen), [optRows]);
  const satuanOpts = useMemo(() => uniq(r => r.satuan), [optRows]);

  // filter -> konversi satuan -> agregasi per (area, brand, segmen) lintas pabrik
  const { aggRows, unconvBrands } = useMemo(() => {
    const map = new Map<string, AggRow>();
    const unconv = new Set<string>();
    const blank = () => Array.from({ length: nW }, () => null as number | null);

    rows
      .filter(r =>
        (areaF === 'ALL'   || r.area === areaF) &&
        (pabrikF === 'ALL' || r.pabrik === pabrikF) &&
        (brandF === 'ALL'  || r.brand === brandF) &&
        (segmenF === 'ALL' || r.segmen === segmenF)
      )
      .forEach(r => {
        const hasValue = r.total_po !== 0 || r.sales_actual !== 0;
        const f = convFactor(r, unit);
        if (f === null) {
          // data konversi belum lengkap: jangan dijumlahkan (supaya satuan tidak tercampur)
          if (hasValue) unconv.add(r.brand ?? r.kode_brand ?? '—');
          return;
        }
        const area = r.area ?? '—';
        const brand = r.brand ?? '—';
        const kode = r.kode_brand ?? brand;
        const segmen = r.segmen ?? 'Lainnya';
        const key = `${area}|${brand}|${segmen}`;
        const cur = map.get(key) ?? {
          key, area, brand, kode, segmen, po: blank(), sales: blank(), totalPo: 0, totalActual: 0,
        };
        cur.po = addWeekly(cur.po, scaleArr(r.po_weekly, f));
        cur.sales = addWeekly(cur.sales, scaleArr(r.sales_weekly, f));
        cur.totalPo += r.total_po * f;
        cur.totalActual += r.sales_actual * f;
        map.set(key, cur);
      });

    let list = Array.from(map.values());
    if (!showEmpty) list = list.filter(r => r.totalPo !== 0 || r.totalActual !== 0);
    list.sort((a, b) => a.area.localeCompare(b.area) || a.brand.localeCompare(b.brand));
    return { aggRows: list, unconvBrands: Array.from(unconv).sort() };
  }, [rows, nW, areaF, pabrikF, brandF, segmenF, unit, showEmpty]);

  const subtotals = useMemo(() => {
  const present = new Set(aggRows.map(r => r.segmen));
  const extra = Array.from(present).filter(s => !SEGMEN_ORDER.includes(s)).sort();
  return [...SEGMEN_ORDER, ...extra]
    .filter(s => present.has(s)) // sembunyikan segmen yang tidak ada datanya
    .map(s =>
      sumRows(aggRows.filter(r => r.segmen === s), nW, { area: 'Subtotal', brand: s, segmen: s })
    );
}, [aggRows, nW]);
  const grand = useMemo(
    () => sumRows(aggRows, nW, { area: 'Total', brand: '', segmen: '' }),
    [aggRows, nW]
  );

  const unitLabel =
    unit === 'DOS'
      ? (satuanOpts.length === 1 ? satuanOpts[0] : '')
      : UNIT_OPTIONS.find(u => u.id === unit)!.label;

  // ===== styles =====
  const thBase: React.CSSProperties = {
    position: 'sticky', padding: '6px 10px', fontSize: 9, fontWeight: 800, textTransform: 'uppercase',
    letterSpacing: '0.07em', color: t.text, fontFamily: FONT_MONO, background: t.tableHead,
    whiteSpace: 'nowrap', textAlign: 'center', border: `1px solid ${t.border}`,
  };
  const tdS: React.CSSProperties = {
    padding: '6px 10px', fontFamily: FONT_MONO, fontSize: 11, color: t.text,
    borderBottom: `1px solid ${t.border}`, whiteSpace: 'nowrap', textAlign: 'right',
  };
  const stickyTd = (k: keyof typeof STICKY, bg: string, last = false): React.CSSProperties => ({
    position: 'sticky', left: STICKY[k].left, minWidth: STICKY[k].width, maxWidth: STICKY[k].width,
    zIndex: 1, background: bg, textAlign: 'left',
    borderRight: last ? `2px solid ${t.borderInput}` : undefined,
  });
  const selS: React.CSSProperties = {
    height: 28, padding: '0 24px 0 10px', borderRadius: 6, background: t.filterbg,
    border: `1px solid ${t.borderInput}`, color: t.text, outline: 'none', fontSize: 11,
    fontFamily: FONT_MONO, cursor: 'pointer',
  };

  const Sel = (value: string, set: (v: string) => void, allLabel: string, opts: string[]) => (
    <select value={value} onChange={e => set(e.target.value)} style={selS}>
      <option value="ALL">{allLabel}</option>
      {opts.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  const devColor = (v: number | null) =>
    v === null || v === 0 ? t.text : v < 0 ? '#ef4444' : '#10b981';

  const dev = (r: AggRow) => {
    const numerik = r.totalActual - r.totalPo;
    return { numerik, pct: r.totalPo > 0 ? numerik / r.totalPo : null };
  };

  // ===== filter bar =====
  const FilterControls = (
    <>
      <select value={bulan} onChange={e => setBulan(e.target.value)} style={selS}>
        {bulanOptions.map(b => <option key={b} value={b}>{fmtBulan(b)}</option>)}
      </select>
      {Sel(areaF, setAreaF, 'Semua Area', areaOpts)}
      {Sel(pabrikF, setPabrikF, 'Semua Pabrik', pabrikOpts)}
      {Sel(brandF, setBrandF, 'Semua Brand', brandOpts)}
      {Sel(segmenF, setSegmenF, 'Semua Jenis', segmenOpts)}
      <select value={unit} onChange={e => setUnit(e.target.value as UnitId)} style={selS} title="Satuan tampilan">
        {UNIT_OPTIONS.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
      </select>
      <select value={mingguF} onChange={e => setMingguF(e.target.value)} style={selS}>
        <option value="ALL">Semua Minggu</option>
        {weekLabels.map((l, i) => (
          <option key={i} value={String(i)}>{weekNames[i] ?? `W${i + 1}`} ({l})</option>
        ))}
      </select>
      <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: t.textSub, fontFamily: FONT_MONO, cursor: 'pointer' }}>
        <input type="checkbox" checked={showEmpty} onChange={e => setShowEmpty(e.target.checked)} />
        Baris kosong
      </label>
      <button
        onClick={() => loadData(bulan)}
        style={{ height: 28, width: 28, borderRadius: 6, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: t.textMuted }}
      >
        <RefreshCw size={12} />
      </button>
    </>
  );

  const Toolbar = collapsible ? (
    <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', cursor: 'pointer' }} onClick={() => setFilterOpen(o => !o)}>
        <Filter size={12} color={t.textMuted} />
        <span style={{ fontSize: 11, color: t.text, fontFamily: FONT_MONO, fontWeight: 600, flex: 1 }}>Filter</span>
        {filterOpen ? <ChevronUp size={13} color={t.textMuted} /> : <ChevronDown size={13} color={t.textMuted} />}
      </div>
      {filterOpen && (
        <div style={{ padding: '12px 14px', borderTop: `1px solid ${t.border}`, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {FilterControls}
        </div>
      )}
    </div>
  ) : (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 12, padding: '10px 14px' }}>
      <Filter size={11} color={t.textMuted} />
      <span style={{ fontSize: 10, color: t.textMuted, fontFamily: FONT_MONO }}>Filter</span>
      <div style={{ flex: 1 }} />
      {FilterControls}
    </div>
  );

  // ===== table =====
  const nShown = weekIdx.length;

  const Table = (
    <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
      <thead>
        <tr>
          <th rowSpan={2} style={{ ...thBase, top: 0, left: STICKY.area.left, minWidth: STICKY.area.width, zIndex: 4 }}>Area</th>
          <th rowSpan={2} style={{ ...thBase, top: 0, left: STICKY.brand.left, minWidth: STICKY.brand.width, zIndex: 4, borderRight: `2px solid ${t.borderInput}` }}>Brand</th>
          <th colSpan={nShown + 1} style={{ ...thBase, top: 0, zIndex: 2, height: HEAD_H }}>Purchase Order</th>
          <th colSpan={nShown + 1} style={{ ...thBase, top: 0, zIndex: 2 }}>Sales Actual</th>
          <th colSpan={3} style={{ ...thBase, top: 0, zIndex: 2 }}>Penyimpangan</th>
        </tr>
        <tr>
          {weekIdx.map(i => (
            <th key={`po-${i}`} style={{ ...thBase, top: HEAD_H, zIndex: 2, background: t.card3border  }}>
              {weekNames[i] ?? `W${i + 1}`}<div style={{ fontSize: 8, fontWeight: 400, opacity: 0.7  }}>{weekLabels[i]}</div>
            </th>
          ))}
          <th style={{ ...thBase, top: HEAD_H, zIndex: 2, background: t.card5border }}>Total PO</th>
          {weekIdx.map(i => (
            <th key={`s-${i}`} style={{ ...thBase, top: HEAD_H, zIndex: 2, background: t.card2border }}>
              {weekNames[i] ?? `W${i + 1}`}<div style={{ fontSize: 8, fontWeight: 400, opacity: 0.7 }}>{weekLabels[i]}</div>
            </th>
          ))}
          <th style={{ ...thBase, top: HEAD_H, zIndex: 2, background: t.card5border }}>Total Actual</th>
          <th style={{ ...thBase, top: HEAD_H, zIndex: 2 }}>Numerik</th>
          <th style={{ ...thBase, top: HEAD_H, zIndex: 2 }}>%</th>
        </tr>
      </thead>
      <tbody>
        {aggRows.map((r, i) => {
          const bg = i % 2 === 1 ? t.tableAlt : t.cardbg;
          const showArea = i === 0 || aggRows[i - 1].area !== r.area;
          const d = dev(r);
          return (
            <tr key={r.key} style={{ background: i % 2 === 1 ? t.tableAlt : 'transparent' }}>
              <td style={{ ...tdS, ...stickyTd('area', bg), fontWeight: 700 }}>{showArea ? r.area : ''}</td>
              <td style={{ ...tdS, ...stickyTd('brand', bg, true) }} title={r.kode}>
                {r.brand}
                {/* {r.kode && r.kode !== r.brand && (
                  <span style={{ marginLeft: 6, fontSize: 9, color: t.textMuted }}>{r.kode}</span>
                )} */}
              </td>
              {weekIdx.map(w => <td key={`po-${w}`} style={tdS}>{fmtNum(r.po[w])}</td>)}
              <td style={{ ...tdS, fontWeight: 700, background: t.card5border }}>{fmtNum(r.totalPo)}</td>
              {weekIdx.map(w => <td key={`s-${w}`} style={tdS}>{fmtNum(r.sales[w])}</td>)}
              <td style={{ ...tdS, fontWeight: 700, background: t.card5border }}>{fmtNum(r.totalActual)}</td>
              <td style={{ ...tdS, color: devColor(d.numerik) }}>{fmtNum(d.numerik)}</td>
              <td style={{ ...tdS, color: devColor(d.pct) }}>{fmtPct(d.pct)}</td>
            </tr>
          );
        })}

        {/* Subtotal per segmen + Total */}
        {[...subtotals.map((s, i) => ({ r: s, first: i === 0, isTotal: false })), { r: grand, first: false, isTotal: true }].map(({ r, first, isTotal }) => {
          const d = dev(r);
          const fs: React.CSSProperties = { ...tdS, background: t.tableHead, fontWeight: 800, borderTop: isTotal || first ? `2px solid ${t.borderInput}` : undefined };
          return (
            <tr key={r.key}>
              <td style={{ ...fs, ...stickyTd('area', t.tableHead) }}>{isTotal ? 'Total' : first ? 'Subtotal' : ''}</td>
              <td style={{ ...fs, ...stickyTd('brand', t.tableHead, true) }}>{isTotal ? '' : r.brand}</td>
              {weekIdx.map(w => <td key={`po-${w}`} style={fs}>{fmtNum(r.po[w])}</td>)}
              <td style={{ ...fs, background: t.card5border }}>{fmtNum(r.totalPo)}</td>
              {weekIdx.map(w => <td key={`s-${w}`} style={fs}>{fmtNum(r.sales[w])}</td>)}
              <td style={{ ...fs, background: t.card5border }}>{fmtNum(r.totalActual)}</td>
              <td style={{ ...fs, color: devColor(d.numerik) }}>{fmtNum(d.numerik)}</td>
              <td style={{ ...fs, color: devColor(d.pct) }}>{fmtPct(d.pct)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Toolbar}
      <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 13, overflow: 'hidden' }}>
        <div style={{ padding: '10px 14px', borderBottom: `1px solid ${t.border}`, textAlign: 'center', fontSize: 11, fontWeight: 700, color: t.text }}>
          MSMR - {fmtBulan(bulan)}{unitLabel ? ` (${unitLabel})` : ''}
        </div>

        {unconvBrands.length > 0 && (
          <div style={{ padding: '8px 14px', fontSize: 10, fontFamily: FONT_MONO, color: '#f59e0b', borderBottom: `1px solid ${t.border}` }}>
            {unconvBrands.length} brand belum bisa dikonversi (data satuan di master produk belum lengkap) dan tidak
            ikut dihitung: {unconvBrands.slice(0, 150).join(', ')}{unconvBrands.length}
          </div>
        )}

        <div style={{ overflow: 'auto', maxHeight: '80vh', WebkitOverflowScrolling: 'touch' }}>
          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: t.text, fontFamily: FONT_MONO, fontSize: 11 }}>Memuat data…</div>
          ) : aggRows.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: t.textMuted, fontFamily: FONT_MONO, fontSize: 12 }}>Tidak ada data</div>
          ) : Table}
        </div>
      </div>
    </div>
  );
}