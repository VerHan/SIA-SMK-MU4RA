/* ============================================================
   FeatureGrid.jsx — Icon Grid Fitur Utama Mobile (Unified Multi-Role)
   Menggabungkan seluruh fitur dari role aktif guru di satu beranda.
   ============================================================ */

import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';

const ALL_FEATURES = [
  {
    key: 'absen-gps',
    label: 'Absen GPS',
    path: '/app/absen-gps',
    roles: ['guru', 'staff', 'kepsek'],
    color: '#3B82F6',
  },
  {
    key: 'monitoring-kelas',
    label: 'Pengawas Kelas',
    path: '/app/monitoring-kelas',
    roles: ['guru', 'staff', 'kepsek', 'admin'],
    capability: 'canSuperviseClasses',
    color: '#D97706',
  },
  {
    key: 'absen-piket',
    label: 'Absen Piket',
    path: '/app/absen-piket',
    roles: ['guru', 'admin', 'staff', 'kepsek'],
    capability: 'canInputPiket',
    color: '#0284C7',
  },
  {
    key: 'wali-kelas',
    label: 'Wali Kelas',
    path: '/app/wali-kelas',
    roles: ['guru', 'admin', 'staff', 'kepsek'],
    capability: 'canMonitorHomeroom',
    color: '#059669',
  },
  {
    key: 'absen-mapel',
    label: 'Absen Mapel',
    path: '/app/absen-mapel',
    roles: ['guru', 'admin', 'kepsek', 'staff'],
    capability: 'canTeachSubjects',
    color: '#4F46E5',
  },
  {
    key: 'nilai',
    label: 'Nilai',
    path: '/app/nilai',
    roles: ['guru', 'admin', 'kepsek', 'staff'],
    capability: ['canTeachSubjects', 'canSuperviseClasses'],
    color: '#7C3AED',
  },
  {
    key: 'jadwal',
    label: 'Jadwal',
    path: '/app/jadwal',
    roles: ['guru', 'staff', 'admin', 'kepsek'],
    color: '#0EA5E9',
  },
  {
    key: 'sikap',
    label: 'Poin Sikap',
    path: '/app/sikap',
    roles: ['guru', 'admin', 'kepsek'],
    color: '#EC4899',
  },
];

export default function FeatureGrid() {
  const navigate = useNavigate();
  const { user, hasCapability } = useAuth();
  const role = user?.role || 'guru';

  const features = ALL_FEATURES.filter(f => {
    const roleMatch = f.roles.includes(role);
    const capMatch = !f.capability || hasCapability(f.capability);
    return roleMatch && capMatch;
  });

  return (
    <div style={{ padding: '0 16px' }}>
      <p style={{
        fontSize: '12px',
        fontWeight: 600,
        color: '#64748B',
        letterSpacing: '0.6px',
        textTransform: 'uppercase',
        marginBottom: '12px',
        padding: '0 4px',
      }}>
        Menu Utama
      </p>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '10px',
      }}>
        {features.map(feat => (
          <button
            key={feat.key}
            type="button"
            onClick={() => navigate(feat.path)}
            style={{
              minHeight: '88px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
              padding: '12px 6px 10px',
              borderRadius: '16px',
              background: '#FFFFFF',
              border: '1px solid rgba(15, 23, 42, 0.08)',
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
              cursor: 'pointer',
              transition: 'transform 0.15s ease, border-color 0.15s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = `${feat.color}55`;
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = 'rgba(15, 23, 42, 0.08)';
            }}
            onTouchStart={e => { e.currentTarget.style.transform = 'scale(0.96)'; }}
            onTouchEnd={e => { e.currentTarget.style.transform = 'scale(1)'; }}
          >
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '14px',
              background: `${feat.color}12`,
              border: `1px solid ${feat.color}26`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={feat.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {feat.key === 'absen-gps' && <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></>}
                {feat.key === 'monitoring-kelas' && <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>}
                {feat.key === 'absen-mapel' && <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></>}
                {feat.key === 'jadwal' && <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>}
                {feat.key === 'nilai' && <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>}
                {feat.key === 'sikap' && <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>}
                {feat.key === 'absen-piket' && <><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="15" y2="16"/></>}
                {feat.key === 'wali-kelas' && <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>}
              </svg>
            </div>

            <span style={{
              fontSize: '11px',
              fontWeight: 600,
              color: '#334155',
              lineHeight: 1.2,
              textAlign: 'center',
            }}>
              {feat.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
