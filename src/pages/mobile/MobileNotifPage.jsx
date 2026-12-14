/* ============================================================
   MobileNotifPage.jsx — Notifikasi Real-Time Web Client
   Zero emojis, single-elevation hairline list, tabular timestamps.
   ============================================================ */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '../../services/api';

const EVENT_META = {
  ALPHA_ALERT: { label: 'Alpha', color: '#B91C1C' },
  BOLOS_ALERT: { label: 'Bolos', color: '#B45309' },
  SYSTEM_TEST: { label: 'Sistem', color: '#1D4ED8' },
  GENERAL: { label: 'Informasi', color: '#047857' },
};

export default function MobileNotifPage() {
  const queryClient = useQueryClient();

  const { data: notifRes, isLoading } = useQuery({
    queryKey: ['mobile-notifications'],
    queryFn: () => getNotifications({ page: 1, limit: 30 }),
  });

  const markOneMutation = useMutation({
    mutationFn: (id) => markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mobile-notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mobile-notifications'] }),
  });

  const items = notifRes?.data || [];
  const unreadCount = Number(notifRes?.unreadCount) || 0;

  return (
    <div style={{ padding: '20px 16px 32px', maxWidth: '720px', margin: '0 auto' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em', margin: 0 }}>
            Notifikasi
          </h1>
          <p style={{ fontSize: '13px', color: '#64748B', margin: '3px 0 0', fontVariantNumeric: 'tabular-nums' }}>
            {unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua notifikasi sudah dibaca'}
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => markAllMutation.mutate()}
            disabled={markAllMutation.isPending}
            style={{
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#1D4ED8',
              fontSize: '13px',
              fontWeight: 600,
              cursor: markAllMutation.isPending ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Tandai Semua Dibaca
          </button>
        )}
      </div>

      <section className="sia-client-surface" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '28px 18px', textAlign: 'center', color: '#64748B', fontSize: '13.5px' }}>
            Memuat notifikasi terbaru...
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: '32px 18px', textAlign: 'center', color: '#64748B', fontSize: '13.5px' }}>
            Belum ada notifikasi untuk akun Anda.
          </div>
        ) : (
          items.map((notif, idx) => {
            const meta = EVENT_META[notif.eventType] || EVENT_META.GENERAL;
            const isRead = Boolean(notif.readAt);
            return (
              <button
                key={notif.id}
                type="button"
                onClick={() => {
                  if (!isRead) markOneMutation.mutate(notif.id);
                }}
                style={{
                  textAlign: 'left',
                  width: '100%',
                  padding: '15px 18px',
                  background: isRead ? 'transparent' : '#F8FAFF',
                  border: 'none',
                  borderBottom: idx < items.length - 1 ? '1px solid #EEF1F5' : 'none',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '12px',
                  cursor: isRead ? 'default' : 'pointer',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '12px', marginBottom: '3px', fontVariantNumeric: 'tabular-nums' }}>
                    <span style={{ fontWeight: 600, color: meta.color }}>{meta.label}</span>
                    <span style={{ color: '#94A3B8' }} aria-hidden="true"> · </span>
                    <span style={{ color: '#64748B' }}>
                      {notif.createdAt ? new Date(notif.createdAt).toLocaleString('id-ID') : '-'}
                    </span>
                    {!isRead && (
                      <>
                        <span style={{ color: '#94A3B8' }} aria-hidden="true"> · </span>
                        <span style={{ color: '#1D4ED8', fontWeight: 600 }}>Baru</span>
                      </>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: isRead ? 500 : 700,
                      color: '#0F172A',
                      marginBottom: '3px',
                      lineHeight: 1.4,
                    }}
                  >
                    {notif.title}
                  </div>
                  <p style={{ fontSize: '13px', color: '#475569', margin: 0, lineHeight: 1.5 }}>
                    {notif.message}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </section>
    </div>
  );
}
