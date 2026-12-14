/* ============================================================
   PpdbFeeSettingsPanel.jsx — Pengaturan PPDB & Rincian Biaya
   Per Jurusan (TKR, TSM, TITL, DKV) untuk Admin Sekolah.
   Single-elevation minimalist UI, zero emojis.
   ============================================================ */

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getPPDBConfig, savePPDBConfig } from '../../services/api';
import { formatRupiah } from '../../utils/ppdbPacketPdf';
import Card from '../ui/Card';
import Button from '../ui/Button';

const MAJOR_CODES = ['TKR', 'TSM', 'TITL', 'DKV'];

const inputStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: '8px',
  border: '1px solid #CBD5E1',
  background: '#FFFFFF',
  color: '#0F172A',
  fontSize: '0.88rem',
};

const labelStyle = {
  display: 'block',
  fontSize: '0.78rem',
  fontWeight: 600,
  color: '#475569',
  marginBottom: '5px',
};

export default function PpdbFeeSettingsPanel({ onToast }) {
  const queryClient = useQueryClient();
  const [activeMajor, setActiveMajor] = useState('TKR');
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(null);
  const [newRequirement, setNewRequirement] = useState('');

  const { data: ppdbConfig, isLoading } = useQuery({
    queryKey: ['ppdb-admin-config'],
    queryFn: getPPDBConfig,
  });

  useEffect(() => {
    const cfg = ppdbConfig?.data || (ppdbConfig && !('success' in ppdbConfig) ? ppdbConfig : null);
    if (!cfg) return;
    setDraft({
      ppdbOpen: Boolean(cfg.ppdbOpen),
      ppdbYear: cfg.ppdbYear || '2026/2027',
      ppdbContactWhatsapp: cfg.ppdbContactWhatsapp || '',
      ppdbClosedMessage: cfg.ppdbClosedMessage || '',
      ppdbAcceptanceNote: cfg.ppdbAcceptanceNote || '',
      ppdbRequirements: Array.isArray(cfg.ppdbRequirements)
        ? [...cfg.ppdbRequirements]
        : [],
      ppdbFeesByMajor: JSON.parse(JSON.stringify(cfg.ppdbFeesByMajor || {})),
    });
  }, [ppdbConfig]);

  if (isLoading || !draft) {
    return (
      <Card>
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
          Memuat konfigurasi PPDB dan rincian pembiayaan...
        </div>
      </Card>
    );
  }

  const currentMajorFee = draft.ppdbFeesByMajor?.[activeMajor] || {
    majorCode: activeMajor,
    majorName: activeMajor,
    items: [],
    paymentNote: '',
  };

  const majorTotal = (currentMajorFee.items || []).reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0
  );

  const updateMajorField = (field, value) => {
    setDraft((prev) => ({
      ...prev,
      ppdbFeesByMajor: {
        ...prev.ppdbFeesByMajor,
        [activeMajor]: {
          ...prev.ppdbFeesByMajor[activeMajor],
          [field]: value,
        },
      },
    }));
  };

  const updateFeeItem = (idx, field, value) => {
    const nextItems = [...(currentMajorFee.items || [])];
    nextItems[idx] = {
      ...nextItems[idx],
      [field]: field === 'amount' ? Math.max(0, Number(String(value).replace(/[^\d]/g, '')) || 0) : value,
    };
    updateMajorField('items', nextItems);
  };

  const addFeeItem = () => {
    const nextItems = [
      ...(currentMajorFee.items || []),
      {
        id: `${activeMajor.toLowerCase()}-${Date.now()}`,
        label: '',
        amount: 0,
        note: '',
      },
    ];
    updateMajorField('items', nextItems);
  };

  const removeFeeItem = (idx) => {
    const nextItems = (currentMajorFee.items || []).filter((_, i) => i !== idx);
    updateMajorField('items', nextItems);
  };

  const addRequirement = () => {
    const cleaned = newRequirement.trim();
    if (!cleaned) return;
    setDraft((prev) => ({
      ...prev,
      ppdbRequirements: [...prev.ppdbRequirements, cleaned],
    }));
    setNewRequirement('');
  };

  const removeRequirement = (idx) => {
    setDraft((prev) => ({
      ...prev,
      ppdbRequirements: prev.ppdbRequirements.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await savePPDBConfig(draft);
    setSaving(false);

    if (res?.success) {
      queryClient.invalidateQueries({ queryKey: ['ppdb-admin-config'] });
      onToast?.({
        type: 'success',
        message: res.message || 'Pengaturan PPDB & rincian biaya jurusan berhasil disimpan.',
      });
    } else {
      onToast?.({
        type: 'error',
        message: res?.error || 'Gagal menyimpan pengaturan PPDB.',
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      {/* Bagian 1: Status Buka/Tutup & Info Umum PPDB */}
      <Card>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '16px',
            paddingBottom: '18px',
            borderBottom: '1px solid #E2E8F0',
            marginBottom: '20px',
          }}
        >
          <div>
            <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, margin: '0 0 4px' }}>
              Status Pendaftaran & Informasi Dokumen PPDB
            </h2>
            <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
              Atur buka/tutup formulir publik, teks surat penerimaan, dan syarat daftar ulang yang otomatis tercetak pada berkas PDF siswa.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setDraft((prev) => ({ ...prev, ppdbOpen: !prev.ppdbOpen }))}
            style={{
              padding: '9px 16px',
              borderRadius: '8px',
              border: draft.ppdbOpen ? '1px solid #059669' : '1px solid #DC2626',
              background: draft.ppdbOpen ? '#ECFDF5' : '#FEF2F2',
              color: draft.ppdbOpen ? '#065F46' : '#991B1B',
              fontWeight: 700,
              fontSize: '0.84rem',
              cursor: 'pointer',
            }}
          >
            {draft.ppdbOpen ? 'Status: PPDB Dibuka (Klik untuk Tutup)' : 'Status: PPDB Ditutup (Klik untuk Buka)'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '16px' }}>
          <div>
            <label style={labelStyle}>Tahun Ajaran PPDB</label>
            <input
              type="text"
              value={draft.ppdbYear}
              onChange={(e) => setDraft((prev) => ({ ...prev, ppdbYear: e.target.value }))}
              placeholder="2026/2027"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Nomor WhatsApp Panitia PPDB</label>
            <input
              type="text"
              value={draft.ppdbContactWhatsapp}
              onChange={(e) => setDraft((prev) => ({ ...prev, ppdbContactWhatsapp: e.target.value }))}
              placeholder="085225678900"
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <label style={labelStyle}>Teks Surat Keterangan Penerimaan (muncul di berkas PDF & cetak)</label>
          <textarea
            rows={3}
            value={draft.ppdbAcceptanceNote}
            onChange={(e) => setDraft((prev) => ({ ...prev, ppdbAcceptanceNote: e.target.value }))}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </div>

        {!draft.ppdbOpen && (
          <div style={{ marginBottom: '16px' }}>
            <label style={labelStyle}>Pesan Saat Formulir PPDB Ditutup</label>
            <textarea
              rows={2}
              value={draft.ppdbClosedMessage}
              onChange={(e) => setDraft((prev) => ({ ...prev, ppdbClosedMessage: e.target.value }))}
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>
        )}

        {/* Daftar Syarat Berkas Daftar Ulang */}
        <div>
          <label style={labelStyle}>Daftar Kelengkapan Berkas Daftar Ulang</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
            {draft.ppdbRequirements.map((req, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span style={{ fontSize: '0.82rem', color: '#64748B', width: '22px', fontVariantNumeric: 'tabular-nums' }}>
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={req}
                  onChange={(e) => {
                    const next = [...draft.ppdbRequirements];
                    next[idx] = e.target.value;
                    setDraft((prev) => ({ ...prev, ppdbRequirements: next }));
                  }}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => removeRequirement(idx)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #FECACA',
                    background: '#FEF2F2',
                    color: '#B91C1C',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Hapus
                </button>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={newRequirement}
              onChange={(e) => setNewRequirement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addRequirement();
                }
              }}
              placeholder="Tambah syarat baru (contoh: Fotokopi KIP jika ada)"
              style={{ ...inputStyle, flex: 1, minWidth: '220px' }}
            />
            <Button type="button" variant="outline" size="sm" onClick={addRequirement}>
              + Tambah Syarat
            </Button>
          </div>
        </div>
      </Card>

      {/* Bagian 2: Rincian Pembiayaan Per Jurusan */}
      <Card>
        <div style={{ marginBottom: '18px' }}>
          <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, margin: '0 0 4px' }}>
            Rincian Pembiayaan Per Program Keahlian
          </h2>
          <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
            Setiap jurusan dapat memiliki rincian komponen biaya yang berbeda. Perubahan langsung berlaku di formulir publik dan berkas PDF pendaftar.
          </p>
        </div>

        {/* Selector Jurusan */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
          {MAJOR_CODES.map((code) => {
            const isSelected = activeMajor === code;
            const total = (draft.ppdbFeesByMajor?.[code]?.items || []).reduce(
              (s, i) => s + (Number(i.amount) || 0),
              0
            );
            return (
              <button
                key={code}
                type="button"
                onClick={() => setActiveMajor(code)}
                style={{
                  padding: '10px 16px',
                  borderRadius: '10px',
                  border: isSelected ? '1.5px solid #1D4ED8' : '1px solid #CBD5E1',
                  background: isSelected ? '#EFF6FF' : '#FFFFFF',
                  color: isSelected ? '#1D4ED8' : '#334155',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: '0.84rem', fontWeight: 800 }}>{code}</div>
                <div style={{ fontSize: '0.76rem', color: isSelected ? '#1E40AF' : '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                  {formatRupiah(total)}
                </div>
              </button>
            );
          })}
        </div>

        {/* Nama Lengkap Jurusan */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '18px' }}>
          <div>
            <label style={labelStyle}>Nama Program Keahlian ({activeMajor})</label>
            <input
              type="text"
              value={currentMajorFee.majorName || ''}
              onChange={(e) => updateMajorField('majorName', e.target.value)}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Catatan Pembayaran (muncul di bawah tabel)</label>
            <input
              type="text"
              value={currentMajorFee.paymentNote || ''}
              onChange={(e) => updateMajorField('paymentNote', e.target.value)}
              placeholder="Contoh: Dapat diangsur 2x saat daftar ulang"
              style={inputStyle}
            />
          </div>
        </div>

        {/* Tabel Item Biaya */}
        <div style={{ overflowX: 'auto', border: '1px solid #E2E8F0', borderRadius: '10px', marginBottom: '14px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                <th style={{ padding: '10px 12px', color: '#475569', fontWeight: 700 }}>Komponen Biaya</th>
                <th style={{ padding: '10px 12px', color: '#475569', fontWeight: 700, width: '180px' }}>Nominal (Rp)</th>
                <th style={{ padding: '10px 12px', color: '#475569', fontWeight: 700 }}>Keterangan Singkat</th>
                <th style={{ padding: '10px 12px', color: '#475569', fontWeight: 700, width: '80px', textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {(currentMajorFee.items || []).map((item, idx) => (
                <tr key={item.id || idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '8px 10px' }}>
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => updateFeeItem(idx, 'label', e.target.value)}
                      placeholder="Nama komponen biaya"
                      style={inputStyle}
                    />
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      value={item.amount}
                      onChange={(e) => updateFeeItem(idx, 'amount', e.target.value)}
                      style={{ ...inputStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                    />
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <input
                      type="text"
                      value={item.note || ''}
                      onChange={(e) => updateFeeItem(idx, 'note', e.target.value)}
                      placeholder="Opsional (mis. 4 stel seragam)"
                      style={inputStyle}
                    />
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => removeFeeItem(idx)}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '8px',
                        border: '1px solid #FECACA',
                        background: '#FEF2F2',
                        color: '#B91C1C',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
              <tr style={{ background: '#EFF6FF', borderTop: '1px solid #BFDBFE' }}>
                <td style={{ padding: '12px', fontWeight: 800, color: '#0F254A' }}>
                  Total Estimasi Jurusan {activeMajor}
                </td>
                <td
                  style={{
                    padding: '12px',
                    textAlign: 'right',
                    fontWeight: 800,
                    color: '#1D4ED8',
                    fontSize: '0.95rem',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatRupiah(majorTotal)}
                </td>
                <td colSpan={2} style={{ padding: '12px', textAlign: 'right' }}>
                  <Button type="button" variant="outline" size="xs" onClick={addFeeItem}>
                    + Tambah Baris Biaya
                  </Button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', paddingTop: '8px' }}>
          <Button type="button" onClick={handleSave} loading={saving}>
            Simpan Pengaturan PPDB & Biaya
          </Button>
        </div>
      </Card>
    </div>
  );
}
