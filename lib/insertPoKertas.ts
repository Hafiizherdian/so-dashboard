import type { PoolClient } from 'pg';
import { pool } from '@/lib/db';
import { parsePoKertasWorkbookBuffer } from '@/lib/parsePoKertas';
import type { PoKertasRow, PoKertasSheetReport } from '@/lib/parsePoKertas';

/** Error yang pesannya aman ditampilkan ke user (dipetakan ke HTTP 400 di route). */
export class PoKertasImportError extends Error {}

/** [kolom DB, field di PoKertasRow], urutan = urutan parameter di INSERT */
const COLUMNS: [string, keyof PoKertasRow][] = [
  ['tanggal_po', 'tanggalPo'],
  ['supplier', 'supplier'],
  ['no_po', 'noPo'],
  ['produk', 'produk'],
  ['nama_job', 'namaJob'],
  ['kode', 'kode'],
  ['jenis_kertas', 'jenisKertas'],
  ['kertas', 'kertas'],
  ['dimensi', 'dimensi'],
  ['ukuran', 'ukuran'],
  ['gsm', 'gsm'],
  ['lebar', 'lebar'],
  ['panjang', 'panjang'],
  ['kg_per_rim', 'kgPerRim'],
  ['lembar', 'lembar'],
  ['rim', 'rim'],
  ['order_ton', 'orderTon'],
  ['harga_per_kg', 'hargaPerKg'],
  ['harga_per_rim', 'hargaPerRim'],
  ['harga_per_ton', 'hargaPerTon'],
  ['total_order', 'totalOrder'],
  ['terima', 'terima'],
  ['sisa_ton', 'sisaTon'],
  ['value', 'value'],
  ['percentage', 'percentage'],
  ['up', 'up'],
  ['sisa_pcs', 'sisaPcs'],
  ['sisa_lbr', 'sisaLbr'],
  ['sisa_rim', 'sisaRim'],
  ['estimasi_tanggal_terima', 'estimasiTanggalTerima'],
  ['in_total_by_month', 'inTotalByMonth'],
];

const COLUMN_LIST = COLUMNS.map(([c]) => c).join(', ');
const PLACEHOLDERS = COLUMNS.map((_, i) => `$${i + 2}`).join(', '); // $1 = upload_id

// Upsert berdasarkan unique index partial uq_po_kertas_nopo_kode (no_po, kode) WHERE deleted_at IS NULL.
// (xmax = 0) bernilai true kalau baris baru di-INSERT, false kalau hasil UPDATE.
const UPSERT_SQL = `
  INSERT INTO po_kertas (upload_id, ${COLUMN_LIST})
  VALUES ($1, ${PLACEHOLDERS})
  ON CONFLICT (no_po, kode) WHERE deleted_at IS NULL
  DO UPDATE SET
    upload_id = EXCLUDED.upload_id,
    ${COLUMNS.filter(([c]) => c !== 'no_po' && c !== 'kode')
      .map(([c]) => `${c} = EXCLUDED.${c}`)
      .join(',\n    ')},
    updated_at = NOW()
  RETURNING (xmax = 0) AS inserted
`;

export interface PoKertasInsertResult {
  inserted: number;
  updated: number;
  warnings: string[];
  sheets: { sheet_name: string; rows: number; inserted: number; updated: number }[];
}

export async function insertPoKertasWorkbook(
  reports: PoKertasSheetReport[],
  uploadId: number | string,
  client: PoolClient,
): Promise<PoKertasInsertResult> {
  const warnings: string[] = [];
  const sheets: PoKertasInsertResult['sheets'] = [];
  let inserted = 0;
  let updated = 0;

  for (const report of reports) {
    warnings.push(...report.warnings);

    const seen = new Set<string>();
    let sheetInserted = 0;
    let sheetUpdated = 0;
    let noKode = 0;

    for (const row of report.rows) {
      if (!row.kode) noKode++;
      else {
        const key = `${row.noPo}||${row.kode}`;
        if (seen.has(key)) {
          warnings.push(
            `[${report.sheetName}] baris ${row.rowNumber}: PO ${row.noPo} / kode ${row.kode} muncul lebih dari sekali di file ini, baris terakhir yang dipakai.`,
          );
        }
        seen.add(key);
      }

      const values = COLUMNS.map(([, field]) => row[field] ?? null);
      const res = await client.query(UPSERT_SQL, [uploadId, ...values]);
      if (res.rows[0]?.inserted) {
        inserted++;
        sheetInserted++;
      } else {
        updated++;
        sheetUpdated++;
      }
    }

    if (noKode > 0) {
      warnings.push(
        `[${report.sheetName}] ${noKode} baris tanpa kode tidak bisa di-upsert, upload ulang file yang sama akan menggandakan baris tersebut.`,
      );
    }

    sheets.push({ sheet_name: report.sheetName, rows: report.rows.length, inserted: sheetInserted, updated: sheetUpdated });
  }

  return { inserted, updated, warnings, sheets };
}

/**
 * Cek cepat apakah buffer Excel adalah file PO kertas (header "Tanggal PO" + "Supplier" ada).
 * Dipakai route /api/upload (auto-detect jenis file).
 */
export function isPoKertasBuffer(buffer: Buffer): boolean {
  try {
    return parsePoKertasWorkbookBuffer(buffer).length > 0;
  } catch {
    return false;
  }
}

/**
 * Parse + simpan satu file PO kertas dalam satu transaksi.
 * Dipakai bareng oleh /api/po-kertas/upload dan /api/upload.
 */
export async function importPoKertas(buffer: Buffer, fileName: string) {
  let reports: PoKertasSheetReport[];
  try {
    reports = parsePoKertasWorkbookBuffer(buffer);
  } catch (err) {
    console.error('[importPoKertas] parse error:', err);
    throw new PoKertasImportError('Gagal membaca file Excel. Cek kembali format sheet PO kertas.');
  }

  const totalRows = reports.reduce((sum, r) => sum + r.rows.length, 0);
  if (totalRows === 0) {
    throw new PoKertasImportError('Tidak ada baris PO yang bisa diparse dari file ini');
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const uploadRes = await client.query(
      `INSERT INTO po_kertas_uploads (file_name, status, total_rows)
       VALUES ($1, 'success', $2)
       RETURNING id`,
      [fileName, totalRows],
    );
    const uploadId = uploadRes.rows[0].id;

    const result = await insertPoKertasWorkbook(reports, uploadId, client);

    await client.query('COMMIT');
    transactionStarted = false;

    return {
      upload_id: uploadId,
      file_name: fileName,
      total_sheets: reports.length,
      total_rows: totalRows,
      inserted: result.inserted,
      updated: result.updated,
      sheets: result.sheets,
      warnings: result.warnings,
      created_at: new Date().toISOString(),
    };
  } catch (err) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        console.error('[importPoKertas] rollback error:', rollbackErr);
      }
    }
    throw err;
  } finally {
    client.release();
  }
}