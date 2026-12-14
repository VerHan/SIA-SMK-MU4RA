/* ============================================================
   MobileHomePage.jsx — Beranda Web Client Terpadu (Multi-Role)
   Anti-slop institutional layout: single focal anchor,
   hairline rows, zero pastel candy cards, responsive 2-col grid.
   ============================================================ */

import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import {
  getTeacherAttendance,
  getSchedule,
  getMasterTimeSlots,
  getCachedAttendance,
  setCachedAttendance,
  getJakartaToday,
} from '../../services/api';
import { DAYS, FUNCTIONAL_ROLE_META } from '../../config/constants';
import NewsSlider from '../../components/mobile/NewsSlider';
import FeatureGrid from '../../components/mobile/FeatureGrid';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat Pagi';
  if (h < 15) return 'Selamat Siang';
  if (h < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

function getInitials(name = '') {
  return name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase() || 'G';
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

function parseMinutes(hhmm, fallbackMinutes) {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return fallbackMinutes;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallbackMinutes;
  return h * 60 + m;
}

export default function MobileHomePage() {
  const {
    user,
    functionalRoles,
    homeroomClasses,
    teachingAssignments,
    hasCapability,
  } = useAuth();
  const navigate = useNavigate();
  const now = new Date();
  const today = getJakartaToday();
  const todayName = DAYS[now.getDay() - 1] || '';
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const canSupervise = hasCapability('canSuperviseClasses');
  const canTeach = hasCapability('canTeachSubjects');
  const canHomeroom = hasCapability('canMonitorHomeroom') && homeroomClasses.length > 0;
  const canPiket = hasCapability('canInputPiket');

  const [absenRecord, setAbsenRecord] = useState(() => getCachedAttendance(user?.name, today));

  useEffect(() => {
    if (!user?.name) return;

    const cached = getCachedAttendance(user.name, today);
    if (cached) setAbsenRecord(cached);

    getTeacherAttendance(today, user.name, user.teacherId).then(data => {
      const rec = Array.isArray(data)
        ? data.find(
            r => (r.teacherId === user.teacherId || r.teacherName === user.name || r.guruName === user.name)
              && (r.date === today || r.tanggal === today)
          )
        : null;
      if (rec) {
        setAbsenRecord(rec);
        setCachedAttendance(user.name, today, rec);
      }
    }).catch(() => {});

    const handleUpdate = (e) => {
      if (e.detail?.teacherName === user.name && e.detail?.date === today) {
        setAbsenRecord(e.detail.record);
      }
    };
    window.addEventListener('sia-attendance-updated', handleUpdate);
    return () => window.removeEventListener('sia-attendance-updated', handleUpdate);
  }, [user?.name, user?.teacherId, today]);

  const { data: todaySchedules = [] } = useQuery({
    queryKey: ['mobile-schedule-today', todayName],
    queryFn: () => getSchedule(todayName),
    enabled: Boolean(todayName) && canTeach,
    staleTime: 60 * 1000,
  });

  const { data: timeSlots = [] } = useQuery({
    queryKey: ['master-sesi'],
    queryFn: getMasterTimeSlots,
    staleTime: 5 * 60 * 1000,
  });

  const nextClass = useMemo(() => {
    if (!user?.name || todaySchedules.length === 0) return null;
    const mySchedules = todaySchedules
      .filter(s => {
        if (user.teacherId && s.teacherId && String(s.teacherId) === String(user.teacherId)) return true;
        if (s.teacher === user.name) return true;
        return false;
      })
      .sort((a, b) => (a.jamKe || 0) - (b.jamKe || 0));

    if (mySchedules.length === 0) return null;

    const withTime = mySchedules.map(s => {
      const jamKe = Number(s.jamKe) || 1;
      const slot = timeSlots.find(t => t.type === 'pelajaran' && Number(t.jamKe) === jamKe);
      const fallbackStart = 7 * 60 + (jamKe - 1) * 45;
      const startMinute = parseMinutes(slot?.start, fallbackStart);
      const endMinute = parseMinutes(slot?.end, startMinute + 45);
      const timeLabel = slot?.start ? `${slot.start}–${slot.end}` : `Jam ${jamKe}`;
      return { ...s, startMinute, endMinute, timeLabel };
    });

    const ongoing = withTime.find(s => nowMinutes >= s.startMinute && nowMinutes < s.endMinute);
    if (ongoing) return { ...ongoing, status: 'ongoing' };

    const upcoming = withTime.find(s => s.startMinute > nowMinutes);
    if (upcoming) return { ...upcoming, status: 'upcoming' };

    return { ...withTime[withTime.length - 1], status: 'done' };
  }, [todaySchedules, timeSlots, user?.name, user?.teacherId, nowMinutes]);

  const activeRolesSubtitle = useMemo(() => {
    if (functionalRoles.length > 0) {
      return functionalRoles
        .map(r => FUNCTIONAL_ROLE_META[r]?.shortLabel || r)
        .join(' · ');
    }
    return getRoleLabel(user?.role);
  }, [functionalRoles, user?.role]);

  const classStatusMeta = {
    ongoing: { text: 'Sedang berlangsung', color: '#047857' },
    upcoming: { text: 'Jadwal berikutnya', color: '#1D4ED8' },
    done: { text: 'Selesai hari ini', color: '#64748B' },
  };

  /* Unified role-aware tasks as clean hairline list rows */
  const agendaRows = useMemo(() => {
    const rows = [];

    if (canTeach) {
      rows.push({
        key: 'mapel',
        label: 'Jam Mengajar',
        title: nextClass ? nextClass.subject : 'Belum ada sesi hari ini',
        meta: nextClass
          ? `${nextClass.class} · ${nextClass.timeLabel} · ${classStatusMeta[nextClass.status]?.text || ''}`
          : (teachingAssignments.length > 0
            ? `${teachingAssignments.length} kelas ampu aktif`
            : 'Buka jadwal mingguan'),
        metaColor: nextClass ? classStatusMeta[nextClass.status]?.color : '#64748B',
        path: nextClass ? '/app/absen-mapel' : '/app/jadwal',
      });
    }

    if (canSupervise) {
      rows.push({
        key: 'kepsek',
        label: 'Pengawasan Kelas',
        title: 'Monitoring KBM Berjalan',
        meta: 'Pantau kehadiran guru dan status tiap kelas hari ini',
        metaColor: '#64748B',
        path: '/app/monitoring-kelas',
      });
    }

    if (canHomeroom) {
      rows.push({
        key: 'wali',
        label: 'Perwalian Kelas',
        title: homeroomClasses.map(c => c.name).slice(0, 2).join(', '),
        meta: 'Cek rekap kehadiran piket & mata pelajaran siswa binaan',
        metaColor: '#64748B',
        path: '/app/wali-kelas',
      });
    }

    if (canPiket) {
      rows.push({
        key: 'piket',
        label: 'Tugas Guru Piket',
        title: 'Absensi Piket Pagi & Sore',
        meta: 'Catat kehadiran siswa per sesi kelas',
        metaColor: '#64748B',
        path: '/app/absen-piket',
      });
    }

    return rows;
  }, [canSupervise, canTeach, canHomeroom, canPiket, nextClass, teachingAssignments.length, homeroomClasses]);

  const hasCheckedIn = Boolean(absenRecord?.timeIn);
  const hasCheckedOut = Boolean(absenRecord?.timeOut);
  const attendanceCtaLabel = !hasCheckedIn
    ? 'Absen Masuk'
    : !hasCheckedOut
      ? 'Absen Pulang'
      : 'Lihat Presensi';

  const formattedDate = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div style={{ padding: '20px 16px 28px' }}>
      {/* Editorial Greeting Header (No card box, clean typography) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              flexShrink: 0,
              background: '#0F172A',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '15px',
              fontWeight: 700,
              color: '#FFFFFF',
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

          <div style={{ minWidth: 0 }}>
            <h1
              style={{
                fontSize: '19px',
                fontWeight: 700,
                color: '#0F172A',
                letterSpacing: '-0.02em',
                lineHeight: 1.25,
                margin: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {getGreeting()}, {user?.name?.split(',')[0]?.split(' ')[0] || 'Guru'}
            </h1>
            <p
              style={{
                fontSize: '12.5px',
                color: '#64748B',
                margin: '2px 0 0',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <span>{activeRolesSubtitle}</span>
              <span aria-hidden="true"> · </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formattedDate}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Main Responsive Workspace Grid */}
      <div className="sia-client-home-grid">
        {/* Left Column: Primary Focal Anchor + Today's Agenda */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* FOCAL ANCHOR: Today's Attendance Surface */}
          <section className="sia-client-surface" style={{ padding: '18px 20px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '16px',
              }}
            >
              <div>
                <p style={{ fontSize: '12.5px', fontWeight: 500, color: '#64748B', margin: '0 0 4px' }}>
                  Presensi Hari Ini
                </p>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: 700,
                    color: hasCheckedIn ? '#047857' : '#0F172A',
                    letterSpacing: '-0.02em',
                  }}
                >
                  {hasCheckedIn ? (hasCheckedOut ? 'Presensi Lengkap' : 'Sudah Absen Masuk') : 'Belum Absen Masuk'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate('/app/absen-gps')}
                style={{
                  minHeight: '44px',
                  padding: '0 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: hasCheckedIn && hasCheckedOut ? '#F1F5F9' : '#1D4ED8',
                  color: hasCheckedIn && hasCheckedOut ? '#0F172A' : '#FFFFFF',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'opacity 150ms ease, transform 150ms ease',
                }}
              >
                {attendanceCtaLabel}
              </button>
            </div>

            {/* Clean Tabular Metrics Split (No nested boxes) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                paddingTop: '14px',
                borderTop: '1px solid #EEF1F5',
                gap: '16px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', color: '#64748B', marginBottom: '2px' }}>Jam Masuk</div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '18px',
                    fontWeight: 600,
                    color: absenRecord?.timeIn ? '#0F172A' : '#94A3B8',
                  }}
                >
                  {absenRecord?.timeIn ? `${absenRecord.timeIn} WIB` : '--:--'}
                </div>
              </div>

              <div style={{ borderLeft: '1px solid #EEF1F5', paddingLeft: '16px' }}>
                <div style={{ fontSize: '12px', color: '#64748B', marginBottom: '2px' }}>Jam Pulang</div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '18px',
                    fontWeight: 600,
                    color: absenRecord?.timeOut ? '#0F172A' : '#94A3B8',
                  }}
                >
                  {absenRecord?.timeOut ? `${absenRecord.timeOut} WIB` : '--:--'}
                </div>
              </div>
            </div>
          </section>

          {/* Role Agenda List (Single elevation, hairline dividers) */}
          {agendaRows.length > 0 && (
            <section>
              <h2
                style={{
                  fontSize: '14px',
                  fontWeight: 600,
                  color: '#334155',
                  margin: '0 0 10px 2px',
                }}
              >
                Agenda & Tugas Aktif
              </h2>

              <div className="sia-client-surface" style={{ overflow: 'hidden' }}>
                {agendaRows.map((row, idx) => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => navigate(row.path)}
                    style={{
                      width: '100%',
                      minHeight: '64px',
                      padding: '14px 18px',
                      background: 'transparent',
                      border: 'none',
                      borderBottom: idx < agendaRows.length - 1 ? '1px solid #EEF1F5' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      transition: 'background-color 150ms ease',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#F8FAFC'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '12px', color: '#64748B', marginBottom: '2px' }}>
                        {row.label}
                      </div>
                      <div
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 600,
                          color: '#0F172A',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {row.title}
                      </div>
                      <div
                        style={{
                          fontSize: '12.5px',
                          color: row.metaColor || '#64748B',
                          marginTop: '2px',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {row.meta}
                      </div>
                    </div>

                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ flexShrink: 0 }}
                      aria-hidden="true"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Menu Layanan + Pengumuman Sekolah */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <FeatureGrid />
          <NewsSlider />
        </div>
      </div>
    </div>
  );
}
