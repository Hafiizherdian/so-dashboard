import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';
import { query, initDb } from '@/lib/db';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

// Dipakai untuk entri manual (form Tambah/Edit di UI, input <month>).
// Upload Excel tidak lewat sini — periodenya diambil dari isi file (lihat /api/kertas/upload).
function periodeMonthToRange(periode: string) {
  const [y, m] = periode.split('-').map(Number);
  const awal = new Date(Date.UTC(y, m - 1, 1));
  const akhir = new Date(Date.UTC(y, m, 0)); // hari terakhir bulan itu
  return {
    periode_awal: awal.toISOString().slice(0, 10),
    periode_akhir: akhir.toISOString().slice(0, 10),
    periode_label: `${NAMA_BULAN[m - 1]} ${y}`,
  };
}

export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const p = req.nextUrl.searchParams;
    const conds: string[] = [];
    const vals: unknown[] = [];
    let i = 1;

    const jenis = p.get('jenis_kertas');
    if (jenis && jenis !== 'all') { conds.push(`jenis_kertas = $${i++}`); vals.push(jenis); }

    const merk = p.get('merk');
    if (merk && merk !== 'all') { conds.push(`merk = $${i++}`); vals.push(merk); }

    // periode_akhir:
    //  - tidak dikirim / kosong -> default ke data TERBARU (MAX periode_akhir)
    //  - 'all'                  -> tampilkan semua periode sekaligus
    //  - tanggal spesifik (YYYY-MM-DD) -> filter periode itu saja
    const periodeAkhir = p.get('periode_akhir');
    if (periodeAkhir === 'all') {
      // no-op, tidak difilter
    } else if (periodeAkhir) {
      conds.push(`periode_akhir = $${i++}`);
      vals.push(periodeAkhir);
    } else {
      conds.push(`periode_akhir = (SELECT MAX(periode_akhir) FROM kertas_stok)`);
    }

    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';

    const rows = await query(
      `SELECT id, produk, jenis_kertas, gramasi::FLOAT, merk, ukuran_kertas,
              lebar, panjang, unit, saldo_awal::FLOAT, masuk::FLOAT, keluar::FLOAT, saldo_akhir::FLOAT,
              TO_CHAR(periode_awal, 'YYYY-MM-DD') AS periode_awal, 
              TO_CHAR(periode_akhir, 'YYYY-MM-DD') AS periode_akhir,
              periode_label, keterangan, created_at
       FROM kertas_stok
       ${where}
       -- UBAH BAGIAN ORDER BY DI BAWAH INI
       ORDER BY 
         jenis_kertas, 
         gramasi, 
         merk, 
         -- Sort 1: Urutkan alfabet aslinya (tanpa angka)
         regexp_replace(produk, '\\d', '', 'g'), 
         -- Sort 2: Ekstrak angkanya saja dan ubah ke FLOAT agar 100 < 1001
         NULLIF(regexp_replace(produk, '\\D', '', 'g'), '')::FLOAT`,
      vals
    );

    return NextResponse.json({ success: true, data: rows });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload || payload.role === 'user') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasMenuAccess(payload, 'kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const body = await req.json();
    const {
      produk, jenis_kertas, gramasi, merk,
      lebar, panjang, unit,
      saldo_awal, masuk, keluar, periode, keterangan,
    } = body;

    if (!produk || !jenis_kertas || !gramasi || !periode) {
      return NextResponse.json({ success: false, error: 'Produk, jenis kertas, gramasi, dan periode wajib diisi' }, { status: 400 });
    }

    const saldo_akhir = Number(saldo_awal) + Number(masuk) - Number(keluar);
    const ukuran_kertas = `${gramasi} x ${lebar} x ${panjang}`;
    const { periode_awal, periode_akhir, periode_label } = periodeMonthToRange(periode);

    const result = await query<{ id: string }>(
      `INSERT INTO kertas_stok
         (produk, jenis_kertas, gramasi, merk, ukuran_kertas, lebar, panjang, unit,
          saldo_awal, masuk, keluar, saldo_akhir, periode_awal, periode_akhir, periode_label, keterangan)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING id`,
      [produk, jenis_kertas, Number(gramasi), merk, ukuran_kertas, Number(lebar), Number(panjang),
       unit, Number(saldo_awal), Number(masuk), Number(keluar), saldo_akhir,
       periode_awal, periode_akhir, periode_label, keterangan || '']
    );

    return NextResponse.json({ success: true, data: { id: result[0].id } });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload || payload.role === 'user') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasMenuAccess(payload, 'kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, error: 'ID wajib' }, { status: 400 });

    const body = await req.json();
    const {
      produk, jenis_kertas, gramasi, merk,
      lebar, panjang, unit,
      saldo_awal, masuk, keluar, periode, keterangan,
    } = body;

    const saldo_akhir = Number(saldo_awal) + Number(masuk) - Number(keluar);
    const ukuran_kertas = `${gramasi} x ${lebar} x ${panjang}`;
    const { periode_awal, periode_akhir, periode_label } = periodeMonthToRange(periode);

    await query(
      `UPDATE kertas_stok SET
         produk=$1, jenis_kertas=$2, gramasi=$3, merk=$4, ukuran_kertas=$5,
         lebar=$6, panjang=$7, unit=$8,
         saldo_awal=$9, masuk=$10, keluar=$11, saldo_akhir=$12,
         periode_awal=$13, periode_akhir=$14, periode_label=$15, keterangan=$16
       WHERE id=$17`,
      [produk, jenis_kertas, Number(gramasi), merk, ukuran_kertas, Number(lebar), Number(panjang),
       unit, Number(saldo_awal), Number(masuk), Number(keluar), saldo_akhir,
       periode_awal, periode_akhir, periode_label, keterangan || '', id]
    );

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload || payload.role === 'user') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasMenuAccess(payload, 'kertas')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, error: 'ID wajib' }, { status: 400 });

    await query('DELETE FROM kertas_stok WHERE id=$1', [id]);
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}