import { NextRequest } from 'next/server';
import { query } from '@/lib/db';

export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'unknown';
}

export async function logLogin(
  req: NextRequest,
  p: { userId?: number | null; username: string; event: 'login' | 'failed' | 'logout'; reason?: string }
) {
  try {
    await query(
      `INSERT INTO login_history (user_id, username, event, reason, ip_address, user_agent)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        p.userId ?? null,
        String(p.username).slice(0, 100),
        p.event,
        p.reason ?? null,
        getClientIp(req),
        req.headers.get('user-agent')?.slice(0, 500) ?? null,
      ]
    );
  } catch (e) {
    // pencatatan tidak boleh menggagalkan login
    console.error('[login_history]', e);
  }
}