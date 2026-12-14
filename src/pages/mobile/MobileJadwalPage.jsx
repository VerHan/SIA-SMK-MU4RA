/* ============================================================
   MobileJadwalPage.jsx — Jadwal Mengajar Web Client
   Clean segmented day strip, single-elevation hairline rows,
   tabular JetBrains Mono time readouts.
   ============================================================ */

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { getSchedule, getMasterTimeSlots } from '../../services/api';
import { DAYS } from '../../config/constants';

const DAY_SHORT = { Senin: 'Sen', Selasa: 'Sel', Rabu: 'Rab', Kamis: 'Kam', Jumat: 'Jum', Sabtu: 'Sab' };

export default function MobileJadwalPage() {
  const { user } = useAuth();
  const todayName = DAYS[new Date().getDay() - 1] || 'Senin';
  const [activeDay, setActiveDay] = useState(todayName);

  const { data: allSchedule = [], isLoading } = useQuery({
    queryKey: ['mobile-jadwal-all'],
    queryFn: () => getSchedule(),
    staleTime: 60 * 1000,
  });

  const { data: timeSlots = [] } = useQuery({
    queryKey: ['master-sesi'],
    queryFn: getMasterTimeSlots,
    staleTime: 5 * 60 * 1000,
  });

  const mySchedule = useMemo(() => {
    return allSchedule
      .filter((s) => s.day === activeDay && ((user?.teacherId && s.teacherId === user.teacherId) || s.teacher === user?.name))
      .sort((a, b) => (a.jamKe || 0) - (b.jamKe || 0));
  }, [allSchedule, activeDay, user?.teacherId, user?.name]);

  const getSlotTime = (jamKe) => {
    const slot = timeSlots.find((t) => t.type === 'pelajaran' && Number(t.jamKe) === Number(jamKe));
    return slot ? `${slot.start} – ${slot.end}` : `Jam ke-${jamKe}`;
  };

  return (
    <div style={{ padding: '20px 16px 28px' }}>
      <div style={{ marginBottom: '16px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.02em', margin: '0 0 3px' }}>
          Jadwal Mengajar
        </h1>
        <p style={{ fontSize: '13px', color: '#64748B', margin: 0 }}>
          {user?.name?.split(',')[0]} · {activeDay}
        </p>
      </div>

      {/* Segmented Day Selector (>= 44px touch targets) */}
      <div
        role="tablist"
        aria-label="Pilih hari"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${DAYS.length}, minmax(0, 1fr))`,
          gap: '4px',
          padding: '4px',
          borderRadius: '12px',
          background: '#E8ECF2',
          marginBottom: '18px',
        }}
      >
        {DAYS.map((day) => {
          const isActive = day === activeDay;
          const isToday = day === todayName;
          return (
            <button
              key={day}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveDay(day)}
              style={{
                minHeight: '44px',
                borderRadius: '9px',
                border: 'none',
                background: isActive ? '#FFFFFF' : 'transparent',
                color: isActive ? '#1D4ED8' : isToday ? '#0F172A' : '#475569',
                boxShadow: isActive ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
                fontSize: '13px',
                fontWeight: isActive || isToday ? 700 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'background-color 150ms ease, color 150ms ease',
              }}
            >
              {DAY_SHORT[day] || day}
            </button>
          );
        })}
      </div>

      {/* Schedule List Surface */}
      <section className="sia-client-surface" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', color: '#64748B', padding: '36px 16px', fontSize: '13.5px' }}>
            Memuat jadwal mengajar...
          </div>
        ) : mySchedule.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '36px 20px' }}>
            <p style={{ color: '#0F172A', fontSize: '14.5px', fontWeight: 600, margin: '0 0 4px' }}>
              Tidak ada jadwal mengajar
            </p>
            <p style={{ color: '#64748B', fontSize: '13px', margin: 0 }}>
              Hari {activeDay} belum ada sesi pelajaran yang ditugaskan.
            </p>
          </div>
        ) : (
          mySchedule.map((sched, i) => (
            <div
              key={sched.id || i}
              style={{
                padding: '15px 18px',
                borderBottom: i < mySchedule.length - 1 ? '1px solid #EEF1F5' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  minWidth: '52px',
                  padding: '6px 8px',
                  borderRadius: '10px',
                  background: '#F1F5F9',
                  textAlign: 'center',
                  flexShrink: 0,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <div style={{ fontSize: '10.5px', color: '#64748B', fontWeight: 500, lineHeight: 1.1 }}>Jam</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '15px', fontWeight: 600, color: '#0F172A', lineHeight: 1.2 }}>
                  {sched.jamKe || i + 1}
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '14.5px', fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>
                  {sched.subject || 'Mata Pelajaran'}
                </div>
                <div style={{ fontSize: '12.5px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                  <span>{sched.class}</span>
                  <span aria-hidden="true"> · </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{getSlotTime(sched.jamKe)}</span>
                  {sched.room && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>{sched.room}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
