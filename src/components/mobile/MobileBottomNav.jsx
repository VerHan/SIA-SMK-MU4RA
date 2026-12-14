/* ============================================================
   MobileBottomNav.jsx — Fixed Bottom Tab Bar (<768px only)
   Clean hairline, 48px touch targets, cobalt active ink.
   ============================================================ */

import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';

const GUARDIAN_NAV_ITEMS = [
  {
    key: 'monitoring-anak',
    label: 'Pantau Anak',
    path: '/app/monitoring-anak',
    icon: (active) => (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? '#1D4ED8' : '#64748B'} strokeWidth={active ? '2.2' : '1.8'}
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    key: 'profil',
    label: 'Profil',
    path: '/app/profil',
    icon: (active) => (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? '#1D4ED8' : '#64748B'} strokeWidth={active ? '2.2' : '1.8'}
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    ),
  },
];

const NAV_ITEMS = [
  {
    key: 'home',
    label: 'Beranda',
    path: '/app/home',
    icon: (active) => (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? '#1D4ED8' : '#64748B'} strokeWidth={active ? '2.2' : '1.8'}
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
  },
  {
    key: 'absen',
    label: 'Absen',
    path: '/app/absen-gps',
    icon: (active) => (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? '#1D4ED8' : '#64748B'} strokeWidth={active ? '2.2' : '1.8'}
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    ),
  },
  {
    key: 'jadwal',
    label: 'Jadwal',
    path: '/app/jadwal',
    icon: (active) => (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? '#1D4ED8' : '#64748B'} strokeWidth={active ? '2.2' : '1.8'}
        strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    key: 'profil',
    label: 'Profil',
    path: '/app/profil',
    icon: (active) => (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? '#1D4ED8' : '#64748B'} strokeWidth={active ? '2.2' : '1.8'}
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    ),
  },
];

export default function MobileBottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isGuardian } = useAuth();
  const items = isGuardian ? GUARDIAN_NAV_ITEMS : NAV_ITEMS;

  return (
    <nav
      aria-label="Navigasi utama mobile"
      className="sia-client-bottom-nav"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const isActive =
          location.pathname === item.path ||
          (item.path !== '/app/home' && location.pathname.startsWith(item.path));

        return (
          <button
            key={item.key}
            type="button"
            onClick={() => navigate(item.path)}
            aria-current={isActive ? 'page' : undefined}
            style={{
              position: 'relative',
              minHeight: '48px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              padding: '4px 4px',
              transition: 'color 150ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {isActive && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  width: '24px',
                  height: '2px',
                  borderRadius: '2px',
                  background: '#1D4ED8',
                }}
              />
            )}
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {item.icon(isActive)}
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#1D4ED8' : '#64748B',
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
              }}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
