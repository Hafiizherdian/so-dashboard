// api/po-kertas/upload
import { NextRequest, NextResponse } from 'next/server';
import { initDb, query } from '@/lib/db';
import { importPoKertas, PoKertasImportError } from '@/lib/insertPoKertas';
import { getTokenFromRequest, hasMenuAccess } from '@/lib/auth';

export const runtime = 'nodejs';

const ACCEPTED_EXTS = /\.xlsx?$/i;

// ============================================================
// POST /api/po-kertas/upload
// Upload file Excel PO kertas
// ============================================================
export async function POST(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'upload')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ success: false, error: 'File tidak ditemukan' }, { status: 400 });
    }

    if (!ACCEPTED_EXTS.test(file.name)) {
      return NextResponse.json({ success: false, error: 'File harus berformat .xls atau .xlsx' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const data = await importPoKertas(buffer, file.name);

    return NextResponse.json({ success: true, type: 'po_kertas', data });
  } catch (err) {
    if (err instanceof PoKertasImportError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    console.error('[api/po-kertas/upload] error:', err);
    return NextResponse.json({ success: false, error: 'Terjadi kesalahan saat upload' }, { status: 500 });
  }
}

// ============================================================
// GET /api/po-kertas/upload
// Riwayat upload PO kertas (dipakai tab Upload)
// ============================================================
export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (!hasMenuAccess(payload, 'upload')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const rows = await query(
      `SELECT id, file_name, status, total_rows, created_at
       FROM po_kertas_uploads
       ORDER BY created_at DESC
       LIMIT 50`,
    );
    return NextResponse.json({ success: true, data: rows });
  } catch (e: any) {
    console.error('[api/po-kertas/upload] GET error:', e);
    return NextResponse.json({ success: false, error: e.message ?? 'Gagal mengambil riwayat' }, { status: 500 });
  }
}