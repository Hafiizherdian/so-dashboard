// po-kertas/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';

// ============================================================
// GET /api/po-kertas
// Riwayat upload PO kertas + jumlah baris aktif per upload
// ============================================================
export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'upload')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const rows = await query(
      `
        SELECT
          u.id,
          u.file_name,
          u.status,
          u.created_at,

          COUNT(p.id)
            FILTER (WHERE p.deleted_at IS NULL)::int
            AS total_rows

        FROM po_kertas_uploads u

        LEFT JOIN po_kertas p
          ON p.upload_id = u.id

        GROUP BY
          u.id,
          u.file_name,
          u.status,
          u.created_at

        ORDER BY u.created_at DESC

        LIMIT 50
      `,
    );

    return NextResponse.json({ success: true, data: rows });
  } catch (err) {
    console.error('[api/po-kertas] GET error:', err);

    return NextResponse.json(
      { success: false, error: 'Gagal mengambil riwayat upload' },
      { status: 500 },
    );
  }
}

// ============================================================
// DELETE /api/po-kertas?id=<upload_id>
// Menghapus upload beserta semua baris PO miliknya (ON DELETE CASCADE)
// ============================================================
export async function DELETE(req: NextRequest) {
  const payload = await getTokenFromRequest(req);
  if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  if (!hasMenuAccess(payload, 'upload')) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id || !/^\d+$/.test(id)) {
    return NextResponse.json(
      { success: false, error: 'id wajib diisi' },
      { status: 400 },
    );
  }

  try {
    const result = await query(
      `
        DELETE FROM po_kertas_uploads
        WHERE id = $1
        RETURNING id
      `,
      [id],
    );

    if (result.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Upload PO kertas tidak ditemukan' },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: { deleted_id: result[0].id },
    });
  } catch (err) {
    console.error('[api/po-kertas] DELETE error:', err);

    return NextResponse.json(
      { success: false, error: 'Gagal menghapus upload' },
      { status: 500 },
    );
  }
}