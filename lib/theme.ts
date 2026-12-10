export type Theme = 'dark' | 'light';

export const tk = {
  dark: {
    pagebg: '#07090e',
    sidebarbg: '#0b0d13',
    headerbg: '#0b0d13',
    filterbg: '#0b0d13',
    cardbg: '#0e1118',
    bottombarbg: '#0b0d13',
    border: '#191b22',
    borderCard: '#1e212a',
    borderInput: '#22252e',
    text: '#ececef',
    textSub: '#86878b',
    textMuted: '#4c4d52',
    textFaint: '#28292e',
    textNav: '#5f6166',
    navActiveBg: '#0c1f10',
    navActiveText: '#4ade80',
    navActiveDot: '#1c9706',
    inputBg: '#14161d',
    toggleBg: '#191b22',
    toggleBorder: '#22252e',
    optionBg: '#0b0d13',
    scrollbar: '#1d1f26',
    // KPI cards
    card1bg: '#0d1028', card1border: '#1e2460', card1text: '#818cf8', card1accent: '#6366f1',
    card2bg: '#0a1a14', card2border: '#1a4030', card2text: '#6ee7b7', card2accent: '#10b981',
    card3bg: '#1a1108', card3border: '#3d2b08', card3text: '#fcd34d', card3accent: '#f59e0b',
    card4bg: '#1a080d', card4border: '#3d1220', card4text: '#fca5a5', card4accent: '#ef4444',
    card5bg: '#062a2e', card5border: '#0e4a52', card5text: '#67e8f9', card5accent: '#06b6d4',
    // Status
    posBg: '#0d261e',   posText: '#6ee7b7', posBorder: '#10b981',
    negBg: '#221015',   negText: '#fca5a5', negBorder: '#ef4444',
    warnBg: '#231c0e',  warnText: '#fcd34d', warnBorder: '#f59e0b',
    infoBg: '#151933',  infoText: '#a5b4fc', infoBorder: '#6366f1',
    red: { bg: '#221015', text: '#fca5a5', border: '#ef4444' },
    // Chart
    gridStroke: '#171920',
    tooltipBg: '#13161f',
    tooltipBorder: '#252831',
    tableHead: '#111318',
    tableAlt: '#0f1d1a',
    rowHover: '#0c1a10',
    shadowCard: '0 4px 20px #000000',
    contentBg: '#07090e',
  },
  light: {
    pagebg: '#eef1f7',
    sidebarbg: '#ffffff',
    headerbg: '#ffffff',
    filterbg: '#ffffff',
    cardbg: '#ffffff',
    bottombarbg: '#ffffff',
    border: '#efefef',
    borderCard: '#ebebeb',
    borderInput: '#e6e6e6',
    text: '#0f172a',
    textSub: '#475569',
    textMuted: '#94a3b8',
    textFaint: '#cbd5e1',
    textNav: '#64748b',
    navActiveBg: '#eff8ee',
    navActiveText: '#15803d',
    navActiveDot: '#1c9706',
    inputBg: '#f7f7f7',
    toggleBg: '#f1f5f9',
    toggleBorder: '#e8e8e8',
    optionBg: '#ffffff',
    scrollbar: '#e0e0e0',
    // KPI cards
    card1bg: '#eff0ff', card1border: '#c7d2fe', card1text: '#4f46e5', card1accent: '#6366f1',
    card2bg: '#f0fdf4', card2border: '#bbf7d0', card2text: '#15803d', card2accent: '#10b981',
    card3bg: '#fefce8', card3border: '#fde68a', card3text: '#92400e', card3accent: '#f59e0b',
    card4bg: '#fff1f2', card4border: '#fecdd3', card4text: '#be123c', card4accent: '#ef4444',
    card5bg: '#ecfeff', card5border: '#a5f3fc', card5text: '#0e7490', card5accent: '#06b6d4',
    // Status
    posBg: '#f0fdf4', posText: '#16a34a', posBorder: '#bbf7d0',
    negBg: '#fef2f2', negText: '#b91c1c', negBorder: '#fecaca',
    warnBg: '#fffbeb', warnText: '#d97706', warnBorder: '#fde68a',
    infoBg: '#d9dcf8', infoText: '#4f46e5', infoBorder: '#e0e2fc',
    red: { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
    // Chart
    gridStroke: '#f4f4f4',
    tooltipBg: '#ffffff',
    tooltipBorder: '#e6e6e6',
    tableHead: '#f8fafc',
    tableAlt: '#f1f5f9',
    rowHover: '#f4faf3',
    shadowCard: '0 2px 10px #ebebeb',
    contentBg: '#eef1f7',
  },
} as const;

export type Tokens = typeof tk['dark'] | typeof tk['light'];

export const CC = ['#6366f1','#10b981','#f59e0b','#ef4444','#8b5cf6','#0d9488','#f97316','#ec4899','#3b82f6','#84cc16'];

export const PIE_COLORS = ['#10b981', '#ec4899', '#06b6d4', '#3b82f6', '#f59e0b', '#8b5cf6', '#eab308'];

export const fmtRp = (v: number): string => {
  if (v >= 1e9) return `Rp ${(v/1e9).toFixed(1)}M`;
  if (v >= 1e6) return `Rp ${(v/1e6).toFixed(1)}jt`;
  if (v >= 1e3) return `Rp ${(v/1e3).toFixed(0)}rb`;
  return `Rp ${Math.round(v).toLocaleString('id-ID')}`;
};

export const fmtRpFull = (v: number): string =>
  `Rp ${Math.round(v).toLocaleString('id-ID')}`;

export const fmtNum = (v: number): string => {
  if (v >= 1e16) return `${(v/1e6).toFixed(1)}jt`;
  if (v >= 1e16) return `${(v/1e3).toFixed(0)}rb`;
  return Math.round(v).toLocaleString('id-ID');
};

export const FONT_MONO = '"IBM Plex Mono", monospace';
export const FONT_SANS = '"IBM Plex Sans", sans-serif';

type ThemeKey = keyof typeof tk; // Hasilnya: 'dark' | 'light'
type T = typeof tk[ThemeKey];    // Mengambil struktur object dari tk // alias pendek

// Table
/** Style untuk <th> di semua tabel dashboard */
export function thStyle(t: T): React.CSSProperties {
  return {
    padding: '8px 10px',
    textAlign: 'left',
    fontSize: 9,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: t.textMuted,
    borderBottom: `1px solid ${t.border}`,
    fontFamily: FONT_MONO,
    background: t.tableHead,
    whiteSpace: 'nowrap',
  };
}

/** Style untuk <td> di semua tabel dashboard */
export function tdStyle(t: T): React.CSSProperties {
  return {
    padding: '8px 10px',
    fontFamily: FONT_MONO,
    fontSize: 11,
    borderBottom: `1px solid ${t.border}`,
    whiteSpace: 'nowrap',
  };
}

// Form inputs
/** Style untuk <input> dan <textarea> */
export function inputStyle(t: T, extra?: React.CSSProperties): React.CSSProperties {
  return {
    padding: '9px 12px',
    fontSize: 12,
    borderRadius: 8,
    background: t.inputBg,
    border: `1px solid ${t.borderInput}`,
    color: t.text,
    outline: 'none',
    fontFamily: FONT_MONO,
    width: '100%',
    boxSizing: 'border-box',
    ...extra,
  };
}

/** Style untuk <select> — includes custom chevron SVG */
export function selectStyle(t: T, theme: 'dark' | 'light', extra?: React.CSSProperties): React.CSSProperties {
  const chevronColor = theme === 'dark' ? '%23aaa' : '%23555';
  return {
    height: 28,
    padding: '0 22px 0 8px',
    fontSize: 11,
    borderRadius: 6,
    background: t.inputBg,
    border: `1px solid ${t.borderInput}`,
    color: t.text,
    outline: 'none',
    fontFamily: FONT_MONO,
    cursor: 'pointer',
    colorScheme: theme === 'dark' ? 'dark' : 'light',
    appearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 24 24' fill='none' stroke='${chevronColor}' stroke-width='2.5'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 6px center',
    ...extra,
  };
}

// Labels
/** Style untuk label di atas input */
export function labelStyle(t: T): React.CSSProperties {
  return {
    display: 'block',
    fontSize: 9,
    fontWeight: 700,
    color: t.textMuted,
    marginBottom: 5,
    fontFamily: FONT_MONO,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  };
}

// Badges / pills
/** Badge status: positif, negatif, info, warning */
export type BadgeVariant = 'pos' | 'neg' | 'info' | 'warn';

export function badgeStyle(t: T, variant: BadgeVariant): React.CSSProperties {
  const map: Record<BadgeVariant, React.CSSProperties> = {
    pos:  { background: t.posBg,  color: t.posText,  border: `1px solid ${t.posBorder}`  },
    neg:  { background: t.negBg,  color: t.negText,  border: `1px solid ${t.negBorder}`  },
    info: { background: t.infoBg, color: t.infoText, border: `1px solid ${t.infoBorder}` },
    warn: { background: 'rgba(245,158,11,0.1)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.25)' },
  };
  return {
    padding: '2px 8px',
    borderRadius: 8,
    fontSize: 9,
    fontWeight: 600,
    fontFamily: FONT_MONO,
    ...map[variant],
  };
}

// Alert / message bar
/** Alert bar untuk success / error message di form/upload */
export function alertStyle(t: T, variant: 'ok' | 'err'): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '9px 12px',
    borderRadius: 8,
    background: variant === 'ok' ? t.posBg  : t.negBg,
    border: `1px solid ${variant === 'ok' ? t.posBorder : t.negBorder}`,
    color: variant === 'ok' ? t.posText : t.negText,
    fontSize: 12,
    fontFamily: FONT_MONO,
  };
}

// Buttons
/** Tombol primary (indigo) */
export function btnPrimaryStyle(disabled: boolean): React.CSSProperties {
  return {
    height: 38,
    padding: '0 24px',
    borderRadius: 9,
    fontSize: 12,
    fontWeight: 700,
    border: 'none',
    background: disabled ? 'rgba(99,102,241,0.3)' : '#6366f1',
    color: disabled ? 'rgba(255,255,255,0.4)' : '#fff',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontFamily: FONT_MONO,
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    boxShadow: disabled ? 'none' : '0 2px 10px rgba(99,102,241,0.3)',
    transition: 'all 0.15s',
  };
}

/** Tombol danger (merah) */
export function btnDangerStyle(disabled = false): React.CSSProperties {
  return {
    padding: '7px 14px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 700,
    background: '#dc2626',
    color: '#fff',
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
  };
}

/** Tombol ghost (neutral) */
export function btnGhostStyle(t: T): React.CSSProperties {
  return {
    padding: '7px 14px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
    background: t.inputBg,
    color: t.textSub,
    border: `1px solid ${t.borderInput}`,
    cursor: 'pointer',
  };
}

// Card header
/** Card container utama */
export function cardStyle(t: T): React.CSSProperties {
  return {
    background: t.cardbg,
    // border: `1px solid ${t.borderCard}`,
    // borderRadius: 13,
    overflow: 'hidden',
    // boxShadow: t.shadowCard,
  };
}

/** Card header row */
export function cardHeaderStyle(t: T): React.CSSProperties {
  return {
    padding: '12px 16px',
    borderBottom: `1px solid ${t.border}`,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  };
}

// Icon box (kotak kecil untuk icon di header)
export function iconBoxStyle(color: string): React.CSSProperties {
  return {
    width: 24,
    height: 24,
    borderRadius: 7,
    background: `${color}18`,
    border: `1px solid ${color}30`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  };
}