/* ============================================================
   MobileHomePage.jsx — Beranda Web Client Guru & Staff (SIA)
   Urutan & Tata Letak Sesuai Rancangan:
   1. Card Sapaan 2-Kolom (Kiri: Ucapan + Nama Lengkap & Gelar + Role |
      Kanan: Hari, Angka Tanggal Besar di tengah, Bulan ke bawah)
   2. Card Berita Internal Besar (bergambar, tag kategori & tanggal —
      khusus berita internal SIA saja)
   3. Jadwal Kelas & Tugas Aktif Hari Ini
   4. Waktu Presensi Kehadiran (Masuk & Pulang)
   5. Layanan Akademik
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
  getMyNewsSubmissions,
} from '../../services/api';
import { DAYS, FUNCTIONAL_ROLE_META } from '../../config/constants';
import InternalInfoBoard from '../../components/mobile/InternalInfoBoard';
import FeatureGrid from '../../components/mobile/FeatureGrid';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat Pagi';
  if (h < 15) return 'Selamat Siang';
  if (h < 18) return 'Selamat Sore';
  return 'Selamat Malam';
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
  const canSubmitNews = hasCapability('canSubmitPublicNews');

  const [absenRecord, setAbsenRecord] = useState(() => getCachedAttendance(user?.name, today));

  useEffect(() => {
    if (!user?.name) return;

    const cached = getCachedAttendance(user.name, today);
    if (cached) setAbsenRecord(cached);

    getTeacherAttendance(today, user.name, user.teacherId)
      .then((data) => {
        const rec = Array.isArray(data)
          ? data.find(
              (r) =>
                (r.teacherId === user.teacherId ||
                  r.teacherName === user.name ||
                  r.guruName === user.name) &&
                (r.date === today || r.tanggal === today)
            )
          : null;
        if (rec) {
          setAbsenRecord(rec);
          setCachedAttendance(user.name, today, rec);
        }
      })
      .catch(() => {});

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

  const { data: myNewsSubmissions = [] } = useQuery({
    queryKey: ['my-news-submissions'],
    queryFn: getMyNewsSubmissions,
    enabled: canSubmitNews,
    staleTime: 2 * 60 * 1000,
  });

  const needsRevisionCount = useMemo(
    () => myNewsSubmissions.filter((item) => item.status === 'revisi').length,
    [myNewsSubmissions]
  );

  const myTodayClasses = useMemo(() => {
    if (!user?.name || todaySchedules.length === 0) return [];
    return todaySchedules
      .filter((s) => {
        if (user.teacherId && s.teacherId && String(s.teacherId) === String(user.teacherId)) return true;
        if (s.teacher === user.name) return true;
        return false;
      })
      .sort((a, b) => (a.jamKe || 0) - (b.jamKe || 0))
      .map((s) => {
        const jamKe = Number(s.jamKe) || 1;
        const slot = timeSlots.find((t) => t.type === 'pelajaran' && Number(t.jamKe) === jamKe);
        const fallbackStart = 7 * 60 + (jamKe - 1) * 45;
        const startMinute = parseMinutes(slot?.start, fallbackStart);
        const endMinute = parseMinutes(slot?.end, startMinute + 45);
        const timeLabel = slot?.start ? `${slot.start}–${slot.end}` : `Jam ke-${jamKe}`;
        let status = 'upcoming';
        if (nowMinutes >= startMinute && nowMinutes < endMinute) status = 'ongoing';
        else if (nowMinutes >= endMinute) status = 'done';
        return { ...s, startMinute, endMinute, timeLabel, status };
      });
  }, [todaySchedules, timeSlots, user?.name, user?.teacherId, nowMinutes]);

  const nextClass = useMemo(() => {
    if (myTodayClasses.length === 0) return null;
    const ongoing = myTodayClasses.find((s) => s.status === 'ongoing');
    if (ongoing) return ongoing;
    const upcoming = myTodayClasses.find((s) => s.status === 'upcoming');
    if (upcoming) return upcoming;
    return myTodayClasses[myTodayClasses.length - 1];
  }, [myTodayClasses]);

  const activeRolesSubtitle = useMemo(() => {
    if (functionalRoles.length > 0) {
      return functionalRoles
        .map((r) => FUNCTIONAL_ROLE_META[r]?.shortLabel || r)
        .join(' · ');
    }
    return getRoleLabel(user?.role);
  }, [functionalRoles, user?.role]);

  const classStatusMeta = {
    ongoing: { text: 'Sedang berlangsung', color: '#047857' },
    upcoming: { text: 'Jadwal berikutnya', color: '#1D4ED8' },
    done: { text: 'Selesai hari ini', color: '#64748B' },
  };

  /* Jadwal Kelas & Tugas Aktif */
  const agendaRows = useMemo(() => {
    const rows = [];

    if (canTeach) {
      rows.push({
        key: 'mapel',
        label: myTodayClasses.length > 0 ? `Jadwal Kelas Hari Ini (${myTodayClasses.length} sesi)` : 'Jadwal Kelas Hari Ini',
        title: nextClass ? `${nextClass.subject} — ${nextClass.class}` : 'Tidak ada jadwal mengajar hari ini',
        meta: nextClass
          ? `${nextClass.timeLabel} WIB · ${classStatusMeta[nextClass.status]?.text || ''}`
          : teachingAssignments.length > 0
            ? `${teachingAssignments.length} kelas ampu aktif · Lihat jadwal pekan ini`
            : 'Buka jadwal mingguan',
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
        title: homeroomClasses.map((c) => c.name).slice(0, 2).join(', '),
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
  }, [
    canSupervise,
    canTeach,
    canHomeroom,
    canPiket,
    nextClass,
    myTodayClasses.length,
    teachingAssignments.length,
    homeroomClasses,
  ]);

  const hasCheckedIn = Boolean(absenRecord?.timeIn);
  const hasCheckedOut = Boolean(absenRecord?.timeOut);
  const attendanceCtaLabel = !hasCheckedIn
    ? 'Absen Masuk'
    : !hasCheckedOut
      ? 'Absen Pulang'
      : 'Lihat Presensi';

  // Split date parts for the right-column vertical calendar block
  const dayLabel = now.toLocaleDateString('id-ID', { weekday: 'long' });
  const dateNumber = now.getDate();
  const monthLabel = now.toLocaleDateString('id-ID', { month: 'long' });

  const fullTeacherName = user?.name || 'Bapak/Ibu Guru';

  return (
    <div style={{ padding: '18px 16px 32px' }}>
      {/* ============================================================
          1. CARD SAPAAN 2-KOLOM (KIRI: UCAPAN, NAMA LENGKAP + GELAR, ROLE
             | KANAN: HARI, TANGGAL BESAR DI TENGAH, BULAN KE BAWAH)
          ============================================================ */}
      <section
        className="sia-client-surface"
        style={{
          marginBottom: '18px',
          padding: '18px 18px',
          borderRadius: '16px',
          borderColor: '#DCE3EC',
          background: '#FFFFFF',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        {/* Kolom Kiri: Ucapan -> Nama Lengkap + Gelar -> Role */}
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: '13px',
              fontWeight: 600,
              color: '#1D4ED8',
              letterSpacing: '0.01em',
              marginBottom: '4px',
            }}
          >
            {getGreeting()},
          </div>

          <h1
            style={{
              margin: '0 0 6px',
              fontSize: 'clamp(17px, 4.3vw, 21px)',
              fontWeight: 800,
              color: '#0F254A',
              letterSpacing: '-0.02em',
              lineHeight: 1.25,
              wordBreak: 'break-word',
            }}
          >
            {fullTeacherName}
          </h1>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '6px',
              fontSize: '12px',
              fontWeight: 600,
              color: '#475569',
            }}
          >
            <span>{activeRolesSubtitle}</span>
          </div>
        </div>

        {/* Kolom Kanan: Hari -> Tanggal Besar di Tengah -> Bulan ke Bawah */}
        <div
          aria-label={`${dayLabel}, ${dateNumber} ${monthLabel}`}
          style={{
            minWidth: '88px',
            paddingLeft: '16px',
            borderLeft: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: '3px',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#1D4ED8',
              lineHeight: 1.2,
            }}
          >
            {dayLabel}
          </span>
          <span
            style={{
              fontSize: 'clamp(32px, 8vw, 38px)',
              fontWeight: 800,
              color: '#0F254A',
              lineHeight: 1,
              letterSpacing: '-0.03em',
              fontVariantNumeric: 'tabular-nums',
              margin: '2px 0',
            }}
          >
            {dateNumber}
          </span>
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: '#475569',
              lineHeight: 1.2,
            }}
          >
            {monthLabel}
          </span>
        </div>
      </section>

      {/* Pengingat Revisi Berita (hanya tampil jika ada catatan revisi dari Admin Profil) */}
      {needsRevisionCount > 0 && (
        <button
          type="button"
          onClick={() => navigate('/app/berita-kegiatan?tab=kiriman')}
          style={{
            width: '100%',
            marginBottom: '18px',
            padding: '13px 16px',
            borderRadius: '12px',
            border: '1px solid #FECACA',
            background: '#FEF2F2',
            color: '#991B1B',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700 }}>
              {needsRevisionCount} Kiriman Berita Perlu Revisi
            </div>
            <div style={{ fontSize: '12px', color: '#B91C1C', marginTop: '2px' }}>
              Ketuk untuk melihat catatan Admin Profil dan memperbaiki tulisan Anda.
            </div>
          </div>
          <span style={{ fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>
            Buka →
          </span>
        </button>
      )}

      {/* ============================================================
          MAIN WORKSPACE GRID
          Urutan Mobile: 2. Berita Internal -> 3. Jadwal Kelas ->
                         4. Waktu Presensi Kehadiran -> 5. Layanan Akademik
          ============================================================ */}
      <div className="sia-client-home-grid">
        {/* Kolom Utama (Atas di Mobile / Kiri di Desktop): Berita Internal + Jadwal Kelas */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* 2. BERITA INTERNAL BESAR (BERGAMBAR, TAG & TANGGAL) */}
          <InternalInfoBoard variant="featured" maxItems={5} />

          {/* 3. JADWAL KELAS & TUGAS AKTIF */}
          {agendaRows.length > 0 && (
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '10px',
                  padding: '0 2px',
                }}
              >
                <h2 style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F254A', margin: 0 }}>
                  Jadwal Kelas & Tugas Hari Ini
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/jadwal')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: '4px 2px',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#1D4ED8',
                    cursor: 'pointer',
                  }}
                >
                  Semua Jadwal
                </button>
              </div>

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
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#F8FAFC';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '12px', color: '#64748B', marginBottom: '2px' }}>
                        {row.label}
                      </div>
                      <div
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 700,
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

        {/* Kolom Sekunder (Bawah di Mobile / Kanan di Desktop): Presensi Kehadiran + Layanan Akademik */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* 4. WAKTU PRESENSI KEHADIRAN */}
          <section>
            <h2
              style={{
                fontSize: '14.5px',
                fontWeight: 700,
                color: '#0F254A',
                margin: '0 0 10px 2px',
              }}
            >
              Waktu Presensi Kehadiran
            </h2>

            <div className="sia-client-surface" style={{ padding: '18px 20px' }}>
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
                    Status Hari Ini
                  </p>
                  <div
                    style={{
                      fontSize: '17.5px',
                      fontWeight: 700,
                      color: hasCheckedIn ? '#047857' : '#0F172A',
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {hasCheckedIn
                      ? hasCheckedOut
                        ? 'Presensi Lengkap'
                        : 'Sudah Absen Masuk'
                      : 'Belum Absen Masuk'}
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
                  }}
                >
                  {attendanceCtaLabel}
                </button>
              </div>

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
            </div>
          </section>

          {/* 5. LAYANAN AKADEMIK */}
          <FeatureGrid />
        </div>
      </div>
    </div>
  );
}
