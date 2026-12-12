// app/api/kertas/summary/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';
import { query, initDb } from '@/lib/db';
import { buildKertasFilters, andWhere, UKURAN_EXPR } from '@/lib/kertasFilters';

// GET /api/kertas/summary?jenis_kertas=&merk=&ukuran=&gramasi=&periode_akhir=
//
// Total & opsi dropdown mengikuti filter yang sama dengan /api/kertas.
// Opsi tiap dropdown dihitung dari semua filter aktif KECUALI filternya
// sendiri (cascading), supaya pilihan tidak menyempit ke satu nilai saja.
export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const sp = req.nextUrl.searchParams;
    const full       = buildKertasFilters(sp);
    const optJenis   = buildKertasFilters(sp, ['jenis_kertas']);
    const optMerk    = buildKertasFilters(sp, ['merk']);
    const optUkuran  = buildKertasFilters(sp, ['ukuran']);
    const optGramasi = buildKertasFilters(sp, ['gramasi']);

    const [summary, jenis, merk, ukuran, gramasi, periodeRows] = await Promise.all([
      query<{
        total_produk: string;
        total_masuk: string;
        total_keluar: string;
        total_saldo: string;
      }>(
        `SELECT
           COUNT(*)                       AS total_produk,
           COALESCE(SUM(masuk), 0)        AS total_masuk,
           COALESCE(SUM(keluar), 0)       AS total_keluar,
           COALESCE(SUM(saldo_akhir), 0)  AS total_saldo
         FROM kertas_stok
         ${full.where}`,
        full.params,
      ),
      query<{ v: string }>(
        `SELECT DISTINCT jenis_kertas AS v FROM kertas_stok
         ${andWhere(optJenis.where, `jenis_kertas IS NOT NULL AND jenis_kertas != ''`)}
         ORDER BY 1`,
        optJenis.params,
      ),
      query<{ v: string }>(
        `SELECT DISTINCT merk AS v FROM kertas_stok
         ${andWhere(optMerk.where, `merk IS NOT NULL AND merk != ''`)}
         ORDER BY 1`,
        optMerk.params,
      ),
      // Urut berdasarkan lebar lalu panjang (angka), bukan alfabet teks
      query<{ v: string }>(
        `SELECT v FROM (
           SELECT DISTINCT lebar::float8 AS l, panjang::float8 AS p, ${UKURAN_EXPR} AS v
           FROM kertas_stok
           ${andWhere(optUkuran.where, `lebar > 0 AND panjang > 0`)}
         ) x
         ORDER BY l, p`,
        optUkuran.params,
      ),
      query<{ v: number }>(
        `SELECT DISTINCT gramasi::float8 AS v FROM kertas_stok
         ${andWhere(optGramasi.where, `gramasi > 0`)}
         ORDER BY 1`,
        optGramasi.params,
      ),
      // Daftar semua periode yang tersedia (tidak ikut filter di atas),
      // dipakai untuk isi dropdown pilihan periode di UI.
      query<{ periode_akhir: string; periode_label: string | null }>(
        `SELECT DISTINCT TO_CHAR(periode_akhir, 'YYYY-MM-DD') AS periode_akhir, periode_label
         FROM kertas_stok
         WHERE periode_akhir IS NOT NULL
         ORDER BY periode_akhir DESC`,
      ),
    ]);

    const s = summary[0];
    return NextResponse.json({
      success: true,
      data: {
        total_produk: Number(s.total_produk),
        total_masuk: Number(s.total_masuk),
        total_keluar: Number(s.total_keluar),
        total_saldo: Number(s.total_saldo),
        jenis_list: jenis.map(r => r.v),
        merk_list: merk.map(r => r.v),
        ukuran_list: ukuran.map(r => r.v),
        gramasi_list: gramasi.map(r => Number(r.v)),
        periode_options: periodeRows.map(r => ({
          periode_akhir: r.periode_akhir,
          label: r.periode_label ?? r.periode_akhir,
        })),
      },
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}