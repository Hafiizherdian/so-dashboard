import * as XLSX from 'xlsx';

export interface WeeklyValue {
  /** nama minggu persis dari sub-header Excel, mis. "W 40 A", "W 41" */
  name: string | null;
  /** rentang tanggal, mis. "01 - 03" / "05 - 10" */
  label: string | null;
  value: number | null;
}
export interface ProductRow {
  area: string; brand: string | null;
  estimasiOrderMonth: number | null; estimasiOrderWeekly: WeeklyValue[];
  purchaseOrderQuota: number | null; purchaseOrderWeekly: WeeklyValue[];
  salesWeekly: WeeklyValue[]; salesActual: number | null; salesActualLastMonth: number | null;
  deviation: { numeric: number | null; percent: number | null };
  annual: { quota: number | null; actual: number | null; deviationNumeric: number | null; deviationPercent: number | null; deviationPercentVsLastMonth: number | null };
}
export interface MsmrSheetReport {
  sheetName: string; companyName: string | null; bulan: Date | null; brandFilter: string | null; satuan: string | null;
  estimasiWeekLabels: (string | null)[]; poSalesWeekLabels: (string | null)[];
  rows: ProductRow[]; summaryByBrand: ProductRow[]; total: ProductRow | null;
}

function findRowIndex(aoa: unknown[][], predicate: (row: unknown[]) => boolean, fromRow = 0): number {
  for (let r = fromRow; r < aoa.length; r++) if (aoa[r] && predicate(aoa[r])) return r;
  return -1;
}
function findColIndex(row: unknown[] | undefined, matcher: (upper: string) => boolean): number {
  if (!row) return -1;
  for (let c = 0; c < row.length; c++) {
    const v = row[c];
    if (typeof v === 'string' && matcher(v.trim().toUpperCase())) return c;
  }
  return -1;
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}
function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}
function findMetaValue(row: unknown[], labelMatcher: (upper: string) => boolean): unknown {
  const idx = findColIndex(row, labelMatcher);
  if (idx === -1) return null;
  for (let c = idx + 1; c < row.length; c++) if (row[c] !== null && row[c] !== undefined && row[c] !== '') return row[c];
  return null;
}

/** Kolom sub-header yang berisi label minggu: "W 14", "W 40 A", "W41", "W 31B", dst. */
const isWeekHeader = (v: unknown) => typeof v === 'string' && /^W\s*\d+/i.test(v.trim());

/** Pecah daftar kolom jadi kelompok yang berurutan (tanpa jeda). */
function groupContiguous(cols: number[]): number[][] {
  const groups: number[][] = [];
  for (const c of cols) {
    const last = groups[groups.length - 1];
    if (last && c === last[last.length - 1] + 1) last.push(c);
    else groups.push([c]);
  }
  return groups;
}

export function parseMsmrSheet(sheetName: string, aoa: unknown[][]): MsmrSheetReport {
  const companyName = str(aoa[2]?.[0]);

  const metaRowIdx = findRowIndex(aoa, (row) => findColIndex(row, (v) => v.includes('BULAN')) !== -1);
  const metaRow = aoa[metaRowIdx] ?? [];
  const bulanRaw = findMetaValue(metaRow, (v) => v.includes('BULAN'));
  const bulan = bulanRaw instanceof Date ? bulanRaw : bulanRaw ? new Date(String(bulanRaw)) : null;
  const brandFilter = str(findMetaValue(metaRow, (v) => v.includes('BRAND')));
  const satuan = str(findMetaValue(metaRow, (v) => v.includes('SATUAN')));

  const sectionHeaderRowIdx = findRowIndex(aoa, (row) => str(row[0])?.toUpperCase() === 'AREA', metaRowIdx + 1);
  if (sectionHeaderRowIdx === -1) throw new Error(`[${sheetName}] header "AREA" tidak ditemukan  format sheet tidak dikenali`);
  const subHeaderRowIdx = sectionHeaderRowIdx + 1;
  const weekLabelRowIdx = sectionHeaderRowIdx + 2;
  const dataStartRowIdx = sectionHeaderRowIdx + 3;

  const sectionRow = aoa[sectionHeaderRowIdx];
  const subHeaderRow = aoa[subHeaderRowIdx] ?? [];
  const weekLabelRow = aoa[weekLabelRowIdx] ?? [];

  const estimasiOrderStart = findColIndex(sectionRow, (v) => v === 'ESTIMASI ORDER');
  const purchaseOrderStart = findColIndex(sectionRow, (v) => v === 'PURCHASE ORDER');
  const annualStart = findColIndex(sectionRow, (v) => v.includes('DALAM 1 TAHUN'));
  if (estimasiOrderStart === -1 || purchaseOrderStart === -1 || annualStart === -1) {
    throw new Error(`[${sheetName}] section header tidak lengkap  cek perubahan format file`);
  }

  const salesActualCol = findColIndex(subHeaderRow, (v) => v === 'S ACTUAL' || v === 'ACTUAL');
  if (salesActualCol === -1) throw new Error(`[${sheetName}] kolom "ACTUAL" tidak ditemukan`);

  // ── Kolom minggu dicari DINAMIS dari sub-header ("W 40 A", "W 41", ...) ──
  // Jumlah minggu beda tiap bulan (Agustus: 6, Oktober: 5), jadi tidak boleh hardcode 6.
  //   Estimasi : kolom W di [ESTIMASI ORDER, PURCHASE ORDER)
  //   PO       : kelompok kolom W berurutan pertama mulai dari PURCHASE ORDER
  //   Sales    : kelompok kolom W berurutan berikutnya (sebelum kolom ACTUAL)
  const allWeekCols: number[] = [];
  for (let c = 0; c < subHeaderRow.length; c++) if (isWeekHeader(subHeaderRow[c])) allWeekCols.push(c);

  const estimasiWeeklyCols = allWeekCols.filter((c) => c >= estimasiOrderStart && c < purchaseOrderStart);
  const afterPo = groupContiguous(allWeekCols.filter((c) => c >= purchaseOrderStart && c < salesActualCol));
  const poWeeklyCols = afterPo[0] ?? [];
  const salesWeeklyCols = afterPo[1] ?? [];

  if (poWeeklyCols.length === 0) throw new Error(`[${sheetName}] kolom minggu Purchase Order tidak ditemukan`);
  if (salesWeeklyCols.length !== poWeeklyCols.length) {
    console.warn(`[${sheetName}] jumlah minggu PO (${poWeeklyCols.length}) != Sales (${salesWeeklyCols.length})`);
  }

  const estimasiMonthCol = estimasiOrderStart - 1;
  const poQuotaCol = purchaseOrderStart - 1;

  const salesLastMonthCol = salesActualCol + 1;
  const devNumCol = salesActualCol + 2;
  const devPctCol = salesActualCol + 3;

  const annualQuotaCol = annualStart;
  const annualActualCol = annualStart + 1;
  const annualDevNumCol = annualStart + 2;
  const annualDevPctCol = annualStart + 3;
  const annualDevPctBLCol = annualStart + 4;

  const estimasiWeekLabels = estimasiWeeklyCols.map((c) => str(weekLabelRow[c]));
  const poWeekLabels = poWeeklyCols.map((c) => str(weekLabelRow[c]));
  const salesWeekLabels = salesWeeklyCols.map((c) => str(weekLabelRow[c]));

  // Nama minggu dari sub-header ("W 40 A", "W 41", ...). Disimpan di tiap entri weekly
  // (field `name`), jadi tidak butuh kolom/migrasi DB baru.
  const estimasiWeekNames = estimasiWeeklyCols.map((c) => str(subHeaderRow[c]));
  const poWeekNames = poWeeklyCols.map((c) => str(subHeaderRow[c]));
  const salesWeekNames = salesWeeklyCols.map((c) => str(subHeaderRow[c]));

  function buildRow(area: string, brand: string | null, row: unknown[]): ProductRow {
    return {
      area, brand,
      estimasiOrderMonth: num(row[estimasiMonthCol]),
      estimasiOrderWeekly: estimasiWeeklyCols.map((c, i) => ({ name: estimasiWeekNames[i], label: estimasiWeekLabels[i], value: num(row[c]) })),
      purchaseOrderQuota: num(row[poQuotaCol]),
      purchaseOrderWeekly: poWeeklyCols.map((c, i) => ({ name: poWeekNames[i], label: poWeekLabels[i], value: num(row[c]) })),
      salesWeekly: salesWeeklyCols.map((c, i) => ({ name: salesWeekNames[i] ?? poWeekNames[i], label: salesWeekLabels[i] ?? poWeekLabels[i], value: num(row[c]) })),
      salesActual: num(row[salesActualCol]),
      salesActualLastMonth: num(row[salesLastMonthCol]),
      deviation: { numeric: num(row[devNumCol]), percent: num(row[devPctCol]) },
      annual: {
        quota: num(row[annualQuotaCol]), actual: num(row[annualActualCol]),
        deviationNumeric: num(row[annualDevNumCol]), deviationPercent: num(row[annualDevPctCol]),
        deviationPercentVsLastMonth: num(row[annualDevPctBLCol]),
      },
    };
  }

  const rows: ProductRow[] = [];
  const summaryByBrand: ProductRow[] = [];
  let total: ProductRow | null = null;
  let currentArea: string | null = null;
  const isRecapLabel = (s: string) => /^(SUMMARY|TOTAL\s*:?)$/i.test(s.trim());

  for (let r = dataStartRowIdx; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row || row.every((v) => v === null || v === undefined || v === '')) continue;
    const areaCell = str(row[0]);
    const brandCell = str(row[1]);
    if (!areaCell && !brandCell) { currentArea = null; continue; }
    if (areaCell) currentArea = areaCell;
    if (!currentArea) continue;

    if (isRecapLabel(currentArea)) {
      if (!brandCell || isRecapLabel(brandCell)) {
        total = buildRow('TOTAL', null, row);
        break;
      }
      summaryByBrand.push(buildRow(currentArea, brandCell, row));
      continue;
    }
    if (!brandCell) continue;
    rows.push(buildRow(currentArea, brandCell, row));
  }

  return {
    sheetName, companyName, bulan, brandFilter, satuan,
    estimasiWeekLabels,
    // dipakai bareng oleh PO & Sales; kalau label sales beda, PO yang jadi acuan
    poSalesWeekLabels: poWeekLabels,
    rows, summaryByBrand, total,
  };
}

export function parseMsmrWorkbook(filePath: string): MsmrSheetReport[] {
  const wb = XLSX.readFile(filePath, { cellDates: true });
  return wb.SheetNames.map((sn) => parseMsmrSheet(sn, XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: true, defval: null })));
}
export function parseMsmrWorkbookBuffer(buffer: Buffer): MsmrSheetReport[] {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  return wb.SheetNames.map((sn) => parseMsmrSheet(sn, XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: true, defval: null })));
}