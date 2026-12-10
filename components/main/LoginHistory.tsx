'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { History, LogIn, LogOut, ShieldX, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { apiJson } from '@/lib/apiFetch';
import { Theme, tk, FONT_MONO, thStyle, tdStyle, selectStyle, badgeStyle } from '@/lib/theme';

interface Row {
  id: number; username: string; event: 'login' | 'failed' | 'logout';
  reason: string | null; ip_address: string | null; user_agent: string | null; created_at: string;
}

const PAGE = 15;

function shortUA(ua: string | null) {
  if (!ua) return '-';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android'
    : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser}${os ? ' · ' + os : ''}`;
}

const REASON: Record<string, string> = {
  user_not_found: 'Username tidak ada',
  wrong_password: 'Password salah',
};

interface Props {
  theme: Theme;
  userId: number;
  username: string;
  onClose: () => void;
}

export default function LoginHistoryModal({ theme, userId, username, onClose }: Props) {
  const t = tk[theme];
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [event, setEvent] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        user_id: String(userId),
        limit: String(PAGE),
        offset: String(page * PAGE),
      });
      if (event) qs.set('event', event);
      const r = await apiJson(`/api/login-history?${qs}`);
      if (r.success) { setRows(r.data); setTotal(r.total); }
    } finally { setLoading(false); }
  }, [userId, page, event]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(0); }, [event]);

  // Tutup dengan tombol Esc
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const EV = {
    login:  { label: 'Login',  Icon: LogIn,   v: 'pos'  as const },
    failed: { label: 'Gagal',  Icon: ShieldX, v: 'neg'  as const },
    logout: { label: 'Logout', Icon: LogOut,  v: 'info' as const },
  };

  return (
    <div
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}
    >
      <div style={{ background: t.cardbg, border: `1px solid ${t.borderCard}`, borderRadius: 16, width: '100%', maxWidth: 780, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 16px 48px rgba(0,0,0,0.5)', animation: 'slideUp 0.2s ease' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '16px 20px', borderBottom: `1px solid ${t.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <History size={14} color="#818cf8" />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: t.text }}>
                Riwayat Login <span style={{ fontFamily: FONT_MONO, color: '#818cf8' }}>{username}</span>
              </div>
              <div style={{ fontSize: 10, color: t.textMuted, fontFamily: FONT_MONO }}>{total} catatan</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select style={selectStyle(t, theme)} value={event} onChange={e => setEvent(e.target.value)}>
              <option value="">Semua</option>
              <option value="login">Login</option>
              <option value="failed">Gagal</option>
              <option value="logout">Logout</option>
            </select>
            <button onClick={onClose} style={{ width: 26, height: 26, borderRadius: 7, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: t.textMuted }}>
              <X size={12} />
            </button>
          </div>
        </div>

        {/* Tabel (scroll di dalam modal) */}
        <div style={{ overflow: 'auto', flex: 1 }}>
          <table style={{ minWidth: 560, width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Waktu', 'Status', 'IP', 'Perangkat'].map(h => (
                  <th key={h} style={{ ...thStyle(t), position: 'sticky', top: 0 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} style={{ padding: 32, textAlign: 'center', color: t.textMuted, fontFamily: FONT_MONO, fontSize: 12 }}>Memuat…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={4} style={{ padding: 32, textAlign: 'center', color: t.textMuted, fontFamily: FONT_MONO, fontSize: 12 }}>Belum ada riwayat</td></tr>
              ) : rows.map(r => {
                const ev = EV[r.event];
                return (
                  <tr key={r.id}>
                    <td style={{ ...tdStyle(t), color: t.textSub }}>
                      {new Date(r.created_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                    <td style={tdStyle(t)}>
                      <span style={{ ...badgeStyle(t, ev.v), display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ev.Icon size={9} /> {ev.label}
                      </span>
                      {r.reason && <span style={{ marginLeft: 6, fontSize: 10, color: t.textMuted }}>{REASON[r.reason] ?? r.reason}</span>}
                    </td>
                    <td style={{ ...tdStyle(t), color: t.textSub }}>{r.ip_address || '-'}</td>
                    <td style={{ ...tdStyle(t), color: t.textSub }} title={r.user_agent ?? ''}>{shortUA(r.user_agent)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, padding: '8px 16px', borderTop: `1px solid ${t.border}`, fontFamily: FONT_MONO, fontSize: 11, color: t.textMuted }}>
          <button disabled={page === 0} onClick={() => setPage(p => p - 1)} style={{ background: 'none', border: 'none', cursor: page === 0 ? 'not-allowed' : 'pointer', color: t.textSub }}><ChevronLeft size={14} /></button>
          {page + 1} / {pages}
          <button disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)} style={{ background: 'none', border: 'none', cursor: page + 1 >= pages ? 'not-allowed' : 'pointer', color: t.textSub }}><ChevronRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}