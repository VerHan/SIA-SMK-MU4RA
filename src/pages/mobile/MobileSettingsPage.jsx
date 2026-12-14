/* ============================================================
   MobileSettingsPage.jsx — Pengaturan Perangkat & Akun
   Every row is wired to a real action; zero dummy controls.
   ============================================================ */

import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../hooks/useSettings';
import { useNavigate } from 'react-router-dom';
import { getGeofenceSettings } from '../../services/api';

export default function MobileSettingsPage() {
  const { user } = useAuth();
  const { settings, syncGeofenceFromServer } = useSettings();
  const navigate = useNavigate();
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState('');

  const handleSyncGeofence = async () => {
    setSyncing(true);
    setSyncFeedback('');
    try {
      const res = await getGeofenceSettings();
      if (res?.success && res.data) {
        syncGeofenceFromServer(res.data);
        setSyncFeedback(`Area sekolah diperbarui (radius ${res.data.radiusMeters} m).`);
      } else {
        setSyncFeedback('Gagal menyinkronkan area sekolah dari server.');
      }
    } catch {
      setSyncFeedback('Gagal terhubung ke server.');
    } finally {
      setSyncing(false);
    }
  };

  const rows = [
    {
      key: 'password',
      label: 'Keamanan & Kata Sandi',
      sublabel: 'Ubah password masuk akun Anda',
      onClick: () => navigate('/app/profil', { state: { openPasswordModal: true } }),
    },
    {
      key: 'notif',
      label: 'Notifikasi',
      sublabel: 'Lihat dan kelola pemberitahuan presensi',
      onClick: () => navigate('/app/notif'),
    },
    {
      key: 'geofence',
      label: syncing ? 'Menyinkronkan Titik Sekolah...' : 'Sinkronkan Area Geofence',
      sublabel: `Radius aktif saat ini: ${settings?.geofence?.radiusMeters ?? 250} m`,
      onClick: handleSyncGeofence,
      disabled: syncing,
    },
  ];

  return (
    <div style={{ padding: '20px 16px 32px', maxWidth: '640px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em', margin: '0 0 16px' }}>
        Pengaturan
      </h1>

      {syncFeedback && (
        <div
          role="status"
          style={{
            padding: '11px 14px',
            borderRadius: '10px',
            marginBottom: '14px',
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            fontSize: '13px',
            color: '#1E40AF',
          }}
        >
          {syncFeedback}
        </div>
      )}

      {/* Functional Settings Rows */}
      <section className="sia-client-surface" style={{ overflow: 'hidden', marginBottom: '20px' }}>
        {rows.map((item, idx) => (
          <button
            key={item.key}
            type="button"
            disabled={item.disabled}
            onClick={item.onClick}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%',
              minHeight: '62px',
              padding: '14px 18px',
              background: 'transparent',
              border: 'none',
              borderBottom: idx < rows.length - 1 ? '1px solid #EEF1F5' : 'none',
              cursor: item.disabled ? 'wait' : 'pointer',
              textAlign: 'left',
              transition: 'background-color 150ms ease',
            }}
            onMouseEnter={(e) => { if (!item.disabled) e.currentTarget.style.backgroundColor = '#F8FAFC'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#0F172A' }}>{item.label}</div>
              <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                {item.sublabel}
              </div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        ))}
      </section>

      {/* Account Session Info (Clean read-only table) */}
      <h2 style={{ fontSize: '13.5px', fontWeight: 600, color: '#334155', margin: '0 0 10px 2px' }}>
        Informasi Sesi Aktif
      </h2>
      <section className="sia-client-surface" style={{ padding: '4px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #EEF1F5', fontSize: '13.5px', gap: '12px' }}>
          <span style={{ color: '#64748B' }}>Nama</span>
          <span style={{ color: '#0F172A', fontWeight: 600, textAlign: 'right' }}>{user?.name || '-'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #EEF1F5', fontSize: '13.5px', gap: '12px' }}>
          <span style={{ color: '#64748B' }}>Username</span>
          <span style={{ color: '#0F172A', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{user?.username || '-'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', fontSize: '13.5px', gap: '12px' }}>
          <span style={{ color: '#64748B' }}>Sekolah</span>
          <span style={{ color: '#0F172A', textAlign: 'right' }}>SMK Muhammadiyah 04 Bangsri</span>
        </div>
      </section>
    </div>
  );
}
