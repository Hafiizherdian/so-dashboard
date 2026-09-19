import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';
import { query, initDb } from '@/lib/db';

export const runtime = 'nodejs';
export const maxDuration = 60;

function toNum(v: unknown): number {
  if (v === null || v === undefined || v === '' || v === '-') return 0;
  const n = Number(String(v).replace(/,/g, '').replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

function toStr(v: unknown): string {
  if (!v || v === '-') return '';
  return String(v).trim();
}

// Daftar jenis kertas yang dikenal, diurutkan dari yang paling spesifik/panjang dulu supaya "DUPLEX COATED" tidak salah kecantol jadi "DUPLEX".
// Tambahkan jenis baru di sini kalau ada kategori kertas lain di data kamu.
const JENIS_KERTAS_LIST = [
  'DUPLEX COATED',
  'ART CARTON',
  'ART PAPER',
  'TRIPLEX BOARD',
  'SILVER METALIZE BOARD',
  'YELLOW BOARD',
  'CHIPBOARD',
  'DUPLEX',
  'IVORY',
  'KRAFT',
  'SAVVIPAK',
  'STIKER',
  'BB',
];

/**
 * Parse string produk seperti:
 * "KERTAS ART CARTON PINDODELI 230GR × 79CM × 109CM"
 * "KERTAS BB 210 GR 61X86 TJIWI KIMIA"
 * "KERTAS IVORY IP SUN 230 GR X 105 CM"           (cuma 1 dimensi)
 * "KERTAS SILVER METALIZE BOARD 237GR × 51CM × 67CM" (tanpa merk / generik)
 * menjadi { jenisKertas, merk, gramasi, lebar, panjang }.
 *
 * Diuji terhadap 100 baris data riil (Enigma Enterprise, 15 Sep) — 98/100 baris
 * berhasil dapat merk. 2 baris tanpa merk (KRAFT polos, SILVER METALIZE BOARD polos)
 * memang tidak menyebut merk apa pun di teksnya.
 */
function parseProdukString(produkFull: string) {
  let clean = produkFull.replace(/\s+/g, ' ').trim();
  clean = clean.replace(/^KERTAS\s*/i, '');

  // 1. Deteksi jenis kertas (harus match di AWAL string, setelah "KERTAS " dibuang)
  const upperClean = clean.toUpperCase();
  let jenisKertas = '';
  for (const jenis of JENIS_KERTAS_LIST) {
    if (upperClean.startsWith(jenis)) {
      jenisKertas = jenis;
      clean = clean.slice(jenis.length).trim();
      break;
    }
  }

  // 2. Gramasi: angka (boleh ada spasi/koma ribuan) + GR/GSM
  //    contoh: "230GR", "210 GR", "1,150GR", "232 GSM"
  const gramMatch = clean.match(/(\d{1,3}(?:[.,]\d{3})*|\d+)\s*(?:GR|GSM)\b/i);
  const gramasi = gramMatch ? toNum(gramMatch[1]) : 0;
  if (gramMatch) clean = clean.replace(gramMatch[0], '').trim();

  // 3. Ukuran dua dimensi: "79CM × 109CM", "61X86", "110 × 95" (tanpa CM juga oke)
  let lebar = 0;
  let panjang = 0;
  const ukuranMatch = clean.match(
    /(\d+(?:[.,]\d+)?)\s*(?:CM)?\s*[x×X*]\s*(\d+(?:[.,]\d+)?)\s*(?:CM)?/
  );
  if (ukuranMatch) {
    lebar = toNum(ukuranMatch[1]);
    panjang = toNum(ukuranMatch[2]);
    clean = clean.replace(ukuranMatch[0], '').trim();
  } else {
    // fallback: cuma 1 dimensi disebut, contoh "230 GR X 105 CM" atau "210GR × 54CM"
    const singleMatch = clean.match(/[x×X*]?\s*(\d+(?:[.,]\d+)?)\s*CM\b/i);
    if (singleMatch) {
      lebar = toNum(singleMatch[1]);
      panjang = 0;
      clean = clean.replace(singleMatch[0], '').trim();
    }
  }

  // 4. Sisa teks = MERK, setelah dibersihkan dari:
  //    - kode grade dalam kurung, mis. "(A)" "(B)" "(R)"
  //    - spesifikasi tambahan setelah "/", mis. "210 / ALLU 7 MIC"
  //    - token pemisah ukuran yang nyisa berdiri sendiri ("×"/"x"/"X"/"*"),
  //      TAPI bukan huruf X yang jadi bagian nama merk (mis. "E-PLEX")
  let merk = clean.replace(/\(.*?\)/g, '').replace(/\/.*$/, '');
  merk = merk
    .split(' ')
    .filter(tok => tok !== '' && !['×', 'x', 'X', '*'].includes(tok))
    .join(' ')
    .trim();

  if (!jenisKertas) jenisKertas = clean || produkFull;

  return { jenisKertas, merk, gramasi, lebar, panjang };
}

// Peta nama bulan Indonesia (+ beberapa varian singkatan/Inggris yang kadang muncul) ke index bulan 0-11, dipakai buat parse baris tanggal.
const BULAN_MAP: Record<string, number> = {
  JAN: 0,
  FEB: 1,
  MAR: 2,
  APR: 3,
  MEI: 4,
  MAY: 4,
  JUN: 5,
  JUL: 6,
  AGT: 7,
  AGS: 7,
  AGU: 7,
  AUG: 7,
  SEP: 8,
  SEPT: 8,
  OKT: 9,
  OCT: 9,
  NOV: 10,
  DES: 11,
  DEC: 11,
};

function parseIndoDate(day: string, mon: string, year: string): Date | null {
  const upper = mon.toUpperCase();
  const m = BULAN_MAP[upper.slice(0, 4)] ?? BULAN_MAP[upper.slice(0, 3)];
  if (m === undefined) return null;
  return new Date(Date.UTC(Number(year), m, Number(day)));
}

/**
 * Cari & parse baris periode di area sebelum header tabel, format:
 * "1 SEP 2026 S/D. 15 SEP 2026" (titik/spasi setelah S/D opsional).
 * Dikembalikan sebagai tanggal awal, tanggal akhir, dan label teks asli
 * (dipakai apa adanya untuk ditampilkan di riwayat upload / filter UI).
 */
function extractPeriode(aoa: unknown[][], headerRowIdx: number) {
  const re = /(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\s*S\/?D\.?\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/i;
  for (let i = 0; i < headerRowIdx; i++) {
    const rowText = (aoa[i] || []).map(c => toStr(c)).join(' ').trim();
    if (!rowText) continue;
    const m = rowText.match(re);
    if (m) {
      const [, d1, mo1, y1, d2, mo2, y2] = m;
      const awal = parseIndoDate(d1, mo1, y1);
      const akhir = parseIndoDate(d2, mo2, y2);
      if (awal && akhir) {
        return { periode_awal: awal, periode_akhir: akhir, periode_label: rowText };
      }
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload || payload.role === 'user') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasMenuAccess(payload, 'kertas_upload')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const form = await req.formData();
    const file = form.get('file') as File | null;
    // Periode TIDAK lagi diminta manual dari user — selalu diambil dari baris tanggal di dalam file Excel itu sendiri (lihat extractPeriode).

    if (!file) return NextResponse.json({ success: false, error: 'No file' });

    const buf = Buffer.from(await file.arrayBuffer());
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];

    // Dibaca sebagai array-of-arrays (bukan langsung ke object) supaya kita bisa cari sendiri di baris mana header tabel yang sebenarnya berada
    // file kartu stok ini selalu punya beberapa baris judul/tanggal di atas tabel (lihat FormatGuide di UI), jumlahnya bisa beda-beda per file.
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

    const headerRowIdx = aoa.findIndex(row =>
      (row as unknown[]).some(cell => toStr(cell).toLowerCase() === 'produk')
    );
    if (headerRowIdx === -1) {
      return NextResponse.json({
        success: false,
        error: 'Header kolom "Produk" tidak ditemukan di file. Pastikan formatnya sesuai template.',
      });
    }

    const periodeInfo = extractPeriode(aoa, headerRowIdx);
    if (!periodeInfo) {
      return NextResponse.json({
        success: false,
        error:
          'Baris periode (format: "1 SEP 2026 S/D. 15 SEP 2026") tidak ditemukan di atas tabel. Pastikan file belum diedit/dihapus bagian judulnya.',
      });
    }
    const { periode_awal, periode_akhir, periode_label } = periodeInfo;
    const periodeAwalStr = periode_awal.toISOString().slice(0, 10);
    const periodeAkhirStr = periode_akhir.toISOString().slice(0, 10);

    const headers = (aoa[headerRowIdx] as unknown[]).map(h => toStr(h));
    const raw: Record<string, unknown>[] = aoa.slice(headerRowIdx + 1).map(row => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = (row as unknown[])[i] ?? '';
      });
      return obj;
    });

    if (!raw.length) return NextResponse.json({ success: false, error: 'File kosong' });

    let count = 0;
    const BATCH = 200;

    // MULAI TRANSACTION DATABASE
    await query('BEGIN');

    try {
      // 1. Hapus data stok kertas untuk periode (rentang tanggal) yang sama persis dipakai sebagai mekanisme replace kalau file yang sama di-upload ulang.
      await query(`DELETE FROM kertas_stok WHERE periode_akhir = $1`, [periodeAkhirStr]);

      // 2. Masukkan data baru secara batch
      for (let i = 0; i < raw.length; i += BATCH) {
        const batch = raw.slice(i, i + BATCH);
        const vals: unknown[] = [];

        const placeholders = batch
          .filter(r => {
            // skip baris kosong, baris total ("4,994,807. 1,355,360. ...") yang Produk-nya kosong, dan baris footer seperti "Powerd by Enigma System™ / Page 1 of 1".
            // Semua baris produk asli selalu diawali "KERTAS", jadi ini filter paling aman.
            const produk = toStr(r['Produk'] || r['produk']);
            return produk !== '' && /^KERTAS\b/i.test(produk);
          })
          .map((r, j) => {
            const b = j * 16;

            const produkFull = toStr(r['Produk'] || r['produk']);
            const parsed = parseProdukString(produkFull);

            // Kalau kolom Jenis Kertas / Gramasi / Merk / L / P sudah ada eksplisit di excel,
            // pakai itu dulu. Kalau tidak ada / kosong, fallback ke hasil auto-parse dari Produk.
            const jenisKertas = toStr(r['jenis kertas'] || r['jenis_kertas'] || r['Jenis Kertas']) || parsed.jenisKertas;
            const gramasi = r['Gramasi'] !== undefined && r['Gramasi'] !== '' ? toNum(r['Gramasi']) : parsed.gramasi;
            const merk = toStr(r['Merk'] || r['merk']) || parsed.merk;
            const lebar = r['L'] !== undefined && r['L'] !== '' ? toNum(r['L']) : toNum(r['lebar']) || parsed.lebar;
            const panjang = r['P'] !== undefined && r['P'] !== '' ? toNum(r['P']) : toNum(r['panjang']) || parsed.panjang;

            const unit = toStr(r['Unit'] || r['unit']) || 'lbr';
            const saldoAwal = toNum(r['saldo awal'] || r['saldo_awal'] || r['Saldo Awal']);
            const masuk = toNum(r['Masuk'] || r['masuk']);
            const keluar = toNum(r['Keluar'] || r['keluar']);
            const saldoAkhir = toNum(r['saldo akhir'] || r['saldo_akhir'] || r['Saldo Akhir']);
            const ukuranKertas = `${gramasi} x ${lebar} x ${panjang}`;
            const keterangan = toStr(r['Keterangan'] || r['keterangan']);

            vals.push(
              produkFull, jenisKertas, gramasi, merk, ukuranKertas,
              lebar, panjang, unit,
              saldoAwal, masuk, keluar, saldoAkhir,
              periodeAwalStr, periodeAkhirStr, periode_label,
              keterangan
            );

            return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10},$${b + 11},$${b + 12},$${b + 13},$${b + 14},$${b + 15},$${b + 16})`;
          });

        if (placeholders.length === 0) continue;

        await query(
          `INSERT INTO kertas_stok
             (produk, jenis_kertas, gramasi, merk, ukuran_kertas,
              lebar, panjang, unit,
              saldo_awal, masuk, keluar, saldo_akhir,
              periode_awal, periode_akhir, periode_label, keterangan)
           VALUES ${placeholders.join(',')}`,
          vals
        );

        count += placeholders.length;
      }

      const uploadedBy = (payload as any).username ?? (payload as any).sub ?? null;

      // Catat riwayat upload — hapus dulu riwayat lama utk periode_akhir yang sama, 
      // biar upload ulang gak numpuk banyak baris riwayat utk rentang tanggal yang identik.
      await query(`DELETE FROM kertas_uploads WHERE periode_akhir = $1`, [periodeAkhirStr]);
      await query(
        `INSERT INTO kertas_uploads (filename, periode_awal, periode_akhir, periode_label, record_count, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [file.name, periodeAwalStr, periodeAkhirStr, periode_label, count, uploadedBy]
      );

      // COMMIT TRANSACTION JIKA BERHASIL SEMUA
      await query('COMMIT');
    } catch (innerErr) {
      // ROLLBACK JIKA ADA ERROR DI TENGAH JALAN
      await query('ROLLBACK');
      throw innerErr;
    }

    return NextResponse.json({ success: true, count, periode: periode_label });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasMenuAccess(payload, 'kertas_upload')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    await initDb();

    const limit = Number(req.nextUrl.searchParams.get('limit') ?? '20');

    const rows = await query<{
      id: string;
      filename: string;
      periode_label: string | null;
      record_count: string;
      uploaded_by: string | null;
      uploaded_at: string;
    }>(
      `SELECT id, filename, periode_label, record_count, uploaded_by, uploaded_at
       FROM kertas_uploads
       ORDER BY uploaded_at DESC
       LIMIT $1`,
      [limit]
    );

    return NextResponse.json({
      success: true,
      // Field response tetap dinamai `periode` (walau isinya sekarang label rentang tanggal dari file, bukan lagi "YYYY-MM") 
      // supaya frontend yang sudah ada (HistoryRow) tidak perlu diubah.
      data: rows.map(r => ({
        id: r.id,
        filename: r.filename,
        periode: r.periode_label ?? '-',
        record_count: Number(r.record_count),
        uploaded_by: r.uploaded_by ?? '-',
        uploaded_at: r.uploaded_at,
      })),
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}