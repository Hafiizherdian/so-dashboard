import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

// ============================================================
// GET /api/msmr/report?bulan=YYYY-MM-DD
// Data tabel MSMR untuk satu bulan (default: bulan terbaru)
// ============================================================
export async function GET(req: NextRequest) {
  try {
    const bulanParam = new URL(req.url).searchParams.get('bulan');

    const bulanRows = await query(
      `
        SELECT DISTINCT to_char(bulan, 'YYYY-MM-DD') AS bulan
        FROM msmr_reports
        WHERE deleted_at IS NULL
          AND bulan IS NOT NULL
        ORDER BY bulan DESC
      `,
    );
    const bulanOptions: string[] = bulanRows.map((r: any) => r.bulan);
    const bulan = bulanParam || bulanOptions[0] || '';

    if (!bulan) {
      return NextResponse.json({
        success: true,
        data: { bulan: '', bulan_options: [], week_labels: [], week_names: [], rows: [] },
      });
    }

    // k.pk / k.bk = kode pabrik & kode brand yang sudah dipilih (fallback ke sheet_name / brand).
    // fb : nama brand + kategori untuk baris yang product_id-nya kosong (match by pabrik + base brand code).
    // cv : faktor konversi satuan dari produk ETIKET (pabrik + base brand code sama, utamakan kode persis).
    const rows = await query<any>(
      `
        SELECT
          r.sheet_name           AS pabrik,
          r.satuan,
          r.po_sales_week_labels AS week_labels,
          w.area,
          COALESCE(NULLIF(TRIM(p.nama_brand), ''), NULLIF(TRIM(fb.nama_brand), ''), w.brand) AS brand,
          k.bk                                                                               AS kode_brand,
          UPPER(TRIM(COALESCE(p.kategori, fb.kategori)))                                     AS segmen,
          cv.bal_per_dos,
          cv.slop_per_bal,
          cv.bks_per_slop,
          cv.batang_per_bks,
          w.purchase_order_quota AS total_po,
          w.sales_actual,
          w.purchase_order_weekly,
          w.sales_weekly
        FROM msmr_rows w
        JOIN msmr_reports r ON r.id = w.report_id
        CROSS JOIN LATERAL (
          SELECT
            COALESCE(NULLIF(TRIM(w.kode_brand), ''), w.brand)            AS bk,
            COALESCE(NULLIF(TRIM(w.kode_pabrik), ''), r.sheet_name)      AS pk
        ) k
        LEFT JOIN products p ON p.id = w.product_id
        LEFT JOIN LATERAL (
          SELECT p2.nama_brand, p2.kategori
          FROM products p2
          WHERE p.id IS NULL
            AND UPPER(REGEXP_REPLACE(p2.kode_pabrik, '\\s+', '', 'g'))
              = UPPER(REGEXP_REPLACE(k.pk, '\\s+', '', 'g'))
            AND UPPER(REGEXP_REPLACE(REGEXP_REPLACE(p2.kode_brand, '\\s*\\(\\d+\\)\\s*$', ''), '\\s+', '', 'g'))
              = UPPER(REGEXP_REPLACE(REGEXP_REPLACE(k.bk, '\\s*\\(\\d+\\)\\s*$', ''), '\\s+', '', 'g'))
          ORDER BY (p2.jenis = 'ETIKET') DESC
          LIMIT 1
        ) fb ON TRUE
        LEFT JOIN LATERAL (
          SELECT p3.bal_per_dos, p3.slop_per_bal, p3.bks_per_slop, p3.batang_per_bks
          FROM products p3
          WHERE p3.jenis = 'ETIKET'
            AND UPPER(REGEXP_REPLACE(p3.kode_pabrik, '\\s+', '', 'g'))
              = UPPER(REGEXP_REPLACE(k.pk, '\\s+', '', 'g'))
            AND UPPER(REGEXP_REPLACE(REGEXP_REPLACE(p3.kode_brand, '\\s*\\(\\d+\\)\\s*$', ''), '\\s+', '', 'g'))
              = UPPER(REGEXP_REPLACE(REGEXP_REPLACE(k.bk, '\\s*\\(\\d+\\)\\s*$', ''), '\\s+', '', 'g'))
          ORDER BY (UPPER(REGEXP_REPLACE(p3.kode_brand, '\\s+', '', 'g'))
                  = UPPER(REGEXP_REPLACE(k.bk, '\\s+', '', 'g'))) DESC
          LIMIT 1
        ) cv ON TRUE
        WHERE r.deleted_at IS NULL
          AND w.row_type = 'detail'
          AND r.bulan = $1::date
        ORDER BY r.sheet_name, w.row_order
      `,
      [bulan],
    );

    const toArr = (j: any): (number | null)[] =>
      Array.isArray(j)
        ? j.map(x => (x?.value === null || x?.value === undefined ? null : Number(x.value)))
        : [];

    const numOrNull = (v: any): number | null =>
      v === null || v === undefined ? null : Number(v);

    // Nama minggu ("W 40 A", "W 41", ...) disimpan di dalam entri weekly (field `name`).
    // Diambil dari baris pertama yang punya data weekly; data lama (tanpa `name`) -> null.
    const firstWeekly: any[] =
      rows.find((r: any) => Array.isArray(r.purchase_order_weekly) && r.purchase_order_weekly.length > 0)
        ?.purchase_order_weekly ?? [];

    return NextResponse.json({
      success: true,
      data: {
        bulan,
        bulan_options: bulanOptions,
        week_labels: rows[0]?.week_labels ?? [],
        week_names: firstWeekly.map((w: any) => w?.name ?? null),
        rows: rows.map((r: any) => ({
          pabrik: r.pabrik,
          satuan: r.satuan,
          area: r.area,
          brand: r.brand,
          kode_brand: r.kode_brand,
          segmen: r.segmen,
          bal_per_dos: numOrNull(r.bal_per_dos),
          slop_per_bal: numOrNull(r.slop_per_bal),
          bks_per_slop: numOrNull(r.bks_per_slop),
          batang_per_bks: numOrNull(r.batang_per_bks),
          total_po: Number(r.total_po) || 0,
          sales_actual: Number(r.sales_actual) || 0,
          po_weekly: toArr(r.purchase_order_weekly),
          sales_weekly: toArr(r.sales_weekly),
        })),
      },
    });
  } catch (err) {
    console.error('[api/msmr/report] GET error:', err);
    return NextResponse.json(
      { success: false, error: 'Gagal mengambil data MSMR' },
      { status: 500 },
    );
  }
}