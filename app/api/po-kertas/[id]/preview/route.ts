import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';
import { query, initDb } from '@/lib/db';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload || payload.role === 'user') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasMenuAccess(payload, 'upload')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const { id: uploadId } = await params;

    if (!/^\d+$/.test(uploadId)) {
      return NextResponse.json({ success: false, error: 'ID upload tidak valid' }, { status: 400 });
    }

    // Ambil baris PO milik upload ini (maks 100 baris pertama)
    const rows = await query(`
      SELECT
        to_char(p.tanggal_po, 'YYYY-MM-DD')               AS "Tanggal PO",
        p.supplier                                        AS "Supplier",
        p.no_po                                           AS "No PO",
        p.produk                                          AS "Produk",
        p.kode                                            AS "Kode",
        p.ukuran                                          AS "Ukuran",
        p.order_ton                                       AS "Order Ton",
        p.terima                                          AS "Terima",
        p.sisa_ton                                        AS "Sisa Ton",
        p.total_order                                     AS "Total Order",
        to_char(p.estimasi_tanggal_terima, 'YYYY-MM-DD')  AS "Est. Terima"
      FROM po_kertas p
      WHERE p.upload_id = $1
        AND p.deleted_at IS NULL
      ORDER BY p.tanggal_po, p.id
      LIMIT 100
    `, [uploadId]);

    return NextResponse.json({ success: true, data: rows });
  } catch (e: any) {
    console.error('[po-kertas/[id]/preview]', e);
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}