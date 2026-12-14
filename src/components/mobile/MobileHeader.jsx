/* ============================================================
   MobileHeader.jsx — Top Bar Web Client (/app/*)
   3-zone contract on desktop, compact 54px bar on mobile.
   Real unread notification counter, 44px touch targets, zero glow.
   ============================================================ */

import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { getNotifications } from '../../services/api';

const STAFF_NAV = [
  { label: 'Beranda', path: '/app/home' },
  { label: 'Absen', path: '/app/absen-gps' },
  { label: 'Jadwal', path: '/app/jadwal' },
  { label: 'Profil', path: '/app/profil' },
];

const GUARDIAN_NAV = [
  { label: 'Pantau Anak', path: '/app/monitoring-anak' },
  { label: 'Profil', path: '/app/profil' },
];

export default function MobileHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isGuardian, isAuthenticated } = useAuth();

  const { data: notifRes } = useQuery({
    queryKey: ['mobile-notifications'],
    queryFn: () => getNotifications({ page: 1, limit: 20 }),
    enabled: Boolean(isAuthenticated),
    staleTime: 60 * 1000,
  });

  const unreadCount = Number(notifRes?.unreadCount) || 0;
  const navItems = isGuardian ? GUARDIAN_NAV : STAFF_NAV;
  const homePath = isGuardian ? '/app/monitoring-anak' : '/app/home';

  return (
    <header className="sia-client-header">
      <div className="sia-client-header-inner">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => navigate(homePath)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '10px',
            background: 'transparent',
            border: 'none',
            padding: '4px 0',
            minHeight: '44px',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: '#1D4ED8',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3L1 9L12 15L21 10.09V17H23V9M5 13.18V17.18L12 21L19 17.18V13.18L12 17L5 13.18Z"
                fill="#FFFFFF"
              />
            </svg>
          </span>
          <span
            style={{
              fontSize: '15px',
              fontWeight: 700,
              color: '#0F172A',
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
            }}
          >
            SIA Mu4ra
          </span>
        </button>

        {/* Zone 2: Clean Desktop Navigation Links (>= 768px) */}
        <nav aria-label="Navigasi utama" className="sia-client-desktop-nav">
          {navItems.map((item) => {
            const isActive =
              location.pathname === item.path ||
              (item.path !== '/app/home' && location.pathname.startsWith(item.path));
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                aria-current={isActive ? 'page' : undefined}
                className={`sia-client-desktop-link ${isActive ? 'is-active' : ''}`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Contextual Utility Actions (44px hitboxes, zero fake pulsing dots) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => navigate('/app/notif')}
            aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}
            className="sia-client-icon-btn"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '6px',
                  right: '6px',
                  minWidth: '16px',
                  height: '16px',
                  padding: '0 4px',
                  borderRadius: '999px',
                  background: '#1D4ED8',
                  color: '#FFFFFF',
                  fontSize: '10px',
                  fontWeight: 700,
                  lineHeight: '16px',
                  textAlign: 'center',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/app/settings')}
            aria-label="Pengaturan"
            className="sia-client-icon-btn"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
