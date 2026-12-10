import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest } from '@/lib/auth';
import { query, initDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const payload = await getTokenFromRequest(req);
    if (!payload) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (payload.role !== 'root') {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    await initDb();

    const sp = req.nextUrl.searchParams;
    const limit  = Math.min(Math.max(Number(sp.get('limit')) || 25, 1), 200);
    const offset = Math.max(Number(sp.get('offset')) || 0, 0);
    const userId = Number(sp.get('user_id'));
    const username = sp.get('username')?.trim();
    const event = sp.get('event');

    const where: string[] = [];
    const params: unknown[] = [];

    // Riwayat per user: cocokkan persis lewat user_id (bukan ILIKE username)
    if (Number.isInteger(userId) && userId > 0) {
      params.push(userId);
      where.push(`user_id = $${params.length}`);
    }
    if (username) {
      params.push(`%${username}%`);
      where.push(`username ILIKE $${params.length}`);
    }
    if (event && ['login', 'failed', 'logout'].includes(event)) {
      params.push(event);
      where.push(`event = $${params.length}`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [{ total }] = await query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM login_history ${w}`, params
    );
    const rows = await query(
      `SELECT id, user_id, username, event, reason, ip_address, user_agent, created_at
       FROM login_history ${w}
       ORDER BY created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    return NextResponse.json({ success: true, data: rows, total: Number(total) });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}