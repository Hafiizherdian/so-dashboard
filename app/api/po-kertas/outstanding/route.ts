import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';
import { query, initDb } from '@/lib/db';

export const runtime = 'nodejs';

// Outstanding = PO yang masih punya sisa (sisa_ton > 0) dan belum dihapus.
const BASE = `
  FROM po_kertas p
  WHERE p.deleted_at IS NULL
    AND COALESCE(p.sisa_ton, 0) > 0
`;

// "In Total By Month" dari Excel; kalau kosong, pakai bulan dari estimasi tanggal terima.
const BULAN_EXPR = `COALESCE(p.in_total_by_month, EXTRACT(MONTH FROM p.estimasi_tanggal_terima)::int)`;

/** Bangun kondisi WHERE dinamis dari query string. withBulan=false dipakai untuk ringkasan per bulan. */
type FilterKey = 'no_po' | 'supplier' | 'jenis_kertas' | 'ukuran' | 'bulan';

/** Bangun kondisi WHERE dinamis dari query string. `exclude` = filter yang diabaikan. */
function buildFilters(sp: URLSearchParams, exclude: FilterKey[] = []) {
  const conds: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    conds.push(sql.replace('?', `$${params.length}`));
  };
  const use = (k: FilterKey) => !exclude.includes(k);

  const noPo = sp.get('no_po');
  if (use('no_po') && noPo && noPo !== 'all') add('p.no_po = ?', noPo);

  const supplier = sp.get('supplier');
  if (use('supplier') && supplier && supplier !== 'all') add('p.supplier = ?', supplier);

  const jenis = sp.get('jenis_kertas');
  if (use('jenis_kertas') && jenis && jenis !== 'all') add('p.jenis_kertas = ?', jenis);

  const ukuran = sp.get('ukuran');
  if (use('ukuran') && ukuran && ukuran !== 'all') add('p.ukuran = ?', ukuran);

  const bulan = sp.get('bulan');
  if (use('bulan') && bulan && /^\d{1,2}$/.test(bulan)) add(`${BULAN_EXPR} = ?`, Number(bulan));

  return { where: conds.length ? ` AND ${conds.join(' AND ')}` : '', params };
}

// GET /api/po-kertas/outstanding?supplier=&jenis_kertas=&ukuran=&bulan=
export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'outs_po_kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const sp = new URL(req.url).searchParams;
    const full = buildFilters(sp);
    const noBulan = buildFilters(sp, ['bulan']);

    // Opsi tiap dropdown: semua filter aktif kecuali filternya sendiri
    const optNoPo     = buildFilters(sp, ['no_po']);
    const optSupplier = buildFilters(sp, ['supplier']);
    const optJenis    = buildFilters(sp, ['jenis_kertas']);
    const optUkuran   = buildFilters(sp, ['ukuran']);

    const [rows, monthly, noPoOpts, suppliers, jenisKertas, ukuran] = await Promise.all([
      // Tabel utama: pivot per (tanggal PO, estimasi, produk, PO, ukuran, nama job)
      query(
        `
          SELECT
            to_char(p.tanggal_po, 'YYYY-MM-DD')               AS tanggal_po,
            to_char(p.estimasi_tanggal_terima, 'YYYY-MM-DD')  AS estimasi_tanggal_terima,
            p.supplier,
            p.produk,
            p.no_po,
            p.ukuran,
            p.nama_job,
            COALESCE(SUM(p.sisa_pcs), 0)::float8 AS sisa_pcs,
            COALESCE(SUM(p.sisa_lbr), 0)::float8 AS sisa_lbr,
            COALESCE(SUM(p.sisa_rim), 0)::float8 AS sisa_rim,
            COALESCE(SUM(p.sisa_ton), 0)::float8 AS sisa_ton,
            COALESCE(SUM(p.order_ton), 0)::float8 AS order_ton,
            -- % sisa = total sisa ton / total order ton (NULL kalau order_ton kosong / 0)
            (COALESCE(SUM(p.sisa_ton), 0) / NULLIF(SUM(p.order_ton), 0) * 100)::float8 AS persen_sisa,
            (p.harga_per_kg)::float8 AS harga_per_kg,
            COALESCE(SUM(p.value), 0)::float8     AS value
          ${BASE}${full.where}
          GROUP BY p.tanggal_po, p.estimasi_tanggal_terima, p.supplier, p.produk, p.no_po, p.ukuran, p.nama_job, p.harga_per_kg
          ORDER BY p.estimasi_tanggal_terima NULLS LAST, p.tanggal_po, p.no_po
        `,
        full.params,
      ),

      // Total per bulan: ikut filter lain, tapi TIDAK ikut filter bulan (supaya semua bulan tetap tampil)
      query(
        `
          SELECT
            ${BULAN_EXPR}                          AS bulan,
            COUNT(DISTINCT p.no_po)::int           AS po_count,
            COALESCE(SUM(p.sisa_ton), 0)::float8   AS sisa_ton,
            COALESCE(SUM(p.value), 0)::float8      AS value
          ${BASE}${noBulan.where}
          GROUP BY 1
          ORDER BY 1 NULLS LAST
        `,
        noBulan.params,
      ),

      // Opsi filter (dari PO yang outstanding saja)
      query(`SELECT DISTINCT p.no_po AS v ${BASE}${optNoPo.where} AND p.no_po IS NOT NULL ORDER BY 1`, optNoPo.params),
      query(`SELECT DISTINCT p.supplier AS v ${BASE}${optSupplier.where} AND p.supplier IS NOT NULL ORDER BY 1`, optSupplier.params),
      query(`SELECT DISTINCT p.jenis_kertas AS v ${BASE}${optJenis.where} AND p.jenis_kertas IS NOT NULL ORDER BY 1`, optJenis.params),
      query(`SELECT DISTINCT p.ukuran AS v ${BASE}${optUkuran.where} AND p.ukuran IS NOT NULL ORDER BY 1`, optUkuran.params),
    ]);

    const totals = {
      count: rows.length,
      sisa_pcs: rows.reduce((s: number, r: any) => s + (r.sisa_pcs ?? 0), 0),
      sisa_lbr: rows.reduce((s: number, r: any) => s + (r.sisa_lbr ?? 0), 0),
      sisa_rim: rows.reduce((s: number, r: any) => s + (r.sisa_rim ?? 0), 0),
      sisa_ton: rows.reduce((s: number, r: any) => s + (r.sisa_ton ?? 0), 0),
      value: rows.reduce((s: number, r: any) => s + (r.value ?? 0), 0),
    };

    return NextResponse.json({
      success: true,
      data: {
        rows,
        totals,
        monthly,
        options: {
          suppliers: suppliers.map((r: any) => r.v),
          jenis_kertas: jenisKertas.map((r: any) => r.v),
          ukuran: ukuran.map((r: any) => r.v),
          no_po: noPoOpts.map((r: any) => r.v),
        },
      },
    });
  } catch (e: any) {
    console.error('[api/po-kertas/outstanding] GET error:', e);
    return NextResponse.json({ success: false, error: e.message ?? 'Gagal mengambil data outstanding' }, { status: 500 });
  }
}