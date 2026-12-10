import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest } from '@/lib/auth';
import { logLogin } from '@/lib/loginHistory';

export async function POST(req: NextRequest) {
  // Catat logout hanya jika token masih valid (tahu siapa usernya)
  const payload = await getTokenFromRequest(req);
  if (payload) {
    await logLogin(req, { userId: payload.userId, username: payload.username, event: 'logout' });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set('so_auth_token', '', {
    httpOnly: true,
    secure: false,        // sama dengan saat login
    sameSite: 'lax',      // sama dengan saat login
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}