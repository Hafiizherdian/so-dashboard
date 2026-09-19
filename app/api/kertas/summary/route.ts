import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';
import { query, initDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    // Sama seperti /api/kertas: kosong -> data terbaru, 'all' -> semua
    // periode, tanggal spesifik -> periode itu saja. Dipakai supaya KPI
    // cards & daftar jenis/merk konsisten dengan tabel yang sedang dilihat.
    const periodeAkhir = req.nextUrl.searchParams.get('periode_akhir');
    const vals: unknown[] = [];
    let where = '';
    if (periodeAkhir === 'all') {
      where = '';
    } else if (periodeAkhir) {
      where = 'WHERE periode_akhir = $1';
      vals.push(periodeAkhir);
    } else {
      where = 'WHERE periode_akhir = (SELECT MAX(periode_akhir) FROM kertas_stok)';
    }

    const [summary, jenis, merk, periodeRows] = await Promise.all([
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
         ${where}`,
        vals
      ),
      query<{ jenis_kertas: string }>(
        `SELECT DISTINCT jenis_kertas FROM kertas_stok
         ${where ? where + " AND" : "WHERE"} jenis_kertas IS NOT NULL AND jenis_kertas != ''
         ORDER BY jenis_kertas`,
        vals
      ),
      query<{ merk: string }>(
        `SELECT DISTINCT merk FROM kertas_stok
         ${where ? where + " AND" : "WHERE"} merk IS NOT NULL AND merk != ''
         ORDER BY merk`,
        vals
      ),
      // Daftar semua periode yang tersedia (tidak ikut filter di atas),
      // dipakai untuk isi dropdown pilihan periode di UI.
      query<{ periode_akhir: string; periode_label: string | null }>(
        `SELECT DISTINCT TO_CHAR(periode_akhir, 'YYYY-MM-DD') AS periode_akhir, periode_label 
         FROM kertas_stok
         WHERE periode_akhir IS NOT NULL
         ORDER BY periode_akhir DESC`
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
        jenis_list: jenis.map(r => r.jenis_kertas),
        merk_list: merk.map(r => r.merk),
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