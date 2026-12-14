/* ============================================================
   MobileProfilPage.jsx — Profil Pengguna & Keamanan Akun
   Zero purple gradients, zero pill badges, zero dead clicks.
   ============================================================ */

import { useState, useEffect } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useNavigate, useLocation } from 'react-router-dom';
import { changeMyPassword } from '../../services/api';
import { FUNCTIONAL_ROLE_META } from '../../config/constants';
import PWAInstallButton from '../../components/shared/PWAInstallButton';

function getInitials(name = '') {
  return name.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase() || 'U';
}

function getRoleLabel(role) {
  const labels = {
    guru: 'Guru',
    staff: 'Staff TU',
    kepsek: 'Kepala Sekolah',
    admin: 'Administrator',
    wali_murid: 'Wali Murid',
  };
  return labels[role] || role;
}

export default function MobileProfilPage() {
  const { user, functionalRoles, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdStatus, setPwdStatus] = useState(null);
  const [savingPwd, setSavingPwd] = useState(false);

  useEffect(() => {
    if (location.state?.openPasswordModal) {
      setPwdStatus(null);
      setShowPwdModal(true);
    }
  }, [location.state]);

  const roleSummary =
    functionalRoles && functionalRoles.length > 0
      ? functionalRoles.map((r) => FUNCTIONAL_ROLE_META[r]?.shortLabel || r).join(' · ')
      : getRoleLabel(user?.role);

  const handleLogout = async () => {
    if (!confirmLogout) {
      setConfirmLogout(true);
      return;
    }
    await logout();
    navigate('/login', { replace: true });
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdStatus(null);
    if (newPassword.trim().length < 8) {
      setPwdStatus({ type: 'error', message: 'Password baru minimal 8 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdStatus({ type: 'error', message: 'Konfirmasi password baru tidak cocok.' });
      return;
    }
    setSavingPwd(true);
    const res = await changeMyPassword(currentPassword, newPassword);
    setSavingPwd(false);
    if (res?.success) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdStatus({ type: 'success', message: res.message || 'Password berhasil diperbarui.' });
    } else {
      setPwdStatus({ type: 'error', message: res?.error || 'Gagal mengganti password.' });
    }
  };

  const actionRows = [
    {
      key: 'password',
      label: 'Ganti Password',
      sublabel: 'Perbarui kata sandi masuk akun Anda',
      onClick: () => {
        setPwdStatus(null);
        setShowPwdModal(true);
      },
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      ),
    },
    {
      key: 'notif',
      label: 'Notifikasi',
      sublabel: 'Lihat pemberitahuan presensi dan informasi sekolah',
      onClick: () => navigate('/app/notif'),
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      ),
    },
    {
      key: 'settings',
      label: 'Pengaturan',
      sublabel: 'Informasi akun dan sinkronisasi perangkat',
      onClick: () => navigate('/app/settings'),
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 16px 32px', maxWidth: '640px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em', margin: '0 0 16px' }}>
        Profil Akun
      </h1>

      {/* Identity Surface */}
      <section
        className="sia-client-surface"
        style={{
          padding: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          marginBottom: '18px',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '14px',
            background: '#0F172A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '20px',
            fontWeight: 700,
            color: '#FFFFFF',
            flexShrink: 0,
            overflow: 'hidden',
          }}
        >
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt={user?.name || 'Profil'}
              referrerPolicy="no-referrer"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            getInitials(user?.name)
          )}
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <h2
            style={{
              fontSize: '17px',
              fontWeight: 700,
              color: '#0F172A',
              margin: '0 0 3px',
              lineHeight: 1.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {user?.name || 'Pengguna'}
          </h2>
          <p style={{ fontSize: '13px', color: '#475569', margin: 0 }}>
            <span>{roleSummary}</span>
            {user?.username && (
              <>
                <span aria-hidden="true"> · </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#64748B' }}>
                  @{user.username}
                </span>
              </>
            )}
          </p>
          {user?.nip && (
            <p style={{ fontSize: '12px', color: '#64748B', margin: '3px 0 0', fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' }}>
              NIP {user.nip}
            </p>
          )}
        </div>
      </section>

      {/* Functional Menu List */}
      <section className="sia-client-surface" style={{ overflow: 'hidden', marginBottom: '18px' }}>
        {actionRows.map((item, i) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              width: '100%',
              minHeight: '62px',
              padding: '14px 18px',
              background: 'transparent',
              border: 'none',
              borderBottom: i < actionRows.length - 1 ? '1px solid #EEF1F5' : 'none',
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background-color 150ms ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#F8FAFC'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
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
              {item.icon}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#0F172A' }}>{item.label}</div>
              <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '1px' }}>{item.sublabel}</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        ))}
      </section>

      {/* In-App Install PWA */}
      <div style={{ marginBottom: '12px' }}>
        <PWAInstallButton fullWidth />
      </div>

      {/* Logout Button */}
      <button
        type="button"
        onClick={handleLogout}
        style={{
          width: '100%',
          minHeight: '48px',
          padding: '0 16px',
          borderRadius: '10px',
          background: confirmLogout ? '#B91C1C' : '#FFFFFF',
          border: `1px solid ${confirmLogout ? '#B91C1C' : '#FECACA'}`,
          color: confirmLogout ? '#FFFFFF' : '#B91C1C',
          fontSize: '14px',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          transition: 'background-color 150ms ease, color 150ms ease',
        }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
        <span>{confirmLogout ? 'Ketuk Sekali Lagi untuk Keluar' : 'Keluar dari Aplikasi'}</span>
      </button>

      {confirmLogout && (
        <button
          type="button"
          onClick={() => setConfirmLogout(false)}
          style={{
            width: '100%',
            minHeight: '44px',
            marginTop: '8px',
            borderRadius: '10px',
            background: 'transparent',
            border: '1px solid #CBD5E1',
            color: '#475569',
            fontSize: '13.5px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Batal
        </button>
      )}

      {/* Change Password Modal */}
      {showPwdModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwd-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 1000,
          }}
          onClick={() => setShowPwdModal(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E2E6EC',
              padding: '22px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 id="pwd-modal-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>
                Ganti Password
              </h3>
              <button
                type="button"
                onClick={() => setShowPwdModal(false)}
                aria-label="Tutup dialog"
                className="sia-client-icon-btn"
                style={{ margin: '-8px -8px 0 0' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {pwdStatus && (
              <div
                role="status"
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  fontSize: '13px',
                  marginBottom: '12px',
                  background: pwdStatus.type === 'success' ? '#ECFDF5' : '#FEF2F2',
                  border: `1px solid ${pwdStatus.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
                  color: pwdStatus.type === 'success' ? '#065F46' : '#991B1B',
                }}
              >
                {pwdStatus.message}
              </div>
            )}

            <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <input
                type="password"
                autoComplete="current-password"
                placeholder="Password saat ini"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                style={{ minHeight: '44px', padding: '0 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Password baru (minimal 8 karakter)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                style={{ minHeight: '44px', padding: '0 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Konfirmasi password baru"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                style={{ minHeight: '44px', padding: '0 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
              <button
                type="submit"
                disabled={savingPwd}
                style={{
                  marginTop: '6px',
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#1D4ED8',
                  color: '#FFFFFF',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: savingPwd ? 'wait' : 'pointer',
                }}
              >
                {savingPwd ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
