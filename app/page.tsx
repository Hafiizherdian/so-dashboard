'use client';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  TrendingUp, ShoppingCart, Receipt, AlertCircle, Upload, Layers,
  Sun, Moon, LogOut, ChevronLeft, NotepadTextDashed, Users, Settings, Package,
  ClipboardList, Boxes, Filter, ChevronUp, ChevronDown, Combine, Plus, Notebook, Scroll, ScrollText 
} from 'lucide-react';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { ALL_MENUS, MenuDef } from '@/lib/menu';
import { Theme, tk, FONT_MONO, FONT_SANS } from '@/lib/theme';
import { DashboardData, FilterOptions } from '@/types/index';
import { Sel, Spinner } from '@/components/ui';
import OverviewTab from '@/components/main/OverviewTab';
import PenjualanTab from '@/components/main/PenjualanTab';
import SalesOrderTab from '@/components/main/SalesOrderTab';
import OutstandingTab from '@/components/main/OutstandingTab';
import UploadTabComp from '@/components/upload/UploadTab';
import UserManagement from '@/components/main/UserManagement';
import SettingsTab from '@/components/SettingsTab';
import { apiJson } from '@/lib/apiFetch';
import KertasTab from '@/components/main/KertasTab';
import UploadKertasTab from '@/components/upload/UploadKertasTab';
import PlanTab from '@/components/main/PlanproduksiTab';
import UploadPlanTab from '@/components/upload/UploadPlanTab';
import LhkpTab from '@/components/main/LhkpTab';
import UploadLhkpTab from '@/components/upload/UploadLhkpTab';
import UploadProdukTab from '@/components/upload/UploadProdukTab';
import StockLevelPabrikTab from '@/components/main/StockLevelPabrikTab';
import UploadStockLevelTab from '@/components/upload/UploadStockLevelTab';
import MasterProdukTab from '@/components/main/MasterProdukTab';
import UploadWipTab from '@/components/upload/UploadWipTab';
import WipTab from '@/components/main/WipTab';
import MsmrTab from '@/components/main/MsmrTab';
import UploadPoKertasTab from '@/components/upload/UploadPoKertasTab';
import OutstandingPoKertasTab from '@/components/main/OutstandingPoKertasTab';


// Icon di-map terpisah dari data menu (ALL_MENUS ada di lib/menu.ts, dipakai juga oleh UserManagement)
const MENU_ICONS: Record<string, any> = {
  overview:         NotepadTextDashed,
  penjualan:        Receipt,
  so:               ShoppingCart,
  outstanding:      AlertCircle,
  kertas:           Layers,
  Plan:             ClipboardList,
  lhkp:             ClipboardList,
  StockLevel:       Boxes,
  WIP:              Combine,
  upload:           Upload,
  kertas_upload:    Package,
  Plan_upload:      Package,
  lhkp_upload:      Package,
  users:            Users,
  produk_upload:    Package,
  upload_stock:     Package,
  master_produk:    Package,
  upload_wip:       Package,
  msmr:             Notebook,
  po_kertas_upload: Scroll,
  outs_po_kertas:   ScrollText,
};

const ALL_TABS = ALL_MENUS.map(m => ({ ...m, Icon: MENU_ICONS[m.id] || TrendingUp }));
type TabId = string;
type TabDef = typeof ALL_TABS[number];

// Menu yang dianggap "upload/admin" — dipisah dari menu utama di bottom nav mobile,
// dibuka lewat tombol "+" biar baris utama gak penuh sesak.
const isUploadOrAdmin = (tab: TabDef) => tab.group === 'upload';

const EMPTY: DashboardData = {
  summary: {
    total_penjualan:   0,
    total_so:          0,
    total_outstanding: 0,
    total_terkirim:    0,
    qty_penjualan:     0,
    qty_so:            0,
    transaksi:         0,
    pct_outstanding:   0,
  },
  monthly:               [],
  weekly:                [],
  categories:            [],
  topCustomers:          [],
  topProducts:           [],
  typeCustomerBreakdown: [],
  jenisBreakdown:        [],
  keteranganBreakdown:   [],
  topOutstanding:        [],
  allYears:              [],
};

function useBreakpoint() {
  const [bp, setBp] = useState({ isMobile:false, isTablet:false });
  useEffect(() => {
    const u = () => { const w=window.innerWidth; setBp({ isMobile:w<768, isTablet:w>=768&&w<1024 }); };
    u(); window.addEventListener('resize',u); return ()=>window.removeEventListener('resize',u);
  }, []);
  return bp;
}

function ThemeToggle({ theme, setTheme, compact }: { theme:Theme; setTheme:(t:Theme)=>void; compact?:boolean }) {
  const t=tk[theme]; const isDark=theme==='dark';
  if (compact) return (
    <button onClick={()=>setTheme(isDark?'light':'dark')} style={{width:30,height:30,borderRadius:7,background:t.toggleBg,border:`1px solid ${t.toggleBorder}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:t.textMuted}}>
      {isDark?<Sun size={13}/>:<Moon size={13}/>}
    </button>
  );
  return (
    <button onClick={()=>setTheme(isDark?'light':'dark')} style={{display:'flex',alignItems:'center',gap:6,padding:'3px 8px 3px 4px',background:t.toggleBg,border:`1px solid ${t.toggleBorder}`,borderRadius:16,cursor:'pointer'}}>
      <span style={{position:'relative',display:'inline-flex',width:26,height:15,borderRadius:8,background:isDark?'#1e2060':'#e8f0fe'}}>
        <span style={{position:'absolute',top:3,left:isDark?14:3,width:9,height:9,borderRadius:'50%',background:isDark?'#818cf8':'#2563eb',transition:'left 0.2s'}}/>
      </span>
      <span style={{fontSize:10,fontWeight:600,color:t.textSub,fontFamily:FONT_MONO}}>{isDark?'Dark':'Light'}</span>
    </button>
  );
}

/**
 * Sidebar & MobileBottomNav sekarang menerima daftar tab yang SUDAH difilter
 * (role + allowedMenus) dari DashboardInner, bukan memfilter sendiri pakai userRole.
 */
function Sidebar({ activeTab, setActiveTab, collapsed, setCollapsed, theme, setTheme, tabs }: {
  activeTab:TabId; setActiveTab:(id:TabId)=>void;
  collapsed:boolean; setCollapsed:(v:boolean)=>void;
  theme:Theme; setTheme:(t:Theme)=>void; tabs: TabDef[];
}) {
  const t=tk[theme]; const {user,logout}=useAuth();
  return (
    <aside style={{position:'fixed',left:0,top:0,height:'100vh',zIndex:40,display:'flex',flexDirection:'column',width:collapsed?52:210,background:t.sidebarbg,borderRight:`1px solid ${t.border}`,transition:'width 0.2s cubic-bezier(.4,0,.2,1)',overflowX:'hidden'}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:collapsed?'center':'space-between',padding:collapsed?'0':'0 8px 0 12px',borderBottom:`1px solid ${t.border}`,flexShrink:0,minHeight:48}}>
        {collapsed?(
          <button onClick={() => setCollapsed(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, display: 'flex' }}>
            <img src="/logo-s3.jpeg" alt="S3" style={{ width: 26, height: 26, borderRadius: 7, objectFit: 'contain' }}/>
          </button>
        ):(
          <>
            <div style={{display:'flex',alignItems:'center',gap:9}}>
              <img src="/logo-s3.jpeg" alt="S3" style={{ width: 26, height: 26, borderRadius: 7, objectFit: 'contain' }}/>
              <div>
                <div style={{color:t.text,fontSize:12,fontWeight:800,fontFamily:FONT_MONO,lineHeight:1.15,letterSpacing:'-0.02em'}}>SSS</div>
                <div style={{color:t.textMuted,fontSize:8,fontFamily:FONT_MONO,letterSpacing:'0.1em',textTransform:'uppercase'}}>SO & OS Dashboard</div>
              </div>
            </div>
            <button onClick={()=>setCollapsed(true)} style={{background:t.inputBg,border:`1px solid ${t.borderInput}`,cursor:'pointer',color:t.textMuted,borderRadius:6,width:22,height:22,display:'flex',alignItems:'center',justifyContent:'center'}}>
              <ChevronLeft size={11}/>
            </button>
          </>
        )}
      </div>

      <nav style={{flex:1,padding:'8px 4px',overflowY:'auto'}}>
        {tabs.map((tab, idx) => {
          const { id, label, Icon } = tab;
          const active = activeTab === id;
          const prevTab = tabs[idx - 1];
          const showDivider = !collapsed && prevTab && (
            (id === 'upload' && !['upload'].includes(prevTab.id))
          );
          return (
            <React.Fragment key={id}>
              {showDivider && (
                <div style={{margin:'6px 8px',borderTop:`1px solid ${t.border}`}}/>
              )}
              <button onClick={()=>setActiveTab(id)} title={collapsed?label:undefined}
                style={{display:'flex',alignItems:'center',gap:8,width:'100%',minHeight:35,padding:collapsed?'5px 0':'6px 9px',borderRadius:8,border:'none',cursor:'pointer',justifyContent:collapsed?'center':'flex-start',background:active?t.navActiveBg:'transparent',color:active?t.navActiveText:t.text,fontSize:12,fontWeight:active?600:400,fontFamily:FONT_SANS,transition:'all 0.12s',marginBottom:1,position:'relative'}}>
                <Icon size={14} color={active?t.navActiveText:t.text}/>
                {!collapsed&&<span style={{flex:1,textAlign:'left'}}>{label}</span>}
                {active&&<span style={{position:'absolute',left:0,top:'22%',bottom:'22%',width:2.5,borderRadius:'0 2px 2px 0',background:t.navActiveDot}}/>}
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      <div style={{padding:collapsed?'8px 4px':'8px',borderTop:`1px solid ${t.border}`,flexShrink:0,display:'flex',flexDirection:'column',gap:6,alignItems:collapsed?'center':'stretch'}}>
        {collapsed?(
          <>
            <button onClick={()=>setTheme(theme==='dark'?'light':'dark')} style={{background:'none',border:'none',cursor:'pointer',color:t.textMuted,borderRadius:7,width:32,height:32,display:'flex',alignItems:'center',justifyContent:'center'}}>{theme==='dark'?<Sun size={13}/>:<Moon size={13}/>}</button>
            <button onClick={logout} style={{background:t.red.bg,border:`1px solid ${t.red.border}`,cursor:'pointer',borderRadius:7,width:32,height:32,display:'flex',alignItems:'center',justifyContent:'center'}}><LogOut size={12} color={t.red.text}/></button>
          </>
        ):(
          <>
            {user&&(
              <div style={{padding:'7px 9px',borderRadius:9,background:t.inputBg,border:`1px solid ${t.borderInput}`,display:'flex',alignItems:'center',gap:7}}>
                <div style={{width:26,height:26,borderRadius:7,background:'rgba(99,102,241,0.15)',border:'1px solid rgba(99,102,241,0.2)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,fontSize:12,fontWeight:800,color:'#818cf8',fontFamily:FONT_MONO}}>{user.username[0].toUpperCase()}</div>
                <div style={{minWidth:0,flex:1}}>
                  <div style={{fontSize:11,fontWeight:700,color:t.text,fontFamily:FONT_MONO,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{user.username}</div>
                  <div style={{fontSize:8,color:t.textMuted,fontFamily:FONT_MONO,textTransform:'uppercase',letterSpacing:'0.09em'}}>{user.role}</div>
                </div>
                <button onClick={logout} style={{background:t.red.bg,border:`1px solid ${t.red.border}`,cursor:'pointer',borderRadius:5,width:22,height:22,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}><LogOut size={10} color={t.red.text}/></button>
              </div>
            )}
            <ThemeToggle theme={theme} setTheme={setTheme}/>
          </>
        )}
      </div>
    </aside>
  );
}

function MobileHeader({ theme, setTheme }: { theme:Theme; setTheme:(t:Theme)=>void }) {
  const t=tk[theme]; const {user,logout}=useAuth();
  return (
    <header style={{background:t.headerbg,backdropFilter:'blur(12px)',borderBottom:`1px solid ${t.border}`,display:'flex',alignItems:'center',justifyContent:'space-between',padding:'0 12px',height:46,flexShrink:0}}>
      <div style={{display:'flex',alignItems:'center',gap:8}}>
        <img src="/logo-s3.jpeg" alt="S3" style={{ width: 26, height: 26, borderRadius: 7, objectFit: 'contain' }}/>
        <span style={{fontSize:13,fontWeight:800,color:t.text,fontFamily:FONT_MONO,letterSpacing:'-0.02em'}}>SSS Dashboard</span>
      </div>
      <div style={{display:'flex',alignItems:'center',gap:5}}>
        {user&&<span style={{fontSize:10,fontWeight:600,color:t.textSub,fontFamily:FONT_MONO,padding:'2px 7px',borderRadius:10,background:t.inputBg,border:`1px solid ${t.borderInput}`}}>{user.username}</span>}
        <ThemeToggle theme={theme} setTheme={setTheme} compact/>
        <button onClick={logout} style={{width:30,height:30,borderRadius:8,background:t.red.bg,border:`1px solid ${t.red.border}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}><LogOut size={12} color={t.red.text}/></button>
      </div>
    </header>
  );
}

// Sheet berisi menu Upload/Admin saja, dibuka lewat tombol "+" di bottom nav.
function UploadMenuSheet({ tabs, activeTab, setActiveTab, onClose, theme }: {
  tabs: TabDef[]; activeTab: TabId; setActiveTab: (id: TabId) => void; onClose: () => void; theme: Theme;
}) {
  const t = tk[theme];
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-end' }}>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxHeight: '70vh', overflowY: 'auto', background: t.sidebarbg,
          borderTopLeftRadius: 16, borderTopRightRadius: 16,
          padding: '14px 12px calc(16px + env(safe-area-inset-bottom,0px))',
        }}
      >
        <div style={{ width: 36, height: 4, borderRadius: 2, background: t.border, margin: '0 auto 12px' }} />
        <div style={{ fontSize: 11, fontFamily: FONT_MONO, fontWeight: 700, color: t.text, marginBottom: 10 }}>
          Menu Upload
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {tabs.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => { setActiveTab(id); onClose(); }}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
                  padding: '10px 4px', borderRadius: 10, cursor: 'pointer',
                  border: `1px solid ${active ? t.navActiveBg : t.borderInput}`,
                  background: active ? t.navActiveBg : t.inputBg,
                }}
              >
                <Icon size={17} color={active ? t.navActiveText : t.text} />
                <span style={{ fontSize: 9, fontFamily: FONT_SANS, color: active ? t.navActiveText : t.text, textAlign: 'center', lineHeight: 1.2 }}>
                  {shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MobileBottomNav({ activeTab, setActiveTab, theme, tabs }: { activeTab:TabId; setActiveTab:(id:TabId)=>void; theme:Theme; tabs: TabDef[] }) {
  const t=tk[theme];
  const [uploadOpen, setUploadOpen] = useState(false);

  const mainTabs = tabs.filter(tb => !isUploadOrAdmin(tb));
  const uploadTabs = tabs.filter(tb => isUploadOrAdmin(tb));
  const activeInUpload = uploadTabs.some(tb => tb.id === activeTab);

  // Bagi rata jadi 2 baris — kolom dihitung dari setengah jumlah tab (dibulatkan ke atas)
  const cols = Math.max(1, Math.ceil(mainTabs.length / 1));

  return (
    <>
      <nav style={{
        position:'fixed',bottom:8,left:0,right:0,zIndex:9999,
        background:t.bottombarbg,backdropFilter:'blur(16px)',borderTop:`1px solid ${t.border}`,
        display:'flex',alignItems:'stretch',
        paddingBottom:'env(safe-area-inset-bottom,0px)',
      }}>
        <div style={{
          flex:1, display:'grid',
          gridTemplateColumns:`repeat(${cols}, minmax(0,1fr))`,
          gridAutoFlow:'row',
        }}>
          {mainTabs.map(({id,shortLabel,Icon}) => {
            const active=activeTab===id;
            return (
              <button
                key={id}
                onClick={()=>setActiveTab(id)}
                style={{
                  display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',
                  padding:'5px 1px',border:'none',background:'transparent',cursor:'pointer',minHeight:52,gap:1,
                  color:active?t.navActiveText:t.textMuted,position:'relative',minWidth:0,
                }}
              >
                <Icon size={14} color={active?t.navActiveText:t.textMuted}/>
                <span style={{fontSize:7,fontWeight:active?700:400,fontFamily:FONT_SANS,lineHeight:1,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',maxWidth:'100%'}}>{shortLabel}</span>
                {active&&<span style={{position:'absolute',top:0,width:14,height:2,background:t.navActiveText,borderRadius:'0 0 2px 2px'}}/>}
              </button>
            );
          })}
        </div>

        {uploadTabs.length > 0 && (
          <button
            onClick={()=>setUploadOpen(true)}
            style={{
              flexShrink:0,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',
              width:44,border:'none',borderLeft:`1px solid ${t.border}`,
              background:activeInUpload?t.navActiveBg:t.inputBg,cursor:'pointer',gap:2,
              color:activeInUpload?t.navActiveText:t.textMuted,
            }}
          >
            <Plus size={16}/>
            <span style={{fontSize:7,fontWeight:activeInUpload?700:400,fontFamily:FONT_SANS,lineHeight:1}}>Upload</span>
          </button>
        )}
      </nav>

      {uploadOpen && (
        <UploadMenuSheet tabs={uploadTabs} activeTab={activeTab} setActiveTab={setActiveTab} onClose={()=>setUploadOpen(false)} theme={theme}/>
      )}
    </>
  );
}

type FilterState = { tahun:string; bulan:string; minggu:string; area:string; type_customer:string; kategori:string; jenis:string };

const FILTER_INIT: FilterState = {
  tahun: 'all', bulan: 'all', minggu: 'all',
  area: 'all', type_customer: 'all', kategori: 'all', jenis: 'all',
};

function FilterBar({ filters, setFilters, appliedFilters, opts, onApply, onReset, loading, theme, isMobile, isTablet }: {
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  appliedFilters: FilterState;
  opts: FilterOptions;
  onApply: () => void;
  onReset: () => void;
  loading: boolean;
  theme: Theme;
  isMobile: boolean;
  isTablet: boolean;
}) {
  const t=tk[theme];
  const [filterOpen, setFilterOpen] = useState(false);

  const dirty = (Object.keys(filters) as (keyof FilterState)[]).some(
    k => filters[k] !== appliedFilters[k]
  );
  const activeCount = (Object.keys(appliedFilters) as (keyof FilterState)[]).filter(
    k => appliedFilters[k] !== 'all'
  ).length;

  const MONTHS = [{ value: 'all', label: 'Semua Bulan' }, ...['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'].map((l,i) => ({ value: String(i+1), label: l }))];
  const WEEKS=[{value:'all',label:'Semua Minggu'},...Array.from({length:52},(_,i)=>({value:String(i+1),label:`W${i+1}`}))];
  const YEARS=[{value:'all',label:'Semua Tahun'},...opts.years.map(y=>({value:String(y),label:String(y)}))];
  const TYPES=[{value:'all',label:'Semua Tipe'},...opts.typeCustomers.map(a=>({value:a,label:a}))];
  const KATS=[{value:'all',label:'Semua Kategori'},...opts.kategoris.map(a=>({value:a,label:a}))];
  const JENS=[{value:'all', label:'Semua Jenis'},...opts.jenis.map(a=>({value:a, label:a}))];

  // Kumpulan select filter dipakai bareng di layout desktop (row scroll) maupun layout mobile/tablet (grid collapsible).
  const selectDefs = [
    { key: 'tahun',         value: filters.tahun,         onChange: (v:string)=>setFilters(f=>({...f,tahun:v})),         options: YEARS, minWidth: 86  },
    { key: 'bulan',         value: filters.bulan,         onChange: (v:string)=>setFilters(f=>({...f,bulan:v})),         options: MONTHS, minWidth: 78 },
    { key: 'minggu',        value: filters.minggu,        onChange: (v:string)=>setFilters(f=>({...f,minggu:v})),        options: WEEKS, minWidth: 70  },
    { key: 'type_customer', value: filters.type_customer, onChange: (v:string)=>setFilters(f=>({...f,type_customer:v})), options: TYPES, minWidth: 90  },
    { key: 'kategori',      value: filters.kategori,      onChange: (v:string)=>setFilters(f=>({...f,kategori:v})),      options: KATS, minWidth: 110 },
    { key: 'jenis',         value: filters.jenis,         onChange: (v:string)=>setFilters(f=>({...f,jenis:v})),         options: JENS, minWidth: 90  },
  ];

  const actionButtons = (
    <>
      {loading&&<Spinner size={11} color="#818cf8"/>}
      {dirty&&(
        <span style={{fontSize:9,fontFamily:FONT_MONO,color:'#f59e0b',background:'rgba(245,158,11,0.1)',border:'1px solid rgba(245,158,11,0.25)',borderRadius:4,padding:'1px 6px',flexShrink:0,whiteSpace:'nowrap'}}>
          belum diterapkan
        </span>
      )}
      {(dirty || activeCount>0) && (
        <button onClick={onReset} style={{height:isMobile||isTablet?26:22,padding:'0 8px',borderRadius:5,fontSize:10,fontFamily:FONT_MONO,background:'transparent',border:`1px solid ${t.borderInput}`,color:t.textMuted,cursor:'pointer',flexShrink:0}}>Reset</button>
      )}
      <button
        onClick={onApply}
        disabled={loading}
        style={{
          height:isMobile||isTablet?26:22,padding:'0 12px',borderRadius:5,fontSize:10,fontWeight:700,fontFamily:FONT_MONO,
          background: dirty ? '#f59e0b' : '#6366f1',
          border:'none',color:'#fff',cursor:loading?'not-allowed':'pointer',
          opacity:loading?0.5:1,flexShrink:0,
          boxShadow: dirty ? '0 1px 6px rgba(245,158,11,0.4)' : '0 1px 6px rgba(99,102,241,0.35)',
          transition:'background 0.15s, box-shadow 0.15s',
        }}
      >
        Terapkan
      </button>
    </>
  );

  // Mobile & tablet: header "Filter" bisa diklik untuk expand/collapse
  // (pola sama seperti toolbar di StockLevelPabrikTab), grid select cuma dirender saat terbuka biar hemat tempat di layar kecil.
  if (isMobile || isTablet) {
    return (
      <div style={{flexShrink:0,background:t.filterbg,borderBottom:`4px solid ${t.border}`}}>
        <div
          onClick={()=>setFilterOpen(o=>!o)}
          style={{display:'flex',alignItems:'center',gap:8,padding:isMobile?'9px 10px':'9px 14px',cursor:'pointer'}}
        >
          <Filter size={12} color={t.textMuted}/>
          <span style={{fontSize:11,color:t.text,fontFamily:FONT_MONO,fontWeight:600,flex:1}}>Filter</span>
          {activeCount>0 && (
            <span style={{fontSize:9,fontWeight:700,fontFamily:FONT_MONO,color:'#818cf8',background:'rgba(99,102,241,0.12)',border:'1px solid rgba(99,102,241,0.25)',borderRadius:10,padding:'1px 7px',flexShrink:0}}>
              {activeCount}
            </span>
          )}
          {dirty && !filterOpen && (
            <span style={{fontSize:9,fontFamily:FONT_MONO,color:'#f59e0b',background:'rgba(245,158,11,0.1)',border:'1px solid rgba(245,158,11,0.25)',borderRadius:4,padding:'1px 6px',flexShrink:0,whiteSpace:'nowrap'}}>
              belum diterapkan
            </span>
          )}
          {loading&&<Spinner size={11} color="#818cf8"/>}
          {filterOpen ? <ChevronUp size={13} color={t.textMuted}/> : <ChevronDown size={13} color={t.textMuted}/>}
        </div>

        {filterOpen && (
          <div style={{padding:isMobile?'0 10px 10px':'0 14px 10px'}}>
            <div style={{
              display:'grid',
              gridTemplateColumns: isMobile ? 'repeat(2, minmax(0,1fr))' : 'repeat(3, minmax(0,1fr))',
              gap:6,
            }}>
              {selectDefs.map(s => (
                <Sel key={s.key} value={s.value} onChange={s.onChange} options={s.options} theme={theme} style={{width:'100%',minWidth:0}}/>
              ))}
            </div>
            <div style={{display:'flex',alignItems:'center',gap:6,marginTop:8,flexWrap:'wrap'}}>
              {actionButtons}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Desktop: satu baris, selalu terbuka, scroll horizontal kalau kepanjangan.
  return (
    <div style={{flexShrink:0,background:t.filterbg,borderBottom:`1px solid ${t.border}`}}>
      <div style={{display:'flex',alignItems:'center',padding:'0 14px',height:36,gap:5,overflowX:'auto',scrollbarWidth:'none'}}>
        {selectDefs.map(s => (
          <Sel key={s.key} value={s.value} onChange={s.onChange} options={s.options} theme={theme} style={{minWidth:s.minWidth}}/>
        ))}
        <div style={{width:1,height:12,background:t.border,flexShrink:0,margin:'0 1px'}}/>
        <div style={{flex:1}}/>
        {actionButtons}
      </div>
    </div>
  );
}

function SessionGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const [dots, setDots] = useState(0);

  useEffect(() => { const iv = setInterval(() => setDots(d => (d + 1) % 4), 500); return () => clearInterval(iv); }, []);
  useEffect(() => { if (!loading && !user) window.location.href = '/login?from=' + encodeURIComponent(window.location.pathname); }, [user, loading]);

  if (loading || !user) return (
    <div style={{ minHeight: '100vh', background: '#07090e', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', fontFamily: 'IBM Plex Mono, monospace' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap');
        @keyframes sgPulse { 0%,100%{opacity:0.7;transform:scale(1)} 50%{opacity:1;transform:scale(1.06)} }
        @keyframes sgRing  { to{transform:rotate(360deg)} }
        @keyframes sgFadeUp{ from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
        @keyframes sgBar   { 0%{width:0%} 40%{width:60%} 70%{width:82%} 100%{width:96%} }
      `}</style>
      <div style={{ animation: 'sgFadeUp 0.5s ease both', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
        <div style={{ position: 'relative', width: 64, height: 64 }}>
          <svg style={{ position: 'absolute', inset: 0, animation: 'sgRing 1.4s linear infinite' }} width="64" height="64" viewBox="0 0 64 64" fill="none">
            <circle cx="32" cy="32" r="28" stroke="rgba(151, 6, 6, 0.15)" strokeWidth="2.5"/>
            <path d="M32 4 a28 28 0 0 1 24.2 14" stroke="#970617" strokeWidth="2.5" strokeLinecap="round"/>
          </svg>
          <div style={{ position: 'absolute', inset: 10, borderRadius: 12, background: 'rgba(28,151,6,0.12)', border: '1px solid rgba(28,151,6,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'sgPulse 2s ease-in-out infinite' }}>
            <img src="/logo-s3.jpeg" alt="S3" style={{ width: 28, height: 28, objectFit: 'contain' }}/>
          </div>
        </div>
        <div style={{ textAlign: 'center', animation: 'sgFadeUp 0.5s 0.1s ease both', opacity: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'rgba(255,255,255,0.9)', letterSpacing: '-0.03em', lineHeight: 1 }}>SSS</div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.22)', letterSpacing: '0.22em', textTransform: 'uppercase', marginTop: 4 }}>Dashboard</div>
        </div>
        <div style={{ animation: 'sgFadeUp 0.5s 0.2s ease both', opacity: 0, width: 160 }}>
          <div style={{ height: 2, borderRadius: 2, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
            <div style={{ height: '100%', background: 'linear-gradient(90deg, #979206, #4a4ade)', borderRadius: 2, animation: 'sgBar 2.5s cubic-bezier(0.4,0,0.2,1) forwards' }}/>
          </div>
        </div>
        <div style={{ animation: 'sgFadeUp 0.5s 0.3s ease both', opacity: 0, fontSize: 10, color: 'rgba(255,255,255,0.22)', letterSpacing: '0.06em' }}>
          Memverifikasi sesi{'.' .repeat(dots)}
        </div>
      </div>
    </div>
  );
  return <>{children}</>;
}

const DATA_TABS: TabId[] = ['overview','penjualan','so','outstanding'];

function DashboardInner() {
  const [theme,setTheme]=useState<Theme>('dark');
  const [tab,setTab]=useState<TabId>('overview');
  const [collapsed,setCollapsed]=useState(false);
  const {isMobile,isTablet}=useBreakpoint();
  const {user}=useAuth();

  const [filters,setFilters]=useState<FilterState>(FILTER_INIT);
  const [appliedFilters,setAppliedFilters]=useState<FilterState>(FILTER_INIT);

  const [opts,setOpts]=useState<FilterOptions>({years:[],months:[],areas:[],typeCustomers:[],kategoris:[],keterangans:[], jenis:[]});
  const [data,setData]=useState<DashboardData>(EMPTY);
  const [loading,setLoading]=useState(false);
  const [availH,setAvailH]=useState(600);
  const mainRef=useRef<HTMLDivElement>(null);

  useEffect(()=>{ try { const s=localStorage.getItem('so-theme') as Theme; if(s==='dark'||s==='light')setTheme(s); } catch{} },[]);
  const applyTheme=(v:Theme)=>{ setTheme(v); try { localStorage.setItem('so-theme',v); } catch{} };

  useEffect(()=>{ if(isTablet) setCollapsed(true); },[isTablet]);

  useEffect(()=>{
    const m=()=>{ if(mainRef.current) setAvailH(mainRef.current.clientHeight); };
    m();
    const ro=new ResizeObserver(m);
    if(mainRef.current) ro.observe(mainRef.current);
    return ()=>ro.disconnect();
  },[]);

  useEffect(()=>{
    apiJson('/api/sales/filters').then(j=>{ if(j.success) setOpts(j.data); }).catch(()=>{});
  },[]);

  const doApply=useCallback(async()=>{
    setLoading(true);
    try {
      const p=new URLSearchParams();
      if(filters.tahun!=='all') p.set('tahun',filters.tahun);
      if(filters.bulan!=='all') p.set('bulan',filters.bulan);
      if(filters.minggu!=='all') p.set('minggu',filters.minggu);
      if(filters.area!=='all') p.set('area',filters.area);
      if(filters.type_customer!=='all') p.set('type_customer',filters.type_customer);
      if(filters.kategori!=='all') p.set('kategori',filters.kategori);
      if(filters.jenis!=='all') p.set('jenis', filters.jenis);
      const r=await apiJson(`/api/sales?${p}`);
      if(r.success) {
        setData(r.data);
        setAppliedFilters({ ...filters });
      }
    } catch(e){ console.error(e); }
    finally { setLoading(false); }
  },[filters]);

  const doReset=()=>{
    setFilters(FILTER_INIT);
    setAppliedFilters(FILTER_INIT);
    setData(EMPTY);
  };

  const sideW=isMobile?0:collapsed?52:210;
  const pad=isMobile?10:12;
  const userRole = user?.role || 'user';
  const allowedMenus = user?.allowedMenus ?? null; // null = akses penuh sesuai role
  const t=tk[theme];
  const showFilter=DATA_TABS.includes(tab);

  const filtersForExport = Object.fromEntries(Object.entries(appliedFilters));

  // Daftar tab yang benar-benar boleh diakses user ini:
  // 1) role harus termasuk di tab.roles
  // 2) root selalu full access
  // 3) kalau allowedMenus null -> full access sesuai role
  // 4) kalau allowedMenus array -> hanya menu yang ada di dalamnya
  const visibleTabs = useMemo(() => {
    return ALL_TABS.filter(tabDef => {
      if (!tabDef.roles.includes(userRole as any)) return false;
      if (userRole === 'root') return true;
      if (allowedMenus === null) return true;
      return allowedMenus.includes(tabDef.id);
    });
  }, [userRole, allowedMenus]);

  // Kalau tab aktif ternyata tidak lagi ada di visibleTabs (misal admin baru login
  // dan menu default 'overview' dicabut), pindah ke tab pertama yang boleh diakses.
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some(vt => vt.id === tab)) {
      setTab(visibleTabs[0].id);
    }
  }, [visibleTabs, tab]);

  const renderTab=()=>{
    // Guard tambahan: kalau user coba akses tab yang tidak ada di visibleTabs
    // (misal lewat state lama), jangan render apa-apa.
    if (!visibleTabs.some(vt => vt.id === tab)) return null;

    switch(tab){
      case 'penjualan':          return <PenjualanTab data={data} theme={theme}/>;
      case 'so':                 return <SalesOrderTab data={data} theme={theme} tahun={appliedFilters.tahun}/>;
      case 'outstanding':        return <OutstandingTab data={data} theme={theme} tahun={appliedFilters.tahun} />;
      case 'outs_po_kertas':     return <OutstandingPoKertasTab theme={theme}/>;
      case 'lhkp':               return <LhkpTab theme={theme}/>;
      case 'kertas':             return <KertasTab theme={theme}/>;
      case 'Plan':               return <PlanTab theme={theme}/>;
      case 'WIP':                return <WipTab theme={theme}/>;
      case 'StockLevel':         return <StockLevelPabrikTab theme={theme}/>;
      case 'msmr':               return <MsmrTab theme={theme}/>;
      case 'lhkp_upload':        return userRole!=='user'?<UploadLhkpTab theme={theme}/>:null;
      case 'upload':             return userRole!=='user'?<UploadTabComp theme={theme}/>:null;
      case 'kertas_upload':      return userRole!=='user'?<UploadKertasTab theme={theme}/>:null;
      case 'Plan_upload':        return userRole!=='user'?<UploadPlanTab theme={theme}/>:null;
      case 'users':              return userRole==='root'?<UserManagement theme={theme}/>:null;
      case 'produk_upload':      return userRole!=='user'?<UploadProdukTab theme={theme}/>:null;
      case 'upload_stock':       return userRole!=='user'?<UploadStockLevelTab theme={theme}/>:null;
      case 'master_produk':      return userRole!=='user'?<MasterProdukTab theme={theme}/>:null
      case 'upload_wip':         return userRole!=='user'?<UploadWipTab theme={theme}/>:null;
      case 'po_kertas_upload':   return userRole!=='user'?<UploadPoKertasTab theme={theme}/>:null;
      
      default:                   return <OverviewTab data={data} theme={theme} availH={availH}/>;
    }
  };

  return (
    <div style={{width:'100%',background:t.pagebg,fontFamily:FONT_SANS,height:'100vh',display:'flex',position:'relative',overflow:'hidden'}}>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes slideUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
        html,body{margin:0;padding:0;height:100%}
        body{overflow:hidden}
        *,*::before,*::after{box-sizing:border-box}
        ::-webkit-scrollbar{width:3px;height:3px}
        ::-webkit-scrollbar-track{background:transparent}
        ::-webkit-scrollbar-thumb{background:rgba(99,102,241,0.22);border-radius:2px}
        ::-webkit-scrollbar-thumb:hover{background:rgba(99,102,241,0.38)}
        button{-webkit-tap-highlight-color:transparent}
        select:focus{outline:2px solid rgba(99,102,241,0.4);outline-offset:1px}
      `}</style>

      {!isMobile && (
        <Sidebar
          activeTab={tab} setActiveTab={setTab}
          collapsed={collapsed} setCollapsed={setCollapsed}
          theme={theme} setTheme={applyTheme}
          tabs={visibleTabs}
        />
      )}

      <div style={{marginLeft:sideW,display:'flex',flexDirection:'column',height:'100vh',flex:1,transition:isMobile?'none':'margin-left 0.2s cubic-bezier(.4,0,.2,1)',overflow:'hidden',minWidth:0}}>
        {isMobile && <MobileHeader theme={theme} setTheme={applyTheme}/>}

        {showFilter && (
          <FilterBar
            filters={filters}
            setFilters={setFilters}
            appliedFilters={appliedFilters}
            opts={opts}
            onApply={doApply}
            onReset={doReset}
            loading={loading}
            theme={theme}
            isMobile={isMobile}
            isTablet={isTablet}
          />
        )}

        <main ref={mainRef} style={{
          flex:1, minHeight:0, padding:pad,
          paddingBottom:isMobile?`calc(50px + env(safe-area-inset-bottom,0px) + ${pad}px)`:`${pad}px`,
          background:t.contentBg,
          overflow:tab==='overview'&&!isMobile?'hidden':'auto',
        }}>
          {renderTab()}
        </main>
      </div>

      {isMobile && (
        <MobileBottomNav activeTab={tab} setActiveTab={setTab} theme={theme} tabs={visibleTabs}/>
      )}
    </div>
  );
}

export default function Dashboard() {
  return (
    <AuthProvider>
      <SessionGuard>
        <DashboardInner/>
      </SessionGuard>
    </AuthProvider>
  );
}