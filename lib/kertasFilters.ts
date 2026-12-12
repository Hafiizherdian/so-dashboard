// lib/kertasFilters.ts
//
// Builder filter bersama untuk /api/kertas dan /api/kertas/summary supaya
// daftar data & opsi dropdown selalu memakai aturan yang sama.

export type KertasFilterKey = 'jenis_kertas' | 'merk' | 'ukuran' | 'gramasi';

// "Ukuran" = lebar x panjang (sama seperti kolom "Ukuran (L×P)" di tabel).
// Sengaja TIDAK memakai kolom ukuran_kertas karena isinya untuk entri manual
// berformat "gramasi x lebar x panjang" (sudah memuat gramasi).
// float8::text membuang nol di belakang koma: 79.00 -> "79", 79.50 -> "79.5".
export const UKURAN_EXPR = `(lebar::float8::text || ' x ' || panjang::float8::text)`;

/**
 * Bangun WHERE dinamis dari query string.
 * `exclude` = filter yang diabaikan (dipakai untuk opsi dropdown cascading:
 * opsi sebuah dropdown dihitung dari semua filter aktif KECUALI dirinya sendiri).
 *
 * Periode (periode_akhir) selalu ikut:
 *  - kosong  -> data terbaru (MAX periode_akhir)
 *  - 'all'   -> semua periode
 *  - tanggal -> periode itu saja
 */
export function buildKertasFilters(sp: URLSearchParams, exclude: KertasFilterKey[] = []) {
  const conds: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    conds.push(sql.replace('?', `$${params.length}`));
  };
  const use = (k: KertasFilterKey) => !exclude.includes(k);

  const jenis = sp.get('jenis_kertas');
  if (use('jenis_kertas') && jenis && jenis !== 'all') add('jenis_kertas = ?', jenis);

  const merk = sp.get('merk');
  if (use('merk') && merk && merk !== 'all') add('merk = ?', merk);

  const ukuran = sp.get('ukuran');
  if (use('ukuran') && ukuran && ukuran !== 'all') add(`${UKURAN_EXPR} = ?`, ukuran);

  const gramasi = sp.get('gramasi');
  if (use('gramasi') && gramasi && gramasi !== 'all' && !Number.isNaN(Number(gramasi))) {
    add('gramasi::float8 = ?', Number(gramasi));
  }

  const periodeAkhir = sp.get('periode_akhir');
  if (periodeAkhir === 'all') {
    // tidak difilter
  } else if (periodeAkhir) {
    add('periode_akhir = ?', periodeAkhir);
  } else {
    conds.push('periode_akhir = (SELECT MAX(periode_akhir) FROM kertas_stok)');
  }

  return { where: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

/** Sambung kondisi tambahan ke WHERE yang mungkin kosong. */
export const andWhere = (where: string, extra: string) =>
  where ? `${where} AND ${extra}` : `WHERE ${extra}`;