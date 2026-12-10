'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { List, Trash2, Edit } from 'lucide-react'; 
import { Theme, tk, FONT_MONO, Tokens } from '@/lib/theme';
import { apiJson } from '@/lib/apiFetch';

// Types
interface Props { theme: Theme; }
type MsgState = { type: 'ok' | 'err'; text: string } | null;

interface ProductRow {
  id: string; nama_brand: string; kode_brand: string; kategori: string | null; kode_pabrik: string;
  pabrik: string | null; batang_per_bks: number | null; bks_per_slop: number | null; slop_per_bal: number | null;
  bal_per_dos: number | null; keterangan: string | null; jenis: string; up: number | null; kertas: string | null;
  gsm: number | null; l: number | null; p: number | null; kg_per_rim: number | null; qty_pcs: number | null;
  qty_lembar: number | null; qty_rim: number | null; qty_ton: number | null;
}

// MAIN EXPORT COMPONENT
export default function MasterProdukTab({ theme }: Props) {
  const t = tk[theme];

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<MsgState>(null);
  const [delTarget, setDelTarget] = useState<ProductRow | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<ProductRow>>({});

  useEffect(() => {
    apiJson('/api/produk').then(r => {
      if (r.success) setProducts(r.data ?? []);
      else setMsg({ type: 'err', text: r.error || 'Gagal' });
      setLoading(false);
    }).catch(() => { setMsg({ type: 'err', text: 'Koneksi gagal' }); setLoading(false); });
  }, []);

  const handleDeleteProduct = async () => {
    if (!delTarget) return;
    const r = await apiJson(`/api/produk?id=${delTarget.id}`, { method: 'DELETE' });
    if (r.success) {
      setProducts(prev => prev.filter(p => p.id !== delTarget.id));
      setMsg({ type: 'ok', text: 'Dihapus' });
    } else { setMsg({ type: 'err', text: r.error || 'Gagal hapus' }); }
    setDelTarget(null);
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    const payload = { ...editForm, id: editingId };
    const r = await apiJson('/api/produk', { method: 'PUT', body: JSON.stringify(payload) });
    if (r.success) {
      setProducts(prev => prev.map(p => p.id === editingId ? { ...p, ...editForm } as ProductRow : p));
      setMsg({ type: 'ok', text: 'Tersimpan' });
      setEditingId(null);
    } else { setMsg({ type: 'err', text: r.error || 'Gagal simpan' }); }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return products.filter(p => (p.nama_brand||'').toLowerCase().includes(q) || (p.kode_pabrik||'').toLowerCase().includes(q));
  }, [search, products]);

  const thS: React.CSSProperties = { padding: '8px 12px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: t.textSub, border: `1px solid ${t.border}`, fontFamily: FONT_MONO, background: t.tableHead, whiteSpace: 'nowrap' };
  const tdStr: React.CSSProperties = { padding: '7px 10px', color: t.text, fontFamily: FONT_MONO, fontSize: 11, border: `1px solid ${t.border}`, whiteSpace: 'nowrap' };

  // Konfigurasi Lebar & Posisi Kiri untuk 3 kolom pertama
  const STICKY = {
    brand:     { left: 0,   width: 180 }, 
    kodeBrand: { left: 180, width: 120 }, 
    pabrik:    { left: 300, width: 60 }, 
  };

  const getStickyTh = (key: keyof typeof STICKY, isLast = false): React.CSSProperties => ({
    position: 'sticky',
    top: 0,
    left: STICKY[key].left,
    minWidth: STICKY[key].width,
    maxWidth: STICKY[key].width,
    zIndex: 2, 
    background: t.tableHead,
    borderRight: isLast ? `2px solid ${t.borderInput}` : `1px solid ${t.border}`,
  });

  const getStickyTd = (key: keyof typeof STICKY, bg: string, isLast = false): React.CSSProperties => ({
    position: 'sticky',
    left: STICKY[key].left,
    minWidth: STICKY[key].width,
    maxWidth: STICKY[key].width,
    zIndex: 1,
    borderRight: isLast ? `2px solid ${t.borderInput}` : `1px solid ${t.border}`,
    background: bg,
    '--sticky-bg': bg,
  } as React.CSSProperties);

  // Helper untuk input standar di Modal Edit
  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '8px 10px', fontSize: 12, fontFamily: FONT_MONO, 
    borderRadius: 6, border: `1px solid ${t.borderInput}`, 
    background: t.inputBg, color: t.text, outline: 'none'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {msg && (
        <div style={{ padding: 12, borderRadius: 8, background: msg.type === 'ok' ? '#dcfce7' : '#fee2e2', color: msg.type === 'ok' ? '#166534' : '#991b1b', fontSize: 12, fontWeight: 600 }}>
          {msg.text}
        </div>
      )}

      <div style={{ background: t.cardbg, border: `1px solid ${t.border}`, borderRadius: 10, overflow: 'hidden' }}>
        
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${t.border}`, display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 24, height: 24, borderRadius: 7, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <List size={12} color={t.text} />
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: t.text }}>Master Produk</div>
          <input type="text" placeholder="Cari..." value={search} onChange={e => setSearch(e.target.value)} style={{ marginLeft: 'auto', padding: '4px 8px', fontSize: 11, fontFamily: FONT_MONO, borderRadius: 6, border: `1px solid ${t.borderInput}`, background: t.inputBg, color: t.text, outline: 'none' }} />
        </div>

        <div style={{ overflowX: 'auto', minHeight: 300 }}>
          {loading ? <div style={{ padding: 30, textAlign: 'center', fontSize: 11, fontFamily: FONT_MONO, color: t.text }}>Memuat...</div> : (
            <table style={{ minWidth: 1000, width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...thS, ...getStickyTh('brand'), color: t.text }}>Brand</th>
                  <th style={{ ...thS, ...getStickyTh('kodeBrand'), color: t.text }}>Kode Brand</th>
                  <th style={{ ...thS, ...getStickyTh('pabrik', true), color: t.text }}>Pabrik</th>
                  
                  <th style={{ ...thS, color: t.text}}>Jenis</th>
                  <th style={{ ...thS, color: t.text}}>Up</th>
                  <th style={{ ...thS, color: t.text}}>Batang per bks</th>
                  <th style={{ ...thS, color: t.text}}>Bungkus per slop</th>
                  <th style={{ ...thS, color: t.text}}>Slop per bal</th>
                  <th style={{ ...thS, color: t.text}}>Bal per dos</th>
                  <th style={{ ...thS, color: t.text}}>Kertas</th>
                  <th style={{ ...thS, color: t.text}}>GSM</th>
                  <th style={{ ...thS, color: t.text}}>Lebar</th>
                  <th style={{ ...thS, color: t.text}}>Panjang</th>
                  <th style={{ ...thS, color: t.text}}>KG/Ream</th>
                  <th style={{ ...thS, color: t.text}}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => {
                  const rowBg = i % 2 === 1 ? t.tableAlt : t.cardbg;

                  return (
                    <tr key={r.id} style={{ background: rowBg }}>
                      <td style={{ ...tdStr, ...getStickyTd('brand', rowBg) }}>{r.nama_brand || '-'}</td>
                      <td style={{ ...tdStr, ...getStickyTd('kodeBrand', rowBg) }}>{r.kode_brand || '-'}</td>
                      <td style={{ ...tdStr, ...getStickyTd('pabrik', rowBg, true) }}>{r.kode_pabrik || r.kode_pabrik}</td>
                      
                      <td style={tdStr}>{r.jenis || '-'}</td>
                      <td style={tdStr}>{r.up || '-'}</td>
                      <td style={tdStr}>{r.batang_per_bks || '-'}</td>
                      <td style={tdStr}>{r.bks_per_slop || '-'}</td>
                      <td style={tdStr}>{r.slop_per_bal || '-'}</td>
                      <td style={tdStr}>{r.bal_per_dos || '-'}</td>
                      <td style={tdStr}>{r.kertas || '-'}</td>
                      <td style={tdStr}>{r.gsm || '-'} gr</td>
                      <td style={tdStr}>{r.l || '-'} cm</td>
                      <td style={tdStr}>{r.p || '-'} cm</td>
                      <td style={tdStr}>{r.kg_per_rim || '-'} Kg</td>
                      <td style={{ ...tdStr, textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                          <button 
                            onClick={() => { setEditingId(r.id); setEditForm(r); }} 
                            style={{ width: 22, height: 22, borderRadius: 5, background: t.inputBg, border: `1px solid ${t.borderInput}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                          >
                            <Edit size={10} color={t.text} />
                          </button>
                          
                          <button 
                            onClick={() => setDelTarget(r)} 
                            style={{ width: 22, height: 22, borderRadius: 5, background: t.negBg, border: `1px solid ${t.negBorder}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                          >
                            <Trash2 size={10} color={t.negText} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {delTarget && (
          <div onClick={() => setDelTarget(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: t.cardbg, border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, maxWidth: 400, width: '100%' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: t.text, marginBottom: 10 }}>Hapus Produk</div>
              <div style={{ fontSize: 12, color: t.textSub, marginBottom: 20 }}>Yakin hapus <strong>{delTarget.nama_brand}</strong>?</div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button onClick={() => setDelTarget(null)} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, background: t.inputBg, border: `1px solid ${t.borderInput}`, color: t.text, cursor: 'pointer' }}>Batal</button>
                <button onClick={handleDeleteProduct} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, background: '#dc2626', border: 'none', color: '#fff', cursor: 'pointer' }}>Hapus</button>
              </div>
            </div>
          </div>
        )}

        {editingId && (
          <div onClick={() => setEditingId(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: t.cardbg, border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, maxWidth: 600, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: t.text, marginBottom: 20 }}>Edit Produk</div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Brand</label>
                  <input style={inputStyle} value={editForm.nama_brand || ''} onChange={e => setEditForm({ ...editForm, nama_brand: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Kode Brand</label>
                  <input style={inputStyle} value={editForm.kode_brand || ''} onChange={e => setEditForm({ ...editForm, kode_brand: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Kode Pabrik</label>
                  <input style={inputStyle} value={editForm.kode_pabrik || ''} onChange={e => setEditForm({ ...editForm, kode_pabrik: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Jenis</label>
                  <input style={inputStyle} value={editForm.jenis || ''} onChange={e => setEditForm({ ...editForm, jenis: e.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>UP</label>
                  <input type="number" style={inputStyle} value={editForm.up || ''} onChange={e => setEditForm({ ...editForm, up: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Kertas</label>
                  <input style={inputStyle} value={editForm.kertas || ''} onChange={e => setEditForm({ ...editForm, kertas: e.target.value })} />
                </div>
                
                {/* Tambahan Field untuk Satuan & Kemasan */}
                <div style={{ gridColumn: '1 / -1', marginTop: '10px' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: t.text, paddingBottom: 4, borderBottom: `1px solid ${t.border}` }}>Detail</div>
                </div>
                
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Batang per Bks</label>
                  <input type="number" style={inputStyle} value={editForm.batang_per_bks || ''} onChange={e => setEditForm({ ...editForm, batang_per_bks: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Bungkus per Slop</label>
                  <input type="number" style={inputStyle} value={editForm.bks_per_slop || ''} onChange={e => setEditForm({ ...editForm, bks_per_slop: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Slop per Bal</label>
                  <input type="number" style={inputStyle} value={editForm.slop_per_bal || ''} onChange={e => setEditForm({ ...editForm, slop_per_bal: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, color: t.textSub, marginBottom: 4 }}>Bal per Dos</label>
                  <input type="number" style={inputStyle} value={editForm.bal_per_dos || ''} onChange={e => setEditForm({ ...editForm, bal_per_dos: Number(e.target.value) })} />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
                <button onClick={() => setEditingId(null)} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, background: t.inputBg, border: `1px solid ${t.borderInput}`, color: t.text, cursor: 'pointer' }}>Batal</button>
                <button onClick={handleSaveEdit} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, background: t.text, border: 'none', color: t.cardbg, cursor: 'pointer', fontWeight: 600 }}>Simpan Perubahan</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}