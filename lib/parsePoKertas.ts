import * as XLSX from 'xlsx'

/**
 * Satu baris PO kertas. Nama field = camelCase dari kolom tabel `po_kertas`
 * (tanggalPO -> tanggal_po, harga_po, hargaPerKg -> harga_per_kg, dst).
 */

export interface PoKertasRow {
    /** nomor baris di sheet (1 based), berguna untuk pesan eerror */

    rowNumber: number

    tanggalPo: string
    supplier: string
    noPo: string
    produk: string | null
    namaJob: string | null
    kode: string | null

    jenisKertas: string | null
    kertas: string | null
    dimensi: string | null
    ukuran: string | null
    gsm: number | null
    lebar: number | null
    panjang: number | null
    kgPerRim: number | null
    lembar: number | null
    rim: number | null

    orderTon: number | null
    hargaPerKg: number | null
    hargaPerRim: number | null
    hargaPerTon: number | null
    totalOrder: number | null

    /**
     * disimpan dari excel
     */
    terima: number | null
    sisaTon: number | null
    value: number | null
    percentage: number | null

    up: number | null
    sisaPcs: number | null
    sisaLbr: number | null
    sisaRim: number | null

    estimasiTanggalTerima: string | null
    inTotalByMonth: number | null

}

export interface PoKertasSheetReport {
    sheetName: string
    rows: PoKertasRow[]
    /** baris kosong di skip */
    warnings: string[]
}

// helper functions

type Kind = 'text' | 'num' | 'int' | 'date'
type FieldKey = Exclude<keyof PoKertasRow, 'rowNumber'>

/** Normalisasi header */
const norm = (v: unknown): string =>
    typeof v === 'string' || typeof v === 'number' ? String(v).toUpperCase().replace(/[^A-Z0-9]/g, '') : ''

/** 
 * definisi kolom: field, tipe, dan alias header (normalisasi)
 * kolom dicari dari header secara dinamis, jadi urutan kolom bisa berubah 
 */

const COLUMNS: { key: FieldKey; kind: Kind; aliases: string[]; required?: boolean }[] = [
  { key: 'tanggalPo', kind: 'date', aliases: ['TANGGALPO', 'TGLPO'], required: true },
  { key: 'supplier', kind: 'text', aliases: ['SUPPLIER'], required: true },
  { key: 'noPo', kind: 'text', aliases: ['PO', 'NOPO', 'NOMORPO'], required: true },
  { key: 'produk', kind: 'text', aliases: ['PRODUK'] },
  { key: 'namaJob', kind: 'text', aliases: ['NAMAJOB'] },
  { key: 'kode', kind: 'text', aliases: ['KODE'] },

  { key: 'jenisKertas', kind: 'text', aliases: ['JENISKERTAS'] },
  { key: 'kertas', kind: 'text', aliases: ['KERTAS'] },
  { key: 'dimensi', kind: 'text', aliases: ['DIMENSI'] },
  { key: 'ukuran', kind: 'text', aliases: ['UKURAN'] },
  { key: 'gsm', kind: 'num', aliases: ['GSM'] },
  { key: 'lebar', kind: 'num', aliases: ['L'] },
  { key: 'panjang', kind: 'num', aliases: ['P'] },
  { key: 'kgPerRim', kind: 'num', aliases: ['KGRIM'] },
  { key: 'lembar', kind: 'num', aliases: ['LEMBAR'] },
  { key: 'rim', kind: 'num', aliases: ['RIM'] },

  { key: 'orderTon', kind: 'num', aliases: ['ORDERTON'] },
  { key: 'hargaPerKg', kind: 'num', aliases: ['HARGAKG'] },
  { key: 'hargaPerRim', kind: 'num', aliases: ['HARGARIM'] },
  { key: 'hargaPerTon', kind: 'num', aliases: ['HARGATON'] },
  { key: 'totalOrder', kind: 'num', aliases: ['TOTALORDER'] },

  { key: 'terima', kind: 'num', aliases: ['TERIMA'] },
  { key: 'sisaTon', kind: 'num', aliases: ['SISATON'] },
  { key: 'value', kind: 'num', aliases: ['VALUE'] },
  { key: 'percentage', kind: 'num', aliases: ['PERCENTAGE', 'PERSENTASE'] },

  { key: 'up', kind: 'int', aliases: ['UP'] },
  { key: 'sisaPcs', kind: 'num', aliases: ['SISAPCS'] },
  { key: 'sisaLbr', kind: 'num', aliases: ['SISALBR'] },
  { key: 'sisaRim', kind: 'num', aliases: ['SISARIM'] },

  { key: 'estimasiTanggalTerima', kind: 'date', aliases: ['ESTIMASITANGGALTERIMA', 'ESTTGLTERIMA'] },
  { key: 'inTotalByMonth', kind: 'int', aliases: ['INTOTALBYMONTH', 'TOTALBYMONTH'] },
];

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

/**
 * Angka dari sel Excel. Menangani:
 *  - number murni
 *  - string "10,899.93", " 749,337.70 "
 *  - negatif kurung "(8.68)" -> -8.68
 *  - persen "13%" -> 0.13
 *  - "-" / kosong -> null
 */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (s === '' || s === '-') return null;
  const negative = /^\(.*\)$/.test(s) || s.startsWith('-');
  const percent = s.endsWith('%');
  s = s.replace(/[^0-9.]/g, '');
  if (s === '') return null;
  let n = Number(s);
  if (Number.isNaN(n)) return null;
  if (percent) n /= 100;
  return negative ? -n : n;
}

function int(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n);
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, MEI: 5, JUN: 6, JUL: 7,
  AUG: 8, AGU: 8, AGT: 8, SEP: 9, OCT: 10, OKT: 10, NOV: 11, DEC: 12, DES: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * Tanggal -> 'YYYY-MM-DD' (tanpa jam, jadi aman untuk kolom DATE di Postgres).
 * Menangani Date (cellDates), serial Excel, "10-Mar-26", "10/03/2026", "2026-03-10".
 */
function dateStr(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;

  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    // xlsx kadang menghasilkan Date yang meleset beberapa detik dari tengah malam lokal.
    // Geser +12 jam lalu pakai komponen lokal supaya tanggalnya tidak mundur sehari.
    const d = new Date(v.getTime() + 12 * 60 * 60 * 1000);
    return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000)); // serial Excel -> UTC
    return Number.isNaN(d.getTime()) ? null : ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }

  const s = String(v).trim();
  if (!s) return null;
  const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

  // 10-Mar-26 / 10 Maret 2026
  let m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ,]*(\d{2,4})$/);
  if (m) {
    const mon = MONTHS[m[2].toUpperCase()];
    if (mon) return ymd(fullYear(Number(m[3])), mon, Number(m[1]));
  }
  // 2026-03-10
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  // 10/03/2026 (format Indonesia: dd/mm/yyyy)
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/);
  if (m) return ymd(fullYear(Number(m[3])), Number(m[2]), Number(m[1]));

  return null;
}

function convert(kind: Kind, v: unknown): string | number | null {
  switch (kind) {
    case 'text': return str(v);
    case 'num': return num(v);
    case 'int': return int(v);
    case 'date': return dateStr(v);
  }
}

// ───────────────────────── parser ─────────────────────────

/** Cari baris header: baris yang memuat "Tanggal PO" dan "Supplier". */
function findHeaderRow(aoa: unknown[][]): number {
  const limit = Math.min(aoa.length, 30);
  for (let r = 0; r < limit; r++) {
    const cells = (aoa[r] ?? []).map(norm);
    if (cells.includes('TANGGALPO') && cells.includes('SUPPLIER')) return r;
  }
  return -1;
}

/** Return null jika sheet bukan sheet PO kertas (header tidak ditemukan). */
export function parsePoKertasSheet(sheetName: string, aoa: unknown[][]): PoKertasSheetReport | null {
  const headerRowIdx = findHeaderRow(aoa);
  if (headerRowIdx === -1) return null;

  const headerCells = (aoa[headerRowIdx] ?? []).map(norm);

  // Petakan field -> index kolom (alias pertama yang cocok; tiap header hanya dipakai sekali)
  const used = new Set<number>();
  const colOf = {} as Record<FieldKey, number>;
  for (const col of COLUMNS) {
    let idx = -1;
    for (const alias of col.aliases) {
      idx = headerCells.findIndex((h, i) => h === alias && !used.has(i));
      if (idx !== -1) break;
    }
    if (idx === -1 && col.required) {
      throw new Error(`[${sheetName}] kolom wajib "${col.aliases[0]}" tidak ditemukan, cek perubahan format file`);
    }
    colOf[col.key] = idx;
    if (idx !== -1) used.add(idx);
  }

  const rows: PoKertasRow[] = [];
  const warnings: string[] = [];

  for (let r = headerRowIdx + 1; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row || row.every((v) => v === null || v === undefined || v === '')) continue;

    // Baris rekap di bawah tabel ("TOTAL", "Grand Total", dst) -> berhenti
    const firstText = row.map(str).find((s) => s !== null);
    if (firstText && /^(GRAND\s*)?TOTAL\b/i.test(firstText)) break;

    const rec: Record<string, string | number | null> = {};
    for (const col of COLUMNS) {
      const idx = colOf[col.key];
      rec[col.key] = idx === -1 ? null : convert(col.kind, row[idx]);
    }

    const rowNumber = r + 1;
    if (!rec.tanggalPo || !rec.supplier || !rec.noPo) {
      // jika tanggal gagal di-parse tapi sel-nya terisi, beri warning yang jelas
      const raw = colOf.tanggalPo !== -1 ? row[colOf.tanggalPo] : null;
      if (raw !== null && raw !== undefined && raw !== '' && !rec.tanggalPo) {
        warnings.push(`[${sheetName}] baris ${rowNumber}: format Tanggal PO tidak dikenali ("${String(raw)}")`);
      } else if (rec.noPo || rec.supplier || rec.tanggalPo) {
        warnings.push(`[${sheetName}] baris ${rowNumber}: Tanggal PO / Supplier / PO tidak lengkap, baris dilewati`);
      }
      continue;
    }

    // bulan harus 1..12 (sesuai CHECK di tabel); di luar itu dianggap kosong
    const bulan = rec.inTotalByMonth as number | null;
    if (bulan !== null && (bulan < 1 || bulan > 12)) rec.inTotalByMonth = null;

    rows.push({ rowNumber, ...(rec as Omit<PoKertasRow, 'rowNumber'>) });
  }

  return { sheetName, rows, warnings };
}

function parseWorkbook(wb: XLSX.WorkBook): PoKertasSheetReport[] {
  const reports: PoKertasSheetReport[] = [];
  for (const sn of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: true, defval: null });
    const report = parsePoKertasSheet(sn, aoa);
    if (report) reports.push(report);
  }
  if (reports.length === 0) {
    throw new Error('Tidak ada sheet PO kertas yang dikenali (header "Tanggal PO" / "Supplier" tidak ditemukan)');
  }
  return reports;
}

export function parsePoKertasWorkbook(filePath: string): PoKertasSheetReport[] {
  return parseWorkbook(XLSX.readFile(filePath, { cellDates: true }));
}

export function parsePoKertasWorkbookBuffer(buffer: Buffer): PoKertasSheetReport[] {
  return parseWorkbook(XLSX.read(buffer, { type: 'buffer', cellDates: true }));
}