/* ============================================================
   FeatureGrid.jsx — Menu Layanan Web Client (Multi-Role)
   Disciplined 60-30-10 neutral slate tiles with cobalt focus/hover,
   >= 56px ergonomic touch rows, zero rainbow candy boxes.
   ============================================================ */

import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';

const ALL_FEATURES = [
  {
    key: 'absen-gps',
    label: 'Absen GPS',
    desc: 'Presensi lokasi',
    path: '/app/absen-gps',
    roles: ['guru', 'staff', 'kepsek'],
  },
  {
    key: 'monitoring-kelas',
    label: 'Pengawas Kelas',
    desc: 'Pantau KBM live',
    path: '/app/monitoring-kelas',
    roles: ['guru', 'staff', 'kepsek', 'admin'],
    capability: 'canSuperviseClasses',
  },
  {
    key: 'absen-piket',
    label: 'Absen Piket',
    desc: 'Pagi & sore',
    path: '/app/absen-piket',
    roles: ['guru', 'admin', 'staff', 'kepsek'],
    capability: 'canInputPiket',
  },
  {
    key: 'wali-kelas',
    label: 'Wali Kelas',
    desc: 'Kelas binaan',
    path: '/app/wali-kelas',
    roles: ['guru', 'admin', 'staff', 'kepsek'],
    capability: 'canMonitorHomeroom',
  },
  {
    key: 'absen-mapel',
    label: 'Absen Mapel',
    desc: 'Per jam ajar',
    path: '/app/absen-mapel',
    roles: ['guru', 'admin', 'kepsek', 'staff'],
    capability: 'canTeachSubjects',
  },
  {
    key: 'nilai',
    label: 'Nilai Siswa',
    desc: 'Input & rekap',
    path: '/app/nilai',
    roles: ['guru', 'admin', 'kepsek', 'staff'],
    capability: ['canTeachSubjects', 'canSuperviseClasses'],
  },
  {
    key: 'jadwal',
    label: 'Jadwal',
    desc: 'Agenda pekan ini',
    path: '/app/jadwal',
    roles: ['guru', 'staff', 'admin', 'kepsek'],
  },
  {
    key: 'sikap',
    label: 'Poin Sikap',
    desc: 'Catatan perilaku',
    path: '/app/sikap',
    roles: ['guru', 'admin', 'kepsek'],
  },
  {
    key: 'kirim-berita',
    label: 'Kirim Berita',
    desc: 'Bagikan kegiatan',
    path: '/app/berita-kegiatan?tab=tulis',
    roles: ['guru', 'staff', 'kepsek', 'admin'],
    capability: 'canSubmitPublicNews',
  },
  {
    key: 'info-internal',
    label: 'Info Internal',
    desc: 'Rapat & edaran',
    path: '/app/berita-kegiatan?tab=internal',
    roles: ['guru', 'staff', 'kepsek', 'admin'],
  },
];

function FeatureIcon({ id }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {id === 'absen-gps' && <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></>}
      {id === 'monitoring-kelas' && <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>}
      {id === 'absen-mapel' && <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></>}
      {id === 'jadwal' && <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>}
      {id === 'nilai' && <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>}
      {id === 'sikap' && <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>}
      {id === 'absen-piket' && <><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="15" y2="16"/></>}
      {id === 'wali-kelas' && <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>}
      {id === 'kirim-berita' && <><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></>}
      {id === 'info-internal' && <><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M10 6h8"/><path d="M10 10h8"/><path d="M10 14h4"/></>}
    </svg>
  );
}

export default function FeatureGrid() {
  const navigate = useNavigate();
  const { user, hasCapability } = useAuth();
  const role = user?.role || 'guru';

  const features = ALL_FEATURES.filter((f) => {
    const roleMatch = f.roles.includes(role);
    const capMatch = !f.capability || hasCapability(f.capability);
    return roleMatch && capMatch;
  });

  return (
    <section>
      <h2
        style={{
          fontSize: '14.5px',
          fontWeight: 700,
          color: '#0F254A',
          margin: '0 0 10px 2px',
        }}
      >
        Layanan Akademik
      </h2>

      <div className="sia-client-feature-grid">
        {features.map((feat) => (
          <button
            key={feat.key}
            type="button"
            onClick={() => navigate(feat.path)}
            className="sia-client-surface"
            style={{
              minHeight: '62px',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '11px',
              textAlign: 'left',
              cursor: 'pointer',
              transition: 'border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#1D4ED8';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = '#E2E6EC';
            }}
          >
            <span
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: '#F1F5F9',
                color: '#334155',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <FeatureIcon id={feat.key} />
            </span>

            <span style={{ minWidth: 0, flex: 1 }}>
              <span
                style={{
                  display: 'block',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  color: '#0F172A',
                  lineHeight: 1.25,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {feat.label}
              </span>
              <span
                style={{
                  display: 'block',
                  fontSize: '11.5px',
                  color: '#64748B',
                  lineHeight: 1.3,
                  marginTop: '1px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {feat.desc}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
